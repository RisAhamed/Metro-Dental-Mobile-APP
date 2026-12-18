# Clinic integration backlog

## Calendar compact controls

- [x] Keep date navigation and view selection visible on narrow screens. Move clinic and date shortcuts into an expandable panel.
- [x] Use explicit India-time date parts for the shared clinic date string across device locales.
- [ ] Verify calendar height, scrolling, booking and expanded controls on Android and desktop browsers.

## Calendar sidebar reminders

- [x] Load reminders independently of the visible calendar date, as in the reference sidebar.
- [x] Add clinic and doctor filtering, descending date order and pagination.
- [x] Add sidebar query and India-time boundary tests. All 79 tests and the web build passed.
- [ ] Verify reminder creation, paging and deletion in an authenticated browser.

## Appointment invoice creation

- [x] Connect appointment details and patient invoices to a treatment-plan invoice selector.
- [x] Reuse the existing procedure selection, clinic authorization and invoice generation flow. Open the generated invoice after saving.
- [x] Show patient age and available advance balance in appointment details. All 79 tests, the web build and diff checks passed.
- [ ] Verify invoice selection and generation using authorized test records in the browser.

## Appointment status controls

- [x] Add reference-style confirm, check-in, engage and checkout actions to schedule cards and appointment details.
- [x] Add a status selection menu to each writable schedule card and show clinic, doctor and category.
- [x] Test the status action mapping. All 80 tests, the web build and diff checks passed.
- [ ] Verify status updates and clinic permissions with authenticated test appointments.

## Prescription drug suggestions

- [x] Preserve entered instructions, food guidance and unspecified dose fields when selecting a catalog suggestion, as in the reference form.
- [x] Apply supplied catalog frequency defaults and clear conflicting legacy frequency values.
- [x] Add regression tests. All 82 tests, the web build and diff checks passed.
- [ ] Verify suggestion selection and prescription editing with authorized test records.

## Treatment plan procedure search and chart

- [x] Move procedure search into the plan editor, with inline results, costs and custom entries.
- [x] Search the clinic-scoped catalog on the server so matches beyond the initial result limit remain accessible.
- [x] Match the reference's adult/child selection, jaw labels and tooth buttons.
- [ ] Verify search, tooth selection and saved totals in an authenticated browser.

## Clinic settings

- [x] Settings support clinic-specific payroll, incentives and working hours with validated time ranges.
- [x] Scoped lookup editors select the clinic, show group counts and protect shared and other-clinic entries.
- [x] All lookup reads succeeded against the configured database. Settings validation tests and build pass.
- [ ] Verify settings changes and downstream lookup/payroll updates in authenticated test sessions.

## Reports

- [x] Report form includes clinic selection and reference-specific period controls. Generated reports retain their selected scope.
- [x] Excel exports preserve numeric cell types. Reports support print and CSV export.
- [x] Invalid report types and payment date ranges are rejected. All six report queries ran against the configured database without writes.
- [ ] Verify workbook contents and printed reports using populated test records. The sampled clinic and period returned no rows.

## Patient registration and profile

- [x] Added baseline vital signs, family relationship and referring-patient lookup to registration and editing.
- [x] Added current medicines and general notes to registration, and baseline vitals and allergies to the profile display.
- [x] Added input validation and referring-patient existence checks. Patient insert SQL plan validated without writes. Build and 21 tests pass.
- [ ] Verify registration, editing and cross-clinic referral links with authorized test records in the browser.

## Calendar schedule and access

- [x] Added calendar clinic filter, independent daily schedule navigation, online/offline filters and status actions.
- [x] Time-grid headers stay visible while scrolling. Empty slots open booking directly.
- [x] Appointment and doctor reads enforce assigned clinic scope. Scope tests and read-only database checks pass.
- [ ] Verify calendar layout, booking and status changes with authenticated desktop and Android sessions. The configured branch returned no appointments or doctors in the sampled reads.

## Prescription library

- [x] Added recent/all drug sections, selected-clinic drug searches and explicit drug creation. Saving a prescription no longer silently creates catalog entries.
- [x] Template sidebar refreshes after saving. Instructions can be expanded per medicine.
- [x] Scoped drug read verified against configured database. Build and automated tests pass.
- [ ] Verify drug creation, template saving/loading and print output with an authorized account. The configured branch returned no drugs for clinic A during the read check.

## Patient billing and ledger

- [x] Ledger and payments show totals, transaction details, filters, print and CSV export. Running balances are calculated chronologically before filtering.
- [x] Payment detail query plan verified against the configured database. Build and 17 automated tests pass.
- [ ] Verify authenticated payment recording, ledger totals and print/export on desktop and Android with test records.

## Calendar and patient workflow changes — 17 December 2026

- [x] Treatment-plan form includes a searchable catalog sidebar, inline catalog creation, expandable tooth charts and cost summaries.
- [x] Procedure actions follow forward status transitions and can record a payment atomically on completion.
- [x] Invoice selection excludes already invoiced procedures and opens the resulting invoice. Patient timeline and completed procedures link to the corresponding plan or invoice.
- [x] Plans with progress or billing support editing plan details without rewriting procedure history.
- [x] Procedure insert and invoice lookup SQL plans validated without writes. Payment allocation tests and production build pass.
- [ ] Verify catalog creation, procedure completion, payment recording and invoice navigation in authenticated browsers.

- [x] Attendance board includes active staff without records, date selection, correction indicators and authorized clock-in/out actions.
- [x] Delegated attendance checks clinic assignments and prevents duplicate clock actions.
- [x] Payroll supports custom date ranges and Excel exports with separate incentive columns.
- [x] Attendance and payroll read queries passed against the configured database. Period validation and access tests pass.
- [ ] Verify delegated clock actions, custom payroll generation and Excel downloads with authorized test accounts.

- [x] Inventory supports category/vendor filters, item purchase history and vendor financial summaries.
- [x] Inventory category settings store default units and populate the item form.
- [x] Inventory and category reads passed against the configured database. The branch contained no inventory items or categories for an interactive data check.
- [ ] Verify inventory filters, category editing and purchase history with authorized test records in the browser.

- [x] Lab orders support linked visits, due dates, work types, shades, stage templates, deadlines and prices.
- [x] Lab stage updates protect completed stages and recalculate billing with payment limits.
- [x] Added clinic-admin sidebar links for leave/correction reviews and a horizontally scrollable patient navigation bar on mobile.
- [x] Lab SQL plans validated without writes. Stage validation tests and production build pass.
- [ ] Verify lab creation, editing, technician completion, billing approval and patient navigation in authenticated browsers.

- [x] Clinical notes support doctor selection, date/time and recent note text.
- [x] Clinical notes open inline and expand individual records. Patient files include legacy visit attachments.
- [x] Treatment plans support catalog search, custom procedures, editable names and procedure status, and full-mouth tooth selection.
- [x] Treatment-plan validation checks FDI tooth numbers and currency precision.

- [x] Added visit doctor selection, interactive adult/child dental charts, billing and payment recording, and session file attachments.
- [x] Corrected visit insert parameter mapping. PostgreSQL EXPLAIN validated visit and payment statements without writing records.
- [x] Completed visits are read-only in the form and protected against billing and clinical updates.
- [ ] Verify visit draft creation, completion, payments and R2 attachments with authorized test accounts in the browser.

- [x] Added day/week time grids, a month grid, date navigation and a scrollable calendar workspace.
- [x] Added booking, walk-in and reminder dialogs, slot shortcuts, appointment editing and status actions.
- [x] Booking stores category, duration, ABHA ID and referral source/relationship. New referral sources and relationships can be added inline.
- [x] Patient search includes cross-clinic records. Clinic-filtered lists include patients with appointments or visits at that clinic.
- [x] Added inline patient registration during booking, patient list pagination and group-name filtering with counts.
- [x] Added a mobile patient-section drawer and grouped profile details.
- [x] Prescription library sits beside the form on desktop. Printing uses the dedicated print portal.
- [x] Checked the configured database schema and PostgreSQL query plans for the new appointment and reminder writes without executing those writes.
- [ ] Verify booking, edits, reminders, referral creation and cross-clinic results in authenticated browsers.
- [ ] Verify calendar scrolling, appointment dialogs and prescription print/PDF on Android and desktop.
- [ ] Complete a component-by-component interaction comparison for all reference modules. Full parity is still unverified.

Status as of 16 December 2026. Scope is dental_app. Clerk Next.js is the read-only reference.

## Verified locally

- [x] Production build and server syntax checks pass.
- [x] Role matrix passes for 10 roles and 7 policies.
- [x] Automated role-denial and financial tests pass.
- [x] Database fixture transaction passes and rolls back.
- [x] Patient navigation, prescription templates and section-specific displays implemented.
- [x] Lab order editing, stage completion and billing implemented.
- [x] Inventory and vendor editing, purchasing and returns implemented.
- [x] Payroll generation, attendance corrections and report queries implemented.

## Acceptance and remaining work

- [ ] Run authenticated browser tests for each role and clinic using [the checklist](CLINIC_ROLE_BROWSER_TEST_CHECKLIST.md).
- [ ] Compare patient, calendar, lab, inventory, HR and settings screens against the reference at desktop and mobile widths.
- [ ] Verify real file uploads and prescription template persistence through the UI.
- [ ] Verify CSV and newly implemented Excel workbook exports against reference totals.
- [ ] Verify cross-clinic visibility and restricted writes with real Clerk accounts.
- [ ] Verify staging deployment and Android flows using [the release checklist](UNIFIED_ANDROID_RELEASE_CHECKLIST.md).

## Evidence

See [Phase 5](PHASE_5_CLINIC_MIGRATION.md) for implementation details and verification limits. Record browser failures with role, clinic, steps and redacted evidence. No hosted release has been verified in this tranche.

## Latest implementation

- [x] Treatment plan cards now expand to show procedure costs, discounts, teeth, payment balances, completion details and actions.
- [x] Added Excel workbook export alongside CSV. Production build and six automated tests pass.
- [ ] Verify plan printing, workbook downloads and full interaction parity in authenticated browsers.

## Latest implementation

- [x] Treatment plan cards expand to show costs, discounts, teeth, balances and completion details.
- [x] Added Excel workbook export alongside CSV. Build and six automated tests pass.
- [ ] Verify printing, workbook downloads and interaction parity in authenticated browsers.

## Mobile and printing implementation

- [x] Improved clinic header wrapping and mobile sidebar close/navigation behavior.
- [x] Added dedicated treatment-plan and invoice print layouts. Browser print dialogs can save as PDF.
- [x] Production build and six automated tests passed.
- [ ] Verify portrait/landscape navigation, scrolling, forms and print/PDF output on Android and desktop browsers.
- [ ] Compare remaining clinic screens and shop workflows against their respective references. Full parity has not been established.

## Dashboard activity and access

- [x] Added activity entries after successful patient registration, appointment booking, prescription creation, lab and purchase order creation, and patient payments.
- [x] Added clinic and time information to the dashboard activity feed and links to patient records where available.
- [x] Enforced super administrator access in the dashboard service and tested role access and invalid dates.
- [x] Dashboard query succeeded against the configured database. Production build and 26 automated tests passed.
- [ ] Verify activity creation, links and financial totals through authenticated browser workflows. Activity logging is best effort and can fail independently of the underlying action.

## Notifications and calendar navigation

- [x] Added notification unread filtering, mark-all-read, exact unread count and links to lab order details.
- [x] Added desktop doctors-panel toggle, mobile day-view default, current-time marker and support for appointments outside reference grid hours.
- [ ] Verify notification links and calendar layout on authenticated desktop and Android browsers.

## Prescription documents

- [x] Restore legacy drug records in prescription lists and editing when structured medicines are absent.
- [x] Add shared prescription print layout and PDF export to the detail view and form. Android uses the native share sheet for the generated PDF.
- [x] Sync filesystem and share plugins into the Android project.
- [x] Browser-tested PDF generation with synthetic data and confirmed a one-page PDF download. Production build and 30 automated tests passed.
- [x] Read-only prescription query succeeded against the configured database. Android debug build succeeded with the filesystem and share plugins.
- [ ] Deploy the updated web application before testing these changes through the hosted URL embedded in the Android build.
- [ ] Verify native PDF sharing, printing and clinical content with authorized accounts on Android. Browser print support depends on the device.

## Clinical note entry

- [x] Added editable complaint, history, diagnosis and plan fields with searchable reference options, explicit option creation and a mobile selection drawer.
- [x] Preserve the note's clinic when editing and validate clinic access when creating reference options.
- [x] Production build and 31 automated tests passed. Synthetic desktop and mobile browser checks covered option selection.
- [ ] Verify note creation, editing and shared options with authorized clinic accounts in the deployed environment.

## Visit billing role alignment

- [x] Compared the reference visit form's billing permissions. Receptionists can edit draft visit billing and record payments without editing clinical fields.
- [x] Updated the visit screen and payment endpoint for clinic staff. Existing clinic assignment and completed-visit restrictions remain enforced by the service.
- [x] Production build and 32 automated tests passed, including role and validation checks.
- [ ] Verify draft billing and payment persistence with a receptionist assigned to the clinic. Verify cross-clinic writes are denied and completed visits remain read-only.

## Treatment plan detail navigation

- [x] Added the dedicated plan detail route, profile preview table and direct links from completed procedures and the timeline.
- [x] Added procedure selection for invoice generation, including selection of all unbilled procedures and preservation of the selection in the invoice dialog.
- [x] Added a patient-and-plan scoped detail read so older plans can be opened beyond the profile list limit.
- [x] Production build and 32 tests passed. Synthetic browser checks covered navigation and invoice selection. A read-only configured database query returned a plan detail.
- [ ] Verify invoice creation, payment allocation and print output with authorized test records in the deployed application.

## Appointment booking and editing

- [x] Added existing/new patient modes and inline registration in the booking form. A successfully registered patient stays selected if booking fails.
- [x] Added editable status, walk-in flag and token number, with transactional slot updates and clinic-day token allocation.
- [x] Show referral, token and ABHA details in the appointment dialog.
- [x] Production build and 34 automated tests passed. PostgreSQL EXPLAIN validated the updated appointment statement without writing records.
- [ ] Verify new-patient booking, status changes, token collisions and cross-clinic booking in an authenticated browser.

## Lab order billing initialization

- [x] Initialize new lab billing with the selected stage prices and matching order balance. Use the same cent-based calculation when editing orders and completing stages.
- [x] Updated order payment status on edit and added tests for decimal, zero, missing and excessive stage prices.
- [x] Added stage completion notes, prefilled costs and inline issue resolution in the lab portal. Show issue authors and resolution details in the clinic and lab views.
- [x] All 35 automated tests and the production web build passed. PostgreSQL EXPLAIN validated both insert statements without writing data.
- [ ] Verify order creation, billing approval and payment with an authorized test account. Existing orders created with incorrect billing totals need review before payment.

## Invoice detail and documents

- [x] Added a dedicated invoice page with procedure costs, discounts, totals, payment history, print and PDF actions.
- [x] Connected patient, timeline, treatment-plan and operations invoice links to the detail page.
- [x] Record linked invoice payment history in the same transaction as the patient payment and invoice balance update.
- [x] All 35 tests and the web build passed. Read-only database checks verified invoice detail and cross-clinic denial. PostgreSQL EXPLAIN validated the payment insert.
- [ ] Verify invoice payment persistence, print layout and Android PDF sharing with authorized test records. Historical payments without invoice links are not backfilled.

## Calendar layout and month navigation

- [x] Moved narrow-screen doctor and daily schedule panels into dismissible drawers so the calendar retains its viewport.
- [x] Added six-week month cells, adjacent-month dates, appointment previews and reference category colors.
- [x] Added daily schedule status totals and extended the appointment query range to support the full month grid.
- [x] All 37 tests, the web build and diff checks passed. A read-only six-week database query succeeded.
- [ ] Verify drawer focus, scrolling, appointment interaction and month navigation on Android and desktop with populated test dates.

## Patient profile clinical edits

- [x] Added grouped mobile patient navigation with a drawer, keyboard focus handling and the active section label.
- [x] Added the reference-style vital signs and visit notes editor from the patient profile. Clinical staff can edit assigned-clinic records, including completed visits, while preserving visit status and billing.
- [x] Added field validation and clinic-scoped server updates with activity logging. Validated the SQL update plan without writing records.
- [x] 39 automated tests, production build and diff check passed.
- [ ] Verify editing and persisted values with an authorized clinician on both clinics and Android. Full visit editing remains restricted for completed visits.

## Patient directory and groups

- [x] Added debounced directory search, mobile horizontal group navigation and a direct link to group management.
- [x] Scoped directory results and group counts to authorized clinics, including patients attending a different clinic from their registration clinic.
- [x] Group renames now update matching patient tags transactionally within the group's clinic scope. Shared groups require super admin access.
- [x] Read-only database checks matched a group count to the directory and validated the rename SQL plan. All 39 tests and the web build passed.
- [ ] Verify search, clinic switching and group rename persistence with authorized test records.

## Treatment plan editing after progress or billing

- [x] Allow editing pending, unbilled procedures and appending new procedures after a plan has progress or invoices.
- [x] Preserve existing billed and progressed lines and their invoice indices. Legacy invoices without usable indices protect all existing lines.
- [x] Added protection tests. All 42 automated tests, the web build and diff checks passed.
- [ ] Verify editing and invoice totals with authorized test plans in the browser. Existing procedure positions cannot be removed after billing or progress.

## Calendar appointment cards and details

- [x] Day and week cards now reflect appointment duration and display overlapping appointments in separate columns, following the reference calendar layout.
- [x] Appointment details show clinic, patient contact and an on-demand balance, with links to patient invoices and payments. Added confirmation and no-show/cancellation prompts.
- [x] Added layout tests for overlap and duration. All 43 automated tests, the web build and diff checks passed.
- [x] Patient appointment links open the matching calendar date, authorized clinic and appointment details. Date validation tests pass.
- [x] All 44 automated tests and the updated web build pass.
- [ ] Verify populated calendars, detail actions and billing navigation in authenticated desktop and Android sessions.

## Clinical notes from visits

- [x] Show visit chief complaints, diagnosis, treatment, additional notes, injection, vitals and doctors in the patient Clinical Notes section alongside standalone notes.
- [x] Open the visit clinical editor directly in its notes tab and allow clinic selection when creating standalone notes.
- [x] Read-only database verification returned five visit-note records for a sampled patient. All 44 tests, the web build and diff checks passed.
- [ ] Verify note edits and clinic selection with authorized browser accounts.

## Prescription dosing compatibility

- [x] Preserve numeric dosing schedules and unfamiliar frequency text when loading legacy prescriptions. Parse strength and duration units for editing.
- [x] Preserve unfamiliar frequency text on save and show missing dosing information as unrecorded in details and print/PDF.
- [x] Apply reference catalog frequency defaults and reset previous medicine details when selecting a different drug.
- [x] All 46 automated tests, the web build and diff checks passed.
- [ ] Verify legacy edit/save and printed prescriptions with authorized test records.

## Patient timeline detail

- [x] Include appointments, visit vitals and notes, visit billing, completed procedures and payments alongside plans, prescriptions, invoices and files.
- [x] Display source-specific details and link to the relevant clinic workflow.
- [x] Read-only database verification returned populated timeline entries. All 48 tests, the web build and diff checks passed.
- [ ] Verify timeline navigation and presentation with authenticated browser and Android sessions.

## Patient and session files

- [x] Added clinic-scoped tag creation, tag filtering, optional session association and private download links.
- [x] Added in-app image/PDF previews and links from managed files to their associated sessions.
- [x] Added Android file handoff through the Capacitor filesystem and share sheet. Device behavior requires a rebuilt APK and R2 access.
- [x] Added GIF, TIFF, Word and Excel support alongside existing photo and PDF formats, with a shared 10 MB limit.
- [x] Enforced upload role and clinic checks on the server. Receptionists can upload within their assigned clinics.
- [x] Added file type and permission tests. All 50 tests, the web build and diff checks passed.
- [ ] Verify uploads, private downloads and session linking against R2 with authorized browser and Android accounts.

## Calendar booking and month layout

- [x] Compare the reference calendar booking modal and month view with the app.
- [x] Add separate patient ID and mobile search fields alongside general search, with patient selection and registration.
- [x] Add the reminder tab to new appointment and walk-in dialogs, retaining the appointment form while switching tabs.
- [x] Fit the six-week month grid to the available height and show appointment counts in compact cells that open the day view.
- [x] Allow reminder queries across the full 42-day month grid. The previous 31-day limit rejected month requests.
- [x] Automated tests and web build passed.
- [ ] Verify dialog switching, patient searches and month/day navigation on desktop and Android with authorized accounts.

## Compact calendar and booking controls

- [x] Fit the week grid to the phone width and retain accessible appointment labels and day navigation.
- [x] Match the reference's expandable referral and relationship creation controls. Load referring doctors across the user's assigned clinics.
- [x] All 65 tests, the web build and diff checks passed. The local public landing page loaded in a browser.
- [ ] Verify the authenticated calendar at phone and desktop widths. The isolated browser session had no Clerk login, so visual acceptance remains open.

## Staff assignment editing

- [x] Compared the reference Users screen and added staff editing for Super Admins.
- [x] Support name, phone, clinic membership, primary clinic, role and lab assignment changes. Login email remains read-only.
- [x] Validate assignments on the server and synchronize role metadata with Clerk while preserving other metadata.
- [x] Added authorization and assignment validation tests. All 54 tests, the web build and diff checks passed.
- [ ] Verify Clerk synchronization, refreshed permissions and cross-clinic access with authorized test accounts. Provider failures and database commit failures need reconciliation if they occur between systems.

## Sunday task incentives

- [x] Compare the reference Sunday task panel and completion endpoint.
- [x] Add the assistant doctor's Sunday task panel to My attendance with completed states and incentive totals.
- [x] Validate clinic membership and Sunday in India time. Serialize completion per user and day to prevent duplicate credits.
- [x] Record the task incentive, payroll entry and notification in one transaction.
- [x] Check relevant database columns read-only. All 56 tests, the web build and diff checks passed.
- [ ] Verify a real Sunday completion and resulting payroll and notification using an authorized test account.

## Treatment plan chart and summary

- [x] Compared the reference plan form and dental chart interactions.
- [x] Corrected duplicate tooth numbers in the plan picker by sharing adult and child FDI tooth lists with the visit chart.
- [x] Added a full-mouth action outside the chart, with automatic quantity and cost multiplication.
- [x] Added per-procedure totals, tooth chips, expandable notes and a cost/discount/grand-total summary.
- [x] All 58 tests, the web build and diff checks passed.
- [ ] Verify chart selection, editing and print output in an authenticated browser and Android.

## Lab technician portal

- [x] Compare the reference dashboard, order list and finance pages.
- [x] Add separate dashboard, orders and finance views with clinic, status, payment and search filters.
- [x] Add assigned-lab pagination and direct order lookup for notification links.
- [x] Calculate clinic and combined billing totals in paise across all assigned orders.
- [x] Validate database query plans read-only. All 60 tests, the web build and diff checks passed.
- [ ] Verify the portal with an active assigned lab technician. None was available in the connected database during the read-only check.

## Patient registration and referral editing

- [x] Fixed past-disease entry losing spaces and commas during registration by using the existing chip input.
- [x] Use the same allergy entry control in registration and editing.
- [x] Added referral-source creation and selection to the patient edit form.
- [x] Exposed the clinic-wide patient search from the mobile header.
- [x] All 60 existing tests, the web build and diff checks passed.
- [ ] Verify registration, referral creation and editing with a test patient in the authenticated browser.

## Prescription form controls

- [x] Compared the reference prescription form and added strength and duration unit selectors, numeric dose inputs and food instructions.
- [x] Prevent saving unnamed medicine rows and preserve legacy frequencies when updating older prescriptions.
- [ ] Verify prescription editing, templates and printed output with a test patient in the authenticated browser.

## Prescription workspace navigation and layout

- [x] Open new and existing prescriptions inside the patient workspace, retaining patient navigation and browser back support.
- [x] Add a clinic selector for new prescriptions and retain the record clinic when editing.
- [x] Arrange medicine fields in a compact table when space permits, with responsive rows and a separate drugs/templates panel on smaller screens.
- [x] Add keyboard selection, dismissal and error feedback to medicine suggestions.
- [x] Web build, all 65 automated tests and diff checks passed.
- [ ] Verify the new layout, template selection, saving and PDF output on authenticated desktop and Android sessions.

## Clinical note form and display

- [x] Fit lookup panels to the available workspace width, with a keyboard-accessible mobile dialog.
- [x] Focus newly added complaint, observation, diagnosis and investigation fields.
- [x] Load clinical author choices for the selected clinic, including eligible administrators. The read-only database query passed.
- [x] Keep visit links within the patient workspace. All 66 tests, the web build and diff checks passed.

- [x] Compared the reference note editor, option panels and note list.
- [x] Added growing text fields, continued entry after selecting an option and closing the options panel when editing free-text notes.
- [x] Display structured note sections and clinic names. Add cancellation to delete confirmation.
- [x] Reject oversized note text instead of silently truncating it on save.
- [ ] Verify note creation, editing, lookup additions and deletion with authorized test records on desktop and Android.

## Treatment plan editing and printing

- [x] Compared the reference plan detail and form actions.
- [x] Moved plan editing and creation into the clinic workspace so navigation remains visible while the content scrolls.
- [x] Added a collapsible procedure catalog on smaller screens and a warning before changing clinic clears selected procedures.
- [x] Include patient name, procedure notes, discounts and outstanding balance in the print view.
- [x] Read list and detail queries successfully against the configured database without writes.
- [x] Preserve legacy procedures missing from the catalog when editing. Allow removal of unprotected trailing procedures while retaining billed and progressed positions.
- [ ] Verify editing, catalog selection, invoice creation and print output in authenticated desktop and Android sessions.

## Lab order forms and summaries

- [x] Compared the reference lab form, catalog searches and order statistics.
- [x] Added searchable work types, shades and stage templates, including shade colors and catalog creation.
- [x] Support editing the linked visit with patient and clinic validation. Open the saved order after creation.
- [x] Keep navigation visible during order editing and detail review.
- [x] Added top labs, work types, average stage completion time and order pagination.
- [x] Read the configured database without writes and added summary calculation tests.
- [ ] Verify lab creation, linked visit edits, stage templates and billing in authenticated browser sessions.

## Purchase order action controls

- [x] Show only eligible receiving, return and payment actions, with remaining quantities and payment limits.
- [x] Show returned quantities per item and add quantity eligibility tests. All 64 tests, the web build and diff checks passed.
- [ ] Verify partial receipt, return, vendor credit and payment with authorized test inventory in the browser.

## Patient vitals and completed procedures

- [x] Match reference vital cards with units and a direct edit action.
- [x] Show procedure completion date, plan, teeth, cost, discount, total and completing clinician.
- [x] Open individual treatment plans within the patient workspace, retaining sidebar navigation and supporting back to plans.
- [x] Add completed-procedure ordering and cross-clinic context tests. All 66 tests, the web build and diff checks passed.
- [ ] Verify editing and plan navigation with authenticated desktop and Android sessions.

## Patient visit workspace

- [x] Open, create and review visits within the patient sidebar using browser-addressable navigation.
- [x] Select the clinic for new visits and reset doctor assignments when switching clinics.
- [x] Keep newly saved drafts open for file attachment. Route vital-sign and timeline links into the patient workspace.
- [ ] Verify draft creation, attachment, billing and completed-visit review with authorized test accounts.

## Clinic settings list identifiers

- [x] Prevent newly created patient groups and appointment categories with the same label in different clinics from colliding on their primary key.
- [x] Added an identifier regression test. All 67 tests, the web build and diff checks passed.
- [ ] Verify creation and selection in both clinics with authorized test accounts.

## Reference default-data setup

- [x] Added a super-admin settings action for missing clinic lists and optional lab, procedure, drug and sample-lab catalogs.
- [x] Preserve existing entries and prices. Report actual inserted counts and keep repeat runs idempotent.
- [x] Added migration 003 for clinic-scoped list names and the explicit `npm run db:clinic-scopes` command.
- [x] Verified migration and repeated inserts for both clinics against temporary database tables inside a rolled-back transaction.
- [ ] Apply migration 003 to the intended environment before using clinic-specific defaults. It has not been applied to the configured database.
- [ ] Verify setup through an authenticated browser. Review optional reference prices, drugs and sample lab contacts before adding them.

## Header patient search

- [x] Match the reference's inline patient suggestions for name, ID, phone and Practo ID.
- [x] Add debounced requests, cancellation, keyboard selection, clinic scope and a link to the full patient list.
- [x] Verify the scoped query read-only. All 70 tests, the web build and diff checks passed.
- [ ] Verify keyboard, touch and mobile header behavior in an authenticated session.

## Mobile clinic navigation

- [x] Hide the closed drawer from keyboard navigation and make background content inert while it is open.
- [x] Add focus containment, Escape dismissal, focus restoration and breakpoint dismissal.
- [x] Web build, 70 tests and diff checks passed.
- [ ] Verify focus and touch navigation on Android and in an authenticated browser.

## Weekly attendance bonuses

- [x] Added the reference's weekly assistant-doctor attendance job, using six distinct full-hour India-time days.
- [x] Use clinic bonus settings, prevent duplicate credits, and record notifications transactionally.
- [x] Protect the endpoint with `CRON_SECRET` and register the weekly Vercel schedule.
- [x] Added migration 004 and verified credit and repeat runs in rolled-back temporary tables.
- [ ] Apply `npm run db:weekly-bonus` to the intended database before enabling the deployed schedule. Set a strong `CRON_SECRET` in Vercel.
- [ ] Coordinate the existing reference scheduler with the new scheduler and verify a scheduled invocation and notification. The shared unique index prevents duplicate weekly credits.

## Universal patient and calendar visibility

- [x] Compared the reference patient and appointment APIs, which return all clinics unless explicitly filtered.
- [x] Removed implicit staff-clinic filtering from patient search and directory. Added an explicit directory clinic filter.
- [x] Show the universal calendar and doctor schedules by default, with clinic filters and read-only controls for unassigned clinics.
- [x] Allow shared patient profile edits for clinic staff. Keep clinic-specific write authorization.
- [x] Carry the selected clinic into booking and reminders. Refresh doctors when the clinic changes and validate reminder doctor assignments.
- [x] Show and save the date and time for walk-ins, with an India-time next-slot default.
- [x] Read-only database checks passed for global and filtered patient counts and calendar queries. All 75 tests, the web build and diff checks passed.
- [ ] Verify populated cross-clinic appointments and patient editing with authenticated staff accounts.

## Prescription list and detail comparison

- [x] Add direct print, edit and super-admin delete actions to each prescription card, matching the reference workflow.
- [x] Show medicine strength, duration, frequency and food instructions in the list and a structured detail table.
- [x] Pass patient details to print and PDF output. Confirm deletion before calling the API.
- [x] Web build, diff check and all 75 automated tests passed.
- [ ] Verify prescription editing, template selection, print and PDF output with authenticated users on desktop and Android.

## Treatment plan detail and partial billing

- [x] Match the reference procedure table, selection, progress actions, financial summary and planned-by card footer.
- [x] Allow payments on unbilled procedures after other procedures have been invoiced. Route invoiced payments through the invoice workflow.
- [x] Share invoice-index interpretation across display, generation and payment. Treat legacy invoices without reliable indices as covering the full plan.
- [x] Restrict plan editing actions to assigned clinics. Added invoice-index tests. All 77 tests, web build and diff checks passed.
- [ ] Verify partial invoices, subsequent payments and completion in an authenticated test environment using disposable records.

## Patient profile navigation and editing

- [x] Match the reference's horizontal mobile section bar and collapsible desktop sidebar, including reopening the menu from clinical notes.
- [x] Open patient editing in a wide modal and refresh the profile after saving, preserving the active section.
- [x] Show empty contact and personal fields, combine the address, and separate groups from medical history.
- [x] Filter visits with recorded vital signs before applying the result limit. Verified the query read-only against the configured database.
- [x] All 77 tests, the web build and diff checks passed.
- [ ] Verify menu scrolling, profile editing and save behavior on authenticated desktop and Android sessions.

## Clinical note lookup selection

- [x] Compare the reference clinical note form and lookup panel with the integrated form.
- [x] Apply selected lookup options to the focused entry while preserving other entries. Keep an empty row available for further entries.
- [ ] Verify lookup selection, custom lookup creation and note saving in authenticated desktop and Android sessions.

## Settings navigation and timeline filtering

- [x] Match the reference settings landing page with dedicated list navigation, inventory/vendor links and payroll settings.
- [x] Add patient timeline activity filters, India-time day grouping and incremental earlier-day display.
- [x] Include visit payment status in timeline data.
- [ ] Verify settings navigation and timeline filters with authenticated desktop and Android sessions.

## Patient appointment return navigation

- [x] Return to the patient appointment section after booking from the patient profile.
- [x] Open the saved appointment on its actual calendar date and clinic after standalone booking.
- [x] Handle preset patient load failures and prevent late responses from overriding a changed selection.
- [ ] Verify booking and return navigation in authenticated desktop and Android sessions.

## Historical session file associations

- [x] Allow patient uploads to reference completed sessions, as in the reference file form.
- [x] Keep completed visit records unchanged and protect files already embedded in completed visits.
- [x] Commit file metadata removal before removing the storage object, with row locks for linked visits.
- [ ] Verify historical file association, viewing and deletion using authorized test records and R2.

## Visit form and initial payment

- [x] Separate visit information, vitals, clinical details, dental chart, doctors, billing and next-visit sections.
- [x] Match reference doctor selection with toggle buttons and editable per-doctor specialties.
- [x] Record an optional initial payment in the visit creation transaction, including the patient payment ledger entry.
- [x] Reuse payment validation and recording for subsequent visit payments.
- [x] All 91 automated tests, web build and diff checks passed.
- [ ] Verify initial and subsequent payments, ledger totals and doctor specialties with authorized test records.

## Report and payroll downloads

- [x] Add direct Excel generation and download alongside report preview.
- [x] Use Android file sharing for report and payroll CSV/Excel exports.
- [x] Order revenue and payment report totals by the underlying payment timestamp.
- [ ] Verify Android sharing and populated report totals with authorized records.

## Patient group filtering and calendar entry tabs

- [x] Filter a selected clinic-specific patient group by the same clinic attendance scope used for its count, including cross-clinic visits and appointments.
- [x] Keep the appointment and reminder tabs available when opening either calendar entry action. Carry the selected clinic into reminders.
- [ ] Verify matching group counts and calendar tab switching in authenticated browser sessions.

## Lab order list and financial summary

- [x] Add the reference-style desktop table with order, patient, lab, work type, shade, amount, doctor, status and stage progress.
- [x] Show payment columns and filtered total, paid and outstanding amounts for super admins. Keep a compact card layout on phones.
- [ ] Verify the table and payment filters with authenticated accounts and populated lab orders.

## Inventory detail navigation

- [x] Open inventory and vendor details at a shareable URL with a back link to the list.
- [x] Keep purchase history visible when opening and closing a purchase.
- [x] Add an inventory clinic filter for super admins and debounce inventory search.
- [ ] Verify direct links, browser back and clinic filtering with authenticated accounts.

## Payroll desktop view and period
- [x] Add a desktop payroll table showing staff, role, clinic, days, earnings, total and status. Retain the compact mobile cards.
- [x] Initialize the payroll month and year using the clinic time zone.
- [ ] Verify populated payroll totals, period selection and exports with authorized accounts.

## Vendor account provisioning
- [x] Add Super Admin vendor creation and editing with existing inventory vendor linking or automatic vendor creation on account creation.
- [x] Persist the vendor link in the clinic user record and Clerk metadata. Restrict vendor account management to Super Admin.
- [ ] Verify Clerk creation, vendor linking and editing with authorized test accounts.

## Super Admin user management
- [x] Show Super Admin accounts to Super Admins and support creating and editing their assignments.
- [x] Prevent self-demotion and hide self-deactivation and password reset actions in the staff list.
- [ ] Verify privileged account creation and edits with authorized Clerk test accounts.

## Purchase search and filters
- [x] Add reference-style vendor, product and purchase suggestions.
- [x] Add date, vendor, payment and sort filters to purchase history.
- [x] Apply filters in the database before the result limit, scoped to authorized clinics. Restrict financial filters to administrators.
- [ ] Verify populated purchase search and date boundaries in an authenticated browser.

## Patient ledger and invoice exports
- [x] Route ledger CSV exports through Android file sharing.
- [x] Add numeric Excel ledger exports and PDF actions for ledger and invoice lists.
- [ ] Verify downloaded files and print output on Android with authorized patient records.

## Treatment plan status and documents
- [x] Validate completion against all procedure statuses on plan saves and detail updates.
- [x] Advance plan status when procedure actions progress or complete the plan.
- [x] Add downloadable treatment estimate PDFs alongside print.
- [ ] Verify status transitions and estimate PDFs with authorized test plans.

## Lab technician portal reference comparison
- [x] Compare the reference lab dashboard, orders, order detail and finance pages with LabPortal and the assigned-lab API.
- [x] Add desktop order and finance tables with order links, retaining compact mobile cards.
- [x] Present order details as a navigable page with patient, doctor, work type, shade, stages and issue actions.
- [x] Show reference-style per-clinic dashboard summaries and retain clinic filters.
- [x] Check the existing server lab assignment guard and stage/issue action routes. No database writes were run.
- [ ] Owner verification with an authorized lab technician account for order navigation, stage completion and issue resolution.
- [ ] Verify populated desktop and Android layouts with authorized accounts.

## Prescription library interaction
- [x] Compare PrescriptionForm and DrugSidebar in the reference with RxForm and PrescriptionLibrary.
- [x] Use the same catalog defaults when adding a drug from the sidebar and selecting a suggestion.
- [x] Add clinic-scoped server-side template search and retry on template loading errors.
- [x] Support keyboard navigation and focus restoration in the mobile library dialog.
- [ ] Verify template loading, save, delete and mobile keyboard behavior with authorized test accounts.

## Report reconciliation
- [x] Compare the six report types and workbook columns against the reference report API.
- [x] Include all matching payroll records, including records with legacy identifiers.
- [x] Show additive totals in previews and a separate workbook summary sheet.
- [x] Freeze workbook headings and enable column filters.
- [ ] Verify populated report totals and downloaded workbooks with authorized accounts.

## Purchase detail and payment dates
- [x] Compare reference purchase detail and payment modal with the existing purchase workflow.
- [x] Add a navigable purchase detail page with line items, balance and payment history.
- [x] Capture and validate the payment date using the clinic calendar day.
- [x] Use the supported payment modes when creating a purchase with an initial payment.
- [ ] Verify payment history and back navigation with authorized test purchases.

## Calendar dialog accessibility — 18 December 2026

- [x] Add dialog semantics, Escape dismissal, keyboard focus containment and focus restoration to appointment details and booking dialogs.
- [x] Web build, all 103 automated tests and diff checks passed.
- [ ] Verify keyboard focus, touch scrolling and booking on authenticated desktop and Android sessions.

## Dashboard and notification presentation — 18 December 2026

- [x] Compared the reference admin dashboard and notification page/API with AdminDashboard and NotificationsWorkspace.
- [x] Added reference-style metric colors, activity type icons and a scrollable activity feed. Calendar drill-downs retain the selected date and purchase orders open the purchases list.
- [x] Added notification type symbols, relative timestamps and accessible mark-read labels. Existing user-scoped notification APIs remain in use.
- [x] Web build, 104 automated tests and diff checks passed. No database writes were run.
- [ ] Verify populated dashboard drill-downs and notification actions in an authenticated browser.

## Treatment plan catalog and editor — 18 December 2026

- [x] Compared reference TreatmentPlanForm, ProcedureSearch and ProceduresSidebar with the integrated editor.
- [x] Add an inline procedure search and a persistent desktop catalog sidebar with clinic-scoped filtering, selection and catalog creation. On phones, the catalog expands on demand.
- [x] Reuse existing catalog APIs and preserve the existing plan save and billing paths.
- [x] Web build, 104 automated tests and diff checks passed. No database writes were run.
- [ ] Verify the editor layout, both search controls, catalog creation and plan save using authorized test records on desktop and Android.

## Attendance board and HR reviews — 18 December 2026

- [x] Compared the reference attendance board and correction/leave review pages with the integrated UI and APIs.
- [x] Add desktop attendance columns and retain compact mobile cards, with clock actions limited to today.
- [x] Link review actions to the selected clinic. Filter leave and correction reviews on the server.
- [x] Add inline correction review notes and approval/rejection controls, with reviewer restrictions.
- [x] Route correction notifications to the appropriate review or personal view.
- [ ] Verify populated attendance, review permissions and clock actions with authorized test accounts.

## Inventory detail and consumption — 18 December 2026

- [x] Compared reference inventory cards, item details and vendor summaries with the integrated workspace.
- [x] Add responsive inventory and vendor card grids, with administrator price visibility in the list.
- [x] Add detail-page editing and replace the quantity prompt with a validated consumption form supporting notes.
- [x] Open purchase history through navigable links and refresh detail data after changes.
- [x] Build, 104 automated tests and diff checks passed before the final refresh optimization.
- [ ] Verify stock consumption, edit refresh and purchase back navigation with authorized test records.

## Lab order editing and catalog scope — 18 December 2026

- [x] Compared the reference lab order list, detail, edit form and stage templates with the integrated workspace.
- [x] Added direct list-to-edit actions on desktop and mobile, respecting the existing clinician and administrator edit rules. Added patient navigation and completed-stage counts to order details.
- [x] Scoped new stage-template IDs by clinic and normalized name. Reuse existing active catalog entries by name and scope without changing existing IDs.
- [x] Web build, 105 automated tests and diff checks passed. No database writes were run.
- [ ] Verify editing, same-name templates in both clinics and stage/billing actions with authorized test accounts.

## Purchase-order payment details — 18 December 2026

- [x] Compared the reference `components/inventory/PaymentModal.tsx` and purchase detail payment history with the integrated purchase-order action.
- [x] Added payment date, reference and notes to the purchase-order form and history, with server validation and clinic-date handling. Existing payment history remains readable.
- [x] Added focused payment-detail tests. Web build, 106 automated tests and diff checks passed.
- [x] Recorded module source and API mappings in `FEATURE_PARITY.md`.
- [ ] Verify partial payments and recorded metadata in an authorized test session. Full authenticated visual and legacy-data parity remains open.

## Treatment plan details — 18 December 2026

- [x] Connect the existing title, notes and status editor to the detailed plan screen for authorized clinic users.
- [x] Prevent completing an empty plan and require all procedures to be completed before explicitly completing a plan.
- [x] Web build, 107 automated tests and diff checks passed.
- [ ] Verify editing, status transitions and permission visibility with authorized clinic accounts.

## Procedure catalog filtering — 18 December 2026

- [x] Compared the reference procedure catalog filter and connected the settings screen to the existing clinic-scoped server search.
- [ ] Verify searching, editing and activation with populated catalogs in both clinics.

## Invoice credit and patient totals — 18 December 2026

- [x] Compared the reference invoice payment editor and invoice API. The reference permits excess payments as credit and updates patient financial totals.
- [x] Added explicit credit confirmation in `PatientInvoices.jsx`, credit display in `InvoiceDetail.jsx`, and transactional payment and patient-total updates in `server/operations.js` using `server/invoice-payment-totals.js`.
- [x] Apply only the invoice-settling portion to linked treatment-plan procedures. Added `tests/invoice-payment-totals.test.js` for partial payments, credit and validation.
- [x] Web build, 110 automated tests and diff checks passed without database writes.
- [x] Added downward corrections with a reason and a negative ledger entry, preserving payment history. The transaction checks the current paid amount, reverses linked plan allocations and protects already-used credit.
- [ ] Verify partial, final, credit and correction payments, patient totals and linked plan balances with authorized test records. Correction integration has offline tests only.

## Purchase invoice totals and catalog entry — 18 December 2026

- [x] Compared the reference new-purchase page and API. Added an optional full invoice amount, with the line subtotal as the default, in `InventoryWorkspace.jsx`, `server/operations.js` and `server/purchase-total.js`.
- [x] Added inline inventory creation from the purchase form using `InventoryItemQuickAdd.jsx`. Existing active items retain their unit price and inactive duplicates require reactivation.
- [x] Added currency validation tests in `tests/purchase-total.test.js`.
- [ ] Verify inline creation, duplicate selection, invoice totals and payment balance in an authorized clinic session.

## Inventory creation defaults — 18 December 2026

- [x] Fixed inventory creation to persist the entered unit price, reorder threshold and vendor. The previous handler discarded these values.
- [x] Added the fields to the creation form and validation in `server/inventory-defaults.js` with tests in `tests/inventory-defaults.test.js`.
- [ ] Verify the saved values and low-stock filtering with authorized test inventory.
## Payroll breakdown — 18 December 2026

- [x] Added record-level salary breakdown and print/PDF actions to `PayrollWorkspace.jsx`, using the existing `ClinicPrint.jsx` component and reference role-specific fields.
- [x] Production build and 116 offline tests passed.
- [ ] Verify populated salary breakdowns and printing with authorized staff accounts on desktop and Android.
## Patient navigation and visit access — 18 December 2026

- [x] Keep the patient sidebar visible when opening clinical notes, including direct links. Preserve mobile section tabs when the desktop sidebar is collapsed.
- [x] Make visits from unassigned clinics read-only in the form and billing controls, matching the server clinic check.
- [ ] Verify sidebar navigation, clinic switching and visit access with authorized accounts at desktop and phone widths.
## Treatment plan mobile and patient record paging — 18 December 2026

- [x] Added mobile procedure cards with status, invoice selection, completion and linked invoice actions in `TreatmentPlanWorkspace.jsx`.
- [x] Added paged patient appointment, vital-sign and treatment-plan lists using `SectionPagination.jsx`, `patient-section-page.js` and the existing section API.
- [x] Added timeline source pagination and server-side kind filtering using `patient-timeline-kinds.js`. Timeline pages contain source records, which can expand into multiple activities.
- [x] Added mocked API flow and pagination tests. Build, 120 offline tests and diff checks passed.
- [ ] Verify paging, timeline filters and mobile procedure actions with populated authorized test records.

## Timeline procedure chronology — 18 December 2026

- [x] Page completed procedures by completion date independently of their plan creation date. `server/timeline-page.js` merges plan events with other timeline source records.
- [x] Added chronology and mocked API tests. Build, 122 offline tests and diff checks passed.
- [ ] Verify timeline ordering and page transitions with older plans containing recently completed procedures in an authorized session.

## Settings list navigation and permissions — 18 December 2026

- [x] Add paged settings lists with stable ordering and next-page detection in `server/lists.js`, `Lists.jsx` and `SectionPagination.jsx`.
- [x] Restrict surgery type changes to the super admin and expose procedure settings navigation to clinic admins in `ClinicLayout.jsx`.
- [x] Add offline pagination and permission tests in `tests/settings-pagination.test.js`.
- [ ] Verify populated settings lists, clinic switching and allowed actions with authorized accounts.

## Clinical note history paging — 18 December 2026

- [x] Add independent, stable pagination for clinical notes and visit-note history in `server/clinical.js`, `server/app.js` and `NotesTab.jsx`.
- [x] Preserve recent-note prefill when creating a note from an older page.
- [x] Add mocked query and pagination validation tests in `tests/clinical-notes-pagination.test.js`.
- [ ] Verify populated note history, page transitions and new-note prefill in an authorized browser.

## Invoice document and history navigation — 18 December 2026

- [x] Share the reference-style clinic letterhead and invoice document between invoice detail and patient history print/PDF actions. Use the letterhead for prescriptions too.
- [x] Page patient invoices and resolve invoice links against the patient and invoice IDs together.
- [x] Allow clinical staff to open cross-clinic invoice history. Payment changes retain clinic assignment checks.
- [x] Add mocked navigation and read-access tests in `tests/patient-invoice-navigation.test.js`.
- [ ] Verify populated invoice print/PDF output and cross-clinic read/write permissions in an authorized browser.

## Prescription history and library navigation — 18 December 2026

- [x] Page patient prescription history and load an individual prescription by patient and prescription ID for editing.
- [x] Page the drug and template libraries with stable ordering and clinic-scoped search.
- [x] Add mocked pagination and direct-lookup tests in `tests/prescription-navigation.test.js`.
- [ ] Verify older prescription editing, library selection and template permissions in an authorized browser.
- [x] Link timeline prescription events directly to the read-only prescription detail, including records outside the first page.

## Patient file history — 18 December 2026

- [x] Page managed files and legacy session attachments independently, excluding mirrored duplicates.
- [x] Filter tags across the full patient history and show private image thumbnails on demand.
- [x] Page clinic-scoped session choices in the upload form and restrict delete controls to assigned clinics.
- [x] Add mocked file-history and session-permission tests.
- [ ] Verify private thumbnails, upload, downloads and legacy attachments with authorized test files.

## Visit attachment navigation — 18 December 2026

- [x] Filter attachments by patient and visit on the server before paging. Deduplicate legacy attachments against all linked keys.
- [x] Add session attachment pagination and a mocked filter test.
- [ ] Verify draft visit uploads and attachment removal in an authorized browser.

## Appointment date validation — 18 December 2026

- [x] Reject calendar dates that JavaScript would normalize into a different day in appointment creation and editing. Use the same IST day validation for day ranges.
- [x] Add `tests/appointment-date-validation.test.js`; the offline suite, web build and diff checks passed.
- [ ] Verify booking, rescheduling and status changes with authorized accounts and test appointments in both clinics.

## Treatment plan estimate output — 18 December 2026

- [x] Compared the reference plan detail print and summary actions. The target estimate now uses the shared clinic letterhead and includes plan status, author, completion details and multiline notes.
- [ ] Verify printed and downloaded estimates with populated plans on desktop and Android.

## Treatment plan catalog pages — 18 December 2026

- [x] Connect the plan procedure sidebar to the existing paged catalog API. Reset the page on clinic and search changes so entries beyond the initial limit remain reachable.
- [ ] Verify catalog paging and filtered selection with a populated clinic catalog.

## Payroll calendar and daily staff selection — 18 December 2026

- [x] Compared daily and monthly payroll routes and calculation modules with the reference. Daily calculators now use the UTC weekday of the calendar date supplied by the service, avoiding server timezone changes to Sunday rates.
- [x] Limit daily calculation staff choices to eligible payroll roles and show doctor revenue only for doctors. Surface staff loading and error states.
- [x] Add timezone regression coverage in `tests/payroll-weekday.test.js`.
- [ ] Verify calculated daily and generated monthly payroll against authorized test records for each role.

## Clinic list navigation — 18 December 2026

- [x] Add server-side purchase-order paging and status filtering with stable ordering.
- [x] Add inventory paging and searchable, paged item selectors for purchase and purchase-order forms.
- [x] Page inventory and vendor purchase histories and notification lists.
- [x] Add offline pagination, clinic-scope and filter tests.
- [ ] Confirm populated screens and keyboard/touch navigation in authenticated sessions.
- [ ] Complete full reference interaction comparison. The source mapping identifies implemented paths and does not certify every interaction.

No database migration was applied for these changes. Existing migration requirements remain documented separately.

## Patient groups and clinic navigation — 18 December 2026

- [x] Compared the reference patient directory group manager and added inline create, rename and delete with clinic selection and pagination.
- [x] Display group labels on patient cards and make group and medical-history pickers searchable across pages.
- [x] Remove deleted group labels in the corresponding clinic transaction. Added scoped deletion and search tests.
- [x] Correct the dashboard purchase-order link and sidebar selection for URLs with additional query parameters.
- [ ] Full interaction parity for every reference screen still requires a complete source and authenticated UI comparison.
