# TechBridge Studio

Online store for electronic parts and equipment, with a staff backoffice for inventory and orders.

- **Front end:** Angular 22 single-page app (signals, standalone components, Signal Forms, Tailwind v4)
- **API:** Vercel serverless functions in `api/` (`store.ts` public, `admin.ts` staff-only, `auth/login.ts`)
- **Data:** Supabase Postgres + the public `product-images` Storage bucket, reached only from the API with the service-role key (RLS on, no policies)

## Local development

1. `pnpm install`
2. Copy `.env.example` to `.env` and fill in the Supabase URL, service-role key and a `JWT_SECRET`.
3. Run the database setup once (see below), then create a staff account:
   ```bash
   pnpm create-admin you@example.com "Your Name" "a-long-password" admin
   ```
4. Start both servers:
   ```bash
   pnpm api          # API on http://localhost:3001
   pnpm start:proxy  # app on http://localhost:4200, proxying /api, /robots.txt, /sitemap.xml
   ```
   The backoffice is at `/admin`.

Checks: `pnpm test` (Vitest), `pnpm build`, `pnpm typecheck:api`.

## Database setup (Supabase SQL editor)

Run in order, once per Supabase project:

1. `supabase/migrations/001_initial_schema.sql` … `004_backoffice.sql`
2. Optional demo catalog: `supabase/seed.sql`

`supabase/scripts/reset-demo-data.sql` deletes **all** orders, products and categories. Development only.

## Deploying to Vercel

1. **Push the repository** to GitHub/GitLab and import it in Vercel. `vercel.json` already sets the build command,
   output folder, API rewrites, security headers and the daily cron. No framework preset is needed.
2. **Environment variables** (Project → Settings → Environment Variables, Production + Preview):

   | Key | Value |
   | --- | --- |
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → service_role |
   | `JWT_SECRET` | new random value: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `CRON_SECRET` | another random value (same command) |
   | `SITE_URL` | optional, e.g. `https://shop.example.com` once a custom domain is attached |

   Use **fresh** `JWT_SECRET` / `CRON_SECRET` values for production. Changing `JWT_SECRET` signs every staff member out.
3. **Deploy**, then check:
   - `/api/store/health` returns `{"ok":true}`
   - `/robots.txt` and `/sitemap.xml` list the production domain
   - sign in at `/admin/login` with the account created by `pnpm create-admin` (run locally against the production Supabase project)
4. **Region:** functions run in `dub1` (Dublin). Change `regions` in `vercel.json` to the region closest to your Supabase project.
5. **Search engines:** submit `https://<domain>/sitemap.xml` in Google Search Console.

### What runs on a schedule

`/api/admin/cron/cleanup-images` runs daily at 03:30 UTC. It deletes product photos that were uploaded more than 24 hours ago
but never saved to a product. It only runs when `CRON_SECRET` is set. To preview what it would delete, without deleting anything:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://<domain>/api/admin/cron/cleanup-images?dryRun=1"
```

### Notes

- The store renders in the browser. Google renders JavaScript and reads the per-page titles, descriptions, canonical URLs
  and Product structured data. Link previews in chat apps and social networks show the site-wide title and logo, not the product.
- Payments are bank transfer or cash on delivery. Card payments need a payment provider (not included).
