/**
 * AI 识别表单的图片草稿。选择或拍摄时只预览，提交识别时才发送。
 */
import ErrorNote from '@/shared/ui/ErrorNote'
import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useI18n } from '@/shared/i18n/context'
import PhotoPreview from '@/shared/ui/PhotoPreview'
import { compressImage } from './aiVision'
import { OUTLINE_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import ImageSourceDialog from '@/shared/ui/ImageSourceDialog'
import { usePhotoCapture } from '@/shared/ui/usePhotoCapture'
import { MAX_REFERENCE_IMAGES, addReferenceImage, removeReferenceImage } from '@/features/health/aiImages'

export default function AiImageAttachments({
  images,
  onChange,
  reservedImageCount = 0,
  maxImages = MAX_REFERENCE_IMAGES,
  recordInput = false,
  disabled = false,
  onPreparingChange,
}: {
  images: string[]
  onChange: Dispatch<SetStateAction<string[]>>
  /** 表单已经提供的图片数，例如自动作为参考的食物缩略图。 */
  reservedImageCount?: number
  maxImages?: number
  recordInput?: boolean
  disabled?: boolean
  onPreparingChange?: (preparing: boolean) => void
}) {
  const { t } = useI18n()
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const { available, takePhoto, cameraControls } = usePhotoCapture((file) => void add([file]))

  const totalImages = images.length + reservedImageCount
  const room = maxImages - totalImages
  const locked = busy || disabled

  async function add(files: File[]) {
    if (files.length === 0 || room <= 0 || locked) return
    setBusy(true)
    onPreparingChange?.(true)
    setError(files.length > room ? t('foods.aiAttachFull') : '')
    try {
      for (const file of files.slice(0, room)) {
        try {
          const dataUrl = await compressImage(file)
          onChange((current) => current.length + reservedImageCount < maxImages
            ? addReferenceImage(current, dataUrl)
            : current)
        } catch {
          setError(t('ball.imageFailed'))
        }
      }
    } finally {
      setBusy(false)
      onPreparingChange?.(false)
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface-2 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="m-0 text-xs text-fg">{t('foods.aiAttachTitle')}</p>
          <p className="m-0 mt-0.5 text-[11px] text-muted">
            {recordInput ? t('ai.recordPhotoHint') : reservedImageCount > 0
              ? t('foods.aiAttachFoodPhoto')
              : t('foods.aiAttachHint')}
          </p>
        </div>
        <span className="shrink-0 text-[11px] tabular-nums text-muted">
          {totalImages}/{maxImages}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {images.map((image, index) => (
          <span key={`${index}-${image.slice(-16)}`} className="relative">
            <PhotoPreview
              src={image}
              alt={t('foods.aiAttachTitle')}
              className="h-12 w-12 rounded-lg border border-line"
            />
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                onChange((current) => removeReferenceImage(current, index))
                setError('')
              }}
              aria-label={t('foods.aiAttachRemove')}
              title={t('foods.aiAttachRemove')}
              className="absolute -right-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-line bg-surface text-[10px] text-muted transition-colors hover:text-danger"
            >
              ✕
            </button>
          </span>
        ))}
        <button
          type="button"
          disabled={locked || room <= 0}
          onClick={() => setPicking(true)}
          className={`${OUTLINE_BUTTON} px-2 py-1 text-xs disabled:opacity-40`}
        >
          <Icon name="image" />
          {busy ? t('foods.photoUploading') : t('foods.aiAttachAdd')}
        </button>
      </div>

      {room < 0 && <ErrorNote>{t('foods.aiAttachFull')}</ErrorNote>}
      {error !== '' && <ErrorNote>{error}</ErrorNote>}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple={maxImages > 1}
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          void add(files)
        }}
      />
      {cameraControls}

      {picking && (
        <ImageSourceDialog
          onPickFile={() => fileRef.current?.click()}
          onTakePhoto={() => void takePhoto()}
          cameraAvailable={available}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}
