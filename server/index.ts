// Must be set before anything touches libuv's thread pool (fs, dns.lookup,
// crypto), which defaults to only 4 threads. The photo indexer walks tens
// of thousands of files with high concurrency on that same pool, which was
// starving it badly enough to make unrelated outbound fetches (Gmail/
// Outlook OAuth) spuriously time out waiting for a DNS lookup to get a
// turn. This is a resource-contention fix, not a networking fix.
process.env.UV_THREADPOOL_SIZE = "64"

import dns from "node:dns"
// Also prefer IPv4 for DNS — cheap defense-in-depth against networks with
// flaky IPv6 routing, though it wasn't the cause of the issue above.
dns.setDefaultResultOrder("ipv4first")

import "./loadEnv.js"
import express from "express"
import { oauthRouter } from "./oauth.js"
import { kiteRouter } from "./kiteAuth.js"
import { photosRouter } from "./photos.js"
import {
  getGmailUnreadCount,
  getOutlookUnreadCount,
  getUnreadGmailMessages,
  getUnreadOutlookMessages,
  isGoogleConnected,
  isMicrosoftConnected,
} from "./mailStatus.js"
import { getKiteHoldings } from "./kiteHoldings.js"

const app = express()
app.use(express.json({ limit: "2mb" }))
app.use("/api/auth", oauthRouter)
app.use("/api/auth/kite", kiteRouter)
app.use("/api/photos", photosRouter)

const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434"
const MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b-instruct"
const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT ?? "You are a helpful, concise personal assistant."

interface ChatMessage {
  role: "user" | "assistant"
  content: string
}

interface OllamaChunk {
  message?: { content?: string }
  done?: boolean
  error?: string
}

app.post("/api/chat", async (req, res) => {
  const { messages } = req.body as { messages: ChatMessage[] }

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "messages is required" })
    return
  }

  res.setHeader("Content-Type", "text/event-stream")
  res.setHeader("Cache-Control", "no-cache")
  res.setHeader("Connection", "keep-alive")
  res.flushHeaders()

  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
  }

  const controller = new AbortController()
  res.on("close", () => controller.abort())

  try {
    const ollamaRes = await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        stream: true,
      }),
      signal: controller.signal,
    })

    if (!ollamaRes.ok || !ollamaRes.body) {
      const text = await ollamaRes.text().catch(() => "")
      throw new Error(
        text ||
          `Ollama request failed (${ollamaRes.status}). Is Ollama running and is "${MODEL}" pulled?`,
      )
    }

    const reader = ollamaRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""

      for (const line of lines) {
        if (!line.trim()) continue
        const chunk = JSON.parse(line) as OllamaChunk
        if (chunk.error) throw new Error(chunk.error)
        if (chunk.message?.content) send({ delta: chunk.message.content })
      }
    }

    send({ done: true })
  } catch (err) {
    if (!controller.signal.aborted) {
      send({
        error:
          err instanceof Error ? err.message : "Something went wrong talking to Ollama.",
      })
    }
  } finally {
    res.end()
  }
})

app.get("/api/status", async (_req, res) => {
  const googleConnected = isGoogleConnected()
  const microsoftConnected = isMicrosoftConnected()

  const [gmailUnread, outlookUnread] = await Promise.all([
    googleConnected ? getGmailUnreadCount() : Promise.resolve(null),
    microsoftConnected ? getOutlookUnreadCount() : Promise.resolve(null),
  ])

  res.json({
    gmail: { connected: googleConnected, unread: gmailUnread },
    outlook: { connected: microsoftConnected, unread: outlookUnread },
  })
})

app.get("/api/gmail/messages", async (_req, res) => {
  const connected = isGoogleConnected()
  const [messages, unread] = await Promise.all([
    connected ? getUnreadGmailMessages() : Promise.resolve(null),
    connected ? getGmailUnreadCount() : Promise.resolve(null),
  ])
  res.json({ connected, messages: messages ?? [], unread })
})

app.get("/api/outlook/messages", async (_req, res) => {
  const connected = isMicrosoftConnected()
  const [messages, unread] = await Promise.all([
    connected ? getUnreadOutlookMessages() : Promise.resolve(null),
    connected ? getOutlookUnreadCount() : Promise.resolve(null),
  ])
  res.json({ connected, messages: messages ?? [], unread })
})

app.get("/api/kite/holdings", async (_req, res) => {
  const summary = await getKiteHoldings()
  res.json(summary ?? { connected: false })
})

app.get("/api/health", async (_req, res) => {
  try {
    const r = await fetch(`${OLLAMA_HOST}/api/version`)
    res.json({ ok: r.ok, model: MODEL, ollamaRunning: r.ok })
  } catch {
    res.json({ ok: false, model: MODEL, ollamaRunning: false })
  }
})

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787
app.listen(PORT, () => {
  console.log(`Assistant backend listening on http://localhost:${PORT}`)
  console.log(`Using Ollama model "${MODEL}" at ${OLLAMA_HOST}`)
})
