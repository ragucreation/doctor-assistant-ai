import { NextResponse } from "next/server";
import {
  AuthError,
  getExpectedAdminCredentials,
  requireSameOrigin,
  SESSION_COOKIE,
  signSessionToken,
} from "@/lib/auth";
import { apiError } from "@/lib/api-error";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await request.json();
    if (
      typeof body?.email !== "string" ||
      typeof body?.password !== "string" ||
      body.email.length > 254 ||
      body.password.length > 1024
    ) {
      throw new AuthError("Enter your email and password.", 400);
    }

    const email = body.email.trim().toLowerCase();
    const expected = getExpectedAdminCredentials();

    if (email !== expected.email || body.password !== expected.password) {
      throw new AuthError("Invalid credentials.", 401);
    }

    const token = signSessionToken(email);
    const response = NextResponse.json({
      admin: {
        email,
        name: "Reception Admin",
        role: "Front Desk Supervisor",
      },
    });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 24 * 60 * 60,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiError(error);
  }
}
