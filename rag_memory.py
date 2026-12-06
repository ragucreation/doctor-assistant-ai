from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import sqlite3
from typing import Any

from google import genai
from google.genai import types
import numpy as np

EMBED_MODEL = "gemini-embedding-001"
CONSOLIDATOR_MODEL = "gemini-3.1-flash-lite"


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
        # Use default v1beta client for embeddings and text generation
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
        values = resp.embeddings[0].values
        return _vec_to_bytes(values)

    def retrieve(
        self,
        query: str,
        top_facts: int = 6,
        top_conversations: int = 5,
        min_score: float = 0.20,
    ) -> list[RetrievedMemory]:
        """Retrieve top semantically relevant facts, keyword matches, and past conversations."""
        if not query.strip():
            return []

        query_vec = _bytes_to_vec(self._embed(query))
        words = [w.strip(".,!?\"'").lower() for w in query.split() if len(w.strip(".,!?\"'")) >= 3]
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

    def get_recent_memories_context(self, fact_limit: int = 10, conv_limit: int = 3) -> str:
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
                lines.append(f"- ({c['created_at']}) Patient: {c['user_text']} | Asha: {c['assistant_text']}")
        return "\n".join(lines)

    def format_context(self, memories: list[RetrievedMemory]) -> str:
        """Format retrieved memories into a concise system-prompt block."""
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
        return [
            {"id": fid, "fact": text} for _score, fid, text in scored[:limit]
        ]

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
            "You are a self-updating memory manager for a voice assistant.\n"
            "Analyze the latest conversation turn and compare it with existing stored facts.\n"
            "Extract any durable personal facts, preferences, goals, names, health context, "
            "or corrections worth remembering long-term.\n"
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
                            "DELETE FROM facts WHERE id = ?",
                            (fact_id,),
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
