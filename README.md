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
