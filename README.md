# Metro Dental - one app (website + shop + clinic staff), Android-ready

One project, one login, one database. What a person sees depends on their **role**:

| Role | Created how | Sees |
|---|---|---|
| Customer | signs up in the app | website pages, shop, cart, checkout, my orders |
| Shop Admin | `npm run set-role -- email SHOP_ADMIN` | products, prices, photos, paid orders |
| Owner (Super Admin) | `npm run set-role -- email SUPER_ADMIN` | everything; the only one who can add Clinic Admins |
| Clinic Admin | Owner adds in app (or `set-role`) | adds / switches off staff, resets passwords, team attendance, reviews leave |
| Doctor / Assistant / Receptionist | **Clinic Admin adds in the app** (Staff tab) | patients, visits, own attendance, own leave |

The role is stored in Clerk "public metadata" and is checked **on the server for every request**
(`server/roles.js`, `server/app.js`). Hiding a button in the app is only for convenience.

## First-time setup (about 30 minutes)
1. `npm install`
2. Copy `.env.example` to `.env` and fill in YOUR OWN values (Neon, Clerk, R2, Razorpay).
3. `npm run db:clinic` - creates the clinic tables in the same Neon database. If the old shop `users`
   table exists it is renamed to `shop_customers` first (orders keep working). Safe to run twice.
4. `npm run dev` and open http://localhost:5173
5. Sign up in the app with the owner's email and verify it, then:
   `npm run set-role -- owner@yourclinic.com SUPER_ADMIN`
   and the same with `SHOP_ADMIN` for whoever manages the shop. They sign out and in again.
6. Log in as the owner, open **Clinic -> Staff -> Add** and create a receptionist. Log in with the
   temporary password on a second browser to see the staff view.

## Demo mode (no Clerk, for showing the app on your own computer)
1. In `.env` set `DEMO_MODE=true` and `VITE_DEMO_MODE=true` (Clerk keys can stay empty).
2. Use a LOCAL Postgres (pgAdmin) in `DATABASE_URL`, then run `npm run db:clinic` and `npm run demo:seed`.
3. `npm run dev` -> open the login page -> tap a person (customer, shop admin, owner, clinic admin, doctor, receptionist).
The owner / clinic admin can also add new staff in the Staff tab; the new person then appears on the login screen.
Safety: demo mode switches itself off on Vercel / production, and `demo:seed` refuses a non-local database.
Never build the Play Store app with `VITE_DEMO_MODE=true`. Shop checkout still needs Razorpay test keys; product photos need R2.

## Deploy the website / API (free): Vercel
Push to GitHub (`.env` is git-ignored), import in Vercel, add every variable from `.env.example`.
Add the Razorpay webhook: `https://YOUR-SITE.vercel.app/api/payments/razorpay/webhook`.
In Clerk, add your Vercel domain. The Android app opens this live site, so a website update is an app update.
For Android sign-in to return from the browser, also add `com.metrodental.app://oauth-callback`
to the Clerk instance's allowed **Redirect URLs**.

## Android app (Play Store)
```
npm run cap:url -- https://YOUR-SITE.vercel.app   # which live site the app opens
npm run android:add                               # first time only (needs Android Studio installed)
npm run android:sync                              # after every change
npm run android:open                              # opens Android Studio -> Build -> Generate Signed Bundle (.aab)
```
The Android add/sync commands register the `com.metrodental.app://oauth-callback` deep link
used by Clerk, so Google sign-in can return from Chrome to the app. Rebuild and reinstall the
APK after syncing for this change to take effect.
Google authentication may open the system browser because Google does not allow sign-in inside
embedded WebViews; email and password sign-in remain in the app.
Why the app opens the live site: Clerk production keys only work on your real domain, so loading
the site inside the app is the most reliable way to keep login working.

Play Console checklist: one-time developer fee, privacy policy URL, Data Safety form (the app handles
health-related patient data), in-app account deletion (Play requires it when accounts can be created),
test logins for each role for Google's reviewers, and your own app-signing key kept safe.
Check Play Console for the current testing rules for new developer accounts before promising a date.

## Full clinic system
Every clinic feature (billing, prescriptions, lab, inventory, payroll, reports ...) is in the separate
`metro-dental-clinic-full.zip`. It shares this app's login and database (see its SETUP_FULL_CLINIC.md).
Set `VITE_CLINIC_WEB_URL` to its address and staff get an "Open the full clinic system" button.

## What is in the clinic part right now
Phase 2 (patient record): edit patient (allergies, past diseases, history), clinical notes with suggestions,
visit records (vitals, dental chart, diagnosis, treatment, next visit), prescriptions (drug suggestions, templates,
share / print). Doctors and admins write; receptionists read.
Done in Phase 1: staff accounts (create, switch off/on, reset password), patients (search, add, profile),
visits (day list, book, walk-in with token, check-in -> complete, cancel / no-show), attendance
(clock in/out, team view), leave (apply, cancel, approve / reject, approved leave becomes ON_LEAVE).
It reads and writes the **same tables** as the desktop clinic system, so both stay in sync.

Patient registration includes demographics, Practo reference ID, referral source, contact/address,
medical history, allergies, and clinic-specific patient groups. Patient lists and profiles are restricted
to the selected clinic for staff; the Super Admin can access records across clinics.

Not in the app yet (still in the full clinic system): patient files / X-ray upload, invoices and payments,
treatment plans, lab orders and the lab portal, inventory, payroll, reports,
notifications screen, activity feed. Lab / vendor accounts see a "not available yet" message.

## Patient files and X-rays (private storage)
Files go to a PRIVATE Cloudflare R2 bucket, never the public product-photo bucket.
1. Put the bucket name in `R2_CLINIC_BUCKET` (use the same bucket as the full clinic system so both see the same files).
2. R2 dashboard -> that bucket -> Settings -> CORS policy, paste (add your own website address):
```json
[{ "AllowedOrigins": ["https://YOUR-SITE.vercel.app", "http://localhost:5173"],
   "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
```
Photos and PDFs up to 10 MB are accepted. Viewing uses a 5-minute private link.

## Safe-use notes
* Temporary passwords are shown once to the Clinic Admin; staff should change it under the round account button.
* Switching a staff account off blocks it immediately (Clerk ban + database flag).
* A clinic admin can only manage staff of their own clinics, and cannot touch other admins.
* Staff can only write (book, clock in, apply) in clinics they belong to.
* Never commit `.env`. Rotate keys if a zip with real keys was ever shared.
