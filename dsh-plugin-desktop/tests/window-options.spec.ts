import type { NativeImage } from 'electron'
import { describe, expect, it } from 'vitest'
import type { DesktopShellSpec } from '../src/runtime.ts'
import { desktopWindowOptions } from '../src/window-options.ts'
import { WINDOWS_TITLEBAR_HEIGHT } from '../src/window-chrome.ts'

const spec: DesktopShellSpec = {
  width: 1280,
  height: 840,
  minWidth: 900,
  minHeight: 640,
  url: 'http://127.0.0.1:43120/',
  productName: 'DSH Desktop',
  windowTitle: 'DeepSeek Harness Desktop',
  iconPath: '/tmp/app-icon.png',
  trayIcons: {
    templatePath: '/tmp/tray-iconTemplate.png',
    bluePath: '/tmp/tray-icon-blue.png',
  },
  readThemeSource: () => 'system',
  requestQuit: () => {},
}

describe('desktop BrowserWindow options', () => {
  it('uses hidden-inset transparent vibrancy on macOS windows', () => {
    const options = desktopWindowOptions(spec, {} as NativeImage, 'darwin')

    expect(options).toEqual(expect.objectContaining({
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 16 },
      transparent: true,
      backgroundColor: '#00000000',
      vibrancy: 'sidebar',
      visualEffectState: 'followWindow',
    }))
  })

  it('uses native Windows controls, Mica, shadow, and rounded corners', () => {
    const options = desktopWindowOptions(spec, {} as NativeImage, 'win32')

    expect(options.title).toBe('DeepSeek Harness Desktop')
    expect(options).toEqual(expect.objectContaining({
      autoHideMenuBar: true,
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#00000000',
        symbolColor: '#7f858f',
        height: WINDOWS_TITLEBAR_HEIGHT,
      },
      backgroundColor: '#00000000',
      backgroundMaterial: 'mica',
      hasShadow: true,
      roundedCorners: true,
      thickFrame: true,
    }))
  })

  it('keeps a plain operating-system frame on Linux', () => {
    const icon = {} as NativeImage
    const options = desktopWindowOptions(spec, icon, 'linux')

    expect(options).toEqual(expect.objectContaining({
      title: '',
      width: 1280,
      height: 840,
      minWidth: 900,
      minHeight: 640,
      show: false,
      icon,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    }))
    for (const option of [
      'frame',
      'titleBarStyle',
      'titleBarOverlay',
      'trafficLightPosition',
      'transparent',
      'vibrancy',
      'visualEffectState',
      'backgroundMaterial',
      'roundedCorners',
      'thickFrame',
    ]) {
      expect(options).not.toHaveProperty(option)
    }
  })

  it('enables renderer isolation on every platform', () => {
    for (const platform of ['darwin', 'win32', 'linux'] as const) {
      const options = desktopWindowOptions(spec, {} as NativeImage, platform)
      expect(options.webPreferences).toEqual({
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      })
    }
  })
})
