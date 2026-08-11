import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { ROLE_META, PERMISSION_LABELS } from '../lib/roles.js';

/**
 * The matrix is served by the API from the same constants the authorization
 * middleware reads, so what is drawn here is literally what is enforced. The
 * viewer's own column is lit; the rest are dimmed.
 */
export function PermissionMatrix({ highlightRole, compact = false }) {
  const [matrix, setMatrix] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    api
      .matrix()
      .then((data) => alive && setMatrix(data))
      .catch(() => alive && setError('Could not load the permission matrix.'));
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return <p className="text-[0.9rem] text-danger px-4 py-6">{error}</p>;
  }

  if (!matrix) {
    return (
      <div className="px-4 py-8 space-y-2" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-4 rounded bg-line/60 animate-pulse" style={{ width: `${90 - i * 12}%` }} />
        ))}
      </div>
    );
  }

  const rows = compact
    ? matrix.permissions.filter((p) => !p.startsWith('profile:'))
    : matrix.permissions;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="table-head py-3 pl-4 pr-6 w-[52%]">Capability</th>
            {matrix.roles.map((role) => {
              const meta = ROLE_META[role] ?? {};
              const lit = role === highlightRole;
              return (
                <th
                  key={role}
                  scope="col"
                  className={`table-head py-3 px-3 text-center ${lit ? 'text-ink' : ''}`}
                >
                  <span className="inline-flex flex-col items-center gap-1">
                    <span
                      className="h-[3px] w-8 rounded-sm origin-left animate-sweep"
                      style={{ backgroundColor: lit ? meta.color : '#DCE1EA' }}
                    />
                    {meta.code ?? role}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((permission) => (
            <tr key={permission} className="border-b border-line/70 last:border-0 hover:bg-paper/70">
              <th scope="row" className="py-2.5 pl-4 pr-6 font-normal text-[0.9rem]">
                {PERMISSION_LABELS[permission] ?? permission}
                <span className="ml-2 font-mono text-[0.68rem] text-slate2/70">{permission}</span>
              </th>
              {matrix.roles.map((role) => {
                const granted = matrix.grants[role][permission];
                const lit = role === highlightRole;
                return (
                  <td key={role} className="py-2.5 px-3 text-center">
                    <span className="sr-only">
                      {granted ? 'granted' : 'denied'} for {role}
                    </span>
                    {granted ? (
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-[2px]"
                        style={{
                          backgroundColor: lit ? (ROLE_META[role]?.color ?? '#101521') : '#C6CDD9',
                        }}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="inline-block h-[1px] w-2.5 align-middle bg-line"
                      />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
