import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingDestination } from '../src/lib/bookingDestination.js'

test('booking opens the saved appointment on its clinic date', () => {
  const url = new URL(bookingDestination({ appointmentId: 'APT-123', clinicId: 'clinic_b', date: '2026-12-18T20:00:00Z' }), 'https://example.com')
  assert.equal(url.pathname, '/clinic/appointments')
  assert.equal(url.searchParams.get('date'), '2026-12-19')
  assert.equal(url.searchParams.get('clinic'), 'clinic_b')
  assert.equal(url.searchParams.get('appointment'), 'APT-123')
})

test('patient-origin booking returns to patient appointments', () => {
  assert.equal(bookingDestination({ patientReturn: '/clinic/patients/P-1?tab=appointments' }), '/clinic/patients/P-1?tab=appointments')
  assert.equal(bookingDestination({ fallbackDate: '2026-12-18' }), '/clinic/appointments?date=2026-12-18')
})
