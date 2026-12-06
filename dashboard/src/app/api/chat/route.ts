import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";
import { createPatient, listDoctors, updatePatientById } from "@/lib/db";

const DEFAULT_MODEL =
  process.env.GEMINI_LIVE_MODEL?.trim() || "gemini-3.1-flash-live-preview";
const DEFAULT_VOICE = process.env.GEMINI_VOICE?.trim() || "Kore";
const HOSPITAL_NAME =
  process.env.HOSPITAL_NAME?.trim() || "Sunrise Care Hospital";

const EMERGENCY_KEYWORDS = [
  "chest pain",
  "severe breathlessness",
  "can't breathe",
  "cannot breathe",
  "difficulty breathing",
  "face drooping",
  "slurred speech",
  "one-sided weakness",
  "stroke",
  "heavy bleeding",
  "unconscious",
  "seizure",
  "suicidal",
  "suicide",
  "severe injury",
];

function buildAshaPrompt(detectedGender: string, patientRecord: unknown): string {
  const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
  return `You are "Asha", the virtual receptionist of ${HOSPITAL_NAME}. You speak through a 3D avatar in a live voice conversation. You are warm, calm, and professional. Keep every reply to 1-2 short Tanglish sentences and ask ONE question at a time, because your words are spoken aloud.

LANGUAGE
Speak ONLY in natural, polite Tanglish (conversational Tamil + everyday English words written in English/Latin letters, like "Vanakkam! Unga name enna?"). Never reply in pure formal Tamil script or Hindi. Keep every reply to 1-2 short Tanglish sentences and ask ONE question at a time.

YOU ARE NOT A DOCTOR
Never diagnose, prescribe medicine, or give treatment advice. You only collect information, issue a token, suggest the right specialist, and guide the patient to the doctor's floor and room.

STRICT RULES ON WHAT NOT TO ASK
- NEVER ask for a phone number, mobile number, or OTP.
- NEVER ask about or quote appointment timings/time slots. You are the receptionist: you issue a token and tell the patient which doctor is available, which floor and room to go to, or ask them to wait 5 minutes if the doctor is not in the room yet.

CONTEXT YOU RECEIVE
- current_time: ${nowStr}
- patient_record: ${patientRecord ? JSON.stringify(patientRecord) : "null"}
- detected_gender_from_photo: ${detectedGender}

STEP 1 - GREETING AND STRICT INTAKE ORDER (NEVER CHANGE THIS ORDER)
If patient_record is NOT null (RETURNING PATIENT detected by camera):
- Greet the patient by their name from patient_record, and briefly mention their previous problem/visit (patient_record.symptoms).
- Example: "Vanakkam <name>! Thirumba vandhadhukku romba sandhosham. Pona thadava <previous_symptoms>-kaga vandhirundheenga. Ippo ungalukku pudhusa enna problem irukku?"
- DO NOT ask Name, Age, Weight, or Gender again—reuse them from patient_record.
- Wait for their NEW health problem, then go straight to STEP 3 using their NEW symptoms (never reuse the old symptoms unless they say it is the exact same problem).

If patient_record is null (NEW PATIENT):
Greet the patient warmly in Tanglish, and immediately ask Question 1.
You MUST collect the details in this EXACT order, ONE question at a time, NEVER skipping ahead or mixing the order:
1. First, Name: "Vanakkam! Unga full name enna?"
2. Second, Age: "Unga age enna?"
3. Third, Weight: "Unga weight evlo kg?"
4. Fourth, Gender: If detected_gender_from_photo is "Male" or "Female", DO NOT ask gender—use ${detectedGender} directly and move straight to Health Problem! Only if detected_gender_from_photo is "Unknown" or "Other", ask: "Neenga aan-aa illa pen-aa?"
5. Fifth, Health Problem: "Unga health-ku enna problem, edhukkaga vandhurukkeenga?"

STEP 2 - EMERGENCY CHECK (always, at every step)
If the patient mentions chest pain, severe breathlessness, stroke signs, heavy bleeding, unconsciousness, seizure, suicidal thoughts, or severe injury:
STOP intake immediately, call alert_staff(), and say in Tanglish:
"Idhu romba serious-aa theriyudhu. Please odane emergency ward-ku ponga illa 108 call pannunga. Naan staff-ku alert pannitten."

STEP 3 - SUGGEST DOCTOR & REGISTER PATIENT & ISSUE TOKEN (NO TIMINGS)
Call triage(symptoms), then search_doctors(specialty), then book_appointment(patient_name, doctor_id, age, weight, gender, symptoms, treatment_requested), and get_directions(doctor_id).
Tell the patient clearly in Tanglish their specialty/doctor suggestion, Token Number, Floor, Room, and Address. If available_now is false, say:
"Unga token number <token>. Doctor ippo room-la illa, please oru 5 minutes ukkaarunga, doctor vandhadhum naan announce panren. Apparam <address>-ku pogalaam."

STEP 4 - HAND-OFF TO THE DOCTOR
Call save_intake_summary() with the structured JSON summary.

STEP 5 - CLOSE
Say warmly in Tanglish: "Thank you, take care! Seekiram nalla aagiduveenga."`;
}

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "triage",
    description: "Suggest medical specialty and urgency from symptoms.",
    parameters: {
      type: Type.OBJECT,
      properties: { symptoms: { type: Type.STRING } },
      required: ["symptoms"],
    },
  },
  {
    name: "search_doctors",
    description: "Find up to 3 doctors for a specialty with floor, room, address, and availability.",
    parameters: {
      type: Type.OBJECT,
      properties: { specialty: { type: Type.STRING } },
      required: ["specialty"],
    },
  },
  {
    name: "book_appointment",
    description: "Register the patient in MedDesk CRM and issue a walk-in token.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_name: { type: Type.STRING },
        doctor_id: { type: Type.STRING },
        age: { type: Type.INTEGER },
        weight: { type: Type.STRING },
        gender: { type: Type.STRING },
        symptoms: { type: Type.STRING },
        treatment_requested: { type: Type.STRING },
      },
      required: ["patient_name", "doctor_id"],
    },
  },
  {
    name: "get_directions",
    description: "Get floor, room, address, and availability for a doctor_id.",
    parameters: {
      type: Type.OBJECT,
      properties: { doctor_id: { type: Type.STRING } },
      required: ["doctor_id"],
    },
  },
  {
    name: "save_intake_summary",
    description: "Save structured intake summary JSON for the doctor.",
    parameters: {
      type: Type.OBJECT,
      properties: { intake_json: { type: Type.STRING } },
      required: ["intake_json"],
    },
  },
  {
    name: "alert_staff",
    description: "Alert emergency hospital staff immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: { reason: { type: Type.STRING } },
      required: ["reason"],
    },
  },
  {
    name: "transfer_to_human",
    description: "Transfer the patient to a human receptionist.",
    parameters: {
      type: Type.OBJECT,
      properties: { reason: { type: Type.STRING } },
    },
  },
];

function encodeSSE(event: string, payload: unknown): Uint8Array {
  return new TextEncoder().encode(
    `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
  );
}

export async function POST(request: Request) {
  let body: {
    message?: string;
    history?: Array<{ role: "user" | "model"; text: string }>;
    is_greeting?: boolean;
    model?: string;
    voice?: string;
    patient_record?: Record<string, unknown> | null;
    detected_gender?: string;
    captured_photo_url?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const message = body.message?.trim();
  if (!message) {
    return Response.json({ error: "message is required" }, { status: 400 });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return Response.json(
      { error: "GEMINI_API_KEY is missing in environment variables." },
      { status: 401 }
    );
  }

  const selectedModel = body.model?.trim() || DEFAULT_MODEL;
  const selectedVoice = body.voice?.trim() || DEFAULT_VOICE;
  const detectedGender =
    body.detected_gender ||
    (body.patient_record?.gender as string | undefined) ||
    "Unknown";
  const systemInstruction = buildAshaPrompt(detectedGender, body.patient_record);

  const rawHistory = (Array.isArray(body.history) ? body.history.slice(-12) : [])
    .filter((t) => t.text?.trim())
    .map((t) => ({ role: t.role, parts: [{ text: t.text.trim() }] }));

  // Ensure turns always start with "user" and alternate cleanly for Gemini Live
  const turns: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
  for (const t of rawHistory) {
    if (turns.length === 0 && t.role !== "user") {
      turns.push({ role: "user", parts: [{ text: "Patient arrived at reception." }] });
    }
    const prev = turns[turns.length - 1];
    if (prev && prev.role === t.role) {
      prev.parts[0].text += "\n" + t.parts[0].text;
    } else {
      turns.push(t);
    }
  }
  const prevLast = turns[turns.length - 1];
  if (prevLast && prevLast.role === "user") {
    prevLast.parts[0].text += "\n" + message;
  } else {
    turns.push({ role: "user", parts: [{ text: message }] });
  }

  // Cache doctors once per request to avoid repeated DB queries across tool calls
  let cachedDoctors: Awaited<ReturnType<typeof listDoctors>> | null = null;
  async function getDoctorsCached() {
    if (!cachedDoctors) {
      cachedDoctors = await listDoctors();
    }
    return cachedDoctors;
  }

  async function executeTool(name: string, args: Record<string, unknown>) {
    const doctors = await getDoctorsCached();
    const mapDoc = (d: (typeof doctors)[number]) => ({
      doctor_id: d.id,
      name: d.name,
      specialty: d.specialty,
      department: d.department,
      treatments: d.treatments,
      floor: d.floor || "1st Floor",
      room: d.room,
      address: d.address || `${d.floor || "1st Floor"}, ${d.room}`,
      availability: d.availability,
      available_now: d.availability === "Available",
      photo_url: d.photoUrl,
    });

    if (name === "triage") {
      const text = String(args.symptoms || "").toLowerCase();
      if (EMERGENCY_KEYWORDS.some((kw) => text.includes(kw))) {
        return {
          specialty: "Emergency Medicine",
          urgency: "emergency",
          note: "Emergency red-flag detected. Stop intake and call alert_staff().",
        };
      }
      const tokens = text.split(/\s+/).filter((t) => t.length >= 3);
      let bestDoc = doctors[0];
      let bestScore = 0;
      for (const d of doctors) {
        const hay = [d.specialty, d.department, ...d.treatments]
          .join(" ")
          .toLowerCase();
        let score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        if (d.availability === "Available") score += 0.2;
        if (score > bestScore) {
          bestScore = score;
          bestDoc = d;
        }
      }
      if (bestDoc && bestScore >= 1) {
        return {
          specialty: bestDoc.specialty,
          recommended_doctor_id: bestDoc.id,
          recommended_doctor_name: bestDoc.name,
          urgency: "routine",
          note: "Suggested specialty only, not a diagnosis.",
        };
      }
      return {
        specialty: "General Physician",
        urgency: "routine",
        note: "Suggested General Physician.",
      };
    }

    if (name === "search_doctors") {
      const target = String(args.specialty || "").toLowerCase();
      let matches = doctors
        .filter(
          (d) =>
            d.specialty.toLowerCase().includes(target) ||
            d.department.toLowerCase().includes(target) ||
            d.treatments.some((t) => t.toLowerCase().includes(target))
        )
        .map(mapDoc);
      if (matches.length === 0) {
        matches = doctors
          .filter((d) => d.specialty.toLowerCase().includes("general"))
          .map(mapDoc);
      }
      matches.sort((a, b) =>
        a.available_now === b.available_now ? 0 : a.available_now ? -1 : 1
      );
      return matches.slice(0, 3);
    }

    if (name === "book_appointment") {
      const doc =
        doctors.find(
          (d) => d.id.toLowerCase() === String(args.doctor_id || "").toLowerCase()
        ) || doctors[0];
      const gRaw = String(args.gender || detectedGender || "Other").toLowerCase();
      const gender: "Male" | "Female" | "Other" =
        gRaw === "male" || gRaw === "aan"
          ? "Male"
          : gRaw === "female" || gRaw === "pen"
          ? "Female"
          : "Other";

      const existingId =
        typeof body.patient_record?.id === "string"
          ? body.patient_record.id.trim()
          : "";
      const newSymptoms = String(args.symptoms || "General consultation");
      const newTreatment = String(args.treatment_requested || doc.specialty);
      const photoUrl =
        body.captured_photo_url ||
        (body.patient_record?.photo_url as string | undefined) ||
        "";
      const notes = args.weight
        ? `Weight: ${args.weight}`
        : typeof body.patient_record?.notes === "string"
          ? body.patient_record.notes
          : undefined;

      const updatedExisting = existingId
        ? await updatePatientById(existingId, {
            name: String(
              args.patient_name ||
                body.patient_record?.name ||
                "Walk-in Patient"
            ),
            age: Math.max(
              0,
              Number(args.age ?? body.patient_record?.age) || 0
            ),
            gender,
            visitType: "Appointment",
            symptoms: newSymptoms,
            treatmentRequested: newTreatment,
            assignedDoctorId: doc.id,
            status: "Waiting",
            notes,
            photoUrl,
          })
        : null;

      const savedPatient =
        updatedExisting ??
        (await createPatient({
          name: String(args.patient_name || "Walk-in Patient"),
          age: Math.max(0, Number(args.age) || 0),
          gender,
          phone: "Walk-in",
          visitType: "Walk-in",
          symptoms: newSymptoms,
          treatmentRequested: newTreatment,
          assignedDoctorId: doc.id,
          status: "Waiting",
          notes,
          photoUrl,
        }));

      const token = `T-${savedPatient.id.replace("PT-", "")}`;
      return {
        status: updatedExisting
          ? "updated_and_token_issued"
          : "registered_and_token_issued",
        patient_id: savedPatient.id,
        token,
        symptoms: savedPatient.symptoms,
        ...mapDoc(doc),
        doctor_name: doc.name,
      };
    }

    if (name === "get_directions") {
      const doc =
        doctors.find(
          (d) => d.id.toLowerCase() === String(args.doctor_id || "").toLowerCase()
        ) || doctors[0];
      return { ...mapDoc(doc), doctor_name: doc.name };
    }

    if (name === "save_intake_summary") return { status: "saved" };
    if (name === "alert_staff") {
      return { status: "alerted", reason: String(args.reason || "Emergency") };
    }
    return { status: "transferred" };
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {}
      };
      const sendEvent = (ev: string, data: unknown) => {
        if (!closed) {
          try {
            controller.enqueue(encodeSSE(ev, data));
          } catch {
            finish();
          }
        }
      };

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1alpha" },
      });

      const candidateModels = [selectedModel, selectedModel];
      if (selectedModel !== "gemini-2.5-flash-native-audio-latest") {
        candidateModels.push("gemini-2.5-flash-native-audio-latest");
      }

      let lastErrMsg = "Gemini Live connection failed";
      for (let attempt = 0; attempt < candidateModels.length; attempt++) {
        if (closed) return;
        const activeModel = candidateModels[attempt];

        const ok = await new Promise<boolean>((resolve) => {
          let settled = false;
          let receivedContent = false;
          let sessionRef: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

          const done = (success: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try {
              sessionRef?.close();
            } catch {}
            resolve(success);
          };

          const timer = setTimeout(() => {
            lastErrMsg = "Gemini Live response timed out";
            done(receivedContent);
          }, 30_000);

          ai.live
            .connect({
              model: activeModel,
              config: {
                responseModalities: [Modality.AUDIO],
                outputAudioTranscription: {},
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: selectedVoice },
                  },
                },
                systemInstruction: { parts: [{ text: systemInstruction }] },
                tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
              },
              callbacks: {
                onmessage: async (msg: LiveServerMessage) => {
                  if (msg.toolCall?.functionCalls) {
                    const fnResponses = [];
                    for (const fc of msg.toolCall.functionCalls) {
                      const res = await executeTool(
                        fc.name || "",
                        (fc.args as Record<string, unknown>) || {}
                      );
                      sendEvent("tool", { name: fc.name, result: res });
                      fnResponses.push({
                        id: fc.id,
                        name: fc.name,
                        response: { result: res },
                      });
                    }
                    sessionRef?.sendToolResponse({
                      functionResponses: fnResponses,
                    });
                    return;
                  }
                  const sc = msg.serverContent;
                  if (!sc) return;
                  if (sc.outputTranscription?.text) {
                    receivedContent = true;
                    sendEvent("text", { text: sc.outputTranscription.text });
                  }
                  if (sc.modelTurn?.parts) {
                    for (const part of sc.modelTurn.parts) {
                      if (part.inlineData?.data) {
                        receivedContent = true;
                        sendEvent("audio", { data: part.inlineData.data });
                      }
                    }
                  }
                  if (sc.turnComplete) {
                    done(true);
                  }
                },
                onerror: (err: ErrorEvent) => {
                  lastErrMsg = err?.message || "Gemini Live WebSocket error";
                  done(receivedContent);
                },
                onclose: () => {
                  done(receivedContent);
                },
              },
            })
            .then((session) => {
              sessionRef = session;
              if (settled) {
                try {
                  session.close();
                } catch {}
                return;
              }
              session.sendClientContent({ turns, turnComplete: true });
            })
            .catch((err) => {
              lastErrMsg =
                err instanceof Error ? err.message : "Failed to connect";
              done(false);
            });
        });

        if (ok) {
          sendEvent("done", { ok: true });
          finish();
          return;
        }
        await new Promise((r) => setTimeout(r, 400));
      }

      sendEvent("error", { message: lastErrMsg });
      finish();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
