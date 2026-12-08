# Libra3D developer guide

Project root: `/home/grvulture/projects/libra3d`

## Stack

- Frontend: React 19, React Router 7, Create React App/CRACO, Tailwind CSS, shadcn/Radix UI, React Query, axios, React Context.
- Backend: FastAPI, Motor, Pydantic, Uvicorn.
- Database: MongoDB, configured through `backend/.env`; development uses MongoDB Atlas. No local MongoDB is installed.
- Tests: backend pytest; frontend Jest via CRA/CRACO.

## Implementation status

- Products, categories, admin authentication, support tickets, and orders are connected to the FastAPI/MongoDB backend.
- Admin dashboard, product management, category management, order management, and ticket management are implemented for authorized roles.
- Checkout persists orders with server-calculated totals.
- Informational/showcase pages and the dashboard's mock revenue/request data remain prototype content.
- Homepage hero uses revised Greek/English business-focused messaging, responsive layout, colored emphasis, CTAs below the copy, and updated trust details (free shipping and "Made in Greece"; review mention removed).
- Homepage section after Best Sellers uses revised Greek/English business-focused copy (heading, two-paragraph intro, five bullet points), an updated yellow studio note without its previous heading, and preserves the existing photo, 01–03 process frames, and CTA button.
- Product detail color swatches parse comma-separated stored colors, support brand/standard English and Greek color names plus Light/Dark variants, use localized labels, validate CSS colors, keep white visible with a border, and show a localized message for the `24+` marker; the Specifications tab uses localized color labels and a fixed 100 μm layer height.

## Run locally

Backend:

```bash
cd ~/projects/libra3d/backend
./venv/bin/uvicorn server:app --host 127.0.0.1 --port 8000
```

Frontend, in a separate terminal:

```bash
cd ~/projects/libra3d/frontend
npm start
```

URLs:
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000/api/`

## Environment variables

Never commit, print, or share `.env` values. Configure by name only.

Backend:
- `MONGO_URL`
- `DB_NAME`
- `CORS_ORIGINS`
- `ENVIRONMENT`
- `SESSION_COOKIE_SECURE`
- `SESSION_TTL_SECONDS`
- `SUPPORT_EMAIL`
- `FRONTEND_BASE_URL`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USERNAME`
- `SMTP_PASSWORD`
- `SMTP_FROM`
- `SMTP_USE_TLS`
- `SMTP_USE_SSL`
- `ENABLE_DB_TIMING`
- `DEEPL_API_KEY`
- `DEEPL_API_URL`
- `AZURE_TRANSLATOR_KEY`
- `AZURE_TRANSLATOR_REGION`
- `AZURE_TRANSLATOR_ENDPOINT`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `CLOUDINARY_UPLOAD_FOLDER`

Frontend:
- `REACT_APP_API_URL` (defaults to `http://localhost:8000`)

## Backend API areas

All API routes use the `/api` prefix.

- Public/product: `GET /api/products`, `GET /api/products/{product_id}`
- Public/categories: `GET /api/categories`, `GET /api/categories/{category_id}`
- Auth/session: `/api/auth/csrf`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `POST /api/auth/password`
- Admin categories: `POST /api/admin/categories`, `PATCH /api/admin/categories/{category_id}`, `POST /api/admin/categories/upload-signature` (admin only)
- Admin products: `/api/admin/products` (GET, POST, PATCH)
- Admin product images: `POST /api/admin/products/upload-signature` (admin only; signed direct-to-Cloudinary upload; backend verifies asset before persistence)
- Tickets: public ticket creation/access endpoints and admin/support ticket endpoints under `/api/admin/tickets`
- Orders: `POST /api/orders`; admin order endpoints under `/api/admin/orders`
- Quotes: `POST /api/quotes`, `GET /api/quotes/{quote_id}`, `POST /api/quotes/{quote_id}/accept`, `POST /api/quotes/{quote_id}/decline`; admin endpoints `GET /api/admin/quotes`, `GET /api/admin/quotes/{quote_id}`, `POST /api/admin/quotes/{quote_id}/offer`
- Status checks: `/api/status`

## Role boundaries

- `admin`: full dashboard, product management, order management, ticket management, and admin settings.
- `support`: ticket management only. Product and order management endpoints require `admin`.
- Authorization is enforced in backend dependencies, not only by hiding frontend navigation.
- Frontend route guards mirror these restrictions but are not the security boundary.

## Data flows

Products:
- Storefront product display uses `frontend/src/api/products.js` and `frontend/src/hooks/useProducts.js`.
- Backend reads from MongoDB collection `products` using `MONGO_URL` and `DB_NAME`.
- Responses exclude `_id`.
- Seed utility: `backend/seed_products.py` reads `backend/products_seed.json`.
  - Regenerate seed JSON: `node frontend/scripts/export-products.mjs`
  - Dry run: `cd backend && ./venv/bin/python seed_products.py`
  - Apply: `cd backend && ./venv/bin/python seed_products.py --apply`
- Admin product management uses `/api/admin/products`; product changes update the same MongoDB collection read by `/api/products`.
- Product `name` and `description` are stored as bilingual objects (`{ "el": ..., "en": ... }`) for new/edited products, consistent with categories. Legacy string values are treated as English during reads, edits, search, and order snapshots; no live database migration is performed.
- The initial import inserted 8 products. Reruns are idempotent and skip existing documents.

Products:
- Product IDs are generated server-side during creation; the admin form does not edit IDs.
- Product `name` and `description` are stored as bilingual objects (`{ "el": ..., "en": ... }`) for new/edited products; legacy string values are treated as English during reads, edits, search, and order snapshots. No live migration is performed.
- The singular `material`, manual `rating`/`reviews`, and manual `bestSeller`/`new` controls are no longer part of the admin product form. `bestSeller` and `new` are derived on read from persisted order data and product creation timestamps.
- Best Seller means at least 10 non-cancelled sold units by default (`PRODUCT_BEST_SELLER_MIN_SOLD_QUANTITY`); New means created within 30 days by default (`PRODUCT_NEW_DAYS`).
- Product images support multiple Cloudinary uploads through the signed direct-upload flow; the backend validates image type/size and verifies the uploaded asset before persisting its URL/public ID.
- Customer-facing rating/review UI is intentionally hidden/deferred. Existing rating/review fields and product data are retained for future use, but the feature is not available to customers. Do not re-enable or build the UI without an explicit owner decision.
- Product page color handling lives in `frontend/src/utils/productColors.js`: comma-separated stored values are parsed and trimmed; brand colors, standard English/Greek color names, and Light/Dark variants are mapped to swatch colors with localized labels; valid CSS colors are used directly; unknown values fall back to `#9CA3AF`; the exact `24+` marker is rendered as a localized message rather than a swatch.
- Product pricing now supports reusable fixed or quantity-based schedules for base price, reverse-side printing, and design, with up to five contiguous tiers; blank tier rows are ignored and invalid schedules are rejected. Base, reverse-side, and design amounts are resolved server-side from canonical product data.
- Admin product management supports independent fixed/quantity-based price schedules, optional reverse-side printing and design offerings, NFC availability, and `price upon request` products.
- Storefront products show `From` pricing, quantity-aware unit prices, accessible quantity-discount disclosures, and `Price upon request` for quote-required products.
- Cart and checkout use quantity-aware pricing, including per-piece NFC charges and a design service charged once per selected line; quote-required items cannot become normal priced orders.
- NFC is an optional per-piece €0.50 charge configured per product and multiplied by quantity.
- Design service is charged once per selected order line, even for quantity-based design fees.
- Quote-required products support a quote request flow with persisted requests, admin offer creation, customer accept/decline, and immutable accepted-order snapshots.
- Product quantity selectors are manually editable in addition to +/- controls.

Categories:
- Category records live in the MongoDB `categories` collection with bilingual `name` and `blurb` objects (`{ el, en }`) plus an image URL/public ID.
- Storefront category lists, names, blurbs, and filters use `/api/categories` in the active language; loading/error/empty states are handled in the UI.
- Admin-only endpoints create and update categories: `POST /api/admin/categories`, `PATCH /api/admin/categories/{category_id}`. Support users are denied.
- Category IDs are stable slugs and remain compatible with product `category` fields and historical order/product references.
- Idempotent seed: `backend/seed_categories.py` reads `backend/categories_seed.json`; dry run by default, `--apply` inserts only missing IDs and does not overwrite admin edits.
- Category images may be entered as URLs or uploaded through an admin-authorized signed direct-to-Cloudinary flow. The backend verifies the Cloudinary asset before persisting its secure URL and `public_id`; only those values are stored in MongoDB.
- Replaced Libra3D-owned Cloudinary assets are deleted only when a verified replacement public ID differs from the previous one.

Orders:
- Checkout calls `POST /api/orders`; prices, shipping, and totals are calculated from MongoDB product data.
- Product prices are VAT-inclusive gross prices. Persisted totals are gross subtotal plus shipping. No VAT breakdown or 24% tax is calculated.
- Shipping is €8.50 below a €75 gross item subtotal and free at or above €75. Empty carts are rejected.
- `payment_status` remains `not_integrated`; payment is not integrated and no card data is collected or stored.
- Admin-only endpoints: `GET /api/admin/orders`, `GET /api/admin/orders/{id}`, `POST /api/admin/orders`, `PATCH /api/admin/orders/{id}`.
- Optional `client_order_id` provides checkout idempotency.

Tickets:
- Contact submissions create a persisted ticket and first customer message.
- Admin/support manage tickets, replies, priority, and status.
- Guest access uses expiring hashed access links and guest sessions; ticket IDs alone do not authorize access.
- Notifications are persisted with delivery status and retry support. SMTP delivery depends on configured provider settings.

Auth:
- Shared `users` collection with `admin` and `support` roles.
- Sessions are server-side and cookie-based, with CSRF protection.
- Bootstrap is one-time and refuses to run if admins already exist.
- Support accounts can be provisioned separately by CLI.
- Authenticated password change is available at `/account/password`.

## Maintenance commands

Seed products:

```bash
cd backend
./venv/bin/python seed_products.py
./venv/bin/python seed_products.py --apply
```

Seed categories:

```bash
cd backend
./venv/bin/python seed_categories.py
./venv/bin/python seed_categories.py --apply
```

Bootstrap initial admins (one-time; prompts securely; refuses if admins exist):

```bash
cd backend
./venv/bin/python bootstrap_admins.py
```

Provision a support account:

```bash
cd backend
./venv/bin/python provision_support.py
```

Password change:
- Route: `/account/password`
- Requires current password and a new password meeting the existing policy.
- Other active sessions are revoked; the current session remains valid.

## Tests and build

Backend:

```bash
cd backend
./venv/bin/pytest tests -q
```

Frontend:

```bash
cd frontend
CI=true npm test -- --watchAll=false
npm run build
```

## Known limitations

- No real MongoDB integration or concurrency tests; tests use in-memory fakes.
- Payment processing is not integrated; no card data is collected or stored.
- SMTP delivery is not claimed to be verified unless provider settings are configured.
- Support account management is CLI-only; no management UI exists.
- Category IDs are validated against the MongoDB `categories` collection; legacy IDs remain compatible during migration.
- Category images may be entered as URLs or uploaded through the admin-authorized signed Cloudinary flow. Direct browser-to-Cloudinary uploads use backend-issued signatures and backend asset verification; the API secret remains server-side.
- DeepL translation assistance is not an operational storefront/admin feature unless `DEEPL_API_KEY` is configured and verified; the admin category form always allows manual bilingual entry.
