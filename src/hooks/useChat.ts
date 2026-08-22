import { useCallback, useEffect, useRef, useState } from "react"
import type { Message } from "@/lib/types"

interface StreamChunk {
  delta?: string
  error?: string
  done?: boolean
}

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const messagesRef = useRef<Message[]>(messages)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  const appendToMessage = (id: string, delta: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, content: m.content + delta } : m)),
    )
  }

  const removeMessage = (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id))
  }

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const sendMessage = useCallback(async (content: string) => {
    const trimmed = content.trim()
    if (!trimmed) return

    setError(null)

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      createdAt: Date.now(),
    }
    const assistantId = crypto.randomUUID()
    const assistantMessage: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: Date.now(),
    }

    const history = [...messagesRef.current, userMessage]
    setMessages([...history, assistantMessage])
    setIsStreaming(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map(({ role, content }) => ({ role, content })),
        }),
        signal: controller.signal,
      })

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? `Request failed with status ${res.status}`)
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const frames = buffer.split("\n\n")
        buffer = frames.pop() ?? ""

        for (const frame of frames) {
          const line = frame.trim()
          if (!line.startsWith("data:")) continue
          const raw = line.slice(5).trim()
          const chunk = JSON.parse(raw) as StreamChunk

          if (chunk.error) {
            throw new Error(chunk.error)
          }
          if (chunk.delta) {
            appendToMessage(assistantId, chunk.delta)
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        // user-initiated stop; keep whatever content streamed in so far
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong")
        removeMessage(assistantId)
      }
    } finally {
      setIsStreaming(false)
      abortRef.current = null
    }
  }, [])

  return { messages, sendMessage, isStreaming, stop, error }
}
