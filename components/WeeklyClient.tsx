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
import type { WeeklyRow, CampaignRow } from "@/lib/bigquery";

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
  const [campaigns, setCampaigns] = useState<CampaignRow[] | null>(null);

  useEffect(() => {
    fetch("/api/weekly")
      .then((r) => {
        if (!r.ok) throw new Error("Error loading weekly data");
        return r.json();
      })
      .then(setWeekly)
      .catch((e) => setError(e.message));

    fetch("/api/campaigns")
      .then((r) => (r.ok ? r.json() : []))
      .then(setCampaigns)
      .catch(() => setCampaigns([]));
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

  const ordersData = useMemo(
    () =>
      closedWeeks.map((r) => ({
        week: fmtWeek(r.week),
        Orders: r.orders ?? 0,
      })),
    [closedWeeks]
  );

  const campaignsByPlatform = useMemo(() => {
    if (!campaigns) return null;
    const meta = campaigns.filter((c) => c.platform === "Meta");
    const google = campaigns.filter((c) => c.platform === "Google");
    return { meta, google };
  }, [campaigns]);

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
        <ChartCard title="Orders" subtitle="Total Shopify orders per week">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={ordersData}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis dataKey="week" tick={axisStyle} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
              <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={50} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="Orders" fill="var(--series-6)" radius={[4, 4, 0, 0]} />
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
        <ChartCard
          title="Top Campaigns"
          subtitle={
            campaignsByPlatform?.meta.length
              ? `Week of ${fmtWeek(campaigns![0].week)} — spend, purchase/conversion value and ROAS by campaign`
              : "Spend, purchase/conversion value and ROAS by campaign for the latest week"
          }
        >
          {!campaignsByPlatform ? (
            <p className="text-sm text-[var(--text-secondary)] py-4">Loading…</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(["meta", "google"] as const).map((key) => {
                const rows = campaignsByPlatform[key];
                if (rows.length === 0) return null;
                return (
                  <div key={key}>
                    <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wide">
                      {key === "meta" ? "Meta" : "Google"}
                    </p>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--gridline)]">
                          <th className="py-1.5 pr-2 font-normal">Campaign</th>
                          <th className="py-1.5 pr-2 font-normal text-right">Spend</th>
                          <th className="py-1.5 pr-2 font-normal text-right">Value</th>
                          <th className="py-1.5 font-normal text-right">ROAS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.campaign} className="border-b border-[var(--gridline)] last:border-0">
                            <td className="py-1.5 pr-2 text-[var(--text-primary)]">{r.campaign}</td>
                            <td className="py-1.5 pr-2 text-right text-[var(--text-primary)]">
                              {fmtCompactNOK(r.spend_nok ?? 0)}
                            </td>
                            <td className="py-1.5 pr-2 text-right text-[var(--text-primary)]">
                              {fmtCompactNOK(r.conv_value_nok ?? 0)}
                            </td>
                            <td className="py-1.5 text-right text-[var(--text-primary)]">
                              {r.roas !== null ? `${r.roas.toFixed(1)}x` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 mb-5">
        <ChartCard title="Weekly Notes" subtitle={weekly ? `Week of ${fmtWeek(weekly[weekly.length - 1].week)} — review` : undefined}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-xs font-medium text-[var(--status-positive)] mb-2 uppercase tracking-wide">
                What worked
              </p>
              <ul className="list-disc pl-4 space-y-1.5 text-[var(--text-primary)]">
                <li>Revenue +7.2% WoW despite -11% orders and -24% new customers — driven by AOV rising 531 → 638 NOK (+20%).</li>
                <li>CAC improved slightly (545 vs 587 NOK) even with ad spend cut 29% — efficient acquisition, not volume.</li>
                <li>Meta Retargeting (25.7x ROAS) and Google Branded Search (26.8x) remain the top-performing campaigns; Retargeting has room to scale (only €355 spent).</li>
                <li>Discount rate stayed healthy (5.5%, up slightly from 4.4%).</li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium text-[var(--status-critical)] mb-2 uppercase tracking-wide">
                What didn&apos;t work
              </p>
              <ul className="list-disc pl-4 space-y-1.5 text-[var(--text-primary)]">
                <li>New customers dropped sharply (46 → 35, -24%) and orders fell too (-11%) — this week&apos;s growth came entirely from basket size, not more buyers.</li>
                <li>Returning customers also dipped (527 → 491, -7%) — worth watching beyond acquisition.</li>
                <li>Google Shopping &quot;Best Sellers&quot;: €295 spent, 0 conversions — wasted spend.</li>
                <li>Google Performance Max: 0.96x ROAS on 1,952 clicks — essentially breakeven for the volume.</li>
                <li>Meta &quot;All Products CBO&quot;: no spend — effectively inactive.</li>
              </ul>
            </div>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-4 pt-3 border-t border-[var(--gridline)]">
            Note: the CAC improvement coincides with a 29% spend cut — worth confirming it holds once spend returns to normal levels.
          </p>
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
