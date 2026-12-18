import test from 'node:test'
import assert from 'node:assert/strict'
import { groupPatientTimeline } from '../src/lib/patientTimelineGroups.js'

test('timeline groups by India date and filters before grouping', () => {
  const rows = [
    { kind: 'Payment', date: '2026-12-02T01:00:00Z' },
    { kind: 'Visit', date: '2026-12-01T20:00:00Z' },
    { kind: 'Payment', date: '2026-12-01T10:00:00Z' },
    { kind: 'Payment', date: 'invalid' },
  ]
  assert.deepEqual(groupPatientTimeline(rows).map(([day, entries]) => [day, entries.length]), [['2026-12-02', 2], ['2026-12-01', 1]])
  assert.deepEqual(groupPatientTimeline(rows, 'Visit').map(([day, entries]) => [day, entries.length]), [['2026-12-02', 1]])
})
