# Kushvi Closet Backend

Medusa v2 commerce API for the Kushvi Closet storefront (`kushvi-closet`). This repo is the backend only. The Next.js shop stays in the frontend project.

The seed loads the same 12 products the storefront currently shows: titles, prices in INR, compare-at prices, categories, sizes, colors, images, stock, and the featured / Pinterest flags.

## Requirements

- Node.js 20 or newer
- PostgreSQL 17 (already used on this machine)
- Redis, optional for local development

## Setup

```bash
cp .env.template .env
```

Create the database, then set `DATABASE_URL` in `.env` to that database.

```bash
yarn install
npx medusa db:migrate
yarn seed
yarn dev
```

- API: http://localhost:9000
- Admin: http://localhost:9000/app

On first admin visit, create the admin user. The seed prints no admin password.

`yarn seed` is meant for a fresh database. Running it twice will try to create the India region and the catalog again.

## What the seed creates

- Store name **Kushvi Closet**, currency **INR**
- Region **India**
- Stock location in Bengaluru
- Standard shipping at ₹99
- Categories: Tops, Dresses, Co-ords, Bottoms, Ethnic, Accessories
- One published product per storefront item, with a variant for every size and color
- Inventory on each variant equal to that product's storefront `stock_count`
- A publishable API key titled **Kushvi Storefront**

Product metadata keeps the storefront fields the Medusa product model does not have natively: `storefront_id` (`prod-1` … `prod-12`), `original_price`, `is_featured`, `pinterest_inspired`, `ai_avatar_image`, `vendor_id`, and color hex values.

Prices are stored as rupees (`1899` for ₹1,899), the same numbers as `kushvi-closet/lib/mock-data.ts`.

## Free demo deployment

`render.yaml` defines a free Render web service. Connect this repository in Render and use its Blueprint flow. Add a PostgreSQL connection string from a separate Supabase project as `DATABASE_URL`; do not commit it. The service runs database migrations on startup. Seed a new database once with `npm run seed` after configuring the production database URL.

The free Render service sleeps when idle and is not suitable for production uptime. This demo omits Redis; Redis-backed Medusa modules are only enabled when `REDIS_URL` is set. Add Google OAuth and Razorpay credentials in the Render dashboard only after the public app URLs and callback are finalized.

## Transactional email

Medusa sends customer welcome and password-reset emails, paid-order confirmations, seller application/status/order emails, refund updates, and admin alerts through Resend. Verify the sender domain in Resend, then set `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (for example `Kushvi Closet <orders@mail.kushvi-closet.in>`), and `ADMIN_NOTIFICATION_EMAIL` in Render. For multiple admin recipients, separate addresses with commas. Set `STOREFRONT_URL` to the customer storefront URL so password-reset links return to the correct app. Keep the Resend key only in the backend environment; never add it to either Next.js app or source control. The email provider is disabled until both Resend variables are present, while Medusa's local `feed` notification channel remains enabled.
