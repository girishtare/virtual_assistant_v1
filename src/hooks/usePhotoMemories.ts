import { useCallback, useEffect, useRef, useState } from "react"

export interface MemoryPhoto {
  id: string
  year: number
  takenAt: string
}

interface PhotoMemoriesData {
  photos: MemoryPhoto[]
  indexing: boolean
  total: number
  scanProgress: { scanned: number; total: number } | null
}

const DEFAULT_DATA: PhotoMemoriesData = {
  photos: [],
  indexing: false,
  total: 0,
  scanProgress: null,
}
const INDEXING_POLL_MS = 5_000

export function usePhotoMemories() {
  const [data, setData] = useState<PhotoMemoriesData>(DEFAULT_DATA)
  const [isLoading, setIsLoading] = useState(true)
  const dateKeyRef = useRef(new Date().toDateString())

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/photos/on-this-day")
      if (!res.ok) return
      const json = (await res.json()) as PhotoMemoriesData
      setData(json)
    } catch {
      // network hiccup; keep last known data
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()

    const indexingPoll = setInterval(() => {
      setData((current) => {
        if (current.indexing) void refresh()
        return current
      })
    }, INDEXING_POLL_MS)

    const midnightCheck = setInterval(() => {
      const today = new Date().toDateString()
      if (today !== dateKeyRef.current) {
        dateKeyRef.current = today
        void refresh()
      }
    }, 60_000)

    window.addEventListener("focus", refresh)
    return () => {
      clearInterval(indexingPoll)
      clearInterval(midnightCheck)
      window.removeEventListener("focus", refresh)
    }
  }, [refresh])

  return { ...data, isLoading }
}
