import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "aarja_dash_session";

function secret(): string {
  const s = process.env.DASHBOARD_PASSWORD;
  if (!s) throw new Error("Missing DASHBOARD_PASSWORD env var.");
  return s;
}

export async function makeSessionToken(): Promise<string> {
  // HMAC of a fixed label with the password as key, so the token is
  // deterministic (no server-side session store needed) but can't be
  // forged without knowing the password. Uses Web Crypto so it works
  // identically whether this route runs on Node or the Edge runtime.
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("aarja-dashboard-session"));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function isValidPassword(input: string): boolean {
  const expected = secret();
  if (input.length !== expected.length) return false;
  // Constant-time-ish comparison without relying on Node's crypto module.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= input.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

// Used inside API route handlers to check the session cookie.
export async function requireAuth(): Promise<NextResponse | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || token !== (await makeSessionToken())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
