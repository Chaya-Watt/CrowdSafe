import { describe, expect, it } from 'vitest'
import { pickChanged, productFormSchema, toProductFormValues } from './schemas'
import type { Product } from './types'

const valid = { name: ' Drone ', totalStock: ' 5 ', unitPrice: '1500.50', imageUrl: '' }

function errorFields(values: Record<string, string>) {
  const result = productFormSchema.safeParse({ ...valid, ...values })
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))
}

describe('productFormSchema', () => {
  it('turns form strings into the API body', () => {
    expect(productFormSchema.parse(valid)).toEqual({
      name: 'Drone',
      totalStock: 5,
      unitPrice: '1500.50',
      imageUrl: null,
    })
  })

  it('keeps an https image URL', () => {
    const url = 'https://example.com/drone.png'
    expect(productFormSchema.parse({ ...valid, imageUrl: url }).imageUrl).toBe(url)
  })

  it.each(['http://example.com/a.png', 'javascript:alert(1)', 'not a url'])(
    'rejects image URL %s',
    (imageUrl) => expect(errorFields({ imageUrl })).toEqual(['imageUrl']),
  )

  it.each(['', '-1', '1.5', '1e3', '1000001'])('rejects stock "%s"', (totalStock) =>
    expect(errorFields({ totalStock })).toEqual(['totalStock']),
  )

  it('accepts the stock limits', () => {
    expect(errorFields({ totalStock: '0' })).toEqual([])
    expect(errorFields({ totalStock: '1000000' })).toEqual([])
  })

  it.each(['', '1500.123', '-1', '1,500', '12345678901'])('rejects price "%s"', (unitPrice) =>
    expect(errorFields({ unitPrice })).toEqual(['unitPrice']),
  )

  it('rejects a blank name', () => {
    expect(errorFields({ name: '   ' })).toEqual(['name'])
  })
})

describe('toProductFormValues', () => {
  it('maps a product to strings, with no image as ""', () => {
    const product: Product = {
      id: 'p1',
      name: 'Drone',
      totalStock: 3,
      unitPrice: '900.00',
      isActive: true,
      imageUrl: null,
      createdAt: '',
      updatedAt: '',
    }
    expect(toProductFormValues(product)).toEqual({
      name: 'Drone',
      totalStock: '3',
      unitPrice: '900.00',
      imageUrl: '',
    })
  })
})

describe('pickChanged', () => {
  const values = { name: 'Drone', totalStock: 5, unitPrice: '1500.00', imageUrl: null }

  it('keeps only dirty fields', () => {
    expect(pickChanged(values, { unitPrice: true })).toEqual({ unitPrice: '1500.00' })
  })

  it('keeps a cleared image as null so the backend removes it', () => {
    expect(pickChanged(values, { imageUrl: true })).toEqual({ imageUrl: null })
  })

  it('skips fields marked false', () => {
    expect(pickChanged(values, { name: false, totalStock: true })).toEqual({ totalStock: 5 })
  })
})
