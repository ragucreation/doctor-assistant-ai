import asyncio
import base64
import json
import os
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel

from assistant import DEFAULT_MODEL, build_asha_system_prompt
from hospital_tools import HospitalToolkit
from rag_memory import RagMemoryManager

load_dotenv(".env")
load_dotenv(".env.local", override=True)

API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
MODEL = os.getenv("GEMINI_LIVE_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
VOICE = os.getenv("GEMINI_VOICE", "Kore").strip() or "Kore"
HOSPITAL_NAME = os.getenv("HOSPITAL_NAME", "Sunrise Care Hospital").strip()
DB_PATH = os.getenv("MEMORY_DB", "memory.db").strip() or "memory.db"

app = FastAPI(title="Asha 3D Virtual Receptionist")

os.makedirs("static", exist_ok=True)
app.mount("/static", StaticFiles(directory="static"), name="static")

_memory: RagMemoryManager | None = None
_toolkit: HospitalToolkit | None = None


def get_memory() -> RagMemoryManager:
    global _memory
    if _memory is None:
        if not API_KEY:
            raise RuntimeError("GEMINI_API_KEY is missing in .env / .env.local")
        _memory = RagMemoryManager(api_key=API_KEY, db_path=DB_PATH)
    return _memory


def get_toolkit() -> HospitalToolkit:
    global _toolkit
    if _toolkit is None:
        _toolkit = HospitalToolkit(db_path=DB_PATH)
    return _toolkit


class HistoryItem(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    message: str
    history: list[HistoryItem] = []
    is_greeting: bool = False
    model: str | None = None
    voice: str | None = None


def sse_event(event: str, payload: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.get("/")
async def index() -> FileResponse:
    return FileResponse("static/index.html")


@app.get("/lara.vrm")
async def serve_vrm() -> FileResponse:
    if not os.path.isfile("lara.vrm"):
        raise HTTPException(status_code=404, detail="lara.vrm not found")
    return FileResponse("lara.vrm", media_type="model/gltf-binary")


@app.post("/api/chat")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    if not API_KEY:
        raise HTTPException(status_code=401, detail="GEMINI_API_KEY is missing")

    user_text = req.message.strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="message is required")

    memory = get_memory()
    toolkit = get_toolkit()
    tools = toolkit.get_tools()
    tool_map = {fn.__name__: fn for fn in tools}

    base_prompt = build_asha_system_prompt(hospital_name=HOSPITAL_NAME)
    recent_ctx = await asyncio.to_thread(memory.get_recent_memories_context)
    rag_ctx = ""
    if not req.is_greeting:
        retrieved = await asyncio.to_thread(memory.retrieve, user_text)
        rag_ctx = memory.format_context(retrieved)

    system_instruction = base_prompt + recent_ctx + rag_ctx

    turns = [
        {"role": h.role, "parts": [{"text": h.text}]}
        for h in req.history[-12:]
        if h.text.strip()
    ]
    turns.append({"role": "user", "parts": [{"text": user_text}]})

    async def event_generator():
        client = genai.Client(
            api_key=API_KEY,
            http_options={"api_version": "v1alpha"},
        )
        selected_model = (req.model or "").strip() or MODEL
        selected_voice = (req.voice or "").strip() or VOICE
        candidate_models = [selected_model]
        if selected_model != "gemini-2.5-flash-native-audio-latest":
            candidate_models.append("gemini-2.5-flash-native-audio-latest")

        last_exc: Exception | None = None
        for attempt in range(3):
            active_model = candidate_models[0] if attempt < 2 else candidate_models[-1]
            transcript_parts: list[str] = []
            config = types.LiveConnectConfig(
                response_modalities=[types.Modality.AUDIO],
                output_audio_transcription=types.AudioTranscriptionConfig(),
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(
                            voice_name=selected_voice
                        )
                    )
                ),
                system_instruction=types.Content(
                    parts=[types.Part(text=system_instruction)]
                ),
                tools=tools,
            )

            try:
                async with client.aio.live.connect(
                    model=active_model, config=config
                ) as session:
                    await session.send_client_content(
                        turns=turns, turn_complete=True
                    )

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
                                yield sse_event(
                                    "tool", {"name": fc.name, "result": result}
                                )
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

                        sc = response.server_content
                        if not sc:
                            continue

                        if sc.output_transcription and sc.output_transcription.text:
                            chunk = sc.output_transcription.text
                            transcript_parts.append(chunk)
                            yield sse_event("text", {"text": chunk})

                        if sc.model_turn and sc.model_turn.parts:
                            for part in sc.model_turn.parts:
                                if part.inline_data and part.inline_data.data:
                                    b64 = base64.b64encode(
                                        part.inline_data.data
                                    ).decode("ascii")
                                    yield sse_event("audio", {"data": b64})

                        if sc.turn_complete:
                            break

                full_reply = "".join(transcript_parts).strip()
                if not req.is_greeting and full_reply:
                    asyncio.create_task(
                        asyncio.to_thread(
                            memory.memorize_and_self_update, user_text, full_reply
                        )
                    )
                yield sse_event("done", {"ok": True})
                return
            except Exception as exc:
                last_exc = exc
                await asyncio.sleep(0.6)

        yield sse_event(
            "error",
            {"message": str(last_exc) if last_exc else "Gemini Live failed"},
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
