'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { useStaff } from '@/features/users/queries'
import { getErrorMessage, setServerErrors } from '@/lib/form-errors'
import type { ScheduleChange, StaffActionPath } from '../api'
import {
  useAssignEvent,
  useRejectEvent,
  useReturnEvent,
  useStaffAction,
  useUpdateSchedule,
} from '../queries'
import { MAX_PREP_DAYS, scheduleFormSchema, toScheduleFormValues } from '../schemas'
import { describeShortage } from '../stock-shortage'
import { EventAction, EventStatus, type EventActionValue, type EventDetail } from '../types'

type SimpleAction = { action: EventActionValue; path: StaffActionPath; label: string; done: string }

// One button each, no input. Order = the order they come up in an event's life.
const SIMPLE_ACTIONS: SimpleAction[] = [
  {
    action: EventAction.START_REVIEW,
    path: 'start-review',
    label: 'Start review',
    done: 'Review started',
  },
  { action: EventAction.APPROVE, path: 'approve', label: 'Approve', done: 'Event approved' },
  {
    action: EventAction.PREPARE,
    path: 'prepare',
    label: 'Start preparing',
    done: 'Preparation started',
  },
  { action: EventAction.DEPLOY, path: 'deploy', label: 'Mark deployed', done: 'Marked deployed' },
  {
    action: EventAction.AWAIT_RETURN,
    path: 'await-return',
    label: 'Mark awaiting return',
    done: 'Marked awaiting return',
  },
  {
    action: EventAction.MARK_OVERDUE,
    path: 'mark-overdue',
    label: 'Mark overdue',
    done: 'Marked overdue',
  },
]

// Mirrors the backend (events.staff.service.ts): preparation days stop mattering once preparing.
// Display only: the backend refuses the change anyway.
const PREP_ADJUSTABLE: readonly string[] = [
  EventStatus.SUBMITTED,
  EventStatus.UNDER_REVIEW,
  EventStatus.APPROVED,
]

const errorToast = (title: string, error: unknown) => {
  const shortage = describeShortage(error)
  toast.add({
    type: 'error',
    title,
    description: shortage ? `${getErrorMessage(error)}. ${shortage}.` : getErrorMessage(error),
  })
}

/** Staff/admin buttons, from allowedActions only: the backend decides who may do what, when. */
export function StaffEventActions({ event }: { event: EventDetail }) {
  const can = (action: EventActionValue) => event.allowedActions.includes(action)
  return (
    <div className="flex flex-wrap gap-2">
      {SIMPLE_ACTIONS.filter(({ action }) => can(action)).map((action) => (
        <SimpleActionButton key={action.action} event={event} action={action} />
      ))}
      {can(EventAction.REJECT) && <RejectDialog event={event} />}
      {can(EventAction.RETURN) && <ReturnDialog event={event} />}
      {can(EventAction.EDIT_SCHEDULE) && <ScheduleDialog event={event} />}
    </div>
  )
}

function SimpleActionButton({ event, action }: { event: EventDetail; action: SimpleAction }) {
  const staffAction = useStaffAction()
  return (
    <Button
      disabled={staffAction.isPending}
      onClick={() =>
        staffAction.mutate(
          { id: event.id, path: action.path },
          {
            onSuccess: () =>
              toast.add({ type: 'success', title: action.done, description: event.name }),
            // e.g. 409 INSUFFICIENT_STOCK, STATUS_CHANGED: the refetch (onSettled) shows the new state.
            onError: (error) => errorToast(`Couldn't ${action.label.toLowerCase()}`, error),
          },
        )
      }
    >
      {staffAction.isPending ? 'Working…' : action.label}
    </Button>
  )
}

function RejectDialog({ event }: { event: EventDetail }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const rejectEvent = useRejectEvent()

  function confirm() {
    if (!reason.trim()) {
      setError('A reason is required: the customer sees it')
      return
    }
    rejectEvent.mutate(
      { id: event.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.add({ type: 'success', title: 'Event rejected', description: event.name })
          setOpen(false)
          setReason('')
        },
        onError: (err) => setError(getErrorMessage(err)),
      },
    )
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (rejectEvent.isPending) return
        setOpen(next)
        setError(undefined)
      }}
    >
      <AlertDialogTrigger render={<Button variant="destructive" />}>Reject</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reject {event.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The customer sees this reason and can edit the request and submit it again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="reject-reason">Reason</FieldLabel>
          <Textarea
            id="reject-reason"
            value={reason}
            maxLength={1000}
            aria-invalid={Boolean(error)}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={rejectEvent.isPending}>Keep reviewing</AlertDialogCancel>
          <Button variant="destructive" disabled={rejectEvent.isPending} onClick={confirm}>
            {rejectEvent.isPending ? 'Rejecting…' : 'Reject'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function ReturnDialog({ event }: { event: EventDetail }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const returnEvent = useReturnEvent()

  return (
    <AlertDialog open={open} onOpenChange={(next) => !returnEvent.isPending && setOpen(next)}>
      <AlertDialogTrigger render={<Button />}>Mark returned</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Mark {event.name} returned?</AlertDialogTitle>
          <AlertDialogDescription>
            All equipment is back. It becomes available for other events.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor="return-note">Note (optional)</FieldLabel>
          <Textarea
            id="return-note"
            value={note}
            maxLength={1000}
            placeholder="e.g. 1 camera returned with a cracked lens"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={returnEvent.isPending}>Cancel</AlertDialogCancel>
          <Button
            disabled={returnEvent.isPending}
            onClick={() =>
              returnEvent.mutate(
                { id: event.id, note: note.trim() || undefined },
                {
                  onSuccess: () => {
                    toast.add({
                      type: 'success',
                      title: 'Marked returned',
                      description: event.name,
                    })
                    setNote('')
                  },
                  onError: (error) => errorToast("Couldn't mark returned", error),
                  onSettled: () => setOpen(false),
                },
              )
            }
          >
            {returnEvent.isPending ? 'Saving…' : 'Mark returned'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function ScheduleDialog({ event }: { event: EventDetail }) {
  const [open, setOpen] = useState(false)
  const updateSchedule = useUpdateSchedule()
  const form = useForm({
    resolver: zodResolver(scheduleFormSchema),
    defaultValues: toScheduleFormValues(event),
  })
  const { errors, isDirty, dirtyFields } = form.formState
  const prepAdjustable = PREP_ADJUSTABLE.includes(event.status)

  // Send only what changed: the backend re-checks stock, and rejects prepDays once preparing.
  function onSubmit(values: { prepDays: number; returnDueAt: string }) {
    const change: ScheduleChange = {
      ...(dirtyFields.prepDays && { prepDays: values.prepDays }),
      ...(dirtyFields.returnDueAt && { returnDueAt: values.returnDueAt }),
    }
    return updateSchedule
      .mutateAsync({ id: event.id, change })
      .then(() => {
        toast.add({ type: 'success', title: 'Schedule changed', description: event.name })
        setOpen(false)
      })
      .catch((error: unknown) => {
        setServerErrors(form, error)
        const shortage = describeShortage(error)
        if (shortage)
          form.setError('root.server', { message: `${getErrorMessage(error)}. ${shortage}.` })
      })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (form.formState.isSubmitting) return
        // Start from the event's current dates every time it opens.
        if (next) form.reset(toScheduleFormValues(event))
        setOpen(next)
      }}
    >
      <AlertDialogTrigger render={<Button variant="outline" />}>Change schedule</AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Change schedule</AlertDialogTitle>
            <AlertDialogDescription>
              Moves when equipment is reserved. The event dates stay as the customer set them.
              {event.status !== EventStatus.SUBMITTED && event.status !== EventStatus.UNDER_REVIEW
                ? ' Stock is checked again for the new dates.'
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FieldGroup>
            {prepAdjustable && (
              <Controller
                name="prepDays"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="schedule-prepDays">Preparation days</FieldLabel>
                    <Input
                      {...field}
                      id="schedule-prepDays"
                      inputMode="numeric"
                      autoComplete="off"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldDescription>
                      Days before the start that equipment is set up (0–{MAX_PREP_DAYS}).
                    </FieldDescription>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            )}
            <Controller
              name="returnDueAt"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="schedule-returnDueAt">Return due (Bangkok time)</FieldLabel>
                  <Input
                    {...field}
                    id="schedule-returnDueAt"
                    type="datetime-local"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            {errors.root?.server && <FieldError>{errors.root.server.message}</FieldError>}
          </FieldGroup>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={form.formState.isSubmitting}>
              Cancel
            </AlertDialogCancel>
            <Button type="submit" disabled={form.formState.isSubmitting || !isDirty}>
              {form.formState.isSubmitting ? 'Saving…' : 'Save'}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Admin: hand the event to another staff member. Shown only when ASSIGN is allowed. */
export function AssignControl({ event }: { event: EventDetail }) {
  const staff = useStaff()
  const assignEvent = useAssignEvent()
  const [staffId, setStaffId] = useState(event.assignedStaff?.id ?? '')

  return (
    <div className="flex items-center gap-2">
      <NativeSelect
        size="sm"
        aria-label="Assign to"
        value={staffId}
        onChange={(e) => setStaffId(e.target.value)}
      >
        <NativeSelectOption value="" disabled>
          Choose staff
        </NativeSelectOption>
        {staff.data?.map((member) => (
          <NativeSelectOption key={member.id} value={member.id}>
            {member.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        size="sm"
        variant="outline"
        disabled={!staffId || staffId === event.assignedStaff?.id || assignEvent.isPending}
        onClick={() =>
          assignEvent.mutate(
            { id: event.id, staffId },
            {
              onSuccess: (saved) =>
                toast.add({
                  type: 'success',
                  title: 'Reassigned',
                  description: `${saved.name} → ${saved.assignedStaff?.name ?? ''}`,
                }),
              onError: (error) => errorToast("Couldn't reassign", error),
            },
          )
        }
      >
        {assignEvent.isPending ? 'Saving…' : 'Reassign'}
      </Button>
    </div>
  )
}
