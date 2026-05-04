import json
import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from pdf_renderer import render_pages_to_images
from translator import translate_page_images
from notes import init_db, create_note, get_notes, get_notes_by_page, update_note, delete_note, delete_doc_notes, list_docs_with_notes
from history import init_history, create_task, save_translation, get_tasks, get_task, rename_task, delete_task, get_translations, get_pdf_path

app = FastAPI(title="Paper Translator")

STATIC_DIR = Path(__file__).parent / "static"

# Init DBs on startup
init_db()
init_history()

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.middleware("http")
async def no_cache_static(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


@app.get("/")
async def index():
    return FileResponse(str(STATIC_DIR / "index.html"))


# ── Notes API ──────────────────────────────────────────────

class CreateNoteBody(BaseModel):
    doc_name: str
    page_num: int
    selected_text: str
    note_content: str
    original_text: str = ""


class UpdateNoteBody(BaseModel):
    note_content: str


@app.post("/api/notes")
async def api_create_note(body: CreateNoteBody):
    note = create_note(body.doc_name, body.page_num, body.selected_text,
                       body.note_content, body.original_text)
    return JSONResponse(content=note)


@app.get("/api/notes")
async def api_get_notes(doc_name: str = None):
    if doc_name:
        notes = get_notes(doc_name)
    else:
        notes = get_notes()
    return JSONResponse(content=notes)


@app.get("/api/notes/page")
async def api_get_page_notes(doc_name: str, page_num: int):
    notes = get_notes_by_page(doc_name, page_num)
    return JSONResponse(content=notes)


@app.put("/api/notes/{note_id}")
async def api_update_note(note_id: int, body: UpdateNoteBody):
    note = update_note(note_id, body.note_content)
    if not note:
        raise HTTPException(404, "Note not found")
    return JSONResponse(content=note)


@app.delete("/api/notes/{note_id}")
async def api_delete_note(note_id: int):
    delete_note(note_id)
    return JSONResponse(content={"ok": True})


@app.delete("/api/notes")
async def api_delete_doc_notes(doc_name: str):
    delete_doc_notes(doc_name)
    return JSONResponse(content={"ok": True})


@app.get("/api/notes/docs")
async def api_list_docs():
    docs = list_docs_with_notes()
    return JSONResponse(content=docs)


# ── History API ─────────────────────────────────────────────

class RenameTaskBody(BaseModel):
    name: str


@app.get("/api/history")
async def api_get_tasks():
    return JSONResponse(content=get_tasks())


@app.get("/api/history/{task_id}")
async def api_get_task(task_id: int):
    task = get_task(task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    translations = get_translations(task_id)
    task["translations"] = translations
    pdf_path = get_pdf_path(task_id)
    if pdf_path:
        task["images"] = render_pages_to_images(pdf_path)
    return JSONResponse(content=task)


@app.put("/api/history/{task_id}")
async def api_rename_task(task_id: int, body: RenameTaskBody):
    rename_task(task_id, body.name)
    task = get_task(task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    return JSONResponse(content=task)


@app.delete("/api/history/{task_id}")
async def api_delete_task(task_id: int):
    delete_task(task_id)
    return JSONResponse(content={"ok": True})


# ── Translation API ─────────────────────────────────────────

@app.post("/api/translate")
async def translate_pdf(
    file: UploadFile = File(None),
    api_key: str = Form(...),
    pages: str = Form(""),
    preview: str = Form(""),
    task_id: str = Form(""),
):
    """Upload PDF, render pages as images, stream translations via SSE.

    Optional `pages`: comma-separated 0-based page numbers to translate.
    If preview=true, skips translation and creates a history task.
    """
    is_preview = preview and preview.strip().lower() in ("1", "true", "yes")

    # Read PDF bytes — from uploaded file or saved task
    is_temp_file = False
    if task_id and task_id.strip():
        tid = int(task_id.strip())
        pdf_path = get_pdf_path(tid)
        if not pdf_path:
            raise HTTPException(400, "Task PDF not found")
        with open(pdf_path, "rb") as f:
            pdf_bytes = f.read()
        doc_name = get_task(tid)["doc_name"]
        tmp_path = pdf_path
    elif file and file.filename:
        if not file.filename.lower().endswith(".pdf"):
            raise HTTPException(400, "Only PDF files are accepted")
        pdf_bytes = await file.read()
        doc_name = file.filename
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
            tmp.write(pdf_bytes)
            tmp_path = tmp.name
        is_temp_file = True
    else:
        raise HTTPException(400, "Either file or task_id is required")

    # Parse which pages to translate
    if pages and pages.strip() and pages.strip() != "*":
        target_pages = [int(p.strip()) for p in pages.split(",") if p.strip().isdigit()]
    else:
        target_pages = None

    images = render_pages_to_images(tmp_path)
    total_pages = len(images)

    if task_id and task_id.strip():
        actual_task_id = int(task_id.strip())
    else:
        actual_task_id = None

    # Filter images
    if target_pages is not None:
        filtered_images = [(i, images[i]) for i in target_pages if 0 <= i < total_pages]
    else:
        filtered_images = list(enumerate(images))

    async def event_stream():
        nonlocal actual_task_id

        # Create task in preview mode
        if is_preview:
            actual_task_id = create_task(doc_name, doc_name, total_pages, pdf_bytes)
        elif not actual_task_id:
            actual_task_id = create_task(doc_name, doc_name, total_pages, pdf_bytes)

        yield f"data: {json.dumps({'type': 'pages', 'images': images, 'total_pages': total_pages, 'task_id': actual_task_id})}\n\n"

        if is_preview:
            yield f"data: {json.dumps({'type': 'done', 'translated': 0, 'total': 0})}\n\n"
            if is_temp_file:
                os.unlink(tmp_path)
            return

        translated_count = 0
        total_target = len(filtered_images)
        try:
            for page_num, img in filtered_images:
                async for result in translate_page_images([img], api_key, offset_page=page_num):
                    yield f"data: {json.dumps({'type': 'translation', **result})}\n\n"
                    translated_count += 1
                    save_translation(actual_task_id, result["page"], result["translation"])
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

        yield f"data: {json.dumps({'type': 'done', 'translated': translated_count, 'total': total_target})}\n\n"
        if is_temp_file:
            os.unlink(tmp_path)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
