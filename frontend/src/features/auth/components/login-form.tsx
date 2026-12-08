'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { setServerErrors } from '@/lib/form-errors'
import { login } from '../api'
import { safeNextPath } from '../paths'
import { authKeys, useMe } from '../queries'
import { loginSchema, type LoginInput } from '../schemas'

export function LoginForm() {
  const router = useRouter()
  const queryClient = useQueryClient()
  // Already signed in (expired access cookie but a valid refresh cookie, which proxy.ts can't see)
  // or just logged in below: either way `me` gets a value and the effect navigates.
  const { data: me } = useMe()
  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const { errors, isSubmitting } = form.formState

  useEffect(() => {
    if (!me) return
    // Read here, not with useSearchParams, which would push this form out of the static shell.
    const next = new URLSearchParams(window.location.search).get('next')
    router.replace(safeNextPath(next, me.role))
  }, [me, router])

  async function onSubmit(values: LoginInput) {
    try {
      queryClient.setQueryData(authKeys.me, await login(values))
    } catch (error) {
      setServerErrors(form, error)
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Sign in to request and manage safety equipment.</CardDescription>
      </CardHeader>
      <CardContent>
        {/* noValidate: Zod shows the messages instead of the browser's built-in popups. */}
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            <Controller
              name="email"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="login-email">Email</FieldLabel>
                  <Input
                    {...field}
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              name="password"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="login-password">Password</FieldLabel>
                  <Input
                    {...field}
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            {errors.root?.server && <FieldError>{errors.root.server.message}</FieldError>}
            <Button type="submit" disabled={isSubmitting || me !== undefined}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
