/**
 * 「我的」：账户、同步服务、设置、助手和版本入口。
 *
 * 版本页里放着检查更新和「进入官网」；有新版时这里点一个红点，
 * 平时不打扰，但不至于让人翻不到。
 */
import SettingRow from '@/shared/ui/SettingRow'
import { useI18n } from '@/shared/i18n/context'
import { APP_VERSION } from '@/core/version'
import { useEffect, useState } from 'react'
import { useUpdate } from '@/features/update/UpdateProvider'
import { useUrgentNoticeCount } from '@/features/notices/useUrgentNoticeCount'
import { isWebApp } from '@/platform/pwa'
import { store } from '@/core/db'
import { SettingBadge } from '@/shared/ui/SettingCard'

const CLOUD_SYNC_ENABLED_KEY = 'cloud-sync-enabled-v1'
const CLOUD_SYNC_STATE_EVENT = 'starburst:cloud-sync-state'

export default function MePage() {
  const { t } = useI18n()
  const { info } = useUpdate()
  const urgentCount = useUrgentNoticeCount()
  const [syncEnabled, setSyncEnabled] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    const readSyncState = async () => {
      try {
        const value = await store.getCloudSyncState(CLOUD_SYNC_ENABLED_KEY)
        if (active) setSyncEnabled(value === 'true')
      } catch {
        if (active) setSyncEnabled(null)
      }
    }
    const onSyncSettingsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ settings?: boolean }>).detail
      if (detail?.settings) void readSyncState()
    }
    void readSyncState()
    window.addEventListener(CLOUD_SYNC_STATE_EVENT, onSyncSettingsChanged)
    return () => {
      active = false
      window.removeEventListener(CLOUD_SYNC_STATE_EVENT, onSyncSettingsChanged)
    }
  }, [])

  return (
    <div className="mx-auto w-full max-w-md p-4">
      <h1 className="text-lg font-medium">{t('me.title')}</h1>

      <div className="mt-5">
        <SettingRow
          to="/me/settings/cloud-sync"
          emoji="🗃️"
          title={t('me.syncHubTitle')}
          hint={t(syncEnabled === null
            ? 'me.syncHubUnknownHint'
            : syncEnabled
              ? 'me.syncHubEnabledHint'
              : 'me.syncHubLocalHint')}
          value={(
            <SettingBadge tone={syncEnabled ? 'ok' : 'plain'}>
              {t(syncEnabled === null
                ? 'me.syncHubUnknownBadge'
                : syncEnabled
                  ? 'me.syncHubEnabledBadge'
                  : 'me.syncHubLocalBadge')}
            </SettingBadge>
          )}
        />
      </div>

      <div className="mt-4 space-y-3">
        <SettingRow
          to="/me/notices"
          emoji="📣"
          title={t('notice.title')}
          hint={t('notice.hint')}
          value={
            urgentCount !== null && urgentCount > 0 ? (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-danger"
                title={t('notice.urgentCount', { count: urgentCount })}
              />
            ) : undefined
          }
        />
        <SettingRow
          to="/me/settings"
          emoji="⚙️"
          title={t('me.settings')}
          hint={t('me.settingsHint')}
        />
        <SettingRow to="/me/agent" emoji="✨" title={t('me.agent')} hint={t('me.agentHint')} />
        <SettingRow to="/me/older" emoji="💐" title={t('me.care')} hint={t('me.careHint')} />
        {isWebApp() && (
          <SettingRow
            to="/me/app"
            emoji="📲"
            title={t('me.appDownload')}
            hint={t('me.appDownloadHint')}
          />
        )}
        <SettingRow
          to="/me/version"
          emoji="🏷️"
          title={t('version.title')}
          hint={
            info
              ? t('update.found', { version: info.version })
              : t('update.checkHint', { version: APP_VERSION })
          }
          value={
            info ? (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-danger"
                title={t('update.found', { version: info.version })}
              />
            ) : undefined
          }
        />
      </div>
    </div>
  )
}
