import { APP_RELEASES_URL } from '@/core/links'
import { isIosWebApp } from '@/platform/pwa'
import { useI18n } from '@/shared/i18n/context'
import PageShell from '@/shared/ui/PageShell'
import SettingCard from '@/shared/ui/SettingCard'

function LatestReleaseLink({ label }: { label: string }) {
  return (
    <a
      href={APP_RELEASES_URL}
      target="_blank"
      rel="noreferrer noopener"
      className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-brand px-4 py-2 text-sm font-medium text-brand-ink transition-opacity hover:opacity-85"
    >
      {label}
    </a>
  )
}

export default function AppDownloadPage() {
  const { t } = useI18n()
  const ios = isIosWebApp()

  return (
    <PageShell
      title={t('appDownload.title')}
      description={t('appDownload.description')}
      backTo="/me"
      backLabel={t('me.title')}
    >
      {ios ? (
        <SettingCard title={t('appDownload.iosTitle')}>
          <p className="text-sm leading-relaxed text-muted">{t('appDownload.iosBody')}</p>
        </SettingCard>
      ) : (
        <>
          <SettingCard title={t('appDownload.androidTitle')}>
            <p className="text-sm leading-relaxed text-muted">{t('appDownload.androidBody')}</p>
            <LatestReleaseLink label={t('appDownload.androidCta')} />
          </SettingCard>
          <SettingCard title={t('appDownload.windowsTitle')}>
            <p className="text-sm leading-relaxed text-muted">{t('appDownload.windowsBody')}</p>
            <LatestReleaseLink label={t('appDownload.windowsCta')} />
          </SettingCard>
        </>
      )}
      <p className="text-xs text-muted">{t('appDownload.releaseHint')}</p>
    </PageShell>
  )
}
