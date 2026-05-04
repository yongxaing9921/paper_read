// ── State ───────────────────────────────────────────────
let pageImages = [];
let translations = {};
let totalPages = 0;
let selectedFile = null;
let origPage = 0;
let transPage = 0;
let currentTaskId = null;

// Notes state
let allNotes = [];
let pageNotes = {};
let currentDocName = "";
let pendingSelection = null;
let notesFromUpload = false;

// Confirm modal state
let pendingApiFormData = null; // stored FormData before user confirms
let selectedPagesToTranslate = new Set(); // pages user chose to translate

// ── DOM refs ─────────────────────────────────────────────
const uploadState = document.getElementById("upload-state");
const loadingState = document.getElementById("loading-state");
const translationView = document.getElementById("translation-view");
const notesView = document.getElementById("notes-view");
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const selectBtn = document.getElementById("select-btn");
const apiKeyInput = document.getElementById("api-key");
const selectedFileDiv = document.getElementById("selected-file");
const fileNameSpan = document.getElementById("file-name");
const translateBtn = document.getElementById("translate-btn");
const progressFill = document.getElementById("progress-bar-fill");
const progressText = document.getElementById("progress-text");
const contentOriginal = document.getElementById("content-original");
const contentTranslation = document.getElementById("content-translation");
const newTranslateBtn = document.getElementById("new-translate-btn");
const syncBtn = document.getElementById("sync-btn");
const uploadNotesBtn = document.getElementById("upload-notes-btn");
const historyList = document.getElementById("history-list");
const historyEmpty = document.getElementById("history-empty");
const resultTitle = document.getElementById("result-title");
const origPrev = document.getElementById("orig-prev");
const origNext = document.getElementById("orig-next");
const origPageInfo = document.getElementById("orig-page-info");
const transPrev = document.getElementById("trans-prev");
const transNext = document.getElementById("trans-next");
const transPageInfo = document.getElementById("trans-page-info");

// Note modal
const noteModalOverlay = document.getElementById("note-modal-overlay");
const noteModalClose = document.getElementById("note-modal-close");
const noteSelectedText = document.getElementById("note-selected-text");
const noteInput = document.getElementById("note-input");
const noteSaveBtn = document.getElementById("note-save-btn");
const noteCancelBtn = document.getElementById("note-cancel-btn");

// Notes view
const backToTrans = document.getElementById("back-to-trans");
const notesDocSelect = document.getElementById("notes-doc-select");
const clearDocNotesBtn = document.getElementById("clear-doc-notes");
const notesList = document.getElementById("notes-list");
const notesEmpty = document.getElementById("notes-empty");

// Confirm modal
const confirmOverlay = document.getElementById("confirm-modal-overlay");
const confirmModalClose = document.getElementById("confirm-modal-close");
const confirmTotalPages = document.getElementById("confirm-total-pages");
const confirmStep1 = document.getElementById("confirm-step-1");
const confirmStep2 = document.getElementById("confirm-step-2");
const confirmFullBtn = document.getElementById("confirm-full-btn");
const confirmSelectBtn = document.getElementById("confirm-select-btn");
const confirmBackBtn = document.getElementById("confirm-back-btn");
const confirmStartBtn = document.getElementById("confirm-start-btn");
const pageGrid = document.getElementById("page-grid");
const selectedPagesLabel = document.getElementById("selected-pages-label");
const selectAllBtn = document.getElementById("select-all-btn");
const clearSelectBtn = document.getElementById("clear-select-btn");

// ── File selection ───────────────────────────────────────
dropZone.addEventListener("click", () => fileInput.click());
selectBtn.addEventListener("click", (e) => { e.stopPropagation(); fileInput.click(); });

dropZone.addEventListener("dragover", (e) => { e.preventDefault(); dropZone.classList.add("dragover"); });
dropZone.addEventListener("dragleave", () => { dropZone.classList.remove("dragover"); });
dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
});

fileInput.addEventListener("change", () => {
  if (fileInput.files.length > 0) handleFile(fileInput.files[0]);
});

function handleFile(file) {
  if (!file.name.toLowerCase().endsWith(".pdf")) { alert("请选择 PDF 文件"); return; }
  selectedFile = file;
  fileNameSpan.textContent = file.name;
  selectedFileDiv.style.display = "flex";
}

// ── Translation: click → show confirm modal ───────────────
translateBtn.addEventListener("click", startTranslation);

async function startTranslation() {
  if (!selectedFile) return;
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) { alert("请输入智谱 API Key"); return; }

  const formData = new FormData();
  formData.append("file", selectedFile);
  formData.append("api_key", apiKey);
  formData.append("preview", "true");  // only get page images, skip translation
  pendingApiFormData = formData;

  // First, just get page info (upload + parse)
  uploadState.style.display = "none";
  loadingState.style.display = "block";
  progressText.textContent = "解析 PDF...";

  try {
    const response = await fetch("/api/translate", { method: "POST", body: formData });
    if (!response.ok) throw new Error((await response.text()) || "Request failed");

    // Read only the 'pages' message to get total pages
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let gotPages = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "pages") {
              pageImages = data.images;
              totalPages = data.total_pages;
              currentTaskId = data.task_id || null;
              translations = {};
              origPage = 0; transPage = 0;
              currentDocName = selectedFile.name;
              resultTitle.textContent = currentDocName;
              loadNotesForDoc(currentDocName);
              gotPages = true;
            }
          } catch (e) {}
        }
      }
      if (gotPages) break;
    }

    if (!gotPages) throw new Error("Failed to get PDF pages");

    loadingState.style.display = "none";
    showConfirmModal();

  } catch (err) {
    alert("解析出错: " + err.message);
    uploadState.style.display = "block";
    loadingState.style.display = "none";
  }
}

// ── Confirm Modal ─────────────────────────────────────────
function showConfirmModal() {
  selectedPagesToTranslate.clear();
  confirmTotalPages.textContent = totalPages;
  confirmStep1.style.display = "block";
  confirmStep2.style.display = "none";
  renderPageGrid();
  updateSelectedLabel();
  confirmOverlay.style.display = "flex";
}

function closeConfirmModal() {
  confirmOverlay.style.display = "none";
}

confirmModalClose.addEventListener("click", closeConfirmModal);

confirmFullBtn.addEventListener("click", () => {
  // Select all pages
  selectedPagesToTranslate.clear();
  for (let i = 0; i < totalPages; i++) selectedPagesToTranslate.add(i);
  closeConfirmModal();
  doTranslation();
});

confirmSelectBtn.addEventListener("click", () => {
  confirmStep1.style.display = "none";
  confirmStep2.style.display = "block";
});

confirmBackBtn.addEventListener("click", () => {
  confirmStep1.style.display = "block";
  confirmStep2.style.display = "none";
});

confirmStartBtn.addEventListener("click", () => {
  if (selectedPagesToTranslate.size === 0) { alert("请至少选择一页"); return; }
  closeConfirmModal();
  doTranslation();
});

selectAllBtn.addEventListener("click", () => {
  selectedPagesToTranslate.clear();
  for (let i = 0; i < totalPages; i++) selectedPagesToTranslate.add(i);
  renderPageGrid();
  updateSelectedLabel();
});

clearSelectBtn.addEventListener("click", () => {
  selectedPagesToTranslate.clear();
  renderPageGrid();
  updateSelectedLabel();
});

function renderPageGrid() {
  pageGrid.innerHTML = "";
  for (let i = 0; i < totalPages; i++) {
    const cell = document.createElement("div");
    cell.className = "page-cell" + (selectedPagesToTranslate.has(i) ? " selected" : "");
    cell.dataset.page = i;
    cell.innerHTML = `
      <img src="${pageImages[i]}" alt="P${i+1}" class="page-thumb">
      <span class="page-cell-num">${i + 1}</span>
    `;
    cell.addEventListener("click", () => togglePageCell(i));
    pageGrid.appendChild(cell);
  }
}

function togglePageCell(pageNum) {
  if (selectedPagesToTranslate.has(pageNum)) {
    selectedPagesToTranslate.delete(pageNum);
  } else {
    selectedPagesToTranslate.add(pageNum);
  }
  const cell = pageGrid.querySelector(`[data-page="${pageNum}"]`);
  if (cell) cell.classList.toggle("selected");
  updateSelectedLabel();
}

function updateSelectedLabel() {
  if (selectedPagesToTranslate.size === 0) {
    selectedPagesLabel.textContent = "已选: 无";
  } else {
    const sorted = [...selectedPagesToTranslate].map(p => p + 1).sort((a, b) => a - b);
    selectedPagesLabel.textContent = `已选: ${sorted.join(", ")}`;
  }
}

// ── Do Translation (SSE streaming) ────────────────────────
async function doTranslation() {
  loadingState.style.display = "block";
  progressFill.style.width = "0%";
  progressText.textContent = `0 / ${selectedPagesToTranslate.size} 页`;

  try {
    // Send request with task_id (no need to re-upload file)
    const pagesParam = [...selectedPagesToTranslate].join(",");
    const fd = new FormData();
    fd.append("api_key", apiKeyInput.value.trim());
    fd.append("task_id", String(currentTaskId));
    fd.append("pages", pagesParam);

    const response = await fetch("/api/translate", { method: "POST", body: fd });
    if (!response.ok) throw new Error((await response.text()) || "Translation failed");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try { handleSSEMessage(JSON.parse(line.slice(6))); } catch (e) {}
        }
      }
    }

    if (Object.keys(translations).length === 0 && selectedPagesToTranslate.size > 0) {
      loadingState.style.display = "none";
      uploadState.style.display = "block";
      alert("翻译失败，请检查 API Key 是否正确");
    } else {
      loadingState.style.display = "none";
      translationView.style.display = "flex";
      renderCurrentPages();
    }
  } catch (err) {
    alert("翻译出错: " + err.message);
    uploadState.style.display = "block";
    loadingState.style.display = "none";
  }
}

function handleSSEMessage(data) {
  if (data.type === "error") {
    alert("翻译出错: " + data.message);
    loadingState.style.display = "none";
    uploadState.style.display = "block";
    return;
  }
  if (data.type === "pages") {
    pageImages = data.images;
    totalPages = data.total_pages;
    currentTaskId = data.task_id || currentTaskId;
    translations = {};
    origPage = 0; transPage = 0;
    currentDocName = selectedFile ? selectedFile.name : currentDocName;
    resultTitle.textContent = currentDocName;
    loadNotesForDoc(currentDocName);
  } else if (data.type === "translation") {
    translations[data.page] = data.translation;
    const done = Object.keys(translations).length;
    const target = selectedPagesToTranslate.size || totalPages;
    progressFill.style.width = (target ? Math.round(done / target * 100) : 0) + "%";
    progressText.textContent = `${done} / ${target} 页`;
    if (translationView.style.display === "flex") {
      renderCurrentPages();
    } else if (done >= 1) {
      loadingState.style.display = "none";
      translationView.style.display = "flex";
      renderCurrentPages();
    }
  } else if (data.type === "done") {
    progressFill.style.width = "100%";
    progressText.textContent = `完成: ${data.translated} / ${data.total} 页`;
    loadingState.style.display = "none";
    if (translationView.style.display !== "flex") {
      translationView.style.display = "flex";
      renderCurrentPages();
    }
  }
}

// ── Single-page translate (on-demand) ─────────────────────
async function translateSinglePage(pageNum) {
  const btn = contentTranslation.querySelector(`.translate-this-page`);
  if (btn) {
    btn.disabled = true;
    btn.textContent = "翻译中...";
  }

  try {
    const fd = new FormData();
    fd.append("api_key", apiKeyInput.value.trim());
    fd.append("task_id", String(currentTaskId));
    fd.append("pages", String(pageNum));

    const response = await fetch("/api/translate", { method: "POST", body: fd });
    if (!response.ok) throw new Error("Request failed");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "translation" && data.page === pageNum) {
              translations[pageNum] = data.translation;
              renderTranslation();
              return;
            }
          } catch (e) {}
        }
      }
    }
    throw new Error("No translation received");
  } catch (err) {
    alert("单页翻译失败: " + err.message);
    renderTranslation(); // reset button state
  }
}

// ── Page navigation ──────────────────────────────────────
function setOrigPage(n) {
  origPage = Math.max(0, Math.min(n, totalPages - 1));
  renderOriginal(); updateNavButtons();
}
function setTransPage(n) {
  transPage = Math.max(0, Math.min(n, totalPages - 1));
  renderTranslation(); updateNavButtons();
}

origPrev.addEventListener("click", () => setOrigPage(origPage - 1));
origNext.addEventListener("click", () => setOrigPage(origPage + 1));
transPrev.addEventListener("click", () => setTransPage(transPage - 1));
transNext.addEventListener("click", () => setTransPage(transPage + 1));

document.addEventListener("keydown", (e) => {
  if (translationView.style.display !== "flex" && translationView.style.display !== "") return;
  if (e.key === "ArrowLeft") setOrigPage(origPage - 1);
  if (e.key === "ArrowRight") setOrigPage(origPage + 1);
});

syncBtn.addEventListener("click", () => setTransPage(origPage));

function renderCurrentPages() { renderOriginal(); renderTranslation(); updateNavButtons(); }

function renderOriginal() {
  contentOriginal.innerHTML = "";
  if (!pageImages.length) return;
  const div = document.createElement("div");
  div.className = "page-section";
  div.innerHTML = `<img src="${pageImages[origPage]}" alt="Page ${origPage+1}" class="page-image">`;
  contentOriginal.appendChild(div);
}

function renderTranslation() {
  contentTranslation.innerHTML = "";
  if (!totalPages) return;
  const div = document.createElement("div");
  div.className = "page-section";
  const text = translations[transPage];
  if (text !== undefined) {
    div.innerHTML = formatWithHighlights(text, transPage);
  } else {
    div.innerHTML = `
      <button class="translate-this-page" data-page="${transPage}">
        📖 翻译此页
      </button>
    `;
  }
  contentTranslation.appendChild(div);

  // Bind click on translate-this-page button
  const tpBtn = contentTranslation.querySelector(".translate-this-page");
  if (tpBtn) {
    tpBtn.addEventListener("click", () => translateSinglePage(parseInt(tpBtn.dataset.page)));
  }
}

function updateNavButtons() {
  origPrev.disabled = origPage <= 0;
  origNext.disabled = origPage >= totalPages - 1;
  origPageInfo.textContent = `${origPage + 1} / ${totalPages}`;
  transPrev.disabled = transPage <= 0;
  transNext.disabled = transPage >= totalPages - 1;
  transPageInfo.textContent = `${transPage + 1} / ${totalPages}`;
}

// ── Text selection → note trigger ─────────────────────────
contentTranslation.addEventListener("mouseup", handleTextSelection);

function handleTextSelection() {
  setTimeout(() => {
    const sel = window.getSelection();
    const text = sel.toString().trim();
    if (text.length < 2) return;
    pendingSelection = { text, page: transPage };
    noteSelectedText.textContent = `"${escapeHtml(text)}"`;
    noteInput.value = "";
    noteModalOverlay.style.display = "flex";
    noteInput.focus();
    sel.removeAllRanges();
  }, 10);
}

// ── Note modal ───────────────────────────────────────────
noteModalClose.addEventListener("click", closeNoteModal);
noteCancelBtn.addEventListener("click", closeNoteModal);
noteModalOverlay.addEventListener("click", (e) => {
  if (e.target === noteModalOverlay) closeNoteModal();
});
noteSaveBtn.addEventListener("click", saveNoteFromModal);

function closeNoteModal() {
  noteModalOverlay.style.display = "none";
  pendingSelection = null;
  noteModalOverlay.querySelector(".note-modal-header h3").textContent = "添加笔记";
}

async function saveNoteFromModal() {
  if (!pendingSelection) return;
  const content = noteInput.value.trim();
  if (!content) { alert("请输入笔记内容"); return; }
  try {
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doc_name: currentDocName,
        page_num: pendingSelection.page,
        selected_text: pendingSelection.text,
        note_content: content,
      }),
    });
    if (!res.ok) throw new Error("Save failed");
    const note = await res.json();
    addNoteToLocal(note);
    closeNoteModal();
    renderTranslation();
  } catch (err) {
    alert("保存笔记失败: " + err.message);
  }
}

// ── Highlight rendering in translation text ───────────────
function formatWithHighlights(text, pageNum) {
  let html = marked.parse(text);
  const notes = pageNotes[pageNum] || [];
  for (const note of notes) {
    const escapedSel = escapeHtml(note.selected_text);
    if (escapedSel.length < 2) continue;
    try {
      const re = new RegExp(escapeRegex(escapedSel), "g");
      html = html.replace(re,
        `<span class="highlight-note" data-note-id="${note.id}" title="${escapeHtml(note.note_content)}">${escapedSel}</span>`);
    } catch (e) {}
  }
  return html;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

contentTranslation.addEventListener("click", (e) => {
  const span = e.target.closest(".highlight-note");
  if (!span) return;
  const noteId = parseInt(span.dataset.noteId);
  const note = findNoteById(noteId);
  if (!note) return;
  const action = confirm(
    `笔记: "${note.note_content.substring(0, 60)}${note.note_content.length > 60 ? "..." : ""}"\n\n点击「确定」编辑，点击「取消」删除`
  );
  if (action) openEditNote(note); else deleteNoteById(noteId);
});

function findNoteById(id) {
  for (const ns of Object.values(pageNotes)) {
    for (const n of ns) { if (n.id === id) return n; }
  }
  return null;
}

async function openEditNote(note) {
  noteSelectedText.textContent = `"${escapeHtml(note.selected_text)}"`;
  noteInput.value = note.note_content;
  pendingSelection = { text: note.selected_text, page: note.page_num, editingId: note.id };
  noteModalOverlay.querySelector(".note-modal-header h3").textContent = "编辑笔记";
  noteModalOverlay.style.display = "flex";
  noteInput.focus();
}

async function deleteNoteById(id) {
  try {
    await fetch(`/api/notes/${id}`, { method: "DELETE" });
    removeNoteFromLocal(id);
    renderTranslation();
  } catch (err) { alert("删除失败: " + err.message); }
}

// ── Local notes cache ────────────────────────────────────
function loadNotesForDoc(docName) {
  currentDocName = docName;
  fetch(`/api/notes?doc_name=${encodeURIComponent(docName)}`)
    .then(r => r.json())
    .then(notes => { allNotes = notes; rebuildPageNotes(); })
    .catch(console.error);
}
function addNoteToLocal(note) { allNotes.push(note); rebuildPageNotes(); }
function removeNoteFromLocal(id) { allNotes = allNotes.filter(n => n.id !== id); rebuildPageNotes(); }
function updateNoteInLocal(id, newContent) { const n = allNotes.find(n => n.id === id); if (n) n.note_content = newContent; rebuildPageNotes(); }
function rebuildPageNotes() {
  pageNotes = {};
  for (const note of allNotes) {
    if (!pageNotes[note.page_num]) pageNotes[note.page_num] = [];
    pageNotes[note.page_num].push(note);
  }
}

noteSaveBtn.addEventListener("click", async () => {
  if (pendingSelection && pendingSelection.editingId) await updateExistingNote(pendingSelection.editingId);
});

async function updateExistingNote(noteId) {
  const content = noteInput.value.trim();
  if (!content) { alert("请输入笔记内容"); return; }
  try {
    const res = await fetch(`/api/notes/${noteId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note_content: content }),
    });
    if (!res.ok) throw new Error("Update failed");
    updateNoteInLocal(noteId, content);
    closeNoteModal();
    renderTranslation();
  } catch (err) { alert("更新失败: " + err.message); }
}

// ── Notes view ───────────────────────────────────────────
uploadNotesBtn.addEventListener("click", () => { notesFromUpload = true; showNotesView(); });
backToTrans.addEventListener("click", hideNotesView);

clearDocNotesBtn.addEventListener("click", async () => {
  if (!confirm(`确定要删除「${currentDocName}」的所有笔记吗？`)) return;
  try {
    await fetch(`/api/notes?doc_name=${encodeURIComponent(currentDocName)}`, { method: "DELETE" });
    allNotes = []; rebuildPageNotes(); renderNotesList();
  } catch (err) { alert("清空失败: " + err.message); }
});

notesDocSelect.addEventListener("change", async () => {
  const doc = notesDocSelect.value;
  if (doc) {
    currentDocName = doc;
    loadNotesForDoc(doc);
  }
  renderNotesList();
});

async function showNotesView() {
  uploadState.style.display = "none"; loadingState.style.display = "none";
  translationView.style.display = "none"; notesView.style.display = "flex";
  await populateDocSelect(); renderNotesList();
}

function hideNotesView() {
  notesView.style.display = "none";
  if (notesFromUpload || !pageImages.length) {
    uploadState.style.display = "block"; notesFromUpload = false;
    loadHistory();
  } else {
    translationView.style.display = "flex";
  }
}

async function populateDocSelect() {
  try {
    const docs = await fetch("/api/notes/docs").then(r => r.json());
    notesDocSelect.innerHTML = '<option value="">全部文档</option>';
    for (const d of docs) {
      const opt = document.createElement("option");
      opt.value = d.doc_name; opt.textContent = `${d.doc_name} (${d.count})`;
      if (d.doc_name === currentDocName) opt.selected = true;
      notesDocSelect.appendChild(opt);
    }
  } catch (e) { console.error(e); }
}

function renderNotesList() {
  const filterDoc = notesDocSelect.value;
  let displayNotes = filterDoc ? allNotes.filter(n => n.doc_name === filterDoc) : [...allNotes];
  if (!displayNotes.length) { notesList.style.display = "none"; notesEmpty.style.display = "block"; return; }
  notesList.style.display = "block"; notesEmpty.style.display = "none";

  notesList.innerHTML = displayNotes.map(n => `
    <div class="note-card" data-note-id="${n.id}">
      <div class="note-card-original">原文: "${escapeHtml(n.selected_text)}"</div>
      <div class="note-divider"></div>
      <div class="note-card-content">${escapeHtml(n.note_content)}</div>
      <div class="note-card-meta">
        <span class="note-card-page" data-doc="${escapeHtml(n.doc_name)}" data-page="${n.page_num}">第 ${n.page_num + 1} 页</span>
        <span class="note-card-date">${n.created_at}</span>
        <button class="note-card-delete" data-id="${n.id}">删除</button>
      </div>
    </div>`).join("");

  notesList.querySelectorAll(".note-card-page").forEach(el => {
    el.addEventListener("click", () => {
      const page = parseInt(el.dataset.page), doc = el.dataset.doc;
      notesFromUpload = false; currentDocName = doc; loadNotesForDoc(doc);
      if (pageImages.length) { setTransPage(page); setOrigPage(page); }
      hideNotesView();
    });
  });

  notesList.querySelectorAll(".note-card-delete").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm("确定删除这条笔记？")) return;
      await deleteNoteById(parseInt(btn.dataset.id)); renderNotesList();
    });
  });
}

// ── History list (homepage) ─────────────────────────────
async function loadHistory() {
  try {
    const tasks = await fetch("/api/history").then(r => r.json());
    renderHistory(tasks);
  } catch (e) { console.error(e); }
}

function renderHistory(tasks) {
  if (!tasks.length) {
    historyList.style.display = "none";
    historyEmpty.style.display = "block";
    return;
  }
  historyList.style.display = "block";
  historyEmpty.style.display = "none";

  historyList.innerHTML = tasks.map(t => `
    <div class="history-item" data-task-id="${t.id}">
      <div class="history-item-main">
        <span class="history-name" title="点击编辑名称">${escapeHtml(t.name)}</span>
        <input class="history-rename-input" value="${escapeHtml(t.name)}" style="display:none">
        <span class="history-meta">${escapeHtml(t.doc_name)} · ${t.total_pages} 页 · ${t.created_at}</span>
      </div>
      <div class="history-item-actions">
        <button class="history-rename-btn btn-sm" title="重命名">✏️</button>
        <button class="history-delete-btn btn-sm btn-icon" title="删除">🗑️</button>
      </div>
    </div>`).join("");

  // Click on item → open task
  historyList.querySelectorAll(".history-item").forEach(item => {
    const nameSpan = item.querySelector(".history-name");
    const renameInput = item.querySelector(".history-rename-input");
    const renameBtn = item.querySelector(".history-rename-btn");
    const deleteBtn = item.querySelector(".history-delete-btn");
    const taskId = parseInt(item.dataset.taskId);

    item.addEventListener("click", (e) => {
      // Don't open if clicking rename input or buttons
      if (e.target === renameInput || e.target === renameBtn || e.target === deleteBtn) return;
      openTaskFromHistory(taskId);
    });

    // Rename
    renameBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (renameInput.style.display === "none") {
        nameSpan.style.display = "none";
        renameInput.style.display = "block";
        renameInput.focus();
        renameInput.select();
      }
    });
    renameInput.addEventListener("keydown", async (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const newName = renameInput.value.trim() || nameSpan.textContent;
        renameInput.value = newName;
        nameSpan.textContent = newName;
        nameSpan.style.display = "block";
        renameInput.style.display = "none";
        await fetch(`/api/history/${taskId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName }),
        });
      } else if (e.key === "Escape") {
        renameInput.value = nameSpan.textContent;
        nameSpan.style.display = "block";
        renameInput.style.display = "none";
      }
    });
    renameInput.addEventListener("blur", () => {
      renameInput.value = nameSpan.textContent;
      nameSpan.style.display = "block";
      renameInput.style.display = "none";
    });

    // Delete
    deleteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm("确定删除这条翻译记录？")) return;
      await fetch(`/api/history/${taskId}`, { method: "DELETE" });
      loadHistory();
    });
  });
}

async function openTaskFromHistory(taskId) {
  const overlay = document.getElementById("history-loading-overlay");
  overlay.style.display = "flex";
  try {
    const task = await fetch(`/api/history/${taskId}`).then(r => {
      if (!r.ok) throw new Error("Task not found");
      return r.json();
    });
    pageImages = task.images;
    totalPages = task.total_pages;
    translations = task.translations || {};
    currentTaskId = task.id;
    currentDocName = task.doc_name;
    origPage = 0;
    transPage = 0;
    selectedFile = null;
    resultTitle.textContent = task.name;
    loadNotesForDoc(currentDocName);
    renderCurrentPages();
    uploadState.style.display = "none";
    loadingState.style.display = "none";
    notesView.style.display = "none";
    translationView.style.display = "flex";
  } catch (err) {
    alert("加载历史翻译失败: " + err.message);
  } finally {
    overlay.style.display = "none";
  }
}

// ── New translation reset ─────────────────────────────────
newTranslateBtn.addEventListener("click", () => {
  pageImages = []; translations = {}; totalPages = 0;
  origPage = 0; transPage = 0;
  selectedFile = null; currentDocName = "";
  currentTaskId = null;
  allNotes = []; pageNotes = {};
  selectedPagesToTranslate.clear();
  translationView.style.display = "none"; notesView.style.display = "none";
  uploadState.style.display = "block"; selectedFileDiv.style.display = "none";
  fileInput.value = "";
  loadHistory();
});

// ── Init ──────────────────────────────────────────────────
loadHistory();

// ── Utils ────────────────────────────────────────────────
function escapeHtml(str) {
  const div = document.createElement("div"); div.textContent = str; return div.innerHTML;
}
