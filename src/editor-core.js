import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';

function assertValidPageIndex(pageIndex, pageCount, label) {
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
    throw new Error(`${label}: pageIndex ${pageIndex} is out of bounds (0..${pageCount - 1})`);
  }
}

function parseColor(color) {
  if (!color) return rgb(0, 0, 0);
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) {
    const r = parseInt(color.slice(1, 3), 16) / 255;
    const g = parseInt(color.slice(3, 5), 16) / 255;
    const b = parseInt(color.slice(5, 7), 16) / 255;
    return rgb(r, g, b);
  }
  if (
    typeof color === 'object' &&
    typeof color.r === 'number' &&
    typeof color.g === 'number' &&
    typeof color.b === 'number'
  ) {
    return rgb(color.r, color.g, color.b);
  }
  throw new Error('Invalid color format; expected #rrggbb or { r, g, b }');
}

/**
 * Apply structural and visual edits to a PDF document.
 * @param {Uint8Array} pdfBytes
 * @param {object} edits
 * @returns {Promise<Uint8Array>}
 */
export async function applyEdits(pdfBytes, edits) {
  if (!(pdfBytes instanceof Uint8Array) || pdfBytes.byteLength === 0) {
    throw new Error('pdfBytes must be a non-empty Uint8Array');
  }
  if (!edits || typeof edits !== 'object' || Array.isArray(edits)) {
    throw new Error('edits must be a non-null object');
  }

  let srcDoc;
  try {
    srcDoc = await PDFDocument.load(pdfBytes);
  } catch (err) {
    throw new Error(`Invalid or corrupt PDF: ${err.message}`);
  }

  const srcCount = srcDoc.getPageCount();
  let doc = srcDoc;

  if (edits.pageOrder !== undefined) {
    if (!Array.isArray(edits.pageOrder) || edits.pageOrder.length === 0) {
      throw new Error('pageOrder must be a non-empty array of page indices');
    }
    for (const idx of edits.pageOrder) {
      assertValidPageIndex(idx, srcCount, 'pageOrder');
    }
    doc = await PDFDocument.create();
    const copied = await doc.copyPages(srcDoc, edits.pageOrder);
    for (const page of copied) {
      doc.addPage(page);
    }
  }

  const pageCount = doc.getPageCount();

  if (edits.rotations !== undefined) {
    if (!edits.rotations || typeof edits.rotations !== 'object' || Array.isArray(edits.rotations)) {
      throw new Error('rotations must be an object mapping pageIndex to degrees');
    }
    for (const [key, deg] of Object.entries(edits.rotations)) {
      const idx = Number(key);
      assertValidPageIndex(idx, pageCount, 'rotations');
      if (deg !== 90 && deg !== 180 && deg !== 270) {
        throw new Error(`Invalid rotation degrees ${deg}; expected 90, 180, or 270`);
      }
      const page = doc.getPage(idx);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + deg) % 360));
    }
  }

  if (edits.redactions !== undefined) {
    if (!Array.isArray(edits.redactions)) {
      throw new Error('redactions must be an array');
    }
    for (const item of edits.redactions) {
      assertValidPageIndex(item.pageIndex, pageCount, 'redactions');
      if (
        !Number.isFinite(item.x) ||
        !Number.isFinite(item.y) ||
        !Number.isFinite(item.width) ||
        !Number.isFinite(item.height) ||
        item.width <= 0 ||
        item.height <= 0
      ) {
        throw new Error('redactions item must have finite x, y and positive width, height');
      }
      const page = doc.getPage(item.pageIndex);
      page.drawRectangle({
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        color: rgb(0, 0, 0),
        opacity: 1
      });
    }
  }

  if (edits.texts !== undefined) {
    if (!Array.isArray(edits.texts)) {
      throw new Error('texts must be an array');
    }
    if (edits.texts.length > 0) {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (const item of edits.texts) {
        assertValidPageIndex(item.pageIndex, pageCount, 'texts');
        if (typeof item.text !== 'string' || item.text.length === 0) {
          throw new Error('texts item must have a non-empty text string');
        }
        if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) {
          throw new Error('texts item must have finite x and y');
        }
        const size = item.size ?? 14;
        if (!Number.isFinite(size) || size <= 0) {
          throw new Error('texts item size must be a positive number');
        }
        const color = parseColor(item.color);
        const page = doc.getPage(item.pageIndex);
        page.drawText(item.text, {
          x: item.x,
          y: item.y,
          size,
          font,
          color
        });
      }
    }
  }

  if (edits.signatures !== undefined) {
    if (!Array.isArray(edits.signatures)) {
      throw new Error('signatures must be an array');
    }
    for (const item of edits.signatures) {
      assertValidPageIndex(item.pageIndex, pageCount, 'signatures');
      if (!(item.pngBytes instanceof Uint8Array) || item.pngBytes.byteLength === 0) {
        throw new Error('signatures item must have non-empty Uint8Array pngBytes');
      }
      if (
        !Number.isFinite(item.x) ||
        !Number.isFinite(item.y) ||
        !Number.isFinite(item.width) ||
        !Number.isFinite(item.height) ||
        item.width <= 0 ||
        item.height <= 0
      ) {
        throw new Error('signatures item must have finite x, y and positive width, height');
      }
      const img = await doc.embedPng(item.pngBytes);
      const page = doc.getPage(item.pageIndex);
      page.drawImage(img, {
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height
      });
    }
  }

  return await doc.save();
}
