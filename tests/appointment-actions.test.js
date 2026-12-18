import test from 'node:test'
import assert from 'node:assert/strict'
import { APPOINTMENT_STATUS_OPTIONS, appointmentQuickActions } from '../src/pages/clinic/appointmentActions.js'

test('schedule actions follow the reference check-in and checkout stages', () => {
  assert.deepEqual(appointmentQuickActions('SCHEDULED').map(([status]) => status), ['CONFIRMED', 'WAITING'])
  assert.deepEqual(appointmentQuickActions('CONFIRMED').map(([status]) => status), ['WAITING'])
  assert.deepEqual(appointmentQuickActions('WAITING').map(([status]) => status), ['ENGAGED'])
  for (const status of ['ENGAGED', 'IN_PROGRESS']) {
    assert.deepEqual(appointmentQuickActions(status).map(([next]) => next), ['COMPLETED'])
  }
  for (const status of ['COMPLETED', 'NO_SHOW', 'CANCELLED']) assert.deepEqual(appointmentQuickActions(status), [])
  assert.ok(APPOINTMENT_STATUS_OPTIONS.includes('NO_SHOW'))
})
