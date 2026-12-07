import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '@/shared/i18n/context'
import { desktopBridge } from '@/platform/desktop'
import type { LocalSyncServerStatus } from '@/platform/desktop'
import PageShell from '@/shared/ui/PageShell'
import SettingCard, { SettingBadge, SettingGroup } from '@/shared/ui/SettingCard'
import { GHOST_BUTTON, OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'

function formatBytes(bytes: number, locale: string) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`
}

export default function LocalSyncServerPage() {
  const desktop = desktopBridge()
  const server = desktop?.localSyncServer
  const { t, locale } = useI18n()
  const [status, setStatus] = useState<LocalSyncServerStatus | null>(null)
  const [loading, setLoading] = useState(Boolean(server))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'load' | 'action' | null>(null)

  const refresh = useCallback(async () => {
    if (!server) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setStatus(await server.status())
    } catch {
      setError('load')
    } finally {
      setLoading(false)
    }
  }, [server])

  useEffect(() => {
    if (!server) return
    let active = true
    void server.status().then((nextStatus) => {
      if (active) setStatus(nextStatus)
    }).catch(() => {
      if (active) setError('load')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [server])

  async function toggleServer() {
    if (!server || !status || busy) return
    setBusy(true)
    setError(null)
    try {
      setStatus(status.running ? await server.stop() : await server.start())
    } catch {
      setError('action')
    } finally {
      setBusy(false)
    }
  }

  async function openDataDirectory() {
    if (!server || busy) return
    setBusy(true)
    setError(null)
    try {
      if (!await server.openDataDirectory()) setError('action')
    } catch {
      setError('action')
    } finally {
      setBusy(false)
    }
  }

  async function openTrustCertificate() {
    if (!server || busy) return
    setBusy(true)
    setError(null)
    try {
      if (!await server.openTrustCertificate()) setError('action')
    } catch {
      setError('action')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageShell
      title={t('localServer.title')}
      description={t('localServer.description')}
      backTo="/me/settings"
      backLabel={t('common.settings')}
      badge={status && (
        <SettingBadge tone={status.running ? 'ok' : 'plain'}>
          {t(status.running ? 'localServer.statusOn' : 'localServer.statusOff')}
        </SettingBadge>
      )}
    >
      {!desktop && (
        <SettingCard>
          <p className="text-sm text-muted">{t('localServer.notAvailable')}</p>
        </SettingCard>
      )}

      {desktop && (
        <>
          <SettingCard>
            <p className="text-sm text-muted">{t('localServer.incomplete')}</p>
            {error === 'load' && (
              <p role="alert" className="mt-3 text-sm text-danger">{t('localServer.loadFailed')}</p>
            )}
            {error === 'action' && (
              <p role="alert" className="mt-3 text-sm text-danger">{t('localServer.actionFailed')}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {status && (
                <button
                  type="button"
                  disabled={loading || busy}
                  onClick={() => void toggleServer()}
                  className={status.running ? OUTLINE_BUTTON : SOLID_BUTTON}
                >
                  {busy
                    ? t(status.running ? 'localServer.stopping' : 'localServer.starting')
                    : t(status.running ? 'localServer.stop' : 'localServer.start')}
                </button>
              )}
              {(error === 'load' || !status) && (
                <button type="button" disabled={loading || busy} onClick={() => void refresh()} className={GHOST_BUTTON}>
                  {t(loading ? 'localServer.loading' : 'localServer.retry')}
                </button>
              )}
            </div>
          </SettingCard>

          {status && (
            <SettingCard>
              <SettingGroup label={t('localServer.network')} first>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">{t('localServer.addresses')}</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-fg">
                      {status.urls.length > 0 ? status.urls.join('\n') : t('localServer.noAddress')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t('localServer.fingerprint')}</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-fg">
                      {status.certificateFingerprint ?? '—'}
                    </dd>
                  </div>
                  <p className="text-xs text-muted">{t('localServer.trustHint')}</p>
                  <button
                    type="button"
                    disabled={busy || !status.trustCertificatePath}
                    onClick={() => void openTrustCertificate()}
                    className={GHOST_BUTTON}
                  >
                    {t('localServer.openCertificate')}
                  </button>
                </dl>
              </SettingGroup>

              <SettingGroup label={t('localServer.storage')}>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">{t('localServer.directory')}</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-fg">{status.dataDirectory}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t('localServer.database')}</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-fg">{status.databasePath}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t('localServer.objects')}</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-fg">{status.objectsPath}</dd>
                  </div>
                  <div className="space-y-1 border-t border-line pt-3 text-xs text-muted">
                    <p>{t('localServer.objectCount', { count: status.storage.objectCount })}</p>
                    <p>{t('localServer.objectBytes', { size: formatBytes(status.storage.objectBytes, locale) })}</p>
                    <p>{t('localServer.pendingBytes', { size: formatBytes(status.storage.pendingUploadBytes, locale) })}</p>
                    <p>{t('localServer.databaseBytes', { size: formatBytes(status.storage.databaseBytes, locale) })}</p>
                    <p className="font-medium text-fg">{t('localServer.totalBytes', { size: formatBytes(status.storage.totalBytes, locale) })}</p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void openDataDirectory()} className={GHOST_BUTTON}>
                    {t('localServer.openDirectory')}
                  </button>
                </dl>
              </SettingGroup>
            </SettingCard>
          )}
        </>
      )}
    </PageShell>
  )
}
