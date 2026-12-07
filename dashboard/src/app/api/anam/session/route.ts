import { NextResponse } from "next/server";

const DEFAULT_PERSONA_ID =
  process.env.ANAM_PERSONA_ID?.trim() ||
  "3204569f-300f-5b11-90b8-a8891d47ace1";

export async function POST() {
  const apiKey = process.env.ANAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "ANAM_API_KEY is not configured. Add ANAM_API_KEY to your environment variables.",
      },
      { status: 500 }
    );
  }

  try {
    const res = await fetch("https://api.anam.ai/v1/auth/session-token", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personaConfig: {
          personaId: DEFAULT_PERSONA_ID,
        },
      }),
      cache: "no-store",
    });

    const data = (await res.json().catch(() => ({}))) as {
      sessionToken?: string;
      message?: string;
      error?: string;
    };

    if (!res.ok || !data.sessionToken) {
      return NextResponse.json(
        {
          error:
            data.message ||
            data.error ||
            `Anam session request failed (${res.status})`,
        },
        { status: res.status || 502 }
      );
    }

    return NextResponse.json(
      { sessionToken: data.sessionToken, personaId: DEFAULT_PERSONA_ID },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to reach Anam AI session service.",
      },
      { status: 502 }
    );
  }
}
