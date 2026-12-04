/**
 * App 下载提醒只是一条本机界面提示：关掉后不再重复，也不跟随备份迁移到别的设备。
 */
const DISMISSED_KEY = 'starburst.appDownloadNudgeDismissed'

export function isAppDownloadNudgeDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(DISMISSED_KEY) === '1'
  } catch {
    // 不能可靠保存关闭状态时，默认不显示，避免反复打扰。
    return true
  }
}

export function dismissAppDownloadNudge(): void {
  try {
    globalThis.localStorage?.setItem(DISMISSED_KEY, '1')
  } catch {
    // 浏览器禁止本地存储时，当前会话仍会隐藏；下次是否记住由浏览器能力决定。
  }
}

export function shouldShowAppDownloadNudge(input: {
  isWebApp: boolean
  isIosWebApp: boolean
  dismissed: boolean
}): boolean {
  return input.isWebApp && !input.isIosWebApp && !input.dismissed
}
