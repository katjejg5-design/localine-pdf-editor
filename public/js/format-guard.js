import { PdfiumTextEngine } from "../vendor/original-edit/core.bundle.js";
import { VENDOR_PATHS } from "./pdf-engine.js";

function isNearBlackHex(hex) {
  const clean = (hex || "#000000").replace("#", "");
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r <= 75 && g <= 75 && b <= 75;
}

function isBlueLinkColor(hex) {
  const clean = (hex || "").replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return b > 120 && b > r + 40;
}

function isSectionHeadingLine(lineRuns) {
  if (!lineRuns.length) return false;
  const fullText = lineRuns.map((r) => r.text).join(" ").trim();
  if (fullText.length < 4 || fullText.length > 48) return false;
  // Must be predominantly alphabetic uppercase, bold, and left-aligned (not centered name)
  const letters = fullText.replace(/[^A-Za-z]/g, "");
  if (letters.length < 4 || letters !== letters.toUpperCase()) return false;
  const first = lineRuns[0];
  if (first.x > 120) return false;
  if (first.fontSize >= 17) return false; // Exclude large candidate name
  const hasBold = lineRuns.some((r) => r.bold || /bold/i.test(r.fontName || ""));
  return hasBold && first.fontSize >= 10.5;
}

function groupRunsIntoVisualLines(runs) {
  const sorted = [...runs]
    .filter((r) => r.text && r.text.trim())
    .sort((a, b) => (Math.abs(a.y - b.y) > 3 ? a.y - b.y : a.x - b.x));
  const lines = [];
  for (const r of sorted) {
    const prev = lines[lines.length - 1];
    if (prev && Math.abs(prev.y - r.y) <= Math.max(3, r.fontSize * 0.35)) {
      prev.runs.push(r);
      prev.x = Math.min(prev.x, r.x);
      prev.endX = Math.max(prev.endX, r.x + r.w);
      prev.bottom = Math.max(prev.bottom, r.y + r.h);
      prev.y = Math.min(prev.y, r.y);
      prev.text = prev.runs.map((x) => x.text).join(" ").trim();
    } else {
      lines.push({
        y: r.y,
        x: r.x,
        endX: r.x + r.w,
        bottom: r.y + r.h,
        fontSize: r.fontSize,
        runs: [r],
        text: r.text.trim(),
      });
    }
  }
  return lines;
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function modeNumber(nums) {
  const counts = new Map();
  for (const n of nums) {
    const rounded = Math.round(n * 2) / 2;
    counts.set(rounded, (counts.get(rounded) || 0) + 1);
  }
  let best = 10;
  let bestC = -1;
  for (const [val, c] of counts.entries()) {
    if (c > bestC) {
      bestC = c;
      best = val;
    }
  }
  return best;
}

function modeString(strs, fallback = "helvetica") {
  const counts = new Map();
  for (const s of strs) counts.set(s, (counts.get(s) || 0) + 1);
  let best = fallback;
  let bestC = -1;
  for (const [val, c] of counts.entries()) {
    if (c > bestC) {
      bestC = c;
      best = val;
    }
  }
  return best;
}

/**
 * Inspects the current document (PDFium text runs + PdfCanvas placed objects)
 * against VMock Presentation / Format Standards.
 */
export async function auditDocumentFormat(core, { allowBlueLinks = true } = {}) {
  const pages = core.getPages();
  if (!pages.length) return null;

  const sourceBytes = await core.exportPdf().catch(() => core.getSourceBytes());
  if (!sourceBytes) return null;

  let engine;
  const allRuns = [];
  const pageData = [];

  try {
    engine = await PdfiumTextEngine.create(
      VENDOR_PATHS.pdfiumWasmUrl,
      sourceBytes,
      VENDOR_PATHS.fontAssetsUrl
    );
    for (const p of pages) {
      const runs = engine.readPage(p.index, p.rotation || 0);
      allRuns.push(...runs);
      pageData.push({
        pageIndex: p.index,
        width: p.width,
        height: p.height,
        runs,
        placedObjects: p.objects || [],
      });
    }
  } finally {
    engine?.destroy();
  }

  // Determine dominant body size, family, and heading size
  const linesByPage = pageData.map((pd) => ({
    ...pd,
    lines: groupRunsIntoVisualLines(pd.runs),
  }));

  const headingSizes = [];
  const bodySizes = [];
  const bodyFamilies = [];

  for (const pd of linesByPage) {
    for (const line of pd.lines) {
      if (isSectionHeadingLine(line.runs)) {
        headingSizes.push(line.runs[0].fontSize);
      } else if (line.runs[0].fontSize < 16) {
        for (const r of line.runs) {
          bodySizes.push(r.fontSize);
          if (r.fontFamily) bodyFamilies.push(r.fontFamily);
        }
      }
    }
  }

  const bodyFontSize = bodySizes.length ? modeNumber(bodySizes) : 10;
  const bodyFontFamily = bodyFamilies.length ? modeString(bodyFamilies, "helvetica") : "helvetica";
  const headingFontSize = headingSizes.length ? modeNumber(headingSizes) : 12;

  // 1. Color Check
  const nonBlackRuns = [];
  for (const r of allRuns) {
    if (!r.text.trim()) continue;
    const hex = (r.color || "#000000").toLowerCase();
    if (hex === "#000000") continue;
    const isLink = /@|https?:\/\/|linkedin\.com|github\.com/i.test(r.text);
    if (allowBlueLinks && isLink && isBlueLinkColor(hex)) continue;
    nonBlackRuns.push(r);
  }
  const nonBlackPlaced = [];
  for (const pd of pageData) {
    for (const obj of pd.placedObjects) {
      if (obj.type === "text" && (obj.color || "#000000").toLowerCase() !== "#000000") {
        nonBlackPlaced.push({ pageIndex: pd.pageIndex, obj });
      }
    }
  }

  // 2. Font Size Check
  const fontSizeOutliers = [];
  for (const pd of linesByPage) {
    for (const line of pd.lines) {
      if (isSectionHeadingLine(line.runs)) {
        if (Math.abs(line.runs[0].fontSize - headingFontSize) > 0.7) {
          fontSizeOutliers.push(`p.${pd.pageIndex + 1} heading "${line.text}" (${line.runs[0].fontSize.toFixed(1)}pt vs ${headingFontSize}pt)`);
        }
      } else if (line.runs[0].fontSize < 16) {
        for (const r of line.runs) {
          if (Math.abs(r.fontSize - bodyFontSize) > 0.7) {
            fontSizeOutliers.push(`p.${pd.pageIndex + 1} "${r.text.slice(0, 24)}" (${r.fontSize.toFixed(1)}pt vs ${bodyFontSize}pt)`);
          }
        }
      }
    }
    for (const obj of pd.placedObjects) {
      if (obj.type === "text" && Math.abs((obj.fontSize || 12) - bodyFontSize) > 0.7) {
        fontSizeOutliers.push(`p.${pd.pageIndex + 1} placed text (${obj.fontSize}pt vs ${bodyFontSize}pt)`);
      }
    }
  }

  // 3. Section Spacing Check (before & after section headings)
  const headingGaps = [];
  for (const pd of linesByPage) {
    for (let idx = 0; idx < pd.lines.length; idx++) {
      const line = pd.lines[idx];
      if (!isSectionHeadingLine(line.runs)) continue;
      const prev = idx > 0 ? pd.lines[idx - 1] : null;
      const next = idx + 1 < pd.lines.length ? pd.lines[idx + 1] : null;
      const gapBefore = prev ? line.y - prev.bottom : null;
      const gapAfter = next ? next.y - line.bottom : null;
      headingGaps.push({
        pageIndex: pd.pageIndex,
        title: line.text,
        gapBefore,
        gapAfter,
      });
    }
  }

  const beforeVals = headingGaps.map((g) => g.gapBefore).filter((v) => v !== null && v > 0);
  const afterVals = headingGaps.map((g) => g.gapAfter).filter((v) => v !== null && v > 0);
  const targetBefore = median(beforeVals);
  const targetAfter = median(afterVals);

  const spacingIssues = [];
  for (const g of headingGaps) {
    if (g.gapBefore !== null && Math.abs(g.gapBefore - targetBefore) > 4.0) {
      spacingIssues.push(`Before "${g.title}" (${g.gapBefore.toFixed(1)}pt vs ${targetBefore.toFixed(1)}pt)`);
    }
    if (g.gapAfter !== null && Math.abs(g.gapAfter - targetAfter) > 4.0) {
      spacingIssues.push(`After "${g.title}" (${g.gapAfter.toFixed(1)}pt vs ${targetAfter.toFixed(1)}pt)`);
    }
  }

  // 4. Bullet Period Consistency
  const bulletLines = [];
  for (const pd of linesByPage) {
    for (const line of pd.lines) {
      const t = line.text;
      if (/^[•●▪‣\-*]\s+/.test(t) && t.length > 28) {
        bulletLines.push(t);
      }
    }
  }
  const withPeriod = bulletLines.filter((t) => /\.\s*$/.test(t)).length;
  const withoutPeriod = bulletLines.length - withPeriod;
  const bulletMixed = withPeriod > 0 && withoutPeriod > 0;

  // 5. Margins & Page Fill (0.5" - 1.0" => 36pt - 72pt; >= 75% vertical fill)
  const marginIssues = [];
  const fillIssues = [];
  for (const pd of linesByPage) {
    if (!pd.lines.length) continue;
    const minX = Math.min(...pd.lines.map((l) => l.x));
    const maxX = Math.max(...pd.lines.map((l) => l.endX));
    const minY = Math.min(...pd.lines.map((l) => l.y));
    const maxY = Math.max(...pd.lines.map((l) => l.bottom));
    const rightMargin = pd.width - maxX;
    if (minX < 32 || rightMargin < 32 || minY < 30) {
      marginIssues.push(`p.${pd.pageIndex + 1} tight margins`);
    }
    const printableH = pd.height - 72;
    const fillRatio = (maxY - minY) / Math.max(1, printableH);
    if (fillRatio < 0.72) {
      fillIssues.push(`p.${pd.pageIndex + 1} ${Math.round(fillRatio * 100)}% filled (<75%)`);
    }
  }

  const checks = [
    {
      id: "color",
      label: "Color (#000000)",
      ok: nonBlackRuns.length === 0 && nonBlackPlaced.length === 0,
      detail:
        nonBlackRuns.length + nonBlackPlaced.length === 0
          ? "All text is pure black."
          : `${nonBlackRuns.length + nonBlackPlaced.length} non-black text item(s) detected.`,
    },
    {
      id: "spacing",
      label: "Section Spacing",
      ok: spacingIssues.length === 0,
      detail:
        spacingIssues.length === 0
          ? "Consistent spacing before and after section headings."
          : spacingIssues.join("; "),
    },
    {
      id: "fontsize",
      label: "Font Sizes",
      ok: fontSizeOutliers.length === 0,
      detail:
        fontSizeOutliers.length === 0
          ? `Uniform (${headingFontSize}pt headings / ${bodyFontSize}pt body).`
          : `${fontSizeOutliers.length} size outlier(s): ${fontSizeOutliers.slice(0, 2).join(", ")}`,
    },
    {
      id: "bullets",
      label: "Bullet Endings",
      ok: !bulletMixed,
      detail: bulletMixed
        ? `${withPeriod} bullet(s) end with period, ${withoutPeriod} do not.`
        : "Consistent bullet punctuation.",
    },
    {
      id: "margins",
      label: "Margins & Fill",
      ok: marginIssues.length === 0 && fillIssues.length === 0,
      detail:
        marginIssues.length + fillIssues.length === 0
          ? "Margins (0.5\"–1.0\") & >=75% page fill look good."
          : [...marginIssues, ...fillIssues].join("; "),
    },
  ];

  return {
    bodyFontSize,
    bodyFontFamily,
    headingFontSize,
    nonBlackRunsCount: nonBlackRuns.length,
    nonBlackPlacedCount: nonBlackPlaced.length,
    spacingIssuesCount: spacingIssues.length,
    fontSizeOutliersCount: fontSizeOutliers.length,
    targetBefore,
    targetAfter,
    checks,
    issuesCount: checks.filter((c) => !c.ok).length,
  };
}

/**
 * Automatically fixes VMock Presentation issues:
 * 1) Placed PdfCanvas text objects -> pure #000000 & matching bodyFontSize
 * 2) PDFium non-black text runs -> #000000
 * 3) Minor body font-size drift -> dominant bodyFontSize
 * 4) Uneven vertical section spacing -> uniform before/after gaps via PDFium matrix shift
 */
export async function autoFixDocumentFormat(core, { allowBlueLinks = true } = {}) {
  const audit = await auditDocumentFormat(core, { allowBlueLinks });
  if (!audit) return { fixed: false, summary: "No document loaded." };

  const actions = [];

  // 1. Normalize placed PdfCanvas text objects in-memory first
  let placedFixed = 0;
  for (const page of core.getPages()) {
    for (const obj of page.objects || []) {
      if (obj.type !== "text") continue;
      let changed = false;
      if ((obj.color || "#000000").toLowerCase() !== "#000000") {
        obj.color = "#000000";
        changed = true;
      }
      if (Math.abs((obj.fontSize || 12) - audit.bodyFontSize) > 0.6 && obj.text !== "✓") {
        obj.fontSize = audit.bodyFontSize;
        changed = true;
      }
      if (changed) placedFixed += 1;
    }
  }
  if (placedFixed > 0) actions.push(`normalized ${placedFixed} added text box(es)`);

  // 2. Apply PDFium color, size, and section-spacing repairs
  const sourceBytes = await core.exportPdf().catch(() => core.getSourceBytes());
  let engine;
  let updatedBytes = null;
  let colorFixed = 0;
  let sizeFixed = 0;
  let spacingFixed = 0;

  try {
    engine = await PdfiumTextEngine.create(
      VENDOR_PATHS.pdfiumWasmUrl,
      sourceBytes,
      VENDOR_PATHS.fontAssetsUrl
    );
    const edits = [];

    for (const p of core.getPages()) {
      const runs = engine.readPage(p.index, p.rotation || 0);
      const lines = groupRunsIntoVisualLines(runs);
      for (const line of lines) {
        const isHeading = isSectionHeadingLine(line.runs);
        for (const r of line.runs) {
          if (!r.text.trim()) continue;
          const hex = (r.color || "#000000").toLowerCase();
          const isLink = /@|https?:\/\/|linkedin\.com|github\.com/i.test(r.text);
          const keepBlue = allowBlueLinks && isLink && isBlueLinkColor(hex);
          const needsBlack = hex !== "#000000" && !keepBlue && (isNearBlackHex(hex) || !isLink || !allowBlueLinks);

          const needsSize =
            !isHeading &&
            r.fontSize < 16 &&
            Math.abs(r.fontSize - audit.bodyFontSize) > 0.5 &&
            Math.abs(r.fontSize - audit.bodyFontSize) <= 2.0;

          if (needsBlack || needsSize) {
            edits.push({
              ...r,
              pageIndex: p.index,
              originalText: r.text,
              newText: r.text,
              colorOverride: needsBlack ? "#000000" : undefined,
              fontSizeOverride: needsSize ? audit.bodyFontSize : undefined,
              pageRotation: p.rotation || 0,
            });
            if (needsBlack) colorFixed += 1;
            if (needsSize) sizeFixed += 1;
          }
        }
      }
    }

    if (edits.length > 0) {
      const res = engine.applyEdits(edits);
      const succeeded = edits.length - (res.failed?.length || 0);
      if (succeeded > 0) {
        updatedBytes = res.bytes;
      }
    }

    // Re-open updated bytes (if any) to fix section spacing cleanly via matrix shifts
    if (updatedBytes) {
      engine.destroy();
      engine = await PdfiumTextEngine.create(
        VENDOR_PATHS.pdfiumWasmUrl,
        updatedBytes,
        VENDOR_PATHS.fontAssetsUrl
      );
    }

    for (const p of core.getPages()) {
      if ((p.rotation || 0) !== 0) continue;
      const pagePtr = engine.page(p.index);
      const box = engine.box(p.index);
      if (!pagePtr || !box) continue;

      const runs = engine.readPage(p.index, 0);
      const lines = groupRunsIntoVisualLines(runs);
      const headings = lines
        .map((l, idx) => ({ line: l, idx }))
        .filter(({ line }) => isSectionHeadingLine(line.runs));

      if (headings.length < 2) continue;

      const targetBefore = audit.targetBefore > 0 ? audit.targetBefore : 13;
      const targetAfter = audit.targetAfter > 0 ? audit.targetAfter : 7;

      // Measure cumulative vertical adjustments top-to-bottom
      let cumulativeShiftUp = 0; // positive = move upward (+f in PDF coords)
      const objShifts = []; // { topThresholdDisplayY, deltaUp }

      for (let hIdx = 0; hIdx < headings.length; hIdx++) {
        const { line, idx } = headings[hIdx];
        const prev = idx > 0 ? lines[idx - 1] : null;
        const next = idx + 1 < lines.length ? lines[idx + 1] : null;

        if (prev) {
          const curBefore = line.y - prev.bottom;
          const diffBefore = curBefore - targetBefore;
          if (Math.abs(diffBefore) > 3.5) {
            cumulativeShiftUp += diffBefore;
            objShifts.push({ minDisplayY: line.y - 2, deltaUp: diffBefore });
            spacingFixed += 1;
          }
        }

        if (next) {
          const curAfter = next.y - line.bottom;
          const diffAfter = curAfter - targetAfter;
          if (Math.abs(diffAfter) > 3.5) {
            cumulativeShiftUp += diffAfter;
            objShifts.push({ minDisplayY: next.y - 2, deltaUp: diffAfter });
            spacingFixed += 1;
          }
        }
      }

      if (objShifts.length > 0 && Math.abs(cumulativeShiftUp) > 0.5) {
        const count = engine.m.FPDFPage_CountObjects(pagePtr);
        let movedAny = false;
        for (let k = 0; k < count; k++) {
          const objPtr = engine.m.FPDFPage_GetObject(pagePtr, k);
          const bounds = engine.objectBounds(objPtr);
          const mat = engine.objectMatrix(objPtr);
          if (!bounds || !mat) continue;
          const dispY = box.top - bounds.top;
          let totalShift = 0;
          for (const s of objShifts) {
            if (dispY >= s.minDisplayY) totalShift += s.deltaUp;
          }
          if (Math.abs(totalShift) > 0.5) {
            mat.f += totalShift;
            engine.setObjectMatrix(objPtr, mat);
            movedAny = true;
          }
        }
        if (movedAny) {
          engine.m.FPDFPage_GenerateContent(pagePtr);
          engine.reloadTextPage(p.index);
          updatedBytes = engine.save();
        }
      }
    }
  } finally {
    engine?.destroy();
  }

  if (colorFixed > 0) actions.push(`set ${colorFixed} text run(s) to pure #000000`);
  if (sizeFixed > 0) actions.push(`aligned ${sizeFixed} run(s) to ${audit.bodyFontSize}pt`);
  if (spacingFixed > 0) actions.push(`normalized ${spacingFixed} section gap(s)`);

  return {
    fixed: actions.length > 0,
    bytes: updatedBytes,
    placedFixed,
    summary: actions.length
      ? `Auto-fixed: ${actions.join(", ")}.`
      : "No automatic format changes needed.",
  };
}
