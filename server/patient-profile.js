import { bad } from './util.js'

export function baselineVitals(input) {
  if (input == null) return null
  if (typeof input !== 'object' || Array.isArray(input)) throw bad('Invalid baseline vital signs')
  const result = {}
  for (const key of ['heightCm', 'weightKg', 'bloodSugar', 'pulseRate', 'spo2']) {
    const value = input[key]
    if (value === '' || value == null) continue
    const n = Number(value)
    if (!Number.isFinite(n) || n < 0 || (key === 'spo2' && n > 100)) throw bad('Invalid baseline vital sign: ' + key)
    result[key] = n
  }
  const pressure = String(input.bloodPressure || '').trim().slice(0, 40)
  if (pressure) result.bloodPressure = pressure
  return Object.keys(result).length ? result : null
}

export async function validateReferringPatient(connection, patientId, referringId) {
  if (!referringId) return
  if (patientId === referringId) throw bad('A patient cannot refer themselves')
  const { rows } = await connection.query('SELECT patient_id FROM patients WHERE patient_id=$1', [referringId])
  if (!rows.length) throw bad('Referring patient not found')
}
