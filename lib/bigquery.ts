import { BigQuery } from "@google-cloud/bigquery";
import fs from "fs";
import path from "path";

const PROJECT_ID = "aarja-health-shops";
const USE_MOCK = process.env.SCORECARD_MOCK === "1";

function readFixture<T>(name: string): T {
  const p = path.join(process.cwd(), "fixtures", `${name}.json`);
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

let client: BigQuery | null = null;

function getClient(): BigQuery {
  if (client) return client;

  // Credentials are passed as a base64-encoded service-account JSON key
  // via the GCP_SERVICE_ACCOUNT_B64 env var (set this in Railway).
  const b64 = process.env.GCP_SERVICE_ACCOUNT_B64;
  if (!b64) {
    throw new Error(
      "Missing GCP_SERVICE_ACCOUNT_B64 env var with the BigQuery service account key (base64-encoded JSON)."
    );
  }
  const credentials = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));

  client = new BigQuery({
    projectId: PROJECT_ID,
    credentials,
  });
  return client;
}

export type FeedRow = {
  month: string;
  dtc_no: number | null;
  dtc_se: number | null;
  sub_rev: number | null;
  paid: number | null;
  newc_shop: number | null;
  s_start: number | null;
  s_new: number | null;
  s_react: number | null;
  s_churn: number | null;
  s_end: number | null;
};

export type WeeklyRow = {
  week: string;
  dtc_no: number | null;
  dtc_se: number | null;
  sub_rev: number | null;
  newc_shop: number | null;
  returning_shop: number | null;
  orders: number | null;
  aov: number | null;
  discount_pct: number | null;
  paid: number | null;
  meta_paid: number | null;
  google_paid: number | null;
};

export type CampaignRow = {
  week: string;
  platform: string;
  campaign: string;
  spend_nok: number | null;
  conv_value_nok: number | null;
  roas: number | null;
};

export type CohortRow = {
  cohort_month: string;
  first_time_customers: number | null;
  active_m1: number | null;
  active_m3: number | null;
  active_m6: number | null;
  active_m12: number | null;
  rev_m0_2: number | null;
  rev_m0_5: number | null;
  rev_m0_11: number | null;
};

// Simple in-memory cache: BigQuery queries are billed per byte scanned,
// and this data only changes a handful of times a day at most.
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const cache = new Map<string, { data: unknown; expires: number }>();

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data as T;
  const data = await fn();
  cache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
  return data;
}

export async function getFeed(): Promise<FeedRow[]> {
  if (USE_MOCK) return readFixture<FeedRow[]>("feed");
  return cached("feed", async () => {
    const bq = getClient();
    const [rows] = await bq.query({
      query: `SELECT
          FORMAT_DATE('%Y-%m-%d', month) AS month,
          dtc_no, dtc_se, sub_rev, paid, newc_shop,
          s_start, s_new, s_react, s_churn, s_end
        FROM \`aarja-health-shops.scorecard.feed\`
        ORDER BY month ASC`,
    });
    return rows as FeedRow[];
  });
}

export async function getCohorts(): Promise<CohortRow[]> {
  if (USE_MOCK) return readFixture<CohortRow[]>("cohorts");
  return cached("cohorts", async () => {
    const bq = getClient();
    const [rows] = await bq.query({
      query: `SELECT
          FORMAT_DATE('%Y-%m-%d', cohort_month) AS cohort_month,
          first_time_customers, active_m1, active_m3, active_m6, active_m12,
          rev_m0_2, rev_m0_5, rev_m0_11
        FROM \`aarja-health-shops.scorecard.cohorts\`
        ORDER BY cohort_month ASC`,
    });
    return rows as CohortRow[];
  });
}

export async function getCampaignsLatestWeek(): Promise<CampaignRow[]> {
  if (USE_MOCK) return readFixture<CampaignRow[]>("campaigns");
  return cached("campaigns", async () => {
    const bq = getClient();
    const [rows] = await bq.query({
      query: `SELECT
          FORMAT_DATE('%Y-%m-%d', week) AS week,
          platform, campaign, spend_nok, conv_value_nok, roas
        FROM \`aarja-health-shops.scorecard.campaign_weekly\`
        WHERE week = (SELECT MAX(week) FROM \`aarja-health-shops.scorecard.campaign_weekly\`)
        ORDER BY spend_nok DESC`,
    });
    return rows as CampaignRow[];
  });
}

export async function getWeekly(): Promise<WeeklyRow[]> {
  if (USE_MOCK) return readFixture<WeeklyRow[]>("weekly");
  return cached("weekly", async () => {
    const bq = getClient();
    const [rows] = await bq.query({
      query: `SELECT
          FORMAT_DATE('%Y-%m-%d', week) AS week,
          dtc_no, dtc_se, sub_rev, newc_shop, returning_shop, orders, aov, discount_pct, paid, meta_paid, google_paid
        FROM \`aarja-health-shops.scorecard.feed_weekly\`
        ORDER BY week ASC`,
    });
    return rows as WeeklyRow[];
  });
}
