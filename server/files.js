import { mirrorPatientFileInVisit, isProtectedVisitFile } from './patient-file-policy.js'
import crypto from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { db, tx } from './db.js'
import { ApiError, bad, clean } from './util.js'
import { assertClinic, assertRecordClinic, nextId } from './clinic.js'
import { CLINICAL_ROLES } from './roles.js'
import { PATIENT_FILE_TYPES, PATIENT_FILE_MAX_BYTES } from '../shared/patient-files.js'
import { patientSectionPage } from './patient-section-page.js'

/**
 * Patient files / X-rays. They live in a PRIVATE R2 bucket (the same one the full clinic system uses:
 * R2_BUCKET_NAME. The phone uploads straight to R2 with a short-lived link, so big X-ray
 * photos are not limited by the website's 4.5 MB request size. Viewing uses a short-lived link too - no public URLs.
 */
const MAX_BYTES = PATIENT_FILE_MAX_BYTES
const TYPES = PATIENT_FILE_TYPES
const assertUploadRole = (user) => {
  if (!CLINICAL_ROLES.includes(user.role) && user.role !== 'RECEPTIONIST') throw new ApiError(403, 'File upload access required')
}

let client
function storage() {
  const { R2_ENDPOINT_URL, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env
  const bucket = R2_BUCKET_NAME
  const endpoint = R2_ENDPOINT_URL
  if (!endpoint || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !bucket) {
    throw new ApiError(503, 'Patient file storage is not set up yet (R2_ENDPOINT_URL, R2_BUCKET_NAME and the R2 keys).')
  }
  client ??= new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY } })
  return { s3: client, bucket }
}

export async function filesList(patientId, query = {}) {
  const page = patientSectionPage(query.page)
  const legacyPage = patientSectionPage(query.legacyPage)
  const tag = clean(query.tag)?.slice(0, 40)
  const visitId = clean(query.visitId)?.slice(0, 120)
  const params = [patientId]
  const filters = []
  if (tag) { params.push(tag); filters.push(`$${params.length} = ANY(tags)`) }
  if (visitId) { params.push(visitId); filters.push(`visit_id = $${params.length}`) }
  const paging = (p) => p ? `LIMIT ${p.limit} OFFSET ${p.offset}` : 'LIMIT 200'
  const [managed, tags, legacy, linked] = await Promise.all([db.query(
    `SELECT file_id, clinic_id, file_name, file_type, file_size, notes, visit_id, r2_key, tags, uploaded_by_name, created_at
     FROM patient_files WHERE patient_id = $1 ${filters.length ? 'AND ' + filters.join(' AND ') : ''}
     ORDER BY created_at DESC, file_id DESC ${paging(page)}`,
    params,
  ), db.query(`SELECT DISTINCT unnest(tags) AS tag FROM patient_files WHERE patient_id=$1 ORDER BY tag`, [patientId]),
  tag || visitId ? Promise.resolve({ rows: [] }) : db.query(`SELECT v.visit_id,v.visit_date,v.clinic_id,v.status, f.value AS file
    FROM visits v CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v.file_ids)='array' THEN v.file_ids ELSE '[]'::jsonb END)
      WITH ORDINALITY AS f(value, ord)
    WHERE v.patient_id=$1 AND NOT EXISTS (SELECT 1 FROM patient_files p WHERE p.patient_id=v.patient_id AND p.r2_key=f.value->>'fileId')
    ORDER BY v.visit_date DESC, v.visit_id DESC, f.ord ${paging(legacyPage)}`, [patientId]),
  visitId ? db.query('SELECT r2_key FROM patient_files WHERE patient_id=$1 AND visit_id=$2', [patientId, visitId]) : Promise.resolve({ rows: [] })])
  return {
    files: page ? managed.rows.slice(0, page.size) : managed.rows,
    tags: tags.rows.map((r) => r.tag).filter(Boolean),
    hasMore: Boolean(page && managed.rows.length > page.size),
    legacyFiles: (legacyPage ? legacy.rows.slice(0, legacyPage.size) : legacy.rows).map(({ file, ...visit }) => ({ ...file, visit })),
    legacyHasMore: Boolean(legacyPage && legacy.rows.length > legacyPage.size),
    linkedKeys: linked.rows.map((r) => r.r2_key),
  }
}

/** Step 1: the phone asks where to upload. */
export async function filePresign(user, patientId, body) {
  assertUploadRole(user)
  assertClinic(user, body.clinicId)
  const ext = TYPES[body.fileType]
  if (!ext) throw bad('Unsupported patient file type')
  const size = Number(body.fileSize)
  if (!Number.isFinite(size) || size <= 0) throw bad('Please choose a file')
  if (size > MAX_BYTES) throw new ApiError(413, 'File is too large (max 10 MB)')
  const exists = await db.query('SELECT 1 FROM patients WHERE patient_id = $1', [patientId])
  if (!exists.rowCount) throw new ApiError(404, 'Patient not found')

  const { s3, bucket } = storage()
  const key = `patients/${patientId}/pf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`
  const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: body.fileType }), { expiresIn: 300 })
  return { uploadUrl, key }
}

/** Step 2: after the upload worked, record it. The file is checked in the bucket first. */
export async function fileRegister(user, patientId, body) {
  assertUploadRole(user)
  assertClinic(user, body.clinicId)
  const key = String(body.key || '')
  if (!key.startsWith(`patients/${patientId}/pf_`) || key.includes('..')) throw bad('Invalid file')
  const { s3, bucket } = storage()
  let head
  try {
    head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
  } catch {
    throw bad('The upload did not finish. Please try again.')
  }
  if (!TYPES[head.ContentType] || !head.ContentLength) throw bad('Uploaded file type or size is invalid')
  if ((head.ContentLength || 0) > MAX_BYTES) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => {})
    throw new ApiError(413, 'File is too large (max 10 MB)')
  }
  const fileId = await nextId(db, 'patient_files', 'PF-')
  const tags = (Array.isArray(body.tags) ? body.tags : []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
  await tx(async (c) => {
  let mirrorVisitFile = false
  if (body.visitId) {
    const { rows: [v] } = await c.query('SELECT patient_id, clinic_id, status FROM visits WHERE visit_id=$1 FOR UPDATE', [body.visitId])
    if (!v || v.patient_id !== patientId || v.clinic_id !== body.clinicId) throw bad('Visit does not match this patient and clinic')
    // Historical sessions may have independent patient-file attachments.
    // Keep the completed visit itself unchanged.
    mirrorVisitFile = mirrorPatientFileInVisit(v.status)
  }
  await c.query(
    `INSERT INTO patient_files (file_id, patient_id, clinic_id, file_name, r2_key, file_type, file_size, notes, visit_id, tags, uploaded_by, uploaded_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [fileId, patientId, body.clinicId, String(body.fileName || 'file').slice(0, 200), key, head.ContentType || null, String(head.ContentLength || 0),
      clean(body.notes)?.slice(0, 500) || null, clean(body.visitId) || null, tags, user.id, user.name],
  )
  if (mirrorVisitFile) {
    const file = { fileId: key, fileName: String(body.fileName || 'file').slice(0, 200), url: '', type: head.ContentType || '' }
    await c.query("UPDATE visits SET file_ids=COALESCE(file_ids,'[]'::jsonb) || $2::jsonb, updated_at=now() WHERE visit_id=$1", [body.visitId, JSON.stringify([file])])
  }
  })
  return { __status: 201, data: { fileId } }
}

export async function visitFileUrl(visitId, key, download = false) {
  const { rows: [v] } = await db.query('SELECT file_ids FROM visits WHERE visit_id=$1', [visitId])
  const file = Array.isArray(v?.file_ids) && v.file_ids.find((f) => f.fileId === key)
  if (!file) throw new ApiError(404, 'File not found')
  const { s3, bucket } = storage()
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: file.fileId,
    ResponseContentDisposition: `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.fileName || 'file')}` }), { expiresIn: 300 })
  return { url, fileName: file.fileName }
}

export async function visitLegacyFileDelete(user, visitId, key) {
  await tx(async (c) => {
    const { rows: [v] } = await c.query('SELECT clinic_id, status, file_ids FROM visits WHERE visit_id=$1 FOR UPDATE', [visitId])
    if (!v) throw new ApiError(404, 'Visit not found')
    assertClinic(user, v.clinic_id)
    if (v.status === 'COMPLETED') throw bad('Completed visits are read-only')
    const files = Array.isArray(v.file_ids) ? v.file_ids : []
    if (!key || !files.some((f) => f.fileId === key)) throw new ApiError(404, 'File not found')
    const linked = await c.query('SELECT 1 FROM patient_files WHERE visit_id=$1 AND r2_key=$2', [visitId, key])
    if (linked.rowCount) throw bad('Delete this file from the session file list')
    await c.query('UPDATE visits SET file_ids=$2::jsonb, updated_at=now(), updated_by=$3 WHERE visit_id=$1',
      [visitId, JSON.stringify(files.filter((f) => f.fileId !== key)), user.id])
  })
  try {
    const { s3, bucket } = storage()
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
  } catch (e) { console.error('Could not remove unlinked visit object:', e?.message) }
  return { __status: 204 }
}

export async function fileUrl(fileId, download = false) {
  const { rows } = await db.query('SELECT r2_key, file_name FROM patient_files WHERE file_id = $1', [fileId])
  if (!rows[0]) throw new ApiError(404, 'File not found')
  const { s3, bucket } = storage()
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: rows[0].r2_key, ResponseContentDisposition: `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(rows[0].file_name)}` }),
    { expiresIn: 300 },
  )
  return { url, fileName: rows[0].file_name }
}

export async function fileDelete(user, fileId) {
  const key = await tx(async (c) => {
    const { rows: [file] } = await c.query(
      'SELECT r2_key, visit_id, clinic_id FROM patient_files WHERE file_id=$1 FOR UPDATE', [fileId])
    if (!file) throw new ApiError(404, 'File not found')
    assertClinic(user, file.clinic_id)
    if (file.visit_id) {
      const { rows: [visit] } = await c.query(
        'SELECT status, file_ids FROM visits WHERE visit_id=$1 FOR UPDATE', [file.visit_id])
      const embedded = Array.isArray(visit?.file_ids) && visit.file_ids.some((f) => f.fileId === file.r2_key)
      if (isProtectedVisitFile(visit?.status, visit?.file_ids, file.r2_key)) throw bad('Files embedded in completed visits are read-only')
      if (embedded) {
        await c.query('UPDATE visits SET file_ids=$2::jsonb, updated_at=now() WHERE visit_id=$1',
          [file.visit_id, JSON.stringify(visit.file_ids.filter((f) => f.fileId !== file.r2_key))])
      }
    }
    await c.query('DELETE FROM patient_files WHERE file_id=$1', [fileId])
    return file.r2_key
  })
  try {
    const { s3, bucket } = storage()
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
  } catch (e) {
    console.error('Could not remove unlinked patient file from storage:', e?.message)
  }
  return { __status: 204 }
}
