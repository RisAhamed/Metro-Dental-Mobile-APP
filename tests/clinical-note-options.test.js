import test from 'node:test'
import assert from 'node:assert/strict'
import { applyClinicalOption } from '../src/lib/clinicalNoteOptions.js'

test('lookup replaces the focused clinical entry without changing other entries', () => {
  const original = ['Pain', 'Swelling', '']
  assert.deepEqual(applyClinicalOption(original, '  Sensitivity  ', 1), ['Pain', 'Sensitivity', ''])
  assert.deepEqual(original, ['Pain', 'Swelling', ''])
})

test('lookup fills an empty row or adds a new one and leaves a spare input', () => {
  assert.deepEqual(applyClinicalOption(['Pain', ''], 'Swelling'), ['Pain', 'Swelling', ''])
  assert.deepEqual(applyClinicalOption(['Pain'], 'Swelling'), ['Pain', 'Swelling', ''])
  assert.deepEqual(applyClinicalOption([], 'Pain'), ['Pain', ''])
  assert.deepEqual(applyClinicalOption(['Pain'], '  '), ['Pain'])
})
