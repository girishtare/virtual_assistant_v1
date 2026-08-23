import { useCallback, useEffect, useRef, useState } from "react"
import type { RecognitionInstance } from "@/lib/speechRecognitionTypes"

export type WakeStatus = "off" | "listening" | "awaiting-command" | "paused"

const WAKE_PATTERN = /\bhey,?\s*jarvis\b[,.:!]?\s*(.*)/i
const COMMAND_TIMEOUT_MS = 15000

export function useWakeWordAssistant(onCommand: (text: string) => void) {
  const [enabled, setEnabled] = useState(false)
  const [status, setStatus] = useState<WakeStatus>("off")
  const [error, setError] = useState<string | null>(null)
  const [lastHeard, setLastHeard] = useState<string | null>(null)

  const recognitionRef = useRef<RecognitionInstance | null>(null)
  const enabledRef = useRef(false)
  const pausedRef = useRef(false)
  const awaitingRef = useRef(false)
  const commandTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onCommandRef = useRef(onCommand)

  useEffect(() => {
    onCommandRef.current = onCommand
  }, [onCommand])

  const isSupported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition)

  const clearCommandTimeout = () => {
    if (commandTimeoutRef.current) {
      clearTimeout(commandTimeoutRef.current)
      commandTimeoutRef.current = null
    }
  }

  // Stable (empty-dep) so it can be called from the recognition effect below
  // without being listed as a dependency — same pattern as onCommandRef.
  const beginAwaitingCommand = useCallback(() => {
    awaitingRef.current = true
    setStatus("awaiting-command")
    clearCommandTimeout()
    commandTimeoutRef.current = setTimeout(() => {
      console.log("[wake-word] awaiting-command window expired with no follow-up")
      awaitingRef.current = false
      setStatus("listening")
    }, COMMAND_TIMEOUT_MS)
  }, [])

  useEffect(() => {
    if (!isSupported) return
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Ctor) return

    const recognition = new Ctor()
    recognition.continuous = true
    recognition.interimResults = false
    recognition.lang = "en-US"

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (!result.isFinal) continue
        const transcript = result[0].transcript.trim()
        if (!transcript) continue

        setLastHeard(transcript)
        console.log("[wake-word] heard:", JSON.stringify(transcript))

        if (awaitingRef.current) {
          console.log("[wake-word] treating as command (awaiting):", JSON.stringify(transcript))
          clearCommandTimeout()
          awaitingRef.current = false
          setStatus("listening")
          onCommandRef.current(transcript)
          continue
        }

        const match = transcript.match(WAKE_PATTERN)
        if (!match) continue

        const trailing = match[1]?.trim()
        if (trailing) {
          console.log("[wake-word] wake word + command in one breath:", JSON.stringify(trailing))
          onCommandRef.current(trailing)
        } else {
          console.log("[wake-word] wake word alone — awaiting command for", COMMAND_TIMEOUT_MS, "ms")
          beginAwaitingCommand()
        }
      }
    }

    recognition.onend = () => {
      console.log("[wake-word] recognition ended. enabled:", enabledRef.current, "paused:", pausedRef.current)
      if (enabledRef.current && !pausedRef.current) {
        try {
          recognition.start()
          console.log("[wake-word] auto-restarted")
        } catch (err) {
          console.log("[wake-word] restart failed:", err)
        }
      }
    }

    recognition.onerror = (event) => {
      console.log("[wake-word] error:", event.error)
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        // Permission denied — stop retrying instead of looping forever.
        enabledRef.current = false
        pausedRef.current = true
        setEnabled(false)
        setStatus("off")
        setError("Microphone access was denied.")
      }
      // Other errors (e.g. transient "no-speech") recover via onend's auto-restart.
    }

    recognitionRef.current = recognition
    return () => {
      enabledRef.current = false
      recognition.onend = null
      recognition.abort()
      clearCommandTimeout()
    }
  }, [isSupported])

  const start = useCallback(() => {
    console.log("[wake-word] start() called. recognitionRef set:", !!recognitionRef.current)
    if (!recognitionRef.current) return
    enabledRef.current = true
    pausedRef.current = false
    setEnabled(true)
    setStatus("listening")
    setError(null)
    try {
      recognitionRef.current.start()
    } catch {
      // already running; safe to ignore
    }
  }, [])

  const stopListening = useCallback(() => {
    enabledRef.current = false
    pausedRef.current = true
    awaitingRef.current = false
    clearCommandTimeout()
    setEnabled(false)
    setStatus("off")
    recognitionRef.current?.abort()
  }, [])

  const toggle = useCallback(() => {
    if (enabledRef.current) stopListening()
    else start()
  }, [start, stopListening])

  // Mute the mic while the assistant is speaking so it doesn't hear its
  // own voice through the speakers and misfire on itself.
  const pauseForSpeech = useCallback(() => {
    if (!enabledRef.current) return
    pausedRef.current = true
    setStatus("paused")
    recognitionRef.current?.stop()
  }, [])

  const resumeAfterSpeech = useCallback(() => {
    if (!enabledRef.current) return
    pausedRef.current = false
    setStatus("listening")
    try {
      recognitionRef.current?.start()
    } catch {
      // already running; safe to ignore
    }
  }, [])

  // Right after the assistant finishes speaking, the mic needs a moment to
  // warm back up — if the user replies immediately, the "Hey Jarvis" prefix
  // is often clipped and the follow-up is heard but silently dropped since
  // it no longer matches WAKE_PATTERN. Arming the same awaiting-command
  // window used for a bare "Hey Jarvis" lets a wake-word-less follow-up
  // still count as a command for a few seconds after each response.
  const armFollowUp = useCallback(() => {
    if (!enabledRef.current) return
    beginAwaitingCommand()
  }, [beginAwaitingCommand])

  return {
    isSupported,
    enabled,
    status,
    error,
    lastHeard,
    toggle,
    pauseForSpeech,
    resumeAfterSpeech,
    armFollowUp,
  }
}
