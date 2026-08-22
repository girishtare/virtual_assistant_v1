import { useRef, type KeyboardEvent } from "react"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { ArrowUp, Square, Mic } from "lucide-react"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { cn } from "@/lib/utils"

export function ChatInput({
  value,
  onChange,
  onSubmit,
  isStreaming,
  onStop,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  isStreaming: boolean
  onStop: () => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const baseTextRef = useRef("")

  const {
    isSupported: isVoiceSupported,
    isListening,
    start: startListening,
    stop: stopListening,
    error: voiceError,
  } = useSpeechRecognition({
    onResult: (transcript) => {
      const base = baseTextRef.current
      onChange(base ? `${base} ${transcript}` : transcript)
    },
  })

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (value.trim() && !isStreaming) onSubmit()
    }
  }

  const handleMicClick = () => {
    if (isListening) {
      stopListening()
      return
    }
    baseTextRef.current = value.trim()
    startListening()
  }

  return (
    <div className="border-border bg-background flex flex-col gap-1 border-t p-4">
      <div className="flex items-end gap-2">
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isListening ? "Listening..." : "Message your assistant..."}
          rows={1}
          className="max-h-40 min-h-10 flex-1 resize-none"
        />
        <Button
          type="button"
          size="icon"
          variant={isListening ? "destructive" : "outline"}
          disabled={!isVoiceSupported || isStreaming}
          onClick={handleMicClick}
          aria-label={isListening ? "Stop voice input" : "Start voice input"}
          title={
            isVoiceSupported
              ? undefined
              : "Voice input isn't supported in this browser. Try Chrome or Edge."
          }
          className={cn(isListening && "animate-pulse")}
        >
          <Mic className="h-4 w-4" />
        </Button>
        {isStreaming ? (
          <Button size="icon" onClick={onStop} aria-label="Stop generating">
            <Square className="h-4 w-4 fill-current" />
          </Button>
        ) : (
          <Button
            size="icon"
            disabled={!value.trim()}
            onClick={onSubmit}
            aria-label="Send message"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </div>
      {voiceError && <p className="text-destructive text-xs">{voiceError}</p>}
    </div>
  )
}
