import sqlite3
import json
from pathlib import Path

DB_PATH = Path(__file__).parent / "notes.db"


def _get_conn():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = _get_conn()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_name TEXT NOT NULL,
            page_num INTEGER NOT NULL,
            selected_text TEXT NOT NULL,
            original_text TEXT DEFAULT '',
            note_content TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )
    """)
    conn.commit()
    conn.close()


def create_note(doc_name, page_num, selected_text, note_content, original_text=""):
    conn = _get_conn()
    cur = conn.execute(
        "INSERT INTO notes (doc_name, page_num, selected_text, original_text, note_content) VALUES (?, ?, ?, ?, ?)",
        (doc_name, page_num, selected_text, original_text, note_content),
    )
    note_id = cur.lastrowid
    conn.commit()
    conn.close()
    return {"id": note_id, "doc_name": doc_name, "page_num": page_num,
            "selected_text": selected_text, "original_text": original_text,
            "note_content": note_content}


def get_notes(doc_name=None):
    conn = _get_conn()
    if doc_name:
        rows = conn.execute(
            "SELECT * FROM notes WHERE doc_name = ? ORDER BY page_num ASC, created_at ASC",
            (doc_name,),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM notes ORDER BY created_at DESC"
        ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_notes_by_page(doc_name, page_num):
    conn = _get_conn()
    rows = conn.execute(
        "SELECT * FROM notes WHERE doc_name = ? AND page_num = ? ORDER BY created_at ASC",
        (doc_name, page_num),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def update_note(note_id, note_content):
    conn = _get_conn()
    conn.execute(
        "UPDATE notes SET note_content = ?, updated_at = datetime('now') WHERE id = ?",
        (note_content, note_id),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def delete_note(note_id):
    conn = _get_conn()
    conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    conn.commit()
    conn.close()


def delete_doc_notes(doc_name):
    conn = _get_conn()
    conn.execute("DELETE FROM notes WHERE doc_name = ?", (doc_name,))
    conn.commit()
    conn.close()


def list_docs_with_notes():
    conn = _get_conn()
    rows = conn.execute(
        "SELECT DISTINCT doc_name, COUNT(*) as count FROM notes GROUP BY doc_name ORDER BY MAX(created_at) DESC"
    ).fetchall()
    conn.close()
    return [{"doc_name": r["doc_name"], "count": r["count"]} for r in rows]
