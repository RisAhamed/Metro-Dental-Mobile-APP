import { randomUUID } from 'node:crypto'
import { db, tx } from './db.js'
import { assertClinic, nextId } from './clinic.js'
import { ApiError, clean } from './util.js'
import { labCostSummary } from './lab-stages.js'
import { labPortalSummary } from './lab-portal-summary.js'
import { CLINICS } from './roles.js'

export async function directory() {
  const { rows } = await db.query('SELECT lab_id AS id, name FROM labs WHERE is_active ORDER BY name')
  return { labs: rows }
}

async function assignedLab(c, user) {
  if (user.role !== 'LAB_TECHNICIAN') throw new ApiError(403, 'Lab technician access required')
  const { rows: [staff] } = await c.query('SELECT lab_id FROM users WHERE uid=$1 AND is_active AND role=$2', [user.id, 'LAB_TECHNICIAN'])
  if (!staff?.lab_id) throw new ApiError(403, 'No lab assigned to this account')
  return staff.lab_id
}

function portalFilters(query, labId) {
  const params = [labId], where = ['o.lab_id=$1']
  if (query.clinicId) {
    if (!CLINICS.some((c) => c.clinicId === query.clinicId)) throw new ApiError(400, 'Invalid clinic')
    params.push(query.clinicId); where.push('o.clinic_id=$' + params.length)
  }
  if (query.status) {
    if (!['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(query.status)) throw new ApiError(400, 'Invalid order status')
    params.push(query.status); where.push('o.status=$' + params.length)
  }
  if (query.payment) {
    if (!['UNPAID', 'PARTIALLY_PAID', 'PAID'].includes(query.payment)) throw new ApiError(400, 'Invalid payment status')
    params.push(query.payment); where.push('coalesce(b.payment_status,\'UNPAID\')=$' + params.length)
  }
  if (query.search?.trim()) {
    params.push('%' + query.search.trim().slice(0, 100) + '%')
    where.push('(o.order_id ILIKE $' + params.length + ' OR o.patient_name ILIKE $' + params.length + ' OR o.work_description ILIKE $' + params.length + ')')
  }
  return { params, where: where.join(' AND ') }
}

export async function portalOrders(user, query = {}) {
  const labId = await assignedLab(db, user)
  const { params, where } = portalFilters(query, labId)
  const page = Number(query.page || 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new ApiError(400, 'Invalid page')
  const from = `FROM lab_orders o LEFT JOIN lab_billing b ON b.order_id=o.order_id WHERE ${where}`
  const count = await db.query('SELECT count(*) AS total ' + from, params)
  const { rows } = await db.query(`SELECT o.*, b.total_cost, b.amount_paid AS billing_paid, b.payment_status AS billing_status,
    b.stage_costs ${from} ORDER BY o.created_at DESC,o.order_id DESC LIMIT 100 OFFSET $${params.length + 1}`, [...params, (page - 1) * 100])
  return { orders: rows, total: Number(count.rows[0].total), page }
}

export async function portalSummary(user, query = {}) {
  const labId = await assignedLab(db, user)
  const { params, where } = portalFilters(query, labId)
  const { rows } = await db.query(`SELECT o.clinic_id,o.status,o.issues,b.order_id IS NOT NULL AS has_billing,
    b.total_cost,b.amount_paid,b.payment_status FROM lab_orders o LEFT JOIN lab_billing b ON b.order_id=o.order_id WHERE ${where}`, params)
  return labPortalSummary(rows, CLINICS)
}

export async function portalOrder(user, orderId) {
  const labId = await assignedLab(db, user)
  const { rows: [order] } = await db.query(`SELECT o.*,b.total_cost,b.amount_paid AS billing_paid,
    b.payment_status AS billing_status,b.stage_costs FROM lab_orders o LEFT JOIN lab_billing b ON b.order_id=o.order_id
    WHERE o.order_id=$1 AND o.lab_id=$2`, [orderId, labId])
  if (!order) throw new ApiError(404, 'Lab order not found')
  return { order }
}

async function notifyDoctor(c, order, user, type, message) {
  if (!order.ordered_by_doctor_id) return
  const id = await nextId(c, 'notifications', 'NOTIF-', 6)
  await c.query(`INSERT INTO notifications (notif_id,user_id,type,title,message,link,clinic_id,is_read,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,false,now())`,
  [id, order.ordered_by_doctor_id, type, type === 'LAB_STAGE_COMPLETED' ? 'Lab stage completed' : 'Lab issue resolved',
    user.name + ': ' + message, '/lab-orders/' + order.order_id, order.clinic_id])
}

async function lockAssigned(c, user, orderId) {
  const labId = await assignedLab(c, user)
  const { rows: [order] } = await c.query('SELECT * FROM lab_orders WHERE order_id=$1 AND lab_id=$2 FOR UPDATE', [orderId, labId])
  if (!order) throw new ApiError(404, 'Lab order not found')
  if (order.status === 'CANCELLED') throw new ApiError(409, 'Order is cancelled')
  return order
}

export async function completeStage(user, orderId, body) {
  const cost = body.stageCost === '' || body.stageCost == null ? null : Number(body.stageCost)
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || Math.round(cost * 100) / 100 !== cost)) throw new ApiError(400, 'Invalid stage cost')
  return tx(async (c) => {
    const order = await lockAssigned(c, user, orderId)
    const stages = order.stages || []
    const stage = stages.find((s) => s.stageId === body.stageId)
    if (!stage) throw new ApiError(404, 'Stage not found')
    if (stage.status === 'COMPLETED') throw new ApiError(409, 'Stage already completed')
    Object.assign(stage, { status: 'COMPLETED', completedAt: new Date().toISOString(), completedBy: user.id,
      completedByName: user.name, notes: clean(body.notes), price: cost === null ? stage.price || null : String(cost) })
    const { total, costs } = labCostSummary(stages)
    const { rows: [billing] } = await c.query('SELECT * FROM lab_billing WHERE order_id=$1 FOR UPDATE', [orderId])
    const paid = Number(billing?.amount_paid || 0)
    if (total < paid) throw new ApiError(409, 'Stage total is below the amount already paid')
    const status = stages.every((s) => s.status === 'COMPLETED') ? 'COMPLETED' : 'IN_PROGRESS'
    const payment = paid >= total && total > 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID'
    await c.query(`UPDATE lab_orders SET stages=$2::jsonb,status=$3,total_amount=$4,amount_paid=$5,balance_due=$6,payment_status=$7,updated_at=now() WHERE order_id=$1`,
      [orderId, JSON.stringify(stages), status, String(total), String(paid), String(total - paid), payment])
    await c.query(`INSERT INTO lab_billing (order_id,stage_costs,total_cost,amount_paid,payment_status)
      VALUES ($1,$2::jsonb,$3,$4,$5) ON CONFLICT (order_id) DO UPDATE SET stage_costs=EXCLUDED.stage_costs,
      total_cost=EXCLUDED.total_cost,payment_status=EXCLUDED.payment_status,
      clinic_approved=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN false ELSE lab_billing.clinic_approved END,
      clinic_approved_at=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN null ELSE lab_billing.clinic_approved_at END,
      clinic_approved_by=CASE WHEN lab_billing.total_cost IS DISTINCT FROM EXCLUDED.total_cost THEN null ELSE lab_billing.clinic_approved_by END,
      updated_at=now()`, [orderId, JSON.stringify(costs), total, paid, payment])
    await notifyDoctor(c, order, user, 'LAB_STAGE_COMPLETED', stage.stageName)
    return { status }
  })
}

export async function resolveIssue(user, orderId, issueId, body) {
  return tx(async (c) => {
    const order = await lockAssigned(c, user, orderId)
    const issue = (order.issues || []).find((i) => i.issueId === issueId)
    if (!issue) throw new ApiError(404, 'Issue not found')
    if (issue.status !== 'OPEN') throw new ApiError(409, 'Issue already resolved')
    Object.assign(issue, { status: 'RESOLVED', resolvedBy: user.id, resolvedByName: user.name,
      resolvedAt: new Date().toISOString(), resolutionNote: clean(body.note) })
    await c.query('UPDATE lab_orders SET issues=$2::jsonb,updated_at=now() WHERE order_id=$1', [orderId, JSON.stringify(order.issues)])
    await notifyDoctor(c, order, user, 'LAB_ORDER_ISSUE_RESOLVED', 'Issue resolved')
    return { ok: true }
  })
}

export async function billingDetail(user, orderId) {
  const { rows: [order] } = await db.query('SELECT clinic_id FROM lab_orders WHERE order_id=$1', [orderId])
  if (!order) throw new ApiError(404, 'Order not found')
  assertClinic(user, order.clinic_id)
  const { rows: [billing] } = await db.query('SELECT * FROM lab_billing WHERE order_id=$1', [orderId])
  return { billing: billing || null }
}

export async function updateBilling(user, orderId, body) {
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
  return tx(async (c) => {
    const { rows: [order] } = await c.query('SELECT * FROM lab_orders WHERE order_id=$1 FOR UPDATE', [orderId])
    if (!order) throw new ApiError(404, 'Order not found')
    assertClinic(user, order.clinic_id)
    const { rows: [billing] } = await c.query('SELECT * FROM lab_billing WHERE order_id=$1 FOR UPDATE', [orderId])
    if (!billing) throw new ApiError(404, 'Billing record not found')
    if (body.action === 'approve') {
      await c.query('UPDATE lab_billing SET clinic_approved=true,clinic_approved_by=$2,clinic_approved_at=now(),updated_at=now() WHERE order_id=$1', [orderId, user.id])
      return { ok: true }
    }
    if (body.action !== 'pay') throw new ApiError(400, 'Invalid billing action')
    const amount = Number(body.amount), total = Number(billing.total_cost), paid = Number(billing.amount_paid)
    if (!billing.clinic_approved || !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount || amount > Math.round((total - paid) * 100) / 100) throw new ApiError(400, 'Approve billing and enter an amount within the outstanding balance')
    const nextPaid = Math.round((paid + amount) * 100) / 100
    const history = [...(billing.payment_history || []), { paymentId: 'LPAY-' + randomUUID(), amount,
      date: new Date().toISOString(), recordedBy: user.id, notes: clean(body.notes) }]
    const status = nextPaid >= total ? 'PAID' : 'PARTIALLY_PAID'
    await c.query('UPDATE lab_billing SET amount_paid=$2,payment_status=$3,payment_history=$4::jsonb,updated_at=now() WHERE order_id=$1', [orderId, nextPaid, status, JSON.stringify(history)])
    await c.query('UPDATE lab_orders SET amount_paid=$2,balance_due=$3,payment_status=$4,updated_at=now() WHERE order_id=$1', [orderId, String(nextPaid), String(total - nextPaid), status])
    return { ok: true }
  })
}
