import test from 'node:test'
import assert from 'node:assert/strict'
import { workingHours } from '../server/clinic-settings.js'
import { listCatalog, scopedListId } from '../server/lists.js'

test('working hours require a valid increasing time range', () => {
  assert.deepEqual(workingHours({ start: '09:00', end: '20:00' }), { start: '09:00', end: '20:00' })
  for (const value of [null, {}, { start: '25:00', end: '20:00' }, { start: '20:00', end: '09:00' }]) {
    assert.throws(() => workingHours(value))
  }
})

test('clinic-scoped settings lists are identified for the editor', () => {
  const lists = listCatalog().lists
  for (const key of ['patient-groups', 'procedures', 'appointment-categories', 'file-tags']) {
    assert.equal(lists.find((l) => l.key === key).scoped, true)
  }
  assert.equal(lists.find((l) => l.key === 'sunday-tasks').scoped, false)
})

test('clinic-specific group and appointment labels have distinct IDs across clinics', () => {
  for (const key of ['patient-groups', 'appointment-categories']) {
    assert.notEqual(scopedListId(key, 'consultation', 'clinic_a'), scopedListId(key, 'consultation', 'clinic_b'))
  }
  assert.equal(scopedListId('procedures', 'proc_1', 'clinic_a'), 'proc_1')
})
