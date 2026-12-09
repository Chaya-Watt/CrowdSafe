import type { UseFormReturn } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { getErrorMessage, setServerErrors } from './form-errors'

type Values = { name: string; email: string; password: string }

// setServerErrors only needs these two methods, so a fake avoids rendering React.
function makeForm() {
  const setError = vi.fn()
  const values: Values = { name: '', email: '', password: '' }
  const form = { setError, getValues: () => values } as unknown as Pick<
    UseFormReturn<Values>,
    'setError' | 'getValues'
  >
  return { form, setError }
}

function validationError(fieldErrors: Record<string, string[]>) {
  return new ApiError(400, 'VALIDATION_ERROR', 'Invalid request body', {
    formErrors: [],
    fieldErrors,
  })
}

describe('getErrorMessage', () => {
  it.each([
    ['network error', new ApiError(0, 'NETWORK_ERROR', 'x'), /Cannot reach the server/],
    ['5xx', new ApiError(500, 'INTERNAL_ERROR', 'stack trace'), /on our side/],
    [
      '4xx from the API',
      new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong password'),
      /^Wrong password$/,
    ],
    ['non-API error', new Error('boom'), /Something went wrong/],
  ])('%s', (_, error, expected) => {
    expect(getErrorMessage(error)).toMatch(expected)
  })

  it.each([
    [undefined, 'a few minutes'],
    [30, '30 seconds'],
    [60, '1 minute'],
    [61, '2 minutes'],
    [900, '15 minutes'],
  ])('429 with Retry-After %s says %s', (retryAfter, wait) => {
    const error = new ApiError(429, 'TOO_MANY_REQUESTS', 'x', undefined, retryAfter)
    expect(getErrorMessage(error)).toBe(`Too many attempts. Try again in ${wait}.`)
  })
})

describe('setServerErrors', () => {
  it('puts 400 field errors under matching fields, first message only', () => {
    const { form, setError } = makeForm()
    setServerErrors(
      form,
      validationError({ email: ['Invalid email', 'Too long'], password: ['Too short'] }),
    )

    expect(setError).toHaveBeenCalledTimes(2)
    expect(setError).toHaveBeenCalledWith('email', { message: 'Invalid email' })
    expect(setError).toHaveBeenCalledWith('password', { message: 'Too short' })
  })

  it('ignores field errors for fields the form does not have', () => {
    const { form, setError } = makeForm()
    setServerErrors(form, validationError({ email: ['Invalid email'], role: ['Not allowed'] }))

    expect(setError).toHaveBeenCalledTimes(1)
    expect(setError).toHaveBeenCalledWith('email', { message: 'Invalid email' })
  })

  it('falls back to root.server when no field error matches, so the failure is never silent', () => {
    const { form, setError } = makeForm()
    setServerErrors(form, validationError({ role: ['Not allowed'] }))

    expect(setError).toHaveBeenCalledExactlyOnceWith('root.server', {
      message: 'Invalid request body',
    })
  })

  it('puts a code listed in fieldForCode under that field', () => {
    const { form, setError } = makeForm()
    const error = new ApiError(409, 'EMAIL_TAKEN', 'Email is already registered')
    setServerErrors(form, error, { fieldForCode: { EMAIL_TAKEN: 'email' } })

    expect(setError).toHaveBeenCalledExactlyOnceWith('email', {
      message: 'Email is already registered',
    })
  })

  it.each([
    [
      '401',
      new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
      'Invalid email or password',
    ],
    [
      '409 without a fieldForCode entry',
      new ApiError(409, 'EMAIL_TAKEN', 'Email is already registered'),
      'Email is already registered',
    ],
    [
      'network error',
      new ApiError(0, 'NETWORK_ERROR', 'x'),
      'Cannot reach the server. Check your connection and try again.',
    ],
    ['non-API error', new TypeError('x'), 'Something went wrong. Please try again.'],
  ])('puts %s on root.server', (_, error, message) => {
    const { form, setError } = makeForm()
    setServerErrors(form, error)

    expect(setError).toHaveBeenCalledExactlyOnceWith('root.server', { message })
  })
})
