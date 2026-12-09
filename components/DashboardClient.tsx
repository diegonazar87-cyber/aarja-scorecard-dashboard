"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import StatTile from "./StatTile";
import ChartCard from "./ChartCard";
import { ChartTooltip } from "./ChartTooltip";
import type { FeedRow, CohortRow } from "@/lib/bigquery";

function fmtMonth(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", { month: "short", year: "2-digit" });
}

function fmtNOK(n: number) {
  return new Intl.NumberFormat("nb-NO", {
    maximumFractionDigits: 0,
  }).format(n) + " NOK";
}

function fmtCompactNOK(n: number) {
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".0", "") + "M NOK";
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(0) + "k NOK";
  return fmtNOK(n);
}

export default function DashboardClient() {
  const [feed, setFeed] = useState<FeedRow[] | null>(null);
  const [cohorts, setCohorts] = useState<CohortRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCohortTable, setShowCohortTable] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/feed").then((r) => {
        if (!r.ok) throw new Error("Error cargando feed");
        return r.json();
      }),
      fetch("/api/cohorts").then((r) => {
        if (!r.ok) throw new Error("Error cargando cohorts");
        return r.json();
      }),
    ])
      .then(([f, c]) => {
        setFeed(f);
        setCohorts(c);
      })
      .catch((e) => setError(e.message));
  }, []);

  const revenueData = useMemo(
    () =>
      (feed ?? []).map((r) => ({
        month: fmtMonth(r.month),
        "Noruega": r.dtc_no ?? 0,
        "Suecia": r.dtc_se ?? 0,
      })),
    [feed]
  );

  const subRevData = useMemo(
    () =>
      (feed ?? []).map((r) => ({
        month: fmtMonth(r.month),
        "Ingreso suscripción": r.sub_rev ?? 0,
      })),
    [feed]
  );

  const flowData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.s_new !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "Altas": (r.s_new ?? 0) + (r.s_react ?? 0),
          "Bajas": -(r.s_churn ?? 0),
        })),
    [feed]
  );

  const activeSubsData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.s_end !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "Suscriptores activos": r.s_end ?? 0,
        })),
    [feed]
  );

  const cohortRetention = useMemo(() => {
    const stages: Array<{ key: keyof CohortRow; label: string }> = [
      { key: "active_m1", label: "M1" },
      { key: "active_m3", label: "M3" },
      { key: "active_m6", label: "M6" },
      { key: "active_m12", label: "M12" },
    ];
    return stages.map(({ key, label }) => {
      const rows = (cohorts ?? []).filter(
        (c) => c[key] !== null && c.first_time_customers
      );
      if (!rows.length) return { stage: label, retention: 0 };
      const pct =
        rows.reduce((sum, r) => sum + (r[key] as number) / r.first_time_customers!, 0) /
        rows.length;
      return { stage: label, retention: Math.round(pct * 1000) / 10 };
    });
  }, [cohorts]);

  const kpis = useMemo(() => {
    if (!feed || feed.length === 0) return null;
    // The current and sometimes prior month are still "in progress" (subscriber
    // fields come in null until the month closes), so the headline KPIs use the
    // latest *complete* month rather than the most recent row.
    const completeIdx = [...feed].map((r, i) => ({ r, i })).reverse().find(({ r }) => r.s_end !== null)?.i;
    const idx = completeIdx ?? feed.length - 1;
    const last = feed[idx];
    const prev = idx > 0 ? feed[idx - 1] : null;
    const totalRev = (last.dtc_no ?? 0) + (last.dtc_se ?? 0);
    const prevTotalRev = prev ? (prev.dtc_no ?? 0) + (prev.dtc_se ?? 0) : null;
    const revDelta =
      prevTotalRev && prevTotalRev !== 0
        ? ((totalRev - prevTotalRev) / prevTotalRev) * 100
        : null;
    return {
      month: fmtMonth(last.month),
      totalRev,
      revDelta,
      activeSubs: last.s_end,
      newCustomers: last.newc_shop,
      netSubs: last.s_new !== null ? (last.s_new + (last.s_react ?? 0) - (last.s_churn ?? 0)) : null,
    };
  }, [feed]);

  if (error) {
    return (
      <div className="p-8 text-[var(--status-critical)]">
        Error: {error}
      </div>
    );
  }

  if (!feed || !cohorts) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[var(--text-secondary)]">
        Cargando datos…
      </div>
    );
  }

  const axisStyle = { fontSize: 12, fill: "var(--text-secondary)" };

  return (
    <div className="min-h-screen bg-[var(--page-plane)] p-6 md:p-10">
      <header className="mb-8">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Aarja Health — Scorecard
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Datos en vivo desde BigQuery (scorecard.feed / scorecard.cohorts)
        </p>
      </header>

      {kpis && (
        <>
        <p className="text-xs text-[var(--text-secondary)] mb-3">
          KPIs del último mes cerrado: {kpis.month}
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatTile
            label="Ingresos tienda"
            value={fmtCompactNOK(kpis.totalRev)}
            delta={
              kpis.revDelta !== null
                ? {
                    value: `${kpis.revDelta >= 0 ? "+" : ""}${kpis.revDelta.toFixed(1)}% vs mes anterior`,
                    good: kpis.revDelta >= 0,
                  }
                : null
            }
          />
          <StatTile
            label="Suscriptores activos"
            value={kpis.activeSubs !== null ? kpis.activeSubs.toLocaleString("nb-NO") : "—"}
          />
          <StatTile
            label="Clientes nuevos (tienda)"
            value={kpis.newCustomers !== null ? kpis.newCustomers.toLocaleString("nb-NO") : "—"}
          />
          <StatTile
            label="Flujo neto suscriptores"
            value={kpis.netSubs !== null ? `${kpis.netSubs >= 0 ? "+" : ""}${kpis.netSubs}` : "—"}
            delta={
              kpis.netSubs !== null
                ? { value: kpis.netSubs >= 0 ? "Crecimiento neto" : "Pérdida neta", good: kpis.netSubs >= 0 }
                : null
            }
          />
        </div>
        </>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Ingresos de tienda por país" subtitle="DTC Noruega vs Suecia, NOK/mes">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={revenueData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis
                tick={axisStyle}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => fmtCompactNOK(v)}
                width={70}
              />
              <Tooltip content={<ChartTooltip />} />
              <Area
                type="monotone"
                dataKey="Noruega"
                stackId="rev"
                stroke="var(--series-1)"
                fill="var(--series-1)"
                fillOpacity={0.35}
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="Suecia"
                stackId="rev"
                stroke="var(--series-2)"
                fill="var(--series-2)"
                fillOpacity={0.35}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Ingreso por suscripción" subtitle="NOK/mes">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={subRevData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis
                tick={axisStyle}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => fmtCompactNOK(v)}
                width={70}
              />
              <Tooltip content={<ChartTooltip />} />
              <Line
                type="monotone"
                dataKey="Ingreso suscripción"
                stroke="var(--series-3)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Flujo de suscriptores" subtitle="Altas (nuevas + reactivadas) vs bajas, por mes">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={flowData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <ReferenceLine y={0} stroke="var(--baseline)" />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="Altas" fill="var(--status-good)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Bajas" fill="var(--status-critical)" radius={[0, 0, 4, 4]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Suscriptores activos" subtitle="Total al cierre de cada mes">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={activeSubsData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <Tooltip content={<ChartTooltip />} />
              <Line
                type="monotone"
                dataKey="Suscriptores activos"
                stroke="var(--series-1)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard
        title="Retención de cohortes"
        subtitle="% de clientes nuevos que siguen activos en M1 / M3 / M6 / M12 (promedio entre cohortes con datos)"
        right={
          <button
            onClick={() => setShowCohortTable((s) => !s)}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2"
          >
            {showCohortTable ? "Ver gráfico" : "Ver tabla"}
          </button>
        }
      >
        {!showCohortTable ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={cohortRetention}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="stage" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis
                tick={axisStyle}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
                width={50}
              />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="retention" name="Retención (%)" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-[var(--text-secondary)] border-b border-white/10">
                  <th className="py-2 pr-4">Cohorte</th>
                  <th className="py-2 pr-4">Clientes nuevos</th>
                  <th className="py-2 pr-4">Activos M1</th>
                  <th className="py-2 pr-4">Activos M3</th>
                  <th className="py-2 pr-4">Activos M6</th>
                  <th className="py-2 pr-4">Activos M12</th>
                </tr>
              </thead>
              <tbody>
                {cohorts.map((c) => (
                  <tr key={c.cohort_month} className="border-b border-white/5">
                    <td className="py-2 pr-4 text-[var(--text-primary)]">
                      {fmtMonth(c.cohort_month)}
                    </td>
                    <td className="py-2 pr-4">{c.first_time_customers ?? "—"}</td>
                    <td className="py-2 pr-4">{c.active_m1 ?? "—"}</td>
                    <td className="py-2 pr-4">{c.active_m3 ?? "—"}</td>
                    <td className="py-2 pr-4">{c.active_m6 ?? "—"}</td>
                    <td className="py-2 pr-4">{c.active_m12 ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>
    </div>
  );
}
