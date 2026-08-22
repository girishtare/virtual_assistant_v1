// Bundles server/index.ts into a single-file CommonJS blob with esbuild, then
// uses Node's built-in Single Executable Application (SEA) support to embed
// it in a copy of the current Node binary. The result is a standalone
// api-server-<target-triple>.exe that Tauri spawns as an external binary
// ("sidecar") — no separate Node.js install required on the machine that
// runs the packaged app.
import { build } from "esbuild"
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rootDir = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..")
const distServerDir = path.join(rootDir, "dist-server")
const binariesDir = path.join(rootDir, "src-tauri", "binaries")

// Must match `rustc -vV`'s "host" line on the machine doing the build.
const TARGET_TRIPLE = "x86_64-pc-windows-msvc"
// Fixed constant from Node's SEA docs — not a secret, just a marker Node
// looks for at runtime to find the injected blob.
const SEA_FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"

rmSync(distServerDir, { recursive: true, force: true })
mkdirSync(distServerDir, { recursive: true })
mkdirSync(binariesDir, { recursive: true })

console.log("[1/4] Bundling server/index.ts with esbuild...")
await build({
  entryPoints: [path.join(rootDir, "server", "index.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: path.join(distServerDir, "bundle.js"),
})

const seaConfigPath = path.join(distServerDir, "sea-config.json")
const blobPath = path.join(distServerDir, "sea-prep.blob")
writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: path.join(distServerDir, "bundle.js"),
      output: blobPath,
      disableExperimentalSEAWarning: true,
    },
    null,
    2,
  ),
)

console.log("[2/4] Generating SEA blob...")
execFileSync(process.execPath, ["--experimental-sea-config", seaConfigPath], {
  stdio: "inherit",
})

const exeName = `api-server-${TARGET_TRIPLE}.exe`
const exePath = path.join(binariesDir, exeName)

console.log("[3/4] Copying Node runtime...")
copyFileSync(process.execPath, exePath)

console.log("[4/4] Injecting SEA blob into the binary...")
execFileSync(
  process.execPath,
  [
    path.join(rootDir, "node_modules", "postject", "dist", "cli.js"),
    exePath,
    "NODE_SEA_BLOB",
    blobPath,
    "--sentinel-fuse",
    SEA_FUSE,
    "--overwrite",
  ],
  { stdio: "inherit" },
)

console.log(`\nSidecar built: ${path.relative(rootDir, exePath)}`)
