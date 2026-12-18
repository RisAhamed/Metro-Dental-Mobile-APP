import test from 'node:test'
import assert from 'node:assert/strict'
import { report } from '../server/operations.js'

test('reports require super administrator access and a supported type', async () => {
  await assert.rejects(report({ role: 'CLINIC_ADMIN' }, { query: { type: 'inventory' } }), (e) => e.status === 403)
  await assert.rejects(report({ role: 'SUPER_ADMIN' }, { query: { type: 'unknown' } }), (e) => e.status === 400)
})

test('payment reports require valid ordered date ranges', async () => {
  for (const query of [
    { type: 'revenue' },
    { type: 'patient-payments', startDate: '2026-02-30', endDate: '2026-03-01' },
    { type: 'revenue', startDate: '2026-12-17', endDate: '2026-12-01' },
  ]) await assert.rejects(report({ role: 'SUPER_ADMIN', clinicIds: [] }, { query }), (e) => e.status === 400)
})
