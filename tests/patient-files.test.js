import test from 'node:test'
import assert from 'node:assert/strict'
import { PATIENT_FILE_TYPES, PATIENT_FILE_MAX_BYTES } from '../shared/patient-files.js'
import { filePresign, fileRegister } from '../server/files.js'

test('patient file types include the reference document formats', () => {
  for (const type of ['image/tiff', 'image/gif', 'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) assert.ok(PATIENT_FILE_TYPES[type])
  assert.equal(PATIENT_FILE_MAX_BYTES, 10 * 1024 * 1024)
  assert.equal(PATIENT_FILE_TYPES['image/svg+xml'], undefined)
})

test('uploads require clinic access and reject unsupported types before storage access', async () => {
  await assert.rejects(filePresign({ role: 'CUSTOMER' }, 'P-1', {}), { status: 403 })
  await assert.rejects(fileRegister({ role: 'CUSTOMER' }, 'P-1', {}), { status: 403 })
  await assert.rejects(filePresign({ role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }, 'P-1',
    { clinicId: 'clinic_b', fileType: 'application/pdf', fileSize: 10 }), { status: 403 })
  await assert.rejects(filePresign({ role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }, 'P-1',
    { clinicId: 'clinic_a', fileType: 'image/svg+xml', fileSize: 10 }), { status: 400 })
})
