import { allowed } from '../server/roles.js'

const expected = {
  CUSTOMER: ['customer'],
  SHOP_ADMIN: ['shop_admin'],
  SUPER_ADMIN: ['shop_admin', 'clinic_staff', 'clinic_admin', 'clinical', 'super_admin'],
  CLINIC_ADMIN: ['clinic_staff', 'clinic_admin', 'clinical'],
  GENERAL_DOCTOR: ['clinic_staff', 'clinical'],
  ASSISTANT_DOCTOR: ['clinic_staff', 'clinical'],
  RECEPTIONIST: ['clinic_staff'],
  LAB_TECHNICIAN: ['lab_tech'],
  VENDOR: [],
  DISABLED: [],
}
const policies = ['customer', 'shop_admin', 'clinic_staff', 'clinic_admin', 'clinical', 'super_admin', 'lab_tech']
const failures = []
for (const [role, grants] of Object.entries(expected)) {
  for (const policy of policies) {
    const actual = allowed({ role }, policy)
    if (actual !== grants.includes(policy)) failures.push(role + ' ' + policy)
  }
}
if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
console.log('Role matrix passed: ' + Object.keys(expected).length + ' roles × ' + policies.length + ' access policies')
