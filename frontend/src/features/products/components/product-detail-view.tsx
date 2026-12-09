'use client'

import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EventStatusBadge } from '@/features/events/components/event-status-badge'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { useProduct } from '../queries'
import type { ProductDetail } from '../types'
import { ProductActions } from './product-actions'
import { ProductDetailSkeleton } from './product-detail-skeleton'
import { ProductImage } from './product-image'
import { ProductLoadError } from './product-load-error'

export function ProductDetailView({ id }: { id: string }) {
  const { data: product, error, isPending } = useProduct(id)

  if (isPending) return <ProductDetailSkeleton />
  if (error) return <ProductLoadError error={error} />

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <ProductImage url={product.imageUrl} className="size-20" />
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{product.name}</h1>
              {!product.isActive && <Badge variant="outline">Deleted</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">
              Updated {formatDateTime(product.updatedAt)}
            </p>
          </div>
        </div>
        <ProductActions product={product} />
      </div>

      {!product.isActive && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          This product is deleted, so customers can&apos;t add it to new events. Restore it to make
          it available again.
        </p>
      )}
      {product.isActive && product.events.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Used by {product.events.length} active event(s), so it can&apos;t be deleted yet.
        </p>
      )}

      <dl className="grid gap-4 sm:grid-cols-3">
        <Stat label="Unit price" value={formatMoney(product.unitPrice)} />
        <Stat label="Total stock" value={product.totalStock} />
        <Stat
          label="Reserved at peak"
          value={product.reservedPeak}
          hint="Most units held at the same time from now on. Stock can't go below this."
        />
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Active events</h2>
        <ProductEvents product={product} />
      </section>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}

function ProductEvents({ product }: { product: ProductDetail }) {
  if (product.events.length === 0) {
    return (
      <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
        No active events use this product.
      </p>
    )
  }
  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Reserved</TableHead>
              <TableHead>Event dates</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {product.events.map((event) => (
              <TableRow key={event.id}>
                <TableCell className="font-medium">
                  <Link
                    href={`/manage/events/${event.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {event.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <EventStatusBadge status={event.status} />
                </TableCell>
                <TableCell>
                  {formatDate(event.prepareStartAt)} – {formatDate(event.returnDueAt)}
                </TableCell>
                <TableCell>
                  {formatDate(event.startAt)} – {formatDate(event.endAt)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{event.quantity}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Reserved = preparation start to return due. Submitted and under-review requests are listed
        but don&apos;t hold stock until approved; unreturned items stay reserved until returned.
      </p>
    </>
  )
}
