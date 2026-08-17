/** Cordis Host plugin for Harness runtime overlay updates. */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import z from '@deepseek-ai/schemastery'
import { HARNESS_UPDATE_CHECK_PATH } from './harness-update-contract.ts'
import {
  harnessRuntimePaths,
  readHarnessRuntimeState,
  renderHarnessOverlayManifest,
  writeHarnessRuntimeState,
} from './harness-runtime.ts'
import type {} from './pnpm.ts'
import type {} from './runtime.ts'
import { compareSemVerVersions, parseSemVer } from './update-checker.ts'

/** Stable Cordis plugin name. */
export const name = 'desktop-harness-updates'

/** Services required for registry checks, overlay installation, and restart. */
export const inject = ['desktopRuntime', 'desktopPnpm', 'desktopHarnessRuntime', 'webServer']

const MAX_TIMER_DELAY_MS = 2_147_483_647
const MAX_REGISTRY_RESPONSE_BYTES = 8 * 1024 * 1024

/** Launcher-provided Harness runtime facts for this generation. */
export interface HarnessRuntimeBootstrap {
  /** Harness home containing the overlay state. */
  readonly homeDir: string
  /** Effective Harness family version active in this generation. */
  readonly currentVersion: string
  /** Whether this generation runs from the overlay rather than the bundled runtime. */
  readonly overlayActive: boolean
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Launcher-provided Harness runtime facts. */
    desktopHarnessRuntime: HarnessRuntimeBootstrap
  }
}

/** Harness runtime update policy. */
export interface Config {
  /** Enable background registry checks. */
  enabled: boolean
  /** Delay before the first background check after plugin activation. */
  initialDelayMs: number
  /** Delay between completion of one background check and the next attempt. */
  intervalMs: number
  /** Maximum duration of one registry request before caller-owned cancellation. */
  requestTimeoutMs: number
  /** npm registry origin used for version metadata. */
  registryUrl: string
  /** Harness anchor package queried for the dist-tag. */
  packageName: string
  /** Distribution channel followed by the overlay. */
  distTag: string
}

/** Validated Harness runtime update policy. */
export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
  initialDelayMs: z.number().step(1).min(0).max(MAX_TIMER_DELAY_MS).default(60_000),
  intervalMs: z.number().step(1).min(1).max(MAX_TIMER_DELAY_MS).default(6 * 60 * 60 * 1000),
  requestTimeoutMs: z.number().step(1).min(1).max(MAX_TIMER_DELAY_MS).default(15_000),
  registryUrl: z.string().default('https://registry.npmjs.org'),
  packageName: z.string().default('@deepseek-ai/dsh'),
  distTag: z.string().default('latest'),
})

/**
 * Register effect-scoped Harness update polling, prompting, and overlay installation.
 * @param ctx - Host context carrying the desktop runtime, pnpm, and Harness bootstrap services.
 * @param config - validated polling and registry values.
 */
export function apply(ctx: Context, config: Config): void {
  const runtime = ctx.desktopRuntime
  const adapter = runtime.updates
  const pnpm = ctx.desktopPnpm
  const bootstrap = ctx.desktopHarnessRuntime
  const paths = harnessRuntimePaths(bootstrap.homeDir)

  ctx.effect(() => {
    let disposed = false
    let checking = false
    let availableVersion: string | undefined
    let installingVersion: string | undefined
    let pollTimer: ReturnType<typeof setTimeout> | undefined
    let inFlight: Promise<string | undefined> | undefined
    let installTask: Promise<void> | undefined
    let manualTask: Promise<void> | undefined
    let refreshTray = (): void => {}

    const rememberPrompt = async (version: string): Promise<void> => {
      const state = readHarnessRuntimeState(paths.statePath)
      if (state.lastPromptedVersion === version) return
      try {
        await writeHarnessRuntimeState(paths.statePath, { ...state, lastPromptedVersion: version })
      } catch {
        // Prompt history is optional; failures must not affect the update flow.
      }
    }

    /** Query the registry dist-tag; resolves undefined on any request or validation failure. */
    const checkLatest = async (signal: AbortSignal): Promise<string | undefined> => {
      const response = await adapter.request(
        `${config.registryUrl.replace(/\/+$/u, '')}/${config.packageName}`,
        {
          headers: { accept: 'application/vnd.npm.install-v1+json' },
          signal,
        },
      )
      if (!response.ok) return undefined
      const text = await response.text()
      if (text.length > MAX_REGISTRY_RESPONSE_BYTES) return undefined
      const document: unknown = JSON.parse(text)
      if (typeof document !== 'object' || document === null) return undefined
      const tags = (document as { 'dist-tags'?: unknown })['dist-tags']
      if (typeof tags !== 'object' || tags === null) return undefined
      const latest = (tags as Record<string, unknown>)[config.distTag]
      if (typeof latest !== 'string' || parseSemVer(latest) === null) return undefined
      const order = compareSemVerVersions(latest, bootstrap.currentVersion)
      return order !== null && order > 0 ? latest : undefined
    }

    const startCheck = (): Promise<string | undefined> => {
      if (inFlight !== undefined) return inFlight
      checking = true
      refreshTray()
      const controller = new AbortController()
      const timer = setTimeout(() => { controller.abort() }, config.requestTimeoutMs)
      const task = checkLatest(controller.signal)
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(timer)
          if (inFlight === task) inFlight = undefined
          checking = false
          refreshTray()
        })
      inFlight = task
      return task
    }

    /** Install the overlay at one confirmed version via the packaged pnpm. */
    const install = (version: string): Promise<void> => {
      if (installTask !== undefined) return installTask
      const task = (async () => {
        installingVersion = version
        refreshTray()
        try {
          mkdirSync(paths.overlayDir, { recursive: true })
          writeFileSync(paths.overlayManifest, renderHarnessOverlayManifest(version))
          const controller = new AbortController()
          const handle = pnpm.run(
            ['--dir', paths.overlayDir, 'install', '--prod'],
            controller.signal,
          )
          handle.stdout.resume()
          handle.stderr.resume()
          const outcome = await handle.done
          if (disposed) return
          if (outcome.exitCode !== 0) {
            rmSync(paths.overlayDir, { recursive: true, force: true })
            return
          }
          const state = readHarnessRuntimeState(paths.statePath)
          await writeHarnessRuntimeState(paths.statePath, {
            ...state,
            overlayVersion: version,
            status: 'ready',
          })
          availableVersion = undefined
          if (!disposed && await adapter.confirmHarnessRestart(version) && !disposed) {
            await runtime.requestRestart()
          }
        } catch {
          rmSync(paths.overlayDir, { recursive: true, force: true })
        } finally {
          if (!disposed) {
            installingVersion = undefined
            refreshTray()
          }
        }
      })().finally(() => {
        if (installTask === task) installTask = undefined
      })
      installTask = task
      return task
    }

    const offer = async (version: string, automatic: boolean): Promise<void> => {
      if (disposed) return
      if (automatic) {
        const state = readHarnessRuntimeState(paths.statePath)
        if (state.lastPromptedVersion === version) return
      }
      await rememberPrompt(version)
      let confirmed: boolean
      try {
        confirmed = await adapter.confirmHarnessUpdate(bootstrap.currentVersion, version)
      } catch {
        return
      }
      if (!confirmed || disposed) return
      await install(version)
    }

    const runManualCheck = (): Promise<void> => {
      manualTask ??= (async () => {
        const version = availableVersion ?? await startCheck()
        if (disposed) return
        if (version !== undefined) {
          availableVersion = version
          refreshTray()
          await offer(version, false)
          return
        }
        await adapter.showHarnessCheckResult('up-to-date', bootstrap.currentVersion)
      })().catch(async () => {
        await adapter.showHarnessCheckResult('failed', bootstrap.currentVersion).catch(() => {})
      }).finally(() => { manualTask = undefined })
      return manualTask
    }

    const runBackgroundCheck = async (): Promise<void> => {
      if (inFlight !== undefined || disposed) return
      const version = await startCheck()
      if (disposed || version === undefined) return
      availableVersion = version
      refreshTray()
      await offer(version, true)
    }

    const scheduleBackgroundCheck = (delayMs: number): void => {
      pollTimer = setTimeout(() => {
        pollTimer = undefined
        void runBackgroundCheck().catch(() => {}).finally(() => {
          if (!disposed) scheduleBackgroundCheck(config.intervalMs)
        })
      }, delayMs)
    }

    const unregisterCheckRoute = ctx.webServer.register({
      kind: 'exact',
      path: HARNESS_UPDATE_CHECK_PATH,
      handler: (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        res.statusCode = 202
        res.end()
        void runManualCheck()
      },
    })

    const registration = runtime.registerTrayItem({
      group: 'status',
      order: 20,
      label: () => installingVersion === undefined
        ? availableVersion === undefined
          ? checking ? 'Checking Harness Updates…' : 'Check Harness Updates…'
          : `Harness ${availableVersion} Available`
        : `Installing Harness ${installingVersion}…`,
      invoke: runManualCheck,
    })
    refreshTray = registration.refresh

    if (config.enabled) scheduleBackgroundCheck(config.initialDelayMs)

    return async () => {
      disposed = true
      if (pollTimer !== undefined) clearTimeout(pollTimer)
      unregisterCheckRoute()
      registration.dispose()
      const pending: Promise<unknown>[] = []
      if (inFlight !== undefined) pending.push(inFlight)
      if (installTask !== undefined) pending.push(installTask)
      await Promise.allSettled(pending)
    }
  }, 'dsh-plugin-desktop: Harness update polling, confirmation, and overlay installation')
}
