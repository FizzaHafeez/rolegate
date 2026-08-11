# Deploying RoleGate

Two routes. Both end with a public URL and three working demo accounts. Pick one.

Render is the smoothest option but its blueprint provisions a managed Postgres,
and that now requires a card on file. Neither route below does.

---

## Route A — Railway (no code changes)

Railway's Trial plan needs no card: a one-time $5 credit, valid 30 days, which is
far more than a demo API and a small Postgres will burn through. It runs the app
as a normal long-running Express server, exactly as it runs locally.

1. **railway.app** → sign up with GitHub. Connecting GitHub also verifies the
   account, which lifts the network restrictions placed on unverified trials.
2. **New Project → Deploy from GitHub repo →** `FizzaHafeez/rolegate`.
3. Open the service → **Settings → Root Directory** → `server`.
4. **New → Database → PostgreSQL**, in the same project.
5. Service → **Variables** → add:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` — Railway substitutes this |
   | `JWT_ACCESS_SECRET` | 48 random bytes, see below |
   | `JWT_REFRESH_SECRET` | a different 48 random bytes |
   | `NODE_ENV` | `production` |
   | `CROSS_SITE_COOKIES` | `true` |
   | `TRUST_PROXY` | `true` |
   | `SEED_ADMIN_EMAIL` … `SEED_VIEWER_PASSWORD` | your six demo credentials |

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

6. **Settings → Networking → Generate Domain.** Note the URL.
7. Migrate and seed from your own machine — no shell needed on the platform:

   ```bash
   cd server
   $env:DATABASE_URL = "<the Postgres public URL from Railway>"   # PowerShell
   npx prisma migrate deploy
   npm run db:seed
   ```

8. Deploy the client (below), then come back and set `CLIENT_ORIGINS` to the
   client's URL.

**The catch, stated plainly:** the $5 credit expires after 30 days, and the $1/month
free plan that follows is not enough to keep a service and a database running. If
the deployment needs to outlive the review window, Route B is permanent.

---

## Route B — Vercel + Neon (permanent, card-free)

Neon's free Postgres and Vercel's Hobby tier both sign up without a card. The API
runs as a serverless function instead of a long-running process — `api/index.js`
is already in the repo for exactly this, and it builds the same app with the same
middleware.

### 1. Database — Neon

**neon.tech** → sign up with GitHub → create a project. Copy the **pooled**
connection string (the one containing `-pooler`); serverless functions open many
short connections and the pooler is what keeps that from exhausting the database.

Migrate and seed from your machine:

```bash
cd server
$env:DATABASE_URL = "<neon pooled connection string>"
npx prisma migrate deploy
npm run db:seed
```

### 2. API — Vercel

**vercel.com** → sign up with GitHub → **Add New → Project** → `rolegate`.

- **Root Directory:** `server`
- **Environment Variables:** `DATABASE_URL`, `JWT_ACCESS_SECRET`,
  `JWT_REFRESH_SECRET`, `NODE_ENV=production`, `CROSS_SITE_COOKIES=true`,
  `TRUST_PROXY=true`, and the six `SEED_*` values.

Deploy, then check `https://<api>.vercel.app/api/health`.

### 3. Client — Vercel

**Add New → Project** → same repo, second project.

- **Root Directory:** `client`
- **Environment Variable:** `VITE_API_URL` = the API URL from step 2.

### 4. Link them

Back in the API project, set `CLIENT_ORIGINS` to the client's URL and redeploy.
Both sides have to know about each other: the client to know where to send
requests, the API to accept credentialed requests from that origin.

**The catch, stated plainly:** rate limiting uses an in-memory store, and each
serverless invocation may be a fresh instance, so the limiter protects far less
than it does on a single long-running process. On a container host it works as
designed. Making it correct under serverless means moving the counter to Redis or
Postgres — worth naming in your submission notes rather than leaving implied.

---

## Verify either deployment

```bash
cd server
$env:API_URL = "https://<your-api-url>"
node scripts/verify-rbac.mjs
```

36 passed, 0 failed — this time against real PostgreSQL, which the local test
suite deliberately does not cover.

Then sign in as the Editor and confirm the boundary by hand:

```bash
curl.exe -s -c editor.txt -X POST https://<your-api-url>/api/auth/login `
  -H "Content-Type: application/json" `
  -d '{\"email\":\"editor@rolegate.dev\",\"password\":\"<your editor password>\"}'

curl.exe -i -b editor.txt https://<your-api-url>/api/users
# → 403 Forbidden
```

## Last step

Fill the live URLs into the top of `README.md` and `SUBMISSION.md`, update the
demo passwords to the ones you actually seeded, commit and push.

## If sessions do not stick

Almost always one of two things: `CROSS_SITE_COOKIES` is not `true` (the API and
client are on different domains, so cookies need `sameSite=none; secure`), or
`CLIENT_ORIGINS` does not exactly match the client's origin — no trailing slash,
and `https`, not `http`.
