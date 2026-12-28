'use client'

import type * as React from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'

import { cn } from '@/lib/utils'

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input focus-visible:border-ring focus-visible:ring-ring inline-flex h-5 w-8 shrink-0 items-center rounded-full transition-[background-color] outline-none focus-visible:ring-1 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'bg-white pointer-events-none block size-3.5 rounded-full ring-0 transition-transform data-[state=checked]:translate-x-[0.9375rem] data-[state=unchecked]:translate-x-[0.1875rem]'
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
