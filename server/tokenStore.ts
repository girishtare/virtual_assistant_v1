import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const APP_DATA_DIR = path.join(os.homedir(), ".virtual-assistant")
mkdirSync(APP_DATA_DIR, { recursive: true })
const TOKENS_PATH = path.join(APP_DATA_DIR, ".tokens.json")

type Provider = "google" | "microsoft"

interface TokenData {
  google?: { refresh_token: string }
  microsoft?: { refresh_token: string }
  kite?: { access_token: string; obtained_at: string }
}

function readTokens(): TokenData {
  if (!existsSync(TOKENS_PATH)) return {}
  try {
    return JSON.parse(readFileSync(TOKENS_PATH, "utf-8")) as TokenData
  } catch {
    return {}
  }
}

function writeTokens(data: TokenData) {
  writeFileSync(TOKENS_PATH, JSON.stringify(data, null, 2))
}

export function getRefreshToken(provider: Provider): string | undefined {
  return readTokens()[provider]?.refresh_token
}

export function setRefreshToken(provider: Provider, refreshToken: string) {
  const data = readTokens()
  data[provider] = { refresh_token: refreshToken }
  writeTokens(data)
}

export function getKiteAccessToken(): string | undefined {
  return readTokens().kite?.access_token
}

export function setKiteAccessToken(accessToken: string) {
  const data = readTokens()
  data.kite = { access_token: accessToken, obtained_at: new Date().toISOString() }
  writeTokens(data)
}

export function clearKiteAccessToken() {
  const data = readTokens()
  delete data.kite
  writeTokens(data)
}
