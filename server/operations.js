import { randomUUID } from 'node:crypto'
import { db, tx } from './db.js'
import { completedPatientProcedures } from './patient-procedures.js'
import { ApiError, clean } from './util.js'
import { assertClinic, istDate, nextId, logActivity } from './clinic.js'
import { CLINICS } from './roles.js'
import { labDate, labStages, labCostSummary } from './lab-stages.js'
import { labOrderStats } from './lab-order-stats.js'
import { payrollPeriod } from './payroll-service.js'
import { workingHours } from './clinic-settings.js'
import { protectedPlanIndices, requiredPlanPrefix } from '../shared/plan-edit.js'
import { invoicePlanIndices, invoicedPlanIndices } from '../shared/plan-billing.js'
import { buildPatientTimeline } from './patient-timeline.js'
import { purchaseSearchQuery } from './purchase-search.js'
import { PURCHASE_PAYMENT_MODES } from '../shared/purchase-payment-modes.js'
import { purchasePaymentDate } from './purchase-payment-date.js'
import { planStatusFor } from './plan-status.js'
import { invoicePaymentTotals, invoicePaymentReversal } from './invoice-payment-totals.js'
import { purchaseTotal } from './purchase-total.js'
import { inventoryDefaults } from './inventory-defaults.js'
import { patientSectionPage } from './patient-section-page.js'
import { TIMELINE_SOURCES } from '../shared/patient-timeline-kinds.js'
import { mergeTimelinePage } from './timeline-page.js'
import { listPage, pageRows } from './list-page.js'

const clinicIds = (user, requested) => {
  if (requested) {
    assertClinic(user, requested)
    return [requested]
  }
  return user.role === 'SUPER_ADMIN' ? CLINICS.map((clinic) => clinic.clinicId) : user.clinicIds
}

const inClinics = (ids, alias = '') => {
  const column = alias ? `${alias}.clinic_id` : 'clinic_id'
  return { sql: `${column} = ANY($1::text[])`, params: [ids] }
}

export async function adminDashboard(user, { query }) {
  if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Super administrator access required')
  const ids = clinicIds(user, query.clinicId)
  const date = query.date || istDate(new Date())
  const parsed = new Date(date + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new ApiError(400, 'Invalid date')
  const params = [ids, date]
  const day = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date = $2::date`
  const [counts, payments, labPayments, vendorPayments, activity] = await Promise.all([
    db.query(`SELECT
      (SELECT count(*)::int FROM appointments WHERE clinic_id = ANY($1::text[]) AND ${day('appointment_date')} AND status = 'COMPLETED') AS seen,
      (SELECT count(*)::int FROM patients WHERE registered_clinic_id = ANY($1::text[]) AND ${day('created_at')}) AS registrations,
      (SELECT count(*)::int FROM appointments WHERE clinic_id = ANY($1::text[]) AND ${day('appointment_date')} AND is_walk_in) AS walk_ins,
      (SELECT count(*)::int FROM lab_orders WHERE clinic_id = ANY($1::text[]) AND ${day('created_at')}) AS lab_orders,
      (SELECT count(*)::int FROM purchase_orders WHERE clinic_id = ANY($1::text[]) AND ${day('created_at')}) AS purchase_orders`, params),
    db.query(`SELECT mode, sum(amount) AS amount FROM patient_payments WHERE clinic_id = ANY($1::text[]) AND ${day('date')} GROUP BY mode`, params),
    db.query('SELECT b.payment_history FROM lab_billing b JOIN lab_orders o ON o.order_id = b.order_id WHERE o.clinic_id = ANY($1::text[])', [ids]),
    db.query('SELECT payment_history FROM purchase_orders WHERE clinic_id = ANY($1::text[])', [ids]),
    db.query('SELECT log_id, type, message, user_name, created_at, clinic_id, metadata FROM activity_logs WHERE clinic_id = ANY($1::text[]) AND date_string = $2 ORDER BY created_at DESC LIMIT 30', params),
  ])
  const modes = Object.fromEntries(payments.rows.map((r) => [r.mode, Number(r.amount) || 0]))
  const sum = (keys) => keys.reduce((n, key) => n + (modes[key] || 0), 0)
  const paid = (rows) => rows.reduce((n, row) => n + (Array.isArray(row.payment_history) ? row.payment_history : []).reduce((s, p) => {
    const d = new Date(p.date)
    return s + (!Number.isNaN(d.getTime()) && istDate(d) === date ? Number(p.amount) || 0 : 0)
  }, 0), 0)
  const inflows = { cash: sum(['CASH']), gpay: sum(['GPAY', 'PAYTM']), card: sum(['DEBIT_CARD', 'CREDIT_CARD']), other: sum(['OTHER']), total: Object.values(modes).reduce((a, b) => a + b, 0) }
  const lab = paid(labPayments.rows), vendor = paid(vendorPayments.rows)
  return { date, ...counts.rows[0], inflows, outflows: { lab, vendor, total: lab + vendor }, net: inflows.total - lab - vendor, activity: activity.rows }
}

// Patient history follows the patient across clinics, as in the reference profile.
// Table names and ordering are fixed here, never supplied by the client.
const PATIENT_SECTIONS = {
  appointments: ['appointments', 'appointment_date'],
  vitals: ['visits', 'visit_date'],
  procedures: ['visits', 'visit_date'],
  'treatment-plans': ['treatment_plans', 'created_at'],
  invoices: ['invoices', 'invoice_date'],
  payments: ['patient_payments', 'date'],
  ledger: ['invoices', 'invoice_date'],
}

export async function patientSection(patientId, section, planId = null, pageNumber = null, invoiceId = null) {
  const definition = PATIENT_SECTIONS[section]
  if (!definition) throw new ApiError(404, 'Section not found')
  if (section === 'procedures') {
    const { rows } = await db.query('SELECT plan_id,title,clinic_id,procedures FROM treatment_plans WHERE patient_id=$1', [patientId])
    return { records: completedPatientProcedures(rows) }
  }
  if (section === 'ledger') {
    const [invoices, payments] = await Promise.all([
      db.query('SELECT invoice_id, invoice_number, invoice_date AS date, clinic_id, grand_total, amount_paid FROM invoices WHERE patient_id = $1', [patientId]),
      db.query('SELECT payment_id, date, clinic_id, amount, mode, notes FROM patient_payments WHERE patient_id = $1', [patientId]),
    ])
    const entries = [
      ...invoices.rows.map((row) => ({ ...row, kind: 'Invoice' })),
      ...payments.rows.map((row) => ({ ...row, kind: 'Payment' })),
    ].sort((a, b) => new Date(a.date) - new Date(b.date))
    let balance = 0
    return { records: entries.map((row) => {
      balance = Math.round((balance + (row.kind === 'Invoice' ? Number(row.grand_total) : -Number(row.amount))) * 100) / 100
      return { ...row, running_balance: balance }
    }).reverse() }
  }
  const [table, date] = definition
  if (section === 'invoices' && invoiceId) {
    const { rows } = await db.query('SELECT * FROM invoices WHERE patient_id=$1 AND invoice_id=$2', [patientId, invoiceId])
    return { hasMore: false, records: rows }
  }
  const page = planId ? null : patientSectionPage(pageNumber)
  const key = { appointments: 'appointment_id', vitals: 'visit_id', 'treatment-plans': 'plan_id', invoices: 'invoice_id', payments: 'payment_id', ledger: 'invoice_id' }[section]
  const paging = page ? 'LIMIT $2 OFFSET $3' : 'LIMIT 200'
  const args = page ? [patientId, page.limit, page.offset] : [patientId]
  const result = section === 'treatment-plans'
    ? await db.query(`SELECT t.*, p.name AS patient_name, u.name AS created_by_name FROM treatment_plans t
        LEFT JOIN patients p ON p.patient_id=t.patient_id LEFT JOIN users u ON u.uid=t.created_by WHERE t.patient_id=$1
        ${planId ? 'AND t.plan_id=$2' : `ORDER BY t.created_at DESC NULLS LAST, t.plan_id DESC ${paging}`}`, planId ? [patientId, planId] : args)
    : await db.query(`SELECT * FROM ${table} WHERE patient_id = $1
        ${section === 'vitals' ? `AND EXISTS (SELECT 1 FROM jsonb_each(
          CASE WHEN jsonb_typeof(vital_signs) = 'object' THEN vital_signs ELSE '{}'::jsonb END
        ) AS v(key, value) WHERE v.value NOT IN ('null'::jsonb, '""'::jsonb))` : ''}
        ORDER BY ${date} DESC NULLS LAST, ${key} DESC ${paging}`, args)
  const hasMore = Boolean(page && result.rows.length > page.size)
  if (hasMore) result.rows = result.rows.slice(0, page.size)
  if (section === 'treatment-plans' && result.rows.length) {
    const { rows: invoices } = await db.query('SELECT invoice_id,invoice_number,plan_id,procedures FROM invoices WHERE plan_id=ANY($1::text[])',
      [result.rows.map((p) => p.plan_id)])
    return { hasMore, records: result.rows.map((plan) => ({
      ...plan, linked_invoices: invoices.filter((i) => i.plan_id === plan.plan_id).map((invoice) => ({
        invoiceId: invoice.invoice_id, invoiceNumber: invoice.invoice_number,
        indices: invoicePlanIndices(plan.procedures || [], invoice.procedures),
      })),
    })) }
  }
  return { hasMore, records: section === 'vitals' ? result.rows.filter((r) => Object.values(r.vital_signs || {}).some((v) => v != null && v !== '')) : result.rows }
}

export async function patientTimeline(patientId, pageNumber = null, kind = null) {
  const sources = [
    ['appointments', 'appointments', 'appointment_date', 'appointment_id,appointment_date,clinic_id,doctor_name,category_name,status,duration_minutes,is_walk_in,token_number'],
    ['visits', 'visits', 'visit_date', 'visit_id,visit_date,clinic_id,visit_type,status,doctors_involved,vital_signs,chief_complaint,diagnosis,treatment_given,additional_notes,injection_given,treatment_cost,amount_paid,payment_status'],
    ['plans', 'treatment_plans', 'created_at', 'plan_id,created_at,updated_at,clinic_id,title,status,procedures,grand_total'],
    ['notes', 'clinical_notes', 'date', 'note_id,date,clinic_id,doctor_name,notes,chief_complaints,diagnoses,observations,investigations'],
    ['prescriptions', 'prescriptions', 'date', 'prescription_id,date,clinic_id,doctor_name'],
    ['invoices', 'invoices', 'invoice_date', 'invoice_id,invoice_number,invoice_date,clinic_id,grand_total,amount_paid,payment_status'],
    ['payments', 'patient_payments', 'date', 'payment_id,date,clinic_id,amount,mode,recorded_by_name,notes'],
    ['files', 'patient_files', 'created_at', 'file_id,file_name,file_type,created_at,clinic_id'],
  ]
  const page = patientSectionPage(pageNumber)
  if (kind && kind !== 'All' && !Object.hasOwn(TIMELINE_SOURCES, kind)) throw new ApiError(400, 'Invalid timeline filter')
  const sourceFilter = kind && kind !== 'All' ? TIMELINE_SOURCES[kind] : null
  const ids = { appointments: 'appointment_id', visits: 'visit_id', plans: 'plan_id', notes: 'note_id',
    prescriptions: 'prescription_id', invoices: 'invoice_id', payments: 'payment_id', files: 'file_id' }
  let selected, planEvents = [], hasMore = false
  if (page && (!sourceFilter || sourceFilter === 'plans')) {
    const others = sources.filter(([key]) => key !== 'plans')
    const union = others.map(([key, table, date]) =>
      `SELECT '${key}' AS source, ${ids[key]} AS id, ${date} AS event_date FROM ${table} WHERE patient_id=$1 AND ${date} IS NOT NULL`).join(' UNION ALL ')
    const [sourceResult, planResult] = await Promise.all([
      sourceFilter === 'plans' ? { rows: [] } : db.query(`SELECT * FROM (${union}) events ORDER BY event_date DESC, source COLLATE "C", id COLLATE "C" LIMIT $2`, [patientId, page.offset + page.limit]),
      db.query('SELECT plan_id,created_at,updated_at,clinic_id,title,status,procedures,grand_total FROM treatment_plans WHERE patient_id=$1', [patientId]),
    ])
    const merged = mergeTimelinePage(sourceResult.rows, planResult.rows, page, kind)
    selected = merged.sources
    planEvents = merged.planEvents
    hasMore = merged.hasMore
  } else if (page) {
    // Page source records before expanding visits and plans into timeline events.
    const conditions = {
      'Vital signs': `EXISTS (SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(vital_signs)='object' THEN vital_signs ELSE '{}'::jsonb END) v WHERE v.value NOT IN ('null'::jsonb, '""'::jsonb))`,
      'Visit notes': `coalesce(chief_complaint,'') <> '' OR coalesce(diagnosis,'') <> '' OR coalesce(treatment_given,'') <> '' OR coalesce(additional_notes,'') <> ''`,
      'Visit billing': 'coalesce(treatment_cost,0) > 0',
      Procedure: `EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(procedures)='array' THEN procedures ELSE '[]'::jsonb END) p WHERE p->>'status'='COMPLETED')`,
    }
    const extra = conditions[kind] ? ` AND (${conditions[kind]})` : ''
    const union = sources.filter(([key]) => !sourceFilter || key === sourceFilter).map(([key, table, date]) =>
      `SELECT '${key}' AS source, ${ids[key]} AS id, ${date} AS event_date FROM ${table} WHERE patient_id=$1 AND ${date} IS NOT NULL${extra}`).join(' UNION ALL ')
    const { rows } = await db.query(`SELECT * FROM (${union}) events ORDER BY event_date DESC, source, id LIMIT $2 OFFSET $3`, [patientId, page.limit, page.offset])
    hasMore = rows.length > page.size
    selected = hasMore ? rows.slice(0, page.size) : rows
  }
  const results = await Promise.all(sources.map(async ([key, table, date, columns]) => {
    const sourceIds = selected?.filter((row) => row.source === key).map((row) => row.id)
    if (sourceIds && !sourceIds.length) return [key, []]
    const { rows } = await db.query(`SELECT ${columns} FROM ${table} WHERE patient_id=$1 ${sourceIds ? `AND ${ids[key]}=ANY($2::text[])` : `ORDER BY ${date} DESC NULLS LAST LIMIT 200`}`, sourceIds ? [patientId, sourceIds] : [patientId])
    return [key, rows]
  }))
  const records = [...buildPatientTimeline(Object.fromEntries(results)), ...planEvents].sort((a, b) => new Date(b.date) - new Date(a.date))
  return { hasMore, records: sourceFilter ? records.filter((record) => record.kind === kind) : records }
}

export async function overview(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const filter = inClinics(ids)
  const [plans, invoices, labs, inventory, vendors, unpaid] = await Promise.all([
    db.query(`SELECT count(*)::int AS count FROM treatment_plans WHERE ${filter.sql}`, filter.params),
    db.query(`SELECT count(*)::int AS count FROM invoices WHERE ${filter.sql}`, filter.params),
    db.query(`SELECT count(*)::int AS count FROM lab_orders WHERE ${filter.sql}`, filter.params),
    db.query(`SELECT count(*)::int AS count, COALESCE(sum(quantity_in_stock),0)::int AS units FROM inventory_items WHERE ${filter.sql} AND is_active`, filter.params),
    db.query('SELECT count(*)::int AS count FROM vendors WHERE is_active'),
    db.query(`SELECT COALESCE(sum(GREATEST(grand_total - amount_paid, 0)),0)::numeric AS amount FROM invoices WHERE ${filter.sql}`, filter.params),
  ])
  return {
    plans: plans.rows[0].count,
    invoices: invoices.rows[0].count,
    labOrders: labs.rows[0].count,
    inventoryItems: inventory.rows[0].count,
    inventoryUnits: inventory.rows[0].units,
    vendors: vendors.rows[0].count,
    outstanding: unpaid.rows[0].amount,
  }
}

export async function treatmentPlans(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT plan_id, patient_id, clinic_id, title, status, procedures, total_cost, total_discount, grand_total, notes, created_at, updated_at
    FROM treatment_plans WHERE clinic_id = ANY($1::text[]) ORDER BY updated_at DESC NULLS LAST, created_at DESC LIMIT 100`, [ids])
  return { plans: result.rows }
}

export async function invoices(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT invoice_id, invoice_number, patient_id, patient_name, clinic_id, invoice_date, grand_total, amount_paid,
    (grand_total - amount_paid) AS balance_due, payment_status, created_at
    FROM invoices WHERE clinic_id = ANY($1::text[]) ORDER BY invoice_date DESC LIMIT 100`, [ids])
  return { invoices: result.rows }
}

export async function invoiceDetail(user, id) {
  const { rows: [invoice] } = await db.query('SELECT * FROM invoices WHERE invoice_id=$1', [id])
  if (!invoice) throw new ApiError(404, 'Invoice not found')
  // Clinical staff can read the patient's cross-clinic history. Payment writes
  // still enforce the invoice's clinic assignment inside their transactions.
  const { rows: [patient] } = await db.query('SELECT patient_id,name,age,gender,primary_phone FROM patients WHERE patient_id=$1', [invoice.patient_id])
  const { rows: [creator] } = await db.query('SELECT name FROM users WHERE uid=$1', [invoice.created_by])
  const { rows: payments } = await db.query('SELECT payment_id,amount,date,recorded_by_name,notes FROM invoice_payments WHERE invoice_id=$1 ORDER BY date DESC', [id])
  return { invoice, payments, patient: patient || null, clinicName: CLINICS.find((c) => c.clinicId === invoice.clinic_id)?.name || invoice.clinic_id, creatorName: creator?.name || null }
}

export async function labOrders(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT o.*, COALESCE(b.total_cost::text,o.total_amount) AS total_amount,
    COALESCE(b.amount_paid::text,o.amount_paid) AS amount_paid,
    COALESCE((b.total_cost-b.amount_paid)::text,o.balance_due) AS balance_due,
    COALESCE(b.payment_status,o.payment_status) AS payment_status
    FROM lab_orders o LEFT JOIN lab_billing b ON b.order_id=o.order_id
    WHERE o.clinic_id = ANY($1::text[]) ORDER BY o.order_date DESC`, [ids])
  const all = result.rows.map((row) => {
    const total = Number(row.total_amount) || 0
    const paid = Number(row.amount_paid) || 0
    return { ...row, total, paid, balance: Math.max(0, total - paid) }
  })
  const labRows = await db.query('SELECT lab_id AS id, name FROM labs WHERE is_active ORDER BY name')
  const labs = [...new Map([...labRows.rows, ...all.map((row) => ({ id: row.lab_id, name: row.lab_name }))].map((row) => [row.id, row])).values()]
  const filtered = all.filter((row) =>
    (!query.status || row.status === query.status) &&
    (!query.labId || row.lab_id === query.labId) &&
    (!query.payment || (query.payment === 'UNPAID' ? row.paid === 0 :
      query.payment === 'PARTIALLY_PAID' ? row.paid > 0 && row.paid < row.total :
      query.payment === 'PAID' ? row.total > 0 && row.paid >= row.total :
      query.payment === 'OUTSTANDING' ? row.balance > 0 : true)))
  const page = Number(query.page || 1), pageSize = 100
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new ApiError(400, 'Invalid page')
  return { orders: filtered.slice((page - 1) * pageSize, page * pageSize), labs, page, pageSize, stats: labOrderStats(filtered) }
}

export async function createLabOrder(user, body) {
  assertClinic(user, body.clinicId)
  const description = clean(body.workDescription)
  if (!body.patientId || !body.labId || !description || description.length > 2000) throw new ApiError(400, 'Patient, lab and work description are required')
  const result = await tx(async (c) => {
    const [patient, lab] = await Promise.all([
      c.query('SELECT name FROM patients WHERE patient_id = $1', [body.patientId]),
      c.query('SELECT name FROM labs WHERE lab_id = $1 AND is_active', [body.labId]),
    ])
    if (!patient.rows[0] || !lab.rows[0]) throw new ApiError(400, 'Patient or lab not found')
    if (body.visitId) {
      const visit = await c.query('SELECT 1 FROM visits WHERE visit_id=$1 AND patient_id=$2 AND clinic_id=$3', [body.visitId, body.patientId, body.clinicId])
      if (!visit.rowCount) throw new ApiError(400, 'Visit does not match the patient and clinic')
    }
    const stages = labStages(body.stages)
    const { total, costs } = labCostSummary(stages)
    const id = await nextId(c, 'lab_orders', 'ORD-')
    await c.query(`INSERT INTO lab_orders (order_id, lab_id, lab_name, clinic_id, patient_id, patient_name,
      ordered_by_doctor_id, ordered_by_doctor_name, order_date, work_description, work_type, shade, stages, status, created_at, updated_at,
      visit_id, overall_due_date, work_type_id, shade_id, total_amount, balance_due, amount_paid, payment_status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9,$10,$11,$12::jsonb,'PENDING',now(),now(),$13,$14,$15,$16,$17,$17,0,'UNPAID')`,
    [id, body.labId, lab.rows[0].name, body.clinicId, body.patientId, patient.rows[0].name, user.id, user.name,
      description, clean(body.workType) || null, clean(body.shade) || null, JSON.stringify(stages), clean(body.visitId),
      labDate(body.overallDueDate), clean(body.workTypeId), clean(body.shadeId), String(total)])
    await c.query('INSERT INTO lab_billing (order_id, stage_costs, total_cost, amount_paid, payment_status, clinic_approved, payment_history) VALUES ($1, $2::jsonb, $3, 0, $4, false, \'[]\'::jsonb)', [id, JSON.stringify(costs), total, 'UNPAID'])
    return { orderId: id }
  })
  await logActivity({ clinicId: body.clinicId, type: 'LAB_ORDER_SENT', message: 'Lab order created', user,
    entityType: 'lab_order', entityId: result.orderId, metadata: { patientId: body.patientId } })
  return result
}

export async function createLab(user, body) {
  const name = clean(body.name)
  if (!name || name.length > 200) throw new ApiError(400, 'Lab name is required')
  return tx(async (c) => {
    const id = await nextId(c, 'labs', 'LAB-', 4)
    await c.query(`INSERT INTO labs (lab_id, name, address, phone, email, contact_person, is_active, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,true,$7)`, [id, name, clean(body.address), clean(body.phone), clean(body.email), clean(body.contactPerson), user.id])
    return { labId: id }
  })
}

export async function labOrderDetail(user, orderId) {
  const { rows: [order] } = await db.query('SELECT * FROM lab_orders WHERE order_id = $1', [orderId])
  if (!order) throw new ApiError(404, 'Lab order not found')
  assertClinic(user, order.clinic_id)
  return { order }
}

export async function updateLabOrder(user, id, body) {
  const description = clean(body.workDescription)
  if (!description || description.length > 2000) throw new ApiError(400, 'Enter a work description')
  return tx(async (c) => {
    const { rows: [order] } = await c.query('SELECT * FROM lab_orders WHERE order_id=$1 FOR UPDATE', [id])
    if (!order) throw new ApiError(404, 'Lab order not found')
    assertClinic(user, order.clinic_id)
    if (!['SUPER_ADMIN','CLINIC_ADMIN'].includes(user.role) && order.ordered_by_doctor_id !== user.id) throw new ApiError(403, 'Only the ordering clinician or an administrator can edit')
    if (order.status === 'CANCELLED') throw new ApiError(409, 'Order is cancelled')
    const visitId = body.visitId === undefined ? order.visit_id : clean(body.visitId) || null
    if (visitId) {
      const visit = await c.query('SELECT 1 FROM visits WHERE visit_id=$1 AND patient_id=$2 AND clinic_id=$3', [visitId, order.patient_id, order.clinic_id])
      if (!visit.rowCount) throw new ApiError(400, 'Visit does not match the patient and clinic')
    }
    const { rows: [lab] } = await c.query('SELECT lab_id,name FROM labs WHERE lab_id=$1 AND is_active', [body.labId])
    if (!lab) throw new ApiError(400, 'Choose an active lab')
    const old = order.stages || []
    if (lab.lab_id !== order.lab_id && old.some((s) => s.status === 'COMPLETED')) throw new ApiError(409, 'Cannot change lab after a stage is completed')
    const stages = labStages(body.stages, old)
    const { total, costs } = labCostSummary(stages)
    const { rows: [billing] } = await c.query('SELECT * FROM lab_billing WHERE order_id=$1 FOR UPDATE', [id])
    const paid = Number(billing?.amount_paid || 0)
    if (total < paid) throw new ApiError(409, 'Stage total is below the amount already paid')
    const status = stages.every((s) => s.status === 'COMPLETED') ? 'COMPLETED' : stages.some((s) => s.status === 'COMPLETED') ? 'IN_PROGRESS' : 'PENDING'
    await c.query(`UPDATE lab_orders SET lab_id=$2,lab_name=$3,work_description=$4,work_type=$5,shade=$6,
      stages=$7::jsonb,status=$8,overall_due_date=$9,work_type_id=$10,shade_id=$11,total_amount=$12,
      balance_due=$13,payment_status=$14,visit_id=$15,updated_at=now() WHERE order_id=$1`,
    [id, lab.lab_id, lab.name, description, clean(body.workType) || null, clean(body.shade) || null, JSON.stringify(stages), status,
      labDate(body.overallDueDate), clean(body.workTypeId), clean(body.shadeId), String(total), String(Math.round((total - paid) * 100) / 100),
      paid >= total && total > 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID', visitId])
    const payment = paid >= total && total > 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID'
    await c.query(`INSERT INTO lab_billing (order_id,stage_costs,total_cost,amount_paid,payment_status)
      VALUES ($1,$2::jsonb,$3,$4,$5) ON CONFLICT (order_id) DO UPDATE SET stage_costs=EXCLUDED.stage_costs,
      total_cost=EXCLUDED.total_cost,payment_status=EXCLUDED.payment_status,
      clinic_approved=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN false ELSE lab_billing.clinic_approved END,
      clinic_approved_at=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN null ELSE lab_billing.clinic_approved_at END,
      clinic_approved_by=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN null ELSE lab_billing.clinic_approved_by END,
      updated_at=now()`, [id, JSON.stringify(costs), total, paid, payment])
    return { ok: true }
  })
}

export async function reportLabIssue(user, orderId, body) {
  const message = clean(body.message)
  if (!['DEFECTIVE', 'RETURNED', 'ERROR', 'OTHER'].includes(body.issueType) || !message || message.length > 2000) throw new ApiError(400, 'Select an issue type and enter a message')
  return tx(async (c) => {
    const { rows: [order] } = await c.query('SELECT clinic_id, issues FROM lab_orders WHERE order_id = $1 FOR UPDATE', [orderId])
    if (!order) throw new ApiError(404, 'Lab order not found')
    assertClinic(user, order.clinic_id)
    const issueId = 'ISS-' + randomUUID()
    const issues = [...(order.issues || []), { issueId, issueType: body.issueType, message, status: 'OPEN',
      reportedBy: user.id, reportedByName: user.name, reportedAt: new Date().toISOString(),
      resolvedBy: null, resolvedByName: null, resolvedAt: null, resolutionNote: null }]
    await c.query('UPDATE lab_orders SET issues = $2::jsonb, updated_at = now() WHERE order_id = $1', [orderId, JSON.stringify(issues)])
    return { issueId }
  })
}

export async function inventory(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const page = listPage(query.page)
  const result = await db.query(`SELECT item_id, name, category, unit, quantity_in_stock, reorder_level, unit_price, vendor_id, clinic_id, last_purchase_price, last_purchase_date, is_active
    FROM inventory_items WHERE clinic_id = ANY($1::text[])
    AND ($2::text='' OR name ILIKE '%' || $2 || '%')
    AND ($3::text='' OR category=$3) AND ($4::text='' OR vendor_id=$4)
    AND (NOT $5::boolean OR quantity_in_stock <= COALESCE(reorder_level,0))
    ${query.active === 'true' ? 'AND is_active=true' : ''}
    ORDER BY name, item_id ${page?.clause || 'LIMIT 1000'}`, [ids, query.search || '', query.category || '', query.vendorId || '', query.low === 'true'])
  const { rows, hasMore } = pageRows(result.rows, page)
  return { items: rows, hasMore }
}

export async function vendors(user, { query }) {
  if (query.clinicId) clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT vendor_id, name, contact_person, phone, email, address, clinic_id, is_active, created_at
    FROM vendors ORDER BY name`)
  return { vendors: result.rows }
}

export async function inventoryDetail(user, id, query = {}) {
  const ids = clinicIds(user)
  const page = listPage(query.page)
  const { rows: [item] } = await db.query(`SELECT i.*, v.name AS vendor_name
    FROM inventory_items i LEFT JOIN vendors v ON v.vendor_id=i.vendor_id
    WHERE i.item_id=$1 AND i.clinic_id=ANY($2::text[])`, [id, ids])
  if (!item) throw new ApiError(404, 'Inventory item not found')
  const { rows: history } = await db.query(`SELECT p.purchase_id, p.purchase_number, p.purchase_date,
    p.vendor_name, p.payment_status, p.balance_due, line AS item
    FROM purchases p CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.line_items,'[]'::jsonb)) line
    WHERE p.clinic_id=ANY($2::text[]) AND COALESCE(line->>'itemId',line->>'item_id')=$1
    ORDER BY p.purchase_date DESC NULLS LAST, p.purchase_id DESC, line::text ${page?.clause || ''}`, [id, ids])
  const paged = pageRows(history, page)
  const financials = ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)
  return { item, hasMore: paged.hasMore, history: paged.rows.map(({ item: line, ...purchase }) => financials
    ? { ...purchase, item: line }
    : { purchase_id: purchase.purchase_id, purchase_number: purchase.purchase_number,
      purchase_date: purchase.purchase_date, vendor_name: purchase.vendor_name,
      item: { quantity: line.quantity } }) }
}

export async function vendorDetail(user, id, query = {}) {
  const ids = clinicIds(user)
  const page = listPage(query.page)
  const { rows: [vendor] } = await db.query('SELECT * FROM vendors WHERE vendor_id=$1', [id])
  if (!vendor) throw new ApiError(404, 'Vendor not found')
  const financials = ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)
  const { rows: [totals] } = await db.query(`SELECT COALESCE(sum(total_amount),0) AS purchased,
    COALESCE(sum(amount_paid),0) AS paid, COALESCE(sum(balance_due),0) AS outstanding
    FROM purchases WHERE vendor_id=$1 AND clinic_id=ANY($2::text[])`, [id, ids])
  const { rows } = await db.query(`SELECT purchase_id,purchase_number,purchase_date,total_amount,amount_paid,balance_due,payment_status
    FROM purchases WHERE vendor_id=$1 AND clinic_id=ANY($2::text[]) ORDER BY purchase_date DESC NULLS LAST, purchase_id DESC ${page?.clause || 'LIMIT 200'}`, [id, ids])
  const paged = pageRows(rows, page)
  return { vendor, hasMore: paged.hasMore, ...(financials ? { totals } : {}), purchases: financials ? paged.rows :
    paged.rows.map(({ purchase_id, purchase_number, purchase_date }) => ({ purchase_id, purchase_number, purchase_date })) }
}

export async function notifications(user, { query }) {
  const page = listPage(query.page)
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 50, 1), 100)
  const [result, count] = await Promise.all([
    db.query(`SELECT notif_id, type, title, message, link, clinic_id, is_read, created_at
      FROM notifications WHERE user_id = $1 AND ($2::boolean = false OR is_read = false)
      ORDER BY created_at DESC, notif_id DESC ${page?.clause || 'LIMIT $3'}`, page ? [user.id, query.unread === 'true'] : [user.id, query.unread === 'true', limit]),
    db.query('SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND is_read=false', [user.id]),
  ])
  const paged = pageRows(result.rows, page)
  return { notifications: paged.rows, hasMore: paged.hasMore, unread: count.rows[0].unread }
}

export async function markAllNotificationsRead(user) {
  await db.query('UPDATE notifications SET is_read=true WHERE user_id=$1 AND is_read=false', [user.id])
  return { ok: true }
}

export async function markNotificationRead(user, id) {
  const result = await db.query(`UPDATE notifications SET is_read = true WHERE notif_id = $1 AND user_id = $2 RETURNING notif_id`, [id, user.id])
  if (!result.rows[0]) throw new ApiError(404, 'Notification not found')
  return { ok: true }
}

export async function report(user, { query }) {
  if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Super administrator access required')
  if (!['payroll', 'attendance', 'lab-cost', 'inventory', 'revenue', 'patient-payments'].includes(query.type)) {
    throw new ApiError(400, 'Invalid report type')
  }
  const ids = clinicIds(user, query.clinicId)
  const periodTypes = ['payroll', 'attendance', 'lab-cost']
  if (periodTypes.includes(query.type)) {
    const month = Number(query.month), year = Number(query.year)
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) throw new ApiError(400, 'Invalid report period')
    const start = String(year) + '-' + String(month).padStart(2, '0') + '-01'
    const sql = {
      payroll: `SELECT user_name, user_role, clinic_id, month, year, status,
        CASE WHEN user_role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') THEN gd_total_days_worked WHEN user_role='RECEPTIONIST' THEN rc_total_days_worked ELSE ad_total_days_worked END AS days_worked,
        CASE WHEN user_role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') THEN gd_accumulated_salary WHEN user_role='RECEPTIONIST' THEN rc_regular_earning ELSE ad_regular_earning END AS base_salary,
        CASE WHEN user_role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') THEN gd_sunday_earning WHEN user_role='RECEPTIONIST' THEN rc_overtime_earning ELSE ad_sunday_earning END AS sunday_or_overtime,
        coalesce(gd_referral_incentives_total,0) AS referrals,
        CASE WHEN user_role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') THEN gd_monthly_target_bonus WHEN user_role='RECEPTIONIST' THEN rc_weekly_bonuses_total ELSE ad_weekly_bonuses_total END AS bonus,
        coalesce(ad_sunday_task_incentives_total,0) AS sunday_task_incentives,
        CASE WHEN user_role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') THEN gd_total_final_salary WHEN user_role='RECEPTIONIST' THEN rc_total_final_salary ELSE ad_total_final_salary END AS total_salary
        FROM monthly_payroll WHERE clinic_id=ANY($1::text[]) AND month=$2 AND year=$3
        ORDER BY user_name, clinic_id, payroll_id`,
      attendance: `SELECT user_name, user_role, clinic_id, date_string, status, hours_worked
        FROM attendance_records WHERE clinic_id=ANY($1::text[]) AND date_string >= $2::text
        AND date_string < to_char($2::date + interval '1 month','YYYY-MM-DD') ORDER BY user_name, date_string`,
      'lab-cost': `SELECT o.order_id, o.lab_name, o.patient_name, o.clinic_id, o.status,
        coalesce(b.total_cost,0) AS total_cost, coalesce(b.amount_paid,0) AS paid,
        greatest(coalesce(b.total_cost,0)-coalesce(b.amount_paid,0),0) AS balance
        FROM lab_orders o LEFT JOIN lab_billing b ON b.order_id=o.order_id
        WHERE o.clinic_id=ANY($1::text[]) AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2::date
        AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date < $2::date + interval '1 month' ORDER BY o.created_at`,
    }[query.type]
    const params = query.type === 'payroll' ? [ids, month, year] : [ids, start]
    return { type: query.type, rows: (await db.query(sql, params)).rows }
  }
  if (query.type === 'inventory') {
    const { rows } = await db.query(`SELECT name, category, unit, quantity_in_stock, reorder_level, unit_price, clinic_id
      FROM inventory_items WHERE clinic_id=ANY($1::text[]) ORDER BY clinic_id, name`, [ids])
    return { type: query.type, rows }
  }
  if (query.type === 'patient-payments' || query.type === 'revenue') {
    const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
    if (!validDate(query.startDate) || !validDate(query.endDate) || query.startDate > query.endDate) throw new ApiError(400, 'Invalid report dates')
    const { rows } = await db.query(`SELECT (date AT TIME ZONE 'Asia/Kolkata')::date::text AS date,
      patient_name, amount, mode, recorded_by_name FROM patient_payments WHERE clinic_id=ANY($1::text[])
      AND (date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date ORDER BY patient_payments.date, payment_id`,
    [ids, query.startDate, query.endDate])
    let cents = 0
    return { type: query.type, rows: rows.map((r) => ({ ...r, running_total: (cents += Math.round(Number(r.amount) * 100)) / 100 })) }
  }
  throw new ApiError(400, 'Invalid report type')
}

export async function settings(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT * FROM clinic_settings WHERE clinic_id = ANY($1::text[]) ORDER BY clinic_id`, [ids])
  return { settings: result.rows }
}

export async function updateSettings(user, clinicId, body) {
  assertClinic(user, clinicId)
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Only clinic administrators can update settings')
  const allowed = ['general_doctor_base_daily_pay', 'general_doctor_daily_work_hours', 'general_doctor_daily_revenue_target', 'general_doctor_monthly_revenue_target', 'general_doctor_monthly_target_cap', 'assistant_monthly_base_pay', 'assistant_daily_work_hours', 'receptionist_monthly_base_pay', 'receptionist_daily_work_hours', 'receptionist_overtime_rate', 'receptionist_weekly_bonus', 'working_days_per_month', 'referral_incentive_amount', 'weekly_attendance_bonus_amount', 'working_hours']
  const entries = Object.entries(body).filter(([key]) => allowed.includes(key))
  if (!entries.length) return { ok: true }
  const positive = ['general_doctor_daily_work_hours', 'assistant_daily_work_hours', 'receptionist_daily_work_hours', 'working_days_per_month']
  for (const [key, value] of entries) {
    if (key === 'working_hours') { workingHours(value); continue }
    const n = Number(value)
    if (value === '' || value == null || !Number.isFinite(n) || n < 0 || (positive.includes(key) && n <= 0)) throw new ApiError(400, 'Invalid value for ' + key)
  }
  await db.query('INSERT INTO clinic_settings (clinic_id) VALUES ($1) ON CONFLICT (clinic_id) DO NOTHING', [clinicId])
  const values = [clinicId]
  const assignments = entries.map(([key, value], index) => {
    values.push(key === 'working_hours' ? JSON.stringify(workingHours(value)) : value === '' ? null : Number(value))
    return `${key} = $${index + 2}`
  })
  await db.query(`UPDATE clinic_settings SET ${assignments.join(', ')} WHERE clinic_id = $1`, values)
  return { ok: true }
}

export async function consumeInventory(user, itemId, body) {
  const amount = Number(body.quantity)
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Quantity must be a positive whole number')
  const ids = clinicIds(user, body.clinicId)
  return tx(async (c) => {
    const { rows: [item] } = await c.query(`UPDATE inventory_items SET quantity_in_stock = quantity_in_stock - $1, updated_at = now()
      WHERE item_id = $2 AND clinic_id = ANY($3::text[]) AND is_active AND quantity_in_stock >= $1
      RETURNING item_id, name, clinic_id, quantity_in_stock`, [amount, itemId, ids])
    if (!item) throw new ApiError(400, 'Item not found or insufficient stock')
    const id = await nextId(c, 'inventory_consumptions', 'CONS-', 6)
    await c.query(`INSERT INTO inventory_consumptions
      (consumption_id, item_id, item_name, quantity, remaining_after, taken_by, taken_by_name, clinic_id, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, itemId, item.name, amount, item.quantity_in_stock, user.id, user.name, item.clinic_id, clean(body.notes) || null])
    return { item, consumptionId: id }
  })
}

export async function createInventory(user, body) {
  assertClinic(user, body.clinicId)
  const name = clean(body.name), category = clean(body.category), unit = clean(body.unit)
  const { reorder, price } = inventoryDefaults(body)
  if (!name || !category || !unit || name.length > 200) throw new ApiError(400, 'Name, category and unit are required')
  return tx(async (c) => {
    if (body.vendorId && !(await c.query('SELECT 1 FROM vendors WHERE vendor_id=$1 AND is_active', [body.vendorId])).rowCount)
      throw new ApiError(400, 'Vendor not found')
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['inventory:' + body.clinicId + ':' + name.toLowerCase()])
    const existing = await c.query('SELECT item_id,unit_price,is_active FROM inventory_items WHERE clinic_id = $1 AND lower(name) = lower($2)', [body.clinicId, name])
    if (existing.rowCount) {
      if (!existing.rows[0].is_active) throw new ApiError(409, 'This inventory item is inactive. Reactivate it in Inventory first.')
      return { itemId: existing.rows[0].item_id, unitPrice: Number(existing.rows[0].unit_price || 0), existing: true }
    }
    const id = await nextId(c, 'inventory_items', 'ITM-', 4)
    await c.query(`INSERT INTO inventory_items (item_id, name, category, unit, quantity_in_stock, unit_price, reorder_level, vendor_id, clinic_id, is_active, created_by)
      VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8,true,$9)`, [id, name, category, unit, price, reorder, clean(body.vendorId), body.clinicId, user.id])
    return { itemId: id, unitPrice: price, existing: false }
  })
}

export async function createVendor(user, body) {
  const name = clean(body.name)
  if (!name || name.length > 200) throw new ApiError(400, 'Vendor name is required')
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['vendor:' + name.toLowerCase()])
    const existing = await c.query('SELECT vendor_id FROM vendors WHERE lower(name) = lower($1)', [name])
    if (existing.rowCount) throw new ApiError(409, 'A vendor with this name already exists')
    const id = await nextId(c, 'vendors', 'VND-', 4)
    await c.query(`INSERT INTO vendors (vendor_id, name, address, phone, email, contact_person, clinic_id, is_active, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,'shared',true,$7)`,
    [id, name, clean(body.address) || null, clean(body.phone) || null, clean(body.email) || null, clean(body.contactPerson) || null, user.id])
    return { vendorId: id }
  })
}

export async function updateInventory(user, id, body) {
  const name = clean(body.name), category = clean(body.category), unit = clean(body.unit)
  const reorder = Number(body.reorderLevel), price = Number(body.unitPrice)
  if (!name || !category || !unit || name.length > 200 || !Number.isSafeInteger(reorder) || reorder < 0 ||
    !Number.isFinite(price) || price < 0) throw new ApiError(400, 'Invalid inventory details')
  return tx(async (c) => {
    const { rows: [item] } = await c.query('SELECT clinic_id FROM inventory_items WHERE item_id=$1 FOR UPDATE', [id])
    if (!item) throw new ApiError(404, 'Item not found')
    assertClinic(user, item.clinic_id)
    if (body.vendorId && !(await c.query('SELECT 1 FROM vendors WHERE vendor_id=$1', [body.vendorId])).rowCount) throw new ApiError(400, 'Vendor not found')
    await c.query(`UPDATE inventory_items SET name=$2,category=$3,unit=$4,reorder_level=$5,unit_price=$6,
      vendor_id=$7,is_active=$8,updated_at=now() WHERE item_id=$1`,
    [id,name,category,unit,reorder,price,body.vendorId || null,body.isActive !== false])
    return { ok: true }
  })
}

export async function updateVendor(user, id, body) {
  const name = clean(body.name)
  if (!name || name.length > 200) throw new ApiError(400, 'Vendor name is required')
  const result = await db.query(`UPDATE vendors SET name=$2,contact_person=$3,phone=$4,email=$5,address=$6,is_active=$7
    WHERE vendor_id=$1 RETURNING vendor_id`, [id,name,clean(body.contactPerson) || null,clean(body.phone) || null,
    clean(body.email) || null,clean(body.address) || null,body.isActive !== false])
  if (!result.rowCount) throw new ApiError(404, 'Vendor not found')
  return { ok: true }
}

export function publicPurchase(purchase) {
  const { total_amount, amount_paid, balance_due, payment_status, ...safe } = purchase
  return { ...safe, line_items: (safe.line_items || []).map(({ unitPrice, totalPrice, unit_price, total_price, ...line }) => line) }
}

export async function purchases(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const financials = ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)
  const { sql, params } = purchaseSearchQuery(ids, query, financials)
  const { rows } = await db.query(sql, params)
  const hasMore = query.page != null && rows.length > 100
  const records = hasMore ? rows.slice(0, 100) : rows
  return { purchases: financials ? records : records.map(publicPurchase), hasMore }
}

export async function purchaseSuggestions(user, query) {
  const ids = clinicIds(user, query.clinicId)
  const q = String(query.q || '').trim().slice(0, 100).toLowerCase()
  if (q.length < 2) return { vendors: [], products: [], purchases: [] }
  const [vendors, products, matches] = await Promise.all([
    db.query(`SELECT vendor_id, name FROM vendors WHERE is_active AND (clinic_id='shared' OR clinic_id=ANY($1::text[]))
      AND strpos(lower(name),$2)>0 ORDER BY name LIMIT 5`, [ids, q]),
    db.query(`SELECT COALESCE(line->>'itemName',line->>'item_name') AS name, count(*) AS count
      FROM purchases p CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.line_items,'[]'::jsonb)) line
      WHERE p.clinic_id=ANY($1::text[]) AND strpos(lower(COALESCE(line->>'itemName',line->>'item_name','')),$2)>0
      GROUP BY 1 ORDER BY count DESC, name LIMIT 5`, [ids, q]),
    db.query(`SELECT purchase_id,purchase_number,vendor_name FROM purchases WHERE clinic_id=ANY($1::text[])
      AND strpos(lower(concat_ws(' ',purchase_number,vendor_name,invoice_number)),$2)>0
      ORDER BY purchase_date DESC LIMIT 5`, [ids, q]),
  ])
  return { vendors: vendors.rows.map((v) => ({ vendorId: v.vendor_id, name: v.name })),
    products: products.rows.map((p) => ({ itemName: p.name, purchaseCount: Number(p.count) })),
    purchases: matches.rows.map((p) => ({ purchaseId: p.purchase_id, purchaseNumber: p.purchase_number, vendorName: p.vendor_name })) }
}

export async function createPurchase(user, body) {
  assertClinic(user, body.clinicId)
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
  const lines = Array.isArray(body.lines) ? body.lines : []
  if (!body.vendorId || !lines.length || lines.length > 100) throw new ApiError(400, 'Select a vendor and items')
  const paid = Number(body.amountPaid || 0)
  if (!Number.isFinite(paid) || paid < 0 || Math.abs(paid * 100 - Math.round(paid * 100)) > 0.000001 ||
    (paid > 0 && !PURCHASE_PAYMENT_MODES.includes(body.paymentMode))) throw new ApiError(400, 'Enter a valid payment and payment mode')
  return tx(async (c) => {
    const vendor = await c.query('SELECT name FROM vendors WHERE vendor_id = $1 AND is_active', [body.vendorId])
    if (!vendor.rowCount) throw new ApiError(400, 'Vendor not found')
    const items = []
    for (const line of lines) {
      const qty = Number(line.quantity), price = Number(line.unitPrice)
      if (!Number.isSafeInteger(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) throw new ApiError(400, 'Invalid item quantity or price')
      const { rows: [item] } = await c.query('SELECT item_id, name, category, unit FROM inventory_items WHERE item_id = $1 AND clinic_id = $2 AND is_active', [line.itemId, body.clinicId])
      if (!item) throw new ApiError(400, 'Inventory item not found in selected clinic')
      items.push({ itemId: item.item_id, itemName: item.name, category: item.category, unit: item.unit, quantity: qty, unitPrice: price, totalPrice: Math.round(qty * price * 100) / 100 })
    }
    const lineTotal = Math.round(items.reduce((s, l) => s + l.totalPrice, 0) * 100) / 100
    const total = purchaseTotal(lineTotal, body.fullAmount)
    if (paid > total) throw new ApiError(400, 'Payment exceeds purchase total')
    const date = body.purchaseDate ? new Date(purchasePaymentDate(body.purchaseDate)) : new Date()
    if (Number.isNaN(date.getTime())) throw new ApiError(400, 'Invalid purchase date')
    const id = await nextId(c, 'purchases', 'PUR-', 5)
    const status = paid === 0 ? 'UNPAID' : paid >= total ? 'PAID' : 'PARTIALLY_PAID'
    await c.query(`INSERT INTO purchases (purchase_id, purchase_number, vendor_id, vendor_name, clinic_id, purchase_date,
      invoice_number, line_items, total_amount, amount_paid, balance_due, payment_status, notes, created_by)
      VALUES ($1,$1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13)`,
    [id, body.vendorId, vendor.rows[0].name, body.clinicId, date, clean(body.invoiceNumber) || null, JSON.stringify(items), total, paid, total - paid, status, clean(body.notes) || null, user.id])
    if (paid > 0) {
      const paymentId = await nextId(c, 'purchase_payments', 'PPAY-', 5)
      await c.query(`INSERT INTO purchase_payments (payment_id, purchase_id, vendor_id, clinic_id, amount, payment_date, mode, reference, notes, recorded_by, recorded_by_name)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [paymentId, id, body.vendorId, body.clinicId, paid, date, clean(body.paymentMode), clean(body.paymentReference) || null, clean(body.notes) || null, user.id, user.name])
    }
    return { purchaseId: id }
  })
}

export async function payPurchase(user, purchaseId, body) {
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
    !PURCHASE_PAYMENT_MODES.includes(body.mode)) throw new ApiError(400, 'Invalid amount or payment mode')
  const paymentDate = purchasePaymentDate(body.paymentDate)
  return tx(async (c) => {
    const { rows: [purchase] } = await c.query('SELECT * FROM purchases WHERE purchase_id=$1 FOR UPDATE', [purchaseId])
    if (!purchase) throw new ApiError(404, 'Purchase not found')
    assertClinic(user, purchase.clinic_id)
    const paid = Math.round((Number(purchase.amount_paid) + amount) * 100) / 100
    const total = Number(purchase.total_amount)
    if (paid > total) throw new ApiError(400, 'Payment exceeds outstanding balance')
    const id = await nextId(c, 'purchase_payments', 'PPAY-', 5)
    await c.query(`INSERT INTO purchase_payments (payment_id,purchase_id,vendor_id,clinic_id,amount,payment_date,mode,reference,notes,recorded_by,recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,coalesce($6::timestamptz,now()),$7,$8,$9,$10,$11)`,
    [id, purchaseId, purchase.vendor_id, purchase.clinic_id, amount, paymentDate, body.mode, clean(body.reference), clean(body.notes), user.id, user.name])
    await c.query('UPDATE purchases SET amount_paid=$2,balance_due=$3,payment_status=$4,updated_at=now() WHERE purchase_id=$1',
      [purchaseId, paid, Math.round((total - paid) * 100) / 100, paid >= total ? 'PAID' : 'PARTIALLY_PAID'])
    return { paymentId: id }
  })
}

export async function purchaseDetail(user, id) {
  const { rows: [purchase] } = await db.query('SELECT * FROM purchases WHERE purchase_id=$1', [id])
  if (!purchase) throw new ApiError(404, 'Purchase not found')
  assertClinic(user, purchase.clinic_id)
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) {
    return { purchase: publicPurchase(purchase), payments: [] }
  }
  const { rows: payments } = await db.query('SELECT * FROM purchase_payments WHERE purchase_id=$1 ORDER BY payment_date DESC', [id])
  return { purchase, payments }
}

export async function payroll(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const { month, year, start, end, custom } = payrollPeriod(query)
  if (custom && user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Custom payroll ranges require super admin access')
  const suffix = custom ? start + '_' + end : year + '_' + String(month).padStart(2, '0')
  const { rows } = await db.query(`SELECT * FROM monthly_payroll WHERE clinic_id = ANY($1::text[])
    AND payroll_id = user_id || '_' || clinic_id || '_' || $2::text
    AND ($3::boolean OR user_id = $4) ORDER BY user_name`,
  [ids, suffix, user.role === 'SUPER_ADMIN', user.id])
  return { records: rows }
}

export async function createPlanProcedure(user, body) {
  assertClinic(user, body.clinicId)
  const name = clean(body.name), cost = Number(body.defaultCost || 0)
  if (!name || name.length > 120 || !Number.isFinite(cost) || cost < 0 || cost > 10000000 ||
    Math.abs(cost * 100 - Math.round(cost * 100)) > 0.000001) throw new ApiError(400, 'Enter a valid procedure name and cost')
  const id = 'proc_' + randomUUID()
  const { rows: [procedure] } = await db.query(`INSERT INTO procedures_catalog (id,name,default_cost,clinic_id,is_active)
    VALUES ($1,$2,$3,$4,true) RETURNING id,name,default_cost`, [id, name, cost, body.clinicId])
  return { procedure: { id: procedure.id, name: procedure.name, defaultCost: Number(procedure.default_cost) } }
}

export async function saveTreatmentPlan(user, body, planId = null) {
  assertClinic(user, body.clinicId)
  if ((clean(body.title) || '').length > 200 || (clean(body.notes) || '').length > 5000)
    throw new ApiError(400, 'Plan title or notes exceed the allowed length')
  if (!body.patientId || !['DRAFT', 'ACTIVE', 'COMPLETED', 'PAUSED'].includes(body.status || 'DRAFT')) throw new ApiError(400, 'Invalid patient or plan status')
  const lines = Array.isArray(body.procedures) ? body.procedures : []
  if (lines.length > 100) throw new ApiError(400, 'Too many procedures')
  return tx(async (c) => {
    if (!(await c.query('SELECT 1 FROM patients WHERE patient_id = $1', [body.patientId])).rowCount) throw new ApiError(404, 'Patient not found')
    let previous = [], protectedIndices = new Set()
    if (planId) {
      const { rows: [existing] } = await c.query('SELECT procedures FROM treatment_plans WHERE plan_id=$1 AND patient_id=$2 AND clinic_id=$3 FOR UPDATE', [planId, body.patientId, body.clinicId])
      if (!existing) throw new ApiError(404, 'Treatment plan not found')
      previous = existing.procedures || []
      const { rows: invoices } = await c.query('SELECT procedures FROM invoices WHERE plan_id=$1', [planId])
      protectedIndices = protectedPlanIndices(previous, invoices.map((invoice) => ({
        indices: (invoice.procedures || []).length && (invoice.procedures || []).every((p) => Number.isInteger(p.planIndex))
          ? invoice.procedures.map((p) => p.planIndex) : null,
      })))
      const prefix = requiredPlanPrefix(protectedIndices)
      if (lines.length < prefix || previous.slice(0, prefix).some((_, i) => lines[i]?.planIndex !== i))
        throw new ApiError(409, 'Existing procedure positions must be preserved after billing or progress')
    }
    const procedures = []
    for (const [index, line] of lines.entries()) {
      if (protectedIndices.has(index)) {
        procedures.push(previous[index])
        continue
      }
      const { rows: [catalog] } = await c.query('SELECT id, name, default_cost FROM procedures_catalog WHERE id = $1 AND (clinic_id = $2 OR clinic_id IS NULL)', [line.procedureId, body.clinicId])
      const custom = typeof line.procedureId === 'string' && line.procedureId.startsWith('custom-')
      // Older desktop plans can reference procedures no longer present in the catalog.
      const original = Number.isInteger(line.planIndex) ? previous[line.planIndex] : null
      const legacy = original && (original.procedureId || null) === (line.procedureId || null)
      const name = clean(line.procedureName || line.name) || catalog?.name
      const qty = Number(line.qty), cost = Number(line.unitCost), discount = Number(line.discount || 0)
      if ((!catalog && !custom && !legacy) || !name || name.length > 200 || !Number.isSafeInteger(qty) || qty < 1 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(discount) || discount < 0 || discount > qty * cost) throw new ApiError(400, 'Invalid procedure, quantity or cost')
      const cents = (n) => Math.round(n * 100)
      if (Math.abs(cost * 100 - cents(cost)) > 0.000001 || Math.abs(discount * 100 - cents(discount)) > 0.000001 || qty * cents(cost) > 9999999999) throw new ApiError(400, 'Invalid currency amount')
      const teeth = Array.isArray(line.toothNumbers) ? line.toothNumbers.map(Number) : null
      const validTooth = (n) => Number.isInteger(n) && (([1, 2, 3, 4].includes(Math.floor(n / 10)) && n % 10 >= 1 && n % 10 <= 8) || ([5, 6, 7, 8].includes(Math.floor(n / 10)) && n % 10 >= 1 && n % 10 <= 5))
      if (teeth?.some((n) => !validTooth(n)) || (teeth && new Set(teeth).size !== teeth.length)) throw new ApiError(400, 'Invalid tooth number')
      const status = planId && protectedIndices.size ? 'PENDING' : ['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(line.status) ? line.status : 'PENDING'
      procedures.push({ procedureId: catalog?.id || line.procedureId || 'custom-' + randomUUID(), procedureName: name, qty, unitCost: cost, discount,
        total: (qty * cents(cost) - cents(discount)) / 100, toothNumbers: teeth,
        isFullMouth: Boolean(line.isFullMouth), isMultiplyCost: Boolean(line.isMultiplyCost),
        notes: clean(line.notes), status, completedAt: status === 'COMPLETED' ? new Date().toISOString() : null,
        completedByName: status === 'COMPLETED' ? user.name : null })
    }
    const costCents = procedures.reduce((s, p) => s + p.qty * Math.round(p.unitCost * 100), 0)
    const discountCents = procedures.reduce((s, p) => s + Math.round(p.discount * 100), 0)
    if (costCents > 9999999999) throw new ApiError(400, 'Treatment plan total is too large')
    const cost = costCents / 100, discount = discountCents / 100
    const planStatus = planStatusFor(procedures, body.status || 'DRAFT')
    const values = [body.patientId, body.clinicId, clean(body.title), planStatus, JSON.stringify(procedures), cost, discount, cost - discount, clean(body.notes), user.id]
    if (planId) {
      const result = await c.query(`UPDATE treatment_plans SET title=$3, status=$4, procedures=$5::jsonb,
        total_cost=$6, total_discount=$7, grand_total=$8, notes=$9, updated_by=$10, updated_at=now()
        WHERE patient_id=$1 AND clinic_id=$2 AND plan_id=$11 RETURNING plan_id`, [...values, planId])
      if (!result.rowCount) throw new ApiError(404, 'Treatment plan not found')
    } else {
      planId = await nextId(c, 'treatment_plans', 'PLAN-', 5)
      await c.query(`INSERT INTO treatment_plans (patient_id, clinic_id, title, status, procedures, total_cost,
        total_discount, grand_total, notes, created_by, updated_by, plan_id)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$10,$11)`, [...values, planId])
    }
    return { planId }
  })
}

export async function updatePlanDetails(user, planId, body) {
  const title = clean(body.title), notes = clean(body.notes)
  if ((title || '').length > 200 || (notes || '').length > 5000 || !['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'].includes(body.status))
    throw new ApiError(400, 'Invalid plan details')
  return tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT clinic_id,procedures FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    planStatusFor(plan.procedures || [], body.status)
    await c.query('UPDATE treatment_plans SET title=$2,notes=$3,status=$4,updated_by=$5,updated_at=now() WHERE plan_id=$1',
      [planId, title, notes, body.status, user.id])
    return { ok: true }
  })
}

export async function updateProcedureStatus(user, planId, body) {
  if (!['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(body.status)) throw new ApiError(400, 'Invalid procedure status')
  return tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT clinic_id,procedures,status FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    const line = (plan.procedures || [])[body.index]
    if (!line || !Number.isInteger(body.index)) throw new ApiError(400, 'Procedure not found')
    const order = ['PENDING', 'IN_PROGRESS', 'COMPLETED']
    if (order.indexOf(body.status) <= order.indexOf(line.status || 'PENDING')) throw new ApiError(409, 'Procedure can only move forward')
    if (body.payment) {
      if (body.status !== 'COMPLETED') throw new ApiError(400, 'Payment requires a completed procedure')
      const amount = Number(body.payment.amount)
      if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
        !['CASH','GPAY','PAYTM','DEBIT_CARD','CREDIT_CARD','OTHER'].includes(body.payment.mode))
        throw new ApiError(400, 'Invalid payment')
      const invoices = (await c.query('SELECT procedures FROM invoices WHERE plan_id=$1', [planId])).rows
      if (invoicedPlanIndices(plan.procedures || [], invoices).has(body.index))
        throw new ApiError(409, 'Record payment against the generated invoice')
      const procedures = applyPlanPayment(plan.procedures, amount, [body.index])
      const { rows: [patient] } = await c.query('SELECT patient_id,name FROM patients WHERE patient_id=(SELECT patient_id FROM treatment_plans WHERE plan_id=$1)', [planId])
      if (!patient) throw new ApiError(404, 'Patient not found')
      const paymentId = await nextId(c, 'patient_payments', 'PAY-', 5)
      await c.query(`INSERT INTO patient_payments (payment_id,patient_id,patient_name,clinic_id,amount,mode,date,notes,recorded_by,recorded_by_name)
        VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9)`,
      [paymentId, patient.patient_id, patient.name, plan.clinic_id, amount, body.payment.mode, 'Treatment plan ' + planId, user.id, user.name])
      // applyPlanPayment updates the selected procedure in the locked plan.
      plan.procedures = procedures
    }
    line.status = body.status
    line.completedAt = body.status === 'COMPLETED' ? new Date().toISOString() : null
    line.completedByName = body.status === 'COMPLETED' ? user.name : null
    const status = planStatusFor(plan.procedures, undefined, plan.status, false)
    await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,status=$4,updated_at=now() WHERE plan_id=$1', [planId, JSON.stringify(plan.procedures), user.id, status])
    return { ok: true }
  })
}

export async function invoiceFromPlan(user, planId, body = {}) {
  return tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT * FROM treatment_plans WHERE plan_id = $1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    const all = plan.procedures || []
    const existing = (await c.query('SELECT procedures FROM invoices WHERE plan_id=$1', [planId])).rows
    const assigned = invoicedPlanIndices(all, existing)
    const indices = Array.isArray(body.indices) && body.indices.length ? [...new Set(body.indices)] : all.map((_, i) => i).filter((i) => !assigned.has(i))
    if (!indices.length || indices.some((i) => !Number.isInteger(i) || !all[i] || assigned.has(i))) throw new ApiError(409, 'Select procedures without an existing invoice')
    const procedures = indices.map((i) => ({ ...all[i], planIndex: i }))
    const { rows: [patient] } = await c.query('SELECT name FROM patients WHERE patient_id = $1', [plan.patient_id])
    if (!patient) throw new ApiError(404, 'Patient not found')
    const id = await nextId(c, 'invoices', 'INV-', 5)
    const paid = procedures.reduce((s, p) => s + Number(p.amountPaid || 0), 0)
    const subtotal = procedures.reduce((s, p) => s + Number(p.qty) * Number(p.unitCost), 0)
    const discount = procedures.reduce((s, p) => s + Number(p.discount || 0), 0)
    const total = Math.round((subtotal - discount) * 100) / 100
    const status = paid >= total && total > 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID'
    await c.query(`INSERT INTO invoices (invoice_id, invoice_number, patient_id, patient_name, clinic_id, plan_id,
      procedures, subtotal, total_discount, grand_total, amount_paid, payment_status, created_by)
      VALUES ($1,$1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12)`,
    [id, plan.patient_id, patient.name, plan.clinic_id, planId, JSON.stringify(procedures), subtotal, discount, total, paid, status, user.id])
    return { invoiceId: id }
  })
}

export async function recordInvoicePayment(user, invoiceId, body) {
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
    !['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER'].includes(body.mode)) throw new ApiError(400, 'Enter a valid amount and payment mode')
  const result = await tx(async (c) => {
    const { rows: [link] } = await c.query('SELECT plan_id FROM invoices WHERE invoice_id=$1', [invoiceId])
    if (link?.plan_id) await c.query('SELECT plan_id FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [link.plan_id])
    const { rows: [invoice] } = await c.query('SELECT * FROM invoices WHERE invoice_id = $1 FOR UPDATE', [invoiceId])
    if (!invoice) throw new ApiError(404, 'Invoice not found')
    assertClinic(user, invoice.clinic_id)
    const { paid, applied, credit, status } = invoicePaymentTotals(invoice.grand_total, invoice.amount_paid, amount, body.allowCredit)
    const paymentId = await nextId(c, 'patient_payments', 'PAY-', 5)
    await c.query(`INSERT INTO patient_payments (payment_id, patient_id, patient_name, clinic_id, amount, mode, date, notes, recorded_by, recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9)`,
    [paymentId, invoice.patient_id, invoice.patient_name, invoice.clinic_id, amount, body.mode, 'Invoice ' + invoiceId + (clean(body.notes) ? ' · ' + clean(body.notes) : ''), user.id, user.name])
    await c.query(`INSERT INTO invoice_payments (payment_id,invoice_id,patient_id,amount,date,recorded_by,recorded_by_name,notes)
      VALUES ($1,$2,$3,$4,now(),$5,$6,$7)`,
    ['INVPAY-' + randomUUID(), invoiceId, invoice.patient_id, amount, user.id, user.name, clean(body.notes) || null])
    await c.query('UPDATE invoices SET amount_paid = $2, payment_status = $3, updated_at = now() WHERE invoice_id = $1',
    [invoiceId, paid, status])
    // Match the reference invoice ledger totals, preserving excess as patient credit.
    await c.query(`UPDATE patients SET total_paid=COALESCE(total_paid,0)+$2,
      total_due=GREATEST(COALESCE(total_due,0)-$3,0), advance_balance=COALESCE(advance_balance,0)+$4,
      updated_at=now() WHERE patient_id=$1`, [invoice.patient_id, amount, applied, credit])
    if (invoice.plan_id && applied > 0) {
      const { rows: [plan] } = await c.query('SELECT procedures FROM treatment_plans WHERE plan_id=$1', [invoice.plan_id])
      if (plan) {
        const indices = invoicePlanIndices(plan.procedures || [], invoice.procedures)
        const procedures = applyPlanPayment(plan.procedures || [], applied, indices)
        await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1',
          [invoice.plan_id, JSON.stringify(procedures), user.id])
      }
    }
    return { paymentId, clinicId: invoice.clinic_id, patientId: invoice.patient_id }
  })
  await logActivity({ clinicId: result.clinicId, type: 'PAYMENT_RECORDED', message: 'Invoice payment recorded', user,
    entityType: 'payment', entityId: result.paymentId, metadata: { patientId: result.patientId } })
  return { paymentId: result.paymentId }
}

export function applyPlanPayment(procedures, amount, indices = null) {
  const targets = Array.isArray(indices) && indices.length ? [...new Set(indices)] : procedures.map((_, i) => i)
  if (targets.some((i) => !Number.isInteger(i) || !procedures[i])) throw new ApiError(400, 'Invalid procedure selection')
  let remaining = Math.round(amount * 100)
  for (const i of targets) {
    const p = procedures[i], paid = Math.round(Number(p.amountPaid || 0) * 100)
    const due = Math.max(0, Math.round(Number(p.total || 0) * 100) - paid)
    const applied = Math.min(due, remaining)
    p.amountPaid = (paid + applied) / 100
    remaining -= applied
  }
  if (remaining) throw new ApiError(400, 'Payment exceeds selected procedure balance')
  return procedures
}

export function reversePlanPayment(procedures, amount, indices) {
  const targets = [...new Set(indices || [])]
  if (!targets.length || targets.some((i) => !Number.isInteger(i) || !procedures[i])) throw new ApiError(400, 'Invalid procedure selection')
  const result = procedures.map((line) => ({ ...line }))
  let remaining = Math.round(amount * 100)
  for (const i of targets.reverse()) {
    const paid = Math.round(Number(result[i].amountPaid || 0) * 100)
    const reversed = Math.min(paid, remaining)
    result[i].amountPaid = (paid - reversed) / 100
    remaining -= reversed
  }
  if (remaining) throw new ApiError(409, 'Linked plan payment history cannot cover this correction')
  return result
}

export async function correctInvoicePayment(user, invoiceId, body) {
  const reason = clean(body.reason)
  if (!reason || reason.length > 500 || body.amountPaid == null || body.expectedPaid == null) throw new ApiError(400, 'Enter the corrected amount and reason')
  const result = await tx(async (c) => {
    const { rows: [link] } = await c.query('SELECT plan_id FROM invoices WHERE invoice_id=$1', [invoiceId])
    if (link?.plan_id) await c.query('SELECT plan_id FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [link.plan_id])
    const { rows: [invoice] } = await c.query('SELECT * FROM invoices WHERE invoice_id=$1 FOR UPDATE', [invoiceId])
    if (!invoice) throw new ApiError(404, 'Invoice not found')
    assertClinic(user, invoice.clinic_id)
    if (Number(body.expectedPaid) !== Number(invoice.amount_paid)) throw new ApiError(409, 'Invoice payment changed. Reload before correcting it.')
    const { paid, reversed, applied, credit, status } = invoicePaymentReversal(invoice.grand_total, invoice.amount_paid, body.amountPaid)
    if (invoice.plan_id && applied > 0) {
      const { rows: [plan] } = await c.query('SELECT procedures FROM treatment_plans WHERE plan_id=$1', [invoice.plan_id])
      if (!plan) throw new ApiError(409, 'Linked treatment plan is missing')
      const indices = invoicePlanIndices(plan.procedures || [], invoice.procedures)
      const procedures = reversePlanPayment(plan.procedures || [], applied, indices)
      await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1',
        [invoice.plan_id, JSON.stringify(procedures), user.id])
    }
    const paymentId = await nextId(c, 'patient_payments', 'PAY-', 5)
    const notes = `Invoice ${invoiceId} correction · ${reason}`
    await c.query(`INSERT INTO patient_payments (payment_id,patient_id,patient_name,clinic_id,amount,mode,date,notes,recorded_by,recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,'OTHER',now(),$6,$7,$8)`, [paymentId, invoice.patient_id, invoice.patient_name, invoice.clinic_id, -reversed, notes, user.id, user.name])
    await c.query(`INSERT INTO invoice_payments (payment_id,invoice_id,patient_id,amount,date,recorded_by,recorded_by_name,notes)
      VALUES ($1,$2,$3,$4,now(),$5,$6,$7)`, ['INVPAY-' + randomUUID(), invoiceId, invoice.patient_id, -reversed, user.id, user.name, notes])
    await c.query('UPDATE invoices SET amount_paid=$2,payment_status=$3,updated_at=now() WHERE invoice_id=$1', [invoiceId, paid, status])
    const patientUpdate = await c.query(`UPDATE patients SET total_paid=GREATEST(COALESCE(total_paid,0)-$2,0), total_due=COALESCE(total_due,0)+$3,
      advance_balance=COALESCE(advance_balance,0)-$4,updated_at=now() WHERE patient_id=$1 AND COALESCE(advance_balance,0)>=$4`, [invoice.patient_id, reversed, applied, credit])
    if (!patientUpdate.rowCount) throw new ApiError(409, 'Patient credit has already been used or the patient is missing')
    return { paymentId, clinicId: invoice.clinic_id, patientId: invoice.patient_id }
  })
  await logActivity({ clinicId: result.clinicId, type: 'PAYMENT_RECORDED', message: 'Invoice payment corrected', user,
    entityType: 'payment', entityId: result.paymentId, metadata: { patientId: result.patientId } })
  return { paymentId: result.paymentId }
}

export async function recordPlanPayment(user, planId, body) {
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
    !['CASH','GPAY','PAYTM','DEBIT_CARD','CREDIT_CARD','OTHER'].includes(body.mode)) throw new ApiError(400, 'Invalid payment')
  const result = await tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT * FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    const invoices = (await c.query('SELECT procedures FROM invoices WHERE plan_id=$1', [planId])).rows
    const lines = plan.procedures || []
    const assigned = invoicedPlanIndices(lines, invoices)
    const available = lines.map((_, i) => i).filter((i) => !assigned.has(i))
    const indices = Array.isArray(body.indices) && body.indices.length ? body.indices : available
    if (!indices.length || indices.some((i) => !available.includes(i))) throw new ApiError(409, 'Record payment against the generated invoice')
    const procedures = applyPlanPayment(lines, amount, indices)
    const { rows: [patient] } = await c.query('SELECT name FROM patients WHERE patient_id=$1', [plan.patient_id])
    if (!patient) throw new ApiError(404, 'Patient not found')
    const id = await nextId(c, 'patient_payments', 'PAY-', 5)
    await c.query(`INSERT INTO patient_payments (payment_id,patient_id,patient_name,clinic_id,amount,mode,date,notes,recorded_by,recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9)`,
    [id, plan.patient_id, patient.name, plan.clinic_id, amount, body.mode, 'Treatment plan ' + planId, user.id, user.name])
    await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1', [planId, JSON.stringify(procedures), user.id])
    return { paymentId: id, clinicId: plan.clinic_id, patientId: plan.patient_id }
  })
  await logActivity({ clinicId: result.clinicId, type: 'PAYMENT_RECORDED', message: 'Treatment plan payment recorded', user,
    entityType: 'payment', entityId: result.paymentId, metadata: { patientId: result.patientId } })
  return { paymentId: result.paymentId }
}
