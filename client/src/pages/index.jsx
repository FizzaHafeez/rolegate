import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import { RoleChip, StatusChip } from '../components/Chips.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { PermissionMatrix } from '../components/PermissionMatrix.jsx';
import { Modal } from '../components/Modal.jsx';
import { ROLE_META, PERMISSION_LABELS, formatDateTime } from '../lib/roles.js';

/* ── Overview ─────────────────────────────────────────────────────────────── */

export function DashboardPage() {
  const { user, can } = useAuth();
  const [stats, setStats] = useState(null);
  const meta = ROLE_META[user.role] ?? {};

  useEffect(() => {
    if (!can('user:read:any')) return;
    api.userStats().then(setStats).catch(() => null);
  }, [can]);

  return (
    <div className="space-y-8">
      <header className="animate-gatein">
        <p className="eyebrow">Signed in</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
          {user.name.split(' ')[0]}, you are a {meta.label ?? user.role}
        </h1>
        <p className="mt-2 max-w-2xl text-[0.98rem] text-slate2">{meta.summary}</p>
      </header>

      {can('user:read:any') && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="People" value={stats?.total} />
          {Object.entries(ROLE_META).map(([role, m]) => (
            <StatCard key={role} label={m.label} value={stats?.byRole?.[role]} accent={m.color} />
          ))}
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="panel overflow-hidden">
          <div className="px-4 pt-4 pb-3 border-b border-line">
            <p className="eyebrow">Your column is lit</p>
            <h2 className="mt-1 font-display text-lg font-semibold tracking-tight">
              What your role can reach
            </h2>
          </div>
          <PermissionMatrix highlightRole={user.role} />
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <p className="eyebrow">Your grants</p>
            <ul className="mt-3 space-y-1.5">
              {(user.permissions ?? []).map((permission) => (
                <li key={permission} className="flex items-start gap-2 text-[0.88rem]">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  {PERMISSION_LABELS[permission] ?? permission}
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-5">
            <p className="eyebrow">Try to break it</p>
            <p className="mt-2 text-[0.88rem] text-slate2">
              Call an admin endpoint directly with this session. The UI is not in the
              way, and the answer is still 403.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-md bg-ink px-3 py-3 font-mono text-[0.72rem] leading-relaxed text-white/90">
{`curl -i -X PATCH \\
  $API/api/users/<id>/role \\
  -H 'Content-Type: application/json' \\
  -b 'rg_access=<your cookie>' \\
  -d '{"role":"ADMIN"}'`}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}

function StatCard({ label, value, accent = '#101521' }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2">
        <span className="h-3 w-[3px] rounded-sm" style={{ backgroundColor: accent }} aria-hidden="true" />
        <p className="eyebrow">{label}</p>
      </div>
      <p className="mt-2 font-display text-3xl font-bold tabular-nums">
        {value ?? <span className="inline-block h-7 w-10 rounded bg-line/60 animate-pulse align-middle" />}
      </p>
    </div>
  );
}

/* ── Documents (ownership layer) ──────────────────────────────────────────── */

export function DocumentsPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [composing, setComposing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setResult(await api.listDocuments({ page, pageSize: 10, ...(search ? { search } : {}) }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load documents.');
    }
  }, [page, search]);

  useEffect(() => { load(); }, [load]);

  const remove = async (doc) => {
    try {
      await api.deleteDocument(doc.id);
      toast.succeed('Document deleted.');
      load();
    } catch (err) {
      toast.fail(err instanceof ApiError ? err.message : 'Could not delete that.');
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{result?.scope === 'own' ? 'Scoped to you' : 'Workspace'}</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Documents</h1>
          <p className="mt-1 text-[0.95rem] text-slate2">
            {can('document:read:any')
              ? 'Everything in the workspace. You can only edit what you own.'
              : 'Only your own records. The query itself is narrowed before it runs.'}
          </p>
        </div>
        {can('document:create') && (
          <button type="button" className="btn-primary" onClick={() => setComposing(true)}>
            New document
          </button>
        )}
      </header>

      <div className="panel">
        <div className="p-4 border-b border-line">
          <label className="sr-only" htmlFor="doc-search">Search documents</label>
          <input
            id="doc-search"
            type="search"
            className="field-input"
            placeholder="Search titles and content"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          />
        </div>

        {error && <p className="px-4 py-6 text-[0.9rem] text-danger" role="alert">{error}</p>}

        {result?.data.length === 0 && !error && (
          <div className="px-4 py-14 text-center">
            <p className="font-display text-lg font-semibold">Nothing here yet</p>
            <p className="mt-1 text-[0.9rem] text-slate2">
              {can('document:create')
                ? 'Create the first one.'
                : 'Documents you own will appear here.'}
            </p>
          </div>
        )}

        <ul>
          {result?.data.map((doc) => {
            const mine = doc.owner.id === user.id;
            const editable = mine ? can('document:update:own') : can('document:update:any');
            return (
              <li key={doc.id} className="border-b border-line/70 last:border-0 px-4 py-4 hover:bg-paper/60">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{doc.title}</p>
                    <p className="mt-0.5 text-[0.88rem] text-slate2 line-clamp-2">{doc.body}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[0.72rem] text-slate2">
                      <RoleChip role={doc.owner.role} size="sm" />
                      {mine ? 'you' : doc.owner.name}
                      <span aria-hidden="true">·</span>
                      {formatDateTime(doc.updatedAt)}
                    </p>
                  </div>
                  {editable && (
                    <button type="button" className="btn-danger btn-sm" onClick={() => remove(doc)}>
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <Pagination pagination={result?.pagination} label="documents" onChange={setPage} />
      </div>

      <ComposeModal
        open={composing}
        onClose={() => setComposing(false)}
        onCreated={() => { setComposing(false); toast.succeed('Document created.'); load(); }}
      />
    </div>
  );
}

function ComposeModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState({ title: '', body: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      await api.createDocument(form);
      setForm({ title: '', body: '' });
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        if (Object.keys(err.fieldErrors()).length === 0) toast.fail(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New document"
      subtitle="You are recorded as the owner from your session, not from this form."
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Creating…' : 'Create document'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="field-label" htmlFor="doc-title">Title</label>
          <input
            id="doc-title"
            className="field-input"
            value={form.title}
            aria-invalid={errors.title ? 'true' : undefined}
            onChange={(event) => setForm((f) => ({ ...f, title: event.target.value }))}
          />
          {errors.title && <p className="mt-1.5 text-[0.82rem] text-danger">{errors.title}</p>}
        </div>
        <div>
          <label className="field-label" htmlFor="doc-body">Content</label>
          <textarea
            id="doc-body"
            rows={5}
            className="field-input resize-y"
            value={form.body}
            aria-invalid={errors.body ? 'true' : undefined}
            onChange={(event) => setForm((f) => ({ ...f, body: event.target.value }))}
          />
          {errors.body && <p className="mt-1.5 text-[0.82rem] text-danger">{errors.body}</p>}
        </div>
      </div>
    </Modal>
  );
}

/* ── Profile ──────────────────────────────────────────────────────────────── */

export function ProfilePage() {
  const { user, refresh, logout } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ name: user.name, email: user.email });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwErrors, setPwErrors] = useState({});

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api.updateProfile(form);
      await refresh();
      toast.succeed('Profile updated.');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        if (Object.keys(err.fieldErrors()).length === 0) toast.fail(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPwErrors({});
    try {
      await api.changePassword(pw);
      toast.succeed('Password changed. Sign in again.');
      await logout();
    } catch (err) {
      if (err instanceof ApiError) {
        setPwErrors(err.fieldErrors());
        if (Object.keys(err.fieldErrors()).length === 0) toast.fail(err.message);
      }
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <header>
        <p className="eyebrow">Your account</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">{user.name}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <RoleChip role={user.role} />
          <StatusChip status={user.status} />
        </div>
      </header>

      <div className="panel p-5">
        <p className="eyebrow">Details</p>
        <p className="mt-1 text-[0.88rem] text-slate2">
          Role and status are not on this form on purpose — the endpoint behind it
          rejects a request that includes them.
        </p>
        <form onSubmit={save} className="mt-4 space-y-4" noValidate>
          <div>
            <label className="field-label" htmlFor="profile-name">Name</label>
            <input
              id="profile-name"
              className="field-input"
              value={form.name}
              aria-invalid={errors.name ? 'true' : undefined}
              onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))}
            />
            {errors.name && <p className="mt-1.5 text-[0.82rem] text-danger">{errors.name}</p>}
          </div>
          <div>
            <label className="field-label" htmlFor="profile-email">Email</label>
            <input
              id="profile-email"
              type="email"
              className="field-input"
              value={form.email}
              aria-invalid={errors.email ? 'true' : undefined}
              onChange={(event) => setForm((f) => ({ ...f, email: event.target.value }))}
            />
            {errors.email && <p className="mt-1.5 text-[0.82rem] text-danger">{errors.email}</p>}
          </div>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>

      <div className="panel p-5">
        <p className="eyebrow">Password</p>
        <p className="mt-1 text-[0.88rem] text-slate2">
          Changing it signs you out of every device, including this one.
        </p>
        <form onSubmit={changePassword} className="mt-4 space-y-4" noValidate>
          <div>
            <label className="field-label" htmlFor="pw-current">Current password</label>
            <input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              className="field-input"
              value={pw.currentPassword}
              onChange={(event) => setPw((p) => ({ ...p, currentPassword: event.target.value }))}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="pw-new">New password</label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              className="field-input"
              value={pw.newPassword}
              aria-invalid={pwErrors.newPassword ? 'true' : undefined}
              onChange={(event) => setPw((p) => ({ ...p, newPassword: event.target.value }))}
            />
            {pwErrors.newPassword && (
              <p className="mt-1.5 text-[0.82rem] text-danger">{pwErrors.newPassword}</p>
            )}
          </div>
          <button type="submit" className="btn-ghost">Change password</button>
        </form>
      </div>
    </div>
  );
}

/* ── Audit trail ──────────────────────────────────────────────────────────── */

const ACTION_LABELS = {
  USER_REGISTERED: 'registered',
  USER_LOGIN: 'signed in',
  USER_LOGOUT: 'signed out',
  ROLE_CHANGED: 'changed a role',
  STATUS_CHANGED: 'changed account status',
  USER_DELETED: 'deleted an account',
  ACCESS_DENIED: 'was denied access',
};

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);

  useEffect(() => {
    api.auditLog({ page, pageSize: 20 }).then(setResult).catch(() => null);
  }, [page]);

  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow">History</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Audit trail</h1>
        <p className="mt-1 text-[0.95rem] text-slate2">
          Who changed what, and when. Written inside the same transaction as the change.
        </p>
      </header>

      <div className="panel">
        <ul>
          {result?.data.map((entry) => (
            <li key={entry.id} className="border-b border-line/70 last:border-0 px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-medium text-[0.9rem]">{entry.actor?.name ?? 'Someone'}</span>
                <span className="text-[0.9rem] text-slate2">{ACTION_LABELS[entry.action] ?? entry.action}</span>
                {entry.target && entry.target.id !== entry.actor?.id && (
                  <span className="font-medium text-[0.9rem]">{entry.target.name}</span>
                )}
                {entry.detail?.from && (
                  <span className="font-mono text-[0.72rem] text-slate2">
                    {entry.detail.from} → {entry.detail.to}
                  </span>
                )}
                <span className="ml-auto font-mono text-[0.72rem] text-slate2">
                  {formatDateTime(entry.createdAt)}
                </span>
              </div>
            </li>
          ))}
          {result?.data.length === 0 && (
            <li className="px-4 py-14 text-center text-[0.9rem] text-slate2">
              Nothing recorded yet.
            </li>
          )}
        </ul>
        <Pagination pagination={result?.pagination} label="events" onChange={setPage} />
      </div>
    </div>
  );
}

/* ── Denied / not found ───────────────────────────────────────────────────── */

export function NoAccessPage() {
  const location = useLocation();
  const { user } = useAuth();
  const attempted = location.state?.attempted;

  return (
    <div className="max-w-xl">
      <p className="eyebrow">403</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">
        That page needs a different role
      </h1>
      <p className="mt-3 text-[0.98rem] text-slate2">
        You are signed in as {ROLE_META[user?.role]?.label ?? user?.role}
        {attempted && <> and asked for <code className="font-mono text-[0.85rem]">{attempted}</code></>}.
        The API would refuse the data behind it too, so there is nothing to see here
        either way. An admin can change your role.
      </p>
      <Link to="/dashboard" className="btn-primary mt-6">Back to overview</Link>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="max-w-xl">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">No page here</h1>
      <p className="mt-3 text-[0.98rem] text-slate2">
        The address does not match anything in RoleGate.
      </p>
      <Link to="/dashboard" className="btn-primary mt-6">Back to overview</Link>
    </div>
  );
}
