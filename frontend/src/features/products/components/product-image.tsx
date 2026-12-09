import { PackageIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Thumbnail, or a generic icon when the product has no image. */
export function ProductImage({ url, className }: { url: string | null; className?: string }) {
  if (!url) {
    return (
      <div
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground',
          className,
        )}
      >
        <PackageIcon className="size-5" aria-hidden />
      </div>
    )
  }
  return (
    // Plain <img>: next/image would need remotePatterns open to every host, turning our
    // server into an image proxy for any URL an admin types in.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      // Don't tell third-party image hosts which admin page loaded the image.
      referrerPolicy="no-referrer"
      className={cn('size-10 shrink-0 rounded-md object-cover', className)}
    />
  )
}
