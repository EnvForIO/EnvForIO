/**
 * The tick and the cross as strokes of a brush, the same everywhere. They
 * take the places and the names of Lucide's, whose other icons stay.
 */
import type * as React from 'react'
import { cn } from '@/lib/utils'

function Mark({
  path,
  className,
  ...props
}: React.ComponentProps<'svg'> & { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={24} // unless a class or the button says another size
      height={24}
      fill="currentColor"
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d={path} />
    </svg>
  )
}

type Props = Omit<React.ComponentProps<'svg'>, 'children'>

export const CheckIcon = (props: Props) => (
  <Mark
    path="M2.7 13.6c1.3-1.3 3-2.1 4.2-1.5 1 .5 1.7 2 2.3 3.8C12.3 9.8 16.2 5.2 21.7 2.2c-4.7 5-8 10.7-10.3 17.7-.3.9-2.5 1.9-3 .8-1.3-2.9-3.1-5.5-5.7-7.1z"
    {...props}
  />
)

export const XIcon = (props: Props) => (
  <Mark
    path="M5 4.2c1.5-.9 2.7-.6 3.6.7 1.2 1.7 2.3 3.2 3.5 4.7 2.2-2.6 4.7-4.9 7.7-6.7.5-.3.9.2.6.6-2.5 2.7-4.7 5.4-6.7 8.2 2 2.4 4.1 4.6 6.5 6.5.4.35.35.7-.05.95-1.4.9-2.7.8-3.7-.3-1.5-1.6-2.9-3.2-4.3-4.9-2 2.5-4.4 4.9-7.4 6.9-.5.3-1-.15-.65-.6 2.5-2.7 4.7-5.5 6.5-8.2C8.6 9.5 6.7 7.3 4.9 5.2c-.3-.35-.3-.75.1-1z"
    {...props}
  />
)
