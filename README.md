# RoleGate

An internal admin console for managing a workforce — who is registered, what role
they hold, whether their account is active — where **every role check is enforced
on the server**. Hiding a button changes nothing. An Editor who calls the
role-change endpoint from curl gets a 403, not a success.

Built for the Khizex Full-Stack Internship, Week 6.

---

## Live

| | |
|---|---|
| **App** | `https://rolegate-j6qm.vercel.app` — fill in after deploying |
| **API** | `https://rolegate-two.vercel.app/api/health` — fill in after deploying |
| **Repo** | `https://github.com/FizzaHafeez/rolegate` |

Until those are filled in, the fastest way to see it running is
`npm run dev:memory` (see [Running it locally](#running-it-locally)) — it needs no
database and seeds the three accounts below at boot.

### Demo accounts

| Role | Email | Password | What to try |
|---|---|---|---|
| Admin | `admin@rolegate.dev` | `AdminPass123!` | Directory, role changes, status toggles, audit trail |
| Editor | `editor@rolegate.dev` | `EditorPass123!` | Can write documents; `/users` is refused in the UI **and** by the API |
| Viewer | `viewer@rolegate.dev` | `ViewerPass123!` | Sees only its own records; every write is refused |

> Change these before any real deployment — they are seeded from environment
> variables, not hardcoded.

---

## The permission matrix

This table is not documentation that drifts from the code. It is generated from
`server/src/rbac/permissions.js`, served at `GET /api/auth/matrix`, and read by
the same `authorize()` middleware that guards every route.

| Capability | Permission | Admin | Editor | Viewer |
|---|---|:---:|:---:|:---:|
| View own profile | `profile:read:self` | ● | ● | ● |
| Edit own profile | `profile:update:self` | ● | ● | ● |
| Read own documents | `document:read:own` | ● | ● | ● |
| Create documents | `document:create` | ● | ● | — |
| Read all documents | `document:read:any` | ● | ● | — |
| Edit own documents | `document:update:own` | ● | ● | — |
| Delete own documents | `document:delete:own` | ● | ● | — |
| Edit any document | `document:update:any` | ● | — | — |
| Delete any document | `document:delete:any` | ● | — | — |
| View the user directory | `user:read:any` | ● | — | — |
| Change roles | `user:update:role` | ● | — | — |
| Activate / deactivate accounts | `user:update:status` | ● | — | — |
| Delete accounts | `user:delete` | ● | — | — |
| Read the audit trail | `audit:read` | ● | — | — |

Roles are strictly nested: Admin ⊃ Editor ⊃ Viewer. A unit test asserts this, so
a permission can never be granted to Editor without Admin also holding it.

**Scope suffixes matter.** `:own` permissions clear the role gate but still have
to clear an ownership gate at the data layer. A Viewer holding
`document:read:own` cannot paginate into somebody else's records, because the
`where` clause is narrowed *before the query runs* — not filtered afterwards.

---

## Where each role check is enforced

Four layers. A request has to clear all of them.

**1. Database.** `role` and `status` are enum columns on `User`. There is no
free-text role, so an invalid value cannot be stored even by a bug.

**2. Identity — `middleware/authenticate.js`.** Reads the JWT from an httpOnly
cookie, verifies the signature, then **loads the user fresh from the database**.
The token deliberately carries only a user id and a token version, *never the
role*. Consequences:

- A demotion takes effect on the user's next request, not at token expiry.
- A deactivated account is refused even mid-session.
- A forged or edited token payload is worthless — the role is never read from it.

**3. Authorization — `middleware/authorize.js`.** One reusable middleware, used
by every role-sensitive route. Routes declare a *permission*, never a role:

```js
router.patch('/:id/role',
  authenticate,
  authorize(PERMISSIONS.USER_UPDATE_ROLE),   // ← the only role check, written once
  validate({ params: idParamSchema, body: changeRoleSchema }),
  controller.changeRole,
);
```

There are no per-route copy-pasted `if (user.role === 'ADMIN')` checks anywhere
in the codebase. Grep for `=== 'ADMIN'` in `src/` and you will find it only in
the permission table itself.

**4. Ownership — `requireOwnershipOr()`.** For resources with an owner, the role
gate and the row gate are separate. Broad permission passes outright; narrow
permission passes only for your own row; anything else returns **404, not 403**,
so the API never confirms that a resource you cannot see exists.

**The UI is a fifth layer that does not count.** `ProtectedRoute` and the hidden
nav links exist so signed-in people do not walk into dead screens. Delete all of
them and the security posture is unchanged.

---

## Security decisions

| Requirement | How it is handled |
|---|---|
| Password storage | bcrypt, cost 12. Plaintext never leaves the request handler. |
| Self-elevation at signup | The register schema is `.strict()` — a body containing `role` is **rejected with 400**, not silently ignored. The insert names columns explicitly and hard-codes `VIEWER`. |
| Client-trusted role fields | Profile update is `.strict()` too. Role can only change through `PATCH /api/users/:id/role`, which requires `user:update:role`. |
| Session storage | JWT in an `httpOnly`, `secure`, `sameSite` cookie. Nothing in `localStorage`, so XSS cannot exfiltrate a session. |
| Session revocation | Refresh tokens are opaque, stored **hashed** in a `Session` table, and rotated on every refresh (a replayed token is already revoked). Logout revokes the row server-side. Role change, deactivation and password change revoke *all* sessions and bump `tokenVersion`, killing outstanding access tokens too. |
| Zero-admin lockout | `assertLastAdminSafe()` blocks demoting, deactivating or deleting the last active admin, and blocks admins from changing their own role or status at all. |
| Input validation | Zod on body, query and params for every route — including the role-change payload. Sort columns are an allow-list enum, so a column name never reaches the ORM from user input. |
| Injection | All access through Prisma's parameterised query builder. No string-concatenated SQL anywhere. React escapes rendered output by default; no `dangerouslySetInnerHTML` in the codebase. |
| CSRF | Two independent layers on top of `sameSite` cookies: an **Origin allow-list** and a **double-submit token**. Both apply to every browser request. A caller that sends no `Origin` or `Referer` — curl, Postman, another server — skips the token check only, because CSRF is an attack on a browser's *ambient* authority and a direct client has no ambient cookie to abuse. It must still authenticate, and every role check still applies. This is what lets a reviewer reproduce the permission boundary from a terminal and get a **role** 403 rather than a CSRF 403. |
| Headers | `helmet` with CSP, `no-referrer`, and `frameAncestors: none`. `x-powered-by` removed. |
| XSS | Defence in depth: React escapes every rendered value and the codebase contains no `dangerouslySetInnerHTML`; the API only ever answers `application/json` with `nosniff`; the CSP forbids inline script; and markup is stripped from display names before storage (`lib/sanitize.js`). |
| Malformed input | A body the client got wrong answers **400 `MALFORMED_JSON`** or **413 `PAYLOAD_TOO_LARGE`**, never a 500 — a client mistake should not look like a server fault or bury a real one in the logs. |
| Rate limiting | Login 10 / 15 min (successful attempts not counted), registration 5 / hour, global 300 / min. |
| Secrets | Zero secrets in source. `env.js` validates every variable at boot and **exits** if one is missing or a JWT secret is under 32 characters. `.env` is git-ignored; `.env.example` lists names only. |
| 404 vs 403 | 401 = we don't know you. 403 = we know you and you're not allowed. 404 = you're not allowed to learn whether it exists. |

---

## Proving it works

Three layers, each answering a different question.

```bash
cd server
npm run test:unit      # 19 tests — is the decision function itself correct?
npm test               # 71 tests — does the real HTTP pipeline enforce it?
npm run verify:rbac    # 36 checks — does the running deployment enforce it?
```

**`npm run test:unit`** exercises `permissions.js` and `authorize.js` in
isolation: deny-by-default for unknown roles and unknown permissions, the strict
nesting of Viewer ⊂ Editor ⊂ Admin, and the fact that the matrix the UI renders
is byte-for-byte the matrix the server enforces.

**`npm test`** boots the actual Express application on an ephemeral port and
drives it over real HTTP. Nothing in the request pipeline is stubbed — the same
helmet, CORS, rate limiting, CSRF, `authenticate` and `authorize` middleware that
production runs handles every request. Only the storage underneath is swapped for
an in-memory driver (`DB_DRIVER=memory`), so the suite proves the 403s without
needing a database. It needs no setup at all:

```bash
cd server && npm install && npm test
```

**`npm run verify:rbac`** is the one that answers the assignment's actual
question, because it never touches the UI and runs against a live instance:

```bash
npm run verify:rbac                                          # local
API_URL=https://your-api.onrender.com npm run verify:rbac    # deployed
```

Between them they assert, among much else:

- Unauthenticated calls to `/api/users` → **401**
- Registering with `role: "ADMIN"` in the body → **400**, and no account is created
- Editor calling `GET /api/users` → **403**
- Editor calling `PATCH /api/users/:id/role` → **403**
- Editor calling `DELETE /api/users/:id` → **403**
- Viewer calling `POST /api/documents` → **403**
- Anyone rewriting their own role via `PATCH /api/auth/me` → **400**, whole payload rejected
- `sortBy=passwordHash` → **400** (the column allow-list)
- No response anywhere carries `passwordHash` or `tokenVersion`
- The access token carries **no role claim** — role is read from the database every request
- Viewer reading another user's document → **404** (existence not leaked)
- Admin demoting or deactivating themselves → **409** (zero-admin guard)
- A deactivated user's *existing* session → refused on the next request
- A demoted user's *existing* session → refused on the next request
- A replayed refresh token → **401**
- Eleven failed logins → **429**

### 403 vs 404, deliberately

Two different refusals, and the difference matters:

- A **Viewer** editing someone else's document gets **403**. The Viewer role holds
  no document-edit permission at all, so the refusal is about the role and reveals
  nothing — the answer is identical for an id that exists and one that does not.
- An **Editor** editing someone else's document gets **404**. An Editor *does*
  hold edit rights, just not on that row, so answering "forbidden" would confirm
  the row exists.

### By hand, with curl

No CSRF dance needed — a terminal is not a browser, so it hits the role check
directly:

```bash
API=http://localhost:4000

# Sign in as the Editor, keeping cookies
curl -s -c editor.txt -X POST "$API/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"editor@rolegate.dev","password":"EditorPass123!"}'

# Hit an admin-only endpoint with a perfectly valid Editor session
curl -i -b editor.txt "$API/api/users"
# → HTTP/1.1 403 Forbidden
#   {"error":{"code":"FORBIDDEN","message":"The EDITOR role cannot perform this action."}}

# Try to promote yourself
curl -i -b editor.txt -X PATCH "$API/api/users/<any-id>/role" \
  -H 'Content-Type: application/json' -d '{"role":"ADMIN"}'
# → HTTP/1.1 403 Forbidden
```

---

## Architecture

```
rolegate/
├── server/                         Node + Express + Prisma + PostgreSQL
│   ├── prisma/
│   │   ├── schema.prisma           User, Session, Document, AuditLog
│   │   └── seed.js                 3 demo accounts + 12 filler users
│   ├── scripts/
│   │   ├── test-rbac-unit.mjs      19 unit tests on the decision layer
│   │   └── verify-rbac.mjs         36-check escalation harness, live API
│   ├── tests/                      71 integration tests over real HTTP
│   │   ├── rbac.test.js            the permission boundaries themselves
│   │   ├── auth.test.js            registration, sessions, rotation
│   │   ├── admin.test.js           role/status changes, pagination, audit
│   │   ├── security.test.js        headers, CSRF, origin, injection
│   │   └── rate-limit.test.js      brute-force brake (own process)
│   └── src/
│       ├── rbac/permissions.js     ← the permission matrix (single source of truth)
│       ├── middleware/
│       │   ├── authenticate.js     who you are   (DB-verified, every request)
│       │   ├── authorize.js        what you may do (the shared layer)
│       │   ├── validate.js         Zod on body/query/params
│       │   ├── csrf.js             double-submit + origin allow-list
│       │   ├── rateLimit.js
│       │   └── errorHandler.js
│       ├── routes/                 declare permissions, no logic
│       ├── controllers/            HTTP in, HTTP out
│       ├── services/               business rules, ownership, transactions
│       ├── schemas/                Zod contracts
│       ├── lib/
│       │   ├── tokens.js           JWT + opaque refresh tokens
│       │   ├── password.js         bcrypt, cost 12
│       │   ├── sanitize.js         strips markup from display names
│       │   ├── demo-seed.js        one workforce definition, two callers
│       │   ├── memory-db.js        test/demo driver (never production)
│       │   └── prisma.js           the one database handle
│       └── config/env.js           validated env, fails fast
└── client/                         React 18 + Vite + Tailwind + React Router
    └── src/
        ├── context/AuthContext.jsx three-state session, no protected-content flash
        ├── components/
        │   ├── ProtectedRoute.jsx  UX guard (not security)
        │   └── PermissionMatrix.jsx renders the server's own matrix
        └── pages/
```

Request path: `route → authenticate → authorize → validate → controller →
service → Prisma`. Controllers never touch Prisma; services never touch `req`.

### Query notes

- The directory endpoint paginates with `skip`/`take` and counts in the **same
  transaction**, so the total always matches the page.
- Document counts come from a `_count` aggregate on the same query — listing 100
  users fires 2 queries, not 101.
- Sort columns come from a Zod enum allow-list.
- Role and status changes are **idempotent** and return the updated record, so
  the table updates without a reload.

---

## Running it locally

### The thirty-second version

To click through RoleGate without provisioning anything:

```bash
cd server && npm install && npm run dev:memory   # API on :4000, seeded
cd ../client && npm install && npm run dev       # app on :5173
```

`dev:memory` runs the identical application against an in-process data store that
is seeded at boot and forgotten on exit. Every middleware, guard and role check is
the same code production runs — only storage differs. It also mints throwaway JWT
secrets, so there is nothing to configure and nothing secret to commit. It is a
reviewer convenience and a test fixture; `DB_DRIVER` defaults to `postgres` and no
deployment config sets it to anything else.

### The real version

**Prerequisites:** Node 20+, and any PostgreSQL (local, Neon, Supabase, Railway).

```bash
git clone https://github.com/<you>/rolegate.git
cd rolegate
npm run install:all

# 1. Configure the API
cp server/.env.example server/.env
#    Fill in DATABASE_URL, then generate two secrets:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 2. Create the schema and seed the demo accounts
cd server
npx prisma migrate dev --name init
npm run db:seed
cd ..

# 3. Two terminals
npm run dev:server   # http://localhost:4000
npm run dev:client   # http://localhost:5173
```

In development Vite proxies `/api` to the server, so both share an origin and the
cookies stay `sameSite=lax`. Nothing extra to configure.

### Environment variables (names only)

**`server/.env`**

| Name | Purpose |
|---|---|
| `NODE_ENV` | `development` / `production` |
| `PORT` | API port, default 4000 |
| `DB_DRIVER` | `postgres` (default) or `memory` for the zero-setup demo |
| `DATABASE_URL` | PostgreSQL connection string — required unless `DB_DRIVER=memory` |
| `JWT_ACCESS_SECRET` | Access-token signing key, min 32 chars |
| `JWT_REFRESH_SECRET` | Refresh-token signing key, min 32 chars |
| `ACCESS_TOKEN_TTL` | Default `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | Default `7` |
| `CLIENT_ORIGINS` | Comma-separated allowed browser origins |
| `CROSS_SITE_COOKIES` | `true` when API and app are on different domains |
| `COOKIE_DOMAIN` | Optional shared parent domain |
| `TRUST_PROXY` | `true` behind Render/Railway, for real client IPs |
| `SEED_*_EMAIL` / `SEED_*_PASSWORD` | Demo account credentials (6 vars) |

**`client/.env`**

| Name | Purpose |
|---|---|
| `VITE_API_URL` | Deployed API origin. Empty in dev — the proxy handles it. |

---

## Deploying

**API → Render** (blueprint included as `render.yaml`)

1. New Blueprint from the repo; Render provisions Postgres and generates both JWT
   secrets.
2. Set `CLIENT_ORIGINS` to your frontend origin, and the six `SEED_*` variables.
3. Build: `npm install && npx prisma generate && npx prisma migrate deploy`
4. Start: `npm start` · Health check: `/api/health`
5. Seed once from the Render shell: `npm run db:seed`

**App → Vercel or Netlify**

- Root directory `client`, build `npm run build`, output `dist`.
- Set `VITE_API_URL` to the Render URL.
- SPA rewrites are already configured (`vercel.json`, `netlify.toml`, `public/_redirects`).

**Cross-site cookies.** Different domains means `sameSite=none; secure` is
required, which is why `CROSS_SITE_COOKIES=true` exists. If sessions do not stick
in production, that flag and `CLIENT_ORIGINS` are the two things to check.

---

## Deviations from the recommended stack

None of substance. The spec's default was React + Express + PostgreSQL + Prisma +
JWT-in-httpOnly-cookies, and that is what this is. Two additions worth naming:

- **`bcryptjs` instead of the native `bcrypt` binding.** Same algorithm and the
  same cost factor of 12; the pure-JS implementation avoids a native build step
  on deploy targets that lack a compiler. The spec asks for "bcrypt or argon2" —
  this is bcrypt.
- **Vite instead of Create React App** for the React build — faster, and CRA is
  no longer maintained.
- **A `Document` resource** that the spec did not ask for. It exists because
  §4.4 requires demonstrating layered ownership checks ("a Viewer can only ever
  act on their own resources"), and user records alone cannot show that — there
  needed to be a resource with an owner that is not the user themselves.
- **An in-memory data driver** alongside Prisma, used by the test suite and the
  zero-setup demo. It is worth being explicit about the tradeoff: it means the
  71 integration tests prove the *authorization* layer end to end without proving
  the *SQL*. Prisma's query construction is what the `verify:rbac` harness covers,
  running against real PostgreSQL. Production reads `DB_DRIVER=postgres`, which is
  the default, and neither `render.yaml` nor any other deployment config sets it
  otherwise.

---

## Tradeoffs, and what I would do next

Everything role-sensitive re-reads the user row from Postgres on every request.
That is one extra query per call, and it is the deliberate cost of making a
demotion take effect immediately rather than whenever a 15-minute JWT happens to
expire. At real scale I would cache the row in Redis keyed by user id and
invalidate on write, keeping the guarantee without the query.

Roles are a fixed enum rather than a `roles` table with attached permissions.
Three roles do not justify the join, and the enum means Postgres itself rejects
an invalid value. If the org ever needed per-team roles or custom permission
sets, this is the piece I would migrate first — `permissions.js` is deliberately
the only file that would have to change shape.

The zero-admin guard is belt-and-braces, and worth being honest about: because an
admin can never act on their own account (409), and any *other* admin acting on an
admin means at least two exist, the counting check in `assertLastAdminSafe()` is
currently unreachable in normal operation. It stays because the self-guard is the
thing most likely to be relaxed by a future feature — "let admins deactivate
themselves once a successor is named" — and the counting check is what would keep
the invariant true if that happened.

The test suite proves the authorization layer over real HTTP but against an
in-memory store, so it does not exercise Prisma's SQL. `verify:rbac` covers that
gap against a live PostgreSQL instance. A CI job running both — the fast suite on
every push, the harness against a throwaway database on every merge — is the next
thing I would add.

The audit log records who changed what, but not denied attempts; wiring
`ACCESS_DENIED` into the error handler would turn it into a real intrusion signal.
I would also add refresh-token reuse detection — right now a replayed token is
simply rejected, where it should revoke the whole session family, since reuse
means the token leaked. Beyond that: 2FA for admins, an email-confirmation step
on registration, and Playwright coverage of the UI guards to sit alongside the
API-level harness that already exists.
