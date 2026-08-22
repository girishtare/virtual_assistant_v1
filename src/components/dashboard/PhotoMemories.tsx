import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from "react"
import { usePhotoMemories, type MemoryPhoto } from "@/hooks/usePhotoMemories"
import { formatDate } from "@/lib/format"
import { ChevronLeft, ChevronRight, Images, Loader2 } from "lucide-react"

const SWIPE_THRESHOLD = 60
const EXIT_DISTANCE = 320
const STACK_DEPTH = 4

export function PhotoMemories() {
  const { photos, indexing, isLoading, scanProgress } = usePhotoMemories()

  const [currentIndex, setCurrentIndex] = useState(0)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null)

  const pointerStartX = useRef(0)
  const wheelCooldown = useRef(false)
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCurrentIndex((i) => Math.min(i, Math.max(0, photos.length - 1)))
  }, [photos.length])

  const goTo = (index: number) => {
    setCurrentIndex(Math.max(0, Math.min(photos.length - 1, index)))
  }

  const advance = (dir: "left" | "right") => {
    const next = dir === "left" ? currentIndex + 1 : currentIndex - 1
    if (next < 0 || next >= photos.length) {
      setDragX(0)
      return
    }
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
      <div className="border-border flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Images className="text-muted-foreground h-5 w-5" />
          <span className="text-foreground text-sm font-semibold">On This Day</span>
        </div>
        {photos.length > 0 && (
          <span className="text-muted-foreground text-xs font-semibold">
            {photos.length} photo{photos.length === 1 ? "" : "s"}
          </span>
        )}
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
                <span>{photos[0].year}</span>
                <span className="text-foreground">{current?.year}</span>
                <span>{photos[photos.length - 1].year}</span>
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
                      <img
                        src={`/api/photos/file/${photo.id}`}
                        alt={`Photo from ${photo.year}`}
                        draggable={false}
                        className="h-full w-full object-cover"
                      />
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
