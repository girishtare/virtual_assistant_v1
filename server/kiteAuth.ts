import crypto from "node:crypto"
import { Router } from "express"
import { setKiteAccessToken } from "./tokenStore.js"

export const kiteRouter = Router()

const KITE_API_KEY = process.env.KITE_API_KEY
const KITE_API_SECRET = process.env.KITE_API_SECRET

function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c)
}

function successPage(): string {
  return `<!doctype html><html><body style="font-family:system-ui;padding:2rem;text-align:center">
    <h2>Kite connected</h2>
    <p>You can close this tab.</p>
    <script>setTimeout(() => window.close(), 1500)</script>
  </body></html>`
}

function errorPage(message: string): string {
  return `<!doctype html><html><body style="font-family:system-ui;padding:2rem;text-align:center">
    <h2>Connection failed</h2>
    <p>${escapeHtml(message)}</p>
  </body></html>`
}

kiteRouter.get("/", (_req, res) => {
  if (!KITE_API_KEY) {
    res.status(500).send(errorPage("KITE_API_KEY is not set on the server."))
    return
  }
  res.redirect(`https://kite.zerodha.com/connect/login?api_key=${KITE_API_KEY}&v=3`)
})

kiteRouter.get("/callback", async (req, res) => {
  const { request_token, status } = req.query as { request_token?: string; status?: string }

  if (status !== "success" || !request_token) {
    res.status(400).send(errorPage("Login was not completed."))
    return
  }
  if (!KITE_API_KEY || !KITE_API_SECRET) {
    res.status(400).send(errorPage("Missing server credentials."))
    return
  }

  try {
    const checksum = crypto
      .createHash("sha256")
      .update(KITE_API_KEY + request_token + KITE_API_SECRET)
      .digest("hex")

    const tokenRes = await fetch("https://api.kite.trade/session/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Kite-Version": "3",
      },
      body: new URLSearchParams({
        api_key: KITE_API_KEY,
        request_token,
        checksum,
      }),
    })
    const data = (await tokenRes.json()) as {
      data?: { access_token?: string }
      message?: string
    }
    if (!tokenRes.ok || !data.data?.access_token) {
      throw new Error(data.message ?? "No access token returned.")
    }
    setKiteAccessToken(data.data.access_token)
    res.send(successPage())
  } catch (err) {
    res.status(500).send(errorPage(err instanceof Error ? err.message : "Unknown error"))
  }
})
