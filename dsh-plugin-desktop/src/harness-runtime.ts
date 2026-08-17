/** Launcher-managed Harness runtime overlay: paths, state, and anchor resolution. */

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'

/** Harness family anchor package whose version represents the whole runtime. */
export const HARNESS_ANCHOR_PACKAGE = '@deepseek-ai/dsh'

/** Runtime bundle packages installed into the overlay at the target version. */
export const HARNESS_OVERLAY_PACKAGES = [
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
] as const

const OVERLAY_STATE_VERSION = 1

/** Filesystem layout of the launcher-managed Harness runtime overlay. */
export interface HarnessRuntimePaths {
  /** Root directory owned by the overlay manager. */
  rootDir: string
  /** pnpm project receiving the updated Harness family. */
  overlayDir: string
  /** Overlay package manifest used as the resolution anchor while active. */
  overlayManifest: string
  /** Persisted overlay state document. */
  statePath: string
}

/** Persisted Harness overlay state. */
export interface HarnessRuntimeState {
  readonly version: typeof OVERLAY_STATE_VERSION
  /** Installed overlay runtime version, present after a successful install. */
  readonly overlayVersion?: string
  /** `disabled` parks a failing overlay so the next launch uses the bundled runtime. */
  readonly status?: 'ready' | 'disabled'
  /** Newest version already offered to the operator. */
  readonly lastPromptedVersion?: string
}

/** Resolve the overlay layout inside the DSH home. */
export function harnessRuntimePaths(home: string): HarnessRuntimePaths {
  const rootDir = join(home, 'harness-runtime')
  const overlayDir = join(rootDir, 'overlay')
  return {
    rootDir,
    overlayDir,
    overlayManifest: join(overlayDir, 'package.json'),
    statePath: join(rootDir, 'state.json'),
  }
}

/** Read the overlay state, treating a missing or malformed document as absent. */
export function readHarnessRuntimeState(statePath: string): HarnessRuntimeState {
  let text: string
  try {
    text = readFileSync(statePath, 'utf8')
  } catch {
    return { version: OVERLAY_STATE_VERSION }
  }
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { version: OVERLAY_STATE_VERSION }
    }
    const record = value as Record<string, unknown>
    return {
      version: OVERLAY_STATE_VERSION,
      ...(typeof record.overlayVersion === 'string' ? { overlayVersion: record.overlayVersion } : {}),
      ...(record.status === 'ready' || record.status === 'disabled' ? { status: record.status } : {}),
      ...(typeof record.lastPromptedVersion === 'string' ? { lastPromptedVersion: record.lastPromptedVersion } : {}),
    }
  } catch {
    return { version: OVERLAY_STATE_VERSION }
  }
}

/** Persist the overlay state with the usual private-file permissions. */
export async function writeHarnessRuntimeState(
  statePath: string,
  state: HarnessRuntimeState,
): Promise<void> {
  await writeFileAtomic(statePath, `${JSON.stringify(state, null, 2)}\n`, {
    mode: 0o600,
    dirMode: 0o700,
  })
}

/**
 * Resolve the Harness installation anchor for one launch.
 * @param home - DSH home containing the overlay state.
 * @param bundledAnchor - package manifest of the shell installation.
 * @returns the ready overlay manifest when usable, otherwise the bundled anchor.
 */
export function resolveHarnessInstallAnchor(home: string, bundledAnchor: string): string {
  const paths = harnessRuntimePaths(home)
  const state = readHarnessRuntimeState(paths.statePath)
  if (state.status !== 'ready' || state.overlayVersion === undefined) return bundledAnchor
  if (!existsSync(paths.overlayManifest)) return bundledAnchor
  return paths.overlayManifest
}

/** Park the overlay so the next launch falls back to the bundled runtime. */
export async function disableHarnessRuntimeOverlay(home: string): Promise<void> {
  const paths = harnessRuntimePaths(home)
  const state = readHarnessRuntimeState(paths.statePath)
  await writeHarnessRuntimeState(paths.statePath, {
    ...state,
    status: 'disabled',
  })
}

/** Read the Harness family version resolvable from one installation anchor. */
export function harnessVersionFromAnchor(anchor: string): string {
  const require = createRequire(pathToFileURL(anchor).href)
  const manifestPath = require.resolve(`${HARNESS_ANCHOR_PACKAGE}/package.json`)
  const value: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (typeof value !== 'object' || value === null
    || typeof (value as { version?: unknown }).version !== 'string') {
    throw new Error(`dsh-plugin-desktop: ${HARNESS_ANCHOR_PACKAGE} has no version below ${dirname(anchor)}`)
  }
  return (value as { version: string }).version
}

/** Render the overlay manifest pinned to one exact Harness family version. */
export function renderHarnessOverlayManifest(version: string): string {
  return `${JSON.stringify({
    name: 'dsh-desktop-harness-overlay',
    private: true,
    dependencies: Object.fromEntries(
      HARNESS_OVERLAY_PACKAGES.map(name => [name, version]),
    ),
  }, null, 2)}\n`
}
