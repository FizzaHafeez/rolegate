import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import { RoleChip, StatusChip } from '../components/Chips.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { ROLE_META, formatDate, formatDateTime } from '../lib/roles.js';

const COLUMNS = [
  { key: 'name', label: 'Person', sortable: true },
  { key: 'role', label: 'Role', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'lastLoginAt', label: 'Last seen', sortable: true },
  { key: 'createdAt', label: 'Joined', sortable: true },
];

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [query, setQuery] = useState({
    page: 1, pageSize: 10, search: '', role: '', status: '', sortBy: 'createdAt', sortDir: 'desc',
  });
  const [searchDraft, setSearchDraft] = useState('');
  const [result, setResult] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [managing, setManaging] = useState(null);
  const requestId = useRef(0);

  // Debounce so typing does not fire a query per keystroke.
  useEffect(() => {
    const timer = setTimeout(
      () => setQuery((q) => (q.search === searchDraft ? q : { ...q, search: searchDraft, page: 1 })),
      300,
    );
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params = Object.fromEntries(
        Object.entries(query).filter(([, value]) => value !== '' && value !== undefined),
      );
      const [page, summary] = await Promise.all([api.listUsers(params), api.userStats()]);
      if (id !== requestId.current) return;
      setResult(page);
      setStats(summary);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof ApiError ? err.message : 'Could not load the directory.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const toggleSort = (key) =>
    setQuery((q) => ({
      ...q,
      sortBy: key,
      sortDir: q.sortBy === key && q.sortDir === 'asc' ? 'desc' : 'asc',
      page: 1,
    }));

  const applyChange = async (action, successMessage) => {
    try {
      const { user } = await action();
      setResult((current) =>
        current
          ? { ...current, data: current.data.map((row) => (row.id === user.id ? { ...row, ...user } : row)) }
          : current,
      );
      setManaging((current) => (current && current.id === user.id ? { ...current, ...user } : current));
      toast.succeed(successMessage);
      api.userStats().then(setStats).catch(() => null);
      return true;
    } catch (err) {
      toast.fail(err instanceof ApiError ? err.message : 'That change did not go through.');
      return false;
    }
  };

  const removeUser = async (target) => {
    if (!window.confirm(`Delete ${target.name}? This cannot be undone.`)) return;
    try {
      await api.deleteUser(target.id);
      toast.succeed(`${target.name} deleted.`);
      setManaging(null);
      load();
    } catch (err) {
      toast.fail(err instanceof ApiError ? err.message : 'Could not delete that account.');
    }
  };

  const roleCounts = useMemo(() => stats?.byRole ?? {}, [stats]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Workforce</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Directory</h1>
          <p className="mt-1 text-[0.95rem] text-slate2">
            Everyone with an account, and what they can reach.
          </p>
        </div>
        <dl className="flex gap-5">
          {Object.entries(ROLE_META).map(([role, meta]) => (
            <div key={role} className="text-right">
              <dt className="font-mono text-micro uppercase tracking-[0.12em]" style={{ color: meta.color }}>
                {meta.code}
              </dt>
              <dd className="font-display text-2xl font-semibold tabular-nums">
                {roleCounts[role] ?? 0}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="panel">
        <div className="flex flex-wrap gap-3 p-4 border-b border-line">
          <div className="flex-1 min-w-[220px]">
            <label className="sr-only" htmlFor="user-search">Search by name or email</label>
            <input
              id="user-search"
              type="search"
              placeholder="Search name or email"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              className="field-input"
            />
          </div>
          <select
            aria-label="Filter by role"
            className="field-input w-auto"
            value={query.role}
            onChange={(event) => setQuery((q) => ({ ...q, role: event.target.value, page: 1 }))}
          >
            <option value="">All roles</option>
            {Object.entries(ROLE_META).map(([role, meta]) => (
              <option key={role} value={role}>{meta.label}</option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            className="field-input w-auto"
            value={query.status}
            onChange={(event) => setQuery((q) => ({ ...q, status: event.target.value, page: 1 }))}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>

        {error && (
          <p className="px-4 py-6 text-[0.9rem] text-danger" role="alert">{error}</p>
        )}

        {!error && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line">
                  {COLUMNS.map((column) => (
                    <th key={column.key} scope="col" className="table-head py-3 px-4">
                      {column.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(column.key)}
                          className="inline-flex items-center gap-1 hover:text-ink"
                          aria-sort={
                            query.sortBy === column.key
                              ? query.sortDir === 'asc' ? 'ascending' : 'descending'
                              : 'none'
                          }
                        >
                          {column.label}
                          <span aria-hidden="true" className="text-[0.6rem]">
                            {query.sortBy === column.key ? (query.sortDir === 'asc' ? '▲' : '▼') : '·'}
                          </span>
                        </button>
                      ) : column.label}
                    </th>
                  ))}
                  <th scope="col" className="table-head py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody>
                {loading && !result && (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-line/70">
                      <td colSpan={6} className="px-4 py-4">
                        <div className="h-4 rounded bg-line/60 animate-pulse" />
                      </td>
                    </tr>
                  ))
                )}

                {result?.data.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-14 text-center">
                      <p className="font-display text-lg font-semibold">Nobody matches that</p>
                      <p className="mt-1 text-[0.9rem] text-slate2">
                        Clear the search or pick a different role filter.
                      </p>
                    </td>
                  </tr>
                )}

                {result?.data.map((row) => {
                  const isSelf = row.id === currentUser.id;
                  return (
                    <tr
                      key={row.id}
                      className={`border-b border-line/70 last:border-0 hover:bg-paper/70 ${
                        row.status === 'INACTIVE' ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className="h-8 w-[3px] rounded-sm shrink-0"
                            style={{ backgroundColor: ROLE_META[row.role]?.color }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[0.92rem] truncate">
                              {row.name}
                              {isSelf && (
                                <span className="ml-2 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-slate2">
                                  you
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-[0.75rem] text-slate2 truncate">{row.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3"><RoleChip role={row.role} /></td>
                      <td className="px-4 py-3"><StatusChip status={row.status} /></td>
                      <td className="px-4 py-3 font-mono text-[0.78rem] text-slate2">
                        {formatDateTime(row.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[0.78rem] text-slate2">
                        {formatDate(row.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => setManaging(row)}
                          disabled={isSelf}
                          title={isSelf ? 'Another admin has to change your account' : undefined}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          pagination={result?.pagination}
          label="people"
          onChange={(page) => setQuery((q) => ({ ...q, page }))}
        />
      </div>

      <RoleManagerModal
        target={managing}
        onClose={() => setManaging(null)}
        onChangeRole={(role) =>
          applyChange(
            () => api.changeRole(managing.id, role),
            `${managing.name} is now ${ROLE_META[role].label}. Their existing sessions were ended.`,
          )
        }
        onChangeStatus={(status) =>
          applyChange(
            () => api.changeStatus(managing.id, status),
            status === 'ACTIVE'
              ? `${managing.name} can sign in again.`
              : `${managing.name} is deactivated and signed out everywhere.`,
          )
        }
        onDelete={() => removeUser(managing)}
      />
    </div>
  );
}

function RoleManagerModal({ target, onClose, onChangeRole, onChangeStatus, onDelete }) {
  const [pending, setPending] = useState(null);
  if (!target) return null;

  const run = async (fn, key) => {
    setPending(key);
    await fn();
    setPending(null);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={target.name}
      subtitle={target.email}
      footer={
        <>
          <button type="button" className="btn-danger btn-sm" onClick={onDelete}>
            Delete account
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>Done</button>
        </>
      }
    >
      <div className="space-y-6">
        <section>
          <p className="eyebrow">Role</p>
          <p className="mt-1 text-[0.88rem] text-slate2">
            Changing a role ends that person&apos;s open sessions immediately.
          </p>
          <div className="mt-3 grid gap-2">
            {Object.entries(ROLE_META).map(([role, meta]) => {
              const active = target.role === role;
              return (
                <button
                  key={role}
                  type="button"
                  disabled={active || pending === role}
                  onClick={() => run(() => onChangeRole(role), role)}
                  className={`flex items-start gap-3 rounded-md border px-3 py-3 text-left transition ${
                    active
                      ? 'border-ink bg-paper cursor-default'
                      : 'border-line hover:border-ink/40 hover:bg-paper/70'
                  }`}
                >
                  <span
                    className="mt-0.5 h-8 w-[3px] rounded-sm shrink-0"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-[0.92rem]">{meta.label}</span>
                      {active && (
                        <span className="font-mono text-[0.65rem] uppercase tracking-[0.1em] text-slate2">
                          current
                        </span>
                      )}
                    </span>
                    <span className="block text-[0.84rem] text-slate2">{meta.summary}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <p className="eyebrow">Account status</p>
          <div className="mt-2 flex items-center justify-between gap-4 rounded-md border border-line px-3 py-3">
            <div>
              <StatusChip status={target.status} />
              <p className="mt-1 text-[0.84rem] text-slate2">
                {target.status === 'ACTIVE'
                  ? 'Can sign in and use existing sessions.'
                  : 'Blocked from signing in, and existing sessions are dead.'}
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost btn-sm shrink-0"
              disabled={pending === 'status'}
              onClick={() =>
                run(
                  () => onChangeStatus(target.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'),
                  'status',
                )
              }
            >
              {target.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </section>
      </div>
    </Modal>
  );
}
