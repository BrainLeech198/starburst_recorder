import { useRef, useState } from 'react'
import { canUseCamera, takeNativePhoto, usesNativeCamera } from '@/platform/camera'
import WebcamDialog from './WebcamDialog'

/** Android uses its system camera, mobile browsers use capture, and desktop uses a live preview. */
export function usePhotoCapture(onPhoto: (file: File) => void) {
  const input = useRef<HTMLInputElement>(null)
  const [webcamOpen, setWebcamOpen] = useState(false)
  const mobileCamera = canUseCamera()
  const available = mobileCamera || typeof navigator.mediaDevices?.getUserMedia === 'function'

  async function takePhoto() {
    if (usesNativeCamera()) {
      const file = await takeNativePhoto()
      if (file) onPhoto(file)
    } else if (mobileCamera) {
      input.current?.click()
    } else if (available) {
      setWebcamOpen(true)
    }
  }

  const cameraControls = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) onPhoto(file)
        }}
      />
      {webcamOpen && <WebcamDialog onClose={() => setWebcamOpen(false)} onPhoto={onPhoto} />}
    </>
  )
  return { available, takePhoto, cameraControls }
}
