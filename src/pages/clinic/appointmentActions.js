export const APPOINTMENT_STATUS_OPTIONS = ['CONFIRMED', 'WAITING', 'ENGAGED', 'COMPLETED', 'NO_SHOW']

const quickActions = {
  SCHEDULED: [['CONFIRMED', 'Confirm'], ['WAITING', 'Check in']],
  CONFIRMED: [['WAITING', 'Check in']],
  WAITING: [['ENGAGED', 'Engage']],
  ENGAGED: [['COMPLETED', 'Check out']],
  IN_PROGRESS: [['COMPLETED', 'Check out']],
}

export const appointmentQuickActions = (status) => quickActions[status] || []
