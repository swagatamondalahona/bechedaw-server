# Bechedaw.com — Community Buy & Sell Marketplace (Server)

Modular Express.js + MongoDB REST API powering **Bechedaw.com**, featuring BetterAuth (MongoDB adapter + JWT/JWKS plugin), strict RBAC middleware, Stripe server-side payment verification, Cloudinary media uploads, MongoDB Aggregation Analytics, and the Google Gemini AI Shopping Assistant.

## Live URL
- **Production API:** https://bechedaw-hub-26-api.vercel.app
- **Production Frontend:** https://bechedaw-hub-26.vercel.app

## Architecture & Modules (`src/modules/`)
- `users` — Profile management, wishlist, admin user search/ban/promote, admin seller inspection & suspension.
- `sellerApplications` — Buyer upgrade requests, NID document tracking, admin approve/reject workflow.
- `categories` — Public category listing with live counts, admin CRUD (blocks deletion when listings are attached).
- `listings` — **Challenge 2** backend search/filter/sort/pagination, seller CRUD (`pending` moderation + soft-delete to preserve order history), admin moderation & featuring.
- `orders` — Order lifecycle (`pending -> confirmed -> shipped -> delivered | cancelled | refunded`), shipping snapshots, refund requests.
- `payments` — Stripe Checkout Session creation (DB-only pricing), server-side verification, idempotent duplicate-payment guards, refund handling.
- `reviews` — Delivered-order-only single review per order (`unique` on `orderId`), seller trust score aggregation, admin moderation.
- `analytics` — **Challenge 4** MongoDB Aggregation Pipelines (`$match`, `$group`, `$project`, `$lookup`, `$sort`) for User, Seller, and Admin dashboards.
- `ai` — **Challenge 1** Bechedaw Assistant powered by Google Gemini API grounded strictly in live public MongoDB listings.
- `notifications` — In-app notifications for approvals, rejections, new orders, payments, and shipping updates.
- `uploads` — Cloudinary image upload pipeline (`multer` + `cloudinary`).

## Test Credentials (Created by `npm run seed`)
- **Admin:** `admin@bechedaw.com` / `Admin123`
- **Approved Seller:** `seller@bechedaw.com` / `Seller123`
- **Pending Seller:** `pending.seller@bechedaw.com` / `Seller123`
- **Buyer (User):** `buyer@bechedaw.com` / `Buyer123`

## Environment Variables (`server/.env`)
Copy `.env.example` to `.env` and fill in your credentials:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://...
BETTER_AUTH_SECRET=your_32_plus_char_secret
BETTER_AUTH_URL=http://localhost:5000
CLIENT_URL=http://localhost:3000
STRIPE_SECRET_KEY=sk_test_...
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash-lite
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

## NPM Packages Used
- `express`, `cors`, `helmet`, `morgan`, `cookie-parser`, `dotenv` — Core HTTP server & security
- `mongoose`, `mongodb` — Database modeling & MongoDB aggregation pipelines
- `better-auth`, `@better-auth/mongo-adapter`, `jose` — Authentication, MongoDB session store, and JWKS JWT verification
- `zod` — Request payload validation
- `stripe` — Secure online checkout & server-side verification
- `@google/genai` — Google Gemini API for Bechedaw Assistant
- `cloudinary`, `multer` — Image uploads & optimization

## Running Locally
```bash
npm install
npm run seed
npm run dev
```
