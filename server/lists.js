import { db, tx } from './db.js'
import { ApiError, bad, clean } from './util.js'
import { CLINICS } from './roles.js'
import { patientClinicScope } from './patient-scope.js'

/**
 * The small "pick-lists" the clinic uses (medical conditions, referral sources, procedures ...).
 * One generic module for all of them. Same tables and same id style as the desktop clinic system.
 * `adminOnly` lists can only be changed by Clinic Admin / Owner (same rule as the desktop system).
 */
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '-')
const rand = () => Math.random().toString(36).slice(2, 6)
const scopedLists = new Set(['patient-groups', 'procedures', 'appointment-categories', 'file-tags'])
export const scopedListId = (key, id, clinicId) =>
  key === 'patient-groups' || key === 'appointment-categories' ? `${id}_${clinicId}` : id

async function checkListRecord(user, key, c, id) {
  if (!scopedLists.has(key)) return
  const { rows: [row] } = await db.query(`SELECT clinic_id FROM ${c.table} WHERE id=$1`, [id])
  if (!row) throw new ApiError(404, 'Not found')
  if (row.clinic_id) {
    const ids = user.role === 'SUPER_ADMIN' ? CLINICS.map((c) => c.clinicId) : user.clinicIds
    if (!ids.includes(row.clinic_id)) throw new ApiError(403, 'You do not have access to this clinic')
  } else if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only the super admin can change shared entries')
}

export const LISTS = {
  'inventory-categories': { title: 'Inventory categories', table: 'inventory_categories', id: (n) => slug(n), adminOnly: true, extra: 'unit' },
  'medical-conditions': { title: 'Medical conditions', table: 'medical_conditions', id: (n) => slug(n) },
  'referral-sources': { title: 'Referral sources', table: 'referral_sources', id: (n) => slug(n) },
  'referral-relationships': { title: 'Referral relationships', table: 'referral_relationships', id: (n) => slug(n) },
  'referral-subtypes': { title: 'Referral subtypes', table: 'referral_subtypes', id: (n) => slug(n) },
  'surgery-types': { title: 'Surgery types', table: 'surgery_types', id: (n) => slug(n), superOnly: true },
  'file-tags': { title: 'File tags', table: 'file_tags', id: () => `FTAG-${Date.now()}-${rand()}` },
  'patient-groups': { title: 'Patient groups', table: 'patient_groups', id: (n) => slug(n), upper: true, hardDelete: true, noActive: true },
  procedures: { title: 'Procedures', table: 'procedures_catalog', id: (n) => `proc_${n.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)}_${Date.now().toString().slice(-4)}`, adminOnly: true, extra: 'cost' },
  'appointment-categories': { title: 'Appointment categories', table: 'appointment_categories', id: (n) => slug(n), adminOnly: true, extra: 'color' },
  'sunday-tasks': { title: 'Sunday tasks', table: 'sunday_tasks', id: (n) => 'task_' + slug(n), superOnly: true, extra: 'amount' },
}

const cfg = (key) => {
  const c = LISTS[key]
  if (!c) throw new ApiError(404, 'Unknown list')
  return c
}
const needAdmin = (user, c) => {
  if (c.superOnly && user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only the super admin can change this list')
  if (c.adminOnly && user.role !== 'CLINIC_ADMIN' && user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only the clinic admin can change this list')
}
const select = (c) => `id, name${c.extra === 'unit' ? ', unit' : ''}${c.extra === 'cost' ? ', default_cost' : ''}${c.extra === 'color' ? ', color' : ''}${c.extra === 'amount' ? ', amount, description' : ''}${c.noActive ? '' : ', is_active'}`

export const listCatalog = () => ({ lists: Object.entries(LISTS).map(([key, c]) => ({ key, title: c.title, scoped: scopedLists.has(key), adminOnly: Boolean(c.adminOnly || c.superOnly), superOnly: Boolean(c.superOnly), extra: c.extra || null })) })

export async function listItems(key, { query, user }) {
  const c = cfg(key)
  const where = []
  const params = []
  if (!c.noActive && query.all !== 'true') where.push('is_active')
  if (scopedLists.has(key)) {
    const clinicIds = user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
    if (query.clinicId) {
      const readable = key === 'patient-groups' ? CLINICS.map((c) => c.clinicId) : clinicIds
      if (!readable.includes(query.clinicId)) throw new ApiError(403, 'You do not have access to this clinic')
      params.push(query.clinicId)
      where.push(key !== 'patient-groups' ? `(clinic_id = $${params.length} OR clinic_id IS NULL)` : `clinic_id = $${params.length}`)
    } else if (user.role !== 'SUPER_ADMIN') {
      params.push(clinicIds)
      where.push(key !== 'patient-groups' ? `(clinic_id = ANY($${params.length}::text[]) OR clinic_id IS NULL)` : `clinic_id = ANY($${params.length}::text[])`)
    }
  }
  if (['procedures', 'patient-groups', 'medical-conditions'].includes(key) && clean(query.search)) {
    const search = clean(query.search).slice(0, 120).replace(/[\\%_]/g, (char) => '\\' + char)
    params.push('%' + search + '%')
    where.push(`name ILIKE $${params.length}`)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = query.page == null ? null : Number(query.page)
  if (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > Math.floor(Number.MAX_SAFE_INTEGER / 100))) throw bad('Invalid page')
  const paging = page === null ? 'LIMIT 500' : `LIMIT 101 OFFSET ${(page - 1) * 100}`
  const result = await db.query(`SELECT ${select(c)}${scopedLists.has(key) ? ', clinic_id' : ''} FROM ${c.table} ${whereSql} ORDER BY name, id ${paging}`, params)
  const hasMore = page !== null && result.rows.length > 100
  const rows = hasMore ? result.rows.slice(0, 100) : result.rows
  const counts = new Map()
  if (key === 'patient-groups' && rows.length) {
    const result = await db.query(`SELECT g.id, count(p.patient_id)::int AS n FROM patient_groups g
      LEFT JOIN patients p ON g.name=ANY(p."groups") AND
        (g.clinic_id IS NULL OR p.registered_clinic_id=g.clinic_id OR
         EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id=p.patient_id AND a.clinic_id=g.clinic_id) OR
         EXISTS (SELECT 1 FROM visits v WHERE v.patient_id=p.patient_id AND v.clinic_id=g.clinic_id))
      WHERE g.id=ANY($1::text[]) GROUP BY g.id`, [rows.map((r) => r.id)])
    for (const row of result.rows) counts.set(row.id, row.n)
  }
  return { hasMore, items: rows.map((r) => ({ id: r.id, name: r.name, clinicId: r.clinic_id, unit: r.unit, isActive: c.noActive ? true : r.is_active, defaultCost: r.default_cost != null ? Number(r.default_cost) : undefined, color: r.color, amount: r.amount != null ? Number(r.amount) : undefined, description: r.description, ...(key === 'patient-groups' ? { patientCount: counts.get(r.id) || 0 } : {}) })) }
}

export async function listCreate(user, key, body) {
  const c = cfg(key)
  needAdmin(user, c)
  let name = clean(body.name)
  if (!name || name.length > 120) throw bad('Please enter a name')
  if (c.upper) name = name.toUpperCase()
  let id = c.id(name)
  const cols = ['id', 'name']
  const vals = [id, name]
  if (c.extra === 'unit') {
    const unit = clean(body.unit)
    if (!unit || unit.length > 60) throw bad('Enter a valid unit')
    cols.push('unit')
    vals.push(unit)
  }
  if (c.extra === 'amount') {
    const amount = Number(body.amount ?? 250)
    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) throw bad('Enter a valid amount')
    cols.push('amount', 'description', 'created_by')
    vals.push(amount, clean(body.description), user.id)
  }
  if (c.table === 'file_tags' || c.table === 'patient_groups' || c.table === 'procedures_catalog' || c.table === 'appointment_categories') {
    const clinicId = clean(body.clinicId) || user.primaryClinicId
    const clinicIds = user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
    if (!clinicId || !clinicIds.includes(clinicId)) throw new ApiError(403, 'You do not have access to this clinic')
    // These reference lists use a global primary key even for clinic-specific rows.
    // Include the clinic so the same label can be created in both clinics.
    id = scopedListId(key, id, clinicId)
    cols.push('clinic_id')
    vals.push(clinicId)
  }
  if (c.table === 'patient_groups') {
    cols.push('patient_count', 'created_by')
    vals.push(0, user.id)
  }
  if (c.extra === 'cost') {
    const cost = Number(body.defaultCost ?? 0)
    if (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000) throw bad('Please enter a valid cost')
    cols.push('default_cost')
    vals.push(String(cost))
  }
  if (c.extra === 'color') {
    const color = clean(body.color) || '#6B7280'
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw bad('Colour must look like #1A2B3C')
    cols.push('color')
    vals.push(color)
  }
  if (!c.noActive) cols.push('is_active') && vals.push(true)
  try {
    await db.query(`INSERT INTO ${c.table} (${cols.join(',')}) VALUES (${vals.map((_, i) => `$${i + 1}`).join(',')})`, vals)
  } catch (e) {
    if (e.code === '23505') throw new ApiError(409, 'This already exists in the list')
    throw e
  }
  return { __status: 201, data: { id, name } }
}

export async function listUpdate(user, key, id, body) {
  const c = cfg(key)
  needAdmin(user, c)
  await checkListRecord(user, key, c, id)
  if (key === 'patient-groups' && body.name !== undefined) {
    const name = clean(body.name)?.toUpperCase()
    if (!name || name.length > 120) throw bad('Enter a valid group name')
    return tx(async (client) => {
      const { rows: [group] } = await client.query('SELECT name,clinic_id FROM patient_groups WHERE id=$1 FOR UPDATE', [id])
      if (!group) throw new ApiError(404, 'Not found')
      const ids = user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
      if (group.clinic_id ? !ids.includes(group.clinic_id) : user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'You do not have access to this clinic')
      if (group.name === name) return { success: true }
      const duplicate = await client.query('SELECT 1 FROM patient_groups WHERE clinic_id=$1 AND upper(name)=$2 AND id<>$3', [group.clinic_id, name, id])
      if (duplicate.rowCount) throw new ApiError(409, 'This group already exists')
      await client.query('UPDATE patient_groups SET name=$2 WHERE id=$1', [id, name])
      await client.query(`UPDATE patients p SET "groups"=CASE WHEN $2=ANY(p."groups")
        THEN array_remove(p."groups",$1) ELSE array_replace(p."groups",$1,$2) END, updated_at=now()
        WHERE $1=ANY(p."groups") AND ($4::boolean OR ${patientClinicScope('$3', 'p')})`, [group.name, name, group.clinic_id ? [group.clinic_id] : [], !group.clinic_id])
      return { success: true }
    })
  }
  const sets = []
  const params = [id]
  const add = (col, v) => {
    params.push(v)
    sets.push(`${col} = $${params.length}`)
  }
  if (body.name !== undefined) {
    let n = clean(body.name)
    if (!n || n.length > 120) throw bad('Name cannot be empty')
    if (c.upper) n = n.toUpperCase()
    add('name', n)
  }
  if (body.isActive !== undefined && !c.noActive) add('is_active', body.isActive === true)
  if (c.extra === 'unit' && body.unit !== undefined) {
    const unit = clean(body.unit)
    if (!unit || unit.length > 60) throw bad('Enter a valid unit')
    add('unit', unit)
  }
  if (c.extra === 'amount') {
    if (body.amount !== undefined) {
      const amount = Number(body.amount)
      if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) throw bad('Enter a valid amount')
      add('amount', amount)
    }
    if (body.description !== undefined) add('description', clean(body.description))
  }
  if (c.extra === 'cost' && body.defaultCost !== undefined) {
    const cost = Number(body.defaultCost)
    if (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000) throw bad('Please enter a valid cost')
    add('default_cost', String(cost))
  }
  if (c.extra === 'color' && body.color !== undefined) {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(body.color))) throw bad('Colour must look like #1A2B3C')
    add('color', body.color)
  }
  if (!sets.length) throw bad('Nothing to update')
  if (c.table === 'procedures_catalog') sets.push('updated_at = now()')
  try {
    const { rowCount } = await db.query(`UPDATE ${c.table} SET ${sets.join(', ')} WHERE id = $1`, params)
    if (!rowCount) throw new ApiError(404, 'Not found')
  } catch (e) {
    if (e.code === '23505') throw new ApiError(409, 'This already exists in the list')
    throw e
  }
  return { success: true }
}

/** Switch off (the desktop system does the same); patient groups are removed. */
export async function listRemove(user, key, id) {
  const c = cfg(key)
  needAdmin(user, c)
  await checkListRecord(user, key, c, id)
  if (key === 'patient-groups') {
    await tx(async (client) => {
      const { rows: [group] } = await client.query('SELECT name,clinic_id FROM patient_groups WHERE id=$1 FOR UPDATE', [id])
      if (!group) throw new ApiError(404, 'Not found')
      const ids = user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
      if (group.clinic_id ? !ids.includes(group.clinic_id) : user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'You do not have access to this clinic')
      await client.query(`UPDATE patients p SET "groups"=array_remove(p."groups",$1), updated_at=now()
        WHERE $1=ANY(p."groups") AND ($3::boolean OR ${patientClinicScope('$2', 'p')})
        AND NOT EXISTS (SELECT 1 FROM patient_groups other WHERE other.id<>$4 AND other.name=$1
          AND (other.clinic_id IS NULL OR ${patientClinicScope('ARRAY[other.clinic_id]', 'p')}))`, [group.name, group.clinic_id ? [group.clinic_id] : [], !group.clinic_id, id])
      await client.query('DELETE FROM patient_groups WHERE id=$1', [id])
    })
    return { __status: 204 }
  }
  const sql = c.hardDelete ? `DELETE FROM ${c.table} WHERE id = $1` : `UPDATE ${c.table} SET is_active = false${c.table === 'procedures_catalog' ? ', updated_at = now()' : ''} WHERE id = $1`
  const { rowCount } = await db.query(sql, [id])
  if (!rowCount) throw new ApiError(404, 'Not found')
  return { __status: 204 }
}
