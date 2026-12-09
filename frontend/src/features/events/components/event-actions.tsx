'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { getErrorMessage } from '@/lib/form-errors'
import { useCancelEvent, useDeleteEvent, useSubmitEvent } from '../queries'
import { EventAction, type EventDetail } from '../types'
import { toastSubmitted } from './submit-toast'

/**
 * The customer's buttons. Shown only for actions in allowedActions, so the rules live in the
 * backend's state machine alone; it re-checks every action anyway (a hidden button isn't security).
 */
export function EventActions({ event }: { event: EventDetail }) {
  const can = (action: (typeof EventAction)[keyof typeof EventAction]) =>
    event.allowedActions.includes(action)

  return (
    <div className="flex flex-wrap gap-2">
      {can(EventAction.EDIT) && (
        <Link
          href={`/my-events/${event.id}/edit`}
          className={buttonVariants({ variant: 'outline' })}
        >
          Edit
        </Link>
      )}
      {can(EventAction.SUBMIT) && <SubmitButton event={event} />}
      {can(EventAction.CANCEL) && <CancelButton event={event} />}
      {can(EventAction.DELETE) && <DeleteButton event={event} />}
    </div>
  )
}

function SubmitButton({ event }: { event: EventDetail }) {
  const submitEvent = useSubmitEvent()
  return (
    <Button
      disabled={submitEvent.isPending}
      onClick={() =>
        submitEvent.mutate(event.id, {
          onSuccess: ({ warnings }) => toastSubmitted(event.name, warnings),
          // e.g. 409 PRODUCT_UNAVAILABLE, TOO_LATE, STATUS_CHANGED: the refetch shows the new state.
          onError: (error) =>
            toast.add({
              type: 'error',
              title: "Couldn't submit",
              description: getErrorMessage(error),
            }),
        })
      }
    >
      {submitEvent.isPending ? 'Submitting…' : 'Submit request'}
    </Button>
  )
}

function CancelButton({ event }: { event: EventDetail }) {
  const [open, setOpen] = useState(false)
  const cancelEvent = useCancelEvent()

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !cancelEvent.isPending && setOpen(next)}
      trigger="Cancel event"
      title={`Cancel ${event.name}?`}
      description="The request is withdrawn and any reserved equipment is released. This can't be undone."
      confirm={cancelEvent.isPending ? 'Cancelling…' : 'Cancel event'}
      keep="Keep event"
      pending={cancelEvent.isPending}
      onConfirm={() =>
        cancelEvent.mutate(event.id, {
          onSuccess: () =>
            toast.add({ type: 'success', title: 'Event cancelled', description: event.name }),
          onError: (error) =>
            toast.add({
              type: 'error',
              title: "Couldn't cancel",
              description: getErrorMessage(error),
            }),
          onSettled: () => setOpen(false),
        })
      }
    />
  )
}

function DeleteButton({ event }: { event: EventDetail }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const deleteEvent = useDeleteEvent()

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !deleteEvent.isPending && setOpen(next)}
      trigger="Delete draft"
      title={`Delete ${event.name}?`}
      description="The draft is removed for good."
      confirm={deleteEvent.isPending ? 'Deleting…' : 'Delete'}
      keep="Keep draft"
      pending={deleteEvent.isPending}
      onConfirm={() =>
        deleteEvent.mutate(event.id, {
          onSuccess: () => {
            toast.add({ type: 'success', title: 'Draft deleted', description: event.name })
            router.push('/my-events')
          },
          onError: (error) => {
            toast.add({
              type: 'error',
              title: "Couldn't delete",
              description: getErrorMessage(error),
            })
            setOpen(false)
          },
        })
      }
    />
  )
}

function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  confirm,
  keep,
  pending,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: string
  title: string
  description: string
  confirm: string
  keep: string
  pending: boolean
  onConfirm: () => void
}) {
  return (
    // Stays open while the request runs, so the result is tied to the click that caused it.
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger render={<Button variant="destructive" />}>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{keep}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={pending} onClick={onConfirm}>
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
