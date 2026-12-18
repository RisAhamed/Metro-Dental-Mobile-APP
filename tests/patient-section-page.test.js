import test from 'node:test'
import assert from 'node:assert/strict'
import { patientSectionPage, PATIENT_SECTION_PAGE_SIZE } from '../server/patient-section-page.js'

test('patient section paging fetches one extra row and advances by page size', () => {
  assert.equal(patientSectionPage(undefined), null)
  assert.deepEqual(patientSectionPage('1'), { limit: PATIENT_SECTION_PAGE_SIZE + 1, offset: 0, size: PATIENT_SECTION_PAGE_SIZE })
  assert.deepEqual(patientSectionPage('3'), { limit: PATIENT_SECTION_PAGE_SIZE + 1, offset: 2 * PATIENT_SECTION_PAGE_SIZE, size: PATIENT_SECTION_PAGE_SIZE })
})

test('patient section paging rejects invalid offsets', () => {
  for (const value of ['0', '-1', '1.5', 'abc', '9007199254740991']) assert.throws(() => patientSectionPage(value), /Invalid page/)
})
