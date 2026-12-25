import {
  PdfiumTextEngine,
  displayRectToPdf,
  displayToPdf,
} from "../vendor/original-edit/core.bundle.js";

export const VENDOR_PATHS = {
  workerSrc: "./vendor/original-edit/pdf.worker.min.js",
  pdfiumWasmUrl: "./vendor/original-edit/pdfium.wasm",
  fontAssetsUrl: "./vendor/original-edit/fonts/",
};

function sanitizeForWinAnsi(str) {
  return String(str || "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, "--")
    .replace(/–/g, "-")
    .replace(/…/g, "...")
    .replace(/•/g, "*")
    .replace(/✓/g, "v")
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "?");
}

function hexToRgb01(hex) {
  const clean = (hex || "#000000").replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0");
  const n = parseInt(full, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

let measureCanvasCtx = null;
function estimateTextWidth(text, fontSize = 10, fontFamily = "helvetica", bold = false, italic = false) {
  if (!measureCanvasCtx && typeof document !== "undefined") {
    measureCanvasCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCanvasCtx) return (text || "").length * fontSize * 0.52;
  const family =
    fontFamily === "times"
      ? '"Times New Roman", Times, serif'
      : fontFamily === "courier"
      ? '"Courier New", Courier, monospace'
      : "Arial, Helvetica, sans-serif";
  measureCanvasCtx.font = `${italic ? "italic " : ""}${bold ? "700 " : ""}${fontSize}px ${family}`;
  return measureCanvasCtx.measureText(text || "").width;
}

function cleanEditedLineText(newText, replace) {
  if (replace !== "") return newText;
  return newText
    .replace(/\s*\|\s*\|\s*/g, " | ")
    .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isDarkInk(hex) {
  const clean = (hex || "#000000").replace("#", "");
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r <= 75 && g <= 75 && b <= 75;
}

/**
 * Inspects AcroForm fields (via pdf-lib when readable) and widget annotations
 * (via PDF.js) so forms can be filled both on the PDF page and in the sidebar.
 */
export async function inspectDocumentMetadata(bytes, pdfJsDoc) {
  const formFields = [];
  const widgetsByPage = new Map();
  let isPdfLibEncrypted = false;

  if (window.PDFLib) {
    try {
      const pdfLibDoc = await window.PDFLib.PDFDocument.load(bytes, {
        ignoreEncryption: true,
        updateMetadata: false,
        throwOnInvalidObject: false,
      });
      isPdfLibEncrypted = Boolean(pdfLibDoc.isEncrypted);
      if (!isPdfLibEncrypted) {
        const {
          PDFCheckBox,
          PDFDropdown,
          PDFOptionList,
          PDFRadioGroup,
          PDFTextField,
          PDFSignature,
        } = window.PDFLib;
        const form = pdfLibDoc.getForm();
        for (const field of form.getFields()) {
          const name = field.getName();
          let type = "text";
          let options = [];
          let value = "";
          if (field instanceof PDFCheckBox) {
            type = "checkbox";
            value = field.isChecked();
          } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
            type = "dropdown";
            options = field.getOptions();
            const sel = field.getSelected();
            value = sel && sel.length ? sel[0] : options[0] || "";
          } else if (field instanceof PDFRadioGroup) {
            type = "radio";
            options = field.getOptions();
            value = field.getSelected() || "";
          } else if (field instanceof PDFTextField) {
            type = "text";
            value = field.getText() || "";
          } else if (field instanceof PDFSignature) {
            type = "signature";
          }
          formFields.push({ name, type, options, value, pageIndex: 0 });
        }
      }
    } catch (err) {
      console.warn("AcroForm inspection fallback:", err);
    }
  }

  let totalTextChars = 0;
  const fieldMap = new Map(formFields.map((f) => [f.name, f]));

  if (pdfJsDoc) {
    for (let i = 0; i < pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i + 1);
      const unscaledViewport = page.getViewport({ scale: 1 });
      try {
        const tc = await page.getTextContent();
        for (const item of tc.items) {
          if (item.str) totalTextChars += item.str.trim().length;
        }
      } catch {
        // Ignore text content errors on malformed pages
      }

      const widgets = [];
      try {
        const annotations = await page.getAnnotations({ intent: "display" });
        for (const annot of annotations) {
          const isWidget = annot.subtype === "Widget" || annot.annotationType === 20;
          if (!isWidget || !annot.rect) continue;
          const [vx1, vy1] = unscaledViewport.convertToViewportPoint(annot.rect[0], annot.rect[1]);
          const [vx2, vy2] = unscaledViewport.convertToViewportPoint(annot.rect[2], annot.rect[3]);
          const x = Math.min(vx1, vx2);
          const y = Math.min(vy1, vy2);
          const width = Math.abs(vx2 - vx1);
          const height = Math.abs(vy2 - vy1);
          const fMeta = fieldMap.get(annot.fieldName);
          if (fMeta && fMeta.pageIndex === 0 && i > 0) {
            fMeta.pageIndex = i;
          }
          widgets.push({
            id: annot.id || `w_${i}_${widgets.length}`,
            fieldName: annot.fieldName || "",
            fieldType: fMeta
              ? fMeta.type
              : annot.checkBox
              ? "checkbox"
              : annot.radioButton
              ? "radio"
              : "text",
            buttonValue: annot.buttonValue || "",
            options: fMeta
              ? fMeta.options
              : (annot.options || []).map((o) => o.displayValue || o.exportValue),
            x,
            y,
            width,
            height,
            pageIndex: i,
          });
        }
      } catch {
        // Ignore annotation errors
      }
      widgetsByPage.set(i, widgets);
    }
  }

  return {
    formFields,
    widgetsByPage,
    isPdfLibEncrypted,
    isLikelyScanned: totalTextChars < 10,
  };
}

/**
 * Finds text lines via PDF.js when PDFium cannot read/rewrite rotated or XObject text,
 * returning bounding boxes in display coordinates for clean whiteout + text fallback.
 */
export async function findFallbackTextMatches(pdfJsDoc, pages, query, { pageIndex = null, caseSensitive = false } = {}) {
  if (!pdfJsDoc || !query) return [];
  const matches = [];
  const needle = caseSensitive ? query : query.toLowerCase();

  for (const pageMeta of pages) {
    if (pageIndex !== null && pageMeta.index !== pageIndex) continue;
    const page = await pdfJsDoc.getPage((pageMeta.sourceIndex ?? pageMeta.index) + 1);
    const viewport = page.getViewport({ scale: 1, rotation: pageMeta.rotation || 0 });
    const tc = await page.getTextContent();

    // Group adjacent PDF.js text items into lines
    const tokens = [];
    for (const item of tc.items) {
      if (!item.str || !item.str.trim()) continue;
      const m = item.transform;
      // Convert PDF point to viewport display coordinates
      const [vx, vy] = viewport.convertToViewportPoint(m[4], m[5]);
      const fontSize = Math.max(6, Math.hypot(m[0], m[1]) || item.height || 11);
      const width = Math.max(4, item.width || item.str.length * fontSize * 0.5);
      tokens.push({
        str: item.str,
        x: vx,
        ty: vy,
        top: vy - fontSize * 0.85,
        bottom: vy + fontSize * 0.25,
        width,
        endX: vx + width,
        fontSize,
      });
    }
    tokens.sort((a, b) => (Math.abs(a.ty - b.ty) > 4 ? a.ty - b.ty : a.x - b.x));

    const lines = [];
    let cur = null;
    for (const t of tokens) {
      const join =
        cur &&
        Math.abs(t.ty - cur.ty) <= Math.max(3.5, cur.fontSize * 0.45) &&
        t.x - cur.endX <= cur.fontSize * 2.1 &&
        t.x >= cur.x - 4;
      if (join) {
        const gap = t.x - cur.endX;
        const space = gap > cur.fontSize * 0.18 && !cur.text.endsWith(" ") && !t.str.startsWith(" ");
        cur.text += (space ? " " : "") + t.str;
        cur.endX = Math.max(cur.endX, t.endX);
        cur.width = cur.endX - cur.x;
        cur.top = Math.min(cur.top, t.top);
        cur.bottom = Math.max(cur.bottom, t.bottom);
      } else {
        if (cur) lines.push(cur);
        cur = {
          text: t.str,
          x: t.x,
          y: t.top,
          top: t.top,
          bottom: t.bottom,
          endX: t.endX,
          width: t.width,
          ty: t.ty,
          fontSize: t.fontSize,
        };
      }
    }
    if (cur) lines.push(cur);

    for (const line of lines) {
      const hay = caseSensitive ? line.text : line.text.toLowerCase();
      if (hay.includes(needle)) {
        matches.push({
          pageIndex: pageMeta.index,
          text: line.text,
          x: line.x,
          y: line.top,
          width: line.width,
          height: line.bottom - line.top,
          fontSize: Math.round(line.fontSize),
        });
      }
    }
  }
  return matches;
}

/**
 * Replaces or deletes text directly inside PDF text objects via PDFium WASM,
 * and falls back automatically to whiteout + text objects for any runs that
 * PDFium could not modify (e.g., rotated text, Form XObjects, or unsupported glyphs).
 */
export async function replaceTextWithFallback(core, { find, replace, pageIndex = null, caseSensitive = false, strictBlack = true }) {
  const sourceBytes = await core.exportPdf();
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const rx = new RegExp(escaped, caseSensitive ? "g" : "ig");

  let engine;
  let pdfiumChanged = 0;
  let pdfiumFailed = [];
  let updatedBytes = null;

  try {
    engine = await PdfiumTextEngine.create(
      VENDOR_PATHS.pdfiumWasmUrl,
      sourceBytes,
      VENDOR_PATHS.fontAssetsUrl
    );
    const edits = [];
    const siblingShifts = []; // { pageIndex, y, minX, deltaX, fontSize }

    for (const page of core.getPages()) {
      if (pageIndex !== null && page.index !== pageIndex) continue;
      const pageRuns = engine.readPage(page.index, page.rotation || 0);
      for (const run of pageRuns) {
        rx.lastIndex = 0;
        if (!rx.test(run.text)) continue;
        rx.lastIndex = 0;
        let newText = run.text.replace(rx, replace);
        newText = cleanEditedLineText(newText, replace);
        if (newText !== run.text) {
          const oldW = estimateTextWidth(run.text, run.fontSize, run.fontFamily, run.bold, run.italic);
          const newW = newText === "" ? 0 : estimateTextWidth(newText, run.fontSize, run.fontFamily, run.bold, run.italic);
          const deltaX = newW - oldW;

          // Record horizontal shift for any right-hand sibling runs on the same baseline
          if ((page.rotation || 0) === 0 && Math.abs(deltaX) > 3) {
            const hasRightSibling = pageRuns.some(
              (other) =>
                other.key !== run.key &&
                Math.abs(other.y - run.y) <= Math.max(3, run.fontSize * 0.35) &&
                other.x > run.x + run.w - 4 &&
                other.x < 400 // Exclude right-aligned dates
            );
            if (hasRightSibling) {
              siblingShifts.push({
                pageIndex: page.index,
                y: run.y,
                minX: run.x + run.w - 2,
                deltaX,
                fontSize: run.fontSize,
              });
            }
          }

          edits.push({
            ...run,
            pageIndex: page.index,
            originalText: run.text,
            newText,
            background: "#ffffff",
            colorOverride: strictBlack && isDarkInk(run.color) ? "#000000" : undefined,
            pageRotation: page.rotation || 0,
          });
        }
      }
    }

    if (edits.length > 0) {
      const result = engine.applyEdits(edits);
      pdfiumFailed = result.failed || [];
      pdfiumChanged = edits.length - pdfiumFailed.length;
      if (pdfiumChanged > 0) {
        updatedBytes = result.bytes;
      }
    }

    // Shift right-hand sibling runs horizontally so same-line columns/pipes don't collide
    if (pdfiumChanged > 0 && siblingShifts.length > 0 && updatedBytes) {
      engine.destroy();
      engine = await PdfiumTextEngine.create(
        VENDOR_PATHS.pdfiumWasmUrl,
        updatedBytes,
        VENDOR_PATHS.fontAssetsUrl
      );
      let shiftedAny = false;
      for (const sh of siblingShifts) {
        const pagePtr = engine.page(sh.pageIndex);
        if (!pagePtr) continue;
        const runs = engine.readPage(sh.pageIndex, 0);
        for (const r of runs) {
          if (
            Math.abs(r.y - sh.y) <= Math.max(3, sh.fontSize * 0.35) &&
            r.x >= sh.minX &&
            r.x < 400 // keep right-aligned dates anchored
          ) {
            for (const m of r.members) {
              const mat = { ...m.matrix };
              mat.e += sh.deltaX;
              engine.setObjectMatrix(m.objPtr, mat);
              shiftedAny = true;
            }
          }
        }
        if (shiftedAny) {
          engine.m.FPDFPage_GenerateContent(pagePtr);
          engine.reloadTextPage(sh.pageIndex);
        }
      }
      if (shiftedAny) {
        updatedBytes = engine.save();
      }
    }
  } finally {
    engine?.destroy();
  }

  if (pdfiumChanged > 0 && pdfiumFailed.length === 0) {
    return {
      mode: "pdfium",
      changed: pdfiumChanged,
      fallbackChanged: 0,
      bytes: updatedBytes,
    };
  }

  // Fallback for failed runs or rotated/XObject text not exposed by PDFium readPage
  const fallbackTargets = [];
  if (pdfiumFailed.length > 0) {
    for (const f of pdfiumFailed) {
      fallbackTargets.push({
        pageIndex: f.pageIndex,
        x: f.x,
        y: f.y,
        width: f.w,
        height: f.h,
        fontSize: Math.round(f.fontSize || 10),
        newText: f.newText,
        color: strictBlack && isDarkInk(f.color) ? "#000000" : f.color || "#000000",
        fontFamily: f.fontFamily || "helvetica",
      });
    }
  } else if (pdfiumChanged === 0 && core.pdf) {
    const jsMatches = await findFallbackTextMatches(core.pdf, core.getPages(), find, {
      pageIndex,
      caseSensitive,
    });
    for (const m of jsMatches) {
      rx.lastIndex = 0;
      let newText = m.text.replace(rx, replace);
      newText = cleanEditedLineText(newText, replace);
      fallbackTargets.push({
        pageIndex: m.pageIndex,
        x: m.x,
        y: m.y,
        width: m.width,
        height: m.height,
        fontSize: m.fontSize,
        newText,
        color: "#000000",
        fontFamily: "helvetica",
      });
    }
  }

  return {
    mode: pdfiumChanged > 0 ? "hybrid" : "fallback",
    changed: pdfiumChanged,
    fallbackChanged: fallbackTargets.length,
    fallbackTargets,
    bytes: updatedBytes,
  };
}

export async function insertAroundWithPdfium(core, { anchor, insertText, position = "after", pageIndex = null, strictBlack = true }) {
  const sourceBytes = await core.exportPdf();
  const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const rx = new RegExp(escaped, "i");

  let engine;
  try {
    engine = await PdfiumTextEngine.create(
      VENDOR_PATHS.pdfiumWasmUrl,
      sourceBytes,
      VENDOR_PATHS.fontAssetsUrl
    );
    const edits = [];
    for (const page of core.getPages()) {
      if (pageIndex !== null && page.index !== pageIndex) continue;
      for (const run of engine.readPage(page.index, page.rotation || 0)) {
        if (!rx.test(run.text)) continue;
        const newText = run.text.replace(rx, (matched) =>
          position === "before" ? `${insertText} ${matched}` : `${matched} ${insertText}`
        );
        edits.push({
          ...run,
          pageIndex: page.index,
          originalText: run.text,
          newText,
          background: "#ffffff",
          colorOverride: strictBlack && isDarkInk(run.color) ? "#000000" : undefined,
          pageRotation: page.rotation || 0,
        });
        break;
      }
      if (edits.length) break;
    }

    if (!edits.length) return { changed: 0, bytes: null };
    const result = engine.applyEdits(edits);
    const changed = edits.length - result.failed.length;
    return { changed, bytes: changed > 0 ? result.bytes : null };
  } finally {
    engine?.destroy();
  }
}

export async function unifyFontsWithPdfium(core, targetFont) {
  const sourceBytes = await core.exportPdf();
  let engine;
  try {
    engine = await PdfiumTextEngine.create(
      VENDOR_PATHS.pdfiumWasmUrl,
      sourceBytes,
      VENDOR_PATHS.fontAssetsUrl
    );
    const edits = [];
    for (const page of core.getPages()) {
      for (const run of engine.readPage(page.index, page.rotation || 0)) {
        if (!run.text.trim()) continue;
        edits.push({
          ...run,
          pageIndex: page.index,
          originalText: run.text,
          newText: run.text,
          fontFamilyOverride: targetFont,
          pageRotation: page.rotation || 0,
        });
      }
    }
    if (!edits.length) return { changed: 0, failed: 0, bytes: null };
    const result = engine.applyEdits(edits);
    const changed = edits.length - result.failed.length;
    return {
      changed,
      failed: result.failed.length,
      bytes: changed > 0 ? result.bytes : null,
    };
  } finally {
    engine?.destroy();
  }
}

async function drawObjectsOnPdfLibDoc(pdfDoc, pagesMeta, objectsPages) {
  const { StandardFonts, rgb, degrees } = window.PDFLib;
  const fontCache = new Map();
  const getFont = async (family, bold, italic) => {
    const key = `${family}:${bold ? 1 : 0}:${italic ? 1 : 0}`;
    if (fontCache.has(key)) return fontCache.get(key);
    let std = StandardFonts.Helvetica;
    if (family === "times") {
      std =
        bold && italic
          ? StandardFonts.TimesRomanBoldItalic
          : bold
          ? StandardFonts.TimesRomanBold
          : italic
          ? StandardFonts.TimesRomanItalic
          : StandardFonts.TimesRoman;
    } else if (family === "courier") {
      std =
        bold && italic
          ? StandardFonts.CourierBoldOblique
          : bold
          ? StandardFonts.CourierBold
          : italic
          ? StandardFonts.CourierOblique
          : StandardFonts.Courier;
    } else {
      std =
        bold && italic
          ? StandardFonts.HelveticaBoldOblique
          : bold
          ? StandardFonts.HelveticaBold
          : italic
          ? StandardFonts.HelveticaOblique
          : StandardFonts.Helvetica;
    }
    const f = await pdfDoc.embedFont(std);
    fontCache.set(key, f);
    return f;
  };

  for (let i = 0; i < objectsPages.length; i++) {
    const pageObj = objectsPages[i];
    const pdfPage = pagesMeta[i];
    if (!pdfPage) continue;

    const rot = ((pageObj.sourceRotation || 0) + (pageObj.rotation || 0)) % 360;
    const pw = pageObj.width;
    const ph = pageObj.height;

    for (const obj of pageObj.objects || []) {
      const opacity = obj.opacity ?? 1;
      if (obj.type === "shape") {
        const rect = displayRectToPdf({ x: obj.x, y: obj.y, w: obj.w, h: obj.h }, rot, pw, ph);
        const fillRgb = obj.fill ? hexToRgb01(obj.fill) : null;
        const strokeRgb = obj.stroke ? hexToRgb01(obj.stroke) : null;
        pdfPage.drawRectangle({
          x: rect.x,
          y: rect.y,
          width: rect.w,
          height: rect.h,
          color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
          borderColor: strokeRgb ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b) : undefined,
          borderWidth: obj.strokeWidth || 0,
          opacity,
        });
      } else if (obj.type === "image" && obj.src) {
        const bytes = await fetch(obj.src).then((r) => r.arrayBuffer());
        const img = /jpe?g/i.test(obj.src)
          ? await pdfDoc.embedJpg(bytes)
          : await pdfDoc.embedPng(bytes);
        const pt = displayToPdf(obj.x, obj.y + obj.h, rot, pw, ph);
        pdfPage.drawImage(img, {
          x: pt.x,
          y: pt.y,
          width: obj.w,
          height: obj.h,
          rotate: degrees(rot),
          opacity,
        });
      } else if (obj.type === "text") {
        const font = await getFont(obj.fontFamily || "helvetica", obj.bold, obj.italic);
        const size = obj.fontSize || 10;
        const c = hexToRgb01(obj.color || "#000000");
        const lines = sanitizeForWinAnsi(obj.text || "").split(/\r?\n/);
        lines.forEach((line, idx) => {
          const pt = displayToPdf(obj.x, obj.y + size * 0.9 + idx * size * 1.25, rot, pw, ph);
          pdfPage.drawText(line, {
            x: pt.x,
            y: pt.y,
            size,
            font,
            color: rgb(c.r, c.g, c.b),
            rotate: degrees(rot),
            opacity,
          });
        });
      }
    }
  }
}

/**
 * Exports the final PDF:
 * 1) Applies PDFium original text edits (or fallback overlays)
 * 2) Preserves & populates AcroForm fields when present (with optional flatten)
 * 3) Falls back to high-DPI rasterized export if the PDF is permissions-encrypted
 */
export async function exportHybridPdf(core, { formFields = [], formValues = {}, flattenForms = false } = {}) {
  const prepared = await core.prepareOriginalEdits();
  const hasForms = formFields.length > 0 && window.PDFLib;

  // Path A: AcroForm-preserving export (modifies loaded PDFDocument directly without copyPages)
  if (hasForms) {
    try {
      const pdfDoc = await window.PDFLib.PDFDocument.load(prepared.bytes, {
        ignoreEncryption: true,
        updateMetadata: false,
        throwOnInvalidObject: false,
      });
      if (!pdfDoc.isEncrypted) {
        const form = pdfDoc.getForm();
        const helvetica = await pdfDoc.embedFont(window.PDFLib.StandardFonts.Helvetica);
        for (const meta of formFields) {
          const val = formValues[meta.name];
          try {
            if (meta.type === "checkbox") {
              const cb = form.getCheckBox(meta.name);
              if (val) cb.check();
              else cb.uncheck();
            } else if (meta.type === "dropdown") {
              const dd = form.getDropdown(meta.name);
              if (val) dd.select(String(val));
            } else if (meta.type === "radio") {
              const rg = form.getRadioGroup(meta.name);
              if (val) rg.select(String(val));
            } else if (meta.type === "text") {
              const tf = form.getTextField(meta.name);
              tf.setText(val ? sanitizeForWinAnsi(val) : "");
            }
          } catch (err) {
            console.warn(`Form field "${meta.name}" warning:`, err);
          }
        }
        try {
          form.updateFieldAppearances(helvetica);
          if (flattenForms) form.flatten();
        } catch (err) {
          console.warn("Form appearance warning:", err);
        }

        await drawObjectsOnPdfLibDoc(pdfDoc, pdfDoc.getPages(), prepared.pages);
        return { bytes: await pdfDoc.save(), mode: "acroform" };
      }
    } catch (err) {
      console.warn("AcroForm direct save fell back:", err);
    }
  }

  // Path B: Standard PdfCanvas export (PDFium edits + buildPdf)
  try {
    const bytes = await core.exportPdf();
    return { bytes, mode: "standard" };
  } catch (err) {
    // Path C: Encrypted/permissions-locked PDF fallback
    if (!/encrypted/i.test(err?.message || "") || !core.pdf || !window.PDFLib) {
      throw err;
    }
    const { PDFDocument } = window.PDFLib;
    const unlockedDoc = await PDFDocument.create();
    const pages = prepared.pages;

    for (let i = 0; i < pages.length; i++) {
      const pMeta = pages[i];
      const pdfJsPage = await core.pdf.getPage((pMeta.sourceIndex ?? i) + 1);
      const viewport = pdfJsPage.getViewport({ scale: 2, rotation: pMeta.rotation || 0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfJsPage.render({ canvasContext: ctx, viewport }).promise;

      const jpgDataUrl = canvas.toDataURL("image/jpeg", 0.92);
      const jpgBytes = await fetch(jpgDataUrl).then((r) => r.arrayBuffer());
      const embedded = await unlockedDoc.embedJpg(jpgBytes);
      const newPage = unlockedDoc.addPage([pMeta.width, pMeta.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: pMeta.width, height: pMeta.height });
    }

    await drawObjectsOnPdfLibDoc(unlockedDoc, unlockedDoc.getPages(), pages);
    return { bytes: await unlockedDoc.save(), mode: "unlocked-raster" };
  }
}
