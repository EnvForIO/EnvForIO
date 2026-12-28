import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { dayStart } from '../events'
import { eventTask, type Happening } from './event-task'
import { splitLinks } from './split-links'

const t = ((key: string) => key) as unknown as TFunction
const at = (date: string, hour: number) => dayStart(date) + hour * 3_600_000

const talk: Happening = {
  key: 'talk',
  title: 'Talk',
  location: 'B-201',
  meeting: 'https://zoom.us/j/1',
  startMs: at('2026-11-20', 9),
  endMs: at('2026-11-20', 10.5),
  allDay: false,
}

describe('an event as a task', () => {
  it('keeps its day, time and length, and says where it is from', () => {
    const task = eventTask(talk, 'Work', t)
    expect(task).toMatchObject({
      date: '2026-11-20',
      start: '09:00',
      end: '10:30',
      minutes: 90,
      due: null,
    })
    const [, facts, link] = task.note.split('\n')
    expect(facts).toMatch(/^Talk, .*2026, 09:00 to 10:30, B-201$/)
    expect(link).toBe('https://zoom.us/j/1')
  })

  it('ends a slot with its day', () => {
    const night = { ...talk, endMs: at('2026-11-21', 1) }
    expect(eventTask(night, '', t)).toMatchObject({ end: null, minutes: 960 })
  })

  it('has no time for a whole day or a to-do', () => {
    const day = { ...talk, startMs: at('2026-11-20', 0), allDay: true }
    const none = { start: null, end: null, minutes: null }
    expect(eventTask(day, '', t)).toMatchObject({ date: '2026-11-20', ...none })
    const todo = {
      ...talk,
      startMs: null,
      endMs: null,
      dueMs: at('2026-11-25', 17),
      description: 'Two pages',
    }
    const task = eventTask(todo, '', t)
    expect(task).toMatchObject({ date: null, due: '2026-11-25', ...none })
    expect(task.note).toMatch(/^Two pages\n\n/)
  })
})

it('finds the addresses in a text', () => {
  const text = 'See https://a.b/c?d=1. Or (https://e.f/g) <mailto:x@y.z>'
  const links = splitLinks(text).filter(piece => piece.isLink)
  expect(links.map(link => link.text)).toEqual([
    'https://a.b/c?d=1',
    'https://e.f/g',
  ])
  expect(
    splitLinks(text)
      .map(piece => piece.text)
      .join('')
  ).toBe(text)
  expect(splitLinks('javascript:alert(1)')).toHaveLength(1)
})
