import test from 'node:test'
import assert from 'node:assert/strict'
import { labPortalSummary } from '../server/lab-portal-summary.js'
import { CLINICS } from '../server/roles.js'
import { dispatch } from '../server/app.js'

test('lab summary separates clinic totals, issues and billing in paise', () => {
  const result = labPortalSummary([
    { clinic_id: 'clinic_a', status: 'PENDING', issues: [{ status: 'OPEN' }, { status: 'RESOLVED' }],
      has_billing: true, total_cost: '100.25', amount_paid: '40.10', payment_status: 'PARTIALLY_PAID' },
    { clinic_id: 'clinic_b', status: 'COMPLETED', issues: [], has_billing: true,
      total_cost: '20.10', amount_paid: '20.10', payment_status: 'PAID' },
    { clinic_id: 'clinic_a', status: 'IN_PROGRESS', has_billing: false },
    { clinic_id: 'unknown', status: 'PENDING' },
  ], CLINICS)
  assert.equal(result.byClinic.clinic_a.total, 2)
  assert.equal(result.combined.total, 3)
  assert.equal(result.combined.openIssues, 1)
  assert.equal(result.combined.partialCount, 1)
  assert.equal(result.combined.paidCount, 1)
  assert.equal(result.combined.billed, 120.35)
  assert.equal(result.combined.amountPaid, 60.2)
  assert.equal(result.combined.amountOutstanding, 60.15)
})

test('lab portal summaries and details require lab technician access', async () => {
  for (const path of ['/api/lab-portal/summary', '/api/lab-portal/orders/ORD-test']) {
    const result = await dispatch({ method: 'GET', path, getUser: async () => ({ role: 'CLINIC_ADMIN' }) })
    assert.equal(result.status, 403)
  }
})
