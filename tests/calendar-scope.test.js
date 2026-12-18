import test from 'node:test'
import assert from 'node:assert/strict'
import { allocateAppointmentToken, appointmentToken, calendarClinicIds } from '../server/clinic.js'

test('calendar reads show both clinics and accept valid explicit filters', () => {
  const doctor = { role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'] }
  assert.deepEqual(calendarClinicIds(doctor), ['clinic_a', 'clinic_b'])
  assert.deepEqual(calendarClinicIds(doctor, 'clinic_a'), ['clinic_a'])
  assert.deepEqual(calendarClinicIds(doctor, 'clinic_b'), ['clinic_b'])
  assert.throws(() => calendarClinicIds(doctor, 'unknown'))
})

test('super admin can view both clinics and reject unknown clinics', () => {
  const owner = { role: 'SUPER_ADMIN', clinicIds: [] }
  assert.deepEqual(calendarClinicIds(owner), ['clinic_a', 'clinic_b'])
  assert.throws(() => calendarClinicIds(owner, 'unknown'))
})

test('appointment tokens preserve custom values and reject oversized input', () => {
  assert.equal(appointmentToken('  T-012  '), 'T-012')
  assert.equal(appointmentToken(''), null)
  assert.equal(appointmentToken(undefined), null)
  assert.throws(() => appointmentToken('x'.repeat(31)), { status: 400 })
})

test('token allocation locks the clinic day and rejects duplicate manual tokens', async () => {
  const calls = []
  const connection = { query: async (sql, params) => {
    calls.push({ sql, params })
    return { rows: [{ token_number: 'T-009' }, { token_number: 'T-004' }] }
  } }
  const day = new Date('2026-12-17T10:00:00+05:30')
  assert.equal(await allocateAppointmentToken(connection, 'clinic_a', day, '', true), 'T-010')
  assert.match(calls[0].sql, /pg_advisory_xact_lock/)
  assert.equal(calls[0].params[0], 'appointment-token:clinic_a:2026-12-17')
  await assert.rejects(allocateAppointmentToken(connection, 'clinic_a', day, 't-009', false), { status: 409 })
  assert.equal(await allocateAppointmentToken(connection, 'clinic_a', day, 'Custom', false, 'APT-1'), 'Custom')
  assert.equal(calls.at(-1).params[3], 'APT-1')
})
