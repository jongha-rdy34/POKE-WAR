import { reasonKo } from '../reasons.ts'

/**
 * Visible Korean reason next to a disabled control (review I6): disabled buttons cannot
 * be focused, so a `title` tooltip is unreachable by keyboard. Link it with
 * `aria-describedby={id}` on the button.
 */
export function Reason({ id, reason }: { id: string; reason: string | null }) {
  if (!reason) return null
  return <small id={id} className="blocker">{reasonKo(reason)}</small>
}
