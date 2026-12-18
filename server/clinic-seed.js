import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tx } from './db.js'
import { nextId } from './clinic.js'
import { CLINICS } from './roles.js'
import { ApiError, bad } from './util.js'

const defaults = JSON.parse(readFileSync(new URL('./clinic-defaults.json', import.meta.url), 'utf8'))
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 24)
const specs = {
  appointmentCategories: ['appointment_categories', ['color'], 'clinic'],
  patientGroups: ['patient_groups', ['patient_count', 'created_by'], 'clinic'],
  referralSources: ['referral_sources', [], 'global'],
  medicalConditions: ['medical_conditions', [], 'global'],
  surgeryTypes: ['surgery_types', [], 'global'],
  sundayTasks: ['sunday_tasks', ['amount', 'description', 'created_by'], 'global'],
  inventoryCategories: ['inventory_categories', ['unit'], 'global'],
  workTypes: ['lab_work_types', [], 'global'],
  stageTemplates: ['lab_stage_templates', ['description'], 'global'],
  shades: ['lab_shades', ['hex_color'], 'global'],
  procedures: ['procedures_catalog', ['default_cost'], 'shared'],
  drugs: ['drugs', ['default_strength', 'default_strength_unit'], 'global'],
}
export const seedGroups = {
  settings: ['appointmentCategories', 'patientGroups', 'referralSources', 'medicalConditions', 'surgeryTypes', 'sundayTasks', 'inventoryCategories'],
  labCatalog: ['workTypes', 'stageTemplates', 'shades'],
  procedures: ['procedures'],
  drugs: ['drugs'],
  sampleLabs: ['labs'],
}

export function seedRows(key, clinicId, userId) {
  const scope = specs[key][2]
  const seen = new Set()
  return defaults[key].flatMap((entry) => {
    const item = typeof entry === 'string' ? { name: entry } : entry
    const name = item.name.trim()
    const identity = key === 'procedures' ? `${name.toLowerCase()}|${item.defaultCost}` : name.toLowerCase()
    if (seen.has(identity)) return []
    seen.add(identity)
    const row = { id: `seed_${hash(`${key}|${scope === 'clinic' ? clinicId : 'shared'}|${identity}`)}`, name, is_active: true }
    if (scope === 'clinic') row.clinic_id = clinicId
    if (key === 'appointmentCategories') row.color = item.color
    if (key === 'patientGroups') {
      delete row.is_active
      row.patient_count = 0
      row.created_by = userId
    }
    if (key === 'sundayTasks') Object.assign(row, { amount: item.amount, description: item.description, created_by: userId })
    if (key === 'inventoryCategories') row.unit = item.unit
    if (key === 'stageTemplates') item.description && (row.description = item.description)
    if (key === 'shades') row.hex_color = item.hexColor
    if (key === 'procedures') Object.assign(row, { default_cost: item.defaultCost, clinic_id: null })
    if (key === 'drugs') Object.assign(row, { default_strength: item.strength, default_strength_unit: item.unit, clinic_id: null })
    return [row]
  })
}

export async function seedClinicDefaults(user, body) {
  if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only the super admin can add defaults')
  const { clinicId, groups } = body
  if (!CLINICS.some((c) => c.clinicId === clinicId)) throw bad('Select a valid clinic')
  if (!Array.isArray(groups) || !groups.length || groups.some((g) => !Object.hasOwn(seedGroups, g))) throw bad('Select at least one catalog')
  const keys = [...new Set(groups.flatMap((g) => seedGroups[g]))]
  return tx((client) => insertClinicDefaults(client, user, clinicId, keys))
}

// The caller must provide a transaction and validate access and catalog keys.
export async function insertClinicDefaults(client, user, clinicId, keys) {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('metro_clinic_defaults'))")
    if (keys.some((k) => specs[k]?.[2] === 'clinic')) {
      const old = await client.query(`SELECT 1 FROM pg_constraint WHERE conname IN ('patient_groups_name_unique','appointment_categories_name_unique')
        AND conrelid IN ('patient_groups'::regclass,'appointment_categories'::regclass)`)
      if (old.rowCount) throw new ApiError(409, 'Apply the clinic list migration with npm run db:clinic-scopes first')
    }
    const counts = {}
    for (const key of keys) {
      if (key === 'labs') {
        counts.labs = 0
        for (const lab of defaults.labs) {
          const existing = await client.query('SELECT 1 FROM labs WHERE lower(trim(name))=lower($1)', [lab.name])
          if (existing.rowCount) continue
          const id = await nextId(client, 'labs', 'LAB-', 4)
          await client.query('INSERT INTO labs (lab_id,name,contact_person,phone,is_active,created_by) VALUES ($1,$2,$3,$4,true,$5)', [id, lab.name, lab.contactPerson, lab.phone, user.id])
          counts.labs++
        }
        continue
      }
      const [table, extra, scope] = specs[key]
      const rows = seedRows(key, clinicId, user.id)
      const columns = ['id', 'name', ...(key === 'patientGroups' ? [] : ['is_active']), ...extra]
      if (scope === 'clinic' || scope === 'shared' || key === 'drugs') columns.push('clinic_id')
      const types = { id: 'text', name: 'text', is_active: 'boolean', clinic_id: 'text', color: 'text', patient_count: 'bigint', created_by: 'text', amount: 'numeric', description: 'text', unit: 'text', hex_color: 'text', default_cost: 'numeric', default_strength: 'text', default_strength_unit: 'text' }
      const scopeMatch = scope === 'clinic'
        ? (key === 'appointmentCategories' ? 'AND (t.clinic_id=x.clinic_id OR t.clinic_id IS NULL)' : 'AND t.clinic_id=x.clinic_id')
        : scope === 'shared' ? 'AND t.clinic_id IS NULL' : ''
      const result = await client.query(`INSERT INTO ${table} (${columns.join(',')})
        SELECT ${columns.map((c) => 'x.' + c).join(',')} FROM jsonb_to_recordset($1::jsonb) AS x(${columns.map((c) => c + ' ' + types[c]).join(',')})
        WHERE NOT EXISTS (SELECT 1 FROM ${table} t WHERE lower(trim(t.name))=lower(trim(x.name)) ${scopeMatch})
        ON CONFLICT DO NOTHING RETURNING id`, [JSON.stringify(rows)])
      counts[key] = result.rowCount
    }
    return { counts }
}
