/** Host platforms whose native chrome has a desktop presentation. */
export type DesktopClientPlatform = 'darwin' | 'win32' | 'linux'

/** Validated renderer environment supplied by the Electron Host. */
export interface DesktopClientEnvironment {
  /** Electron Host platform used for native spacing and drag regions. */
  platform: DesktopClientPlatform
}

const PLATFORMS = new Set<DesktopClientPlatform>(['darwin', 'win32', 'linux'])

/**
 * Validate the Electron-owned query marker before any desktop client effects run.
 * @param search - URL search string, including or omitting the leading question mark.
 * @returns the validated desktop renderer environment.
 */
export function parseDesktopClientEnvironment(search: string): DesktopClientEnvironment {
  const params = new URLSearchParams(search)
  const platform = params.get('dsh-desktop-platform')
  if (!PLATFORMS.has(platform as DesktopClientPlatform)) {
    throw new Error(`dsh-plugin-desktop: invalid or missing dsh-desktop-platform ${JSON.stringify(platform)}`)
  }
  return { platform: platform as DesktopClientPlatform }
}
