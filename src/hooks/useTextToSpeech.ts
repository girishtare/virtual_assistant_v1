import { useCallback, useState } from "react"

export function useTextToSpeech() {
  const [isSpeaking, setIsSpeaking] = useState(false)

  const isSupported = typeof window !== "undefined" && "speechSynthesis" in window

  const speak = useCallback(
    (text: string, onEnd?: () => void) => {
      console.log("[tts] speak() called. isSupported:", isSupported, "text:", JSON.stringify(text.slice(0, 60)))
      if (!isSupported || !text.trim()) {
        console.log("[tts] bailing early — unsupported or empty text")
        onEnd?.()
        return
      }

      // Only cancel if something is actually queued/speaking — calling
      // cancel() on an idle synth can put Chrome's queue into a bad state
      // where the next speak() is silently dropped.
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        console.log("[tts] cancelling in-progress speech first")
        window.speechSynthesis.cancel()
      }

      const utterance = new SpeechSynthesisUtterance(text)
      utterance.onstart = () => {
        console.log("[tts] utterance started")
        setIsSpeaking(true)
      }
      utterance.onend = () => {
        console.log("[tts] utterance ended")
        setIsSpeaking(false)
        onEnd?.()
      }
      utterance.onerror = (event) => {
        console.log("[tts] utterance error:", event.error)
        setIsSpeaking(false)
        onEnd?.()
      }
      window.speechSynthesis.speak(utterance)
      console.log(
        "[tts] speak() dispatched. speaking:",
        window.speechSynthesis.speaking,
        "pending:",
        window.speechSynthesis.pending,
      )
    },
    [isSupported],
  )

  const stop = useCallback(() => {
    if (!isSupported) return
    window.speechSynthesis.cancel()
    setIsSpeaking(false)
  }, [isSupported])

  return { isSupported, isSpeaking, speak, stop }
}
