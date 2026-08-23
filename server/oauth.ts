import crypto from "node:crypto"
import { Router } from "express"
import { setRefreshToken } from "./tokenStore.js"

export const oauthRouter = Router()

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787
const BASE_URL = `http://localhost:${PORT}`
const pendingStates = new Set<string>()

function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c)
}

function successPage(service: string): string {
  return `<!doctype html><html><body style="font-family:system-ui;padding:2rem;text-align:center">
    <h2>${escapeHtml(service)} connected</h2>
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

// ---- Google (Gmail readonly) ----

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET
const GOOGLE_REDIRECT_URI = `${BASE_URL}/api/auth/google/callback`

oauthRouter.get("/google", (_req, res) => {
  if (!GOOGLE_CLIENT_ID) {
    res.status(500).send(errorPage("GOOGLE_CLIENT_ID is not set on the server."))
    return
  }
  const state = crypto.randomUUID()
  pendingStates.add(state)

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  url.searchParams.set("client_id", GOOGLE_CLIENT_ID)
  url.searchParams.set("redirect_uri", GOOGLE_REDIRECT_URI)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", "https://www.googleapis.com/auth/gmail.readonly")
  url.searchParams.set("access_type", "offline")
  url.searchParams.set("prompt", "consent")
  url.searchParams.set("state", state)
  res.redirect(url.toString())
})

oauthRouter.get("/google/callback", async (req, res) => {
  const { code, state, error, error_description } = req.query as {
    code?: string
    state?: string
    error?: string
    error_description?: string
  }
  if (!state || !pendingStates.has(state)) {
    res.status(400).send(errorPage("Invalid or expired state."))
    return
  }
  pendingStates.delete(state)

  if (error) {
    res.status(400).send(errorPage(`${error}: ${error_description ?? "No further details."}`))
    return
  }

  if (!code || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    res.status(400).send(errorPage("Missing authorization code or server credentials."))
    return
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    })
    const data = (await tokenRes.json()) as { refresh_token?: string; error_description?: string }
    if (!tokenRes.ok || !data.refresh_token) {
      throw new Error(
        data.error_description ??
          "No refresh token returned. Remove Gmail access at myaccount.google.com/permissions and try connecting again.",
      )
    }
    setRefreshToken("google", data.refresh_token)
    res.send(successPage("Gmail"))
  } catch (err) {
    res.status(500).send(errorPage(err instanceof Error ? err.message : "Unknown error"))
  }
})

// ---- Microsoft (Outlook mail read) ----

const MS_CLIENT_ID = process.env.MICROSOFT_CLIENT_ID
const MS_CLIENT_SECRET = process.env.MICROSOFT_CLIENT_SECRET
const MS_REDIRECT_URI = `${BASE_URL}/api/auth/microsoft/callback`
// Files.Read lets the photos feature fall back to fetching a photo straight
// from OneDrive online when the local Files On-Demand placeholder isn't
// hydrated yet — same Microsoft account as Outlook, so no separate connect flow.
const MS_SCOPE = "offline_access Mail.Read Files.Read"

oauthRouter.get("/microsoft", (_req, res) => {
  if (!MS_CLIENT_ID) {
    res.status(500).send(errorPage("MICROSOFT_CLIENT_ID is not set on the server."))
    return
  }
  const state = crypto.randomUUID()
  pendingStates.add(state)

  const url = new URL("https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize")
  url.searchParams.set("client_id", MS_CLIENT_ID)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("redirect_uri", MS_REDIRECT_URI)
  url.searchParams.set("response_mode", "query")
  url.searchParams.set("scope", MS_SCOPE)
  url.searchParams.set("state", state)
  res.redirect(url.toString())
})

oauthRouter.get("/microsoft/callback", async (req, res) => {
  const { code, state, error, error_description } = req.query as {
    code?: string
    state?: string
    error?: string
    error_description?: string
  }
  if (!state || !pendingStates.has(state)) {
    res.status(400).send(errorPage("Invalid or expired state."))
    return
  }
  pendingStates.delete(state)

  if (error) {
    res.status(400).send(errorPage(`${error}: ${error_description ?? "No further details."}`))
    return
  }

  if (!code || !MS_CLIENT_ID || !MS_CLIENT_SECRET) {
    res.status(400).send(errorPage("Missing authorization code or server credentials."))
    return
  }

  try {
    const tokenRes = await fetch("https://login.microsoftonline.com/consumers/oauth2/v2.0/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: MS_CLIENT_ID,
        client_secret: MS_CLIENT_SECRET,
        redirect_uri: MS_REDIRECT_URI,
        grant_type: "authorization_code",
        scope: MS_SCOPE,
      }),
    })
    const data = (await tokenRes.json()) as { refresh_token?: string; error_description?: string }
    if (!tokenRes.ok || !data.refresh_token) {
      throw new Error(data.error_description ?? "No refresh token returned.")
    }
    setRefreshToken("microsoft", data.refresh_token)
    res.send(successPage("Outlook"))
  } catch (err) {
    res.status(500).send(errorPage(err instanceof Error ? err.message : "Unknown error"))
  }
})
