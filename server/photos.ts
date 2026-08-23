import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { readdir, stat } from "node:fs/promises"
import type { Stats } from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { Router } from "express"
import exifr from "exifr"
import { getMicrosoftAccessToken } from "./mailStatus.js"
import { drain } from "./httpUtil.js"

export const photosRouter = Router()

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"])
const EXCLUDED_DIR_NAMES = new Set(["screenshots", "wallpapers"])
const REINDEX_INTERVAL_MS = 12 * 60 * 60 * 1000
const INDEX_CONCURRENCY = 24
const PER_FILE_TIMEOUT_MS = 4_000
const CACHE_PATH = path.join(os.homedir(), ".virtual-assistant", ".photo-index.json")
// Bump whenever dateForFile()'s logic changes, so previously-cached entries (which may
// have been computed with different — possibly wrong — rules) are recomputed rather
// than blindly reused just because a file's mtime hasn't changed.
const CACHE_VERSION = 2

function resolvePicturesDir(): string {
  if (process.env.PICTURES_DIR) return process.env.PICTURES_DIR
  const home = os.homedir()
  const oneDrivePictures = path.join(home, "OneDrive", "Pictures")
  if (existsSync(oneDrivePictures)) return oneDrivePictures
  return path.join(home, "Pictures")
}

const PICTURES_DIR = resolvePicturesDir()
// Only meaningful when PICTURES_DIR really is the synced OneDrive folder —
// used to gate the online fallback below, since a plain local Pictures
// folder (no OneDrive) has no online counterpart to fall back to.
const IS_ONEDRIVE_BACKED = PICTURES_DIR === path.join(os.homedir(), "OneDrive", "Pictures")

interface PhotoEntry {
  id: string
  absPath: string
  takenAt: number // epoch ms
  year: number
  month: number // 1-12
  day: number
  mtimeMs: number
}

interface CacheFile {
  version: number
  picturesDir: string
  builtAt: number
  entries: PhotoEntry[]
}

let index: PhotoEntry[] = []
let idToPath = new Map<string, string>()
let isIndexing = false
let lastIndexedAt = 0
let isBuilding = false
let scannedCount = 0
let totalToScan = 0

function loadCache(): void {
  if (!existsSync(CACHE_PATH)) return
  try {
    const cache = JSON.parse(readFileSync(CACHE_PATH, "utf-8")) as CacheFile
    if (
      cache.version !== CACHE_VERSION ||
      cache.picturesDir !== PICTURES_DIR ||
      !Array.isArray(cache.entries)
    )
      return
    index = cache.entries
    idToPath = new Map(index.map((e) => [e.id, e.absPath]))
    lastIndexedAt = cache.builtAt
  } catch {
    // corrupt/unreadable cache; fall back to a full rebuild
  }
}

function saveCache(entries: PhotoEntry[], builtAt: number): void {
  const payload: CacheFile = { version: CACHE_VERSION, picturesDir: PICTURES_DIR, builtAt, entries }
  const tmpPath = `${CACHE_PATH}.tmp`
  try {
    writeFileSync(tmpPath, JSON.stringify(payload))
    renameSync(tmpPath, CACHE_PATH)
  } catch {
    // best-effort persistence; an in-memory index still works for this session
  }
}

loadCache()

async function walk(dir: string, out: string[]): Promise<void> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name.startsWith("$")) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (EXCLUDED_DIR_NAMES.has(entry.name.toLowerCase())) continue
      await walk(full, out)
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase()
      if (IMAGE_EXTENSIONS.has(ext)) out.push(full)
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

// OneDrive "Files On-Demand" keeps most of this library cloud-only: the file looks
// normal (correct size, stat is instant) but has no data on disk yet, so reading its
// bytes (which EXIF parsing requires) blocks for a long time waiting on a download.
// A cloud-only placeholder reports 0 allocated blocks despite a non-zero size — that's
// cheap to check via the stat() we already did, and lets us skip the download entirely.
function isCloudOnlyPlaceholder(stats: Stats): boolean {
  return stats.blocks === 0 && stats.size > 0
}

const CURRENT_YEAR = new Date().getFullYear()

function isPlausibleDate(year: number, month: number, day: number): boolean {
  return year >= 1990 && year <= CURRENT_YEAR + 1 && month >= 1 && month <= 12 && day >= 1 && day <= 31
}

// Camera/phone exports (and WhatsApp) encode the real capture date right in the
// filename — e.g. "20170210_052625.jpg", "IMG_20170210_052625.jpg", "20221226-WA0016.jpg".
// This is far more trustworthy than a cloud-only file's local mtime (which just
// reflects whenever OneDrive last touched the placeholder), so it's tried first.
function parseDateFromFilename(filename: string): Date | null {
  const withTime = filename.match(/(?<!\d)(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})(?!\d)/)
  if (withTime) {
    const [, y, mo, d, h, mi, s] = withTime.map(Number)
    if (isPlausibleDate(y, mo, d)) return new Date(y, mo - 1, d, h, mi, s)
  }
  const dateOnly = filename.match(/(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/)
  if (dateOnly) {
    const [, y, mo, d] = dateOnly.map(Number)
    if (isPlausibleDate(y, mo, d)) return new Date(y, mo - 1, d)
  }
  return null
}

async function dateForFile(absPath: string, stats: Stats): Promise<Date> {
  if (!isCloudOnlyPlaceholder(stats)) {
    try {
      const exif = await withTimeout(
        exifr.parse(absPath, ["DateTimeOriginal", "CreateDate"]),
        PER_FILE_TIMEOUT_MS,
      )
      const taken = exif?.DateTimeOriginal ?? exif?.CreateDate
      if (taken instanceof Date && !Number.isNaN(taken.getTime())) return taken
    } catch {
      // no/invalid EXIF; fall through
    }
  }
  const fromFilename = parseDateFromFilename(path.basename(absPath))
  if (fromFilename) return fromFilename
  return stats.birthtime.getTime() > 0 ? stats.birthtime : stats.mtime
}

async function runIndex(): Promise<void> {
  isIndexing = true
  scannedCount = 0
  totalToScan = 0
  try {
    const previousByPath = new Map(index.map((e) => [e.absPath, e]))

    const files: string[] = []
    await walk(PICTURES_DIR, files)
    totalToScan = files.length

    const entries: PhotoEntry[] = []
    let cursor = 0
    async function worker() {
      while (cursor < files.length) {
        const i = cursor++
        const absPath = files[i]

        let stats: Stats
        try {
          stats = await stat(absPath)
        } catch {
          scannedCount++
          continue
        }
        const mtimeMs = stats.mtimeMs

        const cached = previousByPath.get(absPath)
        if (cached && cached.mtimeMs === mtimeMs) {
          entries.push(cached)
          scannedCount++
          continue
        }

        const takenAt = await dateForFile(absPath, stats)
        const relPath = path.relative(PICTURES_DIR, absPath)
        const id = crypto.createHash("sha1").update(relPath).digest("hex").slice(0, 16)
        entries.push({
          id,
          absPath,
          takenAt: takenAt.getTime(),
          year: takenAt.getFullYear(),
          month: takenAt.getMonth() + 1,
          day: takenAt.getDate(),
          mtimeMs,
        })
        scannedCount++
      }
    }
    await Promise.all(Array.from({ length: INDEX_CONCURRENCY }, worker))

    index = entries
    idToPath = new Map(entries.map((e) => [e.id, e.absPath]))
    lastIndexedAt = Date.now()
    saveCache(entries, lastIndexedAt)
  } finally {
    isIndexing = false
    isBuilding = false
  }
}

// Fallback for when the local Files On-Demand placeholder isn't hydrated
// yet: fetch the same file straight from OneDrive online via Graph, using
// the same Microsoft account/token already connected for Outlook.
async function fetchFromOneDrive(
  relPath: string,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const accessToken = await getMicrosoftAccessToken()
  if (!accessToken) return null

  const graphPath = relPath.split(path.sep).map(encodeURIComponent).join("/")

  try {
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/me/drive/root:/Pictures/${graphPath}:/content`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
    if (!res.ok || !res.body) {
      await drain(res)
      return null
    }
    const contentType = res.headers.get("content-type") ?? "application/octet-stream"
    const buffer = Buffer.from(await res.arrayBuffer())
    return { buffer, contentType }
  } catch {
    return null
  }
}

function kickIndexIfNeeded(): void {
  const stale = Date.now() - lastIndexedAt > REINDEX_INTERVAL_MS
  if (!isBuilding && (lastIndexedAt === 0 || stale)) {
    isBuilding = true
    void runIndex()
  }
}

function parseDatePart(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

photosRouter.get("/on-this-day", (req, res) => {
  kickIndexIfNeeded()

  const now = new Date()
  const month = parseDatePart(req.query.month, 1, 12, now.getMonth() + 1)
  const day = parseDatePart(req.query.day, 1, 31, now.getDate())

  const photos = index
    .filter((e) => e.month === month && e.day === day)
    .sort((a, b) => a.takenAt - b.takenAt)
    .map((e) => ({ id: e.id, year: e.year, takenAt: new Date(e.takenAt).toISOString() }))

  res.json({
    photos,
    indexing: isIndexing,
    total: index.length,
    scanProgress: isIndexing ? { scanned: scannedCount, total: totalToScan } : null,
  })
})

photosRouter.get("/file/:id", async (req, res) => {
  const absPath = idToPath.get(req.params.id)
  if (!absPath || !absPath.startsWith(PICTURES_DIR)) {
    res.status(404).end()
    return
  }
  res.setHeader("Cache-Control", "private, max-age=86400")

  const sentLocally = await new Promise<boolean>((resolve) => {
    res.sendFile(absPath, (err) => resolve(!err))
  })
  if (sentLocally || res.headersSent) return

  // Local read failed — usually a OneDrive Files On-Demand placeholder that
  // hasn't hydrated yet. Fall back to fetching the same file from OneDrive
  // online instead of leaving the client with a broken image.
  if (IS_ONEDRIVE_BACKED) {
    const relPath = path.relative(PICTURES_DIR, absPath)
    const remote = await fetchFromOneDrive(relPath)
    if (remote) {
      res.setHeader("Content-Type", remote.contentType)
      res.send(remote.buffer)
      return
    }
  }

  res.status(404).end()
})

photosRouter.post("/refresh", (_req, res) => {
  if (!isBuilding) {
    isBuilding = true
    void runIndex()
  }
  res.json({ ok: true })
})
