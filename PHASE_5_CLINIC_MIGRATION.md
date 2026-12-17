# Phase 5 — Full Clinic Migration

## Patient navigation alignment

- [x] Compared the reference `PatientSidebar` and profile page with the dental app.
- [x] Added grouped Profile, EMR and Billing navigation, with URL-backed sections and responsive layout.
- [x] Added patient-specific appointment, vital signs, procedure, treatment plan, timeline, invoice, payment and ledger reads.
- [x] Removed unrelated operations links from the Lab Orders screen.
- [ ] Complete reference-level patient section forms, detailed views and actions, including billing and treatment plan workflows.
- [ ] Complete dedicated lab, inventory, HR, reports and settings workflows and verify each role in the browser.
- [ ] Verify visual and interaction parity against the reference on desktop and mobile.

## Source boundary

`clerk-nextjs` is the read-only behavior reference. This repository receives the implementation. The reference application is not modified.

## Current gap

The current `dental_app` clinic area contains patients, appointments, attendance, leave, staff, lists, clinical notes, visits, prescriptions and patient files. The full reference application additionally contains the following production clinic surfaces:

| Tranche | Reference capability | Current dental_app state |
|---|---|---|
| 5A | Clinic shell, role navigation and workspace | Implemented in this phase |
| 5B | Calendar parity, appointment statistics and appointment popovers | Day/week/month views, statistics and popover implemented; role/hosted acceptance open |
| 5C | Patient EMR hub, timeline, files, payments, invoices, prescriptions, plans and procedures | Partial patient profile; parity open |
| 5D | Treatment plans, procedures and invoice generation/payment | Open |
| 5E | Lab orders, stages, issues, billing and lab portal | Open |
| 5F | Inventory, stock consumption, purchases and vendors | Open |
| 5G | Attendance corrections, payroll, incentives and Sunday tasks | Open |
| 5H | Reports, dashboard, notifications, activity feed and settings | Open |
| 5I | Role-specific end-to-end acceptance and Android verification | Open |

## Completed implementation in this phase

- [x] Replaced the narrow bottom-navigation clinic shell with a responsive desktop/mobile clinic shell.
- [x] Added role-aware sidebar navigation modelled on the reference clinic application.
- [x] Added clinic header, clinic selector, search affordance, account and logout controls.
- [x] Kept existing working clinic routes behind the new shell.
- [x] Removed the misleading external full-clinic link from the clinic home.
- [x] Marked unported modules visibly as pending instead of linking to broken routes.
- [x] Verified the Vite production build.
- [x] Added day/week/month calendar views using the existing clinic appointment API.
- [x] Added appointment statistics and a patient/detail popover without changing the shared clinic schema.
- [x] Preserved appointment status transitions and clinic scoping in all views.
- [x] Added a database-backed operations workspace for treatment plans, invoices, lab orders, inventory, vendors, notifications, reports and clinic settings.
- [x] Added server-side clinic scoping for operations reads and administrator checks for reports/settings writes.
- [x] Added inventory consumption with stock-underflow protection.
- [x] Matched the reference application's universal clinic scope: “All clinics” omits the clinic filter for shared patient and appointment visibility, while create actions retain a concrete clinic ID.

## Migration rule for each tranche

Each tranche must include all four parts before it is marked complete:

1. React route and UI implementation in `dental_app`.
2. Equivalent backend route and server-side role checks.
3. Existing Neon schema and migration compatibility.
4. Role-specific local smoke test plus hosted acceptance test when a staging URL exists.

## Evidence and remaining gate for 5B

- [x] React implementation is in `src/pages/clinic/Appointments.jsx`.
- [x] Existing `/api/clinic/appointments` route and server-side clinic access checks are reused.
- [x] No new migration is required for this tranche; it reads the existing `appointments` table.
- [x] `npm run build`, `node --check server/clinic.js` and `git diff --check` pass.
- [ ] Run role-specific browser smoke tests for super admin, clinic admin, doctor and receptionist.
- [ ] Repeat the same checks against a staging deployment when a URL is available.

## Operations tranche evidence

### Reference comparison and implementation update

The reference remains read-only. The dental app now has dedicated dashboard, lab, inventory and payroll workspaces, plus a patient treatment-plan form.

| Area | Implemented in dental_app | Remaining acceptance and functionality |
|---|---|---|
| Dashboard | Date and clinic filters, financial overview, activity and links | Compare metric definitions and visual layout with reference |
| Lab | Filters, order creation, issue reporting, assigned technician portal, stage completion, issue resolution and billing approval/payments | Browser acceptance and additional reference edit flows |
| Inventory | Clinic-scoped stock, low-stock filter, item creation, consumption and purchase-order receipt/returns | Item editing and browser acceptance |
| Vendors and purchases | Vendor creation, purchases, payment history, purchase orders, returns and vendor credit display | Vendor credit settlement and browser reconciliation |
| Treatment plans | Catalog creation, editing before progress, procedure status, tooth selection, partial invoices and payments | Browser verification of ledger and reference parity |
| Payroll | Daily calculation from attendance, incentive entry, monthly draft generation, self-only staff access and admin CSV export | Browser verification and reference finalization workflows |
| Settings | Lookup editors, Sunday task amounts and payroll settings | Browser verification of remaining lookup-specific behavior |

The configured database contained 421 active shared procedures during the read-only check. Both clinic selections returned them. Inventory, lab orders and appointment categories had no rows in the checked database, so their empty states can be legitimate.

Verification included a production Vite build, Node syntax checks, read-only database queries for the operations workspaces and `git diff --check`. Write flows, authenticated browser parity and Android acceptance remain unverified. No production deployment was made.

- [x] Backend implementation: `server/operations.js` and routes in `server/app.js`.
- [x] Frontend implementation: `src/pages/clinic/ClinicOperations.jsx` with role-gated navigation.
- [x] Read-only endpoint smoke test passed for overview, treatment plans, invoices, lab orders, inventory, vendors, notifications, reports and settings.
- [x] Shared Neon database was queried; no new schema was required.
- [x] Added dedicated lab stage/billing, purchase order/return, payroll generation and treatment-plan/invoice forms and server routes.
- [x] Focused calculation tests, server import, Vite build and read-only Neon workspace checks passed.
- [x] Opt-in transactional smoke test passed for lab stages and billing, purchase receipts and returns, daily and monthly payroll, incentives, and treatment-plan invoice payments. Synthetic fixture writes were rolled back.
- [ ] Authenticated write flows and role-specific browser acceptance remain open. Follow `CLINIC_ROLE_BROWSER_TEST_CHECKLIST.md`.
- [ ] Hosted and Android acceptance remain open. No deployment was made in this tranche.

## Next coding tranche

Implement 5B and 5C together because the calendar and patient EMR are connected:

- Calendar day/week/month navigation.
- Appointment statistics and popover details.
- Appointment create/update/status parity.
- Patient profile workspace with tabs.
- Patient timeline, visits, clinical notes, prescriptions and files.
- Treatment-plan/invoice entry points from the patient workspace.

No Vercel or Android action is required for this coding tranche. The development Neon branch remains the test database.

## Clinic reference parity and role checks

The Clinic Next.js project was inspected as a read-only reference. Changes below live in dental_app.

| Area | Implementation |
|---|---|
| Patient sections | Dedicated sidebar and section-specific appointments, vitals, completed procedures, timeline and ledger displays |
| Prescriptions | Read-only detail view, clinician editor, drug search, clinic templates, date, doctor and signature indicator |
| Access | Server route policies, clinic-scoped record writes, inactive Clerk metadata handling and receptionist read access |
| Lab | Order details and editing with completed-stage protection, assigned technician workflow, billing and issues |
| Inventory and vendors | Detail editing, stock consumption and existing purchase/return workflows |
| HR | Attendance correction requests and administrator review with transactional updates |
| Reports | Super-admin payroll, attendance, lab costs, inventory, revenue and patient-payment reports with CSV export |

Verification used the Vite production build, Node syntax checks, role matrix and route-denial tests, financial calculation tests, and a configured database fixture transaction rolled back after testing. The transaction exercised corrections, report queries, lab edits and billing, inventory/vendor edits, purchasing returns, payroll and invoice payments.

Authenticated role-by-role browser acceptance and exact visual comparison remain open. Reports offer CSV and Excel workbook export. Browser verification remains pending. Hosted and Android acceptance remain open. No deployment was performed in this tranche.

The consolidated working-state tracker is [Clinic integration backlog](CLINIC_INTEGRATION_BACKLOG.md). Record browser outcomes in the [role checklist](CLINIC_ROLE_BROWSER_TEST_CHECKLIST.md).
