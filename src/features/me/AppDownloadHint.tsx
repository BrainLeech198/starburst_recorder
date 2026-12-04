import { useState } from 'react'
import { Link } from 'react-router'
import { isIosWebApp, isWebApp } from '@/platform/pwa'
import { useI18n } from '@/shared/i18n/context'
import { dismissAppDownloadNudge, isAppDownloadNudgeDismissed, shouldShowAppDownloadNudge } from './appDownloadNudge'

export default function AppDownloadHint() {
  const { t } = useI18n()
  const [hidden, setHidden] = useState(
    () =>
      !shouldShowAppDownloadNudge({
        isWebApp: isWebApp(),
        isIosWebApp: isIosWebApp(),
        dismissed: isAppDownloadNudgeDismissed(),
      }),
  )

  if (hidden) return null

  return (
    <div className="mt-4 flex w-full items-start gap-3 rounded-xl border border-brand/30 bg-brand/5 p-3 sm:p-4">
      <span aria-hidden="true" className="mt-0.5 text-lg leading-none">📲</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg">{t('home.appDownload.title')}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{t('home.appDownload.body')}</p>
        <Link to="/me/app" className="mt-2 inline-flex min-h-9 items-center text-xs font-medium text-brand hover:text-fg">
          {t('home.appDownload.cta')} →
        </Link>
      </div>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={() => {
          setHidden(true)
          dismissAppDownloadNudge()
        }}
        className="shrink-0 rounded-md px-1 text-muted transition-colors hover:text-brand"
      >
        ×
      </button>
    </div>
  )
}
