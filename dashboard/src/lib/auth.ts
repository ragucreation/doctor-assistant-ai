import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { AdminUser } from "@/types/crm";

export const SESSION_COOKIE = "meddesk_session";

export class AuthError extends Error {
  constructor(
    message = "Sign in to continue.",
    public status = 401
  ) {
    super(message);
  }
}

export function localDemoEnabled() {
  return !process.env.VERCEL && process.env.MEDDESK_LOCAL_DEMO === "1";
}

function getSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.GEMINI_API_KEY ||
    "meddesk-sunrise-hospital-session-key"
  );
}

export function getExpectedAdminCredentials() {
  return {
    email: (process.env.ADMIN_EMAIL || "admin@sunrise.hospital")
      .trim()
      .toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "admin123",
  };
}

export function signSessionToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { email: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { email?: string; exp?: number };
    if (!data.email || !data.exp || Date.now() > data.exp) return null;
    return { email: data.email };
  } catch {
    return null;
  }
}

export async function requireAdmin(): Promise<AdminUser> {
  if (localDemoEnabled()) {
    return {
      email: "admin@sunrise.hospital",
      name: "Local Demo Admin",
      role: "Front Desk Supervisor",
    };
  }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) throw new AuthError();
  const verified = verifySessionToken(token);
  if (!verified) throw new AuthError("Session expired. Please sign in again.", 401);
  return {
    email: verified.email,
    name: "Reception Admin",
    role: "Front Desk Supervisor",
  };
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new AuthError("Request origin is not allowed.", 403);
  }
}
