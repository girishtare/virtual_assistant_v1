import { cn } from "@/lib/utils"
import { Mic, MicOff } from "lucide-react"
import type { WakeStatus } from "@/hooks/useWakeWordAssistant"

export function JarvisModeToggle({
  isSupported,
  enabled,
  status,
  isSpeaking,
  onToggle,
}: {
  isSupported: boolean
  enabled: boolean
  status: WakeStatus
  isSpeaking: boolean
  onToggle: () => void
}) {
  const title = !isSupported
    ? "Voice mode isn't supported in this browser. Try Chrome or Edge."
    : !enabled
      ? 'Turn on always-listening voice mode ("Hey Jarvis")'
      : isSpeaking
        ? "Speaking..."
        : status === "awaiting-command"
          ? "Listening for your command..."
          : 'Listening for "Hey Jarvis"'

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!isSupported}
      title={title}
      aria-label={title}
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        enabled
          ? isSpeaking
            ? "animate-pulse bg-purple-500 text-white"
            : status === "awaiting-command"
              ? "animate-pulse bg-blue-500 text-white"
              : "bg-emerald-500 text-white"
          : "bg-muted text-muted-foreground",
      )}
    >
      {enabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
    </button>
  )
}
