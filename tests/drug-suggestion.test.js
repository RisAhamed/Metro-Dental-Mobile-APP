import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDrugSuggestion } from '../src/lib/drugFrequency.js'

test('catalog selection preserves entered instructions and unspecified medicine fields', () => {
  const medicine = { drugName: 'typed', strength: '10', strengthUnit: 'mg', duration: '5', durationUnit: 'day',
    morning: '1', noon: '0', night: '1', beforeAfterFood: 'After', instruction: 'Take with water' }
  const result = applyDrugSuggestion(medicine, { name: 'Catalog drug' })
  assert.deepEqual(result, { ...medicine, drugName: 'Catalog drug' })
  assert.equal(medicine.drugName, 'typed')
})

test('catalog frequency replaces previous frequency without removing instructions', () => {
  const result = applyDrugSuggestion({ morning: '2', noon: '1', night: '2', legacyFrequency: 'old', instruction: 'Keep' },
    { name: 'Catalog drug', default_strength: '20', default_frequency: 'BD' })
  assert.deepEqual([result.morning, result.noon, result.night, result.legacyFrequency], ['1', '0', '1', ''])
  assert.equal(result.strength, '20')
  assert.equal(result.instruction, 'Keep')
})
