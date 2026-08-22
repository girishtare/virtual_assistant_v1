import { existsSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import dotenv from "dotenv"

// Packaged as a Tauri sidecar, this server has no fixed project directory to
// read a ".env" file from, so secrets live in a stable per-user data folder
// instead. Falls back to dotenv's normal cwd-based lookup for local dev.
const appDataEnv = path.join(os.homedir(), ".virtual-assistant", ".env")
dotenv.config({ path: existsSync(appDataEnv) ? appDataEnv : undefined })
