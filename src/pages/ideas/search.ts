/** The ideas that have every word somewhere in what the list shows of them. */
import type { Idea } from '@/lib/tauri-bindings'
import { plain, wordsOf } from '@/pages/papers/library'

export function searchIdeas(ideas: Idea[], query: string): Idea[] {
  const words = wordsOf(query)
  if (words.length === 0) return ideas
  return ideas.filter(({ title, description, venue, tags }) => {
    const names = tags.map(tag => `#${tag.name}`)
    const text = plain([title, description, venue, ...names].join(' '))
    return words.every(word => text.includes(word))
  })
}
