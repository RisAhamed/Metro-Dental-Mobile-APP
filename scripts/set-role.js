// Gives an EXISTING account (the person must have signed up in the app first) a role.
//   npm run set-role -- owner@clinic.com SUPER_ADMIN
//   npm run set-role -- shop@clinic.com SHOP_ADMIN
//   npm run set-role -- admin@clinic.com CLINIC_ADMIN clinic_a
// Everything else (doctors, receptionists) is created inside the app by the Clinic Admin.
import { createClerkClient } from '@clerk/backend'
import pg from 'pg'

const [email, role, requestedClinic] = process.argv.slice(2)
const ROLES = ['SUPER_ADMIN', 'SHOP_ADMIN', 'CLINIC_ADMIN']
const CLINIC_IDS = ['clinic_a', 'clinic_b']
if (!email || !ROLES.includes(role) || (requestedClinic && !CLINIC_IDS.includes(requestedClinic))) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}> [clinic_a|clinic_b]`)
  process.exit(1)
}
if (!process.env.CLERK_SECRET_KEY || !process.env.DATABASE_URL) {
  console.error('CLERK_SECRET_KEY and DATABASE_URL must be set in .env')
  process.exit(1)
}

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
const found = await clerk.users.getUserList({ emailAddress: [email.toLowerCase()] })
if (!found.totalCount) {
  console.error(`No account with ${email}. Ask the person to sign up in the app first, then run this again.`)
  process.exit(1)
}
const cu = found.data[0]
const primary = cu.emailAddresses.find((e) => e.id === cu.primaryEmailAddressId) || cu.emailAddresses[0]
if (primary?.verification?.status !== 'verified') {
  console.error('That email address is not verified yet. Finish the sign-up verification first.')
  process.exit(1)
}

const clinicIds = role === 'SUPER_ADMIN' ? CLINIC_IDS : requestedClinic ? [requestedClinic] : CLINIC_IDS
const publicMetadata = { role }
if (role !== 'SHOP_ADMIN') Object.assign(publicMetadata, { clinicIds, primaryClinicId: clinicIds[0] })
await clerk.users.updateUserMetadata(cu.id, { publicMetadata })

if (role !== 'SHOP_ADMIN') {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const name = [cu.firstName, cu.lastName].filter(Boolean).join(' ') || email.split('@')[0]
  await db.query(
    `INSERT INTO users (uid, name, email, phone, role, primary_clinic_id, clinic_ids, is_active, created_by)
     VALUES ($1,$2,$3,'',$4,$5,$6,true,'set-role script')
     ON CONFLICT (uid) DO UPDATE SET role = EXCLUDED.role, is_active = true`,
    [cu.id, name, email.toLowerCase(), role, clinicIds[0], clinicIds],
  )
  await db.end()
}
console.log(`Done: ${email} is now ${role}. They must sign out and sign in again.`)
