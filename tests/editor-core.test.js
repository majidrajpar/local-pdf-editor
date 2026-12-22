import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { applyEdits } from '../src/editor-core.js';

// Minimal valid 1x1 transparent PNG
const SAMPLE_PNG_BYTES = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
  137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0,
  5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174,
  66, 96, 130
]);

async function createSamplePdf(pageCount = 3) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 600]);
    page.drawText(`Page ${i + 1}`, { x: 50, y: 500, size: 20 });
  }
  return await doc.save();
}

test('reorder and delete pages', async () => {
  const pdfBytes = await createSamplePdf(3);
  const edited = await applyEdits(pdfBytes, { pageOrder: [2, 0] });
  const outDoc = await PDFDocument.load(edited);
  assert.equal(outDoc.getPageCount(), 2);
});

test('rotate pages by 90, 180, 270 degrees', async () => {
  const pdfBytes = await createSamplePdf(3);
  const edited = await applyEdits(pdfBytes, {
    rotations: { 0: 90, 1: 180, 2: 270 }
  });
  const outDoc = await PDFDocument.load(edited);
  assert.equal(outDoc.getPage(0).getRotation().angle, 90);
  assert.equal(outDoc.getPage(1).getRotation().angle, 180);
  assert.equal(outDoc.getPage(2).getRotation().angle, 270);
});

test('add text overlay, redaction box, and PNG signature', async () => {
  const pdfBytes = await createSamplePdf(1);
  const edited = await applyEdits(pdfBytes, {
    texts: [{ pageIndex: 0, text: 'CONFIDENTIAL', x: 50, y: 400, size: 16, color: '#ff0000' }],
    redactions: [{ pageIndex: 0, x: 40, y: 480, width: 120, height: 30 }],
    signatures: [{ pageIndex: 0, pngBytes: SAMPLE_PNG_BYTES, x: 50, y: 100, width: 100, height: 40 }]
  });
  assert.ok(edited instanceof Uint8Array);
  assert.ok(edited.byteLength > pdfBytes.byteLength);
  const outDoc = await PDFDocument.load(edited);
  assert.equal(outDoc.getPageCount(), 1);
});

test('rejects empty or corrupt PDF bytes', async () => {
  await assert.rejects(() => applyEdits(new Uint8Array(0), {}), /non-empty Uint8Array/);
  await assert.rejects(() => applyEdits(new Uint8Array([1, 2, 3, 4]), {}), /Invalid or corrupt PDF/);
});

test('rejects invalid edits object', async () => {
  const pdfBytes = await createSamplePdf(1);
  await assert.rejects(() => applyEdits(pdfBytes, null), /non-null object/);
  await assert.rejects(() => applyEdits(pdfBytes, []), /non-null object/);
});

test('rejects out-of-bounds pageIndex', async () => {
  const pdfBytes = await createSamplePdf(2);
  await assert.rejects(
    () => applyEdits(pdfBytes, { pageOrder: [0, 5] }),
    /out of bounds/
  );
  await assert.rejects(
    () => applyEdits(pdfBytes, { rotations: { 2: 90 } }),
    /out of bounds/
  );
  await assert.rejects(
    () => applyEdits(pdfBytes, { redactions: [{ pageIndex: -1, x: 0, y: 0, width: 10, height: 10 }] }),
    /out of bounds/
  );
});

test('rejects invalid rotation degrees', async () => {
  const pdfBytes = await createSamplePdf(1);
  await assert.rejects(
    () => applyEdits(pdfBytes, { rotations: { 0: 45 } }),
    /Invalid rotation degrees/
  );
});
