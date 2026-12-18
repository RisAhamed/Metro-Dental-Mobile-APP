export function mirrorPatientFileInVisit(status) {
  return status !== 'COMPLETED'
}

export function isProtectedVisitFile(status, files, key) {
  return status === 'COMPLETED' && Array.isArray(files) && files.some((file) => file.fileId === key)
}
