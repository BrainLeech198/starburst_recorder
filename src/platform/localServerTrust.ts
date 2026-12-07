import { Capacitor, registerPlugin } from '@capacitor/core'

export interface LocalServerTrustPlugin {
  trustRootCertificate: (options: {
    origin: string
    certificateBase64: string
    expectedFingerprint: string
    fingerprintConfirmed: boolean
  }) => Promise<{ fingerprint: string }>
  getTrustedRootFingerprint: (options: { origin: string }) => Promise<{
    trusted: boolean
    fingerprint?: string
  }>
  clearTrustedRootCertificate: (options: { origin: string }) => Promise<void>
}

const androidPlugin = registerPlugin<LocalServerTrustPlugin>('LocalServerTrust')

function requireAndroidTrustStore() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    throw new Error('local_server_trust_android_only')
  }
}

/** Save a public CA certificate only after its fingerprint has been checked against the Windows server. */
export async function trustAndroidLocalServerRoot(options: {
  origin: string
  certificateBase64: string
  expectedFingerprint: string
  fingerprintConfirmed: boolean
}) {
  requireAndroidTrustStore()
  return androidPlugin.trustRootCertificate(options)
}

/** Read the pin for one exact origin; the root certificate itself never leaves native storage. */
export async function getAndroidLocalServerTrust(origin: string) {
  requireAndroidTrustStore()
  return androidPlugin.getTrustedRootFingerprint({ origin })
}

/** Remove only the certificate pin for the selected local server origin. */
export async function clearAndroidLocalServerTrust(origin: string) {
  requireAndroidTrustStore()
  await androidPlugin.clearTrustedRootCertificate({ origin })
}
