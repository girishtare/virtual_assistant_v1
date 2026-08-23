import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from "react"
import { usePhotoMemories, type MemoryPhoto } from "@/hooks/usePhotoMemories"
import { formatDate, formatMonthYear } from "@/lib/format"
import { CalendarDays, ChevronLeft, ChevronRight, Images, Loader2 } from "lucide-react"

const SWIPE_THRESHOLD = 60
const EXIT_DISTANCE = 320
const STACK_DEPTH = 4
const MAX_THUMBNAIL_ATTEMPTS = 3

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + delta)
  return next
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function fromDateInputValue(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  return new Date(y, m - 1, d)
}

function ordinalSuffix(day: number): string {
  if (day % 10 === 1 && day % 100 !== 11) return "st"
  if (day % 10 === 2 && day % 100 !== 12) return "nd"
  if (day % 10 === 3 && day % 100 !== 13) return "rd"
  return "th"
}

function formatOrdinalDayMonth(date: Date): string {
  const day = date.getDate()
  const month = date.toLocaleDateString(undefined, { month: "short" })
  return `${day}${ordinalSuffix(day)} ${month}`
}

// OneDrive Files On-Demand sometimes hasn't downloaded a photo's bytes yet on
// the first request, which the backend surfaces as a load failure — that
// resolves itself moments later, so retry a couple of times with backoff
// before giving up and showing a placeholder.
function PhotoThumbnail({ id, year }: { id: string; year: number }) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  const handleError = () => {
    if (attempt + 1 >= MAX_THUMBNAIL_ATTEMPTS) {
      setFailed(true)
      return
    }
    setTimeout(() => setAttempt((a) => a + 1), 1000 * (attempt + 1))
  }

  if (failed) {
    return (
      <div className="text-muted-foreground flex h-full w-full items-center justify-center">
        <Images className="h-6 w-6" />
      </div>
    )
  }

  return (
    <img
      key={attempt}
      src={`/api/photos/file/${id}${attempt > 0 ? `?retry=${attempt}` : ""}`}
      alt={`Photo from ${year}`}
      draggable={false}
      className="bg-background h-full w-full object-contain"
      onError={handleError}
    />
  )
}

export function PhotoMemories() {
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()))
  const todayTrackerRef = useRef(new Date().toDateString())

  // If the panel stays open across midnight while pinned to "today", roll
  // forward to the new today — but leave a manually-picked date alone.
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date()
      setSelectedDate((current) => {
        if (current.toDateString() !== todayTrackerRef.current) return current
        if (now.toDateString() === todayTrackerRef.current) return current
        todayTrackerRef.current = now.toDateString()
        return startOfDay(now)
      })
    }, 60_000)
    return () => clearInterval(interval)
  }, [])

  const { photos, indexing, isLoading, scanProgress } = usePhotoMemories(selectedDate)
  const now = new Date()
  // Year is irrelevant here — the backend matches on month/day only, so a
  // different-year pick of today's month/day is still "On This Day".
  const isToday =
    selectedDate.getMonth() === now.getMonth() && selectedDate.getDate() === now.getDate()

  const shiftDay = (delta: number) => setSelectedDate((current) => addDays(current, delta))

  const onDateInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const parsed = fromDateInputValue(e.target.value)
    if (parsed) setSelectedDate(parsed)
  }

  const [currentIndex, setCurrentIndex] = useState(0)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null)

  const pointerStartX = useRef(0)
  const wheelCooldown = useRef(false)
  const trackRef = useRef<HTMLDivElement>(null)

  // Safety net: the background indexer can still be running, so the photo
  // list for a day already being viewed can shrink between polls — keep
  // currentIndex in bounds for whatever list is current.
  useEffect(() => {
    setCurrentIndex((i) => Math.min(i, Math.max(0, photos.length - 1)))
  }, [photos.length])

  // Default to last year's photo rather than the oldest one on file — "on
  // this day" is about looking back one year, not decades. Re-applied on
  // every fetch (not just once) because the background indexer can still be
  // filling in this day's list, so last year's photo may not exist yet on
  // the first pass — but stop as soon as the user starts browsing manually,
  // so this doesn't yank them back mid-swipe.
  const autoPositionRef = useRef(true)
  useEffect(() => {
    autoPositionRef.current = true
  }, [selectedDate])

  useEffect(() => {
    if (!autoPositionRef.current || photos.length === 0) return
    const lastYear = new Date().getFullYear() - 1
    const lastYearIndex = photos.findIndex((p) => p.year === lastYear)
    setCurrentIndex(lastYearIndex !== -1 ? lastYearIndex : photos.length - 1)
  }, [photos])

  const goTo = (index: number) => {
    autoPositionRef.current = false
    setCurrentIndex(Math.max(0, Math.min(photos.length - 1, index)))
  }

  const advance = (dir: "left" | "right") => {
    const next = dir === "left" ? currentIndex + 1 : currentIndex - 1
    if (next < 0 || next >= photos.length) {
      setDragX(0)
      return
    }
    autoPositionRef.current = false
    setExitDir(dir)
    setDragX(dir === "left" ? -EXIT_DISTANCE : EXIT_DISTANCE)
    setTimeout(() => {
      setCurrentIndex(next)
      setExitDir(null)
      setDragX(0)
    }, 220)
  }

  const onPointerDown = (e: PointerEvent) => {
    if (exitDir) return
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    pointerStartX.current = e.clientX
    setDragging(true)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return
    setDragX(e.clientX - pointerStartX.current)
  }

  const onPointerUp = () => {
    if (!dragging) return
    setDragging(false)
    if (dragX <= -SWIPE_THRESHOLD) advance("left")
    else if (dragX >= SWIPE_THRESHOLD) advance("right")
    else setDragX(0)
  }

  const onWheel = (e: WheelEvent) => {
    if (wheelCooldown.current) return
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(delta) < 15) return
    advance(delta > 0 ? "left" : "right")
    wheelCooldown.current = true
    setTimeout(() => {
      wheelCooldown.current = false
    }, 350)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") advance("left")
    else if (e.key === "ArrowLeft") advance("right")
  }

  const seekFromClientX = (clientX: number) => {
    const track = trackRef.current
    if (!track || photos.length < 2) return
    const rect = track.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    goTo(Math.round(ratio * (photos.length - 1)))
  }

  const onTrackPointerDown = (e: PointerEvent) => {
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    seekFromClientX(e.clientX)
  }

  const onTrackPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 1) return
    seekFromClientX(e.clientX)
  }

  const yearTicks = useMemo(() => {
    const seen = new Set<number>()
    const ticks: { index: number; year: number }[] = []
    photos.forEach((p, i) => {
      if (!seen.has(p.year)) {
        seen.add(p.year)
        ticks.push({ index: i, year: p.year })
      }
    })
    return ticks
  }, [photos])

  const current = photos[currentIndex] as MemoryPhoto | undefined
  const thumbPercent = photos.length > 1 ? (currentIndex / (photos.length - 1)) * 100 : 0

  return (
    <div className="bg-background border-border fixed top-[4.5rem] right-4 flex h-[calc((100vh-6.5rem)/2)] min-h-[220px] w-[calc(25%-2rem)] min-w-[260px] flex-col overflow-hidden rounded-2xl border shadow-2xl">
      <div className="border-border flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Images className="text-muted-foreground h-5 w-5 shrink-0" />
          <span className="text-foreground truncate text-sm font-semibold">
            Photo Memories - {isToday ? "On This Day" : formatOrdinalDayMonth(selectedDate)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => shiftDay(-1)}
            className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-md p-1 transition-colors"
            aria-label="Previous day"
            title="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <label
            className="text-muted-foreground hover:text-foreground hover:bg-muted relative flex cursor-pointer items-center rounded-md p-1 transition-colors"
            title="Pick a date"
          >
            <CalendarDays className="h-4 w-4" />
            <input
              type="date"
              value={toDateInputValue(selectedDate)}
              max={toDateInputValue(new Date())}
              onChange={onDateInputChange}
              aria-label="Pick a date"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <button
            type="button"
            onClick={() => shiftDay(1)}
            disabled={isToday}
            className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-md p-1 transition-colors disabled:pointer-events-none disabled:opacity-30"
            aria-label="Next day"
            title="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3">
        {isLoading || (indexing && photos.length === 0) ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
            <span className="text-muted-foreground text-sm">
              {indexing ? "Indexing your Pictures folder…" : "Loading…"}
            </span>
            {indexing && scanProgress && scanProgress.total > 0 && (
              <span className="text-muted-foreground text-xs">
                {scanProgress.scanned.toLocaleString()} / {scanProgress.total.toLocaleString()}
              </span>
            )}
          </div>
        ) : photos.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Images className="text-muted-foreground h-6 w-6" />
            <span className="text-muted-foreground text-sm">No photos from this day</span>
          </div>
        ) : (
          <>
            {/* Timeline bar */}
            <div className="mb-3 px-1 pt-1 select-none">
              <div
                ref={trackRef}
                onPointerDown={onTrackPointerDown}
                onPointerMove={onTrackPointerMove}
                className="bg-muted relative h-1.5 cursor-pointer rounded-full"
              >
                {yearTicks.map((t) => (
                  <div
                    key={t.year}
                    className="bg-border absolute top-1/2 h-2 w-px -translate-y-1/2"
                    style={{ left: `${(t.index / Math.max(1, photos.length - 1)) * 100}%` }}
                  />
                ))}
                <div
                  className="bg-primary border-background absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow"
                  style={{ left: `${thumbPercent}%` }}
                />
              </div>
              <div className="text-muted-foreground mt-1 flex justify-between text-[10px] font-medium">
                <span>{formatMonthYear(new Date(photos[0].takenAt))}</span>
                <span className="text-foreground">
                  {current ? formatMonthYear(new Date(current.takenAt)) : ""}
                </span>
                <span>{formatMonthYear(new Date(photos[photos.length - 1].takenAt))}</span>
              </div>
            </div>

            {/* Photo stack */}
            <div
              className="relative min-h-0 flex-1 touch-none outline-none"
              tabIndex={0}
              onWheel={onWheel}
              onKeyDown={onKeyDown}
            >
              {photos
                .slice(currentIndex, currentIndex + STACK_DEPTH)
                .map((photo, depth) => {
                  const isTop = depth === 0
                  const translateX = isTop ? dragX : 0
                  const rotate = isTop ? dragX / 18 : depth % 2 === 0 ? 2.5 : -2.5
                  const style: CSSProperties = {
                    transform: `translate(${translateX + depth * 6}px, ${depth * 8}px) rotate(${rotate}deg) scale(${1 - depth * 0.05})`,
                    opacity: depth === 0 ? 1 : Math.max(0.35, 1 - depth * 0.28),
                    zIndex: STACK_DEPTH - depth,
                    transition: isTop && dragging ? "none" : "transform 220ms ease, opacity 220ms ease",
                    cursor: isTop ? "grab" : "default",
                  }
                  return (
                    <div
                      key={photo.id}
                      className="border-border bg-muted absolute inset-0 overflow-hidden rounded-xl border shadow-lg"
                      style={style}
                      onPointerDown={isTop ? onPointerDown : undefined}
                      onPointerMove={isTop ? onPointerMove : undefined}
                      onPointerUp={isTop ? onPointerUp : undefined}
                      onPointerCancel={isTop ? onPointerUp : undefined}
                    >
                      <PhotoThumbnail id={photo.id} year={photo.year} />
                    </div>
                  )
                })
                .reverse()}
            </div>

            {/* Footer: caption + prev/next */}
            <div className="mt-2 flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => advance("right")}
                disabled={currentIndex === 0}
                className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                aria-label="Older photo"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-muted-foreground text-xs font-medium">
                {current ? formatDate(new Date(current.takenAt)) : ""} · {currentIndex + 1}/
                {photos.length}
              </span>
              <button
                type="button"
                onClick={() => advance("left")}
                disabled={currentIndex === photos.length - 1}
                className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                aria-label="Newer photo"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
