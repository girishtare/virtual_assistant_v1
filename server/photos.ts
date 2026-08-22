import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { readdir, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { Router } from "express"
import exifr from "exifr"

export const photosRouter = Router()

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"])
const EXCLUDED_DIR_NAMES = new Set(["screenshots", "wallpapers"])
const REINDEX_INTERVAL_MS = 12 * 60 * 60 * 1000
const INDEX_CONCURRENCY = 24
const PER_FILE_TIMEOUT_MS = 4_000
const CACHE_PATH = path.join(os.homedir(), ".virtual-assistant", ".photo-index.json")

function resolvePicturesDir(): string {
  if (process.env.PICTURES_DIR) return process.env.PICTURES_DIR
  const home = os.homedir()
  const oneDrivePictures = path.join(home, "OneDrive", "Pictures")
  if (existsSync(oneDrivePictures)) return oneDrivePictures
  return path.join(home, "Pictures")
}

const PICTURES_DIR = resolvePicturesDir()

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
    if (cache.picturesDir !== PICTURES_DIR || !Array.isArray(cache.entries)) return
    index = cache.entries
    idToPath = new Map(index.map((e) => [e.id, e.absPath]))
    lastIndexedAt = cache.builtAt
  } catch {
    // corrupt/unreadable cache; fall back to a full rebuild
  }
}

function saveCache(entries: PhotoEntry[], builtAt: number): void {
  const payload: CacheFile = { picturesDir: PICTURES_DIR, builtAt, entries }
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

async function dateForFile(absPath: string): Promise<Date> {
  try {
    const exif = await withTimeout(
      exifr.parse(absPath, ["DateTimeOriginal", "CreateDate"]),
      PER_FILE_TIMEOUT_MS,
    )
    const taken = exif?.DateTimeOriginal ?? exif?.CreateDate
    if (taken instanceof Date && !Number.isNaN(taken.getTime())) return taken
  } catch {
    // no/invalid/slow EXIF; fall through to filesystem date
  }
  try {
    const stats = await withTimeout(stat(absPath), PER_FILE_TIMEOUT_MS)
    return stats.birthtime.getTime() > 0 ? stats.birthtime : stats.mtime
  } catch {
    return new Date(0)
  }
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

        let mtimeMs: number
        try {
          mtimeMs = (await stat(absPath)).mtimeMs
        } catch {
          scannedCount++
          continue
        }

        const cached = previousByPath.get(absPath)
        if (cached && cached.mtimeMs === mtimeMs) {
          entries.push(cached)
          scannedCount++
          continue
        }

        const takenAt = await dateForFile(absPath)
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

function kickIndexIfNeeded(): void {
  const stale = Date.now() - lastIndexedAt > REINDEX_INTERVAL_MS
  if (!isBuilding && (lastIndexedAt === 0 || stale)) {
    isBuilding = true
    void runIndex()
  }
}

photosRouter.get("/on-this-day", (_req, res) => {
  kickIndexIfNeeded()

  const now = new Date()
  const month = now.getMonth() + 1
  const day = now.getDate()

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

photosRouter.get("/file/:id", (req, res) => {
  const absPath = idToPath.get(req.params.id)
  if (!absPath || !absPath.startsWith(PICTURES_DIR)) {
    res.status(404).end()
    return
  }
  res.setHeader("Cache-Control", "private, max-age=86400")
  res.sendFile(absPath)
})

photosRouter.post("/refresh", (_req, res) => {
  if (!isBuilding) {
    isBuilding = true
    void runIndex()
  }
  res.json({ ok: true })
})
