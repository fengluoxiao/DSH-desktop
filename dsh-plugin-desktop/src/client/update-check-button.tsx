/** Sidebar footer action triggering a manual Harness update check on the Host. */

import { useState } from 'react'
import { IconRefreshOutline14, IconRefreshOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls the ui-sidebar SlotMap merge ('sidebar.footer.action') into scope.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { HARNESS_UPDATE_CHECK_PATH } from '../harness-update-contract.ts'

/** Footer action props: the sidebar column state from the declaring shell. */
export type HarnessUpdateCheckActionProps = PropsRuntime<'sidebar.footer.action'>

/**
 * Render the update-check footer action (icon-only in the rail, labelled row
 * when wide). The click asks the Host for a registry check; the result arrives
 * as a native dialog, so the button only reflects its own in-flight request.
 * @param props - composed slot props.
 * @returns the action button.
 */
export function HarnessUpdateCheckAction({ wide }: HarnessUpdateCheckActionProps) {
  const [busy, setBusy] = useState(false)
  const onClick = (): void => {
    if (busy) return
    setBusy(true)
    void fetch(HARNESS_UPDATE_CHECK_PATH, { method: 'POST' })
      .catch(() => {})
      .finally(() => { setBusy(false) })
  }
  return (
    <button
      type="button"
      className="dshDesktopUpdateCheck"
      data-wide={wide || undefined}
      disabled={busy}
      aria-label="检查 Harness 更新"
      onClick={onClick}
    >
      {wide ? <IconRefreshOutline16 size={16} /> : <IconRefreshOutline14 size={18} />}
      {wide && <span className="dshDesktopUpdateCheckLabel">检查更新</span>}
    </button>
  )
}
