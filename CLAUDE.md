# Claude / AI Agent Instructions

See `AGENTS.md` and `docs/VERSIONING.md` in the repository root.

Key mandatory rules:
1. Always follow Semantic Versioning (`X.Y.Z`) and add a Persian `CHANGELOG` entry at the top of `backend/config/version.py` for every pushable panel update (`Z` for bug fixes / small tweaks / 1 minor addition; `Y` for ~3–5+ notable new features or a new module; `X` for major architectural overhauls or 10+ big features). Never push panel changes without a changelog entry.
2. Never commit real API keys or secrets (`website-upload/`, `ai-config.php`, `aa-...`, `paasta_ai_...`, `adk_...`).
