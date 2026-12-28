/** Copying with an answer: `isCopied` is true for two seconds after each. */
import { useEffect, useRef, useState } from 'react'
import { COPIED_FOR, copyText } from '@/lib/copy'

export function useCopy() {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isGone = useRef(false)

  useEffect(() => {
    isGone.current = false
    return () => {
      isGone.current = true
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const copy = async (text: string) => {
    if (!(await copyText(text)) || isGone.current) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setIsCopied(false), COPIED_FOR)
    setIsCopied(true)
  }
  return { copy, isCopied }
}
