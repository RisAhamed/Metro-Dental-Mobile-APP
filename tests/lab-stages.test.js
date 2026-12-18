import test from 'node:test'
import assert from 'node:assert/strict'
import { labDate, labStages, labCostSummary } from '../server/lab-stages.js'

test('lab billing includes priced stages and sums in cents', () => {
  const stages = [
    { stageId: 'a', stageName: 'Impression', price: '0.10' },
    { stageId: 'b', stageName: 'Try-in', price: '0.20' },
    { stageId: 'c', stageName: 'Delivery', price: 0 },
    { stageId: 'd', stageName: 'Review', price: null },
  ]
  assert.deepEqual(labCostSummary(stages), { total: 0.3, costs: [
    { stageId: 'a', stageName: 'Impression', cost: 0.1 },
    { stageId: 'b', stageName: 'Try-in', cost: 0.2 },
    { stageId: 'c', stageName: 'Delivery', cost: 0 },
  ] })
  assert.throws(() => labCostSummary([{ price: '99999999.99' }, { price: '0.01' }]))
})

test('lab stages preserve prices, deadlines and template references', () => {
  const [stage] = labStages([{ stageName: 'Try-in', description: 'Review fit', deadline: '2026-12-20', price: '1250.50', templateId: 'tpl_1' }])
  assert.equal(stage.price, '1250.5')
  assert.equal(stage.deadline, '2026-12-20')
  assert.equal(stage.templateId, 'tpl_1')
  assert.equal(stage.status, 'PENDING')
})

test('lab stages reject invalid prices, dates and removal of completed work', () => {
  assert.throws(() => labDate('2026-02-30'))
  assert.throws(() => labStages([{ stageName: 'Stage', price: -1 }]))
  assert.throws(() => labStages([{ stageName: 'Stage', price: '1.001' }]))
  const completed = { stageId: 'a', stageName: 'Done', status: 'COMPLETED', price: '100' }
  assert.throws(() => labStages([{ stageName: 'New' }], [completed]))
  assert.deepEqual(labStages([{ ...completed, price: '0' }], [completed]), [completed])
})
