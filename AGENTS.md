# AsanDesk Dashboard — Agent & Contributor Rules

## Mandatory Versioning & Changelog Policy (`X.Y.Z` / SemVer)

Before pushing ANY changes to `main` that affect the panel (`backend/`, `frontend/`, `control/`, `nginx/`, `docker-compose.yml`), you **MUST** update `CHANGELOG` at the top of `backend/config/version.py` following our Semantic Versioning policy (full doc: `docs/VERSIONING.md`):

- **`X` (Major, e.g. `1.x.y` -> `2.0.0`)**: Architectural overhaul, breaking changes, or **10+ major new features** in one release. Resets `Y = 0, Z = 0`.
- **`Y` (Minor, e.g. `1.21.0` -> `1.22.0`)**: Multiple significant new features (**~3–5+ notable additions** or a new major module/section) that remain backward-compatible. Resets `Z = 0`.
- **`Z` (Patch, e.g. `1.22.0` -> `1.22.1`)**: Bug fixes, performance/UI/security improvements, or **a single small incremental feature**.
- **No changelog = Do NOT push panel updates.** Every pushable panel update must have a clear Persian `CHANGELOG` entry (`new` / `change` / `fix`) in `backend/config/version.py` so the owner sees human-readable release notes in Settings → Panel Update before clicking Update.
- Never bump `Y` or `X` for bug fixes or small incremental edits.
- For web client (`web/` / `webgw/`) changes, also update `web/changelog.json`.

## Security Rules
- **NEVER** commit real API keys, signing secrets, or host secrets (`website-upload/`, `ai-config.php`, `aa-...`, `paasta_ai_...`, `adk_live_...`, `adk_sec_...`).
- Keep `website/` cache-busting query strings (`?v=...`) bumped whenever `website/assets/css/style.css` or `website/assets/js/main.js` changes, and build host `.zip` archives with POSIX `/` forward slashes.
