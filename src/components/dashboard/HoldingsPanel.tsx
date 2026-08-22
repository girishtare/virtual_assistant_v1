import { useKiteHoldings } from "@/hooks/useKiteHoldings"
import { cn } from "@/lib/utils"
import kiteLogo from "@/assets/kite-logo.png"
import { TrendingUp, Activity } from "lucide-react"

function formatINR(value: number): string {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 0 })
}

export function HoldingsPanel() {
  const { data, connect } = useKiteHoldings()
  const isConnected = Boolean(data?.connected)
  const isProfit = (data?.totalPnl ?? 0) >= 0
  const topMovers = data?.connected
    ? [...data.holdings].sort((a, b) => b.dayChangePercent - a.dayChangePercent).slice(0, 5)
    : []

  return (
    <div className="bg-background border-border fixed bottom-4 left-1/2 flex h-1/4 min-h-[170px] w-1/2 min-w-[420px] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl">
      <div className="border-border flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <img src={kiteLogo} alt="Kite" className="h-8 w-8 rounded-full object-contain" />
          <span className="text-foreground text-sm font-semibold">Kite Holdings</span>
        </div>
        {isConnected && data && (
          <span
            className={cn(
              "text-xs font-semibold",
              isProfit ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400",
            )}
          >
            {isProfit ? "+" : ""}
            &#8377;{formatINR(data.totalPnl)} ({isProfit ? "+" : ""}
            {data.totalPnlPercent.toFixed(2)}%)
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left half: invested holdings */}
        <div className="border-border min-w-0 flex-1 overflow-y-auto border-r p-4">
          {!isConnected || !data ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <TrendingUp className="text-muted-foreground h-6 w-6" />
              <span className="text-muted-foreground text-sm">Not connected</span>
              <button
                type="button"
                onClick={connect}
                className="bg-primary text-primary-foreground rounded-md px-3 py-1 text-xs font-medium"
              >
                Connect
              </button>
            </div>
          ) : (
            <>
              <p className="text-muted-foreground mb-3 text-xs">
                Invested &#8377;{formatINR(data.totalInvested)} &rarr; Current &#8377;
                {formatINR(data.totalCurrentValue)}
              </p>
              <div className="space-y-1.5 text-xs">
                {data.holdings.map((h) => {
                  const holdingProfit = h.pnl >= 0
                  return (
                    <div key={h.symbol} className="flex items-center justify-between">
                      <span className="text-foreground">
                        {h.symbol}{" "}
                        <span className="text-muted-foreground">&times;{h.quantity}</span>
                      </span>
                      <span
                        className={cn(
                          "font-medium",
                          holdingProfit
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400",
                        )}
                      >
                        {holdingProfit ? "+" : ""}
                        &#8377;{formatINR(h.pnl)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {/* Right half: top 5 movers among current holdings — factual, not a recommendation.
            Market-wide quotes aren't available: this Kite Connect app lacks quote API
            permission (PermissionException on /quote, /quote/ltp, /quote/ohlc), even
            though portfolio/holdings access works. */}
        <div className="min-w-0 flex-1 overflow-y-auto p-4">
          {!isConnected ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Activity className="text-muted-foreground h-5 w-5" />
              <span className="text-muted-foreground text-xs">Connect Kite to see today's movers</span>
            </div>
          ) : (
            <>
              <p className="text-muted-foreground mb-3 flex items-center gap-1.5 text-xs font-medium">
                <Activity className="h-3.5 w-3.5" />
                Top 5 Movers
              </p>
              <div className="space-y-1.5 text-xs">
                {topMovers.map((h) => {
                  const isUp = h.dayChangePercent >= 0
                  return (
                    <div key={h.symbol} className="flex items-center justify-between">
                      <span className="text-foreground">{h.symbol}</span>
                      <span
                        className={cn(
                          "font-medium",
                          isUp
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400",
                        )}
                      >
                        {isUp ? "+" : ""}
                        {h.dayChangePercent.toFixed(2)}%
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
