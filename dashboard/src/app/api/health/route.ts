import { connection, NextResponse } from "next/server";
import { checkDatabase } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    await checkDatabase();
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Database unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
