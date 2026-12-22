import * as pdfjsLib from 'pdfjs-dist';
import { applyEdits } from './src/editor-core.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = './node_modules/pdfjs-dist/build/pdf.worker.mjs';

const state = {
  pdfBytes: null,
  pdfDoc: null,
  pageOrder: [],
  rotations: {},
  texts: [],
  redactions: [],
  signatures: [],
  currentIndex: 0,
  scale: 1.4,
  viewport: null,
  dragStart: null,
  pendingPoint: null
};

const fileInput = document.getElementById('fileInput');
const exportBtn = document.getElementById('exportBtn');
const prevPageBtn = document.getElementById('prevPageBtn');
const nextPageBtn = document.getElementById('nextPageBtn');
const pageIndicator = document.getElementById('pageIndicator');
const rotateBtn = document.getElementById('rotateBtn');
const moveUpBtn = document.getElementById('moveUpBtn');
const moveDownBtn = document.getElementById('moveDownBtn');
const deletePageBtn = document.getElementById('deletePageBtn');
const toolMode = document.getElementById('toolMode');

const pdfCanvas = document.getElementById('pdfCanvas');
const overlayCanvas = document.getElementById('overlayCanvas');
const pdfCtx = pdfCanvas.getContext('2d');
const overlayCtx = overlayCanvas.getContext('2d');

const textDialog = document.getElementById('textDialog');
const textForm = document.getElementById('textForm');
const textInput = document.getElementById('textInput');
const textSize = document.getElementById('textSize');
const textColor = document.getElementById('textColor');
const cancelTextBtn = document.getElementById('cancelTextBtn');

const sigDialog = document.getElementById('sigDialog');
const sigPad = document.getElementById('sigPad');
const sigCtx = sigPad.getContext('2d');
const clearSigBtn = document.getElementById('clearSigBtn');
const cancelSigBtn = document.getElementById('cancelSigBtn');
const saveSigBtn = document.getElementById('saveSigBtn');

function updateControls() {
  const hasPdf = Boolean(state.pdfDoc) && state.pageOrder.length > 0;
  exportBtn.disabled = !hasPdf;
  rotateBtn.disabled = !hasPdf;
  deletePageBtn.disabled = !hasPdf || state.pageOrder.length <= 1;
  toolMode.disabled = !hasPdf;
  prevPageBtn.disabled = !hasPdf || state.currentIndex <= 0;
  nextPageBtn.disabled = !hasPdf || state.currentIndex >= state.pageOrder.length - 1;
  moveUpBtn.disabled = !hasPdf || state.currentIndex <= 0;
  moveDownBtn.disabled = !hasPdf || state.currentIndex >= state.pageOrder.length - 1;
  pageIndicator.textContent = hasPdf
    ? `Page ${state.currentIndex + 1} of ${state.pageOrder.length}`
    : 'No PDF loaded';
}

async function renderCurrentPage() {
  if (!state.pdfDoc || state.pageOrder.length === 0) return;
  const originalPageNum = state.pageOrder[state.currentIndex] + 1;
  const page = await state.pdfDoc.getPage(originalPageNum);
  const extraRotation = state.rotations[state.currentIndex] || 0;
  const viewport = page.getViewport({
    scale: state.scale,
    rotation: (page.rotate + extraRotation) % 360
  });
  state.viewport = viewport;

  pdfCanvas.width = viewport.width;
  pdfCanvas.height = viewport.height;
  overlayCanvas.width = viewport.width;
  overlayCanvas.height = viewport.height;

  await page.render({ canvasContext: pdfCtx, viewport }).promise;
  drawOverlays();
  updateControls();
}

function pdfToCanvasCoords(x, y) {
  const [cx, cy] = state.viewport.convertToViewportPoint(x, y);
  return { cx, cy };
}

function canvasToPdfCoords(cx, cy) {
  const [x, y] = state.viewport.convertToPdfPoint(cx, cy);
  return { x, y };
}

function drawOverlays() {
  overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  if (!state.viewport) return;

  for (const r of state.redactions) {
    if (r.pageIndex !== state.currentIndex) continue;
    const p1 = pdfToCanvasCoords(r.x, r.y);
    const p2 = pdfToCanvasCoords(r.x + r.width, r.y + r.height);
    const left = Math.min(p1.cx, p2.cx);
    const top = Math.min(p1.cy, p2.cy);
    const w = Math.abs(p2.cx - p1.cx);
    const h = Math.abs(p2.cy - p1.cy);
    overlayCtx.fillStyle = '#000000';
    overlayCtx.fillRect(left, top, w, h);
  }

  for (const t of state.texts) {
    if (t.pageIndex !== state.currentIndex) continue;
    const { cx, cy } = pdfToCanvasCoords(t.x, t.y);
    overlayCtx.fillStyle = t.color || '#000000';
    overlayCtx.font = `${(t.size || 14) * state.scale}px Helvetica, sans-serif`;
    overlayCtx.fillText(t.text, cx, cy);
  }

  for (const s of state.signatures) {
    if (s.pageIndex !== state.currentIndex) continue;
    const p1 = pdfToCanvasCoords(s.x, s.y);
    const p2 = pdfToCanvasCoords(s.x + s.width, s.y + s.height);
    const left = Math.min(p1.cx, p2.cx);
    const top = Math.min(p1.cy, p2.cy);
    const w = Math.abs(p2.cx - p1.cx);
    const h = Math.abs(p2.cy - p1.cy);
    if (s.previewImg) {
      overlayCtx.drawImage(s.previewImg, left, top, w, h);
    }
  }
}

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  state.pdfBytes = new Uint8Array(buf);
  state.pdfDoc = await pdfjsLib.getDocument({ data: state.pdfBytes.slice() }).promise;
  state.pageOrder = Array.from({ length: state.pdfDoc.numPages }, (_, i) => i);
  state.rotations = {};
  state.texts = [];
  state.redactions = [];
  state.signatures = [];
  state.currentIndex = 0;
  await renderCurrentPage();
});

prevPageBtn.addEventListener('click', async () => {
  if (state.currentIndex > 0) {
    state.currentIndex--;
    await renderCurrentPage();
  }
});

nextPageBtn.addEventListener('click', async () => {
  if (state.currentIndex < state.pageOrder.length - 1) {
    state.currentIndex++;
    await renderCurrentPage();
  }
});

rotateBtn.addEventListener('click', async () => {
  const current = state.rotations[state.currentIndex] || 0;
  const next = (current + 90) % 360;
  if (next === 0) {
    delete state.rotations[state.currentIndex];
  } else {
    state.rotations[state.currentIndex] = next;
  }
  await renderCurrentPage();
});

function swapPages(a, b) {
  [state.pageOrder[a], state.pageOrder[b]] = [state.pageOrder[b], state.pageOrder[a]];
  state.currentIndex = b;
}

moveUpBtn.addEventListener('click', async () => {
  if (state.currentIndex > 0) {
    swapPages(state.currentIndex, state.currentIndex - 1);
    await renderCurrentPage();
  }
});

moveDownBtn.addEventListener('click', async () => {
  if (state.currentIndex < state.pageOrder.length - 1) {
    swapPages(state.currentIndex, state.currentIndex + 1);
    await renderCurrentPage();
  }
});

deletePageBtn.addEventListener('click', async () => {
  if (state.pageOrder.length <= 1) return;
  state.pageOrder.splice(state.currentIndex, 1);
  if (state.currentIndex >= state.pageOrder.length) {
    state.currentIndex = state.pageOrder.length - 1;
  }
  await renderCurrentPage();
});

overlayCanvas.addEventListener('mousedown', (e) => {
  const rect = overlayCanvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const mode = toolMode.value;

  if (mode === 'text') {
    state.pendingPoint = canvasToPdfCoords(cx, cy);
    textInput.value = '';
    textDialog.showModal();
  } else if (mode === 'redact') {
    state.dragStart = { cx, cy };
  } else if (mode === 'signature') {
    state.pendingPoint = canvasToPdfCoords(cx, cy);
    sigCtx.clearRect(0, 0, sigPad.width, sigPad.height);
    sigDialog.showModal();
  }
});

overlayCanvas.addEventListener('mousemove', (e) => {
  if (toolMode.value !== 'redact' || !state.dragStart) return;
  const rect = overlayCanvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  drawOverlays();
  overlayCtx.strokeStyle = '#ef4444';
  overlayCtx.lineWidth = 2;
  overlayCtx.strokeRect(
    state.dragStart.cx,
    state.dragStart.cy,
    cx - state.dragStart.cx,
    cy - state.dragStart.cy
  );
});

overlayCanvas.addEventListener('mouseup', (e) => {
  if (toolMode.value !== 'redact' || !state.dragStart) return;
  const rect = overlayCanvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const p1 = canvasToPdfCoords(state.dragStart.cx, state.dragStart.cy);
  const p2 = canvasToPdfCoords(cx, cy);
  state.dragStart = null;

  const width = Math.abs(p2.x - p1.x);
  const height = Math.abs(p2.y - p1.y);
  if (width > 2 && height > 2) {
    state.redactions.push({
      pageIndex: state.currentIndex,
      x: Math.min(p1.x, p2.x),
      y: Math.min(p1.y, p2.y),
      width,
      height
    });
  }
  drawOverlays();
});

cancelTextBtn.addEventListener('click', () => textDialog.close());

textForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!state.pendingPoint || !textInput.value.trim()) return;
  state.texts.push({
    pageIndex: state.currentIndex,
    text: textInput.value.trim(),
    x: state.pendingPoint.x,
    y: state.pendingPoint.y,
    size: Number(textSize.value) || 16,
    color: textColor.value || '#000000'
  });
  textDialog.close();
  drawOverlays();
});

let drawingSig = false;
sigPad.addEventListener('mousedown', (e) => {
  drawingSig = true;
  sigCtx.beginPath();
  sigCtx.moveTo(e.offsetX, e.offsetY);
});
sigPad.addEventListener('mousemove', (e) => {
  if (!drawingSig) return;
  sigCtx.lineWidth = 2.5;
  sigCtx.lineCap = 'round';
  sigCtx.strokeStyle = '#0f172a';
  sigCtx.lineTo(e.offsetX, e.offsetY);
  sigCtx.stroke();
});
window.addEventListener('mouseup', () => {
  drawingSig = false;
});
clearSigBtn.addEventListener('click', () => {
  sigCtx.clearRect(0, 0, sigPad.width, sigPad.height);
});
cancelSigBtn.addEventListener('click', () => sigDialog.close());

saveSigBtn.addEventListener('click', async () => {
  if (!state.pendingPoint) return;
  const blob = await new Promise((resolve) => sigPad.toBlob(resolve, 'image/png'));
  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  const previewImg = new Image();
  previewImg.src = URL.createObjectURL(blob);
  previewImg.onload = () => drawOverlays();

  state.signatures.push({
    pageIndex: state.currentIndex,
    pngBytes,
    x: state.pendingPoint.x,
    y: state.pendingPoint.y,
    width: 150,
    height: 60,
    previewImg
  });
  sigDialog.close();
  drawOverlays();
});

exportBtn.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  const edits = {
    pageOrder: state.pageOrder,
    rotations: state.rotations,
    texts: state.texts,
    redactions: state.redactions,
    signatures: state.signatures.map(({ pageIndex, pngBytes, x, y, width, height }) => ({
      pageIndex,
      pngBytes,
      x,
      y,
      width,
      height
    }))
  };
  const editedBytes = await applyEdits(state.pdfBytes, edits);
  const blob = new Blob([editedBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'edited-document.pdf';
  a.click();
  URL.revokeObjectURL(url);
});

updateControls();
