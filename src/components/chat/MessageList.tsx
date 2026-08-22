import { useEffect, useRef } from "react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ChatMessage } from "@/components/chat/ChatMessage"
import type { Message } from "@/lib/types"
import { Sparkles } from "lucide-react"

export function MessageList({
  messages,
  isStreaming,
}: {
  messages: Message[]
  isStreaming: boolean
}) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  if (messages.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <div className="bg-muted flex h-12 w-12 items-center justify-center rounded-full">
          <Sparkles className="text-muted-foreground h-6 w-6" />
        </div>
        <div>
          <p className="text-foreground font-medium">How can I help you today?</p>
          <p className="text-muted-foreground text-sm">
            Ask me anything to get started.
          </p>
        </div>
      </div>
    )
  }

  const lastMessage = messages[messages.length - 1]
  const isLastPending =
    isStreaming && lastMessage.role === "assistant" && lastMessage.content === ""

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col py-2">
        {messages.map((message) => (
          <ChatMessage
            key={message.id}
            message={message}
            isPending={message.id === lastMessage.id && isLastPending}
          />
        ))}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  )
}
