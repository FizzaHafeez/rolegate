# RoleGate — Submission

**Khizex Full-Stack Internship, Week 6**

| | |
|---|---|
| Live app | `https://rolegate-j6qm.vercel.app` |
| Live API | `https://rolegate-two.vercel.app/api/health` |
| Repository | `https://github.com/FizzaHafeez/rolegate` |

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@rolegate.dev` | `AdminPass123!` |
| Editor | `editor@rolegate.dev` | `EditorPass123!` |
| Viewer | `viewer@rolegate.dev` | `ViewerPass123!` |

Seeded from environment variables, not hardcoded. Sign in as the Editor and call
`GET /api/users` from Postman with that session — the answer is 403, and it comes
from the server, not a hidden button.

## Tradeoffs, and what I would improve with more time

Every role-sensitive request re-reads the user row from the database rather than
trusting the JWT's claims — the access token deliberately carries no role at all.
That costs one query per request, and it buys the thing the spec cares about most:
a demotion or deactivation takes effect on the user's *very next* request instead
of whenever a 15-minute token happens to expire. At scale I would cache that row
in Redis and invalidate on write.

Roles are a Postgres enum rather than a roles/permissions join table. Three roles
do not justify the join, and the enum means the database itself rejects an invalid
value; `permissions.js` is the single file that would change shape if the
organisation ever needed custom permission sets.

The 71 integration tests drive the real Express app over real HTTP — same
middleware, same guards — but against an in-memory store, so they prove the
authorization layer without exercising Prisma's SQL. The `verify:rbac` harness
covers that gap against a live PostgreSQL deployment. Running both in CI is the
next thing I would add.

The audit log records completed changes but not denied attempts; logging
`ACCESS_DENIED` would turn it into an intrusion signal. I would also add
refresh-token reuse detection: a replayed token is currently just rejected, where
it should revoke the entire session family, since reuse means the token leaked.
Beyond that — 2FA for admins, email confirmation at registration, and Playwright
coverage of the UI route guards.
