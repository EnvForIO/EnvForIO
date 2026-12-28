import type * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { Loader2Icon } from 'lucide-react'
import { cva, type VariantProps } from 'class-variance-authority'

import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-ui font-medium transition-[color,background-color,border-color,opacity,scale] disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none motion-safe:active:scale-[0.98] [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80',
        destructive: 'bg-danger text-white hover:bg-danger/90',
        outline:
          // The quiet button beside the one in the accent: a fill, no line.
          'border border-transparent bg-neutral hover:bg-foreground/15 active:bg-foreground/20',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-foreground/10',
        ghost: 'font-normal hover:bg-accent active:bg-pressed',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5',
        lg: 'h-10 rounded-md px-6 has-[>svg]:px-4',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    // A button that is only words is in the accent, as every action in text;
    // one that is only an icon stays in ink.
    compoundVariants: [
      {
        variant: 'ghost',
        size: ['default', 'sm', 'lg'],
        class: 'text-primary',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

/**
 * `title` shows as a tip (`lib/tip.ts`), with `keys` after it. Give the
 * reason in `whyDisabled` where one is known: the button then stays in reach
 * of the pointer and the keyboard, so that its tip can say it.
 */
function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  children,
  title,
  keys,
  whyDisabled,
  onClick,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** At work: a spinner in place of the icon, and no second click. The
     * focus stays, which `disabled` would drop. Not with `asChild`. */
    loading?: boolean
    keys?: string
    whyDisabled?: string
  }) {
  const Comp = asChild ? Slot : 'button'
  // An icon alone has no other name.
  const name = size?.startsWith('icon') ? title : undefined

  return (
    <Comp
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size, className }),
        loading && '[&>svg:not(.spinner)]:hidden',
        whyDisabled && 'opacity-50'
      )}
      aria-label={name}
      {...tip(whyDisabled ?? title, whyDisabled ? undefined : keys)}
      aria-disabled={whyDisabled ? true : undefined}
      onClick={whyDisabled ? e => e.preventDefault() : onClick}
      {...props}
      {...(loading && {
        'aria-busy': true,
        // Enter on a focused button clicks it too.
        onClick: event => event.preventDefault(),
      })}
    >
      {loading ? (
        <>
          <Loader2Icon className="spinner animate-spin" />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
