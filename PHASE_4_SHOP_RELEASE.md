# Phase 4 — Shop and Razorpay Release Check

## Scope

This phase covers the customer shop, shop administration, product storage and Razorpay integration inside `dental_app`. Clinic functionality remains the next major migration stream.

## Implemented in source

- [x] Public product listing, search and categories.
- [x] Product detail page.
- [x] Customer cart and checkout screens.
- [x] Customer order history and order detail.
- [x] Shop administrator product create, edit, deactivate and stock management.
- [x] Shop administrator paid-order listing and status updates.
- [x] Prices are read from Neon on the server; browser prices are not trusted.
- [x] Razorpay order creation through the server.
- [x] Razorpay payment-signature verification.
- [x] Razorpay webhook HMAC verification.
- [x] Idempotent payment confirmation and stock reduction under row locks.
- [x] Separate product-image R2 bucket configuration.
- [x] Private signed product-image downloads without requiring a public domain.
- [x] Product and order image-key migrations.

## Local verification commands

```powershell
npm run db:audit
npm run db:smoke-shop
npm run auth:audit-roles
npm run build
```

The database audit and rollback smoke test pass on the Neon development branch.

## Required browser acceptance test

- [ ] Customer signs in through Clerk.
- [ ] Customer sees the shop and product list.
- [ ] Customer adds a product to the cart.
- [ ] Customer submits a valid delivery address.
- [ ] Razorpay test checkout opens.
- [ ] Payment callback reaches the verification endpoint.
- [ ] The order becomes `PAID` and stock decreases once.
- [ ] Repeating the webhook does not decrease stock again.
- [ ] Customer sees the order and order history.
- [ ] Shop admin sees the paid order and updates its status.
- [ ] Product upload writes to `R2_BUCKET_NAME_APP_STORAGE`.
- [ ] Product image display uses the signed GET URL.

## Hosted acceptance gate

The following require a staging Vercel URL and cannot be proven from the local source/build alone:

- [ ] Browser-to-R2 CORS from the Vercel origin.
- [ ] Razorpay webhook delivery from the provider.
- [ ] Production-like Clerk session and role routing.
- [ ] Android checkout and signed-image display.

## Current result

The shop implementation and local database/storage contracts are ready for authenticated browser testing. Razorpay, Clerk and R2 hosted behavior remain operational acceptance tests rather than unverified implementation gaps.
