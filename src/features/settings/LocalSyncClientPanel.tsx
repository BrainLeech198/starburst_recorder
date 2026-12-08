import { useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import SettingCard, { SettingGroup } from '@/shared/ui/SettingCard'
import { OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { useI18n } from '@/shared/i18n/context'
import { scanQrCode } from '@/platform/scanCode'
import {
  getAndroidLocalServerTrust,
  pickAndroidLocalServerRoot,
  trustAndroidLocalServerRoot,
} from '@/platform/localServerTrust'
import { normalizeLocalPairingServiceOrigin } from '@/features/cloudSync/cloudSyncClient'
import type { CloudSyncEndpointSelection } from '@/features/cloudSync/cloudSyncEndpoint'

interface Props {
  selection: CloudSyncEndpointSelection | null
  officialAvailable: boolean
  disabled: boolean
  onActivate: (selection: CloudSyncEndpointSelection) => Promise<void>
}

interface SelectedCertificate {
  origin: string
  certificateBase64: string
  fingerprint: string
}

function compactFingerprint(value: string) {
  const compact = value.trim().replace(/[\s:]/g, '').toUpperCase()
  return /^[A-F0-9]{64}$/.test(compact) ? compact : null
}

export default function LocalSyncClientPanel({ selection, officialAvailable, disabled, onActivate }: Props) {
  const { t } = useI18n()
  const canUseLocal = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  const [originDraft, setOriginDraft] = useState<string | null>(null)
  const [expectedFingerprint, setExpectedFingerprint] = useState('')
  const [selectedCertificate, setSelectedCertificate] = useState<SelectedCertificate | null>(null)
  const [trusted, setTrusted] = useState<{ origin: string; fingerprint: string } | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<'certificate' | 'trust' | null>(null)
  const [addressError, setAddressError] = useState(false)

  const originInput = originDraft ?? (selection?.kind === 'local' ? selection.origin : '')
  const normalizedOrigin = useMemo(() => {
    try { return normalizeLocalPairingServiceOrigin(originInput.trim()) }
    catch { return null }
  }, [originInput])
  const expectedCompactFingerprint = compactFingerprint(expectedFingerprint)
  const certificateCompactFingerprint = selectedCertificate
    ? compactFingerprint(selectedCertificate.fingerprint)
    : null
  const fingerprintMatches = Boolean(
    normalizedOrigin &&
    selectedCertificate?.origin === normalizedOrigin &&
    expectedCompactFingerprint &&
    expectedCompactFingerprint === certificateCompactFingerprint,
  )
  const currentTrust = trusted?.origin === normalizedOrigin ? trusted : null
  const isCurrentLocalOrigin = Boolean(
    selection?.kind === 'local' && normalizedOrigin && selection.origin === normalizedOrigin,
  )

  useEffect(() => {
    let active = true
    if (!canUseLocal || !normalizedOrigin) return () => { active = false }
    void getAndroidLocalServerTrust(normalizedOrigin).then((result) => {
      if (active && result.trusted && result.fingerprint) {
        setTrusted({ origin: normalizedOrigin, fingerprint: result.fingerprint })
      }
    }).catch(() => undefined)
    return () => { active = false }
  }, [canUseLocal, normalizedOrigin])

  async function pickCertificate() {
    if (!canUseLocal || !normalizedOrigin || working || disabled) return
    setWorking(true)
    setError(null)
    try {
      const result = await pickAndroidLocalServerRoot()
      if (result.canceled) return
      if (!result.certificateBase64 || !result.fingerprint) throw new Error('certificate_missing')
      setSelectedCertificate({
        origin: normalizedOrigin,
        certificateBase64: result.certificateBase64,
        fingerprint: result.fingerprint,
      })
      setExpectedFingerprint('')
    } catch {
      setError('certificate')
    } finally {
      setWorking(false)
    }
  }

  async function scanServerAddress() {
    if (!canUseLocal || working || disabled) return
    setWorking(true)
    setAddressError(false)
    try {
      const scanned = await scanQrCode()
      if (!scanned) return
      const origin = normalizeLocalPairingServiceOrigin(scanned)
      setOriginDraft(origin)
      setSelectedCertificate(null)
      setExpectedFingerprint('')
      setTrusted(null)
      setError(null)
    } catch {
      setAddressError(true)
    } finally {
      setWorking(false)
    }
  }

  async function trustCertificate() {
    if (!canUseLocal || !normalizedOrigin || !selectedCertificate || !fingerprintMatches || working || disabled) return
    setWorking(true)
    setError(null)
    try {
      const result = await trustAndroidLocalServerRoot({
        origin: normalizedOrigin,
        certificateBase64: selectedCertificate.certificateBase64,
        expectedFingerprint: expectedCompactFingerprint!.match(/.{2}/g)!.join(':'),
        fingerprintConfirmed: true,
      })
      setTrusted({ origin: normalizedOrigin, fingerprint: result.fingerprint })
    } catch {
      setError('trust')
    } finally {
      setWorking(false)
    }
  }

  async function activateLocalServer() {
    if (!canUseLocal || !normalizedOrigin || !currentTrust || working || disabled) return
    setWorking(true)
    setError(null)
    try {
      const latestTrust = await getAndroidLocalServerTrust(normalizedOrigin)
      if (!latestTrust.trusted) {
        setTrusted(null)
        setError('trust')
        return
      }
      await onActivate({ kind: 'local', origin: normalizedOrigin })
    } catch {
      setError('trust')
    } finally {
      setWorking(false)
    }
  }

  return (
    <SettingGroup label={t('localServer.clientTarget')}>
      <SettingCard>
        <p className="text-xs text-muted" aria-live="polite">
          {selection?.kind === 'local'
            ? `${t('localServer.clientLocal')}: ${selection.origin}`
            : t('localServer.clientOfficial')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!officialAvailable || disabled || working}
            aria-pressed={selection?.kind === 'official'}
            onClick={() => void onActivate({ kind: 'official' })}
            className={selection?.kind === 'official' ? SOLID_BUTTON : OUTLINE_BUTTON}
          >{t('localServer.clientOfficial')}</button>
        </div>

        {!canUseLocal ? (
          <p className="mt-4 text-sm text-muted">{t('localServer.clientUnsupported')}</p>
        ) : (
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="text-sm font-medium text-fg">{t('localServer.clientSetup')}</h3>
            <p className="mt-1 text-xs text-muted">{t('localServer.clientDescription')}</p>
            <label className="mt-3 block text-sm font-medium text-fg" htmlFor="local-sync-origin">
              {t('localServer.clientOrigin')}
            </label>
            <input
              id="local-sync-origin"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={originInput}
              disabled={disabled || working}
              onChange={(event) => {
                setOriginDraft(event.target.value)
                setSelectedCertificate(null)
                setExpectedFingerprint('')
                setTrusted(null)
                setError(null)
                setAddressError(false)
              }}
              placeholder="https://192.168.1.20:48375"
              className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
            />
            <button
              type="button"
              disabled={disabled || working}
              onClick={() => void scanServerAddress()}
              className={`${OUTLINE_BUTTON} mt-2`}
            >{working ? t('localServer.loading') : t('localServer.clientScanAddress')}</button>
            <p className="mt-1 text-xs text-muted">{t('localServer.clientOriginHint')}</p>
            {addressError && <p role="alert" className="mt-2 text-xs text-danger">{t('localServer.clientScanAddressError')}</p>}
            {originInput.trim() && !normalizedOrigin && (
              <p role="alert" className="mt-2 text-xs text-danger">{t('localServer.clientInvalidOrigin')}</p>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!normalizedOrigin || disabled || working}
                onClick={() => void pickCertificate()}
                className={OUTLINE_BUTTON}
              >{working ? t('localServer.loading') : t('localServer.clientPickCertificate')}</button>
            </div>
            {selectedCertificate?.origin === normalizedOrigin && (
              <p className="mt-2 break-all font-mono text-xs text-muted">
                {t('localServer.clientCertificateFingerprint', { fingerprint: selectedCertificate.fingerprint })}
              </p>
            )}

            {selectedCertificate?.origin === normalizedOrigin && (
              <>
                <label className="mt-3 block text-sm font-medium text-fg" htmlFor="local-sync-expected-fingerprint">
                  {t('localServer.clientExpectedFingerprint')}
                </label>
                <input
                  id="local-sync-expected-fingerprint"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={expectedFingerprint}
                  disabled={disabled || working}
                  onChange={(event) => setExpectedFingerprint(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-fg"
                />
                {expectedFingerprint.trim() && (
                  <p role="status" className={`mt-2 text-xs ${fingerprintMatches ? 'text-success' : 'text-danger'}`}>
                    {fingerprintMatches
                      ? t('localServer.clientFingerprintMatch')
                      : t('localServer.clientFingerprintMismatch')}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!fingerprintMatches || disabled || working}
                  onClick={() => void trustCertificate()}
                  className="mt-3 rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50"
                >{t('localServer.clientTrustCertificate')}</button>
              </>
            )}

            {currentTrust && (
              <p role="status" className="mt-3 break-all text-xs text-fg">
                {t('localServer.clientAlreadyTrusted')} <span className="font-mono">{currentTrust.fingerprint}</span>
              </p>
            )}
            {currentTrust && !isCurrentLocalOrigin && (
              <button
                type="button"
                disabled={disabled || working}
                onClick={() => void activateLocalServer()}
                className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >{t('localServer.clientUseServer')}</button>
            )}
            {error === 'certificate' && <p role="alert" className="mt-2 text-xs text-danger">{t('localServer.clientCertificateError')}</p>}
            {error === 'trust' && <p role="alert" className="mt-2 text-xs text-danger">{t('localServer.clientTrustError')}</p>}
          </div>
        )}
      </SettingCard>
    </SettingGroup>
  )
}
