# Metro Dental Unified Android Application

## End goal

One Android application containing two protected areas:

- Customer/shop portal: products, cart, Razorpay checkout and customer orders.
- Clinic portal: the complete clinic-management system currently implemented in `clerk-nextjs`.

The final system uses one Clerk instance, one Neon database, two isolated R2 buckets, one Vercel deployment and one Capacitor Android package.

## Current baseline

- [x] `dental_app` builds with Vite.
- [x] Capacitor Android project exists.
- [x] Shop routes and shop API exist.
- [x] Clinic mobile subset exists.
- [x] Neon development branch contains the clinic schema and shop tables.
- [x] Reusable shop migration exists at `db/migrations/001_shop_tables.sql`.
- [x] Shop migration command exists: `npm run db:shop`.
- [x] Development branch contains the clinic baseline plus the five shop tables.
- [x] Migration ledger migration exists at `db/migrations/000_schema_migrations.sql`.
- [ ] Full clinic functionality is ported into `dental_app`.
- [ ] Product-image signed viewing is complete and verified.
- [ ] Razorpay live/test flow is verified end to end.
- [ ] Android login and Google callback are verified on a physical device.
- [ ] Signed APK/AAB and Play Store release are complete.

## Phase 0 — Scope and architecture freeze

See [`PHASE_0_SCOPE_ARCHITECTURE.md`](PHASE_0_SCOPE_ARCHITECTURE.md) for the accepted architecture decisions.

- [x] Confirm `dental_app` is the final APK source.
- [x] Keep `clerk-nextjs` as the clinic behavior/reference source during migration.
- [x] Select one canonical production Clerk instance.
- [x] Select one canonical production Neon database.
- [ ] Select the final Vercel production domain.
- [x] Confirm package ID `com.metrodental.app`.
- [x] Confirm the final two-area navigation for customers, staff and super admins.

Gate: no unresolved decision about the canonical Clerk, Neon database, Vercel domain or Android package.

## Phase 1 — Database consolidation

- [x] Use the Neon child branch for development.
- [x] Preserve the clinic tables and existing clinic data.
- [x] Apply `db/migrations/001_shop_tables.sql` to the development branch.
- [ ] Compare the complete clinic schema against the `clerk-nextjs` Neon baseline.
- [ ] Verify all shop and clinic foreign keys, indexes and constraints.
- [ ] Migrate any existing shop products, customers and orders if required.
- [ ] Add a migration ledger or version table for future production migrations.
- [ ] Stop relying on runtime-only table creation for production setup.
- [ ] Apply the same approved migration files to the production branch during cutover.

Gate: both portals can read and write their own tables in the same Neon database without cross-area data corruption.

## Phase 2 — Clerk identity and authorization

See [`PHASE_2_CLERK_AUTHORIZATION.md`](PHASE_2_CLERK_AUTHORIZATION.md) for the implemented local role contract and verification.

- [x] Use one Clerk instance for both areas.
- [x] Configure the owner contract as `SUPER_ADMIN` with both clinic IDs.
- [x] Confirm customer accounts use `CUSTOMER`.
- [x] Confirm store-only administrators use `SHOP_ADMIN`.
- [x] Confirm clinic administrators use `CLINIC_ADMIN` and assigned clinics.
- [x] Confirm doctor, assistant, receptionist, lab and vendor roles.
- [x] Configure the local Clerk metadata/session contract used by the backend.
- [x] Test server-side authorization for every role with `npm run auth:audit-roles`.
- [ ] Add Android callback URL `com.metrodental.app://oauth-callback`.

Gate: one Clerk login routes each user to the correct area and cannot bypass server-side permissions.

## Phase 3 — Environment and storage contract

See [`PHASE_3_STORAGE_CONTRACT.md`](PHASE_3_STORAGE_CONTRACT.md) for the implemented bucket mapping and signed-image design.

- [x] Use the actual `dental_app/.env` names as the source contract.
- [x] Keep clinic storage mapped to `R2_ENDPOINT_URL` and `R2_BUCKET_NAME`.
- [x] Keep shop storage mapped to `R2_ENDPOINT_URL_APP_STORAGE` and `R2_BUCKET_NAME_APP_STORAGE`.
- [x] Keep product and clinic files in separate buckets.
- [x] Keep patient files private.
- [x] Use signed GET URLs for clinic files.
- [x] Use signed GET URLs for shop product images.
- [ ] Configure R2 CORS for the final Vercel domain and Android web origin.
- [ ] Verify product upload, product display, patient upload and patient display separately.

Gate: no clinic file is reachable through the shop bucket, and no product upload is written to the clinic bucket.

## Phase 4 — Shop completion

See [`PHASE_4_SHOP_RELEASE.md`](PHASE_4_SHOP_RELEASE.md) for the implementation audit and acceptance test.

- [ ] Product create, edit, stock and deactivate flows.
- [ ] Product image upload and signed display.
- [ ] Customer registration and login.
- [ ] Cart and checkout.
- [ ] Razorpay order creation.
- [ ] Payment signature verification.
- [ ] Webhook signature verification.
- [ ] Duplicate webhook idempotency.
- [ ] Customer order history.
- [ ] Admin order list and status updates.
- [ ] Payment failure handling.
- [ ] Refund/cancellation behavior if required by the business.

Gate: a test customer can purchase a test product, the payment is verified, and the shop administrator can see and update the order.

## Phase 5 — Clinic feature migration

See [`PHASE_5_CLINIC_MIGRATION.md`](PHASE_5_CLINIC_MIGRATION.md) for the source-to-target migration map, completed shell tranche and current calendar tranche evidence.

Port the behavior, rules, APIs and screens from `clerk-nextjs` into `dental_app`.

- [ ] Dashboard and cross-clinic navigation.
- [ ] Patient search, registration, profile and timeline.
- [ ] Appointments and calendar (day/week/month UI implemented; role-specific and hosted acceptance still open).
- [ ] Clinical notes and lookup suggestions.
- [ ] Visits, vitals and dental chart.
- [ ] Treatment plans (workspace listing implemented; create/update/invoice workflows remain).
- [ ] Prescriptions and templates.
- [ ] Patient files and X-rays.
- [ ] Invoices, payments, receipts and dues (listing/dues summary implemented; payment workflow remains).
- [ ] Lab orders, stages, shades, work types and lab billing (listing implemented; workflow remains).
- [ ] Lab technician portal.
- [ ] Inventory and stock consumption (listing and guarded consumption implemented; purchasing workflow remains).
- [ ] Vendors, purchases and purchase payments (vendor listing implemented; purchasing workflow remains).
- [ ] Attendance and corrections.
- [ ] Leave workflows.
- [ ] Payroll and incentives (settings surface implemented; payroll generation remains).
- [ ] Reports and exports (database-backed summary reports implemented; export remains).
- [ ] Notifications and activity feed (notifications list/read implemented; activity feed remains).
- [ ] Settings and lookup administration (settings update implemented; complete lookup parity remains).
- [ ] Vendor and laboratory role restrictions.

Gate: no production clinic workflow requires opening the separate Next.js application.

## Phase 6 — Unified application navigation

- [ ] Customer login opens the shop/customer area.
- [ ] Clinic staff login opens the clinic area.
- [ ] Shop admin login opens shop administration.
- [ ] Super admin can switch between shop administration and both clinics.
- [ ] Clinic staff cannot access shop administration.
- [ ] Customers cannot access clinic routes.
- [ ] Back navigation and logout work across all areas.
- [ ] Remove the temporary external full-clinic link after migration acceptance.

Gate: all role-to-area transitions work within one APK and one session.

## Phase 7 — Production web deployment

- [ ] Configure Vercel variables using the final `dental_app` names.
- [ ] Use the production Neon connection string.
- [ ] Configure the production Clerk instance.
- [ ] Configure both R2 buckets and CORS.
- [ ] Configure Razorpay test webhook first.
- [ ] Deploy to the final Vercel domain.
- [ ] Run unauthenticated health and public shop checks.
- [ ] Run authenticated checks for each role.
- [ ] Verify logs, API errors and database writes.

Gate: production web flows pass before Android packaging.

## Phase 8 — Android integration

- [ ] Set the final server URL in `capacitor.config.json`.
- [ ] Run `npm run build`.
- [ ] Run `npm run android:sync`.
- [ ] Confirm deep-link configuration in Android.
- [ ] Test email/password login on a physical device.
- [ ] Test Google login and browser return to the APK.
- [ ] Test customer checkout on device.
- [ ] Test clinic file upload using camera and file picker.
- [ ] Test signed file/image viewing.
- [ ] Test logout, app restart and expired sessions.
- [ ] Test slow network and offline error messages.

Gate: Android device testing passes for customer, super admin, clinic admin, doctor and receptionist accounts.

## Phase 9 — Release and Google Play Store

- [ ] Create a release signing key and store it securely.
- [ ] Build a signed AAB.
- [ ] Configure app name, icon, splash screen and version code.
- [ ] Publish privacy policy and terms.
- [ ] Complete Google Play Data Safety declaration.
- [ ] Declare health-related patient data handling accurately.
- [ ] Add account deletion if user account creation remains available.
- [ ] Prepare reviewer test accounts for customer, shop admin and clinic roles.
- [ ] Complete internal testing track.
- [ ] Complete closed testing requirements.
- [ ] Release to production after acceptance sign-off.

Gate: Play Console accepts the signed AAB and all required policy declarations.

## Final end-to-end acceptance test

1. Customer signs up through Clerk.
2. Customer logs into the shop.
3. Customer views products, adds an item and completes Razorpay test checkout.
4. Shop administrator sees the order and updates its status.
5. Super admin logs out and back in.
6. Super admin opens both clinics and sees the correct clinic scope.
7. Clinic admin creates staff and manages attendance/leave.
8. Doctor creates a patient visit, clinical record and prescription.
9. Staff uploads and views a private patient file.
10. Clinic admin creates an invoice, records payment and views the receipt.
11. Lab, inventory, payroll and reports workflows are tested by their permitted roles.
12. The same flows are repeated from the Android APK.

The release is complete only when this test passes on the deployed environment and on a signed Android build.
