import { db } from './db.js'
import { createHash } from 'node:crypto'
import { ApiError, bad, clean } from './util.js'
import { assertClinic } from './clinic.js'

const catalogs = {
  'work-types': { table: 'lab_work_types', fields: '' },
  shades: { table: 'lab_shades', fields: ', hex_color' },
  'stage-templates': { table: 'lab_stage_templates', fields: ', description, clinic_id' },
}
function catalog(key) {
  if (!Object.hasOwn(catalogs, key)) throw new ApiError(404, 'Catalog not found')
  return catalogs[key]
}
// Stage templates can share a name across clinics. Include the scope in new IDs.
export function labCatalogId(key, name, clinicId = '') {
  const digest = createHash('sha256').update(JSON.stringify([key, clinicId || '', name.trim().toLowerCase()])).digest('hex').slice(0, 32)
  return 'lab_' + key.replace(/-/g, '_') + '_' + digest
}
export async function listLabCatalog(key, user, clinicId) {
  const { table, fields } = catalog(key)
  const scoped = key === 'stage-templates'
  if (scoped && (clinicId || user.primaryClinicId)) assertClinic(user, clinicId || user.primaryClinicId)
  const { rows } = await db.query(`SELECT id, name${fields} FROM ${table} WHERE is_active${scoped ? ' AND (clinic_id IS NULL OR clinic_id=$1)' : ''} ORDER BY name LIMIT 500`, scoped ? [clinicId || user.primaryClinicId] : [])
  return { items: rows }
}
export async function createLabCatalog(key, user, body) {
  const { table } = catalog(key)
  const name = clean(body.name)
  if (!name || name.length > 120) throw bad('Enter a name of up to 120 characters')
  const clinicId = key === 'stage-templates' ? body.clinicId || user.primaryClinicId : null
  if (key === 'stage-templates') assertClinic(user, clinicId)
  const { rows: [existing] } = await db.query(`SELECT id, name${catalog(key).fields} FROM ${table}
    WHERE lower(name)=lower($1) AND is_active${key === 'stage-templates' ? ' AND clinic_id IS NOT DISTINCT FROM $2' : ''} LIMIT 1`,
  key === 'stage-templates' ? [name, clinicId] : [name])
  if (existing) return existing
  const id = labCatalogId(key, name, clinicId)
  const cols = ['id', 'name'], values = [id, name]
  if (key === 'shades') {
    const color = clean(body.hexColor)
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw bad('Enter a valid hex color')
    cols.push('hex_color'); values.push(color)
  }
  if (key === 'stage-templates') {
    cols.push('description', 'clinic_id'); values.push(clean(body.description)?.slice(0, 500) || null, clinicId)
  }
  try {
    await db.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${values.map((_, i) => '$' + (i + 1)).join(',')})`, values)
  } catch (e) {
    if (e.code === '23505') throw new ApiError(409, 'This catalog item already exists')
    throw e
  }
  return { __status: 201, data: { id, name, description: clean(body.description), hex_color: clean(body.hexColor) } }
}
