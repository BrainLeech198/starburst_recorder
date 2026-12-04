import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dismissAppDownloadNudge,
  isAppDownloadNudgeDismissed,
  shouldShowAppDownloadNudge,
} from './appDownloadNudge'

const values = new Map<string, string>()

beforeEach(() => {
  values.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('App 下载提醒', () => {
  it('关闭后会记住，不再显示', () => {
    expect(isAppDownloadNudgeDismissed()).toBe(false)
    dismissAppDownloadNudge()
    expect(isAppDownloadNudgeDismissed()).toBe(true)
    expect(
      shouldShowAppDownloadNudge({ isWebApp: true, isIosWebApp: false, dismissed: isAppDownloadNudgeDismissed() }),
    ).toBe(false)
  })

  it('只在网页版且不是 iOS 时显示', () => {
    expect(shouldShowAppDownloadNudge({ isWebApp: true, isIosWebApp: false, dismissed: false })).toBe(true)
    expect(shouldShowAppDownloadNudge({ isWebApp: true, isIosWebApp: true, dismissed: false })).toBe(false)
    expect(shouldShowAppDownloadNudge({ isWebApp: false, isIosWebApp: false, dismissed: false })).toBe(false)
  })

  it('本机存储不可用时不抛错', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })

    expect(isAppDownloadNudgeDismissed()).toBe(true)
    expect(() => dismissAppDownloadNudge()).not.toThrow()
  })
})
