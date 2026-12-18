import { bad } from './util.js'

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function purchaseSearchQuery(ids, query = {}, financials = false) {
  const page = query.page == null ? null : Number(query.page)
  if (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > 100000)) throw bad('Invalid page')
  const params = [ids]
  const bind = (value) => { params.push(value); return '$' + params.length }
  const conditions = ['clinic_id=ANY($1::text[])']
  if (query.vendorId) conditions.push('vendor_id=' + bind(String(query.vendorId)))
  if (query.payment && financials) {
    if (!['UNPAID', 'PARTIALLY_PAID', 'PAID'].includes(query.payment)) throw bad('Invalid payment status')
    conditions.push('payment_status=' + bind(query.payment))
  }
  for (const key of ['from', 'to']) if (query[key] && !validDate(query[key])) throw bad('Invalid purchase date')
  if (query.from && query.to && query.from > query.to) throw bad('Start date must precede end date')
  if (query.from) conditions.push("purchase_date >= (" + bind(query.from) + "::date::timestamp AT TIME ZONE 'Asia/Kolkata')")
  if (query.to) conditions.push("purchase_date < ((" + bind(query.to) + "::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')")
  const search = String(query.search || '').trim().slice(0, 100).toLowerCase()
  if (search) {
    const term = bind(search)
    const amount = financials ? ",total_amount::text" : ''
    conditions.push(`(strpos(lower(concat_ws(' ',purchase_number,vendor_name,invoice_number${amount})),${term})>0
      OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(line_items,'[]'::jsonb)) l
      WHERE strpos(lower(COALESCE(l->>'itemName',l->>'item_name','')),${term})>0))`)
  }
  const sorts = { newest: 'purchase_date DESC', oldest: 'purchase_date ASC',
    highest: financials ? 'total_amount DESC' : 'purchase_date DESC',
    lowest: financials ? 'total_amount ASC' : 'purchase_date DESC' }
  const order = Object.hasOwn(sorts, query.sort) ? sorts[query.sort] : sorts.newest
  return { sql: `SELECT purchase_id,purchase_number,vendor_id,vendor_name,clinic_id,purchase_date,
    invoice_number,line_items,total_amount,amount_paid,balance_due,payment_status,notes
    FROM purchases WHERE ${conditions.join(' AND ')} ORDER BY ${order},purchase_id ${page === null ? 'LIMIT 500' : `LIMIT 101 OFFSET ${(page - 1) * 100}`}`, params }
}
