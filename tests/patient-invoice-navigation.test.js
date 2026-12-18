import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { patientSection, invoiceDetail } from '../server/operations.js'

test('invoice deep links query the patient and invoice together', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, args) => {
    calls.push({ sql, args })
    return { rows: [{ invoice_id: 'inv-1', patient_id: 'p-1' }] }
  })
  const result = await patientSection('p-1', 'invoices', null, null, 'inv-1')
  assert.equal(result.records[0].invoice_id, 'inv-1')
  assert.match(calls[0].sql, /patient_id=\$1 AND invoice_id=\$2/)
  assert.deepEqual(calls[0].args, ['p-1', 'inv-1'])
})

test('clinical staff can open cross-clinic invoice history for reading', async (t) => {
  t.mock.method(db, 'query', async (sql) => {
    if (sql.includes('SELECT * FROM invoices')) return { rows: [{ invoice_id: 'inv-1', patient_id: 'p-1', clinic_id: 'clinic_b', created_by: 'u-1' }] }
    if (sql.includes('FROM patients')) return { rows: [{ patient_id: 'p-1', age: 30 }] }
    return { rows: [] }
  })
  const result = await invoiceDetail({ role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }, 'inv-1')
  assert.equal(result.invoice.clinic_id, 'clinic_b')
  assert.equal(result.patient.age, 30)
})
