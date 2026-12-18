import { db, tx } from './db.js'
import { ApiError, bad, clean, PHONE_RE } from './util.js'
import { assertClinic, assertRecordClinic, nextId, logActivity } from './clinic.js'
import { baselineVitals, validateReferringPatient } from './patient-profile.js'
import { prescriptionMedicines } from './prescription-medicines.js'
import { CLINIC_ROLES } from './roles.js'
import { patientSectionPage } from './patient-section-page.js'

/**
 * Clinical side (Phase 2): patient edit, clinical notes, visits, prescriptions, drugs, templates.
 * Same tables as the desktop clinic system. NOTE: jsonb columns always get JSON.stringify(...)
 * (the pg driver would otherwise send a JS array as a Postgres array, which is not JSON).
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const GENDERS = ['MALE', 'FEMALE', 'OTHER']
const BLOOD_GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'A1+', 'A1-', 'A1B+', 'A1B-', 'A2+', 'A2-', 'A2B+', 'A2B-', 'B1+']
const DOCTOR_ROLES = ['GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'CLINIC_ADMIN', 'SUPER_ADMIN']

const text = (v, max = 500) => {
  const s = clean(v)
  return s ? String(s).slice(0, max) : null
}
const list = (v, { max = 30, len = 200 } = {}) =>
  (Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, len))
const num = (v, lo, hi) => {
  if (v === '' || v == null) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null
}
const dateOrNull = (v) => {
  if (!v) return null
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) throw bad('Invalid date')
  return d
}
const rand = () => Math.random().toString(36).slice(2, 8)
const noteText = (value) => {
  if (String(value || '').length > 30000) throw bad('Clinical notes must be 30,000 characters or fewer')
  return text(value, 30000)
}

/** The doctor a record is written for: yourself, or another active doctor you picked. */
async function resolveDoctor(c, user, doctorId) {
  if (!doctorId || doctorId === user.id) return { id: user.id, name: user.name }
  const { rows } = await c.query(`SELECT uid, name FROM users WHERE uid = $1 AND is_active AND role = ANY($2)`, [doctorId, DOCTOR_ROLES])
  if (!rows[0]) throw bad('Please choose a valid doctor')
  return { id: rows[0].uid, name: rows[0].name }
}

export async function clinicalDoctors(user, clinicId) {
  const clinic = clinicId || user.primaryClinicId
  assertClinic(user, clinic)
  const { rows } = await db.query(`SELECT uid AS id, name, role FROM users
    WHERE is_active AND role::text = ANY($1::text[]) AND $2 = ANY(clinic_ids) ORDER BY name`, [DOCTOR_ROLES, clinic])
  return rows
}

async function patientName(c, patientId) {
  const { rows } = await c.query('SELECT name FROM patients WHERE patient_id = $1', [patientId])
  if (!rows[0]) throw new ApiError(404, 'Patient not found')
  return rows[0].name
}

// ===================================================================== patient edit
export async function patientUpdate(user, id, body) {
  const patient = await db.query('SELECT registered_clinic_id FROM patients WHERE patient_id = $1', [id])
  if (!patient.rows[0]) throw new ApiError(404, 'Patient not found')
  // Patient profiles are shared across clinics in the reference system.
  if (!CLINIC_ROLES.includes(user.role)) throw new ApiError(403, 'Staff access required')

  const sets = []
  const params = [id]
  const add = (col, val, cast = '') => {
    params.push(val)
    sets.push(`${col} = $${params.length}${cast}`)
  }
  if (body.name !== undefined) {
    const n = text(body.name, 100)
    if (!n) throw bad('Name cannot be empty')
    add('name', n)
  }
  if (body.gender !== undefined) {
    if (!GENDERS.includes(body.gender)) throw bad('Invalid gender')
    add('gender', body.gender)
  }
  if (body.practoPatientId !== undefined) add('practo_patient_id', text(body.practoPatientId, 100))
  if (body.dateOfBirth !== undefined) add('date_of_birth', dateOrNull(body.dateOfBirth))
  if (body.age !== undefined) add('age', num(body.age, 0, 120))
  if (body.anniversary !== undefined) add('anniversary', dateOrNull(body.anniversary))
  if (body.primaryPhone !== undefined) {
    const p = text(body.primaryPhone, 20)
    if (!p || !PHONE_RE.test(p)) throw bad('Please enter a valid phone number')
    add('primary_phone', p)
  }
  if (body.secondaryPhone !== undefined) {
    const p = text(body.secondaryPhone, 20)
    if (p && !PHONE_RE.test(p)) throw bad('Please enter a valid second phone number')
    add('secondary_phone', p)
  }
  if (body.email !== undefined) {
    const e = text(body.email, 120)
    if (e && !EMAIL_RE.test(e)) throw bad('Invalid email address')
    add('email', e)
  }
  if (body.bloodGroup !== undefined) {
    const b = text(body.bloodGroup, 5)
    if (b && !BLOOD_GROUPS.includes(b)) throw bad('Invalid blood group')
    add('blood_group', b)
  }
  if (body.languagePreference !== undefined) add('language_preference', text(body.languagePreference, 40) || 'English')
  if (body.baselineVitals !== undefined) {
    const vitals = baselineVitals(body.baselineVitals)
    add('baseline_vitals', vitals ? JSON.stringify(vitals) : null, '::jsonb')
  }
  if (body.referredPatientId !== undefined) {
    const referringId = text(body.referredPatientId, 120)
    await validateReferringPatient(db, id, referringId)
    add('referred_patient_id', referringId)
  }
  if (body.referredRelation !== undefined) add('referred_relation', text(body.referredRelation, 120))
  if (body.referredById !== undefined || body.referredByName !== undefined) {
    const sourceId = text(body.referredById, 120)
    let sourceName = text(body.referredByName, 120)
    if (sourceId) {
      const source = await db.query('SELECT name FROM referral_sources WHERE id = $1 AND is_active', [sourceId])
      if (!source.rows[0]) throw bad('Please choose a valid referral source')
      sourceName = source.rows[0].name
    }
    add('referred_by_id', sourceId)
    add('referred_by_name', sourceName)
  }
  if (body.address !== undefined) {
    const a = body.address || {}
    const addr = { street: String(a.street || '').slice(0, 120), locality: String(a.locality || '').slice(0, 120), city: String(a.city || '').slice(0, 80), pincode: String(a.pincode || '').slice(0, 10) }
    add('address', addr.street || addr.locality || addr.city || addr.pincode ? JSON.stringify(addr) : null, '::jsonb')
  }
  if (body.medicalHistory !== undefined) add('medical_history', list(body.medicalHistory))
  if (body.pastDiseases !== undefined) add('past_diseases', list(body.pastDiseases))
  if (body.groups !== undefined) {
    const groups = list(body.groups, { max: 30, len: 120 })
    if (groups.length) {
      const validGroups = await db.query(
        'SELECT name FROM patient_groups WHERE name = ANY($1::text[]) AND clinic_id = $2',
        [groups, patient.rows[0].registered_clinic_id],
      )
      if (validGroups.rowCount !== groups.length) throw bad('Please choose valid patient groups')
    }
    add('"groups"', groups)
  }
  if (body.allergies !== undefined) add('allergies', list(body.allergies, { max: 20, len: 60 }))
  if (body.otherHistory !== undefined) add('other_history', text(body.otherHistory, 1000))
  if (body.previousMedicineIntake !== undefined) add('previous_medicine_intake', text(body.previousMedicineIntake, 1000))
  if (body.generalNotes !== undefined) add('general_notes', text(body.generalNotes, 2000))
  if (!sets.length) throw bad('Nothing to update')

  params.push(user.id)
  const { rowCount } = await db.query(`UPDATE patients SET ${sets.join(', ')}, updated_at = now(), updated_by = $${params.length} WHERE patient_id = $1`, params)
  if (!rowCount) throw new ApiError(404, 'Patient not found')
  return { success: true }
}

// ===================================================================== clinical notes
const NOTE_COLS = 'note_id, patient_id, clinic_id, doctor_id, doctor_name, date, chief_complaints, observations, diagnoses, investigations, notes, created_at'

export async function notesList(patientId, query = {}) {
  const notePage = patientSectionPage(query.notePage)
  const visitPage = patientSectionPage(query.visitPage)
  const paging = (page) => page ? `LIMIT ${page.limit} OFFSET ${page.offset}` : 'LIMIT 200'
  const [notes, visits] = await Promise.all([
    db.query(`SELECT ${NOTE_COLS} FROM clinical_notes WHERE patient_id = $1 ORDER BY date DESC, note_id DESC ${paging(notePage)}`, [patientId]),
    db.query(`SELECT visit_id,clinic_id,visit_date,chief_complaint,diagnosis,treatment_given,additional_notes,
      injection_given,vital_signs,doctors_involved FROM visits WHERE patient_id=$1 AND
      (NULLIF(trim(chief_complaint),'') IS NOT NULL OR NULLIF(trim(diagnosis),'') IS NOT NULL OR
       NULLIF(trim(treatment_given),'') IS NOT NULL OR NULLIF(trim(additional_notes),'') IS NOT NULL)
      ORDER BY visit_date DESC, visit_id DESC ${paging(visitPage)}`, [patientId]),
  ])
  return {
    notes: notePage ? notes.rows.slice(0, notePage.size) : notes.rows,
    visits: visitPage ? visits.rows.slice(0, visitPage.size) : visits.rows,
    notesHasMore: Boolean(notePage && notes.rows.length > notePage.size),
    visitsHasMore: Boolean(visitPage && visits.rows.length > visitPage.size),
  }
}

export async function noteCreate(user, patientId, body) {
  assertClinic(user, body.clinicId)
  const result = await tx(async (c) => {
    await patientName(c, patientId)
    const doctor = await resolveDoctor(c, user, body.doctorId)
    const noteId = `cn_${Date.now()}_${rand()}`
    await c.query(
      `INSERT INTO clinical_notes (note_id, patient_id, clinic_id, doctor_id, doctor_name, date, chief_complaints, observations,
         diagnoses, investigations, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12)`,
      [noteId, patientId, body.clinicId, doctor.id, doctor.name, dateOrNull(body.date) || new Date(),
        JSON.stringify(list(body.chiefComplaints)), JSON.stringify(list(body.observations)), JSON.stringify(list(body.diagnoses)),
        JSON.stringify(list(body.investigations)), noteText(body.notes), user.id],
    )
    return { __status: 201, data: { noteId } }
  })
  await logActivity({ clinicId: body.clinicId, type: 'CLINICAL_NOTE_CREATED', message: 'Clinical note created', user,
    entityType: 'clinical_note', entityId: result.data.noteId, metadata: { patientId } })
  return result
}

export async function noteUpdate(user, noteId, body) {
  await assertRecordClinic(user, 'clinical_notes', 'note_id', noteId)
  const doctor = body.doctorId ? await resolveDoctor(db, user, body.doctorId) : null
  const { rowCount } = await db.query(
    `UPDATE clinical_notes SET
       doctor_id = COALESCE($2, doctor_id), doctor_name = COALESCE($3, doctor_name), date = COALESCE($4, date),
       chief_complaints = $5::jsonb, observations = $6::jsonb, diagnoses = $7::jsonb, investigations = $8::jsonb,
       notes = $9, updated_at = now()
     WHERE note_id = $1`,
    [noteId, doctor?.id || null, doctor?.name || null, dateOrNull(body.date), JSON.stringify(list(body.chiefComplaints)),
      JSON.stringify(list(body.observations)), JSON.stringify(list(body.diagnoses)), JSON.stringify(list(body.investigations)), noteText(body.notes)],
  )
  if (!rowCount) throw new ApiError(404, 'Note not found')
  return { success: true }
}

export async function noteDelete(user, noteId) {
  await assertRecordClinic(user, 'clinical_notes', 'note_id', noteId)
  const { rowCount } = await db.query('DELETE FROM clinical_notes WHERE note_id = $1', [noteId])
  if (!rowCount) throw new ApiError(404, 'Note not found')
  return { __status: 204 }
}

// ===================================================================== lookups (suggestions) and drugs
const LOOKUP_CATEGORIES = ['complaint', 'observation', 'diagnosis', 'investigation', 'note']

export async function lookupsList({ query }) {
  if (!LOOKUP_CATEGORIES.includes(query.category)) throw bad('Missing or invalid category')
  const params = [query.category]
  let extra = ''
  const q = (query.search || '').trim().slice(0, 60)
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
    extra = ' AND name ILIKE $2'
  }
  const { rows } = await db.query(`SELECT id, category, name FROM clinical_note_lookups WHERE category = $1 AND is_active${extra} ORDER BY name LIMIT 30`, params)
  return { lookups: rows }
}

export async function lookupCreate(user, body) {
  const name = text(body.name, 120)
  if (!name || !LOOKUP_CATEGORIES.includes(body.category)) throw bad('Missing category or name')
  if (body.clinicId) assertClinic(user, body.clinicId)
  const dup = await db.query('SELECT id, category, name FROM clinical_note_lookups WHERE category = $1 AND lower(name) = lower($2) LIMIT 1', [body.category, name])
  if (dup.rowCount) return { lookup: dup.rows[0] }
  const id = `custom_${Date.now()}_${rand()}`
  await db.query('INSERT INTO clinical_note_lookups (id, category, name, clinic_id, is_active) VALUES ($1,$2,$3,$4,true)', [id, body.category, name, body.clinicId || user.primaryClinicId || null])
  return { __status: 201, data: { lookup: { id, category: body.category, name } } }
}

export async function drugsList({ user, query }) {
  const clinicId = query.clinicId || user.primaryClinicId
  assertClinic(user, clinicId)
  const params = [clinicId]
  let extra = ''
  const q = (query.search || '').trim().slice(0, 60)
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
    extra = ' AND name ILIKE $2'
  }
  const order = query.sort === 'recent' ? 'created_at DESC NULLS LAST, name, id' : 'name, id'
  const page = patientSectionPage(query.page)
  const paging = page ? `LIMIT ${page.limit} OFFSET ${page.offset}` : 'LIMIT 100'
  const { rows } = await db.query(
    `SELECT id, name, default_strength, default_strength_unit, default_duration, default_duration_unit, default_frequency
     FROM drugs WHERE is_active AND (clinic_id IS NULL OR clinic_id=$1)${extra} ORDER BY ${order} ${paging}`,
    params,
  )
  return { drugs: page ? rows.slice(0, page.size) : rows, hasMore: Boolean(page && rows.length > page.size) }
}

export async function drugCreate(user, body) {
  const clinicId = body.clinicId || user.primaryClinicId
  assertClinic(user, clinicId)
  const name = text(body.name, 120)
  if (!name) throw bad('Drug name is required')
  const baseId = `drug_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48)}`
  if (baseId === 'drug_') throw bad('Drug name must contain letters or numbers')
  const insert = (id) => db.query(
    `INSERT INTO drugs (id, name, default_strength, default_strength_unit, default_duration, default_duration_unit, default_frequency, clinic_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    [id, name, text(body.defaultStrength, 30), text(body.defaultStrengthUnit, 20), text(body.defaultDuration, 30), text(body.defaultDurationUnit, 20), text(body.defaultFrequency, 40), clinicId],
  )
  const find = (id) => db.query('SELECT * FROM drugs WHERE id=$1 AND is_active AND (clinic_id IS NULL OR clinic_id=$2)', [id, clinicId])
  await insert(baseId)
  let { rows: [drug] } = await find(baseId)
  if (!drug) {
    const scopedId = baseId + '_' + clinicId
    await insert(scopedId)
    ;({ rows: [drug] } = await find(scopedId))
  }
  if (!drug) throw new ApiError(409, 'This drug name is already registered outside this clinic')
  return { __status: 201, data: { drug } }
}

// ===================================================================== prescriptions
function medicines(body) {
  const rows = Array.isArray(body.medicines) ? body.medicines : []
  if (!rows.length || rows.some((m) => !String(m?.drugName || '').trim())) throw bad('At least one medicine with a name is required')
  if (rows.length > 30) throw bad('Too many medicines in one prescription')
  const f = (v, n = 60) => (v ? String(v).trim().slice(0, n) || null : null)
  return rows.map((m) => ({
    drugName: String(m.drugName).trim().slice(0, 120), strength: f(m.strength), strengthUnit: f(m.strengthUnit, 20),
    duration: f(m.duration, 20), durationUnit: f(m.durationUnit, 20), morning: f(m.morning, 10), noon: f(m.noon, 10), night: f(m.night, 10),
    beforeAfterFood: f(m.beforeAfterFood, 30), instruction: f(m.instruction, 300),
    ...(f(m.legacyFrequency, 60) ? { legacyFrequency: f(m.legacyFrequency, 60) } : {}),
  }))
}
// the older "drugs" column the desktop app still reads
const legacyDrugs = (meds) =>
  meds.map((m) => ({
    drugName: m.drugName,
    dosage: [m.strength, m.strengthUnit].filter(Boolean).join(' ') || null,
    frequency: m.legacyFrequency || ([m.morning, m.noon, m.night].some(Boolean) ? [m.morning || '0', m.noon || '0', m.night || '0'].join('-') : null),
    duration: [m.duration, m.durationUnit].filter(Boolean).join(' ') || m.duration,
    instructions: m.instruction,
  }))

export async function rxList(patientId, query = {}, prescriptionId = null) {
  const page = prescriptionId ? null : patientSectionPage(query.page)
  const filter = prescriptionId ? 'AND r.prescription_id=$2' : ''
  const paging = prescriptionId ? 'LIMIT 1' : page ? `LIMIT ${page.limit} OFFSET ${page.offset}` : 'LIMIT 200'
  const { rows } = await db.query(
    `SELECT r.prescription_id, r.patient_id, r.patient_name, r.clinic_id, r.date, r.doctor_id, r.doctor_name,
            r.medicines, r.drugs, r.notes, r.has_digital_signature, p.age AS patient_age,
            p.gender AS patient_gender, p.primary_phone AS patient_phone,
            c.name AS clinic_name, c.address AS clinic_address, c.phone AS clinic_phone, c.email AS clinic_email
     FROM prescriptions r LEFT JOIN patients p ON p.patient_id=r.patient_id
     LEFT JOIN clinics c ON c.clinic_id=r.clinic_id WHERE r.patient_id = $1 ${filter} ORDER BY r.date DESC, r.prescription_id DESC ${paging}`,
    prescriptionId ? [patientId, prescriptionId] : [patientId],
  )
  const visible = page ? rows.slice(0, page.size) : rows
  return { hasMore: Boolean(page && rows.length > page.size), prescriptions: visible.map((row) => ({ ...row, medicines: prescriptionMedicines(row.medicines, row.drugs) })) }
}

export async function rxCreate(user, patientId, body) {
  assertClinic(user, body.clinicId)
  const meds = medicines(body)
  const result = await tx(async (c) => {
    const name = await patientName(c, patientId)
    const doctor = await resolveDoctor(c, user, body.doctorId)
    const id = await nextId(c, 'prescriptions', 'RX-')
    await c.query(
      `INSERT INTO prescriptions (prescription_id, patient_id, patient_name, clinic_id, date, doctor_id, doctor_name, drugs, medicines, notes,
         has_digital_signature, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12)`,
      [id, patientId, name, body.clinicId, dateOrNull(body.date) || new Date(), doctor.id, doctor.name,
        JSON.stringify(legacyDrugs(meds)), JSON.stringify(meds), text(body.notes, 2000), body.hasDigitalSignature === true, user.id],
    )
    return { __status: 201, data: { prescriptionId: id } }
  })
  await logActivity({ clinicId: body.clinicId, type: 'PRESCRIPTION_CREATED', message: 'Prescription created', user,
    entityType: 'prescription', entityId: result.data.prescriptionId, metadata: { patientId } })
  return result
}

export async function rxUpdate(user, id, body) {
  await assertRecordClinic(user, 'prescriptions', 'prescription_id', id)
  const meds = medicines(body)
  const doctor = body.doctorId ? await resolveDoctor(db, user, body.doctorId) : null
  const { rowCount } = await db.query(
    `UPDATE prescriptions SET date = COALESCE($2, date), doctor_id = COALESCE($3, doctor_id), doctor_name = COALESCE($4, doctor_name),
         drugs = $5::jsonb, medicines = $6::jsonb, notes = $7,
         has_digital_signature = COALESCE($8, has_digital_signature), updated_at = now()
     WHERE prescription_id = $1`,
    [id, dateOrNull(body.date), doctor?.id || null, doctor?.name || null, JSON.stringify(legacyDrugs(meds)), JSON.stringify(meds), text(body.notes, 2000), typeof body.hasDigitalSignature === 'boolean' ? body.hasDigitalSignature : null],
  )
  if (!rowCount) throw new ApiError(404, 'Prescription not found')
  return { success: true }
}

export async function rxDelete(user, id) {
  await assertRecordClinic(user, 'prescriptions', 'prescription_id', id)
  const { rowCount } = await db.query('DELETE FROM prescriptions WHERE prescription_id = $1', [id])
  if (!rowCount) throw new ApiError(404, 'Prescription not found')
  return { __status: 204 }
}

// ===================================================================== prescription templates
export async function templatesList({ user, query }) {
  if (!query.clinicId) throw bad('clinicId is required')
  assertClinic(user, query.clinicId)
  const params = [query.clinicId]
  const search = String(query.search || '').trim().slice(0, 100)
  let filter = ''
  if (search) {
    params.push('%' + search.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%')
    filter = ' AND (name ILIKE $2 OR description ILIKE $2)'
  }
  const page = patientSectionPage(query.page)
  const paging = page ? `LIMIT ${page.limit} OFFSET ${page.offset}` : 'LIMIT 100'
  const { rows } = await db.query(
    `SELECT template_id, name, description, created_by, created_by_name, medicines, notes
     FROM prescription_templates WHERE clinic_id = $1 AND is_active` + filter + ` ORDER BY updated_at DESC NULLS LAST, template_id DESC ${paging}`,
    params,
  )
  return { templates: page ? rows.slice(0, page.size) : rows, hasMore: Boolean(page && rows.length > page.size) }
}

export async function templateCreate(user, body) {
  assertClinic(user, body.clinicId)
  const name = text(body.name, 80)
  if (!name) throw bad('Template name is required')
  const meds = medicines(body)
  const id = `pt_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 36)}_${Date.now().toString(36)}`
  await db.query(
    `INSERT INTO prescription_templates (template_id, name, description, clinic_id, created_by, created_by_name, medicines, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
    [id, name, text(body.description, 200), body.clinicId, user.id, user.name, JSON.stringify(meds), text(body.notes, 2000)],
  )
  return { __status: 201, data: { templateId: id } }
}

export async function templateDelete(user, id) {
  await assertRecordClinic(user, 'prescription_templates', 'template_id', id)
  const { rows } = await db.query('SELECT created_by FROM prescription_templates WHERE template_id = $1 AND is_active', [id])
  if (!rows[0]) throw new ApiError(404, 'Template not found')
  const mine = user.role === 'GENERAL_DOCTOR' && rows[0].created_by === user.id
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'CLINIC_ADMIN' && !mine) throw new ApiError(403, 'You can only delete your own templates')
  await db.query('UPDATE prescription_templates SET is_active = false, updated_at = now() WHERE template_id = $1', [id])
  return { __status: 204 }
}

// ===================================================================== visits (clinical record; billing comes in Phase 3)
const VISIT_TYPES = ['NEW_PROBLEM', 'FOLLOW_UP', 'EMERGENCY', 'ROUTINE']
const VISIT_STATUSES = ['DRAFT', 'COMPLETED']
const VISIT_COLS = `visit_id, patient_id, patient_name, clinic_id, visit_date, visit_type, chief_complaint, diagnosis, treatment_given,
  injection_given, doctors_involved, dental_chart_entries, vital_signs, treatment_cost, amount_paid, payment_status, payments, file_ids, additional_notes,
  next_visit_date, status, created_by`

function vitals(v) {
  if (!v || typeof v !== 'object') return null
  const out = {
    age: num(v.age, 0, 120), weight: num(v.weight, 0, 500), bloodPressure: text(v.bloodPressure, 20),
    bloodSugar: num(v.bloodSugar, 0, 2000), pulseRate: num(v.pulseRate, 0, 300), spo2: num(v.spo2, 0, 100),
  }
  return Object.values(out).some((x) => x !== null) ? out : null
}

// Profile edits update only the selected clinical fields, including on completed visits.
export function profileVisitPatch(body) {
  const allowed = ['vitalSigns', 'chiefComplaint', 'diagnosis', 'treatmentGiven', 'injectionGiven', 'additionalNotes']
  if (!body || !Object.keys(body).length || Object.keys(body).some((key) => !allowed.includes(key))) throw bad('Invalid clinical fields')
  const patch = {}
  if (Object.hasOwn(body, 'vitalSigns')) {
    if (body.vitalSigns !== null && (typeof body.vitalSigns !== 'object' || Array.isArray(body.vitalSigns))) throw bad('Invalid vital signs')
    const ranges = { age: [0, 120], weight: [0, 500], bloodSugar: [0, 2000], pulseRate: [0, 300], spo2: [0, 100] }
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const value = body.vitalSigns?.[key]
      if (value != null && value !== '' && (!['number', 'string'].includes(typeof value) || !Number.isFinite(Number(value)) || Number(value) < min || Number(value) > max)) throw bad('Invalid ' + key)
    }
    if (String(body.vitalSigns?.bloodPressure || '').length > 20) throw bad('Invalid blood pressure')
    patch.vital_signs = JSON.stringify(vitals(body.vitalSigns))
  }
  for (const [key, column, max] of [['chiefComplaint', 'chief_complaint', 1000], ['diagnosis', 'diagnosis', 1000],
    ['treatmentGiven', 'treatment_given', 2000], ['additionalNotes', 'additional_notes', 3000]]) {
    if (Object.hasOwn(body, key)) {
      if (body[key] != null && (typeof body[key] !== 'string' || body[key].length > max)) throw bad('Invalid ' + key)
      patch[column] = text(body[key], max)
    }
  }
  if (Object.hasOwn(body, 'injectionGiven')) {
    if (typeof body.injectionGiven !== 'boolean') throw bad('Invalid injection flag')
    patch.injection_given = body.injectionGiven
  }
  return patch
}

export async function updateProfileVisit(user, id, body) {
  const patch = profileVisitPatch(body)
  const clinicId = await tx(async (c) => {
    const { rows: [visit] } = await c.query('SELECT clinic_id FROM visits WHERE visit_id=$1 FOR UPDATE', [id])
    if (!visit) throw new ApiError(404, 'Visit not found')
    assertClinic(user, visit.clinic_id)
    const entries = Object.entries(patch)
    const fields = entries.map(([column], i) => `${column}=$${i + 2}${column === 'vital_signs' ? '::jsonb' : ''}`)
    await c.query(`UPDATE visits SET ${fields.join(',')},updated_at=now(),updated_by=$${entries.length + 2} WHERE visit_id=$1`,
      [id, ...entries.map(([, value]) => value), user.id])
    return visit.clinic_id
  })
  await logActivity({ clinicId, type: 'VISIT_UPDATED', message: 'Visit clinical fields updated', user,
    entityType: 'visit', entityId: id, metadata: { fields: Object.keys(patch) } })
  return { ok: true }
}
export const chart = (rows) =>
  (Array.isArray(rows) ? rows : []).slice(0, 60).map((r) => ({
    region: r?.region === 'LOWER_JAW' ? 'LOWER_JAW' : 'UPPER_JAW',
    toothNumber: String(r?.toothNumber || '').trim().slice(0, 120),
    procedureDone: String(r?.procedureDone || '').trim().slice(0, 200),
    notes: r?.notes ? String(r.notes).trim().slice(0, 300) : null,
  })).filter((r) => r.toothNumber || r.procedureDone)

const specialties = ['Orthodontist', 'Periodontist', 'Endodontist', 'Prosthodontist', 'Oral Surgeon', 'Pedodontist', 'General Dentist', 'Oral Medicine', 'Implantologist']
async function visitDoctors(c, value, fallback, clinicId) {
  if (!Array.isArray(value)) return fallback ? [{ doctorId: fallback.id, doctorName: fallback.name, role: 'General Dentist' }] : []
  const ids = [...new Set(value.map((d) => d?.doctorId).filter(Boolean))].slice(0, 30)
  if (!ids.length) return []
  const { rows } = await c.query('SELECT uid, name FROM users WHERE uid = ANY($1::text[]) AND is_active AND role::text = ANY($2::text[]) AND $3 = ANY(clinic_ids)', [ids, DOCTOR_ROLES, clinicId])
  if (rows.length !== ids.length) throw bad('Choose valid doctors for this clinic')
  return ids.map((id) => ({ doctorId: id, doctorName: rows.find((r) => r.uid === id).name,
    role: specialties.includes(value.find((d) => d.doctorId === id)?.role) ? value.find((d) => d.doctorId === id).role : 'General Dentist' }))
}
export const visitCost = (value) => {
  const cost = Number(value)
  if (!Number.isFinite(cost) || cost < 0 || cost > 99999999 || Math.round(cost * 100) / 100 !== cost) throw bad('Enter a valid treatment cost')
  return cost
}

export async function visitsList(patientId) {
  const { rows } = await db.query(`SELECT ${VISIT_COLS} FROM visits WHERE patient_id = $1 ORDER BY visit_date DESC, created_at DESC LIMIT 100`, [patientId])
  return { visits: rows }
}

export async function visitOptions(user, patientId, query) {
  assertClinic(user, query.clinicId)
  const page = patientSectionPage(query.page || 1)
  const { rows } = await db.query(`SELECT visit_id,visit_date,clinic_id,status FROM visits
    WHERE patient_id=$1 AND clinic_id=$2 ORDER BY visit_date DESC, visit_id DESC LIMIT ${page.limit} OFFSET ${page.offset}`,
    [patientId, query.clinicId])
  return { visits: rows.slice(0, page.size), hasMore: rows.length > page.size }
}

export async function visitGet(id) {
  const { rows } = await db.query(`SELECT ${VISIT_COLS} FROM visits WHERE visit_id = $1`, [id])
  if (!rows[0]) throw new ApiError(404, 'Visit not found')
  return { visit: rows[0] }
}

export async function visitCreate(user, body) {
  if (!body.patientId) throw bad('Please choose a patient')
  assertClinic(user, body.clinicId)
  if (body.visitType && !VISIT_TYPES.includes(body.visitType)) throw bad('Invalid visit type')
  if (body.status && !VISIT_STATUSES.includes(body.status)) throw bad('Invalid status')
  const initialPayment = validateVisitPayment(body.initialPayment, { optional: true })
  if (initialPayment && initialPayment.amount > visitCost(body.treatmentCost ?? 0)) throw bad('Payment exceeds the outstanding visit balance')
  return tx(async (c) => {
    const name = await patientName(c, body.patientId)
    const doctor = await resolveDoctor(c, user, body.doctorId)
    const doctors = await visitDoctors(c, body.doctorsInvolved, doctor, body.clinicId)
    const cost = visitCost(body.treatmentCost ?? 0)
    const id = await nextId(c, 'visits', 'VIS-')
    await c.query(
      `INSERT INTO visits (visit_id, patient_id, patient_name, clinic_id, visit_date, visit_type, chief_complaint, diagnosis, treatment_given,
         injection_given, doctors_involved, dental_chart_entries, vital_signs, additional_notes, next_visit_date, status, created_by, updated_by, treatment_cost)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$17,$18)`,
      [id, body.patientId, name, body.clinicId, dateOrNull(body.visitDate) || new Date(), body.visitType || 'NEW_PROBLEM',
        text(body.chiefComplaint, 1000), text(body.diagnosis, 1000), text(body.treatmentGiven, 2000), body.injectionGiven === true,
        JSON.stringify(doctors), JSON.stringify(chart(body.dentalChartEntries)),
        JSON.stringify(vitals(body.vitalSigns)), text(body.additionalNotes, 3000), dateOrNull(body.nextVisitDate), body.status || 'DRAFT', user.id, cost],
    )
    if (initialPayment) {
      await recordVisitPayment(c, user, { visit_id: id, patient_id: body.patientId, patient_name: name,
        clinic_id: body.clinicId, treatment_cost: cost, amount_paid: 0 }, initialPayment)
    }
    return { __status: 201, data: { visitId: id } }
  })
}

export async function visitUpdate(user, id, body) {
  if (body.visitType && !VISIT_TYPES.includes(body.visitType)) throw bad('Invalid visit type')
  if (body.status && !VISIT_STATUSES.includes(body.status)) throw bad('Invalid status')
  return tx(async (c) => {
  const { rows: [visit] } = await c.query('SELECT * FROM visits WHERE visit_id = $1 FOR UPDATE', [id])
  if (!visit) throw new ApiError(404, 'Visit not found')
  assertClinic(user, visit.clinic_id)
  if (visit.status === 'COMPLETED') throw bad('Completed visits are read-only')
  const doctors = body.doctorsInvolved == null || JSON.stringify(body.doctorsInvolved) === JSON.stringify(visit.doctors_involved)
    ? (visit.doctors_involved || [])
    : await visitDoctors(c, body.doctorsInvolved, null, visit.clinic_id)
  const cost = body.treatmentCost == null ? Number(visit.treatment_cost || 0) : visitCost(body.treatmentCost)
  const paid = Number(visit.amount_paid || 0)
  if (cost < paid) throw bad('Treatment cost cannot be less than the amount already paid')
  await c.query(
    `UPDATE visits SET visit_date = COALESCE($2, visit_date), visit_type = COALESCE($3, visit_type), chief_complaint = $4, diagnosis = $5,
       treatment_given = $6, injection_given = $7, dental_chart_entries = $8::jsonb, vital_signs = $9::jsonb, additional_notes = $10,
       next_visit_date = $11, status = COALESCE($12, status), updated_at = now(), updated_by = $13,
       doctors_involved = $14::jsonb, treatment_cost = $15, payment_status = $16
     WHERE visit_id = $1`,
    [id, dateOrNull(body.visitDate), body.visitType || null, text(body.chiefComplaint, 1000), text(body.diagnosis, 1000), text(body.treatmentGiven, 2000),
      body.injectionGiven === true, JSON.stringify(chart(body.dentalChartEntries)), JSON.stringify(vitals(body.vitalSigns)), text(body.additionalNotes, 3000),
      dateOrNull(body.nextVisitDate), body.status || null, user.id, JSON.stringify(doctors), cost, visitPaymentStatus(cost, paid)],
  )
  return { success: true }
  })
}

export const visitPaymentStatus = (cost, paid) => paid <= 0 ? 'UNPAID' : paid >= cost ? 'PAID' : 'PARTIALLY_PAID'
export async function visitBilling(user, id, body) {
  const cost = visitCost(body.treatmentCost)
  return tx(async (c) => {
    const { rows: [v] } = await c.query('SELECT * FROM visits WHERE visit_id = $1 FOR UPDATE', [id])
    if (!v) throw new ApiError(404, 'Visit not found')
    assertClinic(user, v.clinic_id)
    if (v.status === 'COMPLETED') throw bad('Completed visits are read-only')
    const paid = Number(v.amount_paid || 0)
    if (cost < paid) throw bad('Treatment cost cannot be less than the amount already paid')
    const status = visitPaymentStatus(cost, paid)
    await c.query('UPDATE visits SET treatment_cost=$2, payment_status=$3, updated_at=now(), updated_by=$4 WHERE visit_id=$1', [id, cost, status, user.id])
    return { treatmentCost: cost, amountPaid: paid, paymentStatus: status }
  })
}

const VISIT_PAYMENT_MODES = ['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER']

export function validateVisitPayment(body, { optional = false } = {}) {
  if (optional && (body?.amount == null || body.amount === '' || Number(body.amount) === 0)) return null
  const amount = visitCost(body?.amount)
  if (amount <= 0 || !VISIT_PAYMENT_MODES.includes(body?.mode)) throw bad('Enter a valid amount and payment mode')
  return { amount, mode: body.mode, notes: text(body.notes, 500) }
}

async function recordVisitPayment(c, user, visit, payment) {
  const cost = Number(visit.treatment_cost || 0)
  const paid = Math.round((Number(visit.amount_paid || 0) + payment.amount) * 100) / 100
  if (paid > cost) throw bad('Payment exceeds the outstanding visit balance')
  const paymentId = await nextId(c, 'visits_payments', 'VPAY-', 6)
  const date = new Date()
  await c.query(`INSERT INTO patient_payments (payment_id,patient_id,patient_name,clinic_id,amount,mode,date,visit_id,notes,recorded_by,recorded_by_name)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [paymentId, visit.patient_id, visit.patient_name, visit.clinic_id,
    payment.amount, payment.mode, date, visit.visit_id, payment.notes, user.id, user.name])
  const entry = { paymentId, amount: payment.amount, mode: payment.mode, date: date.toISOString(),
    recordedBy: user.id, recordedByName: user.name, notes: payment.notes }
  const status = visitPaymentStatus(cost, paid)
  await c.query(`UPDATE visits SET amount_paid=$2, payment_status=$3, payments=COALESCE(payments,'[]'::jsonb) || $4::jsonb,
    updated_at=now(), updated_by=$5 WHERE visit_id=$1`, [visit.visit_id, paid, status, JSON.stringify([entry]), user.id])
  return { payment: entry, amountPaid: paid, paymentStatus: status }
}

export async function visitPayment(user, id, body) {
  const payment = validateVisitPayment(body)
  return tx(async (c) => {
    const { rows: [visit] } = await c.query('SELECT * FROM visits WHERE visit_id=$1 FOR UPDATE', [id])
    if (!visit) throw new ApiError(404, 'Visit not found')
    assertClinic(user, visit.clinic_id)
    if (visit.status === 'COMPLETED') throw bad('Completed visits are read-only')
    return recordVisitPayment(c, user, visit, payment)
  })
}
