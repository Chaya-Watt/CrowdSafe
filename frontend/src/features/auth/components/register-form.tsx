'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Controller, useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { setServerErrors } from '@/lib/form-errors'
import { login, register } from '../api'
import { authKeys } from '../queries'
import { registerSchema, type RegisterInput } from '../schemas'
import { useRedirectWhenSignedIn } from '../use-redirect-when-signed-in'

const FIELDS = [
  { name: 'name', label: 'Name', type: 'text', autoComplete: 'name' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password' },
  {
    name: 'confirmPassword',
    label: 'Confirm password',
    type: 'password',
    autoComplete: 'new-password',
  },
] as const satisfies readonly {
  name: keyof RegisterInput
  label: string
  type: string
  autoComplete: string
}[]

export function RegisterForm() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const leaving = useRedirectWhenSignedIn()
  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  })
  const { errors, isSubmitting } = form.formState

  async function onSubmit(values: RegisterInput) {
    try {
      await register(values)
    } catch (error) {
      setServerErrors(form, error, { fieldForCode: { EMAIL_TAKEN: 'email' } })
      return
    }
    try {
      // Register sets no cookies, so sign in to start the session.
      queryClient.setQueryData(authKeys.me, await login(values))
    } catch {
      // The account exists now; let the user sign in by hand instead of showing a register error.
      router.replace('/login')
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Create an account</CardTitle>
        <CardDescription>Request safety equipment for your events.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            {FIELDS.map(({ name, label, type, autoComplete }) => (
              <Controller
                key={name}
                name={name}
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={`register-${name}`}>{label}</FieldLabel>
                    <Input
                      {...field}
                      id={`register-${name}`}
                      type={type}
                      autoComplete={autoComplete}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            ))}
            {errors.root?.server && <FieldError>{errors.root.server.message}</FieldError>}
            <Button type="submit" disabled={isSubmitting || leaving}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        Already have an account?&nbsp;
        <Link href="/login" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </CardFooter>
    </Card>
  )
}
