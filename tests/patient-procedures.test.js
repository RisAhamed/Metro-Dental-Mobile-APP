import test from 'node:test'
import assert from 'node:assert/strict'
import { completedPatientProcedures } from '../server/patient-procedures.js'

test('completed patient procedures retain plan and clinic context and sort by completion', () => {
  const result = completedPatientProcedures([
    { plan_id: 'p1', clinic_id: 'clinic_a', title: 'First', procedures: [
      { procedureId: 'a', status: 'COMPLETED', completedAt: '2026-01-01', total: 150 },
      { procedureId: 'b', status: 'PENDING' }, { procedureId: 'c', status: 'COMPLETED' },
    ] },
    { plan_id: 'p2', clinic_id: 'clinic_b', title: 'Second', procedures: [
      { procedureId: 'd', status: 'COMPLETED', completedAt: '2026-02-01', completedByName: 'Doctor' },
    ] },
  ])
  assert.deepEqual(result.map((line) => line.procedureId), ['d', 'a', 'c'])
  assert.equal(result[0].clinic_id, 'clinic_b')
  assert.equal(result[0].plan_id, 'p2')
  assert.equal(result[2].date, null)
})
