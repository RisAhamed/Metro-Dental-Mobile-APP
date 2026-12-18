import { bad } from './util.js'

export const PATIENT_SECTION_PAGE_SIZE = 50

export function patientSectionPage(value) {
  if (value === undefined || value === null || value === '') return null
  const page = Number(value)
  if (!Number.isSafeInteger(page) || page < 1 || page > Math.floor(Number.MAX_SAFE_INTEGER / PATIENT_SECTION_PAGE_SIZE)) throw bad('Invalid page')
  return { limit: PATIENT_SECTION_PAGE_SIZE + 1, offset: (page - 1) * PATIENT_SECTION_PAGE_SIZE, size: PATIENT_SECTION_PAGE_SIZE }
}
