import { randomUUID } from 'node:crypto'
import { db, tx } from './db.js'
import { ApiError, clean } from './util.js'
import { assertClinic, istDate, nextId } from './clinic.js'
import { CLINICS } from './roles.js'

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
    db.query('SELECT log_id, type, message, user_name, created_at FROM activity_logs WHERE clinic_id = ANY($1::text[]) AND date_string = $2 ORDER BY created_at DESC LIMIT 30', params),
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

export async function patientSection(patientId, section) {
  const definition = PATIENT_SECTIONS[section]
  if (!definition) throw new ApiError(404, 'Section not found')
  if (section === 'procedures') {
    const { rows } = await db.query('SELECT plan_id,title,clinic_id,procedures FROM treatment_plans WHERE patient_id=$1', [patientId])
    const records = rows.flatMap((plan) => (plan.procedures || []).filter((p) => p.status === 'COMPLETED').map((p) => ({
      ...p, plan_id: plan.plan_id, plan_title: plan.title, clinic_id: plan.clinic_id, date: p.completedAt || null,
    }))).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    return { records }
  }
  if (section === 'ledger') {
    const [invoices, payments] = await Promise.all([
      db.query('SELECT invoice_id, invoice_number, invoice_date AS date, clinic_id, grand_total, amount_paid FROM invoices WHERE patient_id = $1', [patientId]),
      db.query('SELECT payment_id, date, clinic_id, amount FROM patient_payments WHERE patient_id = $1', [patientId]),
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
  const result = await db.query(`SELECT * FROM ${table} WHERE patient_id = $1 ORDER BY ${date} DESC NULLS LAST LIMIT 200`, [patientId])
  return { records: section === 'vitals' ? result.rows.filter((r) => Object.values(r.vital_signs || {}).some((v) => v != null && v !== '')) : result.rows }
}

export async function patientTimeline(patientId) {
  const sources = [
    ['Visit', 'visits', 'visit_id', 'visit_date'],
    ['Clinical note', 'clinical_notes', 'note_id', 'date'],
    ['Prescription', 'prescriptions', 'prescription_id', 'date'],
    ['Treatment plan', 'treatment_plans', 'plan_id', 'created_at'],
    ['Invoice', 'invoices', 'invoice_id', 'invoice_date'],
    ['File', 'patient_files', 'file_id', 'created_at'],
  ]
  const results = await Promise.all(sources.map(async ([kind, table, id, date]) => {
    const { rows } = await db.query(`SELECT ${id} AS id, ${date} AS date, clinic_id FROM ${table} WHERE patient_id = $1 ORDER BY ${date} DESC NULLS LAST LIMIT 100`, [patientId])
    return rows.map((row) => ({ ...row, kind }))
  }))
  return { records: results.flat().sort((a, b) => new Date(b.date) - new Date(a.date)) }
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
  const byStatus = {}
  for (const row of filtered) byStatus[row.status] = (byStatus[row.status] || 0) + 1
  return { orders: filtered.slice(0, 250), labs, stats: {
    count: filtered.length, total: filtered.reduce((sum, row) => sum + row.total, 0), byStatus,
  } }
}

export async function createLabOrder(user, body) {
  assertClinic(user, body.clinicId)
  const description = clean(body.workDescription)
  if (!body.patientId || !body.labId || !description || description.length > 2000) throw new ApiError(400, 'Patient, lab and work description are required')
  return tx(async (c) => {
    const [patient, lab] = await Promise.all([
      c.query('SELECT name FROM patients WHERE patient_id = $1', [body.patientId]),
      c.query('SELECT name FROM labs WHERE lab_id = $1 AND is_active', [body.labId]),
    ])
    if (!patient.rows[0] || !lab.rows[0]) throw new ApiError(400, 'Patient or lab not found')
    const stages = (Array.isArray(body.stages) ? body.stages : []).slice(0, 30).map((stage, i) => ({
      stageId: 'stage_' + (i + 1), stageName: String(stage.stageName || '').trim().slice(0, 120),
      description: '', deadline: null, status: 'PENDING', price: null, templateId: null,
    })).filter((stage) => stage.stageName)
    if (!stages.length) throw new ApiError(400, 'Add at least one stage')
    const id = await nextId(c, 'lab_orders', 'ORD-')
    await c.query(`INSERT INTO lab_orders (order_id, lab_id, lab_name, clinic_id, patient_id, patient_name,
      ordered_by_doctor_id, ordered_by_doctor_name, order_date, work_description, work_type, shade, stages, status, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9,$10,$11,$12::jsonb,'PENDING',now(),now())`,
    [id, body.labId, lab.rows[0].name, body.clinicId, body.patientId, patient.rows[0].name, user.id, user.name,
      description, clean(body.workType) || null, clean(body.shade) || null, JSON.stringify(stages)])
    await c.query('INSERT INTO lab_billing (order_id, stage_costs, total_cost, amount_paid, payment_status, clinic_approved, payment_history) VALUES ($1, $2::jsonb, 0, 0, $3, false, $2::jsonb)', [id, '[]', 'UNPAID'])
    return { orderId: id }
  })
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
    const { rows: [lab] } = await c.query('SELECT lab_id,name FROM labs WHERE lab_id=$1 AND is_active', [body.labId])
    if (!lab) throw new ApiError(400, 'Choose an active lab')
    const old = order.stages || []
    if (lab.lab_id !== order.lab_id && old.some((s) => s.status === 'COMPLETED')) throw new ApiError(409, 'Cannot change lab after a stage is completed')
    const input = Array.isArray(body.stages) ? body.stages : []
    if (!input.length || input.length > 30) throw new ApiError(400, 'Add at least one stage')
    const seen = new Set()
    const stages = input.map((s) => {
      const name = clean(s.stageName)
      if (!name || name.length > 120) throw new ApiError(400, 'Invalid stage name')
      const existing = s.stageId ? old.find((v) => v.stageId === s.stageId) : null
      if (s.stageId && (!existing || seen.has(s.stageId))) throw new ApiError(400, 'Invalid stage')
      const stageId = existing?.stageId || 'stage_' + randomUUID()
      seen.add(stageId)
      return existing?.status === 'COMPLETED' ? existing : { ...existing, stageId, stageName: name,
        description: clean(s.description) || '', deadline: clean(s.deadline) || null, status: 'PENDING', price: existing?.price || null }
    })
    if (old.some((s) => s.status === 'COMPLETED' && !seen.has(s.stageId))) throw new ApiError(409, 'Completed stages cannot be removed')
    const status = stages.every((s) => s.status === 'COMPLETED') ? 'COMPLETED' : stages.some((s) => s.status === 'COMPLETED') ? 'IN_PROGRESS' : 'PENDING'
    await c.query(`UPDATE lab_orders SET lab_id=$2,lab_name=$3,work_description=$4,work_type=$5,shade=$6,
      stages=$7::jsonb,status=$8,updated_at=now() WHERE order_id=$1`,
    [id, lab.lab_id, lab.name, description, clean(body.workType) || null, clean(body.shade) || null, JSON.stringify(stages), status])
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
  const result = await db.query(`SELECT item_id, name, category, unit, quantity_in_stock, reorder_level, unit_price, vendor_id, clinic_id, last_purchase_date, is_active
    FROM inventory_items WHERE clinic_id = ANY($1::text[]) ORDER BY name LIMIT 250`, [ids])
  return { items: result.rows }
}

export async function vendors(user, { query }) {
  if (query.clinicId) clinicIds(user, query.clinicId)
  const result = await db.query(`SELECT vendor_id, name, contact_person, phone, email, address, clinic_id, is_active, created_at
    FROM vendors ORDER BY name`)
  return { vendors: result.rows }
}

export async function notifications(user, { query }) {
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100)
  const result = await db.query(`SELECT notif_id, type, title, message, link, clinic_id, is_read, created_at
    FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${limit}`, [user.id])
  return { notifications: result.rows }
}

export async function markNotificationRead(user, id) {
  const result = await db.query(`UPDATE notifications SET is_read = true WHERE notif_id = $1 AND user_id = $2 RETURNING notif_id`, [id, user.id])
  if (!result.rows[0]) throw new ApiError(404, 'Notification not found')
  return { ok: true }
}

const REPORTS = {
  revenue: `SELECT clinic_id, date_trunc('month', invoice_date)::date AS month, count(*)::int AS invoices,
    COALESCE(sum(grand_total),0) AS billed, COALESCE(sum(amount_paid),0) AS collected,
    COALESCE(sum(grand_total - amount_paid),0) AS outstanding
    FROM invoices WHERE clinic_id = ANY($1::text[]) GROUP BY clinic_id, date_trunc('month', invoice_date) ORDER BY month DESC LIMIT 24`,
  patients: `SELECT registered_clinic_id AS clinic_id, count(*)::int AS patients,
    count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS new_patients
    FROM patients WHERE registered_clinic_id = ANY($1::text[]) GROUP BY registered_clinic_id ORDER BY registered_clinic_id`,
  visits: `SELECT clinic_id, count(*)::int AS visits,
    count(*) FILTER (WHERE visit_date >= now() - interval '30 days')::int AS recent_visits
    FROM visits WHERE clinic_id = ANY($1::text[]) GROUP BY clinic_id ORDER BY clinic_id`,
}

export async function report(user, { query }) {
  if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Super administrator access required')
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
        FROM monthly_payroll WHERE clinic_id=ANY($1::text[]) AND month=$2 AND year=$3 ORDER BY user_name`,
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
  if (query.type === 'patient-payments' || (query.type === 'revenue' && query.startDate && query.endDate)) {
    const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
    if (!validDate(query.startDate) || !validDate(query.endDate) || query.startDate > query.endDate) throw new ApiError(400, 'Invalid report dates')
    const { rows } = await db.query(`SELECT (date AT TIME ZONE 'Asia/Kolkata')::date::text AS date,
      patient_name, amount, mode, recorded_by_name FROM patient_payments WHERE clinic_id=ANY($1::text[])
      AND (date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date ORDER BY date, payment_id`,
    [ids, query.startDate, query.endDate])
    let cents = 0
    return { type: query.type, rows: rows.map((r) => ({ ...r, running_total: (cents += Math.round(Number(r.amount) * 100)) / 100 })) }
  }
  const type = Object.prototype.hasOwnProperty.call(REPORTS, query.type) ? query.type : 'revenue'
  const result = await db.query(REPORTS[type], [ids])
  return { type, rows: result.rows }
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
    if (key === 'working_hours') continue
    const n = Number(value)
    if (value === '' || value == null || !Number.isFinite(n) || n < 0 || (positive.includes(key) && n <= 0)) throw new ApiError(400, 'Invalid value for ' + key)
  }
  await db.query('INSERT INTO clinic_settings (clinic_id) VALUES ($1) ON CONFLICT (clinic_id) DO NOTHING', [clinicId])
  const values = [clinicId]
  const assignments = entries.map(([key, value], index) => {
    values.push(key === 'working_hours' ? JSON.stringify(value) : value === '' ? null : Number(value))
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
  if (!name || !category || !unit || name.length > 200) throw new ApiError(400, 'Name, category and unit are required')
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['inventory:' + body.clinicId + ':' + name.toLowerCase()])
    const existing = await c.query('SELECT item_id FROM inventory_items WHERE clinic_id = $1 AND lower(name) = lower($2)', [body.clinicId, name])
    if (existing.rowCount) return { itemId: existing.rows[0].item_id, existing: true }
    const id = await nextId(c, 'inventory_items', 'ITM-', 4)
    await c.query(`INSERT INTO inventory_items (item_id, name, category, unit, quantity_in_stock, unit_price, clinic_id, is_active, created_by)
      VALUES ($1,$2,$3,$4,0,0,$5,true,$6)`, [id, name, category, unit, body.clinicId, user.id])
    return { itemId: id, existing: false }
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

export async function purchases(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const financials = ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)
  const { rows } = await db.query(`SELECT purchase_id, purchase_number, vendor_id, vendor_name, clinic_id, purchase_date,
    invoice_number, line_items, total_amount, amount_paid, balance_due, payment_status, notes
    FROM purchases WHERE clinic_id = ANY($1::text[]) ORDER BY purchase_date DESC LIMIT 500`, [ids])
  const filtered = rows.filter((r) => (!query.vendorId || r.vendor_id === query.vendorId) &&
    (!query.payment || r.payment_status === query.payment) &&
    (!query.search || [r.purchase_number, r.vendor_name, r.invoice_number, ...(r.line_items || []).map((l) => l.itemName)].join(' ').toLowerCase().includes(query.search.toLowerCase())))
  return { purchases: filtered.map((r) => {
    if (financials) return r
    const { total_amount, amount_paid, balance_due, payment_status, ...safe } = r
    return { ...safe, line_items: (safe.line_items || []).map(({ unitPrice, totalPrice, ...line }) => line) }
  }) }
}

export async function createPurchase(user, body) {
  assertClinic(user, body.clinicId)
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
  const lines = Array.isArray(body.lines) ? body.lines : []
  if (!body.vendorId || !lines.length || lines.length > 100) throw new ApiError(400, 'Select a vendor and items')
  const paid = Number(body.amountPaid || 0)
  if (!Number.isFinite(paid) || paid < 0 || (paid > 0 && !clean(body.paymentMode))) throw new ApiError(400, 'Enter a valid payment and payment mode')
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
    const total = Math.round(items.reduce((s, l) => s + l.totalPrice, 0) * 100) / 100
    if (paid > total) throw new ApiError(400, 'Payment exceeds purchase total')
    const date = body.purchaseDate ? new Date(body.purchaseDate) : new Date()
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
    !['CASH','GPAY','PHONEPE','PAYTM','DEBIT_CARD','CREDIT_CARD','BANK_TRANSFER','CHEQUE','OTHER'].includes(body.mode)) throw new ApiError(400, 'Invalid amount or payment mode')
  return tx(async (c) => {
    const { rows: [purchase] } = await c.query('SELECT * FROM purchases WHERE purchase_id=$1 FOR UPDATE', [purchaseId])
    if (!purchase) throw new ApiError(404, 'Purchase not found')
    assertClinic(user, purchase.clinic_id)
    const paid = Math.round((Number(purchase.amount_paid) + amount) * 100) / 100
    const total = Number(purchase.total_amount)
    if (paid > total) throw new ApiError(400, 'Payment exceeds outstanding balance')
    const id = await nextId(c, 'purchase_payments', 'PPAY-', 5)
    await c.query(`INSERT INTO purchase_payments (payment_id,purchase_id,vendor_id,clinic_id,amount,payment_date,mode,reference,notes,recorded_by,recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,now(),$6,$7,$8,$9,$10)`,
    [id, purchaseId, purchase.vendor_id, purchase.clinic_id, amount, body.mode, clean(body.reference), clean(body.notes), user.id, user.name])
    await c.query('UPDATE purchases SET amount_paid=$2,balance_due=$3,payment_status=$4,updated_at=now() WHERE purchase_id=$1',
      [purchaseId, paid, Math.round((total - paid) * 100) / 100, paid >= total ? 'PAID' : 'PARTIALLY_PAID'])
    return { paymentId: id }
  })
}

export async function purchaseDetail(user, id) {
  const { rows: [purchase] } = await db.query('SELECT * FROM purchases WHERE purchase_id=$1', [id])
  if (!purchase) throw new ApiError(404, 'Purchase not found')
  assertClinic(user, purchase.clinic_id)
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
  const { rows: payments } = await db.query('SELECT * FROM purchase_payments WHERE purchase_id=$1 ORDER BY payment_date DESC', [id])
  return { purchase, payments }
}

export async function payroll(user, { query }) {
  const ids = clinicIds(user, query.clinicId)
  const month = Number(query.month), year = Number(query.year)
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) throw new ApiError(400, 'Invalid payroll period')
  const { rows } = await db.query(`SELECT * FROM monthly_payroll WHERE clinic_id = ANY($1::text[])
    AND month = $2 AND year = $3 AND ($4::boolean OR user_id = $5) ORDER BY user_name`,
  [ids, month, year, user.role === 'SUPER_ADMIN', user.id])
  return { records: rows }
}

export async function saveTreatmentPlan(user, body, planId = null) {
  assertClinic(user, body.clinicId)
  if (!body.patientId || !['DRAFT', 'ACTIVE', 'COMPLETED', 'PAUSED'].includes(body.status || 'DRAFT')) throw new ApiError(400, 'Invalid patient or plan status')
  const lines = Array.isArray(body.procedures) ? body.procedures : []
  if (lines.length > 100) throw new ApiError(400, 'Too many procedures')
  return tx(async (c) => {
    if (!(await c.query('SELECT 1 FROM patients WHERE patient_id = $1', [body.patientId])).rowCount) throw new ApiError(404, 'Patient not found')
    if (planId) {
      const { rows: [existing] } = await c.query('SELECT procedures FROM treatment_plans WHERE plan_id=$1 AND patient_id=$2 AND clinic_id=$3 FOR UPDATE', [planId, body.patientId, body.clinicId])
      if (!existing) throw new ApiError(404, 'Treatment plan not found')
      if ((existing.procedures || []).some((p) => p.status && p.status !== 'PENDING' || Number(p.amountPaid || 0) > 0) ||
        (await c.query('SELECT 1 FROM invoices WHERE plan_id=$1', [planId])).rowCount) throw new ApiError(409, 'Plans with progress or invoices cannot be repriced')
    }
    const procedures = []
    for (const line of lines) {
      const { rows: [catalog] } = await c.query('SELECT id, name, default_cost FROM procedures_catalog WHERE id = $1 AND (clinic_id = $2 OR clinic_id IS NULL)', [line.procedureId, body.clinicId])
      const qty = Number(line.qty), cost = Number(line.unitCost), discount = Number(line.discount || 0)
      if (!catalog || !Number.isSafeInteger(qty) || qty < 1 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(discount) || discount < 0 || discount > qty * cost) throw new ApiError(400, 'Invalid procedure, quantity or cost')
      const teeth = Array.isArray(line.toothNumbers) ? line.toothNumbers.map(Number) : null
      if (teeth?.some((n) => !Number.isInteger(n) || n < 11 || n > 85)) throw new ApiError(400, 'Invalid tooth number')
      procedures.push({ procedureId: catalog.id, procedureName: catalog.name, qty, unitCost: cost, discount,
        total: Math.round((qty * cost - discount) * 100) / 100, toothNumbers: teeth,
        isFullMouth: Boolean(line.isFullMouth), isMultiplyCost: Boolean(line.isMultiplyCost),
        notes: clean(line.notes), status: 'PENDING' })
    }
    const cost = procedures.reduce((s, p) => s + p.qty * p.unitCost, 0)
    const discount = procedures.reduce((s, p) => s + p.discount, 0)
    const values = [body.patientId, body.clinicId, clean(body.title), body.status || 'DRAFT', JSON.stringify(procedures), cost, discount, cost - discount, clean(body.notes), user.id]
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

export async function updateProcedureStatus(user, planId, body) {
  if (!['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(body.status)) throw new ApiError(400, 'Invalid procedure status')
  return tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT clinic_id,procedures FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    const line = (plan.procedures || [])[body.index]
    if (!line || !Number.isInteger(body.index)) throw new ApiError(400, 'Procedure not found')
    line.status = body.status
    line.completedAt = body.status === 'COMPLETED' ? new Date().toISOString() : null
    line.completedByName = body.status === 'COMPLETED' ? user.name : null
    await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1', [planId, JSON.stringify(plan.procedures), user.id])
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
    const assigned = new Set()
    for (const invoice of existing) {
      if ((invoice.procedures || []).some((p) => !Number.isInteger(p.planIndex))) all.forEach((_, i) => assigned.add(i))
      else invoice.procedures.forEach((p) => assigned.add(p.planIndex))
    }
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
  return tx(async (c) => {
    const { rows: [link] } = await c.query('SELECT plan_id FROM invoices WHERE invoice_id=$1', [invoiceId])
    if (link?.plan_id) await c.query('SELECT plan_id FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [link.plan_id])
    const { rows: [invoice] } = await c.query('SELECT * FROM invoices WHERE invoice_id = $1 FOR UPDATE', [invoiceId])
    if (!invoice) throw new ApiError(404, 'Invoice not found')
    assertClinic(user, invoice.clinic_id)
    const total = Number(invoice.grand_total), paid = Math.round((Number(invoice.amount_paid) + amount) * 100) / 100
    if (paid > total) throw new ApiError(400, 'Payment exceeds outstanding balance')
    const paymentId = await nextId(c, 'patient_payments', 'PAY-', 5)
    await c.query(`INSERT INTO patient_payments (payment_id, patient_id, patient_name, clinic_id, amount, mode, date, notes, recorded_by, recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9)`,
    [paymentId, invoice.patient_id, invoice.patient_name, invoice.clinic_id, amount, body.mode, 'Invoice ' + invoiceId + (clean(body.notes) ? ' · ' + clean(body.notes) : ''), user.id, user.name])
    await c.query('UPDATE invoices SET amount_paid = $2, payment_status = $3, updated_at = now() WHERE invoice_id = $1',
      [invoiceId, paid, paid >= total ? 'PAID' : 'PARTIALLY_PAID'])
    if (invoice.plan_id) {
      const { rows: [plan] } = await c.query('SELECT procedures FROM treatment_plans WHERE plan_id=$1', [invoice.plan_id])
      if (plan) {
        const indices = (invoice.procedures || []).map((p, i) => Number.isInteger(p.planIndex) ? p.planIndex : i)
        const procedures = applyPlanPayment(plan.procedures || [], amount, indices)
        await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1',
          [invoice.plan_id, JSON.stringify(procedures), user.id])
      }
    }
    return { paymentId }
  })
}

function applyPlanPayment(procedures, amount, indices = null) {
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

export async function recordPlanPayment(user, planId, body) {
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
    !['CASH','GPAY','PAYTM','DEBIT_CARD','CREDIT_CARD','OTHER'].includes(body.mode)) throw new ApiError(400, 'Invalid payment')
  return tx(async (c) => {
    const { rows: [plan] } = await c.query('SELECT * FROM treatment_plans WHERE plan_id=$1 FOR UPDATE', [planId])
    if (!plan) throw new ApiError(404, 'Treatment plan not found')
    assertClinic(user, plan.clinic_id)
    if ((await c.query('SELECT 1 FROM invoices WHERE plan_id=$1', [planId])).rowCount) throw new ApiError(409, 'Record payment against the generated invoice')
    const procedures = applyPlanPayment(plan.procedures || [], amount, body.indices)
    const { rows: [patient] } = await c.query('SELECT name FROM patients WHERE patient_id=$1', [plan.patient_id])
    if (!patient) throw new ApiError(404, 'Patient not found')
    const id = await nextId(c, 'patient_payments', 'PAY-', 5)
    await c.query(`INSERT INTO patient_payments (payment_id,patient_id,patient_name,clinic_id,amount,mode,date,notes,recorded_by,recorded_by_name)
      VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9)`,
    [id, plan.patient_id, patient.name, plan.clinic_id, amount, body.mode, 'Treatment plan ' + planId, user.id, user.name])
    await c.query('UPDATE treatment_plans SET procedures=$2::jsonb,updated_by=$3,updated_at=now() WHERE plan_id=$1', [planId, JSON.stringify(procedures), user.id])
    return { paymentId: id }
  })
}
