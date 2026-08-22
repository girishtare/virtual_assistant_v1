import { useClock } from "@/hooks/useClock"
import { formatDate, formatTime, getGreeting } from "@/lib/format"
import { ThemeToggle } from "@/components/ThemeToggle"

const USER_NAME = "Girish"

export function Header() {
  const now = useClock()

  return (
    <header className="bg-background/95 border-border fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between border-b px-6 backdrop-blur">
      <div className="flex items-center gap-3 text-sm">
        <span className="text-foreground font-semibold">
          {getGreeting(now)}, {USER_NAME}
        </span>
        <span className="text-muted-foreground">|</span>
        <span className="text-muted-foreground font-mono">
          {formatDate(now)} {formatTime(now)}
        </span>
      </div>
      <ThemeToggle />
    </header>
  )
}
