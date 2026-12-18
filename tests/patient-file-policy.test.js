import test from 'node:test'
import assert from 'node:assert/strict'
import { mirrorPatientFileInVisit, isProtectedVisitFile } from '../server/patient-file-policy.js'

test('historical patient attachments do not mutate completed visits', () => {
  assert.equal(mirrorPatientFileInVisit('DRAFT'), true)
  assert.equal(mirrorPatientFileInVisit('COMPLETED'), false)
  const files = [{ fileId: 'old-key' }]
  assert.equal(isProtectedVisitFile('COMPLETED', files, 'old-key'), true)
  assert.equal(isProtectedVisitFile('COMPLETED', files, 'independent-key'), false)
  assert.equal(isProtectedVisitFile('DRAFT', files, 'old-key'), false)
})
