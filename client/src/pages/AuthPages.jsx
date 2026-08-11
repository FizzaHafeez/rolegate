import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ApiError } from '../lib/api.js';
import { PermissionMatrix } from '../components/PermissionMatrix.jsx';
import { ROLE_META } from '../lib/roles.js';

/** Shared two-column frame: the form on the left, the matrix on the right. */
function GateLayout({ eyebrow, heading, lede, children, footer }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col justify-center px-6 sm:px-10 lg:px-16 py-12">
        <div className="w-full max-w-md mx-auto animate-gatein">
          <div className="flex items-center gap-3 mb-10">
            <span className="h-6 w-[3px] rounded-sm bg-ink" aria-hidden="true" />
            <span className="font-display text-lg font-bold tracking-tight">RoleGate</span>
          </div>

          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-2 font-display text-[2rem] leading-[1.1] font-bold tracking-tight">
            {heading}
          </h1>
          <p className="mt-3 text-[0.95rem] text-slate2">{lede}</p>

          <div className="mt-8">{children}</div>
          <div className="mt-6 text-[0.9rem] text-slate2">{footer}</div>
        </div>
      </div>

      <aside className="hidden lg:flex flex-col justify-center bg-white border-l border-line px-12 py-12">
        <p className="eyebrow">What each role can do</p>
        <h2 className="mt-2 font-display text-xl font-semibold tracking-tight">
          The matrix the server enforces
        </h2>
        <p className="mt-2 text-[0.9rem] text-slate2 max-w-md">
          This table is served by the API from the same constants its authorization
          middleware reads. Hiding a button changes nothing here.
        </p>
        <div className="mt-6 panel overflow-hidden">
          <PermissionMatrix compact />
        </div>
        <dl className="mt-6 grid gap-3">
          {Object.entries(ROLE_META).map(([role, meta]) => (
            <div key={role} className="flex gap-3">
              <span
                className="mt-1 h-3 w-[3px] rounded-sm shrink-0"
                style={{ backgroundColor: meta.color }}
                aria-hidden="true"
              />
              <div>
                <dt className="font-mono text-micro uppercase tracking-[0.12em]" style={{ color: meta.color }}>
                  {meta.code} · {meta.label}
                </dt>
                <dd className="text-[0.85rem] text-slate2">{meta.summary}</dd>
              </div>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}

function Field({ label, name, type = 'text', value, onChange, error, hint, autoComplete }) {
  return (
    <div>
      <label className="field-label" htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${name}-error` : hint ? `${name}-hint` : undefined}
        className="field-input"
      />
      {error ? (
        <p id={`${name}-error`} className="mt-1.5 text-[0.82rem] text-danger">{error}</p>
      ) : hint ? (
        <p id={`${name}-hint`} className="mt-1.5 text-[0.82rem] text-slate2">{hint}</p>
      ) : null}
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await login(form);
      navigate(location.state?.from ?? '/dashboard', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors());
        setMessage(error.message);
      } else {
        setMessage('Could not reach the server. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <GateLayout
      eyebrow="Sign in"
      heading="Open the gate"
      lede="Your role decides what loads next. The server decides your role."
      footer={
        <>
          No account yet? <Link to="/register" className="underline underline-offset-4 hover:text-ink">Create one</Link>
          {' '}— new accounts start as Viewer.
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && (
          <div className="rounded-md border border-danger/25 bg-danger/5 px-3 py-2.5 text-[0.88rem] text-danger" role="alert">
            {message}
          </div>
        )}
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email}
          onChange={(email) => setForm((f) => ({ ...f, email }))}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          error={errors.password}
          onChange={(password) => setForm((f) => ({ ...f, password }))}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? 'Checking…' : 'Sign in'}
        </button>
      </form>

      <div className="mt-8 panel p-4">
        <p className="eyebrow">Demo accounts</p>
        <ul className="mt-2 space-y-1.5 font-mono text-[0.78rem]">
          {[
            ['ADM', 'admin@rolegate.dev', 'AdminPass123!'],
            ['EDT', 'editor@rolegate.dev', 'EditorPass123!'],
            ['VWR', 'viewer@rolegate.dev', 'ViewerPass123!'],
          ].map(([code, email, password]) => (
            <li key={email} className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-ghost btn-sm font-mono"
                onClick={() => setForm({ email, password })}
              >
                {code}
              </button>
              <span className="text-slate2">{email}</span>
              <span className="text-slate2/70">{password}</span>
            </li>
          ))}
        </ul>
      </div>
    </GateLayout>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await register(form);
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors());
        setMessage(error.message);
      } else {
        setMessage('Could not reach the server. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <GateLayout
      eyebrow="Create account"
      heading="Start at Viewer"
      lede="Every new account gets the Viewer role. Only an admin can move you up — the signup form has no way to ask."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="underline underline-offset-4 hover:text-ink">Sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && (
          <div className="rounded-md border border-danger/25 bg-danger/5 px-3 py-2.5 text-[0.88rem] text-danger" role="alert">
            {message}
          </div>
        )}
        <Field
          label="Name"
          name="name"
          autoComplete="name"
          value={form.name}
          error={errors.name}
          onChange={(name) => setForm((f) => ({ ...f, name }))}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email}
          onChange={(email) => setForm((f) => ({ ...f, email }))}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors.password}
          hint="At least 10 characters, with an uppercase letter and a number."
          onChange={(password) => setForm((f) => ({ ...f, password }))}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </form>
    </GateLayout>
  );
}
