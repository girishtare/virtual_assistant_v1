import { useCallback, useEffect, useRef, useState } from "react"
import type { RecognitionInstance } from "@/lib/speechRecognitionTypes"

export function useSpeechRecognition({
  onResult,
}: {
  onResult: (transcript: string) => void
}) {
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recognitionRef = useRef<RecognitionInstance | null>(null)
  const onResultRef = useRef(onResult)

  useEffect(() => {
    onResultRef.current = onResult
  }, [onResult])

  const isSupported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition)

  useEffect(() => {
    if (!isSupported) return
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Ctor) return

    const recognition = new Ctor()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = "en-US"

    recognition.onresult = (event) => {
      let transcript = ""
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript
      }
      onResultRef.current(transcript)
    }
    recognition.onend = () => setIsListening(false)
    recognition.onerror = (event) => {
      setError(
        event.error === "not-allowed"
          ? "Microphone access was denied."
          : `Voice input error: ${event.error}`,
      )
      setIsListening(false)
    }

    recognitionRef.current = recognition
    return () => recognition.stop()
  }, [isSupported])

  const start = useCallback(() => {
    if (!recognitionRef.current || isListening) return
    setError(null)
    setIsListening(true)
    recognitionRef.current.start()
  }, [isListening])

  const stop = useCallback(() => {
    recognitionRef.current?.stop()
    setIsListening(false)
  }, [])

  return { isSupported, isListening, start, stop, error }
}
