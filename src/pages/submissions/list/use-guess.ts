/** What the venue's name tells, asked once the typing rests. The last answer
 *  stays until the next one is there, so nothing flickers. */
import { useEffect, useState } from 'react'
import { useVenueGuess } from '@/api/submissions'
import type { VenueGuess } from '@/lib/tauri-bindings'

const REST = 200 // ms

export function useGuess(venue: string): VenueGuess | null {
  const [asked, setAsked] = useState(venue)
  const [last, setLast] = useState<VenueGuess | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setAsked(venue), REST)
    return () => clearTimeout(timer)
  }, [venue])
  const { data } = useVenueGuess(asked.trim())
  if (data && data !== last) setLast(data)
  return venue.trim() === '' ? null : last
}
