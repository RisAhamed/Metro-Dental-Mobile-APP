# Phase 3 — Unified Storage Contract

## Storage boundaries

The final application uses the existing bucket names and endpoint variables from the real `.env`:

```text
Clinic files/X-rays:
  R2_ENDPOINT_URL
  R2_BUCKET_NAME

Shop product images:
  R2_ENDPOINT_URL_APP_STORAGE
  R2_BUCKET_NAME_APP_STORAGE
```

The clinic bucket remains private. The shop bucket does not require a public/custom domain after this phase.

## Implemented behavior

- Shop uploads use a signed PUT URL to `R2_BUCKET_NAME_APP_STORAGE`.
- The database stores the shop image object key in `products.image_key`.
- Product reads generate a five-minute signed GET URL.
- Order items copy the product image key into `order_items.image_key`.
- Order reads generate signed GET URLs for item images.
- Existing legacy `image_url` values remain supported as a compatibility fallback.
- Clinic uploads and reads continue using signed URLs from the clinic bucket.

## Migration

Apply the storage columns with:

```powershell
npm run db:storage
```

This records migration `002_private_product_images` in `schema_migrations` with a checksum. It is safe to rerun and does not change existing image URLs.

## Acceptance status

- [x] Existing bucket names preserved.
- [x] Clinic and shop storage code use separate bucket variables.
- [x] Shop no longer requires a public product-image domain for new uploads.
- [x] Product and order image keys have migration support.
- [ ] Perform an authenticated R2 upload/read test against the development branch.
- [ ] Verify R2 CORS from the deployed Vercel origin.
