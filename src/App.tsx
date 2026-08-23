import { useEffect, useRef, useState } from "react"
import { MessageList } from "@/components/chat/MessageList"
import { ChatInput } from "@/components/chat/ChatInput"
import { JarvisModeToggle } from "@/components/chat/JarvisModeToggle"
import { Badge } from "@/components/ui/badge"
import { useChat } from "@/hooks/useChat"
import { useTextToSpeech } from "@/hooks/useTextToSpeech"
import { useWakeWordAssistant } from "@/hooks/useWakeWordAssistant"
import { Header } from "@/components/dashboard/Header"
import { GmailPanel } from "@/components/dashboard/GmailPanel"
import { OutlookPanel } from "@/components/dashboard/OutlookPanel"
import { HoldingsPanel } from "@/components/dashboard/HoldingsPanel"
import { PhotoMemories } from "@/components/dashboard/PhotoMemories"
import { Logo } from "@/components/Logo"
import { Bot } from "lucide-react"

function App() {
  const [input, setInput] = useState("")
  const { messages, sendMessage, isStreaming, stop, error } = useChat()
  const { isSupported: isTtsSupported, isSpeaking, speak } = useTextToSpeech()
  const wakeWord = useWakeWordAssistant((command) => {
    void sendMessage(command)
  })
  const { enabled: wakeEnabled, pauseForSpeech, resumeAfterSpeech, armFollowUp } = wakeWord

  const wasStreamingRef = useRef(false)
  useEffect(() => {
    const justFinished = wasStreamingRef.current && !isStreaming
    if (justFinished) {
      console.log("[speak-trigger] stream just finished. wakeEnabled:", wakeEnabled)
      if (wakeEnabled) {
        const last = messages[messages.length - 1]
        console.log("[speak-trigger] last message:", last?.role, JSON.stringify(last?.content.slice(0, 60)))
        if (last && last.role === "assistant" && last.content.trim()) {
          pauseForSpeech()
          speak(last.content, () => {
            resumeAfterSpeech()
            armFollowUp()
          })
        } else {
          console.log("[speak-trigger] no usable assistant message to speak")
        }
      }
    }
    wasStreamingRef.current = isStreaming
  }, [isStreaming, messages, wakeEnabled, pauseForSpeech, resumeAfterSpeech, armFollowUp, speak])

  const handleSubmit = () => {
    if (!input.trim() || isStreaming) return
    void sendMessage(input)
    setInput("")
  }

  return (
    <>
      <Header />
      <Logo />
      <GmailPanel />
      <OutlookPanel />
      <HoldingsPanel />
      <PhotoMemories />
      <div className="bg-background border-border fixed right-4 bottom-4 flex h-[calc((100vh-6.5rem)/2)] min-h-[220px] w-[calc(25%-2rem)] min-w-[260px] flex-col overflow-hidden rounded-2xl border shadow-2xl">
        <header className="border-border flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="bg-primary flex h-8 w-8 items-center justify-center rounded-full">
              <Bot className="text-primary-foreground h-4 w-4" />
            </div>
            <span className="font-semibold">Assistant</span>
          </div>
          <div className="flex items-center gap-2">
            <JarvisModeToggle
              isSupported={wakeWord.isSupported && isTtsSupported}
              enabled={wakeWord.enabled}
              status={wakeWord.status}
              isSpeaking={isSpeaking}
              onToggle={wakeWord.toggle}
            />
            <Badge className="bg-emerald-600 text-white dark:bg-emerald-500">Live</Badge>
          </div>
        </header>

        <main className="min-h-0 flex-1">
          <MessageList messages={messages} isStreaming={isStreaming} />
        </main>

        {(error || wakeWord.error) && (
          <div className="border-destructive/30 bg-destructive/10 text-destructive border-t px-4 py-2 text-sm">
            {error || wakeWord.error}
          </div>
        )}

        {wakeWord.enabled && wakeWord.status === "awaiting-command" && (
          <div className="border-t border-blue-500/30 bg-blue-500/10 px-4 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            Listening for your command&hellip;
          </div>
        )}

        {wakeWord.enabled && wakeWord.lastHeard && (
          <div className="border-border text-muted-foreground border-t px-4 py-1.5 text-xs">
            Heard: &ldquo;{wakeWord.lastHeard}&rdquo;
          </div>
        )}

        <ChatInput
          value={input}
          onChange={setInput}
          onSubmit={handleSubmit}
          isStreaming={isStreaming}
          onStop={stop}
        />
      </div>
    </>
  )
}

export default App
