import { toast } from '@/components/ui/toast'
import type { StockWarning } from '../types'

/** After a submit: success, plus a warning when stock looks short (staff decide at approval). */
export function toastSubmitted(eventName: string, warnings: StockWarning[]) {
  toast.add({ type: 'success', title: 'Request submitted', description: eventName })
  if (warnings.length === 0) return
  toast.add({
    type: 'warning',
    title: 'Some equipment may be short on these dates',
    description: `${warnings
      .map((w) => `${w.productName}: ${w.available} of ${w.requested} free`)
      .join(', ')}. Staff will confirm when they review your request.`,
  })
}
