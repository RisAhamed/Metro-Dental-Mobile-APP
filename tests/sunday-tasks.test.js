import test from 'node:test'
import assert from 'node:assert/strict'
import { isClinicSunday, completeSundayTask, sundayTasks } from '../server/sunday-tasks.js'

const assistant = { id: 'assistant', role: 'ASSISTANT_DOCTOR', clinicIds: ['clinic_a'] }

test('Sunday task day follows India time at midnight', () => {
  assert.equal(isClinicSunday(new Date('2026-12-19T18:29:00Z')), false)
  assert.equal(isClinicSunday(new Date('2026-12-19T18:30:00Z')), true)
  assert.equal(isClinicSunday(new Date('2026-12-20T18:30:00Z')), false)
})

test('only assigned assistant doctors can complete Sunday tasks', async () => {
  const sunday = new Date('2026-12-20T06:00:00Z')
  await assert.rejects(completeSundayTask({ ...assistant, role: 'GENERAL_DOCTOR' }, { clinicId: 'clinic_a', taskId: 'task' }, sunday), { status: 403 })
  await assert.rejects(completeSundayTask(assistant, { clinicId: 'clinic_b', taskId: 'task' }, sunday), { status: 403 })
  await assert.rejects(completeSundayTask(assistant, { clinicId: 'clinic_a', taskId: 'task' }, new Date('2026-12-21T06:00:00Z')), { status: 400 })
  await assert.rejects(sundayTasks({ ...assistant, role: 'RECEPTIONIST' }, { clinicId: 'clinic_a' }, sunday), { status: 403 })
})
