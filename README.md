# Brand Asset Finder

A standalone Next.js (App Router) web application for ecommerce teams to discover, collect, organize, select, process, and export product images and descriptions from supplement, nutrition, and wellness brands.

## Architecture

- **Zero Database & Zero Auth**: No Supabase, PostgreSQL, Prisma, Firebase, MongoDB, or external paid APIs. No environment variables required.
- **Browser-First Processing**:
  - **IndexedDB** (`src/lib/storage/indexeddb.ts`) stores projects, products, images, ordering, edited descriptions, and export settings locally in the browser.
  - **Client-Side Image Processing** (`src/lib/image/processor.ts`) converts images to WebP (default), PNG, or JPG using HTML5 Canvas while preserving aspect ratio, preventing upscaling, and keeping originals intact.
  - **Client-Side Imports & Exports** (`src/lib/import/file-importers.ts`, `src/lib/export/exporter.ts`) handle JPG/PNG/WebP/ZIP uploads (with ZIP-bomb protection), CSV/Excel catalog imports, organized ZIP exports (`JSZip`), CSV exports (`papaparse`), and JSON backups.
- **SSRF-Hardened Serverless Endpoints** (Node.js runtime on Vercel):
  - `POST /api/discover` (`src/app/api/discover/route.ts`): Validates URLs, blocks private/internal IPs and redirects, classifies Amazon store/product URLs (explaining limitations and offering manual/vendor alternatives without scraping), and extracts permitted public JSON-LD/OpenGraph/sitemap metadata from official brand websites while respecting `robots.txt`.
  - `POST /api/fetch-image` (`src/app/api/fetch-image/route.ts`): Strictly validated image fetcher with `sharp` metadata inspection (dimensions, format, MIME validation, 10 MB cap) for CORS-restricted external product images.

## Local Development

```bash
npm install
npm run dev
```

## Verification Commands

```bash
npx tsc --noEmit
npm run lint
npm run build
node --experimental-strip-types --test tests/core.test.ts
```

## Vercel Deployment

1. Push this repository to GitHub, GitLab, or Bitbucket (or run `npx vercel` directly).
2. Import the project in the Vercel Dashboard with default Next.js build settings (`next build`).
3. No environment variables or database integrations are needed.
4. Deploy.

## External Source Limitations

- **Amazon Storefronts & Product Pages (`amazon.ca`, `amazon.com`)**: Amazon does not provide an unauthenticated public catalog API, and automated scraping or bypassing bot protection is intentionally not implemented. When an Amazon URL is entered, the app identifies the marketplace, brand/storefront slug or ASIN, and guides the user to vendor CSV/Excel imports, ZIP/image uploads, official brand websites, or manual entry.
- **JavaScript-Rendered Brand Websites**: Sites that render product catalogs purely client-side without server-rendered JSON-LD or OpenGraph tags may yield partial results; use direct image URLs or vendor uploads as fallback.
