/**
 * 检查更新。
 *
 * 两条通道：
 *   - 正式版（默认）：只看 GitHub / Gitee 的 latest，预发布不会出现
 *   - 测试版：看 GitHub 的 releases 列表，连同预发布一起排；测试版用户
 *     也能在正式版发布后升到正式版
 *
 * 下载源用户可选（「版本」页，默认 Gitee），选中的先试、失败换另一个兜底。
 * 测试版的安装包只放在 GitHub，所以走测试版时不拼 Gitee 地址。
 *
 * 桌面端由主进程代取（没有 CORS，也走系统代理）；浏览器和安卓走 fetch，
 * 拿不到就安静地放弃，不打扰用户。
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { isWebApp } from '@/platform/pwa'
import { APP_VERSION } from '@/core/version'
import {
  compareVersions,
  isNewerVersion,
  isPrereleaseVersion,
} from '@/core/utils/versionCompare'
import { translate } from '@/shared/i18n/context'
import { logInfo } from '@/shared/log/log'
import { desktopBridge } from '@/platform/desktop'
import { markLocalCloudChange } from '@/core/db/localCloudOutbox'

export interface UpdateInfo {
  version: string
  notes: string
  /** 发版页，给「手动看看」用 */
  pageUrl: string
  /** 安装包直链，先试这个 */
  downloadUrl: string
  /** 直链失败时再试的另一个源 */
  fallbackUrl?: string
  fileName: string
  /** 这条更新是不是预发布版本 */
  beta: boolean
}

/** 用户想收正式版还是测试版 */
export type UpdateChannel = 'stable' | 'beta'

const GITHUB_REPO = 'BrainLeech198/starburst_recorder'
const GITEE_REPO = 'Mr_brainleech/starburst_recorder'
const SNOOZE_KEY = 'sb.update.snoozed'
const SOURCE_KEY = 'sb_update_source'
const CHANNEL_KEY = 'sb_update_channel'

export function getUpdateChannel(): UpdateChannel {
  try {
    return localStorage.getItem(CHANNEL_KEY) === 'beta' ? 'beta' : 'stable'
  } catch {
    return 'stable'
  }
}

export function setUpdateChannel(channel: UpdateChannel) {
  try {
    markLocalCloudChange(CHANNEL_KEY)
    localStorage.setItem(CHANNEL_KEY, channel === 'beta' ? 'beta' : 'stable')
  } catch {
    // 存不了就只在本次会话生效
  }
}

/** 用户选的下载源：选中的先试，失败再换另一个（默认 Gitee，国内网络更稳） */
export type DownloadSource = 'gitee' | 'github'

export function getDownloadSource(): DownloadSource {
  try {
    return localStorage.getItem(SOURCE_KEY) === 'github' ? 'github' : 'gitee'
  } catch {
    return 'gitee'
  }
}

export function setDownloadSource(source: DownloadSource) {
  try {
    markLocalCloudChange(SOURCE_KEY)
    localStorage.setItem(SOURCE_KEY, source)
  } catch {
    // 存不了就只在本次会话生效
  }
}

function sourceOf(url: string): DownloadSource {
  return url.includes('gitee.com') ? 'gitee' : 'github'
}

/** 按下载源排序：选中的排前面，同一源内部保持原来的相对顺序，去掉重复 */
export function orderUrlsBySource(urls: (string | undefined | null)[], source: DownloadSource): string[] {
  const list = [...new Set(urls.filter((url): url is string => typeof url === 'string' && url !== ''))]
  return [
    ...list.filter((url) => sourceOf(url) === source),
    ...list.filter((url) => sourceOf(url) !== source),
  ]
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent)
}

/** 正式版和测试版都按完整 semver 比较：预发布不会盖过同号正式版 */
export function isNewer(latest: string, current = APP_VERSION): boolean {
  return isNewerVersion(latest, current)
}

/** 今天是不是已经把这个版本「稍后」掉了；一天只烦一次 */
function snoozedToday(version: string): boolean {
  try {
    return localStorage.getItem(SNOOZE_KEY) === `${version}@${new Date().toDateString()}`
  } catch {
    return false
  }
}

export function snooze(version: string) {
  try {
    localStorage.setItem(SNOOZE_KEY, `${version}@${new Date().toDateString()}`)
  } catch {
    // 存不了就只在本次会话生效
  }
}

export function shouldPrompt(info: UpdateInfo): boolean {
  return !snoozedToday(info.version)
}

interface RawRelease {
  tag_name?: string
  body?: string
  html_url?: string
  draft?: boolean
  prerelease?: boolean
  assets?: { name?: string; browser_download_url?: string }[]
}

/** 从一份 Release JSON 里挑出当前平台要下的那个文件 */
function pickAsset(assets: RawRelease['assets'], android: boolean): { url: string; name: string } | null {
  const list = assets ?? []
  const wanted = android
    ? list.find((item) => (item.name ?? '').toLowerCase().endsWith('.apk'))
    : list.find((item) => (item.name ?? '').toLowerCase().endsWith('.exe'))
  if (!wanted?.browser_download_url) return null
  return { url: wanted.browser_download_url, name: wanted.name ?? (android ? 'update.apk' : 'update.exe') }
}

/**
 * 下载地址的尝试顺序：候选凑齐后按用户选的下载源排序（默认 Gitee 先走），
 * 选中的源失败再换另一个，全失败才报错。
 *
 * 国内手机上 GitHub 的 API 往往还通，下载 CDN 却超时；Gitee 反过来偶尔限流，
 * 所以两个源都要留着兜底，先后次序由用户在「版本」页自己定。
 */
export function downloadUrlsFor(
  version: string,
  fileName: string,
  android: boolean,
  assetUrl: string,
  source: DownloadSource = getDownloadSource(),
  beta = isPrereleaseVersion(version),
): string[] {
  const github = `https://github.com/${GITHUB_REPO}/releases/download/v${version}/${fileName}`
  // 测试版不上 Gitee：那边只保留正式版安装包
  if (beta) return [...new Set([assetUrl || github, github])]
  const gitee = `https://gitee.com/${GITEE_REPO}/releases/download/v${version}/${fileName}`
  const candidates = android ? [gitee, assetUrl || github, github] : [assetUrl || github, gitee]
  return orderUrlsBySource(candidates, source)
}

function normalize(
  raw: RawRelease | null,
  pageUrl: string,
  android: boolean,
  allowBeta: boolean,
): UpdateInfo | null {
  if (!raw?.tag_name) return null
  const version = raw.tag_name.replace(/^v/i, '')
  const beta = isPrereleaseVersion(version)
  if (beta && !allowBeta) return null
  if (!isNewer(version)) return null
  const asset = pickAsset(raw.assets, android)
  if (!asset) return null
  const fileName = android
    ? `starburst-recorder-${version}.apk`
    : `starburst-recorder-${version}-setup.exe`
  const urls = downloadUrlsFor(version, fileName, android, asset.url, getDownloadSource(), beta)
  return {
    version,
    notes: (raw.body ?? '').trim(),
    pageUrl: raw.html_url || pageUrl,
    downloadUrl: urls[0],
    fallbackUrl: urls[1],
    fileName,
    beta,
  }
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    return (await response.json()) as T
  } catch {
    return null
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) return null
    const text = (await response.text()).trim()
    return text === '' ? null : text
  } catch {
    return null
  }
}

/**
 * 中文界面的更新说明。
 *
 * 官网那条静态文件最可靠（不带 CORS、不限流），Gitee 反过来会被限流到
 * 直接回 HTML 报错页；两边都拿不到就退回 GitHub 的英文说明。
 */
async function fetchChineseNotes(version: string): Promise<string | null> {
  const fromSite = await fetchText(
    'https://brainleech198.github.io/starburst_recorder/notes.zh.md',
  )
  if (fromSite) return fromSite

  const gitee = await fetchJson<RawRelease>(
    `https://gitee.com/api/v5/repos/${GITEE_REPO}/releases/latest`,
  )
  const body = String(gitee?.body ?? '').trim()
  const tag = String(gitee?.tag_name ?? '').replace(/^v/i, '')
  return body && tag === version ? body : null
}

/**
 * 测试版通道：从 releases 列表里挑当前平台能装的最高版本。
 * 正式版也一起参与排序——测试版用户能在正式版发布后直接升到正式版。
 */
async function checkBetaRelease(android: boolean): Promise<UpdateInfo | null> {
  const list = await fetchJson<RawRelease[]>(
    `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=20`,
  )
  if (!Array.isArray(list)) return null
  const found = list
    .filter((raw) => raw && raw.draft !== true)
    .map((raw) => normalize(raw, `https://github.com/${GITHUB_REPO}/releases`, android, true))
    .filter((info): info is UpdateInfo => info !== null)
    .sort((a, b) => compareVersions(b.version, a.version))
  return found[0] ?? null
}

/**
 * 检查一次；没有新版、源都失败、或当前平台没有对应安装包时返回 null。
 *
 * 正式版沿用 latest；测试版走 releases 列表。正式版的中文说明优先取官网
 * 静态文件；测试版官网还没更新，直接用 Release 正文。
 */
export async function checkForUpdate(
  locale: string = 'zh',
  channel: UpdateChannel = getUpdateChannel(),
): Promise<UpdateInfo | null> {
  const android = isAndroid()

  // 桌面端交给主进程：不受 CORS 限制，也跟系统代理走
  const desktop = desktopBridge()
  if (desktop?.update) {
    const info = await desktop.update.check(locale, channel)
    const fresh = info && isNewer(info.version) ? info : null
    logInfo('Update', 'update.check.done', { channel, result: fresh ? fresh.version : '无新版本' })
    return fresh
  }

  // 网页版没有「安装包」这回事：刷新即最新，去请求 Release 只会撞 CORS。
  // 只在真正的浏览器里短路——Node 里跑单测没有跨域限制，照常走真实的取版本逻辑。
  if (typeof document !== 'undefined' && isWebApp()) return null

  let info: UpdateInfo | null
  if (channel === 'beta') {
    info = await checkBetaRelease(android)
  } else {
    const github = await fetchJson<RawRelease>(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
    )
    info = normalize(github, `https://github.com/${GITHUB_REPO}/releases`, android, false)

    // GitHub 连不上（国内网络常见）时退到 Gitee；Gitee 上安卓包一定在，桌面包可能因为
    // 100 MB 上限缺席——那种情况 normalize 会返回 null，安静地当作「没有更新」。
    if (!info) {
      const gitee = await fetchJson<RawRelease>(
        `https://gitee.com/api/v5/repos/${GITEE_REPO}/releases/latest`,
      )
      info = normalize(gitee, `https://gitee.com/${GITEE_REPO}/releases`, android, false)
    }
  }
  if (!info) {
    logInfo('Update', 'update.check.done', { channel, result: '无新版本' })
    return null
  }

  // 中文界面换成中文说明；测试版官网说明还是上一版，别拿错
  if (locale === 'zh' && !info.beta) {
    const notes = await fetchChineseNotes(info.version)
    if (notes) info.notes = notes
  }

  logInfo('Update', 'update.check.done', { channel, result: info.version })
  return info
}

export interface DownloadResult {
  ok: boolean
  /** 桌面端落到磁盘的位置 */
  path?: string | null
  /** 桌面端已拉起安装器并准备退出；安卓下载完并拉起安装器 */
  finished?: boolean
  error?: string
}

/** 下载进度：received 已写盘字节数，total 为 0 表示服务端没给长度 */
export interface DownloadProgress {
  received: number
  total: number
}

/**
 * 订阅下载进度。桌面走主进程推送，安卓走原生插件事件，
 * 浏览器里没有可靠进度（直接交给浏览器的下载管理），返回一个空订阅。
 */
export function onDownloadProgress(listener: (progress: DownloadProgress) => void): () => void {
  const desktop = desktopBridge()
  if (desktop?.update) return desktop.update.onProgress(listener)

  const native = androidNative()
  if (native) {
    let removed = false
    let unsubscribe: (() => Promise<void>) | null = null
    void native.addListener('progress', listener).then((handle) => {
      if (removed) void handle.remove()
      else unsubscribe = handle.remove
    })
    return () => {
      removed = true
      void unsubscribe?.()
    }
  }

  return () => {}
}

/**
 * 下载安装包：先试 downloadUrl，失败再试 fallbackUrl。
 *
 * 桌面端下到「下载」并在下载完后打开安装程序；安卓壳里下完会自己拉起系统安装器。
 * 安卓这个 Promise 到下载完成才回来——进度条就靠「await 还没结束」撑着，
 * 所以别在中途收掉；失败会 reject，换下一个源再试。
 */
export async function downloadUpdate(info: UpdateInfo): Promise<DownloadResult> {
  // 按当前设置再排一次序：检查到下载之间用户可能改过下载源，
  // 桌面端主进程给的顺序也不是按用户偏好来的
  const urls = orderUrlsBySource([info.downloadUrl, info.fallbackUrl], getDownloadSource())

  const desktop = desktopBridge()
  if (desktop?.update) {
    let last: DownloadResult = { ok: false, error: translate('update.noUrl') }
    for (const url of urls) {
      last = await desktop.update.download(url, info.fileName)
      if (last.ok) {
        if (last.path) {
          // 桌面端下载完直接拉起安装器并退出应用；拉不起来就保留「已保存到…」的提示
          const installing = await desktop.update.install(last.path)
          return installing ? { ...last, finished: true } : last
        }
        return last
      }
    }
    return last
  }

  const native = androidNative()
  if (native) {
    const errors: string[] = []
    for (const url of urls) {
      try {
        await native.downloadAndInstall({ url, fileName: info.fileName })
        return { ok: true, finished: true }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
      }
    }
    return { ok: false, error: errors.join('；') }
  }

  // 浏览器调试：交给浏览器的下载管理，没法在这里换源重试
  window.open(urls[0], '_blank', 'noopener')
  return { ok: true }
}

/** 安卓原生插件（见 android/.../UpdatePlugin.java）：下 APK 并拉起系统安装器 */
interface NativeUpdatePlugin {
  downloadAndInstall: (options: { url: string; fileName: string }) => Promise<{ ok?: boolean }>
  addListener: (
    event: 'progress',
    listener: (payload: { received: number; total: number }) => void,
  ) => Promise<{ remove: () => Promise<void> }>
}

const NativeUpdate = registerPlugin<NativeUpdatePlugin>('Update')

function androidNative(): NativeUpdatePlugin | undefined {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
    ? NativeUpdate
    : undefined
}
