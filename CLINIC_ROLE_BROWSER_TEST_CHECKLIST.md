# Clinic browser acceptance checklist

Run these checks against the development Neon branch using test records and test accounts. Do not use real patient information or record actual payments. The reference `clerk-nextjs` project remains unchanged.

## Start locally

1. Open PowerShell in the `dental_app` folder.
2. Confirm the root `.env` points to the intended development branch and Clerk instance. Never paste its secrets into test results.
3. Run `npm run dev` and open the Vite URL printed in the terminal, usually `http://localhost:5173`.
4. Sign in with each test account in a separate browser profile or private session. Use the clinic switcher where permitted.
5. Record the role, clinic, action, expected result, actual result and pass/fail. Include a redacted screenshot or test record ID for failures.

## Automated checks

Run `node --test tests/clinic-finance.test.js` for calculation tests and `npm run build` for the web build. The opt-in `tests/clinic-transaction-smoke.js` exercises synthetic records inside a rolled-back transaction. It can briefly lock counter rows, so run it only against the development branch with `RUN_ROLLBACK_CLINIC_SMOKE=1` set and `node --env-file=.env tests/clinic-transaction-smoke.js`.

## Access and navigation

- [ ] Customer can browse products and reach checkout, and cannot open clinic or admin routes.
- [ ] Shop admin can manage products and orders, and cannot open clinic records.
- [ ] Super admin can switch between shop and clinic, see both assigned clinics and All clinics, and open payroll, reports, settings and users.
- [ ] Clinic admin sees only assigned clinics and can manage purchase orders and lab billing. Cannot generate payroll or access another clinic's restricted records.
- [ ] Doctor and assistant can access permitted patient clinical workflows and lab orders. They cannot approve lab payments or generate payroll.
- [ ] Receptionist can manage permitted scheduling and registration workflows. Clinical editing and financial administration are denied.
- [ ] Super admin can add a lab and create a lab technician in Users with that lab assigned. The technician sees only orders for that lab and cannot open the clinic workspace.
- [ ] Switching clinics refreshes lists and totals. Check a patient who visits both clinics and a doctor working at both clinics using All clinics and each clinic.
- [ ] Direct URLs and API requests for restricted actions are rejected, including after logout.

## Lab orders and billing

- [ ] Create a test lab order for a test patient with two stages. Filter by lab, status and payment, then clear filters.
- [ ] Sign in as the assigned lab technician and complete one stage with a test cost. Verify the order becomes in progress and the cost appears in billing.
- [ ] Report an issue as a clinician and resolve it as the assigned technician. Check notifications.
- [ ] Complete the second stage. Verify total cost equals the sum of stage costs and status is completed.
- [ ] Approve billing as an admin, record a partial payment, then the remaining balance. Check payment history and prevent overpayment.
- [ ] If a later stage changes the cost, check that approval is reset and the total cannot fall below the amount paid.

## Purchasing and returns

- [ ] Create a test vendor and clinic inventory item. Create a purchase order for 10 units at ₹100 each.
- [ ] Receive 6 units, then 4. Verify stock increases by exactly 10 and delivery status changes from partial to delivered.
- [ ] Record a ₹900 payment. Return 2 received units with a reason. Verify stock decreases by 2, return total is ₹200, net is ₹800, balance is zero and vendor credit is ₹100.
- [ ] Try returning more than delivered or available stock. The operation must be rejected without changing stock or totals.
- [ ] Check payment history and verify a non-admin cannot perform receive, return or payment actions.

## Payroll

- [ ] In Settings verify daily hours, targets, monthly cap and working days for the test clinic.
- [ ] Record test attendance, then use Payroll → Calculate day for the matching staff, clinic and date. Missing attendance must be rejected.
- [ ] Verify doctor earnings against configured hourly pay and target/Sunday multipliers. Verify assistant Sunday pay and receptionist overtime against settings.
- [ ] Add a test incentive for the matching role and period. Select one clinic and generate draft payroll.
- [ ] Verify daily earnings plus applicable incentives and target bonus match the monthly totals. Repeat generation for drafts and verify no duplicate records.
- [ ] Export CSV as super admin. Staff should see only their own payroll.

## Treatment plans and invoices

- [ ] Open a test patient → Treatment plans. Create a plan using catalog procedures, tooth selection, quantities and discounts.
- [ ] Verify each line equals quantity × unit cost minus its discount. Check the plan total.
- [ ] Edit an unused plan, change procedure status, and verify editing a plan with progress or billing is blocked.
- [ ] Invoice selected procedures, then remaining procedures. Verify a procedure cannot be invoiced twice.
- [ ] Record a partial invoice payment and the balance. Verify patient ledger and plan balances agree. Check overpayment is rejected.

## Layout and regression

- [ ] Check desktop and narrow mobile widths. Open the sidebar, search, filters, dialogs and all action buttons.
- [ ] Check patient profile sections, calendar, inventory, reports and settings for correct content and empty states.
- [ ] Recheck shop image upload, customer product display and checkout up to the payment gateway.
- [ ] Record any differences from the reference clinic app. Hosted and Android testing remain separate release checks.

## Results

| Role / clinic | Scenario | Pass / fail | Actual result / redacted evidence |
|---|---|---|---|
| | | | |

## Additional reference parity checks

- [ ] As receptionist, open a patient from each clinic and view clinical notes, visits, prescriptions and the ledger. Confirm clinical edits are unavailable.
- [ ] As a clinician, open a prescription, apply a clinic template, save it, reopen it and verify medicine instructions and notes.
- [ ] As clinic admin, edit an inventory item and vendor. Verify stock consumption and clinic restrictions.
- [ ] Edit a lab order before and after a stage is completed. Confirm completed stages remain unchanged.
- [ ] Request an attendance correction and review it as a different authorized admin. Verify hours and status.
- [ ] As super admin, generate each report with the relevant dates or month and check CSV totals.

Track implementation and remaining work in [Clinic integration backlog](CLINIC_INTEGRATION_BACKLOG.md). Mark browser checks complete only after observing the result.

- [ ] Open a treatment plan, expand procedure details, check teeth, costs, discounts, status and balances.
- [ ] Print a plan and verify selected invoice and payment flows.
- [ ] Generate each report and open its Excel workbook to verify columns and totals.

## Mobile and print checks

- [ ] On a narrow screen open and close the clinic menu, navigate to a patient and use Back to return.
- [ ] Rotate the phone and check clinic selection, sidebar, dialogs and horizontal tables.
- [ ] Open a treatment plan and invoice, choose Print / Save PDF and check the document contents.
- [ ] Check shop navigation, product images, cart and checkout separately from clinic navigation.
