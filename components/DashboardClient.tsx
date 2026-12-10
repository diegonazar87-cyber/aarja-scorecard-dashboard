"use client";

import Link from "next/link";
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
  return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
}

function fmtNOK(n: number) {
  return new Intl.NumberFormat("en-GB", {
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
        if (!r.ok) throw new Error("Error loading feed data");
        return r.json();
      }),
      fetch("/api/cohorts").then((r) => {
        if (!r.ok) throw new Error("Error loading cohort data");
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
        "Norway": r.dtc_no ?? 0,
        "Sweden": r.dtc_se ?? 0,
      })),
    [feed]
  );

  const subRevData = useMemo(
    () =>
      (feed ?? []).map((r) => ({
        month: fmtMonth(r.month),
        "Subscription revenue": r.sub_rev ?? 0,
      })),
    [feed]
  );

  const adSpendData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.paid !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "Ad spend": r.paid ?? 0,
        })),
    [feed]
  );

  const newCustomersData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.newc_shop !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "New customers": r.newc_shop ?? 0,
        })),
    [feed]
  );

  const cacLtvData = useMemo(() => {
    if (!feed || !cohorts) return [];
    const cohortByMonth = new Map(cohorts.map((c) => [c.cohort_month, c]));
    return feed
      .map((r) => {
        const cac =
          r.paid !== null && r.newc_shop ? r.paid / r.newc_shop : null;
        const c = cohortByMonth.get(r.month);
        const ltv =
          c && c.rev_m0_5 !== null && c.first_time_customers
            ? c.rev_m0_5 / c.first_time_customers
            : null;
        return { month: fmtMonth(r.month), CAC: cac, LTV: ltv };
      })
      .filter((d) => d.CAC !== null || d.LTV !== null);
  }, [feed, cohorts]);

  const flowData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.s_new !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "New + reactivated": (r.s_new ?? 0) + (r.s_react ?? 0),
          "Churned": -(r.s_churn ?? 0),
        })),
    [feed]
  );

  const activeSubsData = useMemo(
    () =>
      (feed ?? [])
        .filter((r) => r.s_end !== null)
        .map((r) => ({
          month: fmtMonth(r.month),
          "Active subscribers": r.s_end ?? 0,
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

  const cohortRevenueData = useMemo(
    () =>
      (cohorts ?? []).map((c) => ({
        cohort: fmtMonth(c.cohort_month),
        "Revenue thru M2": c.rev_m0_2 ?? undefined,
        "Revenue thru M5": c.rev_m0_5 ?? undefined,
        "Revenue thru M11": c.rev_m0_11 ?? undefined,
      })),
    [cohorts]
  );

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
    const cac =
      last.paid !== null && last.newc_shop ? Math.round(last.paid / last.newc_shop) : null;
    return {
      month: fmtMonth(last.month),
      totalRev,
      revDelta,
      activeSubs: last.s_end,
      newCustomers: last.newc_shop,
      netSubs: last.s_new !== null ? (last.s_new + (last.s_react ?? 0) - (last.s_churn ?? 0)) : null,
      cac,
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
        Loading data…
      </div>
    );
  }

  const axisStyle = { fontSize: 12, fill: "var(--text-secondary)" };

  return (
    <div className="min-h-screen bg-[var(--page-plane)] p-6 md:p-10">
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Aarja Health — Scorecard
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Live data from BigQuery (scorecard.feed / scorecard.cohorts)
          </p>
        </div>
        <Link
          href="/weekly"
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2 whitespace-nowrap"
        >
          Weekly view →
        </Link>
      </header>

      {kpis && (
        <>
        <p className="text-xs text-[var(--text-secondary)] mb-3">
          KPIs for the latest closed month: {kpis.month}
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          <StatTile
            label="Store Revenue"
            value={fmtCompactNOK(kpis.totalRev)}
            delta={
              kpis.revDelta !== null
                ? {
                    value: `${kpis.revDelta >= 0 ? "+" : ""}${kpis.revDelta.toFixed(1)}% vs prior month`,
                    good: kpis.revDelta >= 0,
                  }
                : null
            }
          />
          <StatTile
            label="Active Subscribers"
            value={kpis.activeSubs !== null ? kpis.activeSubs.toLocaleString("en-GB") : "—"}
          />
          <StatTile
            label="New Customers (Store)"
            value={kpis.newCustomers !== null ? kpis.newCustomers.toLocaleString("en-GB") : "—"}
          />
          <StatTile
            label="Net Subscriber Flow"
            value={kpis.netSubs !== null ? `${kpis.netSubs >= 0 ? "+" : ""}${kpis.netSubs}` : "—"}
            delta={
              kpis.netSubs !== null
                ? { value: kpis.netSubs >= 0 ? "Net growth" : "Net loss", good: kpis.netSubs >= 0 }
                : null
            }
          />
          <StatTile
            label="CAC (Store)"
            value={kpis.cac !== null ? fmtNOK(kpis.cac) : "—"}
          />
        </div>
        </>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Store Revenue by Country" subtitle="DTC Norway vs Sweden, NOK/month">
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
                dataKey="Norway"
                stackId="rev"
                stroke="var(--series-1)"
                fill="var(--series-1)"
                fillOpacity={0.35}
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="Sweden"
                stackId="rev"
                stroke="var(--series-2)"
                fill="var(--series-2)"
                fillOpacity={0.35}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Subscription Revenue" subtitle="NOK/month">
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
                dataKey="Subscription revenue"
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
        <ChartCard title="Subscriber Flow" subtitle="New + reactivated vs churned, per month">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={flowData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <ReferenceLine y={0} stroke="var(--baseline)" />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="New + reactivated" fill="var(--status-good)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Churned" fill="var(--status-critical)" radius={[0, 0, 4, 4]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Active Subscribers" subtitle="Total at the close of each month">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={activeSubsData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <Tooltip content={<ChartTooltip />} />
              <Line
                type="monotone"
                dataKey="Active subscribers"
                stroke="var(--series-1)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Ad Spend" subtitle="Meta + Google Ads, NOK/month (closed months only)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={adSpendData}>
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
              <Bar dataKey="Ad spend" fill="var(--series-5)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Cohort Revenue" subtitle="Cumulative revenue per cohort, NOK (thru month 2 / 5 / 11)">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={cohortRevenueData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="cohort" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis
                tick={axisStyle}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => fmtCompactNOK(v)}
                width={70}
              />
              <Tooltip content={<ChartTooltip />} />
              <Line type="monotone" dataKey="Revenue thru M2" stroke="var(--series-1)" strokeWidth={2} dot={false} connectNulls />
              <Line type="monotone" dataKey="Revenue thru M5" stroke="var(--series-2)" strokeWidth={2} dot={false} connectNulls />
              <Line type="monotone" dataKey="Revenue thru M11" stroke="var(--series-3)" strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="CAC vs LTV" subtitle="CAC (ad spend / new customer) vs LTV (revenue thru month 5 / new customer), NOK">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={cacLtvData}>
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
              <Line type="monotone" dataKey="CAC" stroke="var(--status-critical)" strokeWidth={2} dot={false} connectNulls />
              <Line type="monotone" dataKey="LTV" stroke="var(--status-good)" strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="New Customers" subtitle="New Shopify customers per month">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={newCustomersData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="month" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="New customers" fill="var(--series-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard
        title="Cohort Retention"
        subtitle="% of new customers still active at M1 / M3 / M6 / M12 (averaged across cohorts with data)"
        right={
          <button
            onClick={() => setShowCohortTable((s) => !s)}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2"
          >
            {showCohortTable ? "View chart" : "View table"}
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
              <Bar dataKey="retention" name="Retention (%)" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-[var(--text-secondary)] border-b border-white/10">
                  <th className="py-2 pr-4">Cohort</th>
                  <th className="py-2 pr-4">New Customers</th>
                  <th className="py-2 pr-4">Active M1</th>
                  <th className="py-2 pr-4">Active M3</th>
                  <th className="py-2 pr-4">Active M6</th>
                  <th className="py-2 pr-4">Active M12</th>
                  <th className="py-2 pr-4">Revenue thru M2</th>
                  <th className="py-2 pr-4">Revenue thru M5</th>
                  <th className="py-2 pr-4">Revenue thru M11</th>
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
                    <td className="py-2 pr-4">{c.rev_m0_2 !== null ? fmtNOK(c.rev_m0_2) : "—"}</td>
                    <td className="py-2 pr-4">{c.rev_m0_5 !== null ? fmtNOK(c.rev_m0_5) : "—"}</td>
                    <td className="py-2 pr-4">{c.rev_m0_11 !== null ? fmtNOK(c.rev_m0_11) : "—"}</td>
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
