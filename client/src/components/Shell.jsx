import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { RoleChip } from './Chips.jsx';
import { useToast } from './Toast.jsx';
import { ROLE_META } from '../lib/roles.js';

const LINKS = [
  { to: '/dashboard', label: 'Overview' },
  { to: '/users', label: 'Directory', permission: 'user:read:any' },
  { to: '/documents', label: 'Documents' },
  { to: '/audit', label: 'Audit trail', permission: 'audit:read' },
  { to: '/profile', label: 'Your account' },
];

export function Shell() {
  const { user, can, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const signOut = async () => {
    await logout();
    toast.notify('Signed out.');
    navigate('/login', { replace: true });
  };

  const visible = LINKS.filter((link) => !link.permission || can(link.permission));

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 bg-paper/85 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className="h-6 w-[3px] rounded-sm"
                style={{ backgroundColor: ROLE_META[user?.role]?.color ?? '#101521' }}
                aria-hidden="true"
              />
              <span className="font-display text-lg font-bold tracking-tight">RoleGate</span>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex flex-col items-end leading-tight">
                <span className="text-[0.85rem] font-medium">{user?.name}</span>
                <span className="font-mono text-[0.7rem] text-slate2">{user?.email}</span>
              </div>
              <RoleChip role={user?.role} />
              <button type="button" onClick={signOut} className="btn-ghost btn-sm">
                Sign out
              </button>
            </div>
          </div>

          <nav className="flex gap-1 -mb-px overflow-x-auto" aria-label="Sections">
            {visible.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `whitespace-nowrap px-3 py-2.5 text-[0.88rem] border-b-2 transition ${
                    isActive
                      ? 'border-ink text-ink font-medium'
                      : 'border-transparent text-slate2 hover:text-ink'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-line py-5">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-wrap gap-x-6 gap-y-1 justify-between">
          <p className="font-mono text-micro uppercase tracking-[0.14em] text-slate2">
            Every action re-verified server-side
          </p>
          <p className="font-mono text-micro uppercase tracking-[0.14em] text-slate2">
            Signed in as {ROLE_META[user?.role]?.code ?? '—'}
          </p>
        </div>
      </footer>
    </div>
  );
}
