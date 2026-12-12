// 预加载脚本：只把「窗口尺寸」「AI 请求」「数据目录」「本地数据库」递给网页，其余一概不开
const { contextBridge, ipcRenderer } = require('electron')

globalThis.addEventListener(
  'beforeunload',
  () => ipcRenderer.send('tray:renderer-not-ready'),
  { once: true },
)

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  setSize: (width, height) => ipcRenderer.invoke('window:set-size', width, height),
  getSize: () => ipcRenderer.invoke('window:get-size'),
  startup: {
    get: () => ipcRenderer.invoke('startup:get'),
    set: (enabled) => ipcRenderer.invoke('startup:set', enabled),
  },
  tray: {
    setLabels: (labels) => ipcRenderer.invoke('tray:set-labels', labels),
    ready: () => ipcRenderer.send('tray:renderer-ready'),
    notReady: () => ipcRenderer.send('tray:renderer-not-ready'),
    onAction: (listener) => {
      const handler = (_event, action) => {
        if (action === 'today' || action === 'export-backup' || action === 'import-backup') {
          listener(action)
        }
      }
      ipcRenderer.on('tray:action', handler)
      return () => ipcRenderer.removeListener('tray:action', handler)
    },
  },
  // 由主进程代发，网页那边不用操心跨域。
  // requestId 是渲染层生成的流水号，只用来「取消这一次」，不进请求体。
  chat: (request, requestId) => ipcRenderer.invoke('ai:chat', request, requestId),
  onAiChunk: (requestId, listener) => {
    const handler = (_event, payload) => {
      if (payload?.requestId === requestId && typeof payload.chunk === 'string') listener(payload.chunk)
    }
    ipcRenderer.on('ai:chunk', handler)
    return () => ipcRenderer.removeListener('ai:chunk', handler)
  },
  models: (request, requestId) => ipcRenderer.invoke('ai:models', request, requestId),
  cancelAi: (requestId) => ipcRenderer.invoke('ai:cancel', requestId),
  dataPath: () => ipcRenderer.invoke('data:path'),
  openDataFolder: () => ipcRenderer.invoke('data:open-folder'),
  // 本地数据库只有这两个动作：按白名单调方法、拿文件路径
  db: {
    call: (method, args) => ipcRenderer.invoke('db:call', method, args),
    path: () => ipcRenderer.invoke('db:path'),
  },
  cloudSession: {
    getAccessToken: (serviceOrigin, legacyOrigin) => ipcRenderer.invoke('cloud-session:get', serviceOrigin, legacyOrigin),
    setAccessToken: (serviceOrigin, accessToken, legacyOrigin) =>
      ipcRenderer.invoke('cloud-session:set', serviceOrigin, accessToken, legacyOrigin),
    clearAccessToken: (serviceOrigin, legacyOrigin) =>
      ipcRenderer.invoke('cloud-session:clear', serviceOrigin, legacyOrigin),
  },
  localSyncServer: {
    status: () => ipcRenderer.invoke('local-sync-server:status'),
    start: () => ipcRenderer.invoke('local-sync-server:start'),
    stop: () => ipcRenderer.invoke('local-sync-server:stop'),
    createPairingCode: () => ipcRenderer.invoke('local-sync-server:create-pairing-code'),
    openDataDirectory: () => ipcRenderer.invoke('local-sync-server:open-data-directory'),
    openTrustCertificate: () => ipcRenderer.invoke('local-sync-server:open-trust-certificate'),
    readTrustCertificate: () => ipcRenderer.invoke('local-sync-server:read-trust-certificate'),
  },
  localSyncClient: {
    pickRootCertificate: (origin, title) => ipcRenderer.invoke('local-sync-client:pick-root-certificate', origin, title),
    trustRootCertificate: (options) => ipcRenderer.invoke('local-sync-client:trust-root-certificate', options),
    getTrustedRoot: (origin) => ipcRenderer.invoke('local-sync-client:get-trusted-root', origin),
    clearTrustedRoot: (origin) => ipcRenderer.invoke('local-sync-client:clear-trusted-root', origin),
    openRequest: (options) => ipcRenderer.invoke('local-sync-client:open-request', options),
    writeRequestChunk: (options) => ipcRenderer.invoke('local-sync-client:write-request-chunk', options),
    finishRequest: (options) => ipcRenderer.invoke('local-sync-client:finish-request', options),
    readResponseChunk: (options) => ipcRenderer.invoke('local-sync-client:read-response-chunk', options),
    cancelRequest: (options) => ipcRenderer.invoke('local-sync-client:cancel-request', options),
  },
  // 快速记一笔的小窗：记完自己关掉，并顺手通知其他窗口刷新
  quick: {
    close: () => ipcRenderer.invoke('quick:close'),
    notifyChange: () => ipcRenderer.send('db:notify'),
  },
  // 用系统浏览器打开链接（官网、Release 页）
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  // 清理临时缓存与更新安装包，不动数据库
  cache: {
    clear: () => ipcRenderer.invoke('cache:clear'),
  },
  // 检查更新与下载安装包：由主进程代劳，网页只拿到结果
  update: {
    check: (locale, channel) => ipcRenderer.invoke('update:check', locale, channel),
    download: (url, fileName) => ipcRenderer.invoke('update:download', url, fileName),
    install: (filePath) => ipcRenderer.invoke('update:install', filePath),
    onProgress: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('update:progress', handler)
      return () => ipcRenderer.removeListener('update:progress', handler)
    },
  },
  // 官方频道（公告 / 邮箱订阅 / 反馈）：桌面壳的页面是 file://，
  // 直连外部地址会被 CORS 挡掉，所以统一由主进程代取
  channel: {
    request: (request) => ipcRenderer.invoke('channel:request', request),
  },
  /** 别的窗口写了数据时触发，返回退订函数 */
  onDbChanged: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('db:changed', handler)
    return () => ipcRenderer.removeListener('db:changed', handler)
  },
})
