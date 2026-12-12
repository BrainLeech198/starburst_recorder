/**
 * 弹窗外壳：半透明遮罩 + 居中的面板。
 *
 * 全站 5 个弹窗原来是同一套两层 div 各写一遍（遮罩、点遮罩关闭、面板样式、
 * 打开时锁内容区滚动），这里收成一处，免得改一次样式要动五个文件。
 *
 * 点遮罩不会关闭弹窗，避免表单内容因误触丢失；按 Esc 仍走 onClose。
 * 不给 onClose 就表示这个弹窗不能通过 Esc 关闭。
 *
 * 另外它在打开时会把自己登记成"一层覆盖层"（见 useOverlayEntry）：安卓实体返回键
 * 的口径是「先关弹窗，再回上一级」，得靠这份登记簿找到最上面那一层。
 */
import { useEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useScrollLock } from './useScrollLock'
import { useOverlayEntry } from './useOverlayEntry'
import { isTopOverlay } from './overlayStack'

/** 面板宽度：小提示用 xs，常规用 sm，要写字的（例如 AI 草稿）用 lg，并排对照用 xl */
const WIDTHS = { xs: 'max-w-xs', sm: 'max-w-sm', lg: 'max-w-lg', xl: 'max-w-2xl' } as const

/** 能接键盘焦点的元素：Tab 在弹窗里循环时用 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({
  size = 'xs',
  label,
  onClose,
  panelClassName = '',
  resetKey,
  returnFocusRef,
  children,
}: {
  size?: keyof typeof WIDTHS
  /** 给读屏用的弹窗标题；不显示，只看已有的可见标题 */
  label: string
  /** 按 Esc 时怎么关；点遮罩不会关闭弹窗。不传就不能通过 Esc 关闭 */
  onClose?: () => void
  /** 面板上追加的类：特殊排版（例如 flex 布局）写在这儿；限高与滚动由 Modal 自己管 */
  panelClassName?: string
  /** 步骤切换时传它（例如 step）：内容换了一屏就把面板滚回顶部 */
  resetKey?: unknown
  returnFocusRef?: RefObject<HTMLElement | null>
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  useScrollLock()
  const overlayEntry = useOverlayEntry(onClose ?? null)

  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 })
  }, [resetKey])

  // 打开时把焦点收进弹窗，Tab 只在弹窗里转，关闭后还给原来的元素。
  // 否则键盘和读屏用户会继续在背后的页面上走，根本不知道弹出了什么。
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const previous = returnFocusRef?.current ?? (document.activeElement as HTMLElement | null)
    // 子元素自己 autoFocus 时（例如日期选择器的手填年月）不抢它的焦点
    if (!panel.contains(document.activeElement)) panel.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (item) => item.getClientRects().length > 0,
      )
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const current = document.activeElement
      const inside = panel.contains(current)
      // 焦点在面板本身（刚打开）时，Tab 从第一个开始、Shift+Tab 从最后一个开始
      if (event.shiftKey) {
        if (!inside || current === first || current === panel) {
          event.preventDefault()
          last.focus()
        }
      } else if (!inside || current === last || current === panel) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (previous?.isConnected) previous.focus()
    }
  }, [returnFocusRef])

  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopOverlay(overlayEntry.current)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, overlayEntry])

  // portal 到 body：弹窗挂进页面内容区会被 .sb-scroll 的堆叠上下文困住，
  // z-50 也压不过底部导航（同级 z-10、DOM 靠后），安卓上表现最明显
  return createPortal(
    <div
      className="sb-overlay-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 pt-[calc(env(safe-area-inset-top)_+_1rem)] pb-[calc(env(safe-area-inset-bottom)_+_1rem)]"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`sb-panel-in sb-modal-panel w-full rounded-2xl border border-line bg-surface p-4 outline-none ${WIDTHS[size]} ${panelClassName}`}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
