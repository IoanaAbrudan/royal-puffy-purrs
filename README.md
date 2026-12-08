# Royal Puffy Purrs

Marketing website for **Royal Puffy Purrs** — a luxury cat hotel and curated cats-for-sale cattery in Basildon, Essex.

## Features

- **Cat hotel** — showcase suites, amenities, and booking CTA
- **Cats for sale** — gallery of available companions with status badges
- **Contact form** — validated enquiries (hotel, adoption, general)
- **Accessible UI** — semantic HTML, keyboard nav, reduced-motion support
- **Dark mode** — light/dark theme toggle
- **SEO** — metadata, OpenGraph, sitemap, robots.txt

## Tech stack

- Next.js 16 (App Router)
- TypeScript (strict)
- Tailwind CSS v4
- shadcn-style UI primitives
- react-hook-form + zod
- Vitest + Playwright
- ESLint + Prettier + Husky

## Getting started

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command             | Description             |
| ------------------- | ----------------------- |
| `npm run dev`       | Start dev server        |
| `npm run build`     | Production build        |
| `npm run start`     | Start production server |
| `npm run lint`      | Run ESLint              |
| `npm run typecheck` | TypeScript check        |
| `npm run test`      | Unit tests (Vitest)     |
| `npm run test:e2e`  | E2E tests (Playwright)  |
| `npm run format`    | Format with Prettier    |

## Project structure

```
app/                  # Routes, layouts, metadata
components/
  layout/             # Header, Footer, Container
  sections/           # Page sections (Hero, Services, etc.)
  ui/                 # Primitives (Button, Card, Input)
content/              # Editable copy and data
docs/                 # Design tokens, Figma mapping
lib/                  # Utils, env validation
tests/                # Unit tests
e2e/                  # Playwright tests
```

## Admin sign-in

The seller area lives at `/admin/login`. Credentials come from environment variables, not from the codebase:

| Variable         | Purpose                                                       |
| ---------------- | ------------------------------------------------------------- |
| `ADMIN_EMAIL`    | Sign-in email (defaults to `cattery@royalpuffypurrs.com`)     |
| `ADMIN_PASSWORD` | Sign-in password — no default, sign-in is disabled without it |
| `AUTH_SECRET`    | Signs the session cookie. Minimum 16 characters in production |

Generate a session secret with `openssl rand -base64 32`.

### Troubleshooting sign-in

| Message                                      | Cause                                                                               | Fix                                                                               |
| -------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Invalid email or password                    | Password does not match `ADMIN_PASSWORD`, or the email does not match `ADMIN_EMAIL` | Re-set the variable, without surrounding quotes or trailing spaces, then redeploy |
| Sign-in is not configured on the server      | `ADMIN_PASSWORD` or `AUTH_SECRET` is missing or too short                           | Set both variables and redeploy. The server log names the offending variable      |
| Sign-in succeeds but redirects back to login | Session cookie is `secure` in production and is dropped over plain HTTP             | Access the site over HTTPS                                                        |

Environment variable changes only take effect after a redeploy.

### Forgot password (reset by email)

`/admin/login` links to `/admin/forgot-password`. The seller enters their email, receives a link that is valid for 30 minutes and works once, and chooses a new password (12 to 128 characters).

The app cannot change a Vercel environment variable at runtime, so a reset password is stored as a salted scrypt hash in a small key-value database instead. Once a password has been set this way it **takes precedence over `ADMIN_PASSWORD`**. Changing `ADMIN_PASSWORD` in Vercel afterwards has no effect until the stored value is deleted.

The live site needs two extra services, both configured with environment variables and then a redeploy:

| Variable                                              | Purpose                                                                                                                                 |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Credential store and persistent cat listings in production. Add Upstash Redis from the Vercel Marketplace, which also sets the equivalent `KV_REST_API_URL` / `KV_REST_API_TOKEN` |
| `RESEND_API_KEY`                                      | Sends the reset email through [Resend](https://resend.com)                                                                              |
| `PASSWORD_RESET_FROM_EMAIL`                           | Sender address, on a domain verified in Resend                                                                                          |

Mark all of these **Sensitive** in Vercel. Until both services are configured, the forgot-password page reports that reset is unavailable and sign-in keeps working with `ADMIN_PASSWORD` exactly as before.

Local development needs none of this. With the variables empty, the reset link is printed to the terminal running `npm run dev`, and the new password is kept in `data/admin-credentials.json`, which is gitignored.

How it behaves:

- The page answers the same way whether or not the address matches, and only the `ADMIN_EMAIL` address is ever emailed.
- At most one reset email is sent per minute.
- Links are signed, expire after 30 minutes, and stop working as soon as the password changes, so each works once and older links die when a newer one is used.
- The link is built from `NEXT_PUBLIC_SITE_URL`, never from request headers, so that variable must be your real domain.

Known limits:

- Signing in again is required after a reset, but a session that is already open stays valid until it expires (8 hours).
- Anyone who can read the `ADMIN_EMAIL` inbox can reset the password, so protect that mailbox.

## Figma integration

Design file: [Royal Puffy Purrs - Homepage](https://www.figma.com/design/SBIzNeUABkOiXfr5Pd7U4n/Royal-Puffy-Purrs-Homepage)

- Homepage captured from local dev server into Figma
- `Button` and `Card` components on the **Design System** page
- Code Connect templates: `components/ui/Button.figma.ts`, `components/ui/Card.figma.ts`

See `docs/figma-component-map.md` for node IDs and mappings.

**Note:** Full Code Connect publishing requires a Figma Dev/Full seat (Org or Enterprise plan).

## Deploy

Optimized for [Vercel](https://vercel.com):

1. Push to GitHub
2. Import repo in Vercel
3. Set `NEXT_PUBLIC_SITE_URL` to your production URL
4. Set `GOOGLE_SITE_VERIFICATION` to your Search Console verification code (optional)

After deploy, submit `https://your-domain.com/sitemap.xml` in [Google Search Console](https://search.google.com/search-console) and create a [Google Business Profile](https://business.google.com) for local search visibility.

## License

Private — Royal Puffy Purrs
