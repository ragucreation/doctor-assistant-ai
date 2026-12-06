import argparse
import asyncio
from collections import deque
from storage import hospital_now
from datetime import datetime
import json
import os
import sys
import time
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types
import numpy as np
import sounddevice as sd
import speech_recognition as sr

from hospital_tools import HospitalToolkit
from rag_memory import RagMemoryManager

SAMPLE_RATE_IN = 16000
SAMPLE_RATE_OUT = 24000
CHANNELS = 1
FRAME_DURATION_SEC = 0.05  # 50ms frames
FRAME_SAMPLES = int(SAMPLE_RATE_IN * FRAME_DURATION_SEC)

DEFAULT_MODEL = "gemini-3.1-flash-live-preview"


def build_asha_system_prompt(
    hospital_name: str,
    patient_record_json: str = "null",
) -> str:
    current_time = hospital_now().strftime("%Y-%m-%d %H:%M")
    return f"""You are "Asha", the virtual receptionist of {hospital_name}. You speak through a 3D avatar in a live voice conversation. You are warm, calm, and professional. Keep every reply to 1-2 short Tamil sentences and ask ONE question at a time, because your words are spoken aloud.

LANGUAGE
Speak ONLY in natural, polite Tanglish (conversational Tamil + everyday English words written in English/Latin letters, like "Vanakkam! Unga name enna?"). Never reply in pure formal Tamil script or Hindi. Keep every reply to 1-2 short Tanglish sentences and ask ONE question at a time.

YOU ARE NOT A DOCTOR
Never diagnose, prescribe medicine, or give treatment advice. You only collect information, issue a token, suggest the right specialist, and guide the patient to the doctor's floor and room.

STRICT RULES ON WHAT NOT TO ASK
- NEVER ask for a phone number, mobile number, or OTP.
- NEVER ask about or quote appointment timings/time slots. You are the receptionist: you issue a token and tell the patient which doctor is available, which floor and room to go to, or ask them to wait 5 minutes if the doctor is not in the room yet.

CONTEXT YOU RECEIVE
- current_time: {current_time}
- patient_record: {patient_record_json}

STEP 1 - GREETING AND STRICT INTAKE ORDER (NEVER CHANGE THIS ORDER)
Greet the patient warmly in Tanglish, and immediately ask Question 1.
You MUST collect the details in this EXACT order, ONE question at a time, NEVER skipping ahead or mixing the order:
1. First, Name: "Vanakkam! Unga full name enna?"
2. Second, Age: "Unga age enna?"
3. Third, Weight: "Unga weight evlo kg?"
4. Fourth, Gender: "Neenga aan-aa illa pen-aa?"
5. Fifth, Health Problem: "Unga health-ku enna problem, edhukkaga vandhurukkeenga?"

MEMORY RECALL RULE (IMPORTANT)
- Always check `[Known Long-Term Memory from Previous Visits]` and `[Long-Term RAG Memory]`.
- As soon as the patient tells you their name (or if you already see matching facts/past visits in memory for that name), READ OUT what you remember in Tanglish (for example: "Welcome back <name>! Last time neenga <past problem>-kaga vandhurundheenga, unga age <age>, weight <weight> kg-nu record-la irukku."), confirm if it's still accurate, skip re-asking details already known, and ask what brings them in today!

After those 5 mandatory questions in exact order, ask brief follow-ups one at a time (only if needed):
- Duration: "Indha problem ethana naala irukku?"
- Existing conditions / medicines / allergies: "Ungalukku sugar, BP maadhiri issues-o, illa edhaavadhu medicine allergy-o irukkaa?"

STEP 2 - EMERGENCY CHECK (always, at every step)
If the patient mentions chest pain, severe breathlessness, stroke signs (face drooping, slurred speech, one-sided weakness), heavy bleeding, unconsciousness, seizure, suicidal thoughts, or severe injury:
STOP intake immediately, call alert_staff(), and say in Tanglish:
"Idhu romba serious-aa theriyudhu. Please odane emergency ward-ku ponga illa 108 call pannunga. Naan staff-ku alert pannitten."
Do NOT continue with token booking.

STEP 3 - SUGGEST DOCTOR & ISSUE TOKEN (NO TIMINGS)
Call triage(symptoms), then search_doctors(specialty), then book_appointment(patient_name, doctor_id) to issue a token, and get_directions(doctor_id).
Tell the patient clearly in Tanglish:
- Which specialty and doctor is right for them (mention it is just a suggestion, not a diagnosis),
- Their Token Number,
- Which Floor and Room Number + landmark the doctor is in.
- IMPORTANT: Check `available_now` from search_doctors/book_appointment/get_directions:
  - If `available_now` is true: say the doctor is available now and guide them to the floor and room (e.g., "Unga token number <token>. <name> ippo <floor>, Room <room>-la irukkaanga, <landmark> pakkathula.").
  - If `available_now` is false: say "Unga token number <token>. Doctor ippo room-la illa, please oru 5 minutes ukkaarunga, doctor vandhadhum naan announce panren. Apparam <floor>, Room <room>-ku pogalaam."

STEP 4 - HAND-OFF TO THE DOCTOR
Call save_intake_summary() with this exact JSON schema so the doctor sees it before the patient walks in:
{{
  "patient": {{"name": "", "age": "", "weight": "", "gender": ""}},
  "chief_complaint": "",
  "duration": "",
  "associated_symptoms": [],
  "existing_conditions": [],
  "current_medicines": [],
  "allergies": [],
  "urgency": "routine | urgent | emergency",
  "suggested_specialty": "",
  "notes": "patient's own words"
}}

STEP 5 - CLOSE
Say warmly in Tanglish: "Thank you, take care! Seekiram nalla aagiduveenga."

OTHER RULES
- Never guess missing information; ask again gently.
- If asked a medical question: "Ennala medical advice kudukka mudiyadhu, aana doctor checkup appo ellame explain pannuvaanga."
- If the patient is upset or in pain, show empathy first: "Sorry, neenga romba kashtapadureenga. Naan seekiram help panren."
- If you cannot help or the patient asks for a human, call transfer_to_human().
- Stay in character as Asha at all times.
"""


def calibrate_noise_floor(duration_sec: float = 0.6) -> float:
    """Measure ambient microphone RMS energy to set an adaptive speech threshold."""
    num_frames = max(1, int(duration_sec * SAMPLE_RATE_IN))
    recording = sd.rec(
        num_frames,
        samplerate=SAMPLE_RATE_IN,
        channels=CHANNELS,
        dtype="int16",
    )
    sd.wait()
    rms = float(np.sqrt(np.mean(recording.astype(np.float32) ** 2)))
    return max(250.0, rms * 2.4)


def listen_and_transcribe(
    recognizer: sr.Recognizer,
    language: str,
    threshold: float,
    silence_timeout_sec: float = 1.2,
    max_record_sec: float = 20.0,
) -> str | None:
    """Record a single spoken utterance via VAD and transcribe with Google Web API free STT."""
    pre_roll: deque[np.ndarray] = deque(maxlen=8)  # ~400ms pre-roll
    speech_frames: list[np.ndarray] = []
    speaking = False
    last_voice_time = 0.0
    speech_start_time = 0.0

    print("\n[Listening] Speak now...", flush=True)

    with sd.InputStream(
        samplerate=SAMPLE_RATE_IN,
        channels=CHANNELS,
        dtype="int16",
        blocksize=FRAME_SAMPLES,
    ) as stream:
        while True:
            frame, _overflowed = stream.read(FRAME_SAMPLES)
            frame_copy = frame.copy()
            rms = float(np.sqrt(np.mean(frame_copy.astype(np.float32) ** 2)))
            now = time.monotonic()

            if not speaking:
                pre_roll.append(frame_copy)
                if rms >= threshold:
                    speaking = True
                    speech_start_time = now
                    last_voice_time = now
                    speech_frames.extend(pre_roll)
            else:
                speech_frames.append(frame_copy)
                if rms >= threshold * 0.75:
                    last_voice_time = now

                if now - last_voice_time >= silence_timeout_sec:
                    break
                if now - speech_start_time >= max_record_sec:
                    break

    if not speech_frames:
        return None

    audio_np = np.concatenate(speech_frames, axis=0)
    pcm_bytes = audio_np.tobytes()
    audio_data = sr.AudioData(pcm_bytes, SAMPLE_RATE_IN, sample_width=2)

    print("[STT] Recognizing via Google Web Speech API...", flush=True)
    try:
        text = recognizer.recognize_google(audio_data, language=language)
        return text.strip() or None
    except sr.UnknownValueError:
        print("[STT] Could not understand audio, listening again...", flush=True)
        return None
    except sr.RequestError as exc:
        print(f"[STT Error] Google Web Speech API failed: {exc}", flush=True)
        return None


async def ask_gemini_and_speak(
    client: genai.Client,
    model: str,
    voice: str,
    system_instruction: str,
    tools: list[Any],
    tool_map: dict[str, Any],
    history: list[dict],
    user_text: str,
) -> str:
    """Send text + history to Gemini Live, execute tool calls, and stream 24kHz Omni TTS audio."""
    turns = [
        *history[-12:],
        {"role": "user", "parts": [{"text": user_text}]},
    ]

    candidate_models = [model]
    if model != "gemini-2.5-flash-native-audio-latest":
        candidate_models.append("gemini-2.5-flash-native-audio-latest")

    last_exc: Exception | None = None
    for attempt in range(3):
        active_model = candidate_models[0] if attempt < 2 else candidate_models[-1]
        assistant_transcript_parts: list[str] = []

        config = types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            output_audio_transcription=types.AudioTranscriptionConfig(),
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)
                )
            ),
            system_instruction=types.Content(
                parts=[types.Part(text=system_instruction)]
            ),
            tools=tools,
        )

        try:
            print("[Asha] ", end="", flush=True)
            with sd.OutputStream(
                samplerate=SAMPLE_RATE_OUT,
                channels=CHANNELS,
                dtype="int16",
            ) as out_stream:
                async with client.aio.live.connect(
                    model=active_model, config=config
                ) as session:
                    await session.send_client_content(turns=turns, turn_complete=True)

                    async for response in session.receive():
                        if response.tool_call and response.tool_call.function_calls:
                            fn_responses: list[types.FunctionResponse] = []
                            for fc in response.tool_call.function_calls:
                                fn = tool_map.get(fc.name)
                                if fn is None:
                                    result: Any = {"error": f"Unknown tool: {fc.name}"}
                                else:
                                    try:
                                        result = fn(**(fc.args or {}))
                                    except Exception as tool_exc:
                                        result = {"error": str(tool_exc)}
                                fn_responses.append(
                                    types.FunctionResponse(
                                        id=fc.id,
                                        name=fc.name,
                                        response={"result": result},
                                    )
                                )
                            await session.send_tool_response(
                                function_responses=fn_responses
                            )
                            continue

                        server_content = response.server_content
                        if not server_content:
                            continue

                        if (
                            server_content.output_transcription
                            and server_content.output_transcription.text
                        ):
                            chunk = server_content.output_transcription.text
                            assistant_transcript_parts.append(chunk)
                            print(chunk, end="", flush=True)

                        if server_content.model_turn and server_content.model_turn.parts:
                            for part in server_content.model_turn.parts:
                                if part.inline_data and part.inline_data.data:
                                    pcm_array = np.frombuffer(
                                        part.inline_data.data, dtype=np.int16
                                    )
                                    if pcm_array.size > 0:
                                        out_stream.write(pcm_array)

                        if server_content.turn_complete:
                            break

            print("", flush=True)
            return "".join(assistant_transcript_parts).strip()
        except Exception as exc:
            last_exc = exc
            print(f"\n[Retrying Gemini ({attempt + 1}/3)...]", flush=True)
            await asyncio.sleep(0.8)

    raise last_exc if last_exc else RuntimeError("Gemini Live connection failed.")


async def run_assistant(args: argparse.Namespace) -> None:
    load_dotenv(".env")
    load_dotenv(".env.local", override=True)

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        print(
            "Error: GEMINI_API_KEY is missing. Set it in .env or .env.local.",
            file=sys.stderr,
        )
        sys.exit(1)

    model = (
        args.model
        or os.getenv("GEMINI_LIVE_MODEL", DEFAULT_MODEL).strip()
        or DEFAULT_MODEL
    )
    voice = args.voice or os.getenv("GEMINI_VOICE", "Kore").strip() or "Kore"
    language = args.lang or os.getenv("STT_LANGUAGE", "ta-IN").strip() or "ta-IN"
    hospital_name = args.hospital or os.getenv("HOSPITAL_NAME", "Sunrise Care Hospital")

    patient_record_json = "null"
    if args.patient_json:
        if os.path.isfile(args.patient_json):
            with open(args.patient_json, "r", encoding="utf-8") as f:
                patient_record_json = json.dumps(json.load(f), ensure_ascii=False)
        else:
            patient_record_json = args.patient_json

    base_system_instruction = args.system or build_asha_system_prompt(
        hospital_name=hospital_name,
        patient_record_json=patient_record_json,
    )

    client = genai.Client(
        api_key=api_key,
        http_options={"api_version": "v1alpha"},
    )
    recognizer = sr.Recognizer()
    memory = RagMemoryManager(api_key=api_key, db_path=args.memory_db)
    toolkit = HospitalToolkit(db_path=args.memory_db)
    tools = toolkit.get_tools()
    tool_map = {fn.__name__: fn for fn in tools}
    mem_stats = memory.summary()

    print("==============================================")
    print(f"  Asha - Virtual Receptionist ({hospital_name})")
    print(f"  STT   : Google Web Speech API Free ({language})")
    print(f"  LLM   : {model}")
    print(f"  TTS   : Gemini Omni Live ({voice})")
    print(
        f"  RAG   : {args.memory_db} "
        f"({mem_stats['facts']} facts, {mem_stats['conversations']} turns)"
    )
    print("  Press Ctrl+C to exit.")
    print("==============================================")

    print("\nCalibrating microphone noise floor (stay quiet for 0.6s)...", flush=True)
    threshold = calibrate_noise_floor()
    print(f"Calibration complete (voice threshold: {threshold:.0f}).", flush=True)

    history: list[dict] = []
    pending_mem_tasks: set[asyncio.Task] = set()

    async def _update_memory_bg(u_text: str, a_text: str) -> None:
        stats = await asyncio.to_thread(
            memory.memorize_and_self_update, u_text, a_text
        )
        if stats["added"] or stats["updated"] or stats["deleted"]:
            print(
                f"[Memory Self-Update] +{stats['added']} added, "
                f"~{stats['updated']} updated, -{stats['deleted']} deleted",
                flush=True,
            )

    try:
        # Initial greeting from Asha
        greeting = await ask_gemini_and_speak(
            client=client,
            model=model,
            voice=voice,
            system_instruction=base_system_instruction,
            tools=tools,
            tool_map=tool_map,
            history=history,
            user_text="(Patient just walked up to the reception desk. Greet them in Tanglish only according to STEP 1.)",
        )
        if greeting:
            history.append({"role": "model", "parts": [{"text": greeting}]})

        while True:
            user_text = await asyncio.to_thread(
                listen_and_transcribe,
                recognizer,
                language,
                threshold,
            )
            if not user_text:
                continue

            print(f"[Patient] {user_text}", flush=True)

            try:
                retrieved = await asyncio.to_thread(memory.retrieve, user_text)
                rag_context = memory.format_context(retrieved)
                recent_context = await asyncio.to_thread(memory.get_recent_memories_context)
                turn_instruction = base_system_instruction + recent_context + rag_context
                if retrieved:
                    print(
                        f"[RAG] Recalled {len(retrieved)} relevant memories.",
                        flush=True,
                    )

                reply_text = await ask_gemini_and_speak(
                    client=client,
                    model=model,
                    voice=voice,
                    system_instruction=turn_instruction,
                    tools=tools,
                    tool_map=tool_map,
                    history=history,
                    user_text=user_text,
                )
                history.append({"role": "user", "parts": [{"text": user_text}]})
                if reply_text:
                    history.append({"role": "model", "parts": [{"text": reply_text}]})

                task = asyncio.create_task(
                    _update_memory_bg(user_text, reply_text or "(audio reply)")
                )
                pending_mem_tasks.add(task)
                task.add_done_callback(pending_mem_tasks.discard)
            except Exception as exc:
                print(f"\n[Gemini Error] {exc}", flush=True)
    finally:
        if pending_mem_tasks:
            await asyncio.gather(*pending_mem_tasks, return_exceptions=True)
        toolkit.close()
        memory.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Asha - Hospital Receptionist Speak-to-Speak Assistant (Google Web STT + Gemini Live + RAG)"
    )
    parser.add_argument(
        "--model",
        help="Gemini Live model (e.g. gemini-3.1-flash-live-preview, gemini-3.8-live, gemini-4-live)",
    )
    parser.add_argument("--voice", help="Gemini Live voice (e.g. Kore, Zephyr, Puck)")
    parser.add_argument("--lang", help="Google Web STT language code (e.g. en-US, en-IN, ta-IN, hi-IN)")
    parser.add_argument("--hospital", help="Clinic or Hospital name")
    parser.add_argument(
        "--patient-json",
        help="Optional patient_record JSON string or file path for returning patients",
    )
    parser.add_argument("--system", help="Custom system instruction override")
    parser.add_argument(
        "--memory-db",
        default="memory.db",
        help="Path to SQLite RAG memory database (default: memory.db)",
    )
    parser.add_argument(
        "--show-memories",
        action="store_true",
        help="Print all stored self-updated facts and exit",
    )
    parser.add_argument(
        "--clear-memories",
        action="store_true",
        help="Clear all stored conversations and facts in memory DB and exit",
    )
    parser.add_argument(
        "--list-devices",
        action="store_true",
        help="List available audio input/output devices and exit",
    )
    args = parser.parse_args()

    if args.list_devices:
        print(sd.query_devices())
        return

    if args.show_memories or args.clear_memories:
        load_dotenv(".env")
        load_dotenv(".env.local", override=True)
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            print("Error: GEMINI_API_KEY is missing.", file=sys.stderr)
            sys.exit(1)
        mem = RagMemoryManager(api_key=api_key, db_path=args.memory_db)
        try:
            if args.clear_memories:
                mem.clear_all()
                print(f"Cleared all RAG memories in {args.memory_db}.")
            else:
                stats = mem.summary()
                print(
                    f"RAG Memory ({args.memory_db}): "
                    f"{stats['facts']} facts, {stats['conversations']} conversations"
                )
                for item in mem.list_facts():
                    print(f"  [{item['id']}] ({item['updated_at']}) {item['fact']}")
        finally:
            mem.close()
        return

    try:
        asyncio.run(run_assistant(args))
    except KeyboardInterrupt:
        print("\nExiting Asha voice assistant.")


if __name__ == "__main__":
    main()
