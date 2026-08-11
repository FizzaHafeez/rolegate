export function Pagination({ pagination, onChange, label = 'rows' }) {
  if (!pagination) return null;
  const { page, totalPages, total, pageSize, hasNext, hasPrev } = pagination;
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
      <p className="font-mono text-micro uppercase tracking-[0.12em] text-slate2">
        {first}–{last} of {total} {label}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="btn-ghost btn-sm"
          disabled={!hasPrev}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <span className="px-2 font-mono text-[0.78rem] text-slate2">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          className="btn-ghost btn-sm"
          disabled={!hasNext}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
