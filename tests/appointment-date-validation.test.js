import test from 'node:test'
import assert from 'node:assert/strict'
import { istDayRange } from '../server/clinic.js'

test('clinic day ranges reject normalized dates and use IST boundaries', () => {
  for (const date of ['2026-02-30', '2026-04-31', '2026-13-01', 'invalid']) {
    assert.throws(() => istDayRange(date), /Invalid date/)
  }
  const [start, end] = istDayRange('2028-02-29')
  assert.equal(start.toISOString(), '2028-02-28T18:30:00.000Z')
  assert.equal(end.getTime() - start.getTime(), 86400000)
})
