import { useCallback, useEffect, useState } from "react"

interface OutlookMessage {
  id: string
  from: string
  subject: string
  preview: string
  link: string
}

interface OutlookMessagesData {
  connected: boolean
  messages: OutlookMessage[]
  unread: number | null
}

const DEFAULT_DATA: OutlookMessagesData = { connected: false, messages: [], unread: null }
const POLL_INTERVAL_MS = 60_000

export function useOutlookMessages() {
  const [data, setData] = useState<OutlookMessagesData>(DEFAULT_DATA)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/outlook/messages")
      if (!res.ok) return
      const json = (await res.json()) as OutlookMessagesData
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
