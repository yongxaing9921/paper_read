# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Academic paper translation web app. Upload a PDF → render each page as an image → send to Zhipu GLM-5V vision model for Chinese translation → display original (image) and translation side-by-side with per-page navigation. Supports note-taking on translated text.

## Commands

```bash
# Start dev server (auto-reload on file change)
python3 app.py

# Server runs on http://localhost:8000
# Kill stuck process: lsof -ti:8000 | xargs kill -9
```

No build step, no test suite, no linter configured.

## Architecture

**Backend** (`app.py` — FastAPI):
- Single file server, no router splitting
- Static files served from `static/` directory
- SQLite notes DB auto-initialized on startup via `notes.py`
- Middleware disables cache for `/static/*` to avoid stale JS during dev

**Core modules:**
- `pdf_renderer.py` — PyMuPDF renders each PDF page as base64 PNG at 144 DPI
- `translator.py` — Calls Zhipu GLM-5V-Turbo (vision model) via OpenAI-compatible API; accepts `offset_page` param for sub-page translation
- `notes.py` — Raw sqlite3 CRUD for user annotations (doc_name, page_num, selected_text, note_content)

**Frontend** (`static/`) — Vanilla JS, no framework, no build tool:
- Three views toggled by `display`: upload-state → confirm-modal → translation-view / notes-view
- Translation view: left column = current page image, right column = rendered markdown translation or "translate this page" button
- Notes: text selection in translation column triggers modal; highlights stored in SQLite; separate notes page with doc filtering

**Translation flow (SSE streaming):**
1. Upload PDF → backend renders all pages → sends `pages` event with all images
2. Confirm modal asks: full translate or select pages?
3. Selected pages sent as comma string in `pages` form field
4. Backend filters image list, streams `translation` events one by one
5. Frontend renders progressively; untranslated pages show on-demand button

**Key data flow detail:** The first request to `/api/translate` always sends ALL page images (for the grid preview + full original viewing). The `pages` parameter only controls which pages get sent to the LLM. This means the frontend always has every page's image available for the original column.

## Dependencies

Python: fastapi, uvicorn, openai (SDK), PyMuPDF, python-multipart
Frontend: uses CDN `marked.min.js` for markdown rendering of translations
API: Zhipu AI (智谱) GLM-5V-Turbo model at `https://open.bigmodel.cn/api/paas/v4/`

## Important Conventions

- API key is hardcoded in `translator.py` (user's choice, not committed to git)
- All user-facing text is in Chinese (UI labels, prompts, error messages)
- Translation prompt in `translator.py` requests Markdown output from LLM
- Page numbers are 0-based internally, displayed as 1-based to users
- `notes.db` is created at project root on first run, persists across sessions
