import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { ThemeProvider } from './app/providers/ThemeProvider'
import { CareModeProvider } from './shared/care/CareModeProvider'
import { BallProvider } from './app/providers/BallProvider'
import { ToastProvider } from './app/providers/ToastProvider'
import { UpdateProvider } from './features/update/UpdateProvider'
import CloudSyncAutoSyncProvider from './features/cloudSync/CloudSyncAutoSyncProvider'
import { I18nProvider } from './shared/i18n/I18nProvider'
import { router } from './app/router'
import { desktopBridge } from './platform/desktop'
import { notifyChange } from './core/db/changes'
import { APP_VERSION } from './core/version'
import { isAndroid } from './features/update/updateService'
import { logInfo } from './shared/log/log'
import {
  initializeAssistantChatStore,
  reportAssistantChatStorageError,
} from './features/assistant/assistantChatStore'
import { isWebApp, registerServiceWorker, requestPersistentStorage } from './platform/pwa'
import './index.css'

// 桌面版可能开着「快速记一笔」小窗，那边写库本窗口看不见，靠主进程转发过来
desktopBridge()?.onDbChanged?.(notifyChange)

// 会话第一条日志：版本与运行平台；出问题时先看这行对不对
logInfo('App', 'app.boot', {
  version: APP_VERSION,
  platform: desktopBridge()?.isDesktop ? 'desktop' : isAndroid() ? 'android' : 'web',
})

// 网页版（含「添加到主屏幕」的 PWA）：要离线壳，也要尽量把 IndexedDB 标成持久存储。
// 桌面与安卓壳都不走这里——它们的数据本来就在自己机器上的文件里，不存在被回收一说。
if (isWebApp()) {
  registerServiceWorker()
  void requestPersistentStorage()
}

function renderApp() {
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
        <CareModeProvider>
          <BallProvider>
            <ToastProvider>
              <UpdateProvider>
                <CloudSyncAutoSyncProvider>
                  <RouterProvider router={router} />
                </CloudSyncAutoSyncProvider>
              </UpdateProvider>
            </ToastProvider>
          </BallProvider>
        </CareModeProvider>
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>,
  )
}

void initializeAssistantChatStore().then(renderApp).catch((error: unknown) => {
  reportAssistantChatStorageError(error)
  console.error('Assistant conversation storage initialization failed', error)
  renderApp()
})
