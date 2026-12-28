import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Our own sizes, or `text-ui text-foreground` would lose the first as a colour.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['ui', '2xs'] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
