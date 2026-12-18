import test from 'node:test'
import assert from 'node:assert/strict'
import { DENTAL_TEETH, isFullMouth, toggleFullMouth } from '../shared/dental-teeth.js'

test('adult and child charts contain unique valid FDI teeth', () => {
  for (const [mode, count, max] of [['adult', 32, 8], ['child', 20, 5]]) {
    const teeth = DENTAL_TEETH[mode].flat()
    assert.equal(teeth.length, count)
    assert.equal(new Set(teeth).size, count)
    assert.ok(teeth.every((n) => n % 10 >= 1 && n % 10 <= max))
  }
  assert.deepEqual(DENTAL_TEETH.child[0], [55, 54, 53, 52, 51, 61, 62, 63, 64, 65])
})

test('full mouth selection preserves teeth from the other dentition', () => {
  const selected = toggleFullMouth(['51'], 'adult')
  assert.equal(selected.length, 33)
  assert.equal(isFullMouth(selected, 'adult'), true)
  assert.deepEqual(toggleFullMouth(selected, 'adult'), ['51'])
})
