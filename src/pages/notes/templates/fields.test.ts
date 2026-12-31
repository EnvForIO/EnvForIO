import { expect, it } from 'vitest'
import { FIELDS } from './fields'
import names from '../../../../src-tauri/src/domain/notes/templates/fields.json'

it('knows the fields that Rust fills', () => {
  expect(Object.values(FIELDS).sort()).toEqual([...names].sort())
})
