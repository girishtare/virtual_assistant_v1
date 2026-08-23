import { useCallback, useEffect, useState } from "react"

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

export function usePhotoMemories(date: Date) {
  const [data, setData] = useState<PhotoMemoriesData>(DEFAULT_DATA)
  const [isLoading, setIsLoading] = useState(true)
  const month = date.getMonth() + 1
  const day = date.getDate()

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/photos/on-this-day?month=${month}&day=${day}`)
      if (!res.ok) return
      const json = (await res.json()) as PhotoMemoriesData
      setData(json)
    } catch {
      // network hiccup; keep last known data
    } finally {
      setIsLoading(false)
    }
  }, [month, day])

  useEffect(() => {
    setIsLoading(true)
    void refresh()

    const indexingPoll = setInterval(() => {
      setData((current) => {
        if (current.indexing) void refresh()
        return current
      })
    }, INDEXING_POLL_MS)

    window.addEventListener("focus", refresh)
    return () => {
      clearInterval(indexingPoll)
      window.removeEventListener("focus", refresh)
    }
  }, [refresh])

  return { ...data, isLoading }
}
