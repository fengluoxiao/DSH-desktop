/** Desktop-owned native directory-picker backend driven by the Electron window. */

import type { Context } from '@deepseek-ai/cordis'
import { DirectoryPicker } from '@deepseek-ai/dsh-host-directory-picker'
import type { DirectoryPickerCapability } from '@deepseek-ai/dsh-host-directory-picker'
import type {} from './runtime.ts'

/**
 * The `ctx.directoryPicker` desktop implementation: instead of spawning a
 * child-process COM dialog (which the packaged Electron executable cannot do
 * as plain Node), the chooser is the window-modal system folder picker the
 * launcher already owns. Composed on Windows in place of the adaptive chooser.
 */
export default class DesktopDirectoryPicker extends DirectoryPicker {
  private readonly desktopCapability: DirectoryPickerCapability = {
    kind: 'native',
    pick: (signal) => {
      const runtime = this.ctx.get('desktopRuntime')
      if (runtime === undefined) {
        return Promise.reject(new Error(
          'dsh-plugin-desktop: the desktop directory picker requires the desktop launcher (desktopRuntime)',
        ))
      }
      return runtime.pickDirectory(signal)
    },
  }

  constructor(ctx: Context) {
    super(ctx)
  }

  /**
   * The native interaction capability backed by the Electron window.
   * @returns the stable `native` capability object.
   */
  capability(): DirectoryPickerCapability {
    return this.desktopCapability
  }
}
