# Asha hospital receptionist

Local hospital reception prototype: a Python/FastAPI avatar and voice service,
plus a Next.js dashboard backed by the same SQLite database.

## Setup on Windows

Use Python 3.14 and Node.js 24 or newer. Python dependencies are pinned
in `requirements.txt` and transitive versions in `requirements.lock` (tested on
Windows/Python 3.14). JavaScript dependencies use `dashboard/package-lock.json`.

From the project root in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set GEMINI_API_KEY in .env; do not commit it.
.\.venv\Scripts\python.exe storage.py
Set-Location dashboard
npm ci
npm run dev
```

In another terminal at the project root:

```powershell
.\.venv\Scripts\python.exe main.py
```

Open the avatar at http://127.0.0.1:8000 and dashboard at
http://localhost:3000. Allow camera and microphone access when using the avatar.
The `models/` ONNX files, `lara.vrm`, and root FBX animations are required for
face recognition and animation. The avatar also loads Three.js from a CDN.
Gemini and browser speech recognition need internet connectivity.

Either app can initialize/migrate an empty database. The dashboard seeds the
doctor directory on its first database request; configure doctors there before
asking the avatar to book a visit. An unknown doctor is rejected.

`main.py` is the integrated entry point. `assistant.py` and `web_server.py`
are legacy standalone entry points with a separate appointment workflow.

## Data and migrations

- Shared CRM: `dashboard/data/meddesk.db`. Set `MEDDESK_DB` to the same **absolute**
  path in root `.env` and dashboard `.env.local` to override it.
- Voice memory: `memory.db` (`MEMORY_DB` override).
- Patient portraits: `dashboard/public/patient-photos/`.
- Intake summaries: `intakes/`; new filenames use UUIDs to avoid overwrites.
- New doctor/patient IDs use UUIDs; existing IDs remain valid.
- Hospital calendar dates and check-in times use Asia/Kolkata in both apps,
  independent of the machine's timezone. Existing dates are not rewritten.

Migrations are transactional and serialized between writers. Token references
use foreign keys with `ON DELETE SET NULL`, preserving historical tokens after
record deletion. Legacy broken references are copied to `token_orphans` before
the active references become null. Existing token numbers are retained.

The Python server expires unused temporary captures after one hour, refreshing
their lifetime during a consultation. Every minute it checks for expired,
unreferenced portraits and **moves** them to `dashboard/data/photo-archive/`.
Registered portraits and active captures are retained. Archives are private,
reversible, and not automatically deleted. Stop the service before manually
restoring a portrait. Never commit databases, intakes, portraits, or environment files.

Back up SQLite with its backup API (or stop both apps before copying the database
and its WAL files). Do not copy only a live `.db` file and assume the WAL is empty.

## Checks

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m pip check
Set-Location dashboard
npm test
npm run lint
npm run typecheck
npm run build
Set-Location ..
.\.venv\Scripts\python.exe tests/smoke_dashboard.py
```

Tests use temporary SQLite databases and synthetic patient values. They cover
initialization, migration preservation, concurrent booking, foreign keys,
portrait expiry, IST dates, and invalid API input. CI runs these checks on Windows.
The test runner uses the project's TypeScript compiler and Node's built-in tests.
`.npmrc` enables legacy peer resolution because the installed Next ESLint plugin
tree includes peer ranges that do not list ESLint 10; keep this setting for
consistent `npm ci` behavior until that dependency tree is upgraded together.

Use `npm run build` then `npm start` for a local production build. `/api/health`
performs a fresh database check on each request and sends `Cache-Control: no-store`.

## Remaining scope

This maintenance pass does not add production authentication, patient-scoped
assistant memory, stable patient/visit identities, or delivered staff alerts.
The dashboard login is still a demo login. Keep the prototype local and use
synthetic data until those separate security and workflow changes are implemented.
