import test from 'node:test'
import assert from 'node:assert/strict'
import { notificationPath } from '../src/pages/clinic/notificationLinks.js'
import { dispatch } from '../server/app.js'

test('reference notification links open the corresponding mobile workflow', () => {
  assert.equal(notificationPath('/lab-orders/ORD-00001'), '/clinic/operations/lab-orders?order=ORD-00001')
  assert.equal(notificationPath('/portal/lab/orders/ORD-00001'), '/lab-portal?order=ORD-00001')
  assert.equal(notificationPath('/hr/leaves/review'), '/clinic/leaves?view=review')
  assert.equal(notificationPath('/hr/corrections/review'), '/clinic/attendance?view=corrections&review=1')
  assert.equal(notificationPath('/hr/corrections'), '/clinic/attendance?view=corrections&mine=1')
  assert.equal(notificationPath('/clinic/attendance'), '/clinic/attendance')
  assert.equal(notificationPath('//evil.example'), null)
  assert.equal(notificationPath('javascript:alert(1)'), null)
})

test('marking notifications read requires clinic staff authentication', async () => {
  const path = '/api/clinic/operations/notifications/read-all'
  assert.equal((await dispatch({ method: 'PUT', path, getUser: async () => null })).status, 401)
  assert.equal((await dispatch({ method: 'PUT', path, getUser: async () => ({ role: 'CUSTOMER' }) })).status, 403)
})

import { notificationSymbol, notificationAge } from '../src/pages/clinic/notificationLinks.js'
test('notification display handles reference types and invalid dates', () => {
  assert.equal(notificationSymbol('LAB_STAGE_COMPLETED'), '\u{1F52C}')
  assert.equal(notificationSymbol('unknown'), '\u{1F4EC}')
  assert.equal(notificationAge('invalid', 0), '')
  assert.equal(notificationAge(null, 0), '')
  assert.equal(notificationAge('2026-01-01T00:00:00Z', Date.parse('2026-01-01T02:00:00Z')), '2 hours ago')
})
