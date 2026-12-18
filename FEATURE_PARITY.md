# Metro Dental feature status

The dental_app contains the shop and clinic workspaces. The Clerk Next.js clinic project is the read-only reference. Full visual and interaction parity remains unverified.

## Development status

| Area | Current state |
|---|---|
| Login and roles | Shared Clerk login and server role policies implemented. Real role sessions need acceptance testing. |
| Patients and calendar | Registration, profile, search, appointment and calendar workflows implemented. Reference comparison and browser acceptance remain open. |
| Clinical notes, visits and prescriptions | Editors, lookup lists, templates, chart and print actions implemented. Verify all writes and output in browser. |
| Treatment plans and billing | Plan, procedure, invoice, payment, credit and correction workflows implemented. Corrections retain negative ledger entries. Verify populated records, reconciliation and print output. |
| Labs and inventory | Order stages, lab portal, stock, purchasing and returns implemented. Verify assigned-user and financial flows. |
| HR and payroll | Attendance, corrections, leave, Sunday incentives and payroll implemented. Verify role-specific flows. |
| Reports and settings | Reports, CSV and Excel export, lookup settings and additive default-data setup implemented. Migration 003 must be applied to the intended database before clinic-specific setup. Verify against reference data. |
| Shop | Catalog, cart, checkout and admin screens implemented. Verify live payment and storage separately. |
| Android | Release acceptance remains open. Verify the deployed URL, signed build and device behavior. |

## Tracking

- [Development backlog](CLINIC_INTEGRATION_BACKLOG.md) records implementation and remaining verification.
- [Role browser checklist](CLINIC_ROLE_BROWSER_TEST_CHECKLIST.md) records manual acceptance.
- [Android release checklist](UNIFIED_ANDROID_RELEASE_CHECKLIST.md) records release and device checks.

Continue comparing reference actions and layouts, fixing differences and verifying persistence and permissions. Implemented workflows alone do not establish complete reference parity.

## Source mapping

Paths in the reference column are relative to `clerk-nextjs`. Target UI files are under `src/pages/clinic` unless noted. API names are relative to `/api/clinic` except the lab portal. These mappings identify the implementation paths. They do not certify authenticated browser behavior or every legacy record shape.

| Module | Reference source | Target UI and API flow | Access and verification |
|---|---|---|---|
| Layout | `components/layout/Sidebar.tsx`, `Header.tsx`, `GlobalSearch.tsx` | `ClinicLayout.jsx`, `PatientQuickSearch.jsx`, `ClinicContext.jsx`; `info`, `patient-search` | Server supplies assigned clinics and role. Verify menu, focus, search and back on devices. |
| Dashboard | `app/(dashboard)/admin/page.tsx` | `AdminDashboard.jsx`, `ClinicHome.jsx`; `admin-dashboard`, `/summary` under `/api/clinic` | Owner financial dashboard, staff summary. Verify date and clinic drill-downs. |
| Calendar | `app/(dashboard)/calendar/page.tsx`, `components/calendar/*` | `Appointments.jsx`, `AppointmentNew.jsx`, `BookingPatientSearch.jsx`; appointment and reminder APIs | Staff reads, server validates clinic and actions. Verify booking, status and time zones. |
| Patients | `app/(dashboard)/patients/[patientId]/profile/page.tsx`, `components/patients/*` | `Patients.jsx`, `PatientNew.jsx`, `PatientEdit.jsx`, `PatientDetail.jsx`, `PatientSections.jsx`; `patients`, patient `sections` and `timeline` | Cross-clinic history follows patient. Verify registration, relationships and permitted edits. |
| Clinical visits and notes | `components/visits/*`, `components/clinical/*`, `components/dental/*` | `VisitForm.jsx`, `VisitClinicalEditor.jsx`, `DentalChart.jsx`, `NotesTab.jsx`; `visits`, patient `notes`, `note-lookups` | Clinical writes, staff reads and billing actions checked by server. Verify completed records and chart edits. |
| Plans and billing | `components/plans/TreatmentPlanForm.tsx`, `components/procedures/*`, `components/invoices/InvoicePrint.tsx` | `TreatmentPlanWorkspace.jsx`, `PatientInvoices.jsx`, `InvoiceDetail.jsx`, `PatientLedger.jsx`; `operations/treatment-plans`, invoice and payment APIs | Clinical plan actions, clinic checks. Verify partial invoicing, balances and print. |
| Prescriptions and files | `components/prescriptions/*`, `components/patients/PatientFiles.tsx` | `RxForm.jsx`, `RxTab.jsx`, `PrescriptionLibrary.jsx`, `FilesTab.jsx`, `PrescriptionDocument.jsx`; patient prescriptions/files, `drugs`, `prescription-templates` | Clinical prescription writes, staff file upload and clinical deletion. Verify templates, private downloads and print. |
| Lab | `app/(dashboard)/lab-orders/*`, `components/lab/LabOrderForm.tsx` | `LabWorkspace.jsx`, `LabOrderEditor.jsx`, `LabPortal.jsx`; `operations/lab-orders`, `lab-catalog`, `/api/lab-portal/orders` | Clinical edits and issues, admin billing, assigned technician stage completion. Verify both clinics and billing history. |
| Inventory and purchasing | `app/(dashboard)/inventory/*`, `components/inventory/PaymentModal.tsx` | `InventoryWorkspace.jsx`, `InventoryItemQuickAdd.jsx`, `PurchaseOrders.jsx`; `operations/inventory`, `vendors`, `purchases`, `purchase-orders` | Admin financial actions, staff stock access. Purchase entry supports full invoice totals and inline catalog creation. Verify receipt, return, payment and vendor credit. |
| HR and payroll | `app/(dashboard)/hr/*`, `app/(dashboard)/admin/payroll/page.tsx`, `components/hr/SundayTaskPanel.tsx` | `Attendance.jsx`, `AttendanceCorrections.jsx`, `Leaves.jsx`, `SundayTasks.jsx`, `PayrollWorkspace.jsx`; attendance, leave and payroll APIs | Review and generation have separate server permissions. Verify with staff and owner accounts. |
| Reports | `app/(dashboard)/admin/reports/page.tsx`, `app/api/admin/reports/[type]/route.ts` | `ReportsWorkspace.jsx`, `src/lib/reportPresentation.js`; `operations/reports`, CSV, Excel and print | Super admin report API. Verify populated totals and exports. |
| Settings and users | `app/(dashboard)/admin/settings/*`, `app/(dashboard)/admin/users/*` | `Lists.jsx`, `SettingsWorkspace.jsx`, `Staff.jsx`, `ClinicDefaults.jsx`; `lists`, `operations/settings`, staff APIs | List-specific permissions and clinic scope. Verify changes propagate to dependent forms. |

## Evidence boundary

Payroll daily calculations use the UTC weekday of the service's calendar-date value. Daily staff selection is restricted to payroll-eligible roles. Authorized payroll generation and totals still require browser verification.

Treatment-plan estimates now use the shared clinic letterhead and include plan status, author and procedure completion details. The procedure sidebar pages through the existing catalog API. Printed output and catalog navigation still need populated browser verification.

Visit attachment lists now query the selected visit directly and page its files, including when the patient's overall file history exceeds the first page.

Patient file history supports independent managed and legacy attachment pages, server-side tag filtering and lazy private thumbnails. Upload session choices are paged within the selected clinic.

Prescription history and library lists now support pagination. Editing loads the selected prescription directly using the patient and prescription IDs.

Invoice detail and patient-history print actions share `InvoiceDocument.jsx` and `ClinicDocumentHeader.jsx`. Patient invoice links support paged history and direct lookup. Authenticated output verification remains open.

Clinical notes and visit-note history now have independent pagination. Browser verification with populated records remains pending.

Settings lists now support paging beyond the initial result limit. Surgery type writes require the super admin, and clinic admins can navigate to procedure settings. Populated browser verification remains pending.

Treatment-plan details now provide mobile procedure cards with shared desktop actions. Patient sections and timeline support paging through the existing APIs. Timeline filtering uses source-specific queries and expands source records into activities. See `CLINIC_INTEGRATION_BACKLOG.md` for verification limits.

Timeline paging now treats completed procedures as dated events independently of plan creation, using `server/timeline-page.js`.

Patient section navigation in `PatientDetail.jsx` and `PatientSections.jsx` remains available when opening clinical notes. `VisitForm.jsx` now reflects clinic assignment for editing and billing controls. Browser verification remains pending.

Payroll now exposes the role-specific salary breakdown and print/PDF action from both desktop and mobile record views in `PayrollWorkspace.jsx`, following the reference `hr/my-payroll/page.tsx` breakdown. Authenticated print behavior remains unverified.

The source mappings and automated tests cover selected paths. Complete visual parity, populated legacy records, authenticated role sessions and external file access still require verification. Database migrations and deployment remain outside this integration task.

Patient group management is available directly from the patient directory. Group and medical-history pickers support server-side search and pagination. The admin dashboard links purchase-order counts to purchase orders. Sidebar selection preserves the active view when additional query parameters are present.
