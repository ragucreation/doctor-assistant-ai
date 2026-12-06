import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { image_base64?: string };
    const rawImage = body?.image_base64?.trim() || "";
    if (!rawImage) {
      return NextResponse.json({ face_detected: false });
    }

    const base64Data = rawImage.includes(",")
      ? rawImage.split(",", 2)[1]
      : rawImage;

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { face_detected: false, error: "GEMINI_API_KEY not configured" },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const resp = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite",
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType: "image/jpeg",
          },
        },
        {
          text:
            "Is there a clearly visible human face standing in front of this camera? " +
            'Reply ONLY with JSON: {"face_detected": true/false, "gender": "Male"|"Female"|"Other"}.',
        },
      ],
      config: {
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    let parsed: { face_detected?: boolean; gender?: string } = {};
    try {
      parsed = JSON.parse(resp.text || "{}") as {
        face_detected?: boolean;
        gender?: string;
      };
    } catch {
      return NextResponse.json({ face_detected: false });
    }

    if (!parsed.face_detected) {
      return NextResponse.json({ face_detected: false });
    }

    const gender =
      parsed.gender === "Male" || parsed.gender === "Female"
        ? parsed.gender
        : "Other";

    const dataUrl = rawImage.startsWith("data:")
      ? rawImage
      : `data:image/jpeg;base64,${base64Data}`;

    return NextResponse.json({
      face_detected: true,
      recognized: false,
      detected_gender: gender,
      captured_photo_url: dataUrl,
      temp_photo_id: `cam_${Date.now()}`,
    });
  } catch {
    return NextResponse.json({ face_detected: false });
  }
}
