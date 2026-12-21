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
} from "recharts";
import StatTile from "./StatTile";
import ChartCard from "./ChartCard";
import { ChartTooltip } from "./ChartTooltip";
import type { WeeklyRow } from "@/lib/bigquery";

function fmtWeek(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

function fmtNOK(n: number) {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(n) + " NOK";
}

function fmtCompactNOK(n: number) {
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".0", "") + "M NOK";
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(0) + "k NOK";
  return fmtNOK(n);
}

export default function WeeklyClient() {
  const [weekly, setWeekly] = useState<WeeklyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/weekly")
      .then((r) => {
        if (!r.ok) throw new Error("Error loading weekly data");
        return r.json();
      })
      .then(setWeekly)
      .catch((e) => setError(e.message));
  }, []);

  // Drop the current, still-open week from the trend data — it's a partial
  // week and would make the latest bar look like a sudden drop.
  const closedWeeks = useMemo(() => {
    if (!weekly || weekly.length === 0) return [];
    return weekly.slice(0, -1);
  }, [weekly]);

  const revenueData = useMemo(
    () =>
      closedWeeks.map((r) => ({
        week: fmtWeek(r.week),
        Norway: r.dtc_no ?? 0,
        Sweden: r.dtc_se ?? 0,
      })),
    [closedWeeks]
  );

  const newCustomersData = useMemo(
    () =>
      closedWeeks.map((r) => ({
        week: fmtWeek(r.week),
        "New customers": r.newc_shop ?? 0,
      })),
    [closedWeeks]
  );

  const adSpendCacData = useMemo(
    () =>
      closedWeeks
        .filter((r) => r.paid !== null)
        .map((r) => ({
          week: fmtWeek(r.week),
          "Ad spend": r.paid ?? 0,
          CAC: r.paid !== null && r.newc_shop ? Math.round(r.paid / r.newc_shop) : null,
        })),
    [closedWeeks]
  );

  const adSpendByChannelData = useMemo(
    () =>
      closedWeeks
        .filter((r) => r.meta_paid !== null || r.google_paid !== null)
        .map((r) => ({
          week: fmtWeek(r.week),
          Meta: r.meta_paid ?? 0,
          Google: r.google_paid ?? 0,
        })),
    [closedWeeks]
  );

  const kpis = useMemo(() => {
    if (closedWeeks.length === 0) return null;
    const last = closedWeeks[closedWeeks.length - 1];
    const prev = closedWeeks.length > 1 ? closedWeeks[closedWeeks.length - 2] : null;
    const totalRev = (last.dtc_no ?? 0) + (last.dtc_se ?? 0);
    const prevTotalRev = prev ? (prev.dtc_no ?? 0) + (prev.dtc_se ?? 0) : null;
    const revDelta =
      prevTotalRev && prevTotalRev !== 0 ? ((totalRev - prevTotalRev) / prevTotalRev) * 100 : null;
    const cac = last.paid !== null && last.newc_shop ? Math.round(last.paid / last.newc_shop) : null;
    return {
      week: fmtWeek(last.week),
      totalRev,
      revDelta,
      newCustomers: last.newc_shop,
      returningCustomers: last.returning_shop,
      orders: last.orders,
      aov: last.aov,
      discountPct: last.discount_pct,
      adSpend: last.paid,
      cac,
    };
  }, [closedWeeks]);

  if (error) {
    return <div className="p-8 text-[var(--status-critical)]">Error: {error}</div>;
  }

  if (!weekly) {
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
            Aarja Health — Weekly
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Live data from BigQuery (scorecard.feed_weekly) · Monday-to-Sunday weeks
          </p>
        </div>
        <Link
          href="/dashboard"
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2 whitespace-nowrap"
        >
          ← Monthly view
        </Link>
      </header>

      {kpis && (
        <>
          <p className="text-xs text-[var(--text-secondary)] mb-3">
            KPIs for the latest closed week: week of {kpis.week}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <StatTile
              label="Store Revenue"
              value={fmtCompactNOK(kpis.totalRev)}
              delta={
                kpis.revDelta !== null
                  ? {
                      value: `${kpis.revDelta >= 0 ? "+" : ""}${kpis.revDelta.toFixed(1)}% vs prior week`,
                      good: kpis.revDelta >= 0,
                    }
                  : null
              }
            />
            <StatTile
              label="New Customers"
              value={kpis.newCustomers !== null ? kpis.newCustomers.toLocaleString("en-GB") : "—"}
            />
            <StatTile
              label="Ad Spend"
              value={kpis.adSpend !== null ? fmtCompactNOK(kpis.adSpend) : "—"}
            />
            <StatTile label="CAC" value={kpis.cac !== null ? fmtNOK(kpis.cac) : "—"} />
            <StatTile
              label="Orders"
              value={kpis.orders !== null ? kpis.orders.toLocaleString("en-GB") : "—"}
            />
            <StatTile
              label="Returning Customers"
              value={
                kpis.returningCustomers !== null
                  ? kpis.returningCustomers.toLocaleString("en-GB")
                  : "—"
              }
            />
            <StatTile label="AOV" value={kpis.aov !== null ? fmtNOK(kpis.aov) : "—"} />
            <StatTile
              label="Discount Rate"
              value={kpis.discountPct !== null ? `${kpis.discountPct}%` : "—"}
            />
          </div>
        </>
      )}

      <div className="grid grid-cols-1 mb-5">
        <ChartCard title="Store Revenue by Country" subtitle="DTC Norway vs Sweden, NOK/week">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={revenueData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Ad Spend" subtitle="Meta + Google Ads, NOK/week — compare against New Customers alongside it">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={adSpendCacData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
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

        <ChartCard title="New Customers" subtitle="New Shopify customers per week — same weeks as Ad Spend, for side-by-side comparison">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={newCustomersData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="New customers" fill="var(--series-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 mb-5">
        <ChartCard title="Ad Spend by Channel" subtitle="Meta vs Google Ads, NOK/week">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={adSpendByChannelData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis
                tick={axisStyle}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => fmtCompactNOK(v)}
                width={70}
              />
              <Tooltip content={<ChartTooltip />} />
              <Line type="monotone" dataKey="Meta" stroke="var(--series-1)" strokeWidth={2} dot={false} connectNulls />
              <Line type="monotone" dataKey="Google" stroke="var(--series-3)" strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 mb-5">
        <ChartCard title="CAC" subtitle="Cost to acquire a new customer (Ad spend / New customers), NOK/week">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={adSpendCacData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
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
                dataKey="CAC"
                stroke="var(--status-critical)"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}
