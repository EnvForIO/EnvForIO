import { expect, it } from 'vitest'
import cases from '../../src-tauri/src/domain/notes/properties_cases.json'
import { propertiesEnd } from './note-properties'

it.each(cases)('$text as Rust reads it', ({ text, properties }) => {
  expect(text.slice(0, propertiesEnd(text))).toBe(properties ?? '')
  const windows = text.replaceAll('\n', '\r\n')
  expect(windows.slice(0, propertiesEnd(windows))).toBe(
    (properties ?? '').replaceAll('\n', '\r\n')
  )
})
