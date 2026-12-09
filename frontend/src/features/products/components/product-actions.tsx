'use client'

import Link from 'next/link'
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
import { useDeleteProduct, useRestoreProduct } from '../queries'
import type { ProductDetail } from '../types'

/** Edit, plus Delete (active) or Restore (deleted). */
export function ProductActions({ product }: { product: ProductDetail }) {
  return (
    <div className="flex gap-2">
      <Link
        href={`/admin/products/${product.id}/edit`}
        className={buttonVariants({ variant: 'outline' })}
      >
        Edit
      </Link>
      {product.isActive ? (
        <DeleteProductButton product={product} />
      ) : (
        <RestoreProductButton product={product} />
      )}
    </div>
  )
}

function DeleteProductButton({ product }: { product: ProductDetail }) {
  const [open, setOpen] = useState(false)
  const deleteProduct = useDeleteProduct()

  function confirmDelete() {
    deleteProduct.mutate(product.id, {
      onSuccess: () =>
        toast.add({ type: 'success', title: 'Product deleted', description: product.name }),
      // 409 PRODUCT_IN_USE: an event started using it after this page loaded.
      onError: (error) =>
        toast.add({
          type: 'error',
          title: "Couldn't delete product",
          description: getErrorMessage(error),
        }),
      onSettled: () => setOpen(false),
    })
  }

  return (
    // Stay open while the request runs, so the result is tied to the click that caused it.
    <AlertDialog open={open} onOpenChange={(next) => !deleteProduct.isPending && setOpen(next)}>
      {/* Disabled only as a hint: the backend re-checks under a row lock. */}
      <AlertDialogTrigger
        render={<Button variant="destructive" />}
        disabled={product.events.length > 0}
      >
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {product.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be hidden from new events. Past events keep their history, and you can restore
            it later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteProduct.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleteProduct.isPending}
            onClick={confirmDelete}
          >
            {deleteProduct.isPending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// No confirmation: restoring is harmless and can be undone by deleting again.
function RestoreProductButton({ product }: { product: ProductDetail }) {
  const restoreProduct = useRestoreProduct()
  return (
    <Button
      disabled={restoreProduct.isPending}
      onClick={() =>
        restoreProduct.mutate(product.id, {
          onSuccess: () =>
            toast.add({ type: 'success', title: 'Product restored', description: product.name }),
          onError: (error) =>
            toast.add({
              type: 'error',
              title: "Couldn't restore product",
              description: getErrorMessage(error),
            }),
        })
      }
    >
      {restoreProduct.isPending ? 'Restoring…' : 'Restore'}
    </Button>
  )
}
