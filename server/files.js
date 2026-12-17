import crypto from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { db } from './db.js'
import { ApiError, bad, clean } from './util.js'
import { assertClinic, assertRecordClinic, nextId } from './clinic.js'

/**
 * Patient files / X-rays. They live in a PRIVATE R2 bucket (the same one the full clinic system uses:
 * R2_BUCKET_NAME. The phone uploads straight to R2 with a short-lived link, so big X-ray
 * photos are not limited by the website's 4.5 MB request size. Viewing uses a short-lived link too - no public URLs.
 */
const MAX_BYTES = 10 * 1024 * 1024
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' }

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

export async function filesList(patientId) {
  const { rows } = await db.query(
    `SELECT file_id, file_name, file_type, file_size, notes, visit_id, tags, uploaded_by_name, created_at
     FROM patient_files WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [patientId],
  )
  return { files: rows }
}

/** Step 1: the phone asks where to upload. */
export async function filePresign(user, patientId, body) {
  assertClinic(user, body.clinicId)
  const ext = TYPES[body.fileType]
  if (!ext) throw bad('Only photos (JPG, PNG, WebP, HEIC) and PDF files are allowed')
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
  if ((head.ContentLength || 0) > MAX_BYTES) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => {})
    throw new ApiError(413, 'File is too large (max 10 MB)')
  }
  const fileId = await nextId(db, 'patient_files', 'PF-')
  const tags = (Array.isArray(body.tags) ? body.tags : []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
  await db.query(
    `INSERT INTO patient_files (file_id, patient_id, clinic_id, file_name, r2_key, file_type, file_size, notes, visit_id, tags, uploaded_by, uploaded_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [fileId, patientId, body.clinicId, String(body.fileName || 'file').slice(0, 200), key, head.ContentType || null, String(head.ContentLength || 0),
      clean(body.notes)?.slice(0, 500) || null, clean(body.visitId) || null, tags, user.id, user.name],
  )
  return { __status: 201, data: { fileId } }
}

export async function fileUrl(fileId) {
  const { rows } = await db.query('SELECT r2_key, file_name FROM patient_files WHERE file_id = $1', [fileId])
  if (!rows[0]) throw new ApiError(404, 'File not found')
  const { s3, bucket } = storage()
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: rows[0].r2_key, ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(rows[0].file_name)}` }),
    { expiresIn: 300 },
  )
  return { url, fileName: rows[0].file_name }
}

export async function fileDelete(user, fileId) {
  await assertRecordClinic(user, 'patient_files', 'file_id', fileId)
  const { rows } = await db.query('SELECT r2_key FROM patient_files WHERE file_id = $1', [fileId])
  if (!rows[0]) throw new ApiError(404, 'File not found')
  try {
    const { s3, bucket } = storage()
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: rows[0].r2_key }))
  } catch (e) {
    console.error('R2 delete failed, removing the record anyway:', e?.message)
  }
  await db.query('DELETE FROM patient_files WHERE file_id = $1', [fileId])
  return { __status: 204 }
}
