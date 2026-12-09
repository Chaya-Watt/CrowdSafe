import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { ApiError } from './api'

type FlattenedErrors = { formErrors: string[]; fieldErrors: Record<string, string[] | undefined> }

/** A message that is safe to show to the user for any error thrown by apiFetch. */
export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  if (error.status === 0) return 'Cannot reach the server. Check your connection and try again.'
  if (error.status === 429)
    return `Too many attempts. Try again in ${formatWait(error.retryAfter)}.`
  if (error.status >= 500) return 'Something went wrong on our side. Please try again.'
  return error.message
}

type SetServerErrorsOptions<T extends FieldValues> = {
  /** Show these error codes under a field, e.g. `{ EMAIL_TAKEN: 'email' }`. */
  fieldForCode?: Partial<Record<string, Path<T>>>
}

/**
 * Puts a failed submit's errors on the form: 400 field errors and `fieldForCode` matches go
 * under their fields, anything else becomes `errors.root.server` (cleared on the next submit).
 */
export function setServerErrors<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, 'setError' | 'getValues'>,
  error: unknown,
  { fieldForCode }: SetServerErrorsOptions<T> = {},
): void {
  const codeField = error instanceof ApiError ? fieldForCode?.[error.code] : undefined
  if (error instanceof ApiError && codeField) {
    form.setError(codeField, { message: error.message })
    return
  }

  const formFields = Object.keys(form.getValues())
  let matched = false

  for (const [name, message] of Object.entries(getFieldErrors(error))) {
    if (!formFields.includes(name)) continue
    // Safe cast: name was just checked against the form's own fields.
    form.setError(name as Path<T>, { message })
    matched = true
  }

  if (!matched) form.setError('root.server', { message: getErrorMessage(error) })
}

// Backend sends z.flattenError(...) as details of a 400 VALIDATION_ERROR.
function getFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return {}
  if (!isFlattened(error.details)) return {}

  const result: Record<string, string> = {}
  for (const [name, messages] of Object.entries(error.details.fieldErrors)) {
    const first = messages?.[0]
    if (first) result[name] = first
  }
  return result
}

function isFlattened(details: unknown): details is FlattenedErrors {
  return (
    typeof details === 'object' &&
    details !== null &&
    'fieldErrors' in details &&
    typeof details.fieldErrors === 'object' &&
    details.fieldErrors !== null
  )
}

function formatWait(seconds: number | undefined): string {
  if (!seconds) return 'a few minutes'
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}
