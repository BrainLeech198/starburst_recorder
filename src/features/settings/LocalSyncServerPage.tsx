import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '@/shared/i18n/context'
import { useToast } from '@/app/providers/ToastProvider'
import { copyTextToClipboard } from '@/platform/clipboard'
import { desktopBridge } from '@/platform/desktop'
import type { LocalSyncPairingCode, LocalSyncServerStatus } from '@/platform/desktop'
import PageShell from '@/shared/ui/PageShell'
import SettingCard, { SettingBadge, SettingGroup } from '@/shared/ui/SettingCard'
import { GHOST_BUTTON, OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { renderSVG } from 'uqr'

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

function formatCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return String(Math.floor(seconds / 60)) + ':' + String(seconds % 60).padStart(2, '0')
}

export default function LocalSyncServerPage() {
  const desktop = desktopBridge()
  const server = desktop?.localSyncServer
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const [status, setStatus] = useState<LocalSyncServerStatus | null>(null)
  const [trustCertificate, setTrustCertificate] = useState<{ certificateBase64: string; fingerprint: string } | null>(null)
  const [loading, setLoading] = useState(Boolean(server))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'load' | 'action' | null>(null)
  const [pairingCode, setPairingCode] = useState<LocalSyncPairingCode | null>(null)
  const [pairingCodeExpired, setPairingCodeExpired] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const refresh = useCallback(async () => {
    if (!server) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const nextStatus = await server.status()
      setStatus(nextStatus)
      setTrustCertificate(nextStatus.running ? await server.readTrustCertificate() : null)
    } catch {
      setError('load')
    } finally {
      setLoading(false)
    }
  }, [server])

  useEffect(() => {
    if (!server) return
    let active = true
    void server.status().then(async (nextStatus) => {
      const certificate = nextStatus.running ? await server.readTrustCertificate().catch(() => null) : null
      if (active) {
        setStatus(nextStatus)
        setTrustCertificate(certificate)
      }
    }).catch(() => {
      if (active) setError('load')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [server])

  useEffect(() => {
    if (!pairingCode) return
    const interval = window.setInterval(() => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime >= pairingCode.expiresAt) {
        setPairingCode(null)
        setPairingCodeExpired(true)
      }
    }, 1000)
    return () => window.clearInterval(interval)
  }, [pairingCode])

  async function toggleServer() {
    if (!server || !status || busy) return
    setBusy(true)
    setError(null)
    try {
      const nextStatus = status.running ? await server.stop() : await server.start()
      setStatus(nextStatus)
      setTrustCertificate(nextStatus.running ? await server.readTrustCertificate() : null)
      if (!nextStatus.running) {
        setPairingCode(null)
        setPairingCodeExpired(false)
      }
    } catch {
      setError('action')
    } finally {
      setBusy(false)
    }
  }

  async function createPairingCode() {
    if (!server || !status?.running || busy) return
    setBusy(true)
    setError(null)
    setPairingCodeExpired(false)
    try {
      setPairingCode(await server.createPairingCode())
      setNow(Date.now())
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
      backTo="/me"
      backLabel={t('me.title')}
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
                    {status.urls.length > 0 ? (
                      <dd className="mt-2 grid gap-3">
                        {status.urls.map((url) => {
                          const address = new URL(url).hostname
                          const adapter = status.networkAdapters?.find((item) => item.address === address)
                          const qrSvg = renderSVG(trustCertificate ? JSON.stringify({
                            type: 'starburst-lan-sync',
                            version: 1,
                            origin: url,
                            certificateBase64: trustCertificate.certificateBase64,
                            fingerprint: trustCertificate.fingerprint,
                          }) : url, {
                            ecc: 'M',
                            border: 4,
                            pixelSize: 4,
                            whiteColor: '#ffffff',
                            blackColor: '#111111',
                          })
                          return (
                            <div key={url} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
                              <img
                                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`}
                                alt={t('localServer.addressQrAlt')}
                                className="h-52 w-52 shrink-0 bg-white p-1"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="break-all font-mono text-xs text-fg">{url}</p>
                                  {adapter?.recommended && <SettingBadge tone="ok">{t('localServer.recommendedAddress')}</SettingBadge>}
                                </div>
                                {adapter && <p className="mt-1 break-all text-xs text-muted">{t('localServer.networkAdapter', { name: adapter.name })}</p>}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const copied = await copyTextToClipboard(url)
                                    showToast({ message: t(copied ? 'localServer.addressCopied' : 'localServer.addressCopyFailed') })
                                  }}
                                  className={`${GHOST_BUTTON} mt-2`}
                                >{t('localServer.copyAddress')}</button>
                              </div>
                            </div>
                          )
                        })}
                      </dd>
                    ) : (
                      <dd className="mt-1 text-xs text-fg">{t('localServer.noAddress')}</dd>
                    )}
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

              <SettingGroup label={t('localServer.pairing')}>
                <div className="space-y-3">
                  <p className="text-xs text-muted">{t('localServer.pairingDescription')}</p>
                  {!status.running && (
                    <p className="text-xs text-muted">{t('localServer.pairingUnavailable')}</p>
                  )}
                  <button
                    type="button"
                    disabled={busy || loading || !status.running}
                    onClick={() => void createPairingCode()}
                    className={OUTLINE_BUTTON}
                  >
                    {busy ? t('localServer.creatingPairingCode') : t('localServer.createPairingCode')}
                  </button>
                  {pairingCode && (
                    <div className="rounded-xl border border-line bg-surface-2 p-3">
                      <p className="text-xs text-muted">{t('localServer.pairingCode')}</p>
                      <output
                        aria-live="polite"
                        className="mt-1 block font-mono text-2xl font-semibold tracking-[0.3em] text-fg"
                      >
                        {pairingCode.code}
                      </output>
                      <p className="mt-2 text-xs text-muted">
                        {t('localServer.pairingCodeExpires', {
                          time: formatCountdown(pairingCode.expiresAt - now),
                        })}
                      </p>
                    </div>
                  )}
                  {pairingCodeExpired && (
                    <p role="status" className="text-xs text-muted">{t('localServer.pairingCodeExpired')}</p>
                  )}
                </div>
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
