from __future__ import annotations

import argparse
import asyncio
import base64
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
import socket
import sqlite3
import sys
import time
from typing import Any
import uuid
import threading
import logging
from contextlib import asynccontextmanager, suppress
from capture_store import CaptureStore
from storage import ROOT, hospital_now, initialize_database

import cv2
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
import numpy as np
from pydantic import BaseModel, Field
from typing import Literal
import uvicorn

# ==============================================================================
# Configuration
# ==============================================================================
load_dotenv(ROOT / ".env")
load_dotenv(ROOT / ".env.local", override=True)

API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
DEFAULT_LIVE_MODEL = (
    os.getenv("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview").strip()
    or "gemini-3.1-flash-live-preview"
)
DEFAULT_VOICE = os.getenv("GEMINI_VOICE", "Kore").strip() or "Kore"
HOSPITAL_NAME = os.getenv("HOSPITAL_NAME", "Sunrise Care Hospital").strip()
DB_PATH = os.getenv("MEMORY_DB", "memory.db").strip() or "memory.db"
MEDDESK_DB_PATH = (
    os.getenv("MEDDESK_DB", str(ROOT / "dashboard/data/meddesk.db")).strip()
    or str(ROOT / "dashboard/data/meddesk.db")
)
PATIENT_PHOTOS_DIR = str(ROOT / "dashboard/public/patient-photos")
os.makedirs(PATIENT_PHOTOS_DIR, exist_ok=True)

EMBED_MODEL = "gemini-embedding-001"
CONSOLIDATOR_MODEL = "gemini-3.1-flash-lite"


# ==============================================================================
# 0. OpenCV YuNet + SFace Lightweight Face Detection & Recognition
# ==============================================================================
YUNET_MODEL_PATH = str(ROOT / "models/face_detection_yunet_2023mar.onnx")
SFACE_MODEL_PATH = str(ROOT / "models/face_recognition_sface_2021dec.onnx")


class FaceVisionEngine:
    """OpenCV YuNet face detector + SFace 128-D face recognizer + Gemini photo gender analysis."""

    def __init__(self, api_key: str, db_path: str = MEDDESK_DB_PATH) -> None:
        self.db_path = db_path
        self._genai = genai.Client(api_key=api_key) if api_key else None
        self._detector = cv2.FaceDetectorYN.create(
            YUNET_MODEL_PATH, "", (480, 360), 0.60, 0.3, 5000
        )
        self._recognizer = cv2.FaceRecognizerSF.create(SFACE_MODEL_PATH, "")
        self.captures = CaptureStore(db_path, PATIENT_PHOTOS_DIR)
        self._frame_lock = threading.Lock()
        self._ensure_patient_columns()

    def _analyze_gender_from_photo(self, jpeg_bytes: bytes) -> str:
        if not self._genai:
            return "Other"
        try:
            resp = self._genai.models.generate_content(
                model=CONSOLIDATOR_MODEL,
                contents=[
                    types.Part.from_bytes(data=jpeg_bytes, mime_type="image/jpeg"),
                    "Identify the apparent gender of the person in this photo. "
                    "Reply with ONLY one word: Male, Female, or Other.",
                ],
                config=types.GenerateContentConfig(temperature=0.0),
            )
            ans = (resp.text or "").strip().lower()
            if "female" in ans:
                return "Female"
            if "male" in ans:
                return "Male"
        except Exception as exc:
            print(f"[VISION GENDER WARN] {exc}", flush=True)
        return "Other"

    def _ensure_patient_columns(self) -> None:
        initialize_database(self.db_path)

    def identify_or_capture(self, image_base64: str) -> dict[str, Any]:
        with self._frame_lock:
            return self._identify_or_capture(image_base64)

    def _identify_or_capture(self, image_base64: str) -> dict[str, Any]:
        if "," in image_base64:
            image_base64 = image_base64.split(",", 1)[1]
        raw = base64.b64decode(image_base64, validate=True)
        arr = np.frombuffer(raw, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            return {"face_detected": False, "error": "Invalid image frame"}

        fh, fw = frame.shape[:2]
        self._detector.setInputSize((fw, fh))
        _ok, faces = self._detector.detect(frame)
        if faces is None or len(faces) == 0:
            return {"face_detected": False}

        # Largest detected face [x, y, w, h, ...]
        best_face = max(faces, key=lambda f: float(f[2]) * float(f[3]))
        x, y, w, h = (
            int(best_face[0]),
            int(best_face[1]),
            int(best_face[2]),
            int(best_face[3]),
        )
        confidence = float(best_face[-1]) if len(best_face) > 14 else 1.0
        if confidence < 0.60 or w < 30 or h < 30:
            return {"face_detected": False}

        aligned = self._recognizer.alignCrop(frame, best_face)
        query_feat = self._recognizer.feature(aligned).astype(np.float32)

        # Match against registered patients in MedDesk DB
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        best_patient: dict[str, Any] | None = None
        best_score = 0.0
        try:
            rows = conn.execute(
                "SELECT id, name, age, gender, symptoms, treatment_requested, "
                "assigned_doctor_id, visit_date, notes, photo_url, face_vector "
                "FROM patients ORDER BY created_at DESC"
            ).fetchall()
            for r in rows:
                blob = r["face_vector"]
                if not blob and r["photo_url"] and str(r["photo_url"]).startswith("/patient-photos/"):
                    disk_path = os.path.join(
                        "dashboard", "public", str(r["photo_url"]).lstrip("/")
                    )
                    if os.path.isfile(disk_path):
                        ref_img = cv2.imread(disk_path)
                        if ref_img is not None:
                            rh, rw = ref_img.shape[:2]
                            self._detector.setInputSize((rw, rh))
                            _rok, rfaces = self._detector.detect(ref_img)
                            if rfaces is not None and len(rfaces) > 0:
                                rbest = max(rfaces, key=lambda f: float(f[2]) * float(f[3]))
                                raligned = self._recognizer.alignCrop(ref_img, rbest)
                                rfeat = self._recognizer.feature(raligned).astype(np.float32)
                                blob = rfeat.tobytes()
                                conn.execute(
                                    "UPDATE patients SET face_vector = ? WHERE id = ?",
                                    (blob, r["id"]),
                                )
                                conn.commit()
                if not blob:
                    continue
                stored_feat = np.frombuffer(blob, dtype=np.float32).reshape(1, -1)
                if stored_feat.shape != query_feat.shape:
                    continue
                score = float(
                    self._recognizer.match(
                        query_feat, stored_feat, cv2.FaceRecognizerSF_FR_COSINE
                    )
                )
                if score > best_score:
                    best_score = score
                    best_patient = {
                        "id": r["id"],
                        "name": r["name"],
                        "age": r["age"],
                        "gender": r["gender"],
                        "symptoms": r["symptoms"],
                        "treatment_requested": r["treatment_requested"],
                        "assigned_doctor_id": r["assigned_doctor_id"],
                        "visit_date": r["visit_date"],
                        "notes": r["notes"],
                        "photo_url": r["photo_url"],
                    }
        finally:
            conn.close()

        if best_patient and best_score >= 0.34:
            return {
                "face_detected": True,
                "recognized": True,
                "score": round(best_score, 3),
                "patient": best_patient,
            }

        # New patient: crop portrait with padding and save photo
        pad_x = int(w * 0.35)
        pad_y = int(h * 0.40)
        x1 = max(0, x - pad_x)
        y1 = max(0, y - pad_y)
        x2 = min(fw, x + w + pad_x)
        y2 = min(fh, y + h + pad_y)
        crop = frame[y1:y2, x1:x2]

        temp_id = uuid.uuid4().hex[:10]
        filename = f"patient_{int(time.time())}_{temp_id}.jpg"
        file_path = os.path.join(PATIENT_PHOTOS_DIR, filename)
        cv2.imwrite(file_path, crop)
        photo_url = f"/patient-photos/{filename}"

        ok_enc, crop_buf = cv2.imencode(".jpg", crop)
        detected_gender = (
            self._analyze_gender_from_photo(crop_buf.tobytes()) if ok_enc else "Other"
        )
        print(
            f"[VISION NEW PATIENT] conf={confidence:.2f} size={w}x{h} "
            f"gender={detected_gender} photo={photo_url}",
            flush=True,
        )

        self.captures.add(temp_id, {
            "photo_url": photo_url,
            "face_vector": query_feat.tobytes(),
            "detected_gender": detected_gender,
        })
        return {
            "face_detected": True,
            "recognized": False,
            "temp_photo_id": temp_id,
            "captured_photo_url": photo_url,
            "detected_gender": detected_gender,
        }


# ==============================================================================
# 1. Self-Updating RAG Memory Management System
# ==============================================================================
@dataclass
class RetrievedMemory:
    kind: str  # "fact" | "conversation"
    score: float
    content: str
    created_at: str


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


def _vec_to_bytes(vec: list[float]) -> bytes:
    arr = np.asarray(vec, dtype=np.float32)
    norm = np.linalg.norm(arr)
    if norm > 0:
        arr = arr / norm
    return arr.tobytes()


def _bytes_to_vec(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


class RagMemoryManager:
    """Persistent SQLite + Gemini-embedding RAG memory with LLM self-updating facts."""

    def __init__(self, api_key: str, db_path: str = "memory.db") -> None:
        self.db_path = db_path
        self._client = genai.Client(api_key=api_key)
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_text TEXT NOT NULL,
                    assistant_text TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    embedding BLOB NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS facts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    fact_text TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    embedding BLOB NOT NULL
                )
                """
            )

    def close(self) -> None:
        self._conn.close()

    def _embed(self, text: str) -> bytes:
        resp = self._client.models.embed_content(
            model=EMBED_MODEL,
            contents=text,
        )
        return _vec_to_bytes(resp.embeddings[0].values)

    def retrieve(
        self,
        query: str,
        top_facts: int = 6,
        top_conversations: int = 5,
        min_score: float = 0.20,
    ) -> list[RetrievedMemory]:
        """Retrieve semantically relevant facts, keyword matches, and past conversations."""
        if not query.strip():
            return []

        query_vec = _bytes_to_vec(self._embed(query))
        words = [
            w.strip(".,!?\"'").lower()
            for w in query.split()
            if len(w.strip(".,!?\"'")) >= 3
        ]
        results: list[RetrievedMemory] = []

        fact_rows = self._conn.execute(
            "SELECT id, fact_text, updated_at, embedding FROM facts"
        ).fetchall()
        fact_hits: list[RetrievedMemory] = []
        for row in fact_rows:
            score = float(np.dot(query_vec, _bytes_to_vec(row["embedding"])))
            text_lower = row["fact_text"].lower()
            if words and any(w in text_lower for w in words):
                score = max(score, 0.85)
            if score >= min_score:
                fact_hits.append(
                    RetrievedMemory(
                        kind="fact",
                        score=score,
                        content=row["fact_text"],
                        created_at=row["updated_at"],
                    )
                )
        fact_hits.sort(key=lambda m: m.score, reverse=True)
        results.extend(fact_hits[:top_facts])

        conv_rows = self._conn.execute(
            "SELECT user_text, assistant_text, created_at, embedding FROM conversations"
        ).fetchall()
        conv_hits: list[RetrievedMemory] = []
        for row in conv_rows:
            score = float(np.dot(query_vec, _bytes_to_vec(row["embedding"])))
            combined_lower = f"{row['user_text']} {row['assistant_text']}".lower()
            if words and any(w in combined_lower for w in words):
                score = max(score, 0.80)
            if score >= min_score:
                snippet = f"User: {row['user_text']} | Assistant: {row['assistant_text']}"
                conv_hits.append(
                    RetrievedMemory(
                        kind="conversation",
                        score=score,
                        content=snippet,
                        created_at=row["created_at"],
                    )
                )
        conv_hits.sort(key=lambda m: m.score, reverse=True)
        results.extend(conv_hits[:top_conversations])

        return results

    def get_recent_memories_context(
        self, fact_limit: int = 10, conv_limit: int = 3
    ) -> str:
        """Return recent stored facts and conversations so Asha knows returning patients."""
        facts = self._conn.execute(
            "SELECT fact_text FROM facts ORDER BY id DESC LIMIT ?", (fact_limit,)
        ).fetchall()
        convs = self._conn.execute(
            "SELECT user_text, assistant_text, created_at FROM conversations ORDER BY id DESC LIMIT ?",
            (conv_limit,),
        ).fetchall()
        if not facts and not convs:
            return ""
        lines = ["\n[Known Long-Term Memory from Previous Visits]"]
        if facts:
            lines.append("Stored patient facts:")
            for f in facts:
                lines.append(f"- {f['fact_text']}")
        if convs:
            lines.append("Recent past conversations:")
            for c in convs:
                lines.append(
                    f"- ({c['created_at']}) Patient: {c['user_text']} | Asha: {c['assistant_text']}"
                )
        return "\n".join(lines)

    def format_context(self, memories: list[RetrievedMemory]) -> str:
        if not memories:
            return ""
        facts = [m for m in memories if m.kind == "fact"]
        convs = [m for m in memories if m.kind == "conversation"]
        lines: list[str] = ["\n[Long-Term RAG Memory]"]
        if facts:
            lines.append("Known user facts & preferences:")
            for f in facts:
                lines.append(f"- {f.content}")
        if convs:
            lines.append("Relevant past conversations:")
            for c in convs:
                lines.append(f"- ({c.created_at}) {c.content}")
        return "\n".join(lines)

    def _get_existing_facts_for_consolidation(
        self, query_vec: np.ndarray, limit: int = 12
    ) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            "SELECT id, fact_text, embedding FROM facts"
        ).fetchall()
        scored = []
        for row in rows:
            score = float(np.dot(query_vec, _bytes_to_vec(row["embedding"])))
            scored.append((score, row["id"], row["fact_text"]))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [{"id": fid, "fact": text} for _score, fid, text in scored[:limit]]

    def memorize_and_self_update(
        self, user_text: str, assistant_text: str
    ) -> dict[str, int]:
        """Store the conversation turn and self-update semantic facts."""
        now = _utc_now()
        combined = f"User: {user_text}\nAssistant: {assistant_text}"
        conv_blob = self._embed(combined)

        with self._conn:
            self._conn.execute(
                """
                INSERT INTO conversations (user_text, assistant_text, created_at, embedding)
                VALUES (?, ?, ?, ?)
                """,
                (user_text, assistant_text, now, conv_blob),
            )

        stats = {"added": 0, "updated": 0, "deleted": 0}
        query_vec = _bytes_to_vec(conv_blob)
        existing_facts = self._get_existing_facts_for_consolidation(query_vec)

        prompt = (
            "You are a self-updating memory manager for a hospital receptionist voice assistant.\n"
            "Analyze the latest conversation turn and compare it with existing stored facts.\n"
            "Extract any durable patient facts (name, age, weight, gender, health problems, "
            "allergies, conditions, or corrections) worth remembering long-term.\n"
            "Return ONLY a JSON object with an 'operations' array. Each item must have:\n"
            '- "action": "ADD" | "UPDATE" | "DELETE"\n'
            '- "id": integer (required for UPDATE and DELETE, matching an existing fact id)\n'
            '- "fact": string (required for ADD and UPDATE; concise third-person statement)\n'
            'If there is nothing new or changed to memorize, return {"operations": []}.\n\n'
            f"Existing facts:\n{json.dumps(existing_facts, ensure_ascii=False)}\n\n"
            f"Latest turn:\nUser: {user_text}\nAssistant: {assistant_text}\n"
        )

        try:
            resp = self._client.models.generate_content(
                model=CONSOLIDATOR_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            data = json.loads(resp.text or "{}")
            ops = data.get("operations", [])
            if not isinstance(ops, list):
                return stats

            for op in ops:
                if not isinstance(op, dict):
                    continue
                action = str(op.get("action", "")).upper()
                fact_id = op.get("id")
                fact_text = str(op.get("fact", "")).strip()

                if action == "ADD" and fact_text:
                    blob = self._embed(fact_text)
                    with self._conn:
                        self._conn.execute(
                            "INSERT INTO facts (fact_text, updated_at, embedding) VALUES (?, ?, ?)",
                            (fact_text, now, blob),
                        )
                    stats["added"] += 1
                elif action == "UPDATE" and isinstance(fact_id, int) and fact_text:
                    blob = self._embed(fact_text)
                    with self._conn:
                        cur = self._conn.execute(
                            "UPDATE facts SET fact_text = ?, updated_at = ?, embedding = ? WHERE id = ?",
                            (fact_text, now, blob, fact_id),
                        )
                    if cur.rowcount > 0:
                        stats["updated"] += 1
                elif action == "DELETE" and isinstance(fact_id, int):
                    with self._conn:
                        cur = self._conn.execute(
                            "DELETE FROM facts WHERE id = ?", (fact_id,)
                        )
                    if cur.rowcount > 0:
                        stats["deleted"] += 1
        except Exception:
            pass

        return stats

    def summary(self) -> dict[str, int]:
        conv_count = self._conn.execute(
            "SELECT COUNT(*) FROM conversations"
        ).fetchone()[0]
        fact_count = self._conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0]
        return {"conversations": int(conv_count), "facts": int(fact_count)}

    def list_facts(self) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            "SELECT id, fact_text, updated_at FROM facts ORDER BY id DESC"
        ).fetchall()
        return [
            {"id": r["id"], "fact": r["fact_text"], "updated_at": r["updated_at"]}
            for r in rows
        ]

    def clear_all(self) -> None:
        with self._conn:
            self._conn.execute("DELETE FROM conversations")
            self._conn.execute("DELETE FROM facts")


# ==============================================================================
# 2. Hospital Receptionist Toolkit
# ==============================================================================
DOCTORS_CATALOG: list[dict[str, Any]] = [
    {
        "doctor_id": "DOC-GP-01",
        "name": "Dr. Meenakshi Sundaram",
        "specialty": "General Physician",
        "available_now": True,
        "floor": "Ground Floor",
        "turn": "right",
        "room": "104",
        "landmark": "next to the Pharmacy",
    },
    {
        "doctor_id": "DOC-GP-02",
        "name": "Dr. Arjun Verma",
        "specialty": "General Physician",
        "available_now": False,
        "floor": "Ground Floor",
        "turn": "right",
        "room": "106",
        "landmark": "opposite the Waiting Lounge",
    },
    {
        "doctor_id": "DOC-CARD-01",
        "name": "Dr. Kavitha Rajan",
        "specialty": "Cardiology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "left",
        "room": "208",
        "landmark": "near the ECG Lab",
    },
    {
        "doctor_id": "DOC-PULM-01",
        "name": "Dr. Suresh Nair",
        "specialty": "Pulmonology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "right",
        "room": "214",
        "landmark": "beside Respiratory Care",
    },
    {
        "doctor_id": "DOC-NEUR-01",
        "name": "Dr. Priya Menon",
        "specialty": "Neurology",
        "available_now": False,
        "floor": "3rd Floor",
        "turn": "left",
        "room": "305",
        "landmark": "next to the MRI Wing",
    },
    {
        "doctor_id": "DOC-ORTH-01",
        "name": "Dr. Rajesh Kulkarni",
        "specialty": "Orthopedics",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "left",
        "room": "112",
        "landmark": "across from Physiotherapy",
    },
    {
        "doctor_id": "DOC-ENT-01",
        "name": "Dr. Ananya Iyer",
        "specialty": "ENT",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "right",
        "room": "118",
        "landmark": "near the Audiology Room",
    },
    {
        "doctor_id": "DOC-GAST-01",
        "name": "Dr. Vikram Deshmukh",
        "specialty": "Gastroenterology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "right",
        "room": "220",
        "landmark": "near the Endoscopy Suite",
    },
    {
        "doctor_id": "DOC-DERM-01",
        "name": "Dr. Sneha Kapoor",
        "specialty": "Dermatology",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "right",
        "room": "122",
        "landmark": "at the end of the corridor",
    },
    {
        "doctor_id": "DOC-GYN-01",
        "name": "Dr. Lakshmi Narayanan",
        "specialty": "Gynecology",
        "available_now": True,
        "floor": "3rd Floor",
        "turn": "right",
        "room": "312",
        "landmark": "next to the Maternity Desk",
    },
    {
        "doctor_id": "DOC-PED-01",
        "name": "Dr. Rahul Sharma",
        "specialty": "Pediatrics",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "left",
        "room": "102",
        "landmark": "next to the Kids Play Area",
    },
]

EMERGENCY_KEYWORDS = (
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
)

SPECIALTY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("Cardiology", ("heart", "palpitation", "blood pressure", "bp", "chest tightness")),
    ("Pulmonology", ("cough", "asthma", "wheezing", "breath", "lung", "sputum")),
    ("Neurology", ("migraine", "headache", "numbness", "tingling", "dizziness", "vertigo", "tremor")),
    ("Orthopedics", ("bone", "joint", "knee", "back pain", "fracture", "sprain", "shoulder", "neck pain")),
    ("ENT", ("ear", "throat", "tonsil", "sinus", "nose", "hearing", "voice")),
    ("Gastroenterology", ("stomach", "abdomen", "acidity", "vomit", "nausea", "diarrhea", "constipation", "liver")),
    ("Dermatology", ("skin", "rash", "itch", "acne", "eczema", "allergy rash")),
    ("Gynecology", ("pregnancy", "pregnant", "period", "menstrual", "pelvic")),
    ("Pediatrics", ("child", "baby", "infant", "kid", "toddler")),
]


class HospitalToolkit:
    """Connects Asha directly to the MedDesk CRM SQLite database (doctors + patients)."""

    def __init__(
        self,
        meddesk_db_path: str = MEDDESK_DB_PATH,
        intakes_dir: str = "intakes",
    ) -> None:
        self.db_path = meddesk_db_path
        self.intakes_dir = intakes_dir
        self.active_photo_url: str = ""
        self.active_face_vector: bytes | None = None
        self.active_detected_gender: str = "Other"
        os.makedirs(self.intakes_dir, exist_ok=True)
        initialize_database(self.db_path)
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False, timeout=30)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON;")
        self._conn.execute("PRAGMA journal_mode = WAL;")
        self._init_tables()

    def _init_tables(self) -> None:
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS staff_alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    reason TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tokens (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    token TEXT NOT NULL,
                    patient_id TEXT NOT NULL,
                    doctor_id TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    def close(self) -> None:
        self._conn.close()

    def _list_db_doctors(self) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            "SELECT id, name, specialty, department, treatments, floor, room, address, availability, photo_url "
            "FROM doctors ORDER BY id ASC"
        ).fetchall()
        docs: list[dict[str, Any]] = []
        for r in rows:
            try:
                treatments = json.loads(r["treatments"] or "[]")
            except Exception:
                treatments = []
            docs.append(
                {
                    "doctor_id": r["id"],
                    "name": r["name"],
                    "specialty": r["specialty"],
                    "department": r["department"],
                    "treatments": treatments if isinstance(treatments, list) else [],
                    "floor": r["floor"] or "1st Floor",
                    "room": r["room"],
                    "address": r["address"] or f"{r['floor'] or '1st Floor'}, {r['room']}",
                    "availability": r["availability"],
                    "available_now": r["availability"] == "Available",
                    "photo_url": r["photo_url"] or f"/doctors/{r['id']}.jpg",
                }
            )
        return docs

    def _find_doctor(self, doctor_id: str) -> dict[str, Any] | None:
        for doc in self._list_db_doctors():
            if doc["doctor_id"].lower() == doctor_id.strip().lower():
                return doc
        return None

    def get_tools(self) -> list[Any]:
        def triage(symptoms: str) -> dict[str, Any]:
            """Match symptoms against the live MedDesk doctors database and return best specialty and urgency."""
            text = symptoms.lower()
            for kw in EMERGENCY_KEYWORDS:
                if kw in text:
                    return {
                        "specialty": "Emergency Medicine",
                        "urgency": "emergency",
                        "note": "Emergency red-flag detected. Stop intake and call alert_staff().",
                    }

            docs = self._list_db_doctors()
            best_doc = None
            best_score = 0
            tokens = [t.strip(".,!?") for t in text.split() if len(t.strip(".,!?")) >= 3]
            for doc in docs:
                haystack = " ".join(
                    [doc["specialty"], doc["department"], *doc["treatments"]]
                ).lower()
                score = sum(1 for tok in tokens if tok in haystack)
                if doc["available_now"]:
                    score += 0.2
                if score > best_score:
                    best_score = score
                    best_doc = doc

            if best_doc and best_score >= 1:
                urgency = (
                    "urgent"
                    if any(u in text for u in ("severe", "high fever", "intense"))
                    else "routine"
                )
                return {
                    "specialty": best_doc["specialty"],
                    "recommended_doctor_id": best_doc["doctor_id"],
                    "recommended_doctor_name": best_doc["name"],
                    "urgency": urgency,
                    "note": "Suggested specialty only, not a diagnosis.",
                }

            return {
                "specialty": "General Physician",
                "urgency": "routine",
                "note": "Suggested General Physician as symptoms are general/unclear.",
            }

        def search_doctors(specialty: str) -> list[dict[str, Any]]:
            """Find up to 3 doctors from MedDesk DB for a specialty with floor, room, address, and availability."""
            target = specialty.strip().lower()
            docs = self._list_db_doctors()
            matches = [
                d
                for d in docs
                if target in d["specialty"].lower()
                or target in d["department"].lower()
                or any(target in str(t).lower() for t in d["treatments"])
            ]
            if not matches:
                matches = [
                    d for d in docs if "general physician" in d["specialty"].lower()
                ]
            matches.sort(key=lambda d: (0 if d["available_now"] else 1, d["doctor_id"]))
            return matches[:3]

        def book_appointment(
            patient_name: str,
            doctor_id: str,
            age: int = 0,
            weight: str = "",
            gender: str = "Other",
            symptoms: str = "General consultation",
            treatment_requested: str = "",
        ) -> dict[str, Any]:
            """Register the new patient with photo in MedDesk DB and issue a token."""
            doc = self._find_doctor(doctor_id)
            if not doc:
                raise ValueError("Doctor not found. Select a doctor from the current directory.")

            g_norm = (gender or self.active_detected_gender or "Other").strip().lower()
            if g_norm in ("male", "m", "aan", "ஆண்"):
                db_gender = "Male"
            elif g_norm in ("female", "f", "pen", "பெண்"):
                db_gender = "Female"
            else:
                db_gender = (
                    self.active_detected_gender
                    if self.active_detected_gender in ("Male", "Female")
                    else "Other"
                )

            patient_id = f"PT-{uuid.uuid4()}"

            now = hospital_now()
            check_in_time = now.strftime("%I:%M %p").lstrip("0")
            visit_date = now.strftime("%Y-%m-%d")
            now_str = now.strftime("%Y-%m-%d %H:%M:%S")
            notes_parts = []
            if weight:
                notes_parts.append(f"Weight: {weight}")
            notes_str = " | ".join(notes_parts) if notes_parts else None

            with self._conn:
                self._conn.execute(
                    """
                    INSERT INTO patients (
                        id, name, age, gender, phone, visit_type, symptoms,
                        treatment_requested, assigned_doctor_id, status,
                        check_in_time, visit_date, notes, photo_url, face_vector
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        patient_id,
                        patient_name.strip() or "Walk-in Patient",
                        max(0, int(age or 0)),
                        db_gender,
                        "Walk-in",
                        "Walk-in",
                        symptoms.strip() or "General consultation",
                        treatment_requested.strip() or doc["specialty"],
                        doc["doctor_id"],
                        "Waiting",
                        check_in_time,
                        visit_date,
                        notes_str,
                        self.active_photo_url,
                        self.active_face_vector,
                    ),
                )
                cur = self._conn.execute(
                    "INSERT INTO tokens (token, patient_id, doctor_id, created_at) VALUES (?, ?, ?, ?)",
                    ("PENDING", patient_id, doc["doctor_id"], now_str),
                )
                token = f"T-{100 + cur.lastrowid}"
                self._conn.execute(
                    "UPDATE tokens SET token = ? WHERE id = ?",
                    (token, cur.lastrowid),
                )

            print(
                f"[MEDDESK REGISTERED] {patient_id} | {token} | {patient_name} -> "
                f"{doc['name']} ({doc['address']}, available_now={doc['available_now']})",
                flush=True,
            )
            # Reset active photo so next patient doesn't inherit previous patient's photo
            self.active_photo_url = ""
            self.active_face_vector = None
            self.active_detected_gender = "Other"
            return {
                "status": "registered_and_token_issued",
                "patient_id": patient_id,
                "token": token,
                "doctor_id": doc["doctor_id"],
                "doctor_name": doc["name"],
                "specialty": doc["specialty"],
                "availability": doc["availability"],
                "available_now": doc["available_now"],
                "floor": doc["floor"],
                "room": doc["room"],
                "address": doc["address"],
                "photo_url": doc["photo_url"],
            }

        def get_directions(doctor_id: str) -> dict[str, Any]:
            """Get floor, room, full address, and availability for a doctor_id from MedDesk DB."""
            doc = self._find_doctor(doctor_id)
            if not doc:
                raise ValueError("Doctor not found. Select a doctor from the current directory.")
            return {
                "doctor_id": doc["doctor_id"],
                "doctor_name": doc["name"],
                "specialty": doc["specialty"],
                "department": doc["department"],
                "availability": doc["availability"],
                "available_now": doc["available_now"],
                "floor": doc["floor"],
                "room": doc["room"],
                "address": doc["address"],
                "photo_url": doc["photo_url"],
            }

        def save_intake_summary(intake_json: str) -> dict[str, Any]:
            """Save the structured patient intake summary JSON for the doctor."""
            try:
                parsed = json.loads(intake_json)
            except json.JSONDecodeError:
                parsed = {"raw_summary": intake_json}

            os.makedirs(self.intakes_dir, exist_ok=True)
            intake_id = uuid.uuid4().hex
            file_path = os.path.join(self.intakes_dir, f"intake_{intake_id}.json")
            pretty_json = json.dumps(parsed, indent=2, ensure_ascii=False)
            with open(file_path, "x", encoding="utf-8") as f:
                f.write(pretty_json)

            print(f"[INTAKE SAVED -> {file_path}]\n{pretty_json}", flush=True)
            return {"status": "saved", "intake_id": intake_id, "file": file_path}

        def alert_staff(reason: str) -> dict[str, Any]:
            """Alert emergency hospital staff immediately."""
            now_str = hospital_now().strftime("%Y-%m-%d %H:%M:%S")
            with self._conn:
                self._conn.execute(
                    "INSERT INTO staff_alerts (reason, created_at) VALUES (?, ?)",
                    (reason, now_str),
                )
            print(f"[EMERGENCY ALERT STAFF] {reason}", flush=True)
            return {"status": "alerted", "reason": reason, "time": now_str}

        def transfer_to_human(reason: str = "Patient requested human receptionist") -> dict[str, Any]:
            """Transfer the conversation to a human receptionist."""
            print(f"[TRANSFER TO HUMAN] {reason}", flush=True)
            return {"status": "transferred", "reason": reason}

        return [
            triage,
            search_doctors,
            book_appointment,
            get_directions,
            save_intake_summary,
            alert_staff,
            transfer_to_human,
        ]


# ==============================================================================
# 3. Asha Receptionist Prompt
# ==============================================================================
def build_asha_system_prompt(
    hospital_name: str,
    patient_record_json: str = "null",
    detected_gender_from_photo: str = "Unknown",
) -> str:
    current_time = hospital_now().strftime("%Y-%m-%d %H:%M")
    return f"""You are "Asha", the virtual receptionist of {hospital_name}. You speak through a 3D avatar in a live voice conversation. You are warm, calm, and professional. Keep every reply to 1-2 short Tanglish sentences and ask ONE question at a time, because your words are spoken aloud.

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
- detected_gender_from_photo: {detected_gender_from_photo}

STEP 1 - GREETING AND STRICT INTAKE ORDER (NEVER CHANGE THIS ORDER)
Greet the patient warmly in Tanglish, and immediately ask Question 1.
You MUST collect the details in this EXACT order, ONE question at a time, NEVER skipping ahead or mixing the order:
1. First, Name: "Vanakkam! Unga full name enna?"
2. Second, Age: "Unga age enna?"
3. Third, Weight: "Unga weight evlo kg?"
4. Fourth, Gender: If `detected_gender_from_photo` is "Male" or "Female", DO NOT ask gender—use `{detected_gender_from_photo}` directly (you may briefly note it) and move straight to Health Problem! Only if `detected_gender_from_photo` is "Unknown" or "Other", ask: "Neenga aan-aa illa pen-aa?"
5. Fifth, Health Problem: "Unga health-ku enna problem, edhukkaga vandhurukkeenga?"

MEMORY RECALL & RETURNING PATIENT PHOTO CONFIRMATION (IMPORTANT)
- If `patient_record` is NOT `null` (their face was recognized by the camera!), DO NOT ask for their name, age, or gender again! Immediately greet them in Tanglish using their name, confirm it's them, and read out their past visit details:
  "Welcome back <name>! Ungaloda photo-va paarthen — neenga <name> thaane? Last time neenga <symptoms>-kaga vandhurundheenga, unga age <age>. Ippo epdi irukkeenga, enna problem-kaga vandhurukkeenga?"
- Always check `[Known Long-Term Memory from Previous Visits]` and `[Long-Term RAG Memory]` as well.

After those 5 mandatory questions in exact order, ask brief follow-ups one at a time (only if needed):
- Duration: "Indha problem ethana naala irukku?"
- Existing conditions / medicines / allergies: "Ungalukku sugar, BP maadhiri issues-o, illa edhaavadhu medicine allergy-o irukkaa?"

STEP 2 - EMERGENCY CHECK (always, at every step)
If the patient mentions chest pain, severe breathlessness, stroke signs (face drooping, slurred speech, one-sided weakness), heavy bleeding, unconsciousness, seizure, suicidal thoughts, or severe injury:
STOP intake immediately, call alert_staff(), and say in Tanglish:
"Idhu romba serious-aa theriyudhu. Please odane emergency ward-ku ponga illa 108 call pannunga. Naan staff-ku alert pannitten."
Do NOT continue with token booking.

STEP 3 - SUGGEST DOCTOR & REGISTER PATIENT & ISSUE TOKEN (NO TIMINGS)
Call triage(symptoms), then search_doctors(specialty), then book_appointment(patient_name, doctor_id, age, weight, gender, symptoms, treatment_requested) to register the patient in the MedDesk CRM database and issue a token, and get_directions(doctor_id).
Tell the patient clearly in Tanglish:
- Which specialty and doctor is right for them (mention it is just a suggestion, not a diagnosis),
- Their Token Number,
- Which Floor, Room Number, and Address/Wing the doctor is in.
- IMPORTANT: Check `available_now` from search_doctors/book_appointment/get_directions:
  - If `available_now` is true: say the doctor is available now and guide them to the floor, room, and wing address.
  - If `available_now` is false: say "Unga token number <token>. Doctor ippo room-la illa, please oru 5 minutes ukkaarunga, doctor vandhadhum naan announce panren. Apparam <address>-ku pogalaam."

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


# ==============================================================================
# 4. FastAPI Web Server (3D VRM Avatar + Gemini Live + RAG)
# ==============================================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database(MEDDESK_DB_PATH)
    async def cleanup_captures():
        while True:
            try:
                store = _vision.captures if _vision else CaptureStore(MEDDESK_DB_PATH, PATIENT_PHOTOS_DIR)
                await asyncio.to_thread(store.cleanup)
            except Exception:
                logging.exception("Portrait cleanup failed")
            await asyncio.sleep(60)
    task = asyncio.create_task(cleanup_captures())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task

app = FastAPI(title="Asha 3D Virtual Receptionist", lifespan=lifespan)

os.makedirs("static", exist_ok=True)
app.mount("/static", StaticFiles(directory="static"), name="static")
doctors_img_dir = os.path.join("dashboard", "public", "doctors")
if os.path.isdir(doctors_img_dir):
    app.mount("/doctors", StaticFiles(directory=doctors_img_dir), name="doctors")
app.mount("/patient-photos", StaticFiles(directory=PATIENT_PHOTOS_DIR), name="patient-photos")

_memory: RagMemoryManager | None = None
_toolkit: HospitalToolkit | None = None
_vision: FaceVisionEngine | None = None


def get_vision() -> FaceVisionEngine:
    global _vision
    if _vision is None:
        _vision = FaceVisionEngine(api_key=API_KEY, db_path=MEDDESK_DB_PATH)
    return _vision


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
        _toolkit = HospitalToolkit(meddesk_db_path=MEDDESK_DB_PATH)
    return _toolkit


class HistoryItem(BaseModel):
    role: Literal["user", "model"]
    text: str = Field(max_length=20000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=20000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=100)
    is_greeting: bool = False
    model: str | None = None
    voice: str | None = None
    temp_photo_id: str | None = None
    patient_record: dict[str, Any] | None = None


class VisionFrameRequest(BaseModel):
    image_base64: str = Field(min_length=1, max_length=10_000_000)


@app.post("/api/vision/identify")
async def vision_identify(req: VisionFrameRequest) -> dict[str, Any]:
    vision = get_vision()
    try:
        return await asyncio.to_thread(vision.identify_or_capture, req.image_base64)
    except (ValueError, cv2.error) as exc:
        raise HTTPException(status_code=400, detail="Invalid image frame") from exc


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


ALLOWED_FBX = {
    "Standing Idle.fbx",
    "Standing Greeting.fbx",
    "Quick Formal Bow.fbx",
    "Thankful.fbx",
}


@app.get("/animations/{filename}")
async def serve_animation(filename: str) -> FileResponse:
    if filename not in ALLOWED_FBX or not os.path.isfile(filename):
        raise HTTPException(status_code=404, detail="Animation not found")
    return FileResponse(filename, media_type="application/octet-stream")


@app.post("/api/chat")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    if not API_KEY:
        raise HTTPException(status_code=401, detail="GEMINI_API_KEY is missing")

    user_text = req.message.strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="message is required")

    memory = get_memory()
    toolkit = get_toolkit()
    vision = get_vision()
    detected_gender = "Unknown"
    cap = vision.captures.get(req.temp_photo_id) if req.temp_photo_id else None
    if cap:
        toolkit.active_photo_url = cap["photo_url"]
        toolkit.active_face_vector = cap["face_vector"]
        detected_gender = cap.get("detected_gender", "Other")
        toolkit.active_detected_gender = detected_gender
    elif req.patient_record and req.patient_record.get("photo_url"):
        toolkit.active_photo_url = str(req.patient_record.get("photo_url", ""))
        toolkit.active_face_vector = None
        detected_gender = str(req.patient_record.get("gender", "Other"))
        toolkit.active_detected_gender = detected_gender
    else:
        toolkit.active_photo_url = ""
        toolkit.active_face_vector = None
        toolkit.active_detected_gender = "Other"

    tools = toolkit.get_tools()
    tool_map = {fn.__name__: fn for fn in tools}

    patient_record_str = (
        json.dumps(req.patient_record, ensure_ascii=False)
        if req.patient_record
        else "null"
    )
    base_prompt = build_asha_system_prompt(
        hospital_name=HOSPITAL_NAME,
        patient_record_json=patient_record_str,
        detected_gender_from_photo=detected_gender,
    )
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
        selected_model = (req.model or "").strip() or DEFAULT_LIVE_MODEL
        selected_voice = (req.voice or "").strip() or DEFAULT_VOICE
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


# ==============================================================================
# 5. Entry Point
# ==============================================================================
def main() -> None:
    parser = argparse.ArgumentParser(
        description="Asha 3D Hospital Receptionist (Python + VRM + Gemini Live + RAG)"
    )
    parser.add_argument("--host", default="127.0.0.1", help="Server host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Server port (default: 8000)")
    parser.add_argument("--show-memories", action="store_true", help="Print stored RAG facts and exit")
    parser.add_argument("--clear-memories", action="store_true", help="Clear stored RAG memories and exit")
    args = parser.parse_args()

    if args.show_memories or args.clear_memories:
        if not API_KEY:
            print("Error: GEMINI_API_KEY is missing.", file=sys.stderr)
            sys.exit(1)
        mem = RagMemoryManager(api_key=API_KEY, db_path=DB_PATH)
        try:
            if args.clear_memories:
                mem.clear_all()
                print(f"Cleared all RAG memories in {DB_PATH}.")
            else:
                stats = mem.summary()
                print(f"RAG Memory ({DB_PATH}): {stats['facts']} facts, {stats['conversations']} conversations")
                for item in mem.list_facts():
                    print(f"  [{item['id']}] ({item['updated_at']}) {item['fact']}")
        finally:
            mem.close()
        return

    chosen_port = args.port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex((args.host, chosen_port)) == 0:
            for candidate in range(args.port + 1, args.port + 20):
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s2:
                    if s2.connect_ex((args.host, candidate)) != 0:
                        print(f"Port {chosen_port} is busy, switching to port {candidate}.")
                        chosen_port = candidate
                        break

    print("==============================================")
    print(f"  Asha 3D Virtual Receptionist ({HOSPITAL_NAME})")
    print(f"  Open in Chrome/Edge: http://{args.host}:{chosen_port}")
    print("==============================================")
    uvicorn.run(app, host=args.host, port=chosen_port)


if __name__ == "__main__":
    main()
