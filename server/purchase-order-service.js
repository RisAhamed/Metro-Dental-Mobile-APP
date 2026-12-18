import { randomUUID } from 'node:crypto'
import { db, tx } from './db.js'
import { assertClinic, nextId, logActivity } from './clinic.js'
import { CLINICS } from './roles.js'
import { ApiError, clean } from './util.js'
import { purchaseOrderPaymentDetails } from './purchase-payment-date.js'
import { PURCHASE_PAYMENT_MODES } from '../shared/purchase-payment-modes.js'
import { listPage, pageRows } from './list-page.js'

const round = (n) => Math.round(n * 100) / 100
export function summarizeOrder(total, returnTotal, paid, lines) {
  const net = round(Number(total) - returnTotal)
  const balance = Math.max(0, round(net - paid))
  const status = lines.every((l) => Number(l.quantityDelivered) >= Number(l.quantityOrdered)) ? 'DELIVERED' :
    lines.some((l) => Number(l.quantityDelivered) > 0) ? 'PARTIALLY_DELIVERED' : 'PENDING'
  const payment = paid >= net && paid > 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID'
  return { net, balance, status, payment, credit: Math.max(0, round(paid - net)) }
}
function ids(user, clinicId) {
  if (clinicId) { assertClinic(user, clinicId); return [clinicId] }
  return user.role === 'SUPER_ADMIN' ? CLINICS.map((c) => c.clinicId) : user.clinicIds
}
function admin(user) {
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) throw new ApiError(403, 'Administrator access required')
}
export async function listOrders(user, query) {
  const page = listPage(query.page)
  const params = [ids(user, query.clinicId)]
  let filter = ''
  if (query.status) {
    if (!['PENDING', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'].includes(query.status)) throw new ApiError(400, 'Invalid order status')
    params.push(query.status)
    filter = ' AND status=$2'
  }
  const result = await db.query('SELECT * FROM purchase_orders WHERE clinic_id=ANY($1::text[])' + filter +
    ' ORDER BY order_date DESC NULLS LAST, order_id DESC ' + (page?.clause || 'LIMIT 500'), params)
  const { rows, hasMore } = pageRows(result.rows, page)
  return { hasMore, orders: rows.map((r) => {
    if (['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(user.role)) return r
    const { total_order_amount, total_return_amount, net_amount, amount_paid, balance_due, payment_status, payment_history, ...safe } = r
    return { ...safe, line_items: (safe.line_items || []).map(({ unitPrice, totalPrice, ...line }) => line), returns: [] }
  }) }
}
export async function createOrder(user, body) {
  admin(user); assertClinic(user, body.clinicId)
  if (!body.vendorId || !Array.isArray(body.lines) || !body.lines.length || body.lines.length > 100) throw new ApiError(400, 'Select vendor and items')
  const result = await tx(async (c) => {
    const { rows: [vendor] } = await c.query('SELECT name FROM vendors WHERE vendor_id=$1 AND is_active', [body.vendorId])
    if (!vendor) throw new ApiError(400, 'Vendor not found')
    const lines = [], seen = new Set()
    for (const line of body.lines) {
      const quantity = Number(line.quantity), price = Number(line.unitPrice)
      if (seen.has(line.itemId) || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0 || round(price) !== price) throw new ApiError(400, 'Invalid or duplicate order item')
      seen.add(line.itemId)
      const { rows: [item] } = await c.query('SELECT item_id,name,category,unit FROM inventory_items WHERE item_id=$1 AND clinic_id=$2 AND is_active', [line.itemId, body.clinicId])
      if (!item) throw new ApiError(400, 'Inventory item not found')
      lines.push({ itemId: item.item_id, itemName: item.name, category: item.category, unit: item.unit,
        quantityOrdered: quantity, quantityDelivered: 0, unitPrice: price, totalPrice: round(quantity * price) })
    }
    const total = round(lines.reduce((s, l) => s + l.totalPrice, 0))
    const id = await nextId(c, 'purchase_orders', 'PO-', 5)
    await c.query(`INSERT INTO purchase_orders (order_id,po_number,vendor_id,vendor_name,clinic_id,line_items,returns,
      total_order_amount,total_return_amount,net_amount,amount_paid,balance_due,payment_status,status,created_by,notes)
      VALUES ($1,$1,$2,$3,$4,$5::jsonb,'[]'::jsonb,$6,0,$6,0,$6,'UNPAID','PENDING',$7,$8)`,
    [id, body.vendorId, vendor.name, body.clinicId, JSON.stringify(lines), total, user.id, clean(body.notes)])
    return { orderId: id }
  })
  await logActivity({ clinicId: body.clinicId, type: 'PURCHASE_ORDER_PLACED', message: 'Purchase order created', user,
    entityType: 'purchase_order', entityId: result.orderId })
  return result
}
export async function orderAction(user, orderId, body) {
  admin(user)
  if (!['receive', 'return', 'pay'].includes(body.action)) throw new ApiError(400, 'Invalid order action')
  return tx(async (c) => {
    const { rows: [order] } = await c.query('SELECT * FROM purchase_orders WHERE order_id=$1 FOR UPDATE', [orderId])
    if (!order) throw new ApiError(404, 'Purchase order not found')
    assertClinic(user, order.clinic_id)
    if (order.status === 'CANCELLED') throw new ApiError(409, 'Order is cancelled')
    const lines = order.line_items || [], returns = order.returns || [], history = order.payment_history || []
    let returnTotal = Number(order.total_return_amount || 0), paid = Number(order.amount_paid || 0)
    if (body.action === 'pay') {
      const amount = Number(body.amount), net = Number(order.net_amount)
      if (!Number.isFinite(amount) || amount <= 0 || round(amount) !== amount || amount > round(net - paid) ||
        !PURCHASE_PAYMENT_MODES.includes(body.mode)) throw new ApiError(400, 'Invalid payment or amount exceeds balance')
      const details = purchaseOrderPaymentDetails(body)
      paid = round(paid + amount)
      history.push({ paymentId: 'POPAY-' + randomUUID(), amount, ...details, method: body.mode,
        recordedBy: user.id, recordedByName: user.name })
    } else {
      const line = lines.find((l) => l.itemId === body.itemId), qty = Number(body.quantity)
      if (!line || !Number.isSafeInteger(qty) || qty <= 0) throw new ApiError(400, 'Select an item and valid quantity')
      const delivered = Number(line.quantityDelivered || 0)
      if (body.action === 'receive') {
        if (qty > Number(line.quantityOrdered) - delivered) throw new ApiError(400, 'Quantity exceeds outstanding delivery')
        const result = await c.query(`UPDATE inventory_items SET quantity_in_stock=quantity_in_stock+$1,unit_price=$2,
          last_purchase_price=$2,last_purchase_date=now(),updated_at=now() WHERE item_id=$3 AND clinic_id=$4 AND is_active`,
        [qty, line.unitPrice, line.itemId, order.clinic_id])
        if (!result.rowCount) throw new ApiError(400, 'Inventory item is inactive or missing')
        line.quantityDelivered = delivered + qty
      } else {
        const returned = returns.filter((r) => r.itemId === line.itemId).reduce((s, r) => s + Number(r.quantity), 0)
        const reason = clean(body.reason)
        if (!reason || qty > delivered - returned) throw new ApiError(400, 'Enter a reason and return only delivered, unreturned units')
        const result = await c.query(`UPDATE inventory_items SET quantity_in_stock=quantity_in_stock-$1,updated_at=now()
          WHERE item_id=$2 AND clinic_id=$3 AND quantity_in_stock >= $1`, [qty, line.itemId, order.clinic_id])
        if (!result.rowCount) throw new ApiError(400, 'Insufficient stock for return')
        const amount = round(qty * Number(line.unitPrice))
        returns.push({ returnId: 'RET-' + randomUUID(), itemId: line.itemId, itemName: line.itemName, quantity: qty,
          reason, amount, date: new Date().toISOString() })
        returnTotal = round(returnTotal + amount)
      }
    }
    const { net, balance, status, payment, credit } = summarizeOrder(order.total_order_amount, returnTotal, paid, lines)
    await c.query(`UPDATE purchase_orders SET line_items=$2::jsonb,returns=$3::jsonb,payment_history=$4::jsonb,
      total_return_amount=$5,net_amount=$6,amount_paid=$7,balance_due=$8,status=$9,payment_status=$10,
      delivered_date=CASE WHEN $11::boolean THEN COALESCE(delivered_date,now()) ELSE delivered_date END,updated_at=now()
      WHERE order_id=$1`, [orderId, JSON.stringify(lines), JSON.stringify(returns), JSON.stringify(history), returnTotal, net, paid, balance, status, payment, status === 'DELIVERED'])
    return { status, net, balance, credit }
  })
}
