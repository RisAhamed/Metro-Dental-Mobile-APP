import { db } from './db.js'
import { ApiError, bad, clean } from './util.js'
import { CLINICS } from './roles.js'

/**
 * The small "pick-lists" the clinic uses (medical conditions, referral sources, procedures ...).
 * One generic module for all of them. Same tables and same id style as the desktop clinic system.
 * `adminOnly` lists can only be changed by Clinic Admin / Owner (same rule as the desktop system).
 */
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '-')
const rand = () => Math.random().toString(36).slice(2, 6)

export const LISTS = {
  'medical-conditions': { title: 'Medical conditions', table: 'medical_conditions', id: (n) => slug(n) },
  'referral-sources': { title: 'Referral sources', table: 'referral_sources', id: (n) => slug(n) },
  'referral-relationships': { title: 'Referral relationships', table: 'referral_relationships', id: (n) => slug(n) },
  'referral-subtypes': { title: 'Referral subtypes', table: 'referral_subtypes', id: (n) => slug(n) },
  'surgery-types': { title: 'Surgery types', table: 'surgery_types', id: (n) => slug(n) },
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
const select = (c) => `id, name${c.extra === 'cost' ? ', default_cost' : ''}${c.extra === 'color' ? ', color' : ''}${c.extra === 'amount' ? ', amount, description' : ''}${c.noActive ? '' : ', is_active'}`

export const listCatalog = () => ({ lists: Object.entries(LISTS).map(([key, c]) => ({ key, title: c.title, adminOnly: Boolean(c.adminOnly || c.superOnly), superOnly: Boolean(c.superOnly), extra: c.extra || null })) })

export async function listItems(key, { query, user }) {
  const c = cfg(key)
  const where = []
  const params = []
  if (!c.noActive && query.all !== 'true') where.push('is_active')
  if (key === 'patient-groups' || key === 'procedures') {
    const clinicIds = user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
    if (query.clinicId) {
      if (!clinicIds.includes(query.clinicId)) throw new ApiError(403, 'You do not have access to this clinic')
      params.push(query.clinicId)
      where.push(key === 'procedures' ? `(clinic_id = $${params.length} OR clinic_id IS NULL)` : `clinic_id = $${params.length}`)
    } else if (user.role !== 'SUPER_ADMIN') {
      params.push(clinicIds)
      where.push(key === 'procedures' ? `(clinic_id = ANY($${params.length}::text[]) OR clinic_id IS NULL)` : `clinic_id = ANY($${params.length}::text[])`)
    }
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const { rows } = await db.query(`SELECT ${select(c)} FROM ${c.table} ${whereSql} ORDER BY name LIMIT 500`, params)
  return { items: rows.map((r) => ({ id: r.id, name: r.name, isActive: c.noActive ? true : r.is_active, defaultCost: r.default_cost != null ? Number(r.default_cost) : undefined, color: r.color, amount: r.amount != null ? Number(r.amount) : undefined, description: r.description })) }
}

export async function listCreate(user, key, body) {
  const c = cfg(key)
  needAdmin(user, c)
  let name = clean(body.name)
  if (!name || name.length > 120) throw bad('Please enter a name')
  if (c.upper) name = name.toUpperCase()
  const id = c.id(name)
  const cols = ['id', 'name']
  const vals = [id, name]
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
  const sql = c.hardDelete ? `DELETE FROM ${c.table} WHERE id = $1` : `UPDATE ${c.table} SET is_active = false${c.table === 'procedures_catalog' ? ', updated_at = now()' : ''} WHERE id = $1`
  const { rowCount } = await db.query(sql, [id])
  if (!rowCount) throw new ApiError(404, 'Not found')
  return { __status: 204 }
}
