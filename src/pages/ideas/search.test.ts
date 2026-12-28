import { expect, it } from 'vitest'
import type { Idea } from '@/lib/tauri-bindings'
import { searchIdeas } from './search'

const idea = (title: string, venue: string, tag: string) =>
  ({ title, description: '', venue, tags: [{ id: 1, name: tag }] }) as Idea

it('finds ideas by all the words, wherever they are', () => {
  const ideas = [
    idea('Pseudo labels', 'MICCAI', 'vision'),
    idea('Müller cells', 'Nature', 'vision'),
  ]
  const titles = (query: string) => searchIdeas(ideas, query).map(i => i.title)
  expect(titles('  ')).toHaveLength(2)
  expect(titles('miccai pseudo')).toEqual(['Pseudo labels'])
  expect(titles('muller #vision')).toEqual(['Müller cells'])
  expect(titles('muller miccai')).toEqual([])
})
