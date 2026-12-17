// Opt-in integration smoke test. All writes run inside one rolled-back transaction.
// Point DATABASE_URL at the development branch before running.
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import * as op from '../server/operations.js'
import * as po from '../server/purchase-order-service.js'
import * as lab from '../server/lab-service.js'
import * as pay from '../server/payroll-service.js'
import * as corrections from '../server/hr-corrections.js'

if (process.env.RUN_ROLLBACK_CLINIC_SMOKE !== '1') throw new Error('Explicit development-branch opt-in required')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
const originalConnect = pg.Pool.prototype.connect
const originalQuery = pg.Pool.prototype.query
let sequence = 0
const id = 'test_' + randomUUID(), clinicId = 'clinic_a'
const admin = { id: id + '_owner', name: 'Test owner', role: 'SUPER_ADMIN', clinicIds: [clinicId] }
const tech = { id: id + '_tech', name: 'Test technician', role: 'LAB_TECHNICIAN', clinicIds: [] }
const proxy = {
  release() {},
  async query(sql, args) {
    if (sql === 'BEGIN') return client.query('SAVEPOINT svc' + (++sequence))
    if (sql === 'COMMIT') return client.query('RELEASE SAVEPOINT svc' + sequence)
    if (sql === 'ROLLBACK') return client.query('ROLLBACK TO SAVEPOINT svc' + sequence)
    // Limit monthly generation to the synthetic fixture even if other staff exist.
    if (sql.includes('SELECT uid, name, role FROM users WHERE is_active AND primary_clinic_id')) {
      return client.query(sql + ' AND uid=$2', [...args, id + '_dr'])
    }
    if (sql.startsWith('SELECT * FROM payroll_entries WHERE clinic_id=')) {
      return client.query(sql + ' AND user_id=$4', [...args, id + '_dr'])
    }
    if (sql.startsWith('SELECT * FROM incentive_records WHERE clinic_id=')) {
      return client.query(sql + ' AND recipient_user_id=$4', [...args, id + '_dr'])
    }
    return client.query(sql, args)
  },
}
try {
  await client.query('BEGIN')
  await client.query("INSERT INTO users(uid,name,email,role,primary_clinic_id,clinic_ids,is_active,created_by) VALUES($1,'Test doctor',$2,'GENERAL_DOCTOR',$3,$4,true,$5)", [id + '_dr', id + '@example.invalid', clinicId, [clinicId], admin.id])
  await client.query("INSERT INTO patients(patient_id,name,gender,primary_phone,registered_clinic_id,created_by) VALUES($1,'Test patient','MALE','0000000000',$2,$3)", [id + '_patient', clinicId, admin.id])
  await client.query("INSERT INTO labs(lab_id,name,created_by) VALUES($1,'Test lab',$2)", [id + '_lab', admin.id])
  await client.query("INSERT INTO users(uid,name,email,role,clinic_ids,lab_id,is_active,created_by) VALUES($1,'Test tech',$2,'LAB_TECHNICIAN','{}',$3,true,$4)", [tech.id, id + '_tech@example.invalid', id + '_lab', admin.id])
  await client.query("INSERT INTO vendors(vendor_id,name,clinic_id,created_by) VALUES($1,'Test vendor',$2,$3)", [id + '_vendor', clinicId, admin.id])
  await client.query("INSERT INTO inventory_items(item_id,name,category,unit,quantity_in_stock,clinic_id,created_by) VALUES($1,'Test item','Test','unit',0,$2,$3)", [id + '_item', clinicId, admin.id])
  await client.query("INSERT INTO attendance_records(record_id,user_id,user_name,user_role,clinic_id,date,date_string,hours_worked,recorded_by) VALUES($1,$2,'Test doctor','GENERAL_DOCTOR',$3,'2099-12-14','2099-12-14',7,$4)", [id + '_att', id + '_dr', clinicId, admin.id])
  // Route service transactions through savepoints on the single fixture connection.
  pg.Pool.prototype.connect = async () => proxy
  pg.Pool.prototype.query = async (sql, args) => client.query(sql, args)
  const doctor = { id: id + '_dr', name: 'Test doctor', role: 'GENERAL_DOCTOR', clinicIds: [clinicId] }
  const correction = await corrections.create(doctor, { clinicId, dateString: '2020-01-03', requestType: 'WRONG_TIME',
    requestedClockIn: '2020-01-03T09:00:00+05:30', requestedClockOut: '2020-01-03T17:00:00+05:30', reason: 'Fixture' })
  await corrections.review(admin, correction.correctionId, { action: 'APPROVED' })
  const corrected = (await client.query('SELECT hours_worked FROM attendance_records WHERE user_id=$1 AND date_string=$2', [doctor.id, '2020-01-03'])).rows[0]
  if (Number(corrected.hours_worked) !== 8) throw new Error('Attendance correction hours mismatch')
  console.log('Attendance correction and review passed')
  for (const type of ['payroll', 'attendance', 'lab-cost', 'inventory', 'revenue', 'patient-payments']) {
    await op.report(admin, { query: { type, clinicId, month: '1', year: '2020', startDate: '2020-01-01', endDate: '2020-01-31' } })
  }
  console.log('All six report queries passed')
  const order = await op.createLabOrder(admin, { clinicId, patientId: id + '_patient', labId: id + '_lab', workDescription: 'Test', stages: [{ stageName: 'Stage' }] })
  await op.updateLabOrder(admin, order.orderId, { labId: id + '_lab', workDescription: 'Updated test',
    stages: [{ stageId: 'stage_1', stageName: 'Updated stage' }] })
  await lab.completeStage(tech, order.orderId, { stageId: 'stage_1', stageCost: 100 })
  await lab.updateBilling(admin, order.orderId, { action: 'approve' })
  await lab.updateBilling(admin, order.orderId, { action: 'pay', amount: 40 })
  console.log('Lab stage, approval and partial payment passed')
  await op.updateInventory(admin, id + '_item', { name: 'Test item', category: 'Test', unit: 'unit', reorderLevel: 2, unitPrice: 100, vendorId: id + '_vendor', isActive: true })
  await op.updateVendor(admin, id + '_vendor', { name: 'Test vendor updated', isActive: true })
  console.log('Inventory and vendor edits passed')
  const purchase = await po.createOrder(admin, { clinicId, vendorId: id + '_vendor', lines: [{ itemId: id + '_item', quantity: 10, unitPrice: 100 }] })
  await po.orderAction(admin, purchase.orderId, { action: 'receive', itemId: id + '_item', quantity: 10 })
  await po.orderAction(admin, purchase.orderId, { action: 'pay', amount: 900, mode: 'CASH' })
  const returned = await po.orderAction(admin, purchase.orderId, { action: 'return', itemId: id + '_item', quantity: 2, reason: 'Test' })
  if (returned.net !== 800 || returned.credit !== 100) throw new Error('Return math mismatch')
  console.log('Purchase receipt, payment and return passed')
  await pay.calculateDay(admin, { clinicId, userId: id + '_dr', date: '2099-12-14', dailyRevenue: 20000 })
  await pay.createIncentive(admin, { clinicId, userId: id + '_dr', date: '2099-12-14', type: 'REFERRAL_1500', amount: 1500 })
  const monthly = await pay.generateMonthly(admin, { clinicId, month: 12, year: 2099 })
  if (monthly.count !== 1) throw new Error('Unexpected payroll record count')
  console.log('Daily payroll, incentive and monthly generation passed')
  const catalog = (await client.query('SELECT id FROM procedures_catalog WHERE clinic_id=$1 OR clinic_id IS NULL LIMIT 1', [clinicId])).rows[0]
  if (catalog) {
    const plan = await op.saveTreatmentPlan(admin, { clinicId, patientId: id + '_patient', title: 'Test', procedures: [{ procedureId: catalog.id, qty: 2, unitCost: 100, discount: 20 }] })
    const invoice = await op.invoiceFromPlan(admin, plan.planId, { indices: [0] })
    await op.recordInvoicePayment(admin, invoice.invoiceId, { amount: 50, mode: 'CASH' })
    console.log('Treatment plan, invoice and partial payment passed')
  } else console.log('Treatment plan skipped because catalog is empty')
} finally {
  pg.Pool.prototype.connect = originalConnect
  pg.Pool.prototype.query = originalQuery
  await client.query('ROLLBACK').catch(() => {})
  await client.end()
  console.log('Fixture transaction rolled back')
}
