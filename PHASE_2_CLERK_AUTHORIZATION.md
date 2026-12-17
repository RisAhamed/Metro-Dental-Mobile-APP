# Phase 2 — Clerk Identity and Authorization

## Scope

This phase covers the Clerk and server-side role contract in `dental_app`. The separate `clerk-nextjs` project is reference-only and was not modified.

## Role contract

| Role | Shop | Clinic | Clinic scope |
|---|---:|---:|---|
| `CUSTOMER` | Own shopping flow | No | None |
| `SHOP_ADMIN` | Products and orders | No | None |
| `SUPER_ADMIN` | Full shop administration | Full clinic access | Both clinics |
| `CLINIC_ADMIN` | No shop administration | Staff and clinic administration | Assigned clinics |
| `GENERAL_DOCTOR` | No | Clinical workflows | Assigned clinics |
| `ASSISTANT_DOCTOR` | No | Permitted clinical workflows | Assigned clinics |
| `RECEPTIONIST` | No | Reception workflows | Assigned clinics |
| `LAB_TECHNICIAN` | No | Not yet in the mobile subset | Lab scope |
| `VENDOR` | No | Not yet in the mobile subset | Vendor scope |

## Implemented checks

- Server routes use `server/roles.js` for authorization.
- Clerk identity is read from a bearer token by `server/auth.js`.
- Role comes from Clerk public metadata and active clinic staff also require an active row in the clinic `users` table.
- `SUPER_ADMIN` is authorized for both shop administration and clinic administration.
- `SHOP_ADMIN` is shop-only.
- Clinic IDs are filtered against the known `clinic_a` and `clinic_b` values.
- `scripts/set-role.js` supports optional clinic scope for clinic administrators.

Examples:

```powershell
npm run set-role -- owner@example.com SUPER_ADMIN
npm run set-role -- store@example.com SHOP_ADMIN
npm run set-role -- kodambakkam-admin@example.com CLINIC_ADMIN clinic_a
```

The account must already exist and have a verified email. Users must sign out and sign in again after metadata changes.

## Verification

```powershell
npm run auth:audit-roles
```

This checks the application authorization matrix without changing Clerk or Neon.

## Clerk dashboard requirement for staging

Before hosted authentication testing, configure the same Clerk instance with the final/staging web origin and:

```text
com.metrodental.app://oauth-callback
```

The Android callback and Google OAuth flow cannot be fully verified until a reachable HTTPS deployment exists.

## Phase result

The local role contract is implemented and verified. Remaining hosted acceptance work is deferred until staging deployment: real Clerk sessions, Google callback, Android login and production-origin checks.
