export function BootScreen() {
  return (
    <div className="min-h-screen grid place-items-center bg-paper" aria-busy="true">
      <div className="flex flex-col items-center gap-4">
        <div className="flex gap-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-8 w-[3px] rounded-sm bg-ink/20 animate-pulse"
              style={{ animationDelay: `${i * 140}ms` }}
            />
          ))}
        </div>
        <p className="eyebrow">Checking your access</p>
      </div>
    </div>
  );
}
