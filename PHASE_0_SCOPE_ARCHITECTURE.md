# Phase 0 — Metro Dental Unified Android Scope

## Accepted target

`dental_app` is the final application source for the unified Metro Dental Android application.

The final application contains two protected areas:

1. Customer/shop portal — products, cart, checkout, Razorpay and customer orders.
2. Clinic portal — the complete clinic-management functionality currently implemented in `clerk-nextjs`.

The `clerk-nextjs` repository is reference/source material for clinic behavior, rules, APIs and screens during migration. It must not be modified as part of this work.

## Shared infrastructure

- One Clerk instance for customers, shop administrators, the owner and clinic staff.
- One Neon database containing clinic tables and shop tables.
- One Vercel deployment for the final web/API application.
- Two R2 buckets: one for private clinic files and one for shop product images.
- One Capacitor package: `com.metrodental.app`.

## Role and routing decision

The application does not ask users to choose a role at login. Clerk identifies the user, the backend validates the role, and the application routes them to the permitted area.

- `CUSTOMER` → shop and own orders.
- `SHOP_ADMIN` → shop products and shop orders only.
- `SUPER_ADMIN` → shop administration and both clinics.
- `CLINIC_ADMIN` → assigned clinic administration.
- Doctor/receptionist/lab/vendor roles → their permitted clinic workflows.

The owner remains `SUPER_ADMIN`; a second `SHOP_ADMIN` account is optional and is only required for a store-only operator.

## Android decision

The existing `android/` directory is retained. It is the Capacitor native Android project used by:

```text
npm run android:sync
npm run android:open
```

It is not necessary to rebuild the APK during every feature change. The normal sequence is:

1. Develop and test the web application locally.
2. Deploy to a staging/production-like Vercel URL.
3. Set the Capacitor server URL to that deployment.
4. Run `npm run android:sync`.
5. Build and test the APK.

Deleting `android/` is therefore not part of Phase 0. It can be regenerated later, but deleting it now would remove the current native configuration and deep-link setup without providing a benefit.

## Deployment timing

Vercel deployment is not required to begin clinic feature migration. Local development can continue using the Neon development branch and local API server.

Deployment is required before these acceptance tests:

- Clerk production-domain authentication.
- Google login return to Android.
- Razorpay webhook delivery.
- Testing the APK against the final hosted API.
- Final Play Store submission.

The planned sequence is:

```text
local feature migration
    → local integration tests
    → staging Vercel deployment
    → hosted Clerk/Razorpay/R2 tests
    → Android APK test
    → signed AAB
    → Google Play release
```

## Phase 0 acceptance criteria

- [x] `dental_app` is the final target repository.
- [x] `clerk-nextjs` is reference-only and remains untouched.
- [x] One Clerk instance is the identity provider for both areas.
- [x] One Neon database is the data store for both areas.
- [x] The Neon development branch is the current development database.
- [x] Shop schema migration is stored in the repository.
- [x] Clinic and shop R2 buckets remain separate.
- [x] The Android Capacitor project is retained.
- [x] Vercel deployment is deferred until the integrated web flow is ready.
- [ ] Complete clinic feature inventory and migration mapping.
- [ ] Port the remaining clinic features into `dental_app`.

Phase 0 is complete as an architecture decision. Phase 1/5 implementation work begins with the clinic feature inventory and migration mapping; no further manual infrastructure action is required immediately.

## Manual actions required later

The owner will be asked to perform these actions only at the relevant phase:

1. Create/confirm test Clerk users and verify their emails.
2. Add the final Vercel domain to Clerk allowed origins and redirect URLs.
3. Add the final Android callback URL to Clerk.
4. Configure Razorpay test webhook after the staging domain exists.
5. Create the signed Android release key and complete Play Console declarations.
