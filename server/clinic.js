import crypto from 'node:crypto'
import { createClerkClient } from '@clerk/backend'
import { db, tx } from './db.js'
import { forgetUser } from './auth.js'
import { DEMO_ENABLED, DEMO_NOTE } from './demo.js'
import { ApiError, bad, clean, PHONE_RE } from './util.js'
import { CLINICS, CREATABLE_BY_CLINIC_ADMIN, HR_ROLES } from './roles.js'
import { baselineVitals, validateReferringPatient } from './patient-profile.js'
import { patientClinicScope } from './patient-scope.js'
import { staffAssignment, assertStaffEditTarget } from './staff-assignment.js'

/**
 * Clinic side of the app (staff only). It reads / writes the SAME tables as the desktop clinic system,
 * so both always show the same data. Every function here is only reached through a route that
 * app.js protects with a role check; the extra checks inside are about WHICH clinic / WHOSE data.
 */

let clerk
const getClerk = () => (clerk ??= createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }))

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_MS = 86_400_000

// ---------- India time helpers (all clinic days are IST days) ----------
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const istDate = (d) => {
  const parts = dateFmt.formatToParts(d)
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
const istHM = (d) => timeFmt.format(d) // 09:30
const istMinutes = (d) => {
  const [h, m] = istHM(d).split(':').map(Number)
  return h * 60 + m
}
const hoursBetween = (a, b) => {
  let diff = istMinutes(b) - istMinutes(a)
  if (diff < 0) diff += 24 * 60
  return Math.round((diff / 60) * 100) / 100
}
const slotKey = (doctorId, d) => `${doctorId}_${istDate(d).replace(/-/g, '')}_${istHM(d).replace(':', '')}`

export function appointmentToken(value) {
  const token = String(value ?? '').trim()
  if (token.length > 30) throw bad('Token number must be 30 characters or fewer')
  return token || null
}

export async function allocateAppointmentToken(c, clinicId, when, requested, automatic, excludeId = null) {
  const token = appointmentToken(requested)
  if (!token && !automatic) return null
  const day = istDate(when)
  const [start, end] = istDayRange(day)
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`appointment-token:${clinicId}:${day}`])
  const { rows } = await c.query(`SELECT token_number FROM appointments WHERE clinic_id=$1 AND appointment_date >= $2
    AND appointment_date < $3 AND token_number IS NOT NULL AND ($4::text IS NULL OR appointment_id <> $4)`, [clinicId, start, end, excludeId])
  if (token) {
    if (rows.some((r) => String(r.token_number).toLowerCase() === token.toLowerCase())) throw new ApiError(409, 'This token number is already in use for the clinic and date')
    return token
  }
  const nums = rows.map((r) => /^T-?(\d+)$/i.exec(String(r.token_number))?.[1]).filter(Boolean).map(Number)
  return `T-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')}`
}
export function istDayRange(dateStr) {
  if (!DATE_RE.test(dateStr)) throw bad('Invalid date')
  const start = new Date(`${dateStr}T00:00:00+05:30`)
  if (Number.isNaN(start.getTime()) || istDate(start) !== dateStr) throw bad('Invalid date')
  return [start, new Date(start.getTime() + DAY_MS)]
}

// ---------- shared helpers ----------
const isAdminRole = (u) => u.role === 'CLINIC_ADMIN' || u.role === 'SUPER_ADMIN'
const myClinics = (u) => (u.role === 'SUPER_ADMIN' ? CLINICS.map((c) => c.clinicId) : u.clinicIds)

/** Reads are open to all staff (same as the desktop app); WRITES must be in a clinic the person belongs to. */
export function assertClinic(user, clinicId) {
  if (!CLINICS.some((c) => c.clinicId === clinicId)) throw bad('Please choose a valid clinic')
  if (!myClinics(user).includes(clinicId)) throw new ApiError(403, 'You do not have access to this clinic')
}

// Call with fixed server-owned table and column names only.
export async function assertRecordClinic(user, table, key, id, connection = db) {
  const { rows } = await connection.query(`SELECT clinic_id FROM ${table} WHERE ${key}=$1`, [id])
  if (!rows[0]) throw new ApiError(404, 'Record not found')
  assertClinic(user, rows[0].clinic_id)
}

/** Counter-based ids (P-00001, APT-00001 ...) - identical to the desktop app so numbers never clash. */
export async function nextId(c, key, prefix, pad = 5) {
  const { rows } = await c.query(
    `INSERT INTO counters (key, value) VALUES ($1, 1)
     ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
    [key],
  )
  return `${prefix}${String(Number(rows[0].value)).padStart(pad, '0')}`
}

async function notifyUser(c, { userId, type, title, message, link = null, clinicId = null }) {
  const notifId = await nextId(c, 'notifications', 'NOTIF-', 6)
  await c.query(
    `INSERT INTO notifications (notif_id, user_id, type, title, message, link, clinic_id, is_read, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,false,now())`,
    [notifId, userId, type, title, message, link, clinicId],
  )
}

/** Best effort, like the desktop app: a failed log line must never break the action. */
export async function logActivity({ clinicId, type, message, user, entityType, entityId, metadata }) {
  try {
    const logId = await nextId(db, 'activity_logs', 'LOG-')
    await db.query(
      `INSERT INTO activity_logs (log_id, clinic_id, date_string, type, message, user_id, user_name, user_role,
         related_entity_type, related_entity_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())`,
      [logId, clinicId, istDate(new Date()), type, message, user.id, user.name, user.role, entityType || null, entityId || null,
        metadata ? JSON.stringify(metadata) : null],
    )
  } catch (e) {
    console.error('logActivity error:', e)
  }
}

const esc = (s) => s.replace(/[\\%_]/g, (ch) => `\\${ch}`)

// =====================================================================================
// Info, doctors, dashboard
// =====================================================================================
export async function info(user) {
  const ids = myClinics(user)
  return {
    clinics: CLINICS,
    myClinicIds: ids,
    primaryClinicId: user.primaryClinicId || ids[0] || null,
  }
}

export function calendarClinicIds(user, requested) {
  if (requested) {
    if (!CLINICS.some((c) => c.clinicId === requested)) throw bad('Please choose a valid clinic')
    return [requested]
  }
  // Calendar reads are universal in the reference. Writes still use assertClinic.
  return CLINICS.map((c) => c.clinicId)
}

export async function doctors({ user, query }) {
  const params = [calendarClinicIds(user, query.clinicId)]
  const where = `is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') AND clinic_ids && $1::text[]`
  const { rows } = await db.query(`SELECT uid, name, role FROM users WHERE ${where} ORDER BY name`, params)
  return rows.map((r) => ({ id: r.uid, name: r.name, role: r.role }))
}

export async function summary(user, { query }) {
  const today = istDate(new Date())
  const [start, end] = istDayRange(today)
  const clinicId = query.clinicId || null

  const apptParams = [start, end]
  let apptClinic = ''
  if (clinicId) {
    apptParams.push(clinicId)
    apptClinic = ' AND clinic_id = $3'
  }
  const appts = await db.query(
    `SELECT status, count(*)::int AS n FROM appointments
     WHERE appointment_date >= $1 AND appointment_date < $2${apptClinic} GROUP BY status`,
    apptParams,
  )
  const byStatus = Object.fromEntries(appts.rows.map((r) => [r.status, r.n]))

  const out = {
    date: today,
    appointments: { total: appts.rows.reduce((s, r) => s + r.n, 0), byStatus },
    myPendingLeaves: (await db.query(`SELECT count(*)::int AS n FROM leaves WHERE user_id = $1 AND status = 'PENDING'`, [user.id])).rows[0].n,
  }

  if (HR_ROLES.includes(user.role)) {
    const mine = await db.query(
      `SELECT clinic_id, clock_in, clock_out, status FROM attendance_records WHERE user_id = $1 AND date_string = $2`,
      [user.id, today],
    )
    out.myAttendance = mine.rows
  }

  if (isAdminRole(user)) {
    const params = [today]
    let clinicSql = ''
    if (clinicId) {
      params.push(clinicId)
      clinicSql = ' AND clinic_id = $2'
    }
    out.presentToday = (
      await db.query(`SELECT count(*)::int AS n FROM attendance_records WHERE date_string = $1 AND status = 'PRESENT'${clinicSql}`, params)
    ).rows[0].n
    const reviewSql =
      user.role === 'SUPER_ADMIN'
        ? `SELECT count(*)::int AS n FROM leaves WHERE status = 'PENDING' AND user_id <> $1`
        : `SELECT count(*)::int AS n FROM leaves WHERE status = 'PENDING' AND user_id <> $1
             AND requester_role NOT IN ('CLINIC_ADMIN','SUPER_ADMIN') AND clinic_id = ANY($2)`
    out.leavesToReview = (
      await db.query(reviewSql, user.role === 'SUPER_ADMIN' ? [user.id] : [user.id, myClinics(user)])
    ).rows[0].n
  }
  return out
}

// =====================================================================================
// Patients
// =====================================================================================
const GENDERS = ['MALE', 'FEMALE', 'OTHER']
const BLOOD_GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'A1+', 'A1-', 'A1B+', 'A1B-', 'A2+', 'A2-', 'A2B+', 'A2B-', 'B1+']

export async function patientSearch({ query, user }, connection = db) {
  const search = String(query.search || '').trim().slice(0, 60)
  if (search.length < 2) return { patients: [] }
  const params = ['%' + esc(search) + '%']
  let scope = ''
  if (query.clinicId) assertClinic(user, query.clinicId)
  if (query.clinicId) {
    params.push([query.clinicId])
    scope = ' AND ' + patientClinicScope('$2')
  }
  const { rows } = await connection.query(`SELECT patient_id, name, primary_phone, practo_patient_id
    FROM patients WHERE (name ILIKE $1 OR patient_id ILIKE $1 OR primary_phone ILIKE $1 OR practo_patient_id ILIKE $1)
    ${scope} ORDER BY last_visit_date DESC NULLS LAST, created_at DESC, patient_id DESC LIMIT 8`, params)
  return { patients: rows }
}

export async function patientsList({ query, user }, connection = db) {
  const where = []
  const params = []
  if (query.group) {
    params.push(String(query.group).slice(0, 120))
    where.push(`$${params.length} = ANY("groups")`)
  }
  if (query.group && query.groupClinic) {
    assertClinic(user, query.groupClinic)
    params.push([query.groupClinic])
    where.push(patientClinicScope('$' + params.length))
  }
  if (query.clinicId) assertClinic(user, query.clinicId)
  // The reference directory is shared across clinics unless explicitly filtered.
  if (query.clinicId) {
    params.push([query.clinicId])
    where.push(patientClinicScope('$' + params.length))
  }
  const q = (query.search || '').trim().slice(0, 60)
  if (q) {
    params.push(`%${esc(q)}%`)
    const i = params.length
    where.push(`(name ILIKE $${i} OR patient_id ILIKE $${i} OR primary_phone ILIKE $${i} OR practo_patient_id ILIKE $${i})`)
  }
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 30, 1), 100)
  const offset = Math.min(Math.max(parseInt(query.offset, 10) || 0, 0), 10000000)
  const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const list = await connection.query(
    `SELECT patient_id, name, gender, age, primary_phone, registered_clinic_id, last_visit_date, "groups" AS groups
     FROM patients ${w} ORDER BY last_visit_date DESC NULLS LAST, created_at DESC, patient_id DESC LIMIT ${limit} OFFSET ${offset}`,
    params,
  )
  const total = await connection.query(`SELECT count(*)::int AS n FROM patients ${w}`, params)
  return { patients: list.rows, total: total.rows[0].n }
}

export async function patientCreate(user, body) {
  const name = clean(body.name)
  const phone = clean(body.primaryPhone)
  const clinicId = body.registeredClinicId
  if (!name || name.length > 100) throw bad('Please enter the patient name')
  if (!GENDERS.includes(body.gender)) throw bad('Please choose a gender')
  if (!phone || !PHONE_RE.test(phone)) throw bad('Please enter a valid phone number')
  assertClinic(user, clinicId)

  const bloodGroup = clean(body.bloodGroup)
  if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) throw bad('Invalid blood group')
  const age = body.age === '' || body.age == null ? null : Number(body.age)
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 120)) throw bad('Please enter a valid age')
  const email = clean(body.email)
  if (email && !EMAIL_RE.test(email)) throw bad('Please enter a valid email address')
  const secondary = clean(body.secondaryPhone)
  if (secondary && !PHONE_RE.test(secondary)) throw bad('Please enter a valid second phone number')
  const dateValue = (value, label) => {
    const date = clean(value)
    if (!date) return null
    const parsed = new Date(`${date}T00:00:00Z`)
    if (!DATE_RE.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw bad(`Invalid ${label}`)
    }
    return date
  }
  const dob = dateValue(body.dateOfBirth, 'date of birth')
  const anniversary = dateValue(body.anniversary, 'anniversary')
  const patientList = (value, max = 30, length = 200) => {
    const values = Array.isArray(value) ? value : String(value || '').split(',')
    return [...new Set(values.map((item) => clean(item)).filter(Boolean))].slice(0, max).map((item) => item.slice(0, length))
  }
  const allergies = patientList(body.allergies, 20, 60)
  const medicalHistory = patientList(body.medicalHistory)
  const pastDiseases = patientList(body.pastDiseases)
  const groups = patientList(body.groups, 30, 120)
  const addressInput = body.address && typeof body.address === 'object' ? body.address : { city: body.city }
  const address = {
    street: (clean(addressInput.street) || '').slice(0, 120),
    locality: (clean(addressInput.locality) || '').slice(0, 120),
    city: (clean(addressInput.city) || '').slice(0, 80),
    pincode: (clean(addressInput.pincode) || '').slice(0, 10),
  }
  const addressValue = Object.values(address).some(Boolean) ? JSON.stringify(address) : null
  const referredById = clean(body.referredById)
  const fallbackReferralName = (clean(body.referredByName) || '').slice(0, 120)
  const otherHistory = (clean(body.otherHistory ?? body.notes) || '').slice(0, 1000)
  const language = (clean(body.languagePreference ?? body.language) || '').slice(0, 40) || 'English'
  const practoPatientId = (clean(body.practoPatientId) || '').slice(0, 100)
  const vitals = baselineVitals(body.baselineVitals)
  const referredPatientId = (clean(body.referredPatientId) || '').slice(0, 120) || null
  const referredRelation = (clean(body.referredRelation) || '').slice(0, 120) || null

  const result = await tx(async (c) => {
    await validateReferringPatient(c, null, referredPatientId)
    let referredByName = fallbackReferralName
    if (referredById) {
      const source = await c.query('SELECT name FROM referral_sources WHERE id = $1 AND is_active', [referredById])
      if (!source.rows[0]) throw bad('Please choose a valid referral source')
      referredByName = source.rows[0].name
    }
    if (groups.length) {
      const validGroups = await c.query(
        'SELECT name FROM patient_groups WHERE name = ANY($1::text[]) AND clinic_id = $2',
        [groups, clinicId],
      )
      if (validGroups.rowCount !== groups.length) throw bad('Please choose valid patient groups')
    }
    const patientId = await nextId(c, 'patients', 'P-')
    await c.query(
      `INSERT INTO patients (patient_id, practo_patient_id, name, gender, date_of_birth, age, blood_group,
         primary_phone, secondary_phone, email, anniversary, address, referred_by_id, referred_by_name,
         medical_history, other_history, past_diseases, allergies, "groups", language_preference,
         registered_clinic_id, created_by, updated_by, baseline_vitals, referred_patient_id, referred_relation,
         previous_medicine_intake, general_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22,$23::jsonb,$24,$25,$26,$27)`,
      [patientId, practoPatientId || null, name, body.gender, dob, age, bloodGroup || null, phone, secondary || null,
        email || null, anniversary, addressValue, referredById || null, referredByName || null,
        medicalHistory, otherHistory || null, pastDiseases, allergies, groups, language, clinicId, user.id,
        vitals ? JSON.stringify(vitals) : null, referredPatientId, referredRelation,
        (clean(body.previousMedicineIntake) || '').slice(0, 1000) || null, (clean(body.generalNotes) || '').slice(0, 2000) || null],
    )
    return { __status: 201, data: { patientId } }
  })
  await logActivity({ clinicId, type: 'PATIENT_REGISTERED', message: 'Patient registered', user,
    entityType: 'patient', entityId: result.data.patientId, metadata: { patientId: result.data.patientId } })
  return result
}

export async function patientGet(user, id) {
  const { rows } = await db.query(
    `SELECT patient_id, practo_patient_id, name, gender, date_of_birth, age, blood_group, primary_phone, secondary_phone,
            email, anniversary, address, referred_by_id, referred_by_name, medical_history, other_history,
            past_diseases, allergies, "groups" AS groups, previous_medicine_intake, general_notes, baseline_vitals,
            referred_patient_id, referred_relation, language_preference,
            registered_clinic_id, primary_doctor_name, total_due, total_paid, advance_balance, last_visit_date
     FROM patients WHERE patient_id = $1`,
    [id],
  )
  if (!rows.length) throw new ApiError(404, 'Patient not found')
  const appts = await db.query(
    `SELECT appointment_id, appointment_date, doctor_name, status, planned_procedures, clinic_id
     FROM appointments WHERE patient_id = $1 ORDER BY appointment_date DESC LIMIT 10`,
    [id],
  )
  return { ...rows[0], appointments: appts.rows }
}

// =====================================================================================
// Appointments
// =====================================================================================
const APPT_STATUSES = ['SCHEDULED', 'CONFIRMED', 'WAITING', 'ENGAGED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']

export async function appointmentsList({ user, query }) {
  const date = query.date || istDate(new Date())
  const [start, end] = istDayRange(date)
  if (query.endDate) {
    const [last, exclusive] = istDayRange(query.endDate)
    // The month view includes six complete weeks, including adjacent months.
    if (last < start || last.getTime() - start.getTime() > 41 * DAY_MS) throw bad('Invalid calendar range')
    end.setTime(exclusive.getTime())
  }
  const params = [start, end, calendarClinicIds(user, query.clinicId)]
  let extra = ' AND clinic_id = ANY($3::text[])'
  for (const [field, col] of [['doctorId', 'doctor_id'], ['patientId', 'patient_id']]) {
    if (query[field]) {
      params.push(query[field])
      extra += ` AND ${col} = $${params.length}`
    }
  }
  const { rows } = await db.query(
    `SELECT appointment_id, patient_id, patient_name, clinic_id, doctor_id, doctor_name, appointment_date, duration_minutes,
            category_id, category_name, category_color, status, is_walk_in, token_number, planned_procedures, notes,
            abha_id, referral_source_id, referral_sub_type
     FROM appointments WHERE appointment_date >= $1 AND appointment_date < $2${extra} ORDER BY appointment_date`,
    params,
  )
  return { date, appointments: rows }
}

export async function appointmentCreate(user, body) {
  const { patientId, doctorId, clinicId } = body
  const isWalkIn = body.isWalkIn === true
  if (!patientId || !doctorId) throw bad('Please choose a patient and a doctor')
  assertClinic(user, clinicId)

  let when
  if (isWalkIn && !body.date && !body.time) {
    when = new Date(Math.floor(Date.now() / 60_000) * 60_000)
  } else {
    if (!DATE_RE.test(body.date || '') || !TIME_RE.test(body.time || '')) throw bad('Please choose a date and a time')
    istDayRange(body.date)
    when = new Date(`${body.date}T${body.time}:00+05:30`)
    if (Number.isNaN(when.getTime())) throw bad('Invalid date or time')
    if (when.getTime() < Date.now() - DAY_MS || when.getTime() > Date.now() + 365 * DAY_MS) {
      throw bad('Please choose a date within the next year')
    }
  }
  const duration = Math.min(Math.max(parseInt(body.durationMinutes, 10) || 30, 5), 240)

  const result = await tx(async (c) => {
    const patient = (await c.query('SELECT name FROM patients WHERE patient_id = $1', [patientId])).rows[0]
    if (!patient) throw new ApiError(404, 'Patient not found')
    const doctor = (
      await c.query(`SELECT name FROM users WHERE uid = $1 AND is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') AND $2 = ANY(clinic_ids)`, [doctorId, clinicId])
    ).rows[0]
    if (!doctor) throw bad('Please choose a doctor')

    // one doctor, one slot per minute-key. Walk-ins just move to the next free minute.
    let key = slotKey(doctorId, when)
    for (let i = 0; ; i++) {
      const taken = await c.query('SELECT 1 FROM appointment_slots WHERE slot_key = $1', [key])
      if (!taken.rowCount) break
      if (!isWalkIn || i >= 10) throw new ApiError(409, 'This slot is already booked. Please choose another time.')
      when = new Date(when.getTime() + 60_000)
      key = slotKey(doctorId, when)
    }

    const token = await allocateAppointmentToken(c, clinicId, when, body.tokenNumber, isWalkIn)

    let category = null
    if (body.categoryId) {
      category = (await c.query('SELECT id, name, color FROM appointment_categories WHERE id = $1 AND is_active AND (clinic_id = $2 OR clinic_id IS NULL)', [body.categoryId, clinicId])).rows[0]
      if (!category) throw bad('Please choose a valid appointment category')
    }
    let referral = null
    if (body.referralSourceId) {
      referral = (await c.query('SELECT id, name FROM referral_sources WHERE id = $1 AND is_active', [body.referralSourceId])).rows[0]
      if (!referral) throw bad('Please choose a valid referral source')
    }
    let subtype = null
    if (body.referralSubType && referral) {
      if (referral.name.toLowerCase() === 'doctor') {
        const doctorRef = (await c.query("SELECT uid FROM users WHERE uid = $1 AND is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN')", [body.referralSubType])).rows[0]
        if (!doctorRef) throw bad('Please choose a valid referring doctor')
        subtype = doctorRef.uid
      } else if (referral.name.toLowerCase() === 'family') {
        subtype = (await c.query('SELECT id FROM referral_subtypes WHERE id = $1 AND is_active', [body.referralSubType])).rows[0]?.id
        if (!subtype) throw bad('Please choose a valid relationship')
      }
    }
    const appointmentId = await nextId(c, 'appointments', 'APT-')
    await c.query(
      `INSERT INTO appointments (appointment_id, patient_id, patient_name, clinic_id, doctor_id, doctor_name, appointment_date,
         duration_minutes, status, is_walk_in, token_number, planned_procedures, notes, created_by, updated_by,
         category_id, category_name, category_color, abha_id, referral_source_id, referral_sub_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14,$15,$16,$17,$18,$19,$20)`,
      [appointmentId, patientId, patient.name, clinicId, doctorId, doctor.name, when, duration,
        isWalkIn ? 'CONFIRMED' : 'SCHEDULED', isWalkIn, token,
        clean(body.plannedProcedures)?.slice(0, 500) || null, clean(body.notes)?.slice(0, 1000) || null, user.id,
        category?.id || null, category?.name || null, category?.color || null, clean(body.abhaId)?.slice(0, 50) || null, referral?.id || null, subtype],
    )
    const slot = await c.query(
      `INSERT INTO appointment_slots (slot_key, doctor_id, appointment_id) VALUES ($1,$2,$3)
       ON CONFLICT (slot_key) DO NOTHING RETURNING slot_key`,
      [key, doctorId, appointmentId],
    )
    if (!slot.rowCount) throw new ApiError(409, 'This slot is already booked. Please choose another time.')
    return { __status: 201, data: { appointmentId, tokenNumber: token, appointmentDate: when.toISOString() } }
  })
  await logActivity({ clinicId, type: isWalkIn ? 'PATIENT_CHECKIN' : 'APPOINTMENT_BOOKED',
    message: isWalkIn ? 'Walk-in appointment added' : 'Appointment booked', user, entityType: 'appointment',
    entityId: result.data.appointmentId, metadata: { patientId } })
  return result
}

export async function remindersList(user, query) {
  if (query.scope === 'sidebar') {
    const ids = calendarClinicIds(user, query.clinicId)
    const limit = 10
    const page = Math.min(100000, Math.max(1, Number.parseInt(query.page, 10) || 1))
    const doctorId = clean(query.doctorId) || null
    const { rows } = await db.query(
      `SELECT reminder_id, clinic_id, title, doctor_id, doctor_name, is_all_day, start_date, end_date,
              count(*) OVER() AS total_count
       FROM reminders WHERE clinic_id = ANY($1::text[]) AND ($2::text IS NULL OR doctor_id IS NULL OR doctor_id = $2)
       ORDER BY start_date DESC, reminder_id DESC LIMIT $3 OFFSET $4`, [ids, doctorId, limit, (page - 1) * limit],
    )
    return { reminders: rows, total: Number(rows[0]?.total_count || 0) }
  }
  const [start] = istDayRange(query.date || istDate(new Date()))
  const [, end] = istDayRange(query.endDate || query.date || istDate(new Date()))
  // Match the six-week calendar grid, including adjacent months.
  if (end <= start || end - start > 42 * DAY_MS) throw bad('Invalid reminder range')
  const ids = calendarClinicIds(user, query.clinicId)
  const { rows } = await db.query(
    `SELECT reminder_id, clinic_id, title, doctor_id, doctor_name, is_all_day, start_date, end_date
     FROM reminders WHERE clinic_id = ANY($1::text[]) AND start_date < $3 AND end_date >= $2 ORDER BY start_date`,
    [ids, start, end],
  )
  return { reminders: rows }
}

export async function appointmentUpdate(user, id, body) {
  assertClinic(user, body.clinicId)
  if (!DATE_RE.test(body.date || '') || !TIME_RE.test(body.time || '')) throw bad('Choose a date and time')
  istDayRange(body.date)
  const when = new Date(`${body.date}T${body.time}:00+05:30`)
  if (Number.isNaN(when.getTime())) throw bad('Invalid date or time')
  const duration = Number(body.durationMinutes)
  if (!Number.isInteger(duration) || duration < 5 || duration > 240) throw bad('Invalid duration')
  if (body.status && !APPT_STATUSES.includes(body.status)) throw bad('Invalid status')
  const result = await tx(async (c) => {
    const current = (await c.query('SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [id])).rows[0]
    if (!current) throw new ApiError(404, 'Appointment not found')
    assertClinic(user, current.clinic_id)
    const patient = (await c.query('SELECT name FROM patients WHERE patient_id = $1', [body.patientId])).rows[0]
    const doctor = (await c.query("SELECT name FROM users WHERE uid = $1 AND is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') AND $2 = ANY(clinic_ids)", [body.doctorId, body.clinicId])).rows[0]
    if (!patient || !doctor) throw bad('Choose a valid patient and doctor for this clinic')
    const category = body.categoryId ? (await c.query('SELECT id, name, color FROM appointment_categories WHERE id = $1 AND is_active AND (clinic_id = $2 OR clinic_id IS NULL)', [body.categoryId, body.clinicId])).rows[0] : null
    if (body.categoryId && !category) throw bad('Invalid appointment category')
    const referral = body.referralSourceId ? (await c.query('SELECT id, name FROM referral_sources WHERE id = $1 AND is_active', [body.referralSourceId])).rows[0] : null
    if (body.referralSourceId && !referral) throw bad('Invalid referral source')
    let subtype = null
    if (body.referralSubType && referral?.name.toLowerCase() === 'family') {
      subtype = (await c.query('SELECT id FROM referral_subtypes WHERE id = $1 AND is_active', [body.referralSubType])).rows[0]?.id
      if (!subtype) throw bad('Invalid relationship')
    } else if (body.referralSubType && referral?.name.toLowerCase() === 'doctor') {
      subtype = (await c.query("SELECT uid FROM users WHERE uid = $1 AND is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN')", [body.referralSubType])).rows[0]?.uid
      if (!subtype) throw bad('Invalid referring doctor')
    }
    const status = body.status || current.status
    const walkIn = typeof body.isWalkIn === 'boolean' ? body.isWalkIn : current.is_walk_in
    const token = body.tokenNumber === undefined && walkIn === current.is_walk_in ? current.token_number :
      await allocateAppointmentToken(c, body.clinicId, when, body.tokenNumber ?? current.token_number, walkIn && !current.is_walk_in, id)
    await c.query('DELETE FROM appointment_slots WHERE appointment_id = $1', [id])
    if (status !== 'CANCELLED') {
      const slot = await c.query('INSERT INTO appointment_slots (slot_key, doctor_id, appointment_id) VALUES ($1,$2,$3) ON CONFLICT (slot_key) DO NOTHING RETURNING slot_key', [slotKey(body.doctorId, when), body.doctorId, id])
      if (!slot.rowCount) throw new ApiError(409, 'This slot is already booked')
    }
    await c.query(`UPDATE appointments SET patient_id=$2, patient_name=$3, clinic_id=$4, doctor_id=$5, doctor_name=$6,
      appointment_date=$7, duration_minutes=$8, category_id=$9, category_name=$10, category_color=$11,
      abha_id=$12, referral_source_id=$13, referral_sub_type=$14, planned_procedures=$15, notes=$16,
      updated_by=$17, updated_at=now(), token_number=$18, status=$19, is_walk_in=$20 WHERE appointment_id=$1`,
    [id, body.patientId, patient.name, body.clinicId, body.doctorId, doctor.name, when, duration,
      category?.id || null, category?.name || null, category?.color || null, clean(body.abhaId)?.slice(0, 50) || null,
      referral?.id || null, subtype, clean(body.plannedProcedures)?.slice(0, 500) || null, clean(body.notes)?.slice(0, 1000) || null, user.id, token, status, walkIn])
    return { current, status }
  })
  if (result.status !== result.current.status && ACTIVITY[result.status]) {
    const [type, describe] = ACTIVITY[result.status]
    await logActivity({ clinicId: body.clinicId, type, message: describe(result.current), user, entityType: 'appointment', entityId: id, metadata: { patientId: body.patientId } })
  }
  return { success: true }
}

export async function reminderCreate(user, body) {
  assertClinic(user, body.clinicId)
  const title = clean(body.title)
  if (!title || title.length > 200) throw bad('Enter a reminder title of up to 200 characters')
  const allDay = body.isAllDay === true
  const parse = (value, end) => {
    if (typeof value !== 'string' || !(allDay ? DATE_RE : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).test(value)) throw bad('Choose a valid reminder date')
    const date = new Date(value + (allDay ? (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30') : ':00+05:30'))
    if (Number.isNaN(date.getTime())) throw bad('Choose a valid reminder date')
    return date
  }
  const start = parse(body.startDate, false)
  const end = parse(body.endDate || body.startDate, true)
  if (end < start) throw bad('End must be after start')
  return tx(async (c) => {
    let doctor = null
    if (body.doctorId) {
      doctor = (await c.query("SELECT uid, name FROM users WHERE uid = $1 AND is_active AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN') AND $2 = ANY(clinic_ids)", [body.doctorId, body.clinicId])).rows[0]
      if (!doctor) throw bad('Choose a valid doctor')
    }
    const id = await nextId(c, 'reminders', 'REM-')
    await c.query(
      `INSERT INTO reminders (reminder_id, clinic_id, title, doctor_id, doctor_name, is_all_day, start_date, end_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, body.clinicId, title, doctor?.uid || null, doctor?.name || null, allDay, start, end, user.id],
    )
    return { __status: 201, data: { reminderId: id } }
  })
}

export async function reminderDelete(user, id) {
  return tx(async (c) => {
    const row = (await c.query('SELECT clinic_id FROM reminders WHERE reminder_id = $1 FOR UPDATE', [id])).rows[0]
    if (!row) throw new ApiError(404, 'Reminder not found')
    assertClinic(user, row.clinic_id)
    await c.query('DELETE FROM reminders WHERE reminder_id = $1', [id])
    return { __status: 204 }
  })
}

const ACTIVITY = {
  WAITING: ['PATIENT_CHECKIN', (a) => `${a.patient_name} checked in (waiting) for appointment ${a.appointment_id}`],
  ENGAGED: ['PATIENT_CHECKIN', (a) => `${a.patient_name} is now with doctor for appointment ${a.appointment_id}`],
  IN_PROGRESS: ['PATIENT_CHECKIN', (a) => `${a.patient_name} checked in for appointment ${a.appointment_id}`],
  COMPLETED: ['APPOINTMENT_COMPLETED', (a) => `Appointment for ${a.patient_name} completed with ${a.doctor_name}`],
  NO_SHOW: ['APPOINTMENT_NO_SHOW', (a) => `${a.patient_name} marked as no-show for appointment ${a.appointment_id}`],
}

export async function appointmentStatus(user, id, body) {
  const status = body.status
  if (!APPT_STATUSES.includes(status)) throw bad('Invalid status')

  const appt = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [id])
    const a = rows[0]
    if (!a) throw new ApiError(404, 'Appointment not found')
    assertClinic(user, a.clinic_id)
    if (a.status === status) return a
    await c.query('UPDATE appointments SET status = $2, updated_at = now(), updated_by = $3 WHERE appointment_id = $1', [id, status, user.id])
    if (status === 'CANCELLED') {
      await c.query('DELETE FROM appointment_slots WHERE appointment_id = $1', [id]) // frees the time for someone else
    } else if (a.status === 'CANCELLED') {
      const slot = await c.query(
        `INSERT INTO appointment_slots (slot_key, doctor_id, appointment_id) VALUES ($1,$2,$3)
         ON CONFLICT (slot_key) DO NOTHING RETURNING slot_key`,
        [slotKey(a.doctor_id, new Date(a.appointment_date)), a.doctor_id, id],
      )
      if (!slot.rowCount) throw new ApiError(409, 'That time has been booked by someone else meanwhile.')
    }
    return { ...a, changed: true }
  })

  if (appt.changed && ACTIVITY[status]) {
    const [type, text] = ACTIVITY[status]
    await logActivity({ clinicId: appt.clinic_id, type, message: text(appt), user, entityType: 'appointment', entityId: id, metadata: { patientId: appt.patient_id } })
  }
  return { success: true, status }
}

// =====================================================================================
// Attendance
// =====================================================================================
export async function attendanceToday(user) {
  const dateString = istDate(new Date())
  const { rows } = await db.query(
    `SELECT record_id, clinic_id, date_string, clock_in, clock_out, hours_worked, status
     FROM attendance_records WHERE user_id = $1 AND date_string = $2`,
    [user.id, dateString],
  )
  return { dateString, records: rows }
}

export async function attendanceClock(user, body) {
  const manager = ['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST'].includes(user.role)
  const targetId = clean(body.targetUserId) || user.id
  if (targetId !== user.id && !manager) throw new ApiError(403, 'You cannot clock in other staff')
  if (targetId === user.id && !HR_ROLES.includes(user.role)) throw new ApiError(403, 'Attendance is not tracked for this account')
  if (body.action !== 'clock-in' && body.action !== 'clock-out') throw bad('Invalid action')
  assertClinic(user, body.clinicId)
  const now = new Date()
  const dateString = istDate(now)
  const recordId = `${targetId}_${body.clinicId}_${dateString}`
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [recordId])
    let subject = user
    if (targetId !== user.id) {
      const { rows: [staff] } = await c.query(`SELECT uid, name, role FROM users WHERE uid=$1 AND is_active
        AND (primary_clinic_id=$2 OR $2=ANY(clinic_ids))`, [targetId, body.clinicId])
      if (!staff || !HR_ROLES.includes(staff.role)) throw new ApiError(404, 'Eligible staff member not found in this clinic')
      subject = { id: staff.uid, name: staff.name, role: staff.role }
    }
    const { rows: [existing] } = await c.query('SELECT clock_in, clock_out FROM attendance_records WHERE record_id=$1 FOR UPDATE', [recordId])
    if (body.action === 'clock-in') {
      if (existing?.clock_in) throw new ApiError(409, 'Already clocked in today')
      await c.query(`INSERT INTO attendance_records (record_id,user_id,user_name,user_role,clinic_id,date,date_string,clock_in,
        status,recorded_by,updated_by,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$6,'PRESENT',$8,$8,$6,$6)
        ON CONFLICT (record_id) DO UPDATE SET clock_in=$6,status='PRESENT',updated_at=$6,updated_by=$8`,
      [recordId, subject.id, subject.name, subject.role, body.clinicId, now, dateString, user.id])
      return { success: true, action: 'clock-in', dateString }
    }
    if (!existing?.clock_in) throw bad('No clock-in found for today')
    if (existing.clock_out) throw new ApiError(409, 'Already clocked out today')
    const hours = hoursBetween(new Date(existing.clock_in), now)
    const status = hours >= 4 ? 'PRESENT' : 'HALF_DAY'
    await c.query(`UPDATE attendance_records SET clock_out=$2,hours_worked=$3,status=$4,updated_at=$2,updated_by=$5 WHERE record_id=$1`,
      [recordId, now, hours, status, user.id])
    return { success: true, action: 'clock-out', hoursWorked: hours, status }
  })
}

/** Team attendance for one day (admins). Clinic admins only see their own clinics. */
export async function attendanceList(user, { query }) {
  if (!['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST'].includes(user.role)) throw new ApiError(403, 'Attendance board access required')
  const date = query.date || istDate(new Date())
  const parsed = new Date(date + 'T12:00:00+05:30')
  if (!DATE_RE.test(date) || Number.isNaN(parsed.getTime()) || istDate(parsed) !== date) throw bad('Invalid date')
  const clinicId = query.clinicId || user.primaryClinicId
  assertClinic(user, clinicId)
  const { rows } = await db.query(`SELECT u.uid AS user_id,u.name AS user_name,u.role AS user_role,
    $2::text AS clinic_id,$1::text AS date_string,a.record_id,a.clock_in,a.clock_out,a.hours_worked,
    COALESCE(a.status,'ABSENT') AS status,COALESCE(a.has_correction_request,false) AS has_correction_request
    FROM users u LEFT JOIN attendance_records a ON a.user_id=u.uid AND a.clinic_id=$2 AND a.date_string=$1
    WHERE u.is_active AND (u.primary_clinic_id=$2 OR $2=ANY(u.clinic_ids))
    AND u.role IN ('CLINIC_ADMIN','GENERAL_DOCTOR','ASSISTANT_DOCTOR','RECEPTIONIST') ORDER BY u.name`, [date, clinicId])
  return { date, records: rows }
}

// =====================================================================================
// Leaves
// =====================================================================================
const LEAVE_TYPES = ['FULL_DAY', 'HALF_DAY', 'EMERGENCY', 'SICK', 'PERMISSION']
const LEAVE_COLS = `leave_id, user_id, user_name, user_role, requester_role, clinic_id, leave_type, start_date, end_date,
  total_days, half_day_slot, reason, status, applied_at, reviewed_by_name, reviewed_at, review_notes`

export async function leavesList(user, { query }) {
  const params = []
  const where = []
  const onlyMine = !isAdminRole(user) || query.mine === 'true'
  if (onlyMine) {
    params.push(user.id)
    where.push(`user_id = $${params.length}`)
  } else if (user.role !== 'SUPER_ADMIN') {
    params.push(myClinics(user))
    where.push(`clinic_id = ANY($${params.length})`)
    where.push(`requester_role NOT IN ('CLINIC_ADMIN','SUPER_ADMIN')`) // a clinic admin cannot review admin leave
  }
  if (!onlyMine && query.clinicId) {
    assertClinic(user, query.clinicId)
    params.push(query.clinicId)
    where.push('clinic_id = $' + params.length)
  }
  if (query.status && ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(query.status)) {
    params.push(query.status)
    where.push(`status = $${params.length}`)
  }
  const { rows } = await db.query(
    `SELECT ${LEAVE_COLS} FROM leaves ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY applied_at DESC LIMIT 100`,
    params,
  )
  return { leaves: rows }
}

export async function leaveCreate(user, body) {
  if (!HR_ROLES.includes(user.role)) throw new ApiError(403, 'Leave is not tracked for this account')
  const { leaveType, startDate, endDate } = body
  if (!LEAVE_TYPES.includes(leaveType)) throw bad('Please choose a leave type')
  if (!DATE_RE.test(startDate || '') || !DATE_RE.test(endDate || '')) throw bad('Please choose the dates')
  assertClinic(user, body.clinicId)

  const start = new Date(`${startDate}T00:00:00Z`) // same storage as the desktop app
  const end = new Date(`${endDate}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw bad('Invalid dates')
  if (end < start) throw bad('The end date cannot be before the start date')
  const days = Math.round((end - start) / DAY_MS) + 1
  if (days > 60) throw bad('A single request can cover at most 60 days')

  let halfDaySlot = null
  if (leaveType === 'HALF_DAY') {
    if (days !== 1) throw bad('A half day leave must be a single day')
    if (!['MORNING', 'AFTERNOON'].includes(body.halfDaySlot)) throw bad('Please choose morning or afternoon')
    halfDaySlot = body.halfDaySlot
  }
  const totalDays = leaveType === 'HALF_DAY' ? 0.5 : days
  const reason = clean(body.reason)?.slice(0, 500) || null

  return tx(async (c) => {
    const overlap = await c.query(
      `SELECT 1 FROM leaves WHERE user_id = $1 AND status IN ('PENDING','APPROVED') AND start_date <= $3 AND end_date >= $2 LIMIT 1`,
      [user.id, start, end],
    )
    if (overlap.rowCount) throw new ApiError(409, 'You already have a leave request for these dates')

    const leaveId = await nextId(c, 'leaves', 'LV-')
    await c.query(
      `INSERT INTO leaves (leave_id, user_id, user_name, user_role, requester_role, clinic_id, leave_type, start_date, end_date,
         total_days, half_day_slot, reason, status, applied_at)
       VALUES ($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10,$11,'PENDING',now())`,
      [leaveId, user.id, user.name, user.role, body.clinicId, leaveType, start, end, totalDays, halfDaySlot, reason],
    )
    const admins = await c.query(
      `SELECT uid FROM users WHERE is_active AND role IN ('SUPER_ADMIN','CLINIC_ADMIN') AND (primary_clinic_id = $1 OR $1 = ANY(clinic_ids))`,
      [body.clinicId],
    )
    for (const a of admins.rows) {
      if (a.uid === user.id) continue
      await notifyUser(c, {
        userId: a.uid, type: 'LEAVE_REQUEST', title: 'New Leave Request',
        message: `${user.name} applied for ${leaveType} (${start.toDateString()} to ${end.toDateString()})`,
        link: '/hr/leaves/review', clinicId: body.clinicId,
      })
    }
    return { __status: 201, data: { leaveId } }
  })
}

export async function leaveReview(user, id, body) {
  const action = body.action
  if (action !== 'APPROVED' && action !== 'REJECTED') throw bad('Invalid action')

  return tx(async (c) => {
    const leave = (await c.query('SELECT * FROM leaves WHERE leave_id = $1 FOR UPDATE', [id])).rows[0]
    if (!leave) throw new ApiError(404, 'Leave request not found')
    if (leave.status !== 'PENDING') throw new ApiError(409, 'This request was already reviewed')
    if (leave.user_id === user.id) throw new ApiError(403, 'You cannot review your own leave request')
    if (user.role !== 'SUPER_ADMIN') {
      if (!myClinics(user).includes(leave.clinic_id)) throw new ApiError(403, 'You do not have access to this clinic')
      if (leave.requester_role === 'CLINIC_ADMIN' || leave.requester_role === 'SUPER_ADMIN') {
        throw new ApiError(403, 'Only the Super Admin can review admin leave requests')
      }
    }

    await c.query(
      `UPDATE leaves SET status = $2, reviewed_by = $3, reviewed_by_name = $4, reviewed_at = now(), review_notes = $5 WHERE leave_id = $1`,
      [id, action, user.id, user.name, clean(body.reviewNotes)?.slice(0, 500) || null],
    )

    if (action === 'APPROVED') {
      // approved leave shows up as ON_LEAVE in attendance (and payroll) - same as the desktop app
      const first = new Date(leave.start_date)
      const last = new Date(leave.end_date)
      const seen = new Set()
      for (let t = first.getTime(); t <= last.getTime() && seen.size < 70; t += DAY_MS) {
        const ds = istDate(new Date(t))
        if (seen.has(ds)) continue
        seen.add(ds)
        await c.query(
          `INSERT INTO attendance_records (record_id, user_id, user_name, user_role, clinic_id, date, date_string, status,
             recorded_by, updated_by, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'ON_LEAVE',$8,$8,now(),now()) ON CONFLICT (record_id) DO NOTHING`,
          [`${leave.user_id}_${leave.clinic_id}_${ds}`, leave.user_id, leave.user_name, leave.user_role, leave.clinic_id, new Date(ds), ds, user.id],
        )
      }
    }

    await notifyUser(c, {
      userId: leave.user_id, type: 'LEAVE_UPDATE', title: `Leave ${action.toLowerCase()}`,
      message: `Your ${leave.leave_type} request (${leave.leave_id}) was ${action.toLowerCase()} by ${user.name}`,
      link: '/hr/leaves', clinicId: leave.clinic_id,
    })
    return { success: true, status: action }
  })
}

export async function leaveCancel(user, id) {
  const { rowCount } = await db.query(
    `UPDATE leaves SET status = 'CANCELLED' WHERE leave_id = $1 AND user_id = $2 AND status = 'PENDING'`,
    [id, user.id],
  )
  if (!rowCount) throw new ApiError(409, 'Only your own pending requests can be cancelled')
  return { success: true, status: 'CANCELLED' }
}

// =====================================================================================
// Staff accounts (Clinic Admin creates them - this is the "second admin" of the app)
// =====================================================================================
const tempPassword = () => `${crypto.randomBytes(9).toString('base64url')}aZ7!` // always has upper, lower, digit, symbol
const clerkMessage = (e, fallback) => e?.errors?.[0]?.longMessage || e?.errors?.[0]?.message || fallback

export async function staffList(user) {
  const params = []
  let where = 'true'
  if (user.role !== 'SUPER_ADMIN') {
    params.push(myClinics(user))
    where += ` AND role <> 'SUPER_ADMIN' AND clinic_ids && $1::text[]`
  }
  const { rows } = await db.query(
    `SELECT uid, name, email, phone, role, primary_clinic_id, clinic_ids, lab_id, vendor_id, is_active, created_at
     FROM users WHERE ${where} ORDER BY is_active DESC, name`,
    params,
  )
  return { staff: rows.map((r) => ({ id: r.uid, name: r.name, email: r.email, phone: r.phone, role: r.role,
    primaryClinicId: r.primary_clinic_id, clinicIds: r.clinic_ids || [], labId: r.lab_id, vendorId: r.vendor_id, isActive: r.is_active, createdAt: r.created_at })) }
}

export async function staffCreate(actor, body) {
  const name = clean(body.name)
  const email = (clean(body.email) || '').toLowerCase()
  const phone = clean(body.phone)
  const role = body.role
  if (!name || name.length < 2 || name.length > 100) throw bad('Please enter the full name')
  if (!EMAIL_RE.test(email)) throw bad('Please enter a valid email address')
  if (phone && !PHONE_RE.test(phone)) throw bad('Please enter a valid phone number')

  const creatable = actor.role === 'SUPER_ADMIN' ? [...CREATABLE_BY_CLINIC_ADMIN, 'SUPER_ADMIN', 'CLINIC_ADMIN', 'LAB_TECHNICIAN', 'VENDOR'] : CREATABLE_BY_CLINIC_ADMIN
  if (!creatable.includes(role)) throw new ApiError(403, 'You cannot create this type of account')

  const labId = role === 'LAB_TECHNICIAN' ? clean(body.labId) : null
  if (role === 'LAB_TECHNICIAN' && (!labId || !(await db.query('SELECT 1 FROM labs WHERE lab_id=$1 AND is_active', [labId])).rowCount)) throw bad('Please select an active lab')
  const clinicIds = role === 'LAB_TECHNICIAN' ? [] : Array.isArray(body.clinicIds) ? [...new Set(body.clinicIds)] : []
  if ((role !== 'LAB_TECHNICIAN' && !clinicIds.length) || clinicIds.some((id) => !CLINICS.some((c) => c.clinicId === id))) throw bad('Please choose at least one clinic')
  if (clinicIds.some((id) => !myClinics(actor).includes(id))) throw new ApiError(403, 'You can only add staff to your own clinics')
  const primaryClinicId = clinicIds.includes(body.primaryClinicId) ? body.primaryClinicId : clinicIds[0] || null
  const requestedVendorId = role === 'VENDOR' ? clean(body.vendorId) : null
  if (requestedVendorId && !(await db.query('SELECT 1 FROM vendors WHERE vendor_id=$1 AND is_active', [requestedVendorId])).rowCount) throw bad('Choose an active vendor')

  if (DEMO_ENABLED) {
    if ((await db.query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount) throw new ApiError(409, `A user with email ${email} already exists.`)
    const uid = `demo_${crypto.randomBytes(4).toString('hex')}`
    await db.query(
      `INSERT INTO users (uid, name, email, phone, role, primary_clinic_id, clinic_ids, is_active, created_by, lab_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9)`,
      [uid, name, email, phone || '', role, primaryClinicId, clinicIds, actor.id, labId],
    )
    return { __status: 201, data: { id: uid, tempPassword: DEMO_NOTE } }
  }

  const clerkClient = getClerk()
  const existing = await clerkClient.users.getUserList({ emailAddress: [email] })
  if (existing.totalCount > 0) throw new ApiError(409, `A user with email ${email} already exists.`)
  if ((await db.query('SELECT 1 FROM users WHERE email=$1', [email])).rowCount) throw new ApiError(409, 'A clinic record already uses this email. Reconcile it before creating an account.')

  const password = tempPassword()
  const [firstName, ...rest] = name.split(/\s+/)
  let created
  try {
    created = await clerkClient.users.createUser({
      emailAddress: [email], password, firstName, lastName: rest.join(' ') || undefined,
      publicMetadata: { role, clinicIds, primaryClinicId, labId, vendorId: requestedVendorId },
    })
  } catch (e) {
    throw new ApiError(422, clerkMessage(e, 'Could not create the account'))
  }

  try {
    const vendorId = await tx(async (c) => {
      let linkedVendor = requestedVendorId
      if (role === 'VENDOR' && !linkedVendor) {
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['vendor:' + name.toLowerCase()])
        if ((await c.query('SELECT 1 FROM vendors WHERE lower(name)=lower($1)', [name])).rowCount) throw new ApiError(409, 'A vendor with this name exists. Link it instead.')
        linkedVendor = await nextId(c, 'vendors', 'VND-', 4)
        await c.query('INSERT INTO vendors (vendor_id,name,clinic_id,is_active,created_by) VALUES ($1,$2,$3,true,$4)', [linkedVendor, name, primaryClinicId, actor.id])
      }
      await c.query(`INSERT INTO users (uid, name, email, phone, role, primary_clinic_id, clinic_ids, is_active, created_by, lab_id, vendor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10)`,
      [created.id, name, email, phone || '', role, primaryClinicId, clinicIds, actor.id, labId, linkedVendor])
      if (role === 'VENDOR' && linkedVendor !== requestedVendorId) {
        await clerkClient.users.updateUserMetadata(created.id, { publicMetadata: { vendorId: linkedVendor } })
      }
      return linkedVendor
    })
  } catch (e) {
    await clerkClient.users.deleteUser(created.id).catch(() => {}) // never leave a login without a clinic record
    throw e
  }
  return { __status: 201, data: { id: created.id, tempPassword: password, vendorId } }
}

async function manageable(actor, uid) {
  const { rows } = await db.query('SELECT uid, role, clinic_ids FROM users WHERE uid = $1', [uid])
  const target = rows[0]
  if (!target) throw new ApiError(404, 'Staff member not found')
  if (target.uid === actor.id) throw bad('You cannot change your own account here')
  if (target.role === 'SUPER_ADMIN') throw new ApiError(403, 'This account cannot be changed')
  if (actor.role !== 'SUPER_ADMIN') {
    if (['CLINIC_ADMIN', 'VENDOR', 'LAB_TECHNICIAN'].includes(target.role)) throw new ApiError(403, 'Only the Super Admin can change this account')
    if (!target.clinic_ids.some((id) => myClinics(actor).includes(id))) throw new ApiError(403, 'This person is not in your clinic')
  }
  return target
}

export async function staffSetActive(actor, uid, active) {
  await manageable(actor, uid)
  await db.query('UPDATE users SET is_active = $2 WHERE uid = $1', [uid, active === true])
  if (!DEMO_ENABLED) {
    try {
      const clerkClient = getClerk()
      await (active === true ? clerkClient.users.unbanUser(uid) : clerkClient.users.banUser(uid)) // ends their sessions at once
    } catch (e) {
      console.error('Clerk ban/unban failed (account is still blocked by our database):', e?.message)
    }
  }
  forgetUser(uid)
  return { success: true, isActive: active === true }
}

export async function staffUpdate(actor, uid, body) {
  const form = staffAssignment(actor, body)
  await tx(async (c) => {
    const target = (await c.query('SELECT uid, role, is_active FROM users WHERE uid=$1 FOR UPDATE', [uid])).rows[0]
    if (!target) throw new ApiError(404, 'Staff member not found')
    assertStaffEditTarget(actor, target, form)
    if (form.labId && !(await c.query('SELECT 1 FROM labs WHERE lab_id=$1 AND is_active', [form.labId])).rowCount) throw bad('Choose an active lab')
    if (form.vendorId && !(await c.query('SELECT 1 FROM vendors WHERE vendor_id=$1 AND is_active', [form.vendorId])).rowCount) throw bad('Choose an active vendor')
    await c.query(`UPDATE users SET name=$2, phone=$3, role=$4, clinic_ids=$5, primary_clinic_id=$6, lab_id=$7, vendor_id=$8 WHERE uid=$1`,
      [uid, form.name, form.phone, form.role, form.clinicIds, form.primaryClinicId, form.labId, form.vendorId])
    if (!DEMO_ENABLED) {
      const client = getClerk()
      const [firstName, ...rest] = form.name.split(/\s+/)
      try {
        await client.users.updateUser(uid, { firstName, lastName: rest.join(' ') })
        await client.users.updateUserMetadata(uid, { publicMetadata: {
          role: form.role, clinicIds: form.clinicIds, primaryClinicId: form.primaryClinicId,
          labId: form.labId, vendorId: form.vendorId, isActive: target.is_active,
        } })
      } catch (error) {
        throw new ApiError(502, clerkMessage(error, 'Could not update the Clerk account'))
      }
    }
  })
  forgetUser(uid)
  return { success: true }
}

export async function staffResetPassword(actor, uid) {
  await manageable(actor, uid)
  if (DEMO_ENABLED) return { tempPassword: DEMO_NOTE }
  const password = tempPassword()
  try {
    await getClerk().users.updateUser(uid, { password })
  } catch (e) {
    throw new ApiError(422, clerkMessage(e, 'Could not reset the password'))
  }
  return { tempPassword: password }
}
