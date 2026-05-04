import os
import shutil
import sqlite3
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "notes.db")
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")


def init_history():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS translation_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            doc_name TEXT NOT NULL,
            total_pages INTEGER NOT NULL,
            created_at TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS translation_pages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id INTEGER NOT NULL,
            page_num INTEGER NOT NULL,
            translation TEXT NOT NULL,
            UNIQUE(task_id, page_num),
            FOREIGN KEY(task_id) REFERENCES translation_tasks(id) ON DELETE CASCADE
        )
    """)
    conn.commit()
    conn.close()


def create_task(name, doc_name, total_pages, pdf_bytes):
    conn = sqlite3.connect(DB_PATH)
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    cur = conn.execute(
        "INSERT INTO translation_tasks (name, doc_name, total_pages, created_at) VALUES (?, ?, ?, ?)",
        (name, doc_name, total_pages, now),
    )
    task_id = cur.lastrowid
    conn.commit()
    conn.close()
    dest = os.path.join(UPLOAD_DIR, f"{task_id}.pdf")
    with open(dest, "wb") as f:
        f.write(pdf_bytes)
    return task_id


def save_translation(task_id, page_num, translation):
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT OR REPLACE INTO translation_pages (task_id, page_num, translation) VALUES (?, ?, ?)",
        (task_id, page_num, translation),
    )
    conn.commit()
    conn.close()


def get_tasks():
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT id, name, doc_name, total_pages, created_at FROM translation_tasks ORDER BY created_at DESC"
    ).fetchall()
    conn.close()
    return [{"id": r[0], "name": r[1], "doc_name": r[2], "total_pages": r[3], "created_at": r[4]} for r in rows]


def get_task(task_id):
    conn = sqlite3.connect(DB_PATH)
    row = conn.execute(
        "SELECT id, name, doc_name, total_pages, created_at FROM translation_tasks WHERE id = ?",
        (task_id,),
    ).fetchone()
    conn.close()
    if not row:
        return None
    return {"id": row[0], "name": row[1], "doc_name": row[2], "total_pages": row[3], "created_at": row[4]}


def rename_task(task_id, new_name):
    conn = sqlite3.connect(DB_PATH)
    conn.execute("UPDATE translation_tasks SET name = ? WHERE id = ?", (new_name, task_id))
    conn.commit()
    conn.close()


def delete_task(task_id):
    conn = sqlite3.connect(DB_PATH)
    conn.execute("DELETE FROM translation_pages WHERE task_id = ?", (task_id,))
    conn.execute("DELETE FROM translation_tasks WHERE id = ?", (task_id,))
    conn.commit()
    conn.close()
    pdf_path = os.path.join(UPLOAD_DIR, f"{task_id}.pdf")
    if os.path.exists(pdf_path):
        os.remove(pdf_path)


def get_translations(task_id):
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT page_num, translation FROM translation_pages WHERE task_id = ? ORDER BY page_num",
        (task_id,),
    ).fetchall()
    conn.close()
    return {r[0]: r[1] for r in rows}


def get_pdf_path(task_id):
    path = os.path.join(UPLOAD_DIR, f"{task_id}.pdf")
    if os.path.exists(path):
        return path
    return None
