import test from 'node:test'
import assert from 'node:assert/strict'
import { labCatalogId } from '../server/lab-catalog.js'

test('lab catalog IDs normalize names and distinguish clinic scopes', () => {
  const id = labCatalogId('stage-templates', 'Try-in', 'clinic_a')
  assert.equal(id, labCatalogId('stage-templates', ' try-IN ', 'clinic_a'))
  assert.notEqual(id, labCatalogId('stage-templates', 'Try-in', 'clinic_b'))
  assert.notEqual(labCatalogId('work-types', 'A/B'), labCatalogId('work-types', 'A B'))
  assert.notEqual(labCatalogId('shades', 'A1'), labCatalogId('work-types', 'A1'))
})
