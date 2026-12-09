// Display-only formatting. Amounts arrive as decimal strings and are only turned into numbers here,
// for showing them; the backend does every calculation.

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'THB',
  currencyDisplay: 'narrowSymbol', // "฿" instead of "THB"
})

// Dates are stored in UTC; the business runs on Bangkok time.
const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' })

/** "45000.00" → "฿45,000.00" */
export function formatMoney(amount: string): string {
  return money.format(Number(amount))
}

/** ISO string → "6 Dec 2026, 09:00" (Bangkok time) */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

/** ISO string → "6 Dec 2026" (Bangkok date) */
export function formatDate(iso: string): string {
  return date.format(new Date(iso))
}
