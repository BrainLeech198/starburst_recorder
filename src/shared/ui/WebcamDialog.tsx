import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/shared/i18n/context'
import { GHOST_BUTTON, SOLID_BUTTON } from './buttonStyles'
import Modal from './Modal'

export default function WebcamDialog({ onClose, onPhoto }: {
  onClose: () => void
  onPhoto: (file: File) => void
}) {
  const { t } = useI18n()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let closed = false
    let stream: MediaStream | undefined
    const stop = (media: MediaStream) => media.getTracks().forEach((track) => track.stop())

    void navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } },
    }).then(async (media) => {
      const video = videoRef.current
      if (closed || !video) {
        stop(media)
        return
      }
      stream = media
      video.srcObject = media
      await video.play()
      if (!closed) setReady(true)
    }).catch(() => {
      if (stream) stop(stream)
      if (!closed) setError(true)
    })

    return () => {
      closed = true
      if (stream) stop(stream)
    }
  }, [])

  function capture() {
    const video = videoRef.current
    if (!video?.videoWidth || !video.videoHeight || saving) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setError(true)
      return
    }
    context.drawImage(video, 0, 0)
    setSaving(true)
    canvas.toBlob((blob) => {
      if (!video.isConnected) return
      if (!blob) {
        setError(true)
        setSaving(false)
        return
      }
      onClose()
      onPhoto(new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.9)
  }

  return (
    <Modal size="lg" label={t('imageSource.camera')} onClose={onClose}>
      <h2 className="m-0 text-sm font-medium">{t('imageSource.camera')}</h2>
      <video ref={videoRef} playsInline muted className="mt-3 max-h-[55vh] w-full rounded-xl bg-black" />
      {error && <p role="alert" className="text-sm text-warning">{t('imageSource.cameraUnavailable')}</p>}
      {!ready && !error && <p role="status" className="text-xs text-muted">{t('common.loading')}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className={GHOST_BUTTON} onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className={SOLID_BUTTON} disabled={!ready || error || saving} onClick={capture}>
          {t('imageSource.camera')}
        </button>
      </div>
    </Modal>
  )
}
