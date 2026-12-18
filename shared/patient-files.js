export const PATIENT_FILE_TYPES = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/tiff': 'tiff', 'image/heic': 'heic',
  'application/pdf': 'pdf', 'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
}
export const PATIENT_FILE_MAX_BYTES = 10 * 1024 * 1024
export const PATIENT_FILE_ACCEPT = Object.keys(PATIENT_FILE_TYPES).join(',')
