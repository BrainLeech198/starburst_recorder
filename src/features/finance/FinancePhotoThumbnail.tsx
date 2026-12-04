import { useEffect, useRef, useState } from 'react'
import financePlaceholder from '@/assets/placeholders/finance.jpg'
import PhotoPreview from '@/shared/ui/PhotoPreview'
import { financePhotos } from './financeRepo'

/** Load receipt images only when its row approaches the visible area. */
export default function FinancePhotoThumbnail({
  id,
  hasPhoto,
  refreshKey,
}: {
  id: string
  hasPhoto: boolean
  refreshKey: number
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [nearViewport, setNearViewport] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )
  const [loadedPhotos, setLoadedPhotos] = useState<{
    key: string
    photos: string[]
  } | null>(null)
  const photoKey = `${id}:${refreshKey}`

  useEffect(() => {
    if (!hasPhoto || typeof IntersectionObserver === 'undefined') return
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => setNearViewport(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: '250px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasPhoto, id])

  useEffect(() => {
    let alive = true
    if (!hasPhoto || !nearViewport) {
      void Promise.resolve().then(() => {
        if (alive) setLoadedPhotos(null)
      })
      return () => {
        alive = false
      }
    }
    void financePhotos(id).then((next) => {
      if (alive) setLoadedPhotos({ key: photoKey, photos: next })
    }).catch(() => {
      if (alive) setLoadedPhotos({ key: photoKey, photos: [] })
    })
    return () => {
      alive = false
    }
  }, [id, hasPhoto, nearViewport, photoKey])

  const photosResolved = loadedPhotos?.key === photoKey
  const photos = loadedPhotos?.key === photoKey ? loadedPhotos.photos : []
  const first = photos[0] ?? null

  if (!hasPhoto || (photosResolved && photos.length === 0)) {
    return (
      <span aria-hidden="true" className="shrink-0">
        <img
          src={financePlaceholder}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-11 w-11 rounded-lg border border-line/60 object-cover"
        />
      </span>
    )
  }
  if (!first) {
    return (
      <span
        ref={ref}
        aria-hidden="true"
        className="h-11 w-11 shrink-0 rounded-lg border border-line/60 bg-surface-2"
      />
    )
  }
  return (
    <span ref={ref} className="relative shrink-0">
      <PhotoPreview
        src={first}
        alt=""
        wrapperClassName="shrink-0"
        className="h-11 w-11 rounded-lg border border-line/60"
      />
      {photos.length > 1 && (
        <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-black/65 px-1 text-[9px] font-medium leading-tight tabular-nums text-white">
          ×{photos.length}
        </span>
      )}
    </span>
  )
}
