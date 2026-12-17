# Clinic integration backlog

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
