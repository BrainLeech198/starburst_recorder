// Electron 主进程：把打包好的网页装进一个真正的 Windows 窗口里。
//
// 这里刻意不用 file:// 直接打开 index.html，而是注册一个 app:// 协议：
// file:// 的 origin 是 opaque 的，ES module、fetch、IndexedDB 都可能被 CORS 或
// 存储策略拦住；给它一个标准的 origin（app://starburst）这些就都按常规工作。
const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  shell,
  dialog,
  Tray,
  Menu,
  screen,
  session,
  safeStorage,
} = require('electron')
const path = require('node:path')
const nodeCrypto = require('node:crypto')
const nodeUrl = require('node:url')
const fs = require('node:fs')
const os = require('node:os')
const { Readable } = require('node:stream')
const { createDatabase } = require('./database.cjs')
const { createCloudCredentialStore } = require('./cloudCredentialStore.cjs')
const { LocalSyncServerManager, resolveWorkerRuntimePaths } = require('./localSyncServer/serverManager.cjs')
const { createLocalSyncClientTransport } = require('./localSyncServer/clientTransport.cjs')
const { isAllowedDownloadUrl, isInstallerName, resolveInstallerPath, INSTALLER_OR_PARTIAL } = require('./updateGuards.cjs')
const log = require('./log.cjs')

/** 窗口不能小于这个尺寸，免得版式被压坏 */
const MIN_WIDTH = 420
const MIN_HEIGHT = 560

/**
 * 主窗口的位置、大小、是否最大化。
 *
 * 设置页里的「窗口尺寸」和直接拖边框都会改它，但以前只改了当前窗口，
 * 一重启就回到默认的 1000×760。这里把它落到 userData 下的一个小文件里，
 * 和数据库同一个目录，删掉这个文件就等于恢复默认。
 */
function windowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

/** 坐标还落在某块屏幕的可见范围里吗（换显示器后旧坐标可能完全在屏幕外） */
function isOnScreen(x, y, width, height) {
  return screen.getAllDisplays().some(({ workArea }) => {
    return (
      x + width > workArea.x + 80 &&
      x < workArea.x + workArea.width - 80 &&
      y + height > workArea.y + 40 &&
      y < workArea.y + workArea.height - 40
    )
  })
}

/** 读上次的窗口状态；文件坏了、数字不对、位置在屏幕外，都当没存过 */
function readWindowState() {
  try {
    const saved = JSON.parse(fs.readFileSync(windowStatePath(), 'utf8'))
    if (!saved || typeof saved !== 'object') return null
    const width = Math.round(Number(saved.width))
    const height = Math.round(Number(saved.height))
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null
    const state = {
      width: Math.max(MIN_WIDTH, width),
      height: Math.max(MIN_HEIGHT, height),
      maximized: saved.maximized === true,
    }
    const x = Math.round(Number(saved.x))
    const y = Math.round(Number(saved.y))
    if (Number.isFinite(x) && Number.isFinite(y) && isOnScreen(x, y, state.width, state.height)) {
      state.x = x
      state.y = y
    }
    return state
  } catch {
    return null
  }
}

/**
 * 存窗口状态。最大化时 getBounds() 给的是铺满屏幕的尺寸，
 * 用 getNormalBounds() 才能记住还原后的大小。
 */
function saveWindowState(win) {
  if (!win || win.isDestroyed()) return
  try {
    const bounds = win.getNormalBounds()
    fs.writeFileSync(
      windowStatePath(),
      JSON.stringify({ ...bounds, maximized: win.isMaximized() }),
      'utf8',
    )
  } catch (error) {
    log.error('WindowState', `窗口状态保存失败 | ${windowStatePath()} | ${error.message} | 下次启动会回到上次成功保存的位置`)
  }
}

// .local 在 Codex worktree 里可能是 junction，Electron Builder 不会收录其中的文件。
// 打包版改从 build.ps1 暂存的普通目录读取；开发版仍使用 Vite 输出目录。
const DIST = app.isPackaged
  ? path.join(__dirname, '..', 'package', 'windows', '.desktop-assets')
  : path.join(__dirname, '..', '.local', 'dist')
const APP_URL = 'app://starburst/index.html'

/** 托盘常驻：真正退出前一直是 true，用来放行窗口的 close 事件 */
let isQuitting = false
/** 托盘和主窗口都放模块级，单实例回切和菜单都要用 */
let tray = null
let mainWindow = null
let trayRendererReady = false
let pendingTrayAction = null
let trayLabels = {
  appName: '星芒记录者',
  backgroundTitle: '星芒记录者还在后台',
  backgroundHint: '窗口已收进托盘，点托盘图标可以叫回来；右键托盘可以退出。',
  showWindow: '显示窗口',
  today: '今日清单',
  quickCapture: '快速记一笔',
  dataTools: '数据与备份',
  exportBackup: '导出数据…',
  importBackup: '融合导入…',
  startup: 'Windows 开机自启动',
  exit: '退出应用',
}
const startedHidden = process.platform === 'win32' && process.argv.includes('--hidden-at-login')
/** 快速记一笔的小窗，记录完就销毁，不常驻 */
let quickWindow = null
/** 首次收进托盘时提示一次，之后不再打扰 */
let trayHintShown = false

// 只允许开一个实例：托盘常驻之后，第二个实例会把窗口和托盘搞重，用户也分不清点的是哪个
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

/** 把 app://starburst/xxx 映射到 dist/xxx，并挡掉目录穿越 */
function assetPathFor(requestUrl) {
  const { pathname } = new URL(requestUrl)
  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
  const target = path.join(DIST, relative)
  if (!target.startsWith(DIST)) return null
  return target
}

function createWindow({ hidden = false } = {}) {
  const state = readWindowState()
  // 默认 1000×760 在 768 高的屏幕上会被任务栏挤出去，开窗前先按可用区域收一收
  const area = screen.getPrimaryDisplay().workArea
  const maxWidth = Math.max(MIN_WIDTH, area.width - 40)
  const maxHeight = Math.max(MIN_HEIGHT, area.height - 40)
  const win = new BrowserWindow({
    show: false,
    width: Math.min(state?.width ?? 1000, maxWidth),
    height: Math.min(state?.height ?? 760, maxHeight),
    ...(state?.x !== undefined ? { x: state.x, y: state.y } : {}),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: '星芒记录者',
    // 和深空主题的底色一致，避免窗口出现时先闪一下白
    backgroundColor: '#0b1017',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow = win
  win.once('ready-to-show', () => {
    if (!hidden) win.show()
  })

  // 拖边框、点设置页的预设、最大化都会落盘；防抖一下，别拖一次写几十次文件
  let saveTimer = null
  const scheduleSave = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => saveWindowState(win), 500)
  }
  win.on('resize', scheduleSave)
  win.on('move', scheduleSave)

  if (state?.maximized) win.maximize()

  // 点关闭不退出，收进托盘；只有真的走「退出应用」时才放行
  win.on('close', (event) => {
    saveWindowState(win)
    if (isQuitting) return
    event.preventDefault()
    win.hide()
    // 托盘图标可能被 Windows 折进「^」里，第一次收起时说一句，免得以为程序已经关了
    if (!trayHintShown && tray && process.platform === 'win32') {
      trayHintShown = true
      tray.displayBalloon({ title: trayLabels.backgroundTitle, content: trayLabels.backgroundHint })
    }
  })

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  // 渲染进程的报错直接打到终端与日志文件，方便排查
  win.webContents.on('console-message', (event) => {
    log.raw(event.message)
  })
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    log.error('Load', `页面加载失败 | ${code} ${description} | ${url} | 窗口会停在空白页`)
  })

  win.loadURL(APP_URL)
  return win
}

/**
 * 托盘图标：开发时和打包后都从 app 根目录找同一份 ico，
 * 打包配置里已经把 package/windows/icon.ico 带进去了。
 */
function trayIconPath() {
  return path.join(app.getAppPath(), 'package', 'windows', 'icon.ico')
}

/** 点托盘图标把窗口叫回来；右键是菜单 */
function showWindow() {
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/**
 * 快速记一笔：不打开主窗口的独立小窗。
 * 记完由页面自己调 quick:close 关掉，这里只负责开。
 */
function showQuickCapture() {
  if (quickWindow && !quickWindow.isDestroyed()) {
    quickWindow.show()
    quickWindow.focus()
    return
  }

  quickWindow = new BrowserWindow({
    width: 460,
    height: 320,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    frame: false,
    title: '快速记一笔',
    backgroundColor: '#0b1017',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  quickWindow.on('closed', () => {
    quickWindow = null
  })
  // 失去焦点不自动关：正在打字时切窗口不该把内容丢掉
  quickWindow.loadURL(`${APP_URL}#/quick`)
  quickWindow.once('ready-to-show', () => quickWindow.show())
}

/** 页面上按 Esc 或点保存之后，把窗口关掉 */
ipcMain.handle('quick:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win && win === quickWindow) win.close()
})

/**
 * 一个窗口写了数据，通知其他窗口重新查询。
 * 快速记一笔在独立窗口里写库，主窗口的订阅总线看不到，需要这一条转发。
 */
ipcMain.on('db:notify', (event) => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.webContents !== event.sender) win.webContents.send('db:changed')
  }
})

/** 全局快捷键留给别的软件：本应用不注册任何系统级热键，入口只有托盘菜单 */

function rebuildTrayMenu() {
  if (!tray) return
  const startup = windowsStartupStatus()
  const items = [
    { label: trayLabels.showWindow, click: showWindow },
    { label: trayLabels.today, click: () => openTrayAction('today') },
    { label: trayLabels.quickCapture, click: showQuickCapture },
    {
      label: trayLabels.dataTools,
      submenu: [
        { label: trayLabels.exportBackup, click: () => openTrayAction('export-backup') },
        { label: trayLabels.importBackup, click: () => openTrayAction('import-backup') },
      ],
    },
    {
      label: trayLabels.startup,
      type: 'checkbox',
      checked: startup.enabled,
      enabled: startup.available,
      click: () => {
        setWindowsStartup(!windowsStartupStatus().enabled)
        rebuildTrayMenu()
      },
    },
    { type: 'separator' },
    { label: trayLabels.exit, click: () => app.quit() },
  ]

  tray.setContextMenu(Menu.buildFromTemplate(items))
}

function flushPendingTrayAction() {
  if (!pendingTrayAction || !trayRendererReady || !mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('tray:action', pendingTrayAction)
  pendingTrayAction = null
}

function openTrayAction(action) {
  if (!['today', 'export-backup', 'import-backup'].includes(action)) return
  pendingTrayAction = action
  showWindow()
  flushPendingTrayAction()
}

function createTray() {
  if (tray) return
  tray = new Tray(trayIconPath())
  tray.setToolTip(trayLabels.appName)
  tray.on('click', showWindow)
  rebuildTrayMenu()
}

const TRAY_LABEL_KEYS = [
  'appName',
  'backgroundTitle',
  'backgroundHint',
  'showWindow',
  'today',
  'quickCapture',
  'dataTools',
  'exportBackup',
  'importBackup',
  'startup',
  'exit',
]

function hasValidTrayLabels(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    TRAY_LABEL_KEYS.every((key) => typeof value[key] === 'string' && value[key].length <= 160)
  )
}

ipcMain.handle('tray:set-labels', (event, labels) => {
  if (event.sender !== mainWindow?.webContents || !hasValidTrayLabels(labels)) return false
  trayLabels = Object.fromEntries(TRAY_LABEL_KEYS.map((key) => [key, labels[key]]))
  if (tray) tray.setToolTip(trayLabels.appName)
  rebuildTrayMenu()
  return true
})

ipcMain.on('tray:renderer-ready', (event) => {
  if (event.sender !== mainWindow?.webContents) return
  trayRendererReady = true
  flushPendingTrayAction()
})

ipcMain.on('tray:renderer-not-ready', (event) => {
  if (event.sender !== mainWindow?.webContents) return
  trayRendererReady = false
})

// 设置页里的「窗口尺寸」通过这两个通道生效
/** 当前窗口所在屏幕的可用区域；预设尺寸比屏幕还大时按它收一收 */
function workAreaFor(win) {
  const display = screen.getDisplayMatching(win.getBounds())
  return display.workArea
}

ipcMain.handle('window:set-size', (event, width, height) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win) return false
  const area = workAreaFor(win)
  // 上下左右各留一点，别贴着任务栏和屏幕边缘
  const maxWidth = Math.max(MIN_WIDTH, area.width - 40)
  const maxHeight = Math.max(MIN_HEIGHT, area.height - 40)
  const nextWidth = Math.min(maxWidth, Math.max(MIN_WIDTH, Math.round(Number(width) || 0)))
  const nextHeight = Math.min(maxHeight, Math.max(MIN_HEIGHT, Math.round(Number(height) || 0)))
  win.setSize(nextWidth, nextHeight)
  win.center()
  return true
})

ipcMain.handle('window:get-size', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win) return null
  const [width, height] = win.getSize()
  return { width, height }
})

function windowsStartupStatus() {
  if (process.platform !== 'win32' || !app.isPackaged) {
    return { available: false, enabled: false }
  }
  const settings = app.getLoginItemSettings({ path: process.execPath, args: ['--hidden-at-login'] })
  return { available: true, enabled: settings.openAtLogin === true }
}

function setWindowsStartup(enabled) {
  if (process.platform !== 'win32' || !app.isPackaged || typeof enabled !== 'boolean') {
    return windowsStartupStatus()
  }
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: ['--hidden-at-login'],
  })
  return windowsStartupStatus()
}

ipcMain.handle('startup:get', () => windowsStartupStatus())
ipcMain.handle('startup:set', (_event, enabled) => {
  const status = setWindowsStartup(enabled)
  rebuildTrayMenu()
  return status
})

/**
 * AI 请求从主进程发出去。
 *
 * 为什么不让网页自己发：网页直连第三方 API 会被跨域策略拦掉（厂商配不配 CORS 头是碰运气的），
 * 而且 key 会出现在渲染进程的网络栈里。主进程这边这两个问题都不存在。
 * 这里用 net.fetch 而不是全局 fetch——它会跟着系统代理设置走，国内直连 OpenAI 时很关键。
 */
function chatUrl(baseUrl) {
  return `${String(baseUrl).trim().replace(/\/+$/, '')}/chat/completions`
}

/** 服务商认的两种密钥头都带上；本机模型不校验 key，给个占位免得服务端报空 */
function aiHeaders(apiKey) {
  const key = String(apiKey ?? '').trim() || 'ollama'
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
    // 小米 MiMo 的文档里用的是 api-key 头，两个都带上，省得对不上
    'api-key': key,
  }
}

/**
 * 每一趟 AI 请求都带期限与可取消的流水号，实现在 `aiRequest.cjs`：
 * 那边是不依赖 electron 的纯逻辑，拿假 fetch 就能把「超时 / 取消 / 不在飞表里留残项」跑一遍。
 */
const { CHAT_TIMEOUT_MS, MODELS_TIMEOUT_MS, abortResult, cancelAiRequest, withAiRequest } =
  require('./aiRequest.cjs')

/** 渲染层卸载组件或用户点停时取消；请求已经不在了就返回 false */
ipcMain.handle('ai:cancel', (_event, requestId) => cancelAiRequest(requestId))

/** GET {baseUrl}/models：设置页的模型下拉靠它，失败就当没有，不影响手填 */
ipcMain.handle('ai:models', async (_event, request, requestId) => {
  const baseUrl = String(request?.baseUrl ?? '').trim()
  if (!baseUrl) {
    return { ok: false, status: 0, body: '', ms: 0, error: '服务地址还没填' }
  }

  const outcome = await withAiRequest(requestId, MODELS_TIMEOUT_MS, (signal) =>
    net.fetch(`${baseUrl.replace(/\/+$/, '')}/models`, { headers: aiHeaders(request?.apiKey), signal }),
  )
  if (outcome.aborted) return abortResult(outcome.aborted, outcome.ms)
  if (outcome.error) {
    return {
      ok: false,
      status: 0,
      body: '',
      ms: outcome.ms,
      error: String(outcome.error?.message ?? outcome.error),
    }
  }

  const response = outcome.value
  return {
    ok: response.ok,
    status: response.status,
    body: await response.text(),
    ms: outcome.ms,
  }
})

ipcMain.handle('ai:chat', async (_event, request, requestId) => {
  const started = Date.now()
  const baseUrl = String(request?.baseUrl ?? '').trim()
  const model = String(request?.model ?? '').trim()
  const apiKey = String(request?.apiKey ?? '').trim() || 'ollama'

  if (!baseUrl || !model) {
    return { ok: false, status: 0, body: '', ms: 0, error: '服务地址和模型名还没填全' }
  }

  try {
    const requestBody = { model, messages: request?.messages ?? [], stream: true }
    // 采样参数有就透传：换 seed 是「每次写法不一样」的关键，别在主进程这里被吞掉
    if (request?.temperature !== undefined) requestBody.temperature = request.temperature
    if (request?.seed !== undefined) requestBody.seed = request.seed
    // AI 助手的 function calling：原样透传，主进程不关心工具具体是什么
    if (Array.isArray(request?.tools) && request.tools.length > 0) {
      requestBody.tools = request.tools
      requestBody.tool_choice = request?.tool_choice ?? 'auto'
    }
    // 厂商特定字段（深度思考等）：调用方已经筛过厂商，这里只管并进请求体
    if (request?.params && typeof request.params === 'object') {
      Object.assign(requestBody, request.params)
    }

    const outcome = await withAiRequest(requestId, CHAT_TIMEOUT_MS, async (signal) => {
      const response = await net.fetch(chatUrl(baseUrl), {
        method: 'POST',
        headers: aiHeaders(apiKey),
        body: JSON.stringify(requestBody),
        signal,
      })
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
        return { response, body: await response.text() }
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let body = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        body += chunk
        if (!_event.sender.isDestroyed()) _event.sender.send('ai:chunk', { requestId, chunk })
      }
      body += decoder.decode()
      return { response, body }
    })
    if (outcome.aborted) {
      const result = abortResult(outcome.aborted, outcome.ms)
      if (result.cancelled) log.info('AI', `AI 请求已取消 | 模型 ${model} | 耗时 ${result.ms} ms`)
      else log.warn('AI', `AI 请求超时 | 模型 ${model} | 等待 ${result.ms} ms 无响应`)
      return result
    }
    if (outcome.error) throw outcome.error

    const { response, body } = outcome.value
    const result = {
      ok: response.ok,
      status: response.status,
      body,
      ms: outcome.ms,
    }
    if (result.ok) {
      log.info('AI', `AI 请求完成 | 模型 ${model} | 状态 ${result.status} | 耗时 ${result.ms} ms`)
    } else {
      log.warn('AI', `AI 请求失败 | 模型 ${model} | 状态 ${result.status} | HTTP 返回非 2xx`)
    }
    return result
  } catch (error) {
    const reason = String(error?.message ?? error)
    log.error('AI', `AI 请求异常 | 模型 ${model} | ${reason} | 按网络失败返回给调用方`)
    return {
      ok: false,
      status: 0,
      body: '',
      ms: Date.now() - started,
      error: reason,
    }
  }
})

/**
 * 本地数据库：桌面版的数据落在 userData 下的 starburst.db（SQLite）。
 * 懒打开——第一次有请求时才建文件，窗口本身不依赖数据库能不能开。
 */
let database = null
function getDatabase() {
  if (!database) {
    database = createDatabase(path.join(app.getPath('userData'), 'starburst.db'))
  }
  return database
}

let localSyncServerManager = null
let localSyncClientTransport = null
function getLocalSyncClientTransport() {
  if (!localSyncClientTransport) {
    localSyncClientTransport = createLocalSyncClientTransport({
      userDataPath: app.getPath('userData'),
      safeStorage,
      dialog,
      getWindow: () => mainWindow,
      platform: process.platform,
    })
  }
  return localSyncClientTransport
}

ipcMain.handle('local-sync-client:pick-root-certificate', async (event, origin, title) => {
  requireTrustedLocalSyncSender(event)
  if (typeof title !== 'string' || title.length > 120) throw new Error('LOCAL_SYNC_DIALOG_TITLE_INVALID')
  return getLocalSyncClientTransport().selectRootCertificate(origin, title)
})
ipcMain.handle('local-sync-client:trust-root-certificate', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().trustRootCertificate(options)
})
ipcMain.handle('local-sync-client:get-trusted-root', (event, origin) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().getTrustedRoot(origin)
})
ipcMain.handle('local-sync-client:clear-trusted-root', (event, origin) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().clearTrustedRoot(origin)
})
ipcMain.handle('local-sync-client:open-request', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().openRequest(options)
})
ipcMain.handle('local-sync-client:write-request-chunk', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().writeRequestChunk(options)
})
ipcMain.handle('local-sync-client:finish-request', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().finishRequest(options)
})
ipcMain.handle('local-sync-client:read-response-chunk', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().readResponseChunk(options)
})
ipcMain.handle('local-sync-client:cancel-request', (event, options) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncClientTransport().cancelRequest(options)
})

function getLocalSyncServerManager() {
  if (!localSyncServerManager) {
    const appPath = app.getAppPath()
    const workerPaths = resolveWorkerRuntimePaths({
      appPath,
      resourcesPath: process.resourcesPath,
      isPackaged: app.isPackaged,
    })
    localSyncServerManager = new LocalSyncServerManager({
      appDataDirectory: app.getPath('appData'),
      configPath: path.join(app.getPath('userData'), 'local-sync-server.json'),
      diaryDatabasePath: path.join(app.getPath('userData'), 'starburst.db'),
      workerEntryPath: workerPaths.entry,
      migrationsDirectory: workerPaths.migrations,
      safeStorage,
    })
  }
  return localSyncServerManager
}

// 渲染进程只有这一个入口，方法名由 database.cjs 的白名单兜底
ipcMain.handle('db:call', (_event, method, args) => getDatabase().call(method, args))
ipcMain.handle('db:path', () => getDatabase().file)

let cloudCredentialStore = null
function getCloudCredentialStore() {
  if (!cloudCredentialStore) {
    cloudCredentialStore = createCloudCredentialStore({
      safeStorage,
      filePath: path.join(app.getPath('userData'), 'cloud-session.enc'),
      platform: process.platform,
    })
  }
  return cloudCredentialStore
}

function requireTrustedCloudSessionSender(event) {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Untrusted cloud session request.')
  }
  try {
    const senderUrl = new URL(event.senderFrame.url)
    if (senderUrl.protocol !== 'app:' || senderUrl.hostname !== 'starburst') {
      throw new Error('Untrusted cloud session request.')
    }
  } catch {
    throw new Error('Untrusted cloud session request.')
  }
}

ipcMain.handle('cloud-session:get', (event, serviceOrigin, legacyOrigin) => {
  requireTrustedCloudSessionSender(event)
  return getCloudCredentialStore().getAccessToken(serviceOrigin, legacyOrigin)
})
ipcMain.handle('cloud-session:set', (event, serviceOrigin, token, legacyOrigin) => {
  requireTrustedCloudSessionSender(event)
  return getCloudCredentialStore().setAccessToken(serviceOrigin, token, legacyOrigin)
})
ipcMain.handle('cloud-session:clear', (event, serviceOrigin, legacyOrigin) => {
  requireTrustedCloudSessionSender(event)
  return getCloudCredentialStore().clearAccessToken(serviceOrigin, legacyOrigin)
})

function requireTrustedLocalSyncSender(event) {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Untrusted local sync server request.')
  }
  try {
    const senderUrl = new URL(event.senderFrame.url)
    if (senderUrl.protocol !== 'app:' || senderUrl.hostname !== 'starburst') {
      throw new Error('Untrusted local sync server request.')
    }
  } catch {
    throw new Error('Untrusted local sync server request.')
  }
}

ipcMain.handle('local-sync-server:status', async (event) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncServerManager().getStatus()
})
ipcMain.handle('local-sync-server:start', async (event) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncServerManager().start()
})
ipcMain.handle('local-sync-server:stop', async (event) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncServerManager().stop()
})
ipcMain.handle('local-sync-server:create-pairing-code', async (event) => {
  requireTrustedLocalSyncSender(event)
  return getLocalSyncServerManager().createPairingCode()
})
ipcMain.handle('local-sync-server:open-data-directory', async (event) => {
  requireTrustedLocalSyncSender(event)
  const status = await getLocalSyncServerManager().getStatus()
  fs.mkdirSync(status.dataDirectory, { recursive: true })
  return (await shell.openPath(status.dataDirectory)) === ''
})
ipcMain.handle('local-sync-server:open-trust-certificate', async (event) => {
  requireTrustedLocalSyncSender(event)
  const status = await getLocalSyncServerManager().getStatus()
  if (!status.trustCertificatePath || !fs.existsSync(status.trustCertificatePath)) return false
  shell.showItemInFolder(status.trustCertificatePath)
  return true
})
ipcMain.handle('local-sync-server:read-trust-certificate', async (event) => {
  requireTrustedLocalSyncSender(event)
  const status = await getLocalSyncServerManager().getStatus()
  if (!status.running || !status.trustCertificatePath) return null
  const certificate = await fs.promises.readFile(status.trustCertificatePath)
  if (certificate.byteLength > 24 * 1024) return null
  const parsed = require('./localSyncServer/clientTransport.cjs').parseRootCertificate(certificate)
  if (parsed.fingerprint !== status.certificateFingerprint) return null
  // DER keeps the trust QR compact; Android and Windows both parse X.509 DER directly.
  const derCertificate = new nodeCrypto.X509Certificate(certificate).raw
  return { certificateBase64: derCertificate.toString('base64'), fingerprint: parsed.fingerprint }
})

/**
 * 检查更新：主进程代取 Release JSON（没有 CORS，也跟系统代理走）。
 * 正式版只看 latest；测试版看 releases 列表，能拿到预发布。
 * 版本比较和渲染进程保持同一套 SemVer 规则（见 src/core/utils/versionCompare.ts）。
 */
function parseVersion(version) {
  const cleaned = String(version).trim().replace(/^v/i, '').split('+')[0]
  const dash = cleaned.indexOf('-')
  const base = dash === -1 ? cleaned : cleaned.slice(0, dash)
  const suffix = dash === -1 ? '' : cleaned.slice(dash + 1)
  const parts = base
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
    .slice(0, 3)
  while (parts.length < 3) parts.push(0)
  const prerelease =
    suffix === ''
      ? []
      : suffix.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part))
  return { parts, prerelease }
}

function compareVersions(a, b) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  for (let index = 0; index < 3; index += 1) {
    if (left.parts[index] !== right.parts[index]) {
      return left.parts[index] > right.parts[index] ? 1 : -1
    }
  }
  const l = left.prerelease
  const r = right.prerelease
  if (l.length === 0 && r.length === 0) return 0
  if (l.length === 0) return 1
  if (r.length === 0) return -1
  const length = Math.min(l.length, r.length)
  for (let index = 0; index < length; index += 1) {
    const x = l[index]
    const y = r[index]
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x > y ? 1 : -1
    if (typeof x === 'number') return -1
    if (typeof y === 'number') return 1
    return x < y ? -1 : 1
  }
  return l.length === r.length ? 0 : l.length > r.length ? 1 : -1
}

function isNewerVersion(latest, current) {
  return compareVersions(latest, current) > 0
}

function isPrerelease(version) {
  return parseVersion(version).prerelease.length > 0
}

function pickUpdateAsset(assets, wantApk) {
  const list = Array.isArray(assets) ? assets : []
  const hit = list.find((item) =>
    String(item?.name ?? '')
      .toLowerCase()
      .endsWith(wantApk ? '.apk' : '.exe'),
  )
  return hit?.browser_download_url ? { url: hit.browser_download_url, name: hit.name } : null
}

function normalizeRelease(raw, pageUrl, wantApk, allowBeta = false) {
  if (!raw?.tag_name) return null
  const version = String(raw.tag_name).replace(/^v/i, '')
  const beta = isPrerelease(version)
  if (beta && !allowBeta) return null
  if (!isNewerVersion(version, app.getVersion())) return null
  const asset = pickUpdateAsset(raw.assets, wantApk)
  if (!asset) return null
  const fileName = wantApk
    ? `starburst-recorder-${version}.apk`
    : `starburst-recorder-${version}-setup.exe`
  // 测试版只传 GitHub；正式版才补另一个源兜底
  const fallbackUrl = beta
    ? `https://github.com/BrainLeech198/starburst_recorder/releases/download/v${version}/${fileName}`
    : asset.url.includes('gitee.com')
      ? `https://github.com/BrainLeech198/starburst_recorder/releases/download/v${version}/${fileName}`
      : `https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v${version}/${fileName}`
  return {
    version,
    notes: String(raw.body ?? '').trim(),
    pageUrl: raw.html_url || pageUrl,
    downloadUrl: asset.url,
    fallbackUrl,
    fileName,
    beta,
  }
}

async function fetchReleaseJson(url) {
  try {
    const response = await net.fetch(url, { headers: { Accept: 'application/json' } })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

async function fetchReleaseText(url) {
  try {
    const response = await net.fetch(url)
    if (!response.ok) return null
    const text = (await response.text()).trim()
    return text === '' ? null : text
  } catch {
    return null
  }
}

/** 中文说明：官网静态文件最稳（不限流），Gitee 反过来会被限流到回 HTML 报错页 */
async function fetchChineseNotes(version) {
  const fromSite = await fetchReleaseText(
    'https://brainleech198.github.io/starburst_recorder/notes.zh.md',
  )
  if (fromSite) return fromSite

  const gitee = await fetchReleaseJson(UPDATE_SOURCES.gitee)
  const body = String(gitee?.body ?? '').trim()
  const tag = String(gitee?.tag_name ?? '').replace(/^v/i, '')
  return body && tag === version ? body : null
}

const UPDATE_SOURCES = {
  github: 'https://api.github.com/repos/BrainLeech198/starburst_recorder/releases/latest',
  githubReleases:
    'https://api.github.com/repos/BrainLeech198/starburst_recorder/releases?per_page=20',
  gitee: 'https://gitee.com/api/v5/repos/Mr_brainleech/starburst_recorder/releases/latest',
}

ipcMain.handle('update:check', async (_event, locale, channel) => {
  const wantApk = process.platform !== 'win32' && process.platform !== 'darwin'
  const betaChannel = channel === 'beta'
  let info = null

  if (betaChannel) {
    const list = await fetchReleaseJson(UPDATE_SOURCES.githubReleases)
    if (Array.isArray(list)) {
      info =
        list
          .filter((raw) => raw && raw.draft !== true)
          .map((raw) =>
            normalizeRelease(
              raw,
              'https://github.com/BrainLeech198/starburst_recorder/releases',
              wantApk,
              true,
            ),
          )
          .filter(Boolean)
          .sort((a, b) => compareVersions(b.version, a.version))[0] ?? null
    }
  } else {
    const github = await fetchReleaseJson(UPDATE_SOURCES.github)
    info = normalizeRelease(
      github,
      'https://github.com/BrainLeech198/starburst_recorder/releases',
      wantApk,
      false,
    )

    // GitHub 拿不到就退 Gitee；Gitee 上可能只有 APK，那 normalize 会返回 null
    if (!info) {
      const gitee = await fetchReleaseJson(UPDATE_SOURCES.gitee)
      info = normalizeRelease(
        gitee,
        'https://gitee.com/Mr_brainleech/starburst_recorder/releases',
        wantApk,
        false,
      )
    }
  }
  if (!info) return null

  // 中文界面换成中文说明；测试版官网说明还是上一版，别拿错
  if (locale === 'zh' && !info.beta) {
    const notes = await fetchChineseNotes(info.version)
    if (notes) info.notes = notes
  }

  return info
})

/** 下载安装包到「下载」目录；边下边写盘，进度用 update:progress 推给页面 */
ipcMain.handle('update:download', async (event, url, fileName) => {
  try {
    if (!isAllowedDownloadUrl(url)) return { ok: false, error: 'untrusted download url' }
    const dir = app.getPath('downloads')
    const safe = String(fileName || '').replace(/[/:*?"<>|\\]/g, '_')
    // 文件名也限死成我们自己的安装包形状：否则等于允许往「下载」目录里写任意文件
    if (!isInstallerName(safe)) return { ok: false, error: 'unexpected installer file name' }
    const target = path.join(dir, safe)

    // 上一次已经下完整了就直接复用：用户拉起安装器后又关掉时，不必再下一遍
    try {
      const stat = await fs.promises.stat(target)
      if (stat.isFile() && stat.size > 0) return { ok: true, path: target }
    } catch {
      // 文件不存在，正常走下载
    }

    const response = await net.fetch(String(url), { redirect: 'follow' })
    if (!response.ok || !response.body) return { ok: false, error: `HTTP ${response.status}` }
    const total = Number(response.headers.get('content-length') ?? 0) || 0
    await fs.promises.mkdir(dir, { recursive: true })

    // 先写 .part，成功后再改名：只凭文件存在就判断「下载完成」才成立，
    // 中途失败或崩溃留下的半截文件不会冒充完整安装包
    const partial = `${target}.part`
    let received = 0
    let lastPush = 0
    await new Promise((resolve, reject) => {
      const stream = Readable.fromWeb(response.body)
      const file = fs.createWriteStream(partial)
      const fail = (error) => {
        file.destroy()
        void fs.promises.unlink(partial).catch(() => {})
        reject(error)
      }
      stream.on('data', (chunk) => {
        received += chunk.length
        const now = Date.now()
        if (now - lastPush >= 1000 || (total > 0 && received >= total)) {
          lastPush = now
          event.sender.send('update:progress', { received, total })
        }
      })
      stream.on('error', fail)
      file.on('error', fail)
      file.on('finish', () => {
        fs.promises.rename(partial, target).then(
          () => resolve(),
          (error) => fail(error),
        )
      })
      stream.pipe(file)
    })
    event.sender.send('update:progress', { received, total: total || received })
    return { ok: true, path: target }
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : String(error) }
  }
})

/** 用系统浏览器打开链接：只放行 https，避免被当成随便开程序的通道 */
ipcMain.handle('app:open-external', async (_event, url) => {
  if (!/^https:\/\//i.test(String(url))) return false
  await shell.openExternal(String(url))
  return true
})

/**
 * 官方频道的 HTTP 代理。
 *
 * 桌面壳的页面是 `file://`，从那里直接 fetch 外部地址会被 CORS 挡掉，
 * 所以公告、订阅、反馈这几条线统一走主进程代取——跟检查更新一个道理。
 *
 * **只放行自家 Worker 与 Pages 入口**：这个通道能让渲染层往外发请求，
 * 若不限死域名，等于给了网页一条任意外发的口子。
 * 路径也只放行公告频道那几个，避免被拿去当通用代理。
 */
const CHANNEL_HOSTS = new Set([
  'starburst-push.starburst-recorder.workers.dev',
  'starburst-recorder.pages.dev',
])
const CHANNEL_PATHS = new Set([
  '/notices',
  '/subscribe-email',
  '/unsubscribe-email',
  '/subscription',
  '/feedback',
])

ipcMain.handle('channel:request', async (_event, request) => {
  const raw = String(request?.url ?? '')
  let url
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, status: 0, body: '', error: 'bad url' }
  }
  if (url.protocol !== 'https:' || !CHANNEL_HOSTS.has(url.hostname)) {
    return { ok: false, status: 0, body: '', error: 'host not allowed' }
  }
  let channelPath = url.pathname
  if (url.hostname === 'starburst-recorder.pages.dev') {
    if (!url.pathname.startsWith('/channel/')) {
      return { ok: false, status: 0, body: '', error: 'path not allowed' }
    }
    channelPath = url.pathname.slice('/channel'.length)
  }
  if (!CHANNEL_PATHS.has(channelPath)) {
    return { ok: false, status: 0, body: '', error: 'path not allowed' }
  }
  const method = request?.method === 'POST' ? 'POST' : 'GET'
  try {
    const response = await fetch(url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'POST'
        ? { body: JSON.stringify(request?.body ?? {}) }
        : {}),
      signal: AbortSignal.timeout(10_000),
    })
    const body = await response.text()
    return { ok: response.ok, status: response.status, body }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: '',
      error: error && error.message ? error.message : String(error),
    }
  }
})

/**
 * 下载完成后直接拉起安装程序并退出当前应用。
 * 不退出的话，Inno Setup 会一直等旧进程释放文件，用户得自己再关一次。
 */
ipcMain.handle('update:install', async (_event, filePath) => {
  // 只允许拉起「下载」目录里那个由我们自己下载并命名的安装包；
  // 传别的路径等于把「点一下更新」变成「执行任意程序」
  const installer = resolveInstallerPath(app.getPath('downloads'), filePath)
  if (!installer) return false
  const failure = await shell.openPath(installer)
  if (failure !== '') return false
  // 给安装程序一点启动时间，再退出，避免刚拉起就被结束
  setTimeout(() => app.quit(), 1200)
  return true
})

/** 只删我们自己下载的安装包，别碰用户下载目录里的其它东西；.part 是下到一半的残留 */
const UPDATE_INSTALLER = INSTALLER_OR_PARTIAL

async function removeUpdateInstallers() {
  const dir = app.getPath('downloads')
  let bytes = 0
  let names
  try {
    names = await fs.promises.readdir(dir)
  } catch {
    return 0
  }
  for (const name of names) {
    if (!UPDATE_INSTALLER.test(name)) continue
    const file = path.join(dir, name)
    try {
      const stat = await fs.promises.stat(file)
      if (!stat.isFile()) continue
      await fs.promises.unlink(file)
      bytes += stat.size
    } catch {
      // 正在运行或没有权限就跳过；下次清理再说
    }
  }
  return bytes
}

ipcMain.handle('cache:clear', async () => {
  const bytes = await removeUpdateInstallers()
  await session.defaultSession.clearCache()
  return { bytes }
})

/**
 * 「数据在哪」：userData 是整个程序的数据目录，数据库文件就在它下面。
 * 给用户一个能亲眼看到的路径，「数据全在自己机器上」这句话才落到实处。
 */
ipcMain.handle('data:path', () => app.getPath('userData'))

ipcMain.handle('data:open-folder', async () => {
  const failure = await shell.openPath(app.getPath('userData'))
  return failure === '' // openPath 只有在失败时才返回一段错误说明
})

/**
 * 自检：设 STARBURST_SELFCHECK=1 启动时，会在页面加载完后探测
 * origin、IndexedDB 读写、手写体是否就位，打印结果后自动退出。
 * 这样打包环境是否正确不用靠肉眼确认。
 */
async function runSelfCheck(win) {
  const probe = `
    (async () => {
      const fontLoaded = await document.fonts.load('16px "LXGW WenKai Subset"').then(
        () => document.fonts.check('16px "LXGW WenKai Subset"'),
        () => false,
      )
      const idb = await new Promise((resolve) => {
        const request = indexedDB.open('starburst-selfcheck', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('kv')
        request.onerror = () => resolve('open-error')
        request.onsuccess = () => {
          const db = request.result
          db.transaction('kv', 'readwrite').objectStore('kv').put('ok', 'probe')
          const read = db.transaction('kv').objectStore('kv').get('probe')
          read.onsuccess = () => resolve(read.result === 'ok' ? 'readwrite-ok' : 'bad-value')
          read.onerror = () => resolve('read-error')
        }
      })
      const sqlite = await (async () => {
        if (!window.desktop?.db) return 'no-bridge'
        try {
          const totals = await window.desktop.db.call('totals', [])
          return 'ok:' + totals.entries + '/' + totals.stamps
        } catch (error) {
          return 'fail:' + error.message
        }
      })()
      return JSON.stringify({
        origin: location.origin,
        href: location.href,
        fontLoaded,
        idb,
        sqlite,
        title: document.title,
        rendered: Boolean(document.querySelector('#root')?.childElementCount),
      })
    })()
  `

  try {
    const result = await win.webContents.executeJavaScript(probe)
    // 打包后的 exe 用 GUI 子系统启动时看不到 stdout，所以同时写一份到文件
    const resultFile = path.join(os.tmpdir(), 'starburst-selfcheck.json')
    fs.writeFileSync(resultFile, result)
    log.info('SelfCheck', `自检结果 | ${result}`)
    log.info('SelfCheck', `自检文件 | ${resultFile}`)
  } catch (error) {
    log.error('SelfCheck', `自检失败 | ${error.message} | 窗口内容可能没加载起来`)
  }
  app.quit()
}

app.whenReady().then(() => {
  log.init()
  log.info('App', `应用启动 | 版本 ${app.getVersion()} | 平台 ${process.platform}`)

  protocol.handle('app', (request) => {
    const target = assetPathFor(request.url)
    if (!target) return new Response('Not found', { status: 404 })
    return net.fetch(nodeUrl.pathToFileURL(target).toString())
  })

  const win = createWindow({ hidden: startedHidden })
  createTray()

  if (process.env.STARBURST_SELFCHECK === '1') {
    win.webContents.once('did-finish-load', () => {
      void runSelfCheck(win)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// 托盘常驻：窗口全关也不退出。真正结束只有「退出应用」这一条路
app.on('window-all-closed', () => {
  // 故意留空
})

// 放行窗口的 close：包括托盘菜单退出、系统注销、任务管理器之外的正常退出
let stoppingLocalSyncServerBeforeQuit = false
app.on('before-quit', (event) => {
  isQuitting = true
  if (!localSyncServerManager?.running || stoppingLocalSyncServerBeforeQuit) return
  event.preventDefault()
  stoppingLocalSyncServerBeforeQuit = true
  void localSyncServerManager.close()
    .catch((error) => log.error('LocalSyncServer', `退出时停止服务器失败 | ${error.message}`))
    .finally(() => {
      stoppingLocalSyncServerBeforeQuit = false
      app.quit()
    })
})

app.on('will-quit', () => {
  log.close()
  if (tray) {
    tray.destroy()
    tray = null
  }
  if (database) {
    database.close()
    database = null
  }
  if (localSyncServerManager?.running) {
    void localSyncServerManager.close()
  }
})
