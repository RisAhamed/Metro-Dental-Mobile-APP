import test from 'node:test'
import assert from 'node:assert/strict'
import { prescriptionMedicines } from '../server/prescription-medicines.js'
import { drugFrequencyDefaults } from '../src/lib/drugFrequency.js'

test('legacy prescriptions retain dosage, duration and instructions', () => {
  const old = [{ drugName: 'Medicine', dosage: '500 mg', duration: '5 days', instructions: 'After food' }]
  assert.deepEqual(prescriptionMedicines([], old), [{ drugName: 'Medicine', strength: '500', strengthUnit: 'mg',
    duration: '5', durationUnit: 'days', morning: '', noon: '', night: '', beforeAfterFood: '', instruction: 'After food' }])
  const current = [{ drugName: 'Current', morning: '1' }]
  assert.deepEqual(prescriptionMedicines(current, old), current)
  assert.deepEqual(prescriptionMedicines(null, null), [])
})

test('legacy dosing retains numeric schedules and unfamiliar frequency text', () => {
  const [numeric, unknown] = prescriptionMedicines([], [
    { drugName: 'A', dosage: '0.5 ml', duration: '2 weeks', frequency: '1-0-1' },
    { drugName: 'B', dosage: 'as directed', frequency: 'as needed' },
  ])
  assert.deepEqual([numeric.strength, numeric.strengthUnit, numeric.morning, numeric.noon, numeric.night], ['0.5', 'ml', '1', '0', '1'])
  assert.equal(unknown.strength, 'as directed')
  assert.equal(unknown.legacyFrequency, 'as needed')
  assert.equal(unknown.morning, '')
})

test('catalog frequency defaults preserve unrecognized instructions', () => {
  assert.deepEqual(drugFrequencyDefaults('BD'), { morning: '1', noon: '0', night: '1' })
  assert.deepEqual(drugFrequencyDefaults('1-1-1'), { morning: '1', noon: '1', night: '1' })
  assert.deepEqual(drugFrequencyDefaults('weekly'), { legacyFrequency: 'weekly' })
  assert.deepEqual(drugFrequencyDefaults(null), {})
})
