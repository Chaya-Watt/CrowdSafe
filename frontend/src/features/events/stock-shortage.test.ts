import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { describeShortage } from './stock-shortage'

const apiError = (code: string, details?: unknown) =>
  new ApiError(409, code, 'Not enough stock', details)

describe('describeShortage', () => {
  it('lists each short product', () => {
    const error = apiError('INSUFFICIENT_STOCK', {
      items: [
        { productId: 'a', productName: 'CCTV Kit', requested: 3, available: 1 },
        { productId: 'b', productName: 'Drone', requested: 2, available: 0 },
      ],
    })
    expect(describeShortage(error)).toBe('CCTV Kit: 1 free, 3 needed; Drone: 0 free, 2 needed')
  })

  it('is undefined for other errors or unexpected details', () => {
    expect(describeShortage(apiError('STATUS_CHANGED'))).toBeUndefined()
    expect(describeShortage(apiError('INSUFFICIENT_STOCK', { items: 'nope' }))).toBeUndefined()
    expect(describeShortage(new Error('x'))).toBeUndefined()
  })
})
