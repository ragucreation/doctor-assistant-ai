import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, type Part } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { listPatients } from "@/lib/db";

function loadPatientPhotoBase64(photoUrl?: string): string | null {
  if (!photoUrl) return null;
  if (photoUrl.startsWith("data:image/")) {
    return photoUrl.split(",", 2)[1] || null;
  }
  if (photoUrl.startsWith("/patient-photos/")) {
    const filePath = path.join(process.cwd(), "public", photoUrl.replace(/^\/+/, ""));
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath).toString("base64");
    }
  }
  return null;
}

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

    // Load saved patients with photos from MedDesk DB for returning-patient check
    let savedWithPhotos: Awaited<ReturnType<typeof listPatients>> = [];
    try {
      const allPatients = await listPatients();
      const seenNames = new Set<string>();
      for (const p of allPatients) {
        const key = p.name.trim().toLowerCase();
        const b64 = loadPatientPhotoBase64(p.photoUrl);
        if (b64 && !seenNames.has(key)) {
          seenNames.add(key);
          savedWithPhotos.push(p);
          if (savedWithPhotos.length >= 6) break;
        }
      }
    } catch {
      savedWithPhotos = [];
    }

    const contents: Part[] = [
      { inlineData: { data: base64Data, mimeType: "image/jpeg" } },
    ];

    let prompt =
      "Look at the first image (live webcam frame). Is there a human face visible (even slightly angled or in indoor lighting)? " +
      'Determine apparent gender ("Male", "Female", or "Other"). ';

    if (savedWithPhotos.length > 0) {
      prompt +=
        "\nBelow are reference photos of previously registered patients with their IDs. " +
        "If the person in the live camera frame is the SAME person as one of the reference patients, " +
        'set "matched_patient_id" to that patient\'s ID; otherwise set "matched_patient_id" to null.\n';
      for (const p of savedWithPhotos) {
        const refB64 = loadPatientPhotoBase64(p.photoUrl);
        if (refB64) {
          contents.push({ text: `Reference Patient ID: ${p.id} (${p.name})` });
          contents.push({ inlineData: { data: refB64, mimeType: "image/jpeg" } });
        }
      }
    }

    prompt +=
      '\nRespond ONLY with valid JSON: {"face_detected": boolean, "gender": "Male"|"Female"|"Other", "matched_patient_id": string|null}.';
    contents.push({ text: prompt });

    const ai = new GoogleGenAI({ apiKey });
    const visionModels = [
      "gemini-2.0-flash",
      "gemini-2.0-flash-lite",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ];
    let resp: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastErr: unknown = null;
    for (const model of visionModels) {
      try {
        resp = await ai.models.generateContent({
          model,
          contents,
          config: {
            responseMimeType: "application/json",
            temperature: 0,
          },
        });
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!resp) {
      throw lastErr instanceof Error ? lastErr : new Error("All vision models failed");
    }

    const rawText = (resp.text || "{}")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed: {
      face_detected?: boolean;
      gender?: string;
      matched_patient_id?: string | null;
    } = {};
    try {
      parsed = JSON.parse(rawText);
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

    if (parsed.matched_patient_id) {
      const matched = savedWithPhotos.find(
        (p) => p.id === parsed.matched_patient_id
      );
      if (matched) {
        return NextResponse.json({
          face_detected: true,
          recognized: true,
          detected_gender: matched.gender || gender,
          patient: {
            id: matched.id,
            name: matched.name,
            age: matched.age,
            gender: matched.gender,
            symptoms: matched.symptoms,
            treatment_requested: matched.treatmentRequested,
            assigned_doctor_id: matched.assignedDoctorId,
            visit_date: matched.visitDate,
            notes: matched.notes,
            photo_url: matched.photoUrl,
          },
        });
      }
    }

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
  } catch (err) {
    return NextResponse.json({
      face_detected: false,
      error: err instanceof Error ? err.message : "Vision error",
    });
  }
}
