import { ensureSchema, db } from './db.js'
import * as orders from './orders.js'
import * as products from './products.js'
import * as clinic from './clinic.js'
import * as clinical from './clinical.js'
import * as lists from './lists.js'
import { seedClinicDefaults } from './clinic-seed.js'
import { runWeeklyAttendanceBonus, verifyCronAuthorization } from './weekly-attendance-bonus.js'
import * as files from './files.js'
import * as operations from './operations.js'
import * as payrollService from './payroll-service.js'
import * as sundayTasks from './sunday-tasks.js'
import * as labService from './lab-service.js'
import * as labCatalog from './lab-catalog.js'
import * as poService from './purchase-order-service.js'
import * as corrections from './hr-corrections.js'
import { createImageUpload } from './r2.js'
import { verifyWebhookSignature } from './razorpay.js'
import { allowed } from './roles.js'
import { DEMO_ENABLED, demoUsers } from './demo.js'
import { ApiError } from './util.js'

/**
 * The whole REST API in one place.
 *   access: 'public'        anybody
 *           'user'          any logged-in, active account
 *           'customer'      normal customers only (staff / admins cannot place shop orders)
 *           'shop_admin'    Shop Admin (+ Super Admin)
 *           'clinic_staff'  doctors, receptionists, clinic admins (+ Super Admin)
 *           'clinic_admin'  Clinic Admin (+ Super Admin)
 * The role check happens HERE, on the server, for every call - the app only hides buttons for convenience.
 */
const created = async (promise) => ({ __status: 201, data: await promise })

const routes = [
  ['GET', /^\/api\/cron\/weekly-attendance-bonus$/, 'cron', () => runWeeklyAttendanceBonus()],
  ['POST', /^\/api\/cron\/weekly-attendance-bonus$/, 'cron', () => runWeeklyAttendanceBonus()],
  ['GET', /^\/api\/health$/, 'public', async () => ({ status: 'ok' })],

  ['GET', /^\/api\/demo\/users$/, 'public', async () => {
    if (!DEMO_ENABLED) throw new ApiError(404, 'Not found')
    return { users: await demoUsers() }
  }],

  ['GET', /^\/api\/auth\/me$/, 'user', async ({ user }) => {
    let phone = user.phone
    if (user.role === 'CUSTOMER' || user.role === 'SHOP_ADMIN') {
      const { rows } = await db.query(
        `INSERT INTO shop_customers (id, name, email, phone) VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email,
           phone = COALESCE(NULLIF(EXCLUDED.phone, ''), shop_customers.phone)
         RETURNING phone`,
        [user.id, user.name, user.email, user.phone],
      )
      phone = rows[0].phone
    }
    return {
      id: user.id, name: user.name, email: user.email, phone,
      role: user.role, clinicIds: user.clinicIds, primaryClinicId: user.primaryClinicId,
    }
  }],

  // ---------------- shop (customers) ----------------
  ['GET', /^\/api\/products$/, 'public', ({ query }) => products.listProducts(query)],
  ['GET', /^\/api\/products\/categories$/, 'public', () => products.listCategories()],
  ['GET', /^\/api\/products\/([^/]+)$/, 'public', ({ m }) => products.getProduct(m[1])],

  ['POST', /^\/api\/orders$/, 'customer', ({ user, body }) => orders.createOrder(user, body)],
  ['GET', /^\/api\/orders$/, 'customer', ({ user }) => orders.myOrders(user)],
  ['GET', /^\/api\/orders\/([^/]+)$/, 'customer', ({ user, m }) => orders.myOrder(user, m[1])],
  ['POST', /^\/api\/orders\/([^/]+)\/pay$/, 'customer', ({ user, m }) => orders.paymentInfo(user, m[1])],
  ['POST', /^\/api\/orders\/([^/]+)\/verify-payment$/, 'customer', ({ user, m, body }) => orders.verifyPayment(user, m[1], body)],

  // ---------------- shop admin ----------------
  ['GET', /^\/api\/admin\/stats$/, 'shop_admin', () => orders.adminStats()],
  ['GET', /^\/api\/admin\/orders$/, 'shop_admin', ({ query }) => orders.adminList(query.status || undefined)],
  ['PUT', /^\/api\/admin\/orders\/([^/]+)\/status$/, 'shop_admin', ({ m, body }) => orders.adminUpdateStatus(m[1], body)],
  ['GET', /^\/api\/admin\/products$/, 'shop_admin', () => products.listProducts()],
  ['POST', /^\/api\/admin\/products$/, 'shop_admin', ({ body }) => created(products.createProduct(body))],
  ['PUT', /^\/api\/admin\/products\/([^/]+)$/, 'shop_admin', ({ m, body }) => products.updateProduct(m[1], body)],
  ['DELETE', /^\/api\/admin\/products\/([^/]+)$/, 'shop_admin', async ({ m }) => {
    await products.deleteProduct(m[1])
    return { __status: 204 }
  }],
  ['POST', /^\/api\/admin\/uploads\/image$/, 'shop_admin', ({ body }) =>
    createImageUpload({ contentType: body?.contentType, size: Number(body?.size) })],

  // ---------------- clinic: all staff ----------------
  ['GET', /^\/api\/clinic\/info$/, 'clinic_staff', ({ user }) => clinic.info(user)],
  ['GET', /^\/api\/clinic\/summary$/, 'clinic_staff', ({ user, query }) => clinic.summary(user, { query })],
  ['GET', /^\/api\/clinic\/doctors$/, 'clinic_staff', ({ user, query }) => clinic.doctors({ user, query })],
  ['GET', /^\/api\/clinic\/clinical-doctors$/, 'clinical', ({ user, query }) => clinical.clinicalDoctors(user, query.clinicId)],

  ['GET', /^\/api\/clinic\/patients$/, 'clinic_staff', ({ user, query }) => clinic.patientsList({ user, query })],
  ['POST', /^\/api\/clinic\/patients$/, 'clinic_staff', ({ user, body }) => clinic.patientCreate(user, body)],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)$/, 'clinic_staff', ({ user, m }) => clinic.patientGet(user, m[1])],

  ['GET', /^\/api\/clinic\/appointments$/, 'clinic_staff', ({ user, query }) => clinic.appointmentsList({ user, query })],
  ['GET', /^\/api\/clinic\/reminders$/, 'clinic_staff', ({ user, query }) => clinic.remindersList(user, query)],
  ['POST', /^\/api\/clinic\/reminders$/, 'clinic_staff', ({ user, body }) => clinic.reminderCreate(user, body)],
  ['DELETE', /^\/api\/clinic\/reminders\/([^/]+)$/, 'clinic_staff', ({ user, m }) => clinic.reminderDelete(user, m[1])],
  ['POST', /^\/api\/clinic\/appointments$/, 'clinic_staff', ({ user, body }) => clinic.appointmentCreate(user, body)],
  ['PATCH', /^\/api\/clinic\/appointments\/([^/]+)$/, 'clinic_staff', ({ user, m, body }) => clinic.appointmentUpdate(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/appointments\/([^/]+)\/status$/, 'clinic_staff', ({ user, m, body }) => clinic.appointmentStatus(user, m[1], body)],

  ['GET', /^\/api\/clinic\/attendance\/today$/, 'clinic_staff', ({ user }) => clinic.attendanceToday(user)],
  ['GET', /^\/api\/clinic\/sunday-tasks$/, 'clinic_staff', ({ user, query }) => sundayTasks.sundayTasks(user, query)],
  ['POST', /^\/api\/clinic\/sunday-tasks\/complete$/, 'clinic_staff', ({ user, body }) => sundayTasks.completeSundayTask(user, body)],
  ['POST', /^\/api\/clinic\/attendance\/clock$/, 'clinic_staff', ({ user, body }) => clinic.attendanceClock(user, body)],
  ['GET', /^\/api\/clinic\/attendance-corrections$/, 'clinic_staff', ({ user, query }) => corrections.list(user, query)],
  ['POST', /^\/api\/clinic\/attendance-corrections$/, 'clinic_staff', ({ user, body }) => corrections.create(user, body)],
  ['PUT', /^\/api\/clinic\/attendance-corrections\/([^/]+)$/, 'clinic_admin', ({ user, m, body }) => corrections.review(user, m[1], body)],

  ['GET', /^\/api\/clinic\/leaves$/, 'clinic_staff', ({ user, query }) => clinic.leavesList(user, { query })],
  ['POST', /^\/api\/clinic\/leaves$/, 'clinic_staff', ({ user, body }) => clinic.leaveCreate(user, body)],
  ['PUT', /^\/api\/clinic\/leaves\/([^/]+)\/cancel$/, 'clinic_staff', ({ user, m }) => clinic.leaveCancel(user, m[1])],

  // ---------------- clinic: clinical record (Phase 2). Doctors / admins write, receptionists read ----------------
  ['PATCH', /^\/api\/clinic\/patients\/([^/]+)$/, 'clinic_staff', ({ user, m, body }) => clinical.patientUpdate(user, m[1], body)],

  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/notes$/, 'clinic_staff', ({ m, query }) => clinical.notesList(m[1], query)],
  ['POST', /^\/api\/clinic\/patients\/([^/]+)\/notes$/, 'clinical', ({ user, m, body }) => clinical.noteCreate(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/notes\/([^/]+)$/, 'clinical', ({ user, m, body }) => clinical.noteUpdate(user, m[1], body)],
  ['DELETE', /^\/api\/clinic\/notes\/([^/]+)$/, 'clinical', ({ user, m }) => clinical.noteDelete(user, m[1])],

  ['GET', /^\/api\/clinic\/note-lookups$/, 'clinic_staff', ({ query }) => clinical.lookupsList({ query })],
  ['POST', /^\/api\/clinic\/note-lookups$/, 'clinic_staff', ({ user, body }) => clinical.lookupCreate(user, body)],
  ['GET', /^\/api\/clinic\/drugs$/, 'clinic_staff', ({ user, query }) => clinical.drugsList({ user, query })],
  ['POST', /^\/api\/clinic\/drugs$/, 'clinical', ({ user, body }) => clinical.drugCreate(user, body)],

  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/prescriptions$/, 'clinic_staff', ({ m, query }) => clinical.rxList(m[1], query)],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/prescriptions\/([^/]+)$/, 'clinic_staff', ({ m }) => clinical.rxList(m[1], {}, m[2])],
  ['POST', /^\/api\/clinic\/patients\/([^/]+)\/prescriptions$/, 'clinical', ({ user, m, body }) => clinical.rxCreate(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/prescriptions\/([^/]+)$/, 'clinical', ({ user, m, body }) => clinical.rxUpdate(user, m[1], body)],
  ['DELETE', /^\/api\/clinic\/prescriptions\/([^/]+)$/, 'super_admin', ({ user, m }) => clinical.rxDelete(user, m[1])],

  ['GET', /^\/api\/clinic\/prescription-templates$/, 'clinic_staff', ({ user, query }) => clinical.templatesList({ user, query })],
  ['POST', /^\/api\/clinic\/prescription-templates$/, 'clinical', ({ user, body }) => clinical.templateCreate(user, body)],
  ['DELETE', /^\/api\/clinic\/prescription-templates\/([^/]+)$/, 'clinical', ({ user, m }) => clinical.templateDelete(user, m[1])],

  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/visits$/, 'clinic_staff', ({ m }) => clinical.visitsList(m[1])],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/visit-options$/, 'clinic_staff', ({ user, m, query }) => clinical.visitOptions(user, m[1], query)],
  ['GET', /^\/api\/clinic\/visits\/([^/]+)$/, 'clinic_staff', ({ m }) => clinical.visitGet(m[1])],
  ['POST', /^\/api\/clinic\/visits$/, 'clinical', ({ user, body }) => clinical.visitCreate(user, body)],
  ['PUT', /^\/api\/clinic\/visits\/([^/]+)$/, 'clinical', ({ user, m, body }) => clinical.visitUpdate(user, m[1], body)],
  ['PATCH', /^\/api\/clinic\/visits\/([^/]+)\/clinical-fields$/, 'clinical', ({ user, m, body }) => clinical.updateProfileVisit(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/visits\/([^/]+)\/billing$/, 'clinic_staff', ({ user, m, body }) => clinical.visitBilling(user, m[1], body)],
  ['POST', /^\/api\/clinic\/visits\/([^/]+)\/payments$/, 'clinic_staff', ({ user, m, body }) => clinical.visitPayment(user, m[1], body)],
  ['GET', /^\/api\/clinic\/visits\/([^/]+)\/file-url$/, 'clinic_staff', ({ m, query }) => files.visitFileUrl(m[1], query.key, query.download === '1')],
  ['DELETE', /^\/api\/clinic\/visits\/([^/]+)\/file$/, 'clinical', ({ user, m, query }) => files.visitLegacyFileDelete(user, m[1], query.key)],

  // ---------------- clinic: patient files and X-rays ----------------
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/files$/, 'clinic_staff', ({ m, query }) => files.filesList(m[1], query)],
  ['POST', /^\/api\/clinic\/patients\/([^/]+)\/files\/presign$/, 'clinic_staff', ({ user, m, body }) => files.filePresign(user, m[1], body)],
  ['POST', /^\/api\/clinic\/patients\/([^/]+)\/files$/, 'clinic_staff', ({ user, m, body }) => files.fileRegister(user, m[1], body)],
  ['GET', /^\/api\/clinic\/files\/([^/]+)\/url$/, 'clinic_staff', ({ m, query }) => files.fileUrl(m[1], query.download === '1')],
  ['DELETE', /^\/api\/clinic\/files\/([^/]+)$/, 'clinical', ({ user, m }) => files.fileDelete(user, m[1])],

  // ---------------- clinic: operations workspace ----------------
  ['GET', /^\/api\/clinic\/admin-dashboard$/, 'super_admin', ({ user, query }) => operations.adminDashboard(user, { query })],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/timeline$/, 'clinic_staff', ({ m, query }) => operations.patientTimeline(m[1], query.page, query.kind)],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/sections\/([a-z-]+)$/, 'clinic_staff', ({ m, query }) => operations.patientSection(m[1], m[2], null, query.page, query.invoice)],
  ['GET', /^\/api\/clinic\/patients\/([^/]+)\/treatment-plans\/([^/]+)$/, 'clinic_staff', ({ m }) => operations.patientSection(m[1], 'treatment-plans', m[2])],
  ['GET', /^\/api\/clinic\/operations\/overview$/, 'clinic_staff', ({ user, query }) => operations.overview(user, { query })],
  ['GET', /^\/api\/clinic\/operations\/treatment-plans$/, 'clinic_staff', ({ user, query }) => operations.treatmentPlans(user, { query })],
  ['POST', /^\/api\/clinic\/operations\/treatment-plans$/, 'clinical', ({ user, body }) => operations.saveTreatmentPlan(user, body)],
  ['POST', /^\/api\/clinic\/operations\/plan-procedures$/, 'clinical', ({ user, body }) => operations.createPlanProcedure(user, body)],
  ['PUT', /^\/api\/clinic\/operations\/treatment-plans\/([^/]+)$/, 'clinical', ({ user, m, body }) => operations.saveTreatmentPlan(user, body, m[1])],
  ['PATCH', /^\/api\/clinic\/operations\/treatment-plans\/([^/]+)\/details$/, 'clinical', ({ user, m, body }) => operations.updatePlanDetails(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/treatment-plans\/([^/]+)\/procedure-status$/, 'clinical', ({ user, m, body }) => operations.updateProcedureStatus(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/treatment-plans\/([^/]+)\/payment$/, 'clinical', ({ user, m, body }) => operations.recordPlanPayment(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/treatment-plans\/([^/]+)\/invoice$/, 'clinical', ({ user, m, body }) => operations.invoiceFromPlan(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/invoices\/([^/]+)\/payment$/, 'clinical', ({ user, m, body }) => operations.recordInvoicePayment(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/invoices\/([^/]+)\/payment-correction$/, 'clinical', ({ user, m, body }) => operations.correctInvoicePayment(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/invoices$/, 'clinic_staff', ({ user, query }) => operations.invoices(user, { query })],
  ['GET', /^\/api\/clinic\/operations\/invoices\/([^/]+)$/, 'clinic_staff', ({ user, m }) => operations.invoiceDetail(user, m[1])],
  ['GET', /^\/api\/clinic\/operations\/lab-orders$/, 'clinic_staff', ({ user, query }) => operations.labOrders(user, { query })],
  ['POST', /^\/api\/clinic\/operations\/lab-orders$/, 'clinical', ({ user, body }) => operations.createLabOrder(user, body)],
  ['GET', /^\/api\/clinic\/operations\/lab-orders\/([^/]+)$/, 'clinic_staff', ({ user, m }) => operations.labOrderDetail(user, m[1])],
  ['PUT', /^\/api\/clinic\/operations\/lab-orders\/([^/]+)$/, 'clinical', ({ user, m, body }) => operations.updateLabOrder(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/lab-orders\/([^/]+)\/issues$/, 'clinical', ({ user, m, body }) => operations.reportLabIssue(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/labs$/, 'clinic_admin', ({ user, body }) => operations.createLab(user, body)],
  ['GET', /^\/api\/clinic\/lab-catalog\/([a-z-]+)$/, 'clinic_staff', ({ user, m, query }) => labCatalog.listLabCatalog(m[1], user, query.clinicId)],
  ['POST', /^\/api\/clinic\/lab-catalog\/([a-z-]+)$/, 'clinical', ({ user, m, body }) => labCatalog.createLabCatalog(m[1], user, body)],
  ['GET', /^\/api\/clinic\/operations\/labs$/, 'super_admin', () => labService.directory()],
  ['GET', /^\/api\/lab-portal\/orders$/, 'lab_tech', ({ user, query }) => labService.portalOrders(user, query)],
  ['GET', /^\/api\/lab-portal\/summary$/, 'lab_tech', ({ user, query }) => labService.portalSummary(user, query)],
  ['GET', /^\/api\/lab-portal\/orders\/([^/]+)$/, 'lab_tech', ({ user, m }) => labService.portalOrder(user, m[1])],
  ['POST', /^\/api\/lab-portal\/orders\/([^/]+)\/complete-stage$/, 'lab_tech', ({ user, m, body }) => labService.completeStage(user, m[1], body)],
  ['POST', /^\/api\/lab-portal\/orders\/([^/]+)\/issues\/([^/]+)\/resolve$/, 'lab_tech', ({ user, m, body }) => labService.resolveIssue(user, m[1], m[2], body)],
  ['GET', /^\/api\/clinic\/operations\/lab-orders\/([^/]+)\/billing$/, 'clinical', ({ user, m }) => labService.billingDetail(user, m[1])],
  ['POST', /^\/api\/clinic\/operations\/lab-orders\/([^/]+)\/billing$/, 'clinic_admin', ({ user, m, body }) => labService.updateBilling(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/inventory$/, 'clinic_staff', ({ user, query }) => operations.inventory(user, { query })],
  ['GET', /^\/api\/clinic\/operations\/inventory\/([^/]+)\/detail$/, 'clinic_staff', ({ user, m, query }) => operations.inventoryDetail(user, m[1], query)],
  ['POST', /^\/api\/clinic\/operations\/inventory$/, 'clinic_admin', ({ user, body }) => operations.createInventory(user, body)],
  ['PUT', /^\/api\/clinic\/operations\/inventory\/([^/]+)$/, 'clinic_admin', ({ user, m, body }) => operations.updateInventory(user, m[1], body)],
  ['POST', /^\/api\/clinic\/operations\/inventory\/([^/]+)\/consume$/, 'clinic_staff', ({ user, m, body }) => operations.consumeInventory(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/vendors$/, 'clinic_staff', ({ user, query }) => operations.vendors(user, { query })],
  ['GET', /^\/api\/clinic\/operations\/vendors\/([^/]+)\/detail$/, 'clinic_staff', ({ user, m, query }) => operations.vendorDetail(user, m[1], query)],
  ['POST', /^\/api\/clinic\/operations\/vendors$/, 'clinic_admin', ({ user, body }) => operations.createVendor(user, body)],
  ['PUT', /^\/api\/clinic\/operations\/vendors\/([^/]+)$/, 'clinic_admin', ({ user, m, body }) => operations.updateVendor(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/purchases$/, 'clinic_staff', ({ user, query }) => operations.purchases(user, { query })],
  ['POST', /^\/api\/clinic\/operations\/purchases$/, 'clinic_admin', ({ user, body }) => operations.createPurchase(user, body)],
  ['GET', /^\/api\/clinic\/operations\/purchase-suggestions$/, 'clinic_staff', ({ user, query }) => operations.purchaseSuggestions(user, query)],
  ['GET', /^\/api\/clinic\/operations\/purchases\/([^/]+)$/, 'clinic_staff', ({ user, m }) => operations.purchaseDetail(user, m[1])],
  ['POST', /^\/api\/clinic\/operations\/purchases\/([^/]+)\/payment$/, 'clinic_admin', ({ user, m, body }) => operations.payPurchase(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/purchase-orders$/, 'clinic_staff', ({ user, query }) => poService.listOrders(user, query)],
  ['POST', /^\/api\/clinic\/operations\/purchase-orders$/, 'clinic_admin', ({ user, body }) => poService.createOrder(user, body)],
  ['POST', /^\/api\/clinic\/operations\/purchase-orders\/([^/]+)\/action$/, 'clinic_admin', ({ user, m, body }) => poService.orderAction(user, m[1], body)],
  ['GET', /^\/api\/clinic\/operations\/notifications$/, 'clinic_staff', ({ user, query }) => operations.notifications(user, { query })],
  ['PUT', /^\/api\/clinic\/operations\/notifications\/read-all$/, 'clinic_staff', ({ user }) => operations.markAllNotificationsRead(user)],
  ['PUT', /^\/api\/clinic\/operations\/notifications\/([^/]+)\/read$/, 'clinic_staff', ({ user, m }) => operations.markNotificationRead(user, m[1])],
  ['GET', /^\/api\/clinic\/operations\/reports$/, 'super_admin', ({ user, query }) => operations.report(user, { query })],
  ['GET', /^\/api\/clinic\/operations\/payroll$/, 'clinic_staff', ({ user, query }) => operations.payroll(user, { query })],
  ['POST', /^\/api\/clinic\/operations\/payroll\/incentives$/, 'super_admin', ({ user, body }) => payrollService.createIncentive(user, body)],
  ['POST', /^\/api\/clinic\/operations\/payroll\/calculate-day$/, 'super_admin', ({ user, body }) => payrollService.calculateDay(user, body)],
  ['POST', /^\/api\/clinic\/operations\/payroll\/generate$/, 'super_admin', ({ user, body }) => payrollService.generateMonthly(user, body)],
  ['GET', /^\/api\/clinic\/operations\/settings$/, 'clinic_admin', ({ user, query }) => operations.settings(user, { query })],
  ['PUT', /^\/api\/clinic\/operations\/settings\/([^/]+)$/, 'clinic_admin', ({ user, m, body }) => operations.updateSettings(user, m[1], body)],

  ['GET', /^\/api\/clinic\/patient-search$/, 'clinic_staff', ({ query, user }) => clinic.patientSearch({ query, user })],
  // ---------------- clinic: pick-lists (conditions, referral sources, procedures ...) ----------------
  ['POST', /^\/api\/clinic\/settings\/seed$/, 'super_admin', ({ user, body }) => seedClinicDefaults(user, body)],
  ['GET', /^\/api\/clinic\/lists$/, 'clinic_staff', async () => lists.listCatalog()],
  ['GET', /^\/api\/clinic\/lists\/([a-z-]+)$/, 'clinic_staff', ({ user, m, query }) => lists.listItems(m[1], { query, user })],
  ['POST', /^\/api\/clinic\/lists\/([a-z-]+)$/, 'clinic_staff', ({ user, m, body }) => lists.listCreate(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/lists\/([a-z-]+)\/([^/]+)$/, 'clinic_staff', ({ user, m, body }) => lists.listUpdate(user, m[1], m[2], body)],
  ['DELETE', /^\/api\/clinic\/lists\/([a-z-]+)\/([^/]+)$/, 'clinic_staff', ({ user, m }) => lists.listRemove(user, m[1], m[2])],

  // ---------------- clinic: admins only ----------------
  ['GET', /^\/api\/clinic\/attendance$/, 'clinic_staff', ({ user, query }) => clinic.attendanceList(user, { query })],
  ['PUT', /^\/api\/clinic\/leaves\/([^/]+)\/review$/, 'clinic_admin', ({ user, m, body }) => clinic.leaveReview(user, m[1], body)],
  ['GET', /^\/api\/clinic\/staff$/, 'clinic_admin', ({ user }) => clinic.staffList(user)],
  ['POST', /^\/api\/clinic\/staff$/, 'clinic_admin', ({ user, body }) => clinic.staffCreate(user, body)],
  ['PUT', /^\/api\/clinic\/staff\/([^/]+)$/, 'super_admin', ({ user, m, body }) => clinic.staffUpdate(user, m[1], body)],
  ['PUT', /^\/api\/clinic\/staff\/([^/]+)\/active$/, 'clinic_admin', ({ user, m, body }) => clinic.staffSetActive(user, m[1], body?.active === true)],
  ['POST', /^\/api\/clinic\/staff\/([^/]+)\/reset-password$/, 'clinic_admin', ({ user, m }) => clinic.staffResetPassword(user, m[1])],
]

/** Returns { status, json }. `getUser(req)` is injected so tests can fake the login. */
export async function dispatch({ method, path, query = {}, body, req, getUser }) {
  try {
    const clean = path.length > 1 ? path.replace(/\/+$/, '') : path
    for (const [verb, pattern, access, handler] of routes) {
      if (verb !== method) continue
      const m = clean.match(pattern)
      if (!m) continue

      let user = null
      if (access === 'cron') {
        if (!verifyCronAuthorization(req?.headers?.authorization)) throw new ApiError(401, 'Unauthorized')
      } else if (access !== 'public') {
        user = await getUser(req)
        if (!user) throw new ApiError(401, 'Authentication required')
        if (user.role === 'DISABLED' && clean !== '/api/auth/me') {
          throw new ApiError(403, 'This account is not active. Please contact your clinic admin.')
        }
        if (!allowed(user, access)) throw new ApiError(403, 'Access denied')
      }
      if (clean !== '/api/health') await ensureSchema()
      const result = await handler({ m, query, body: body ?? {}, user })
      if (result && result.__status) return { status: result.__status, json: result.data }
      return { status: 200, json: result }
    }
    throw new ApiError(404, 'Not found')
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, json: { error: e.message } }
    if (e?.code === '42P01') {
      console.error('Missing table:', e.message)
      return { status: 503, json: { error: 'The clinic database is not set up yet. Run "npm run db:clinic" once.' } }
    }
    console.error('Unhandled error on', method, path, e)
    return { status: 500, json: { error: 'Something went wrong. Please try again.' } }
  }
}

/** Razorpay -> us. Trusted only if the HMAC signature of the raw body is valid. */
export async function handleWebhook(rawBody, signature) {
  try {
    if (!verifyWebhookSignature(rawBody, signature)) throw new ApiError(400, 'Invalid signature')
    let root
    try {
      root = JSON.parse(rawBody)
    } catch {
      throw new ApiError(400, 'Invalid payload')
    }
    if (root.event === 'payment.captured' || root.event === 'order.paid') {
      const payment = root.payload?.payment?.entity || {}
      if (payment.order_id && payment.id) {
        await ensureSchema()
        await orders.handleProviderPaid(payment.order_id, payment.id)
      }
    }
    return { status: 200, json: { status: 'ok' } }
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, json: { error: e.message } }
    console.error('Webhook error', e)
    return { status: 500, json: { error: 'Something went wrong.' } }
  }
}
