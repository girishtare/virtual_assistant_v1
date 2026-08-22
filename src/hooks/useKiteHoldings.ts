import { useCallback, useEffect, useState } from "react"

interface Holding {
  symbol: string
  quantity: number
  avgPrice: number
  lastPrice: number
  investedValue: number
  currentValue: number
  pnl: number
  dayChangePercent: number
}

interface HoldingsData {
  connected: boolean
  holdings: Holding[]
  totalInvested: number
  totalCurrentValue: number
  totalPnl: number
  totalPnlPercent: number
}

const POLL_INTERVAL_MS = 60_000

export function useKiteHoldings() {
  const [data, setData] = useState<HoldingsData | null>(null)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/kite/holdings")
      if (!res.ok) return
      const json = (await res.json()) as HoldingsData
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

  const connect = useCallback(() => {
    window.open("/api/auth/kite", "_blank", "width=520,height=680")
  }, [])

  return { data, connect }
}
