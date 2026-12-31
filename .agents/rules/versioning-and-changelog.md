---
description: Mandatory Semantic Versioning (X.Y.Z) and Changelog policy for AsanDesk Dashboard
---

# AsanDesk Versioning & Changelog Rule (`X.Y.Z`)

Always read and follow `docs/VERSIONING.md` and root `AGENTS.md`:

1. **Version Bump Criteria (`X.Y.Z`):**
   - **Major (`X`)**: Architectural overhaul, breaking changes, or 10+ major new features (`1.x.y` -> `2.0.0`).
   - **Minor (`Y`)**: Multiple significant new features (~3-5+ notable features or a new dashboard module) (`1.21.0` -> `1.22.0`).
   - **Patch (`Z`)**: Bug fixes, performance/UI/SEO polish, or 1 small incremental feature (`1.22.0` -> `1.22.1`).
2. **Mandatory Changelog:** Every pushable change to `backend/`, `frontend/`, `control/`, `nginx/`, or `docker-compose.yml` MUST include a clear Persian entry at the top of `CHANGELOG` in `backend/config/version.py` (with `new`, `change`, `fix` tags). Never push panel changes without a changelog entry, and never inflate `Y` or `X` for patches/bug fixes.
3. **Secrets Safety:** Never commit real API keys, `website-upload/`, or `ai-config.php`.
