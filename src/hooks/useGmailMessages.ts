import { useCallback, useEffect, useState } from "react"

interface GmailMessage {
  id: string
  from: string
  subject: string
  snippet: string
  link: string
}

interface GmailMessagesData {
  connected: boolean
  messages: GmailMessage[]
  unread: number | null
}

const DEFAULT_DATA: GmailMessagesData = { connected: false, messages: [], unread: null }
const POLL_INTERVAL_MS = 60_000

export function useGmailMessages() {
  const [data, setData] = useState<GmailMessagesData>(DEFAULT_DATA)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/gmail/messages")
      if (!res.ok) return
      const json = (await res.json()) as GmailMessagesData
      setData(json)
    } catch {
      // network hiccup; keep last known data
    }
  }, [])

  useEffect(() => {
    void refresh()
    const id = setInterval(refresh, POLL_INTERVAL_MS)
    window.addEventListener("focus", refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener("focus", refresh)
    }
  }, [refresh])

  return data
}
