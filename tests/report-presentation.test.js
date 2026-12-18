import test from 'node:test'
import assert from 'node:assert/strict'
import { reportTotals } from '../src/lib/reportPresentation.js'

test('report totals sum additive amounts and exclude running totals and prices', () => {
  assert.deepEqual(reportTotals('revenue', [
    { amount: 0.1, running_total: 0.1 }, { amount: 0.2, running_total: 0.3 },
  ]), [['Records', 2], ['Amount received', 0.3]])
  assert.deepEqual(reportTotals('inventory', [{ unit_price: 100 }]), [['Records', 1]])
  assert.deepEqual(reportTotals('lab-cost', [{ total_cost: 100, paid: 40, balance: 60 }]),
    [['Records', 1], ['Total cost', 100], ['Paid', 40], ['Balance', 60]])
})
