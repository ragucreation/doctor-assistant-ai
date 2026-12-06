import { cookies } from "next/headers";
import type { AdminUser } from "@/types/crm";

export const SESSION_COOKIE = "meddesk_session";
export class AuthError extends Error {
  constructor(message = "Sign in to continue.", public status = 401) { super(message); }
}
export function localDemoEnabled() {
  return !process.env.VERCEL && process.env.MEDDESK_LOCAL_DEMO === "1";
}
export function allowedEmail(email: string) {
  return (process.env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());
}
export async function firebaseAuth(action: "signInWithPassword" | "lookup", body: object) {
  const key = process.env.FIREBASE_WEB_API_KEY;
  if (!key || !process.env.ADMIN_EMAILS) throw new AuthError("Administrator sign-in has not been configured.", 503);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new AuthError(response.status === 429 ? "Too many attempts. Try again later." : "Unable to sign in. Check your credentials.", response.status === 429 ? 429 : 401);
  return response.json();
}
export async function requireAdmin(): Promise<AdminUser> {
  if (localDemoEnabled()) return { email: "admin@sunrise.hospital", name: "Local Demo Admin", role: "Front Desk Supervisor" };
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) throw new AuthError();
  const result = await firebaseAuth("lookup", { idToken: token });
  const user = result.users?.[0];
  if (!user || user.disabled || !user.emailVerified || !allowedEmail(user.email || "")) throw new AuthError("Administrator access is required.", 403);
  return { email: user.email, name: user.displayName || "Reception Admin", role: "Front Desk Supervisor" };
}
export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin) throw new AuthError("Request origin is not allowed.", 403);
}
