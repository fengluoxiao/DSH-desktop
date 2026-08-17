import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import {
  disableHarnessRuntimeOverlay,
  harnessRuntimePaths,
  harnessVersionFromAnchor,
  readHarnessRuntimeState,
  renderHarnessOverlayManifest,
  resolveHarnessInstallAnchor,
  writeHarnessRuntimeState,
} from '../src/harness-runtime.ts'
import { apply, Config, inject } from '../src/harness-updates.ts'
import { HARNESS_UPDATE_CHECK_PATH } from '../src/harness-update-contract.ts'
import type { DesktopTrayItem } from '../src/runtime.ts'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'

const homes: string[] = []

function temporaryHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'dsh-desktop-harness-'))
  homes.push(home)
  return home
}

afterEach(() => {
  while (homes.length > 0) rmSync(homes.pop()!, { recursive: true, force: true })
})

describe('Harness runtime overlay state', () => {
  it('round-trips state and resolves the overlay anchor only when ready', async () => {
    const home = temporaryHome()
    const paths = harnessRuntimePaths(home)
    const bundled = join(home, 'app', 'package.json')

    expect(readHarnessRuntimeState(paths.statePath)).toEqual({ version: 1 })
    expect(resolveHarnessInstallAnchor(home, bundled)).toBe(bundled)

    await writeHarnessRuntimeState(paths.statePath, {
      version: 1,
      overlayVersion: '0.2.0',
      status: 'ready',
    })
    expect(resolveHarnessInstallAnchor(home, bundled)).toBe(bundled)

    mkdirSync(paths.overlayDir, { recursive: true })
    writeFileSync(paths.overlayManifest, renderHarnessOverlayManifest('0.2.0'))
    expect(resolveHarnessInstallAnchor(home, bundled)).toBe(paths.overlayManifest)

    await disableHarnessRuntimeOverlay(home)
    expect(resolveHarnessInstallAnchor(home, bundled)).toBe(bundled)
    expect(readHarnessRuntimeState(paths.statePath)).toEqual(expect.objectContaining({
      overlayVersion: '0.2.0',
      status: 'disabled',
    }))
  })

  it('pins both runtime bundles at one exact version in the overlay manifest', () => {
    const manifest = JSON.parse(renderHarnessOverlayManifest('0.1.0-rc.7')) as Record<string, unknown>
    expect(manifest.dependencies).toEqual({
      '@deepseek-ai/dsh-base': '0.1.0-rc.7',
      '@deepseek-ai/dsh-web-app': '0.1.0-rc.7',
    })
  })

  it('reads the Harness family version from an anchor', () => {
    const home = temporaryHome()
    const anchor = join(home, 'overlay', 'package.json')
    const dshDir = join(home, 'overlay', 'node_modules', '@deepseek-ai', 'dsh')
    mkdirSync(dshDir, { recursive: true })
    writeFileSync(anchor, '{"name":"overlay"}\n')
    writeFileSync(join(dshDir, 'package.json'), '{"name":"@deepseek-ai/dsh","version":"0.1.0-rc.9"}\n')

    expect(harnessVersionFromAnchor(anchor)).toBe('0.1.0-rc.9')
  })
})

interface UpdateHarness {
  trayItem(): DesktopTrayItem | undefined
  checkRoute(): WebRoute | undefined
  confirmUpdate: ReturnType<typeof vi.fn<(current: string, latest: string) => Promise<boolean>>>
  confirmRestart: ReturnType<typeof vi.fn<(version: string) => Promise<boolean>>>
  manualResult: ReturnType<typeof vi.fn<(result: 'failed' | 'up-to-date', current: string) => Promise<void>>>
  restart: ReturnType<typeof vi.fn<() => Promise<void>>>
  pnpmArgs: string[][]
  pnpmExitCode: number
  request: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>
}

function createUpdateHarness(options: {
  latest?: string
  pnpmExitCode?: number
  currentVersion?: string
} = {}): UpdateHarness & { ctx: Context, home: string } {
  const home = temporaryHome()
  const latest = options.latest ?? '0.2.0'
  const harness: UpdateHarness = {
    trayItem: () => trayItem,
    checkRoute: () => checkRoute,
    confirmUpdate: vi.fn(async () => true),
    confirmRestart: vi.fn(async () => false),
    manualResult: vi.fn(async () => {}),
    restart: vi.fn(async () => {}),
    pnpmArgs: [],
    pnpmExitCode: options.pnpmExitCode ?? 0,
    request: vi.fn(async () => new Response(JSON.stringify({
      'dist-tags': { latest },
    }), { status: 200 })),
  }
  let trayItem: DesktopTrayItem | undefined
  let checkRoute: WebRoute | undefined
  const runtime = {
    registerTrayItem: (item: DesktopTrayItem) => {
      trayItem = item
      return { refresh: () => {}, dispose: () => {} }
    },
    requestRestart: harness.restart,
    updates: {
      request: harness.request,
      confirmHarnessUpdate: harness.confirmUpdate,
      confirmHarnessRestart: harness.confirmRestart,
      showHarnessCheckResult: harness.manualResult,
    },
  }
  const webServer = {
    register: (route: WebRoute) => {
      if (route.kind === 'exact' && route.path === HARNESS_UPDATE_CHECK_PATH) checkRoute = route
      return () => {}
    },
  }
  const pnpm = {
    run: (args: readonly string[]) => {
      harness.pnpmArgs.push([...args])
      return {
        stdout: { resume: () => {} },
        stderr: { resume: () => {} },
        done: Promise.resolve({ exitCode: harness.pnpmExitCode, signal: null }),
        cancel: () => {},
      }
    },
  }
  const ctx = {
    desktopRuntime: runtime,
    desktopPnpm: pnpm,
    desktopHarnessRuntime: {
      homeDir: home,
      currentVersion: options.currentVersion ?? '0.1.0-rc.6',
      overlayActive: false,
    },
    webServer,
    effect: (register: () => unknown) => register(),
  } as unknown as Context
  return { ...harness, ctx, home }
}

describe('desktop Harness updates plugin', () => {
  it('declares its runtime, pnpm, bootstrap, and web carrier dependencies', () => {
    expect(inject).toEqual(['desktopRuntime', 'desktopPnpm', 'desktopHarnessRuntime', 'webServer'])
    expect(Config({} as never)).toEqual(expect.objectContaining({
      enabled: true,
      registryUrl: 'https://registry.npmjs.org',
      distTag: 'latest',
    }))
  })

  it('offers, installs, and activates one newer Harness runtime', async () => {
    const harness = createUpdateHarness({ latest: '0.2.0' })
    harness.confirmRestart.mockImplementation(async () => true)
    apply(harness.ctx, Config({ enabled: false } as never))

    expect(harness.trayItem()?.label()).toBe('Check Harness Updates…')
    await harness.trayItem()?.invoke()

    expect(harness.confirmUpdate).toHaveBeenCalledWith('0.1.0-rc.6', '0.2.0')
    expect(harness.pnpmArgs).toHaveLength(1)
    expect(harness.pnpmArgs[0]?.[0]).toBe('--dir')
    expect(harness.pnpmArgs[0]?.slice(2)).toEqual(['install', '--prod'])
    const paths = harnessRuntimePaths(harness.home)
    expect(JSON.parse(readFileSync(paths.overlayManifest, 'utf8'))).toEqual(expect.objectContaining({
      dependencies: { '@deepseek-ai/dsh-base': '0.2.0', '@deepseek-ai/dsh-web-app': '0.2.0' },
    }))
    expect(readHarnessRuntimeState(paths.statePath)).toEqual(expect.objectContaining({
      overlayVersion: '0.2.0',
      status: 'ready',
    }))
    expect(harness.confirmRestart).toHaveBeenCalledWith('0.2.0')
    expect(harness.restart).toHaveBeenCalledOnce()
    expect(harness.trayItem()?.label()).toBe('Check Harness Updates…')
  })

  it('reports up-to-date when the registry offers nothing newer', async () => {
    const harness = createUpdateHarness({ latest: '0.1.0-rc.6' })
    apply(harness.ctx, Config({ enabled: false } as never))

    await harness.trayItem()?.invoke()

    expect(harness.confirmUpdate).not.toHaveBeenCalled()
    expect(harness.pnpmArgs).toHaveLength(0)
    expect(harness.manualResult).toHaveBeenCalledWith('up-to-date', '0.1.0-rc.6')
  })

  it('discards a failed overlay install without touching the active runtime', async () => {
    const harness = createUpdateHarness({ latest: '0.2.0', pnpmExitCode: 1 })
    apply(harness.ctx, Config({ enabled: false } as never))

    await harness.trayItem()?.invoke()

    const paths = harnessRuntimePaths(harness.home)
    expect(existsSync(paths.overlayManifest)).toBe(false)
    expect(readHarnessRuntimeState(paths.statePath).status).not.toBe('ready')
    expect(harness.confirmRestart).not.toHaveBeenCalled()
    expect(harness.restart).not.toHaveBeenCalled()
  })

  it('serves a renderer-triggered manual check through the loopback route', async () => {
    const harness = createUpdateHarness({ latest: '0.1.0-rc.6' })
    apply(harness.ctx, Config({ enabled: false } as never))

    const route = harness.checkRoute()
    expect(route).toBeDefined()
    const res = { statusCode: 200, end: vi.fn() }
    await route?.handler(
      { method: 'POST' } as never,
      res as never,
    )
    expect(res.statusCode).toBe(202)
    await vi.waitFor(() => {
      expect(harness.manualResult).toHaveBeenCalledWith('up-to-date', '0.1.0-rc.6')
    })

    const rejected = { statusCode: 200, end: vi.fn() }
    await route?.handler({ method: 'GET' } as never, rejected as never)
    expect(rejected.statusCode).toBe(405)
  })

  it('respects the operator declining the update', async () => {
    const harness = createUpdateHarness({ latest: '0.2.0' })
    harness.confirmUpdate.mockImplementation(async () => false)
    apply(harness.ctx, Config({ enabled: false } as never))

    await harness.trayItem()?.invoke()

    expect(harness.pnpmArgs).toHaveLength(0)
    expect(harness.restart).not.toHaveBeenCalled()
  })
})
