import { calendarDateIST } from '../pages/clinic/calendarTime.js'

export function bookingDestination({ patientReturn, appointmentId, date, fallbackDate, clinicId }) {
  if (patientReturn) return patientReturn
  const params = new URLSearchParams()
  const day = date ? calendarDateIST(date) : fallbackDate
  if (day) params.set('date', day)
  if (clinicId) params.set('clinic', clinicId)
  if (appointmentId) params.set('appointment', appointmentId)
  return '/clinic/appointments' + (params.size ? '?' + params.toString() : '')
}
