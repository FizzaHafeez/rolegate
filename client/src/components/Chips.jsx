import { ROLE_META, STATUS_META } from '../lib/roles.js';

/**
 * The clearance chip. Colour bar + three-letter code + name, identical in the
 * table, the modal and the header, so "what can this person do" reads the same
 * everywhere in the product.
 */
export function RoleChip({ role, size = 'md' }) {
  const meta = ROLE_META[role] ?? { label: role, code: '???', color: 'var(--gate-viewer)' };
  return (
    <span className="chip" title={meta.summary}>
      <span className="chip-bar" style={{ backgroundColor: meta.color }} aria-hidden="true" />
      <span style={{ color: meta.color }}>{meta.code}</span>
      {size !== 'sm' && <span className="text-ink/70 normal-case tracking-normal font-sans text-[0.78rem]">{meta.label}</span>}
    </span>
  );
}

export function StatusChip({ status }) {
  const meta = STATUS_META[status] ?? { label: status, tone: 'viewer' };
  const active = status === 'ACTIVE';
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-micro uppercase tracking-[0.1em] ${
        active ? 'text-ok' : 'text-danger'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-ok' : 'bg-danger'}`}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}
