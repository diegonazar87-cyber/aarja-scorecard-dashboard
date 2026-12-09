type TooltipItem = {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
};

type Props = {
  active?: boolean;
  payload?: TooltipItem[];
  label?: string | number;
};

export function ChartTooltip({ active, payload, label }: Props) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0b0b0b] px-3 py-2 shadow-xl text-xs">
      <div className="text-[var(--text-secondary)] mb-1">{label}</div>
      {payload.map((p, i) => (
        <div key={String(p.dataKey ?? i)} className="flex items-center gap-2">
          <span
            className="inline-block w-2 h-2 rounded-full"
            style={{ background: p.color }}
          />
          <span className="text-[var(--text-secondary)]">{p.name}:</span>
          <span className="text-[var(--text-primary)] font-medium">
            {typeof p.value === "number" ? p.value.toLocaleString("nb-NO") : p.value}
          </span>
        </div>
      ))}
    </div>
  );
}
