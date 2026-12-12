import { registerPlugin } from '@capacitor/core'

export interface NativeUpdatePlugin {
  openUrl: (options: { url: string }) => Promise<void>
  downloadAndInstall: (options: { url: string; fileName: string }) => Promise<{ ok?: boolean }>
  addListener: (
    event: 'progress',
    listener: (payload: { received: number; total: number }) => void,
  ) => Promise<{ remove: () => Promise<void> }>
}

export const nativeUpdate = registerPlugin<NativeUpdatePlugin>('Update')
