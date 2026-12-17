# Phase 1 — Unified Neon Database Audit

## Scope

This audit covers the configured Neon development child branch used by `dental_app`. It does not modify `clerk-nextjs`, Vercel or production.

## Verified baseline

- Clinic baseline SQL contains 51 tables.
- The `clerk-nextjs` Neon baseline also contains 51 clinic tables.
- The development branch currently contains 56 public tables.
- The five additional tables are the shop tables: `shop_customers`, `products`, `orders`, `order_items` and `order_events`.
- The branch contains 19 public PostgreSQL enum types.
- Existing clinic data is present, including patients, visits and invoices.
- Shop tables exist and are currently empty.

## Migration evidence

The shop schema was applied using:

```powershell
npm run db:shop
```

The read-only audit is reproducible with:

```powershell
npm run db:audit
```

The shop relationship smoke test writes only inside a transaction and rolls it back:

```powershell
npm run db:smoke-shop
```

The reusable SQL is:

```text
db/migrations/000_schema_migrations.sql
db/migrations/001_shop_tables.sql
db/migrations/002_private_product_images.sql
```

`001_shop_tables` is idempotent and is tracked by `schema_migrations` with a SHA-256 checksum. A later run fails if the same migration version is changed after it has been applied.

## Data boundary

```text
Clinic: patients, visits, invoices, lab_orders, inventory, payroll, users, ...
Shop:   shop_customers, products, orders, order_items, order_events
```

The shop `orders.user_id` references `shop_customers.id`, intended to contain the Clerk user ID for a customer. Clinic staff identity remains in the clinic `users` table and Clerk metadata.

## Phase 1 completed items

- [x] Confirmed clinic baseline table coverage.
- [x] Confirmed the two repository clinic baselines contain the same 51 table names.
- [x] Confirmed all five shop tables exist in the development branch.
- [x] Confirmed existing clinic data remains present.
- [x] Added a migration ledger for replay and checksum tracking.
- [x] Kept production untouched.
- [x] Shop customer, product, order, item and event relationships passed a rollback smoke test.
- [x] Private product-image columns are versioned in `002_private_product_images.sql`.

## Remaining Phase 1 items

- [x] Confirmed there is no legacy shop data in the development branch; shop tables are empty.
- [ ] Compare all column definitions and foreign keys against the production branch immediately before cutover.
- [ ] Apply approved migration files to production only after staging acceptance.

## Active child-branch data clarification

Direct read-only counts from the `.env` child branch currently used by `dental_app`:

- `patients`: 10,547 total — 10,544 in `clinic_a`, 3 in `clinic_b`.
- `visits`: 6 total — 5 in `clinic_a`, 1 in `clinic_b`.
- `treatment_plans`: 11 total — 10 in `clinic_a`, 1 in `clinic_b`.
- `invoices`: 6 total.
- `lab_orders`, `inventory_items`, `vendors`, `payroll_entries` and `monthly_payroll`: empty on this branch.

The clinic UI filters by the selected clinic in the header and remembers it in browser local storage under `md_clinic`. Seeing three patients means the current UI scope is `clinic_b`; selecting `clinic_a` shows the 10,544 patients on this branch. No hardcoded production Neon URL was found in application source; the server and migration scripts read `DATABASE_URL` from `.env`.

The UI now also supports `All clinics`, matching `clerk-nextjs`: when no clinic filter is sent, a super admin sees the combined patient/appointment dataset, and other staff see the combined dataset for their assigned clinics.

## Production rule

Do not copy Neon SQL Editor history into production. Apply versioned repository migrations and record their checksums. The development branch is the test target; production migration is a later release operation.
