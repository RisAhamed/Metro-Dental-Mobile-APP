import { db, tx } from './db.js'
import { assertClinic, istDate, nextId } from './clinic.js'
import { HR_ROLES } from './roles.js'
import { ApiError, clean } from './util.js'

const admin = (u) => ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(u.role)
function day(value) {
  const d = String(value || '')
  const parsed = new Date(d + 'T12:00:00+05:30')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(parsed.getTime()) || istDate(parsed) !== d) throw new ApiError(400, 'Invalid date')
  return d
}
function clock(value, date) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime()) || istDate(d) !== date) throw new ApiError(400, 'Time must be on the requested clinic day')
  return d
}
async function notify(c, uid, clinicId, title, message, review = false) {
  const id = await nextId(c, 'notifications', 'NOTIF-', 6)
  await c.query(`INSERT INTO notifications (notif_id,user_id,type,title,message,link,clinic_id,is_read,created_at)
    VALUES ($1,$2,'ATTENDANCE_CORRECTION',$3,$4,$6,$5,false,now())`, [id, uid, title, message, clinicId, review ? '/hr/corrections/review' : '/hr/corrections'])
}
export async function list(user, query) {
  const params = [], where = []
  if (query.mine === 'true' || !admin(user)) { params.push(user.id); where.push('requested_by=$' + params.length) }
  else {
    if (user.role === 'CLINIC_ADMIN') {
      params.push(user.clinicIds); where.push('clinic_id=ANY($' + params.length + '::text[])')
      where.push("requester_role NOT IN ('CLINIC_ADMIN','SUPER_ADMIN')")
    }
    where.push('requested_by <> $' + (params.push(user.id)))
  }
  if (query.clinicId) { assertClinic(user, query.clinicId); params.push(query.clinicId); where.push('clinic_id=$' + params.length) }
  if (query.status && ['PENDING', 'APPROVED', 'REJECTED'].includes(query.status)) {
    params.push(query.status); where.push('status=$' + params.length)
  }
  const { rows } = await db.query('SELECT * FROM attendance_corrections WHERE ' + where.join(' AND ') + ' ORDER BY created_at DESC LIMIT 200', params)
  return { corrections: rows }
}
export async function create(user, body) {
  if (!HR_ROLES.includes(user.role)) throw new ApiError(403, 'Attendance is not tracked for this account')
  assertClinic(user, body.clinicId)
  const date = day(body.dateString), reason = clean(body.reason)
  if (date > istDate(new Date()) || !reason || reason.length > 500 ||
    !['MISSED_CLOCK_IN', 'MISSED_CLOCK_OUT', 'WRONG_TIME', 'OTHER'].includes(body.requestType)) throw new ApiError(400, 'Invalid correction request')
  const incoming = clock(body.requestedClockIn, date), outgoing = clock(body.requestedClockOut, date)
  if ((!incoming && !outgoing) || (incoming && outgoing && outgoing <= incoming)) throw new ApiError(400, 'Enter valid requested times')
  const recordId = [user.id, body.clinicId, date].join('_')
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [recordId])
    await c.query(`INSERT INTO attendance_records (record_id,user_id,user_name,user_role,clinic_id,date,date_string,status,recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'ABSENT',$2) ON CONFLICT (record_id) DO NOTHING`,
    [recordId, user.id, user.name, user.role, body.clinicId, date + 'T00:00:00+05:30', date])
    const { rows: [record] } = await c.query('SELECT * FROM attendance_records WHERE record_id=$1 FOR UPDATE', [recordId])
    if (record.user_id !== user.id || record.clinic_id !== body.clinicId || record.has_correction_request) throw new ApiError(409, 'A correction is already pending')
    const start = incoming || record.clock_in, end = outgoing || record.clock_out
    if (start && end && new Date(end) <= new Date(start)) throw new ApiError(400, 'Clock out must follow clock in')
    const id = await nextId(c, 'attendance_corrections', 'AC-')
    await c.query(`INSERT INTO attendance_corrections (correction_id,attendance_record_id,requested_by,requested_by_name,
      requester_role,clinic_id,date,date_string,request_type,original_clock_in,original_clock_out,requested_clock_in,requested_clock_out,reason,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PENDING')`,
    [id, recordId, user.id, user.name, user.role, body.clinicId, date + 'T00:00:00+05:30', date, body.requestType, record.clock_in, record.clock_out, incoming, outgoing, reason])
    await c.query('UPDATE attendance_records SET has_correction_request=true,correction_request_id=$2,updated_at=now() WHERE record_id=$1', [recordId, id])
    const reviewers = await c.query(`SELECT uid FROM users WHERE is_active AND uid<>$1 AND
      (role='SUPER_ADMIN' OR (role='CLINIC_ADMIN' AND $2=ANY(clinic_ids) AND $3 NOT IN ('CLINIC_ADMIN','SUPER_ADMIN')))`, [user.id, body.clinicId, user.role])
    for (const reviewer of reviewers.rows) await notify(c, reviewer.uid, body.clinicId, 'Attendance correction', user.name + ' requested a correction', true)
    return { correctionId: id }
  })
}
export async function review(user, id, body) {
  if (!admin(user) || !['APPROVED', 'REJECTED'].includes(body.action)) throw new ApiError(403, 'Invalid review')
  return tx(async (c) => {
    const { rows: [r] } = await c.query('SELECT * FROM attendance_corrections WHERE correction_id=$1 FOR UPDATE', [id])
    if (!r) throw new ApiError(404, 'Correction not found')
    assertClinic(user, r.clinic_id)
    if (r.requested_by === user.id || (user.role !== 'SUPER_ADMIN' && ['CLINIC_ADMIN', 'SUPER_ADMIN'].includes(r.requester_role))) throw new ApiError(403, 'This request requires another authorized reviewer')
    if (r.status !== 'PENDING') throw new ApiError(409, 'Correction already reviewed')
    const { rows: [record] } = await c.query('SELECT * FROM attendance_records WHERE record_id=$1 FOR UPDATE', [r.attendance_record_id])
    if (!record || record.user_id !== r.requested_by || record.clinic_id !== r.clinic_id) throw new ApiError(409, 'Attendance record mismatch')
    if (body.action === 'APPROVED') {
      const start = r.requested_clock_in || record.clock_in, end = r.requested_clock_out || record.clock_out
      if (start && end && new Date(end) <= new Date(start)) throw new ApiError(400, 'Invalid corrected times')
      const hours = start && end ? Math.round((new Date(end) - new Date(start)) / 36000) / 100 : 0
      await c.query('UPDATE attendance_records SET clock_in=$2,clock_out=$3,hours_worked=$4,status=$5 WHERE record_id=$1',
        [r.attendance_record_id, start, end, hours, hours >= 4 || (start && !end) ? 'PRESENT' : hours > 0 ? 'HALF_DAY' : 'ABSENT'])
    }
    await c.query('UPDATE attendance_records SET has_correction_request=false,correction_request_id=null,updated_at=now(),updated_by=$2 WHERE record_id=$1', [r.attendance_record_id, user.id])
    await c.query(`UPDATE attendance_corrections SET status=$2,reviewed_by=$3,reviewed_by_name=$4,reviewed_at=now(),review_notes=$5 WHERE correction_id=$1`,
      [id, body.action, user.id, user.name, clean(body.notes)?.slice(0, 500) || null])
    await notify(c, r.requested_by, r.clinic_id, 'Attendance correction reviewed', body.action)
    return { ok: true }
  })
}
