import { clearKiteAccessToken, getKiteAccessToken } from "./tokenStore.js"
import { drain } from "./httpUtil.js"

const KITE_API_KEY = process.env.KITE_API_KEY

interface KiteHolding {
  tradingsymbol: string
  quantity: number
  average_price: number
  last_price: number
  pnl: number
  day_change_percentage: number
}

export interface HoldingsSummary {
  connected: true
  holdings: {
    symbol: string
    quantity: number
    avgPrice: number
    lastPrice: number
    investedValue: number
    currentValue: number
    pnl: number
    dayChangePercent: number
  }[]
  totalInvested: number
  totalCurrentValue: number
  totalPnl: number
  totalPnlPercent: number
}

export async function getKiteHoldings(): Promise<HoldingsSummary | null> {
  const accessToken = getKiteAccessToken()
  if (!accessToken || !KITE_API_KEY) return null

  try {
    const res = await fetch("https://api.kite.trade/portfolio/holdings", {
      headers: {
        Authorization: `token ${KITE_API_KEY}:${accessToken}`,
        "X-Kite-Version": "3",
      },
    })

    if (res.status === 401 || res.status === 403) {
      await drain(res)
      clearKiteAccessToken()
      return null
    }
    if (!res.ok) {
      await drain(res)
      return null
    }

    const body = (await res.json()) as { data?: KiteHolding[] }
    const holdings = body.data ?? []

    const mapped = holdings.map((h) => {
      const investedValue = h.average_price * h.quantity
      const currentValue = h.last_price * h.quantity
      return {
        symbol: h.tradingsymbol,
        quantity: h.quantity,
        avgPrice: h.average_price,
        lastPrice: h.last_price,
        investedValue,
        currentValue,
        pnl: h.pnl,
        dayChangePercent: h.day_change_percentage,
      }
    })

    const totalInvested = mapped.reduce((sum, h) => sum + h.investedValue, 0)
    const totalCurrentValue = mapped.reduce((sum, h) => sum + h.currentValue, 0)
    const totalPnl = mapped.reduce((sum, h) => sum + h.pnl, 0)

    return {
      connected: true,
      holdings: mapped,
      totalInvested,
      totalCurrentValue,
      totalPnl,
      totalPnlPercent: totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0,
    }
  } catch {
    return null
  }
}
