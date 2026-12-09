type Props = {
  label: string;
  value: string;
  delta?: { value: string; good: boolean } | null;
};

export default function StatTile({ label, value, delta }: Props) {
  return (
    <div className="rounded-xl border border-white/10 bg-[var(--surface-1)] p-5 flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-[var(--text-secondary)]">
        {label}
      </span>
      <span className="text-2xl font-semibold text-[var(--text-primary)]">{value}</span>
      {delta && (
        <span
          className="text-xs font-medium"
          style={{ color: delta.good ? "#53c556" : "var(--status-critical)" }}
        >
          {delta.value}
        </span>
      )}
    </div>
  );
}
