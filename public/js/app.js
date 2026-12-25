import { PdfCanvas } from "../vendor/original-edit/core.bundle.js";
import {
  VENDOR_PATHS,
  inspectDocumentMetadata,
  findFallbackTextMatches,
  replaceTextWithFallback,
  insertAroundWithPdfium,
  unifyFontsWithPdfium,
  exportHybridPdf,
} from "./pdf-engine.js";
import { auditDocumentFormat, autoFixDocumentFormat } from "./format-guard.js";

(() => {
  const $ = (id) => document.getElementById(id);

  // DOM References
  const pdfUploadInput = $("pdf-upload-input");
  const loadSampleBtn = $("load-sample-btn");
  const emptySampleBtn = $("empty-sample-btn");
  const undoBtn = $("undo-btn");
  const redoBtn = $("redo-btn");
  const findReplaceBtn = $("find-replace-btn");
  const exportPdfBtn = $("export-pdf-btn");
  const flattenCheckbox = $("flatten-forms-checkbox");

  const voiceMicBtn = $("voice-mic-btn");
  const voiceMicLabel = $("voice-mic-label");
  const verbalInput = $("verbal-command-input");
  const runVerbalBtn = $("run-verbal-btn");
  const verbalHelpBtn = $("verbal-help-btn");

  const statusBanner = $("status-banner");
  const statusBadge = $("status-badge");
  const statusMessage = $("status-message");
  const statusDismiss = $("status-dismiss");

  const pdfStage = $("pdf-stage");
  const dropzoneEmpty = $("dropzone-empty");
  const pdfSurface = $("pdfSurface");

  const prevPageBtn = $("prev-page-btn");
  const nextPageBtn = $("next-page-btn");
  const pageIndicator = $("page-indicator");
  const zoomOutBtn = $("zoom-out-btn");
  const zoomInBtn = $("zoom-in-btn");
  const zoomFitBtn = $("zoom-fit-btn");
  const zoomLabel = $("zoom-label");
  const modeInstruction = $("mode-instruction");

  const formFieldsList = $("form-fields-list");
  const editsLogList = $("edits-log-list");
  const pagesNavList = $("pages-nav-list");
  const formCountBadge = $("form-count-badge");
  const editsCountBadge = $("edits-count-badge");
  const pagesCountBadge = $("pages-count-badge");

  const quickDateBtn = $("quick-date-btn");
  const quickSignBtn = $("quick-sign-btn");
  const quickWhiteoutBtn = $("quick-whiteout-btn");
  const quickDeleteSelectedBtn = $("quick-delete-selected-btn");

  const toolFontSize = $("tool-font-size");
  const toolFontFamily = $("tool-font-family");
  const toolBoldBtn = $("tool-bold-btn");
  const toolItalicBtn = $("tool-italic-btn");
  const toolAlignSelect = $("tool-align-select");
  const toolTextColor = $("tool-text-color");

  const unifyFontSelect = $("unify-font-select");
  const unifyFontBtn = $("unify-font-btn");
  const formatGuardBadge = $("format-guard-badge");
  const formatGuardStrict = $("format-guard-strict");
  const formatGuardList = $("format-guard-list");
  const formatAuditBtn = $("format-audit-btn");
  const formatAutofixBtn = $("format-autofix-btn");
  const savedSignaturesList = $("saved-signatures-list");

  // Signature Modal
  const signatureModal = $("signature-modal");
  const openSignModalBtn = $("open-sign-modal-btn");
  const sigSavePlaceBtn = $("sig-save-place-btn");
  const sigTypeInput = $("sig-type-input");
  const sigTypeCanvas = $("sig-type-preview-canvas");
  const sigUploadInput = $("sig-upload-input");
  const sigRemoveBg = $("sig-remove-bg");
  const sigUploadPreviewWrap = $("sig-upload-preview-wrap");
  const sigUploadPreviewImg = $("sig-upload-preview-img");

  // Find Modal
  const findModal = $("find-modal");
  const findQueryInput = $("find-query-input");
  const replaceQueryInput = $("replace-query-input");
  const findCaseSensitive = $("find-case-sensitive");
  const findMatchesInfo = $("find-matches-info");
  const replaceAllBtn = $("replace-all-btn");

  // Help Modal
  const helpModal = $("help-modal");

  // App State
  let activeMode = "text-edit";
  let fileName = "document.pdf";
  let selectedOriginal = null;
  let formFields = [];
  let formValues = {};
  let widgetsByPage = new Map();
  let savedSignatures = [];
  let pendingSignature = null;
  let docUndoBytesStack = [];
  let actionLog = [];

  let activeSigTab = "draw";
  let activeSigStyle = "script";
  let uploadedSigResult = null;
  let lastUploadedSigFile = null;

  const drawPad = window.SignaturePadController.initDrawPad(
    $("sig-draw-canvas"),
    $("sig-clear-btn"),
    document.querySelectorAll(".sig-color-btn")
  );

  // Initialize PdfCanvas (PDF.js + PDFium WASM)
  const core = new PdfCanvas(pdfSurface, {
    workerSrc: VENDOR_PATHS.workerSrc,
    pdfiumWasmUrl: VENDOR_PATHS.pdfiumWasmUrl,
    fontAssetsUrl: VENDOR_PATHS.fontAssetsUrl,
    initialZoom: "fit-width",
    accent: "#2563eb",
    onError: (err) => {
      showStatus(`PDF error: ${err?.message || err}`, "error", "ERROR");
      console.error(err);
    },
  });

  const MODE_HINTS = {
    "text-edit":
      "Click any existing PDF word or line directly on the page to edit it. Drag across text to select characters.",
    select:
      "Fill form fields directly on the page or drag/resize placed text boxes, whiteouts, and signatures.",
    "add-text": "Click anywhere on a page to place a new text box.",
    whiteout: "Click anywhere on a page to place a white cover box (great for scanned PDFs).",
    check: "Click anywhere on a form line or checkbox to place a checkmark (✓).",
    highlight: "Click anywhere on a page to place a translucent yellow highlight bar.",
    sign: "Click anywhere on a page to place your signature.",
  };

  let statusTimer = null;
  function showStatus(msg, kind = "info", badge = "INFO") {
    statusBanner.classList.remove("hidden", "error", "success");
    if (kind === "error") statusBanner.classList.add("error");
    if (kind === "success") statusBanner.classList.add("success");
    statusBadge.textContent = badge;
    statusMessage.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => statusBanner.classList.add("hidden"), 7000);
  }
  statusDismiss.addEventListener("click", () => statusBanner.classList.add("hidden"));

  function logAction(kind, summary) {
    actionLog.unshift({
      kind,
      summary,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    if (actionLog.length > 50) actionLog.pop();
    refreshSidebars();
  }

  function setMode(nextMode) {
    activeMode = nextMode;
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === nextMode);
    });
    modeInstruction.textContent = MODE_HINTS[nextMode] || "";

    if (core.getState().pageCount) {
      if (nextMode === "text-edit") {
        core.setTool("text-edit");
      } else {
        // Keep PdfCanvas in 'select' tool for custom placement & form clicking
        core.setTool("select");
      }
    }
  }

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.mode;
      if (m === "sign" && !pendingSignature) {
        if (savedSignatures.length > 0) {
          pendingSignature = savedSignatures[0];
          setMode("sign");
          showStatus("Click anywhere on the PDF to place your signature.", "info", "SIGN");
        } else {
          openSignatureModal();
        }
        return;
      }
      setMode(m);
    });
  });

  // Left Sidebar Tabs
  document.querySelectorAll(".sidebar-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".sidebar-tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".sidebar-panel").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $(`panel-${tab.dataset.tab}`).classList.add("active");
    });
  });

  // Style Controls
  function getCurrentStyle() {
    const rawColor = toolTextColor.value || "#000000";
    return {
      fontFamily: toolFontFamily.value || "helvetica",
      fontSize: Math.max(6, Math.min(72, Number(toolFontSize.value) || 10)),
      bold: toolBoldBtn.classList.contains("active"),
      italic: toolItalicBtn.classList.contains("active"),
      color: formatGuardStrict?.checked && isNearBlack(rawColor) ? "#000000" : rawColor,
      align: toolAlignSelect.value || "left",
    };
  }

  function isNearBlack(hex) {
    const c = (hex || "#000000").replace("#", "");
    if (c.length !== 6) return true;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return r <= 75 && g <= 75 && b <= 75;
  }

  function applyStyleToSelection() {
    const s = getCurrentStyle();
    if (selectedOriginal) {
      core.updateOriginalText({
        boldOverride: s.bold,
        italicOverride: s.italic,
        fontSizeOverride: s.fontSize,
        colorOverride: s.color,
      });
      return;
    }
    const sel = core.getSelection();
    if (sel?.type === "text") {
      core.updateSelected(s);
    }
  }

  [toolBoldBtn, toolItalicBtn].forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.classList.toggle("active");
      applyStyleToSelection();
    });
  });
  [toolFontSize, toolFontFamily, toolAlignSelect, toolTextColor].forEach((el) => {
    el.addEventListener("change", applyStyleToSelection);
  });

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
      sw.classList.add("active");
      toolTextColor.value = sw.dataset.color;
      applyStyleToSelection();
    });
  });
  toolTextColor.addEventListener("input", () => {
    document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
  });

  // Load PDF Bytes
  async function loadPdfBytes(bytes, name, { resetHistory = true } = {}) {
    try {
      showStatus(`Loading "${name}"...`, "info", "LOADING");
      if (resetHistory) {
        docUndoBytesStack = [];
        actionLog = [];
      }
      fileName = name;
      dropzoneEmpty.classList.add("hidden");
      pdfSurface.classList.remove("hidden");

      await core.load(bytes, { fileName: name });
      const meta = await inspectDocumentMetadata(bytes, core.pdf);

      if (resetHistory) {
        formFields = meta.formFields;
        formValues = {};
        for (const f of formFields) formValues[f.name] = f.value;
      }
      widgetsByPage = meta.widgetsByPage;

      exportPdfBtn.disabled = false;
      quickDateBtn.disabled = false;
      quickSignBtn.disabled = false;
      quickWhiteoutBtn.disabled = false;
      unifyFontBtn.disabled = false;
      formatAuditBtn.disabled = false;
      formatAutofixBtn.disabled = false;

      setMode(meta.isLikelyScanned ? "whiteout" : "text-edit");
      renderFormWidgetsOnPages();
      refreshSidebars();
      updateControls();
      runFormatAudit({ syncToolStyle: true }).catch(() => {});

      if (meta.isLikelyScanned) {
        showStatus(
          `Loaded "${name}" (scanned/image PDF detected). Use Whiteout + Add Text, Check, and Sign to edit anywhere.`,
          "info",
          "SCANNED PDF"
        );
      } else if (meta.isPdfLibEncrypted) {
        showStatus(
          `Loaded "${name}" (permissions-restricted PDF). Direct editing & unlocked export enabled.`,
          "info",
          "RESTRICTED PDF"
        );
      } else {
        showStatus(
          `Loaded "${name}" (${core.getState().pageCount} pages, ${formFields.length} form fields).`,
          "success",
          "READY"
        );
      }
    } catch (err) {
      console.error(err);
      showStatus(`Could not load PDF: ${err?.message || err}`, "error", "ERROR");
    }
  }

  pdfUploadInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    await loadPdfBytes(new Uint8Array(buf), file.name);
    pdfUploadInput.value = "";
  });

  async function loadSamplePdf() {
    if (!window.PDFLib) {
      showStatus("Sample PDF generator requires pdf-lib.", "error", "UNAVAILABLE");
      return;
    }
    const bytes = await window.SamplePDFGenerator.generateSamplePdfBytes();
    await loadPdfBytes(bytes, "Sample_Employment_Agreement.pdf");
  }
  loadSampleBtn.addEventListener("click", loadSamplePdf);
  emptySampleBtn.addEventListener("click", loadSamplePdf);

  // Drag & drop PDF on stage
  pdfStage.addEventListener("dragover", (e) => {
    e.preventDefault();
    pdfStage.classList.add("drag-over");
  });
  pdfStage.addEventListener("dragleave", () => pdfStage.classList.remove("drag-over"));
  pdfStage.addEventListener("drop", async (e) => {
    e.preventDefault();
    pdfStage.classList.remove("drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"))) {
      const buf = await file.arrayBuffer();
      await loadPdfBytes(new Uint8Array(buf), file.name);
    }
  });

  // PdfCanvas Events
  core.on("load", () => {
    updateControls();
    renderFormWidgetsOnPages();
  });

  core.on("pagechange", () => {
    updateControls();
    refreshSidebars();
  });

  let auditTimer = null;
  function scheduleFormatAudit() {
    if (!core.getState().pageCount) return;
    clearTimeout(auditTimer);
    auditTimer = setTimeout(() => {
      runFormatAudit({ syncToolStyle: false }).catch(() => {});
    }, 450);
  }

  async function runFormatAudit({ syncToolStyle = false } = {}) {
    if (!core.getState().pageCount) return null;
    const report = await auditDocumentFormat(core, { allowBlueLinks: true });
    if (!report) return null;

    if (syncToolStyle && formatGuardStrict.checked) {
      toolFontSize.value = Math.round(report.bodyFontSize || 10);
      if (report.bodyFontFamily === "times" || report.bodyFontFamily === "courier") {
        toolFontFamily.value = report.bodyFontFamily;
      } else {
        toolFontFamily.value = "helvetica";
      }
      toolTextColor.value = "#000000";
    }

    formatGuardBadge.classList.remove("ok", "warn");
    if (report.issuesCount === 0) {
      formatGuardBadge.classList.add("ok");
      formatGuardBadge.textContent = "Clean";
    } else {
      formatGuardBadge.classList.add("warn");
      formatGuardBadge.textContent = `${report.issuesCount} issue${report.issuesCount > 1 ? "s" : ""}`;
    }

    formatGuardList.innerHTML = "";
    for (const c of report.checks) {
      const div = document.createElement("div");
      div.className = `format-check-item ${c.ok ? "ok" : "warn"}`;
      div.innerHTML = `
        <div class="format-check-head">
          <span>${escapeHtml(c.label)}</span>
          <span>${c.ok ? "✓" : "!"}</span>
        </div>
        <div class="format-check-detail">${escapeHtml(c.detail)}</div>
      `;
      formatGuardList.appendChild(div);
    }
    return report;
  }

  async function runFormatAutoFix() {
    if (!core.getState().pageCount) return;
    formatAutofixBtn.disabled = true;
    try {
      const priorBytes = await core.exportPdf().catch(() => null);
      showStatus("Auditing & repairing colors, font sizes, and section spacing...", "info", "FORMAT GUARD");
      const res = await autoFixDocumentFormat(core, { allowBlueLinks: true });
      if (res.bytes) {
        if (priorBytes) docUndoBytesStack.push(new Uint8Array(priorBytes));
        await loadPdfBytes(res.bytes, fileName, { resetHistory: false });
      } else if (res.placedFixed > 0) {
        core.getPages().forEach((p) => core.renderObjects?.(p));
      }
      await runFormatAudit({ syncToolStyle: true });
      if (res.fixed) {
        logAction("FORMAT GUARD", res.summary);
        showStatus(res.summary, "success", "FORMAT FIXED");
      } else {
        showStatus("Format already meets VMock color, font-size, and spacing checks.", "success", "CLEAN");
      }
    } catch (err) {
      console.error(err);
      showStatus(`Format auto-fix failed: ${err?.message || err}`, "error", "ERROR");
    } finally {
      formatAutofixBtn.disabled = false;
    }
  }

  formatAuditBtn.addEventListener("click", () => runFormatAudit({ syncToolStyle: false }));
  formatAutofixBtn.addEventListener("click", runFormatAutoFix);

  core.on("change", () => {
    updateControls();
    renderFormWidgetsOnPages();
    refreshSidebars();
    scheduleFormatAudit();
  });

  core.on("originaledit", ({ edit }) => {
    selectedOriginal = edit;
    if (edit) {
      const rawColor = edit.colorOverride || edit.color || "#000000";
      if (formatGuardStrict.checked && isNearBlack(rawColor) && rawColor.toLowerCase() !== "#000000") {
        core.updateOriginalText({ colorOverride: "#000000" });
      }
      toolFontSize.value = Math.round(edit.fontSizeOverride || edit.fontSize || 10);
      toolBoldBtn.classList.toggle("active", Boolean(edit.boldOverride ?? edit.bold));
      toolItalicBtn.classList.toggle("active", Boolean(edit.italicOverride ?? edit.italic));
      toolTextColor.value = formatGuardStrict.checked && isNearBlack(rawColor) ? "#000000" : rawColor;
    }
    refreshSidebars();
  });

  core.on("selectionchange", ({ object }) => {
    quickDeleteSelectedBtn.disabled = !object;
    if (object && object.type === "text") {
      toolFontFamily.value = object.fontFamily || "helvetica";
      toolFontSize.value = Math.round(object.fontSize || 12);
      toolBoldBtn.classList.toggle("active", Boolean(object.bold));
      toolItalicBtn.classList.toggle("active", Boolean(object.italic));
      toolTextColor.value = object.color || "#111827";
      toolAlignSelect.value = object.align || "left";
    }
  });

  // Interactive Click Placement on PdfCanvas pages (Add Text, Whiteout, Check, Highlight, Sign)
  pdfSurface.addEventListener("click", async (e) => {
    if (!core.getState().pageCount) return;
    if (activeMode === "text-edit" || activeMode === "select") return;
    if (
      e.target.closest(".verbal-form-layer input") ||
      e.target.closest(".verbal-form-layer select") ||
      e.target.closest("[data-object-id]")
    ) {
      return;
    }

    const pageEl = e.target.closest(".pc-page");
    if (!pageEl) return;
    const pageIndex = Number(pageEl.dataset.pageIndex || 0);
    const zoom = core.getState().zoom || 1;
    const rect = pageEl.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;
    const style = getCurrentStyle();

    if (activeMode === "add-text") {
      core.addText(x, Math.max(4, y - style.fontSize * 0.6), {
        pageIndex,
        text: "New text",
        ...style,
      });
      logAction("ADD TEXT", `Added text box on p.${pageIndex + 1}`);
      setMode("select");
      showStatus("Double-click the text box to edit its wording, or drag to move.", "info", "ADDED");
    } else if (activeMode === "whiteout") {
      core.addShape("rect", {
        pageIndex,
        x: Math.max(4, x - 60),
        y: Math.max(4, y - 10),
        width: 140,
        height: 22,
        fill: "#ffffff",
        stroke: "#cbd5e1",
        strokeWidth: 0.5,
      });
      logAction("WHITEOUT", `Placed white cover box on p.${pageIndex + 1}`);
      setMode("select");
      showStatus("Whiteout box placed. Drag corners to resize, then use Add Text to write over it.", "info", "WHITEOUT");
    } else if (activeMode === "check") {
      core.addText(Math.max(4, x - 6), Math.max(4, y - 10), {
        pageIndex,
        text: "✓",
        fontFamily: "helvetica",
        fontSize: 15,
        bold: true,
        color: style.color,
      });
      logAction("CHECKMARK", `Placed checkmark on p.${pageIndex + 1}`);
    } else if (activeMode === "highlight") {
      core.addShape("rect", {
        pageIndex,
        x: Math.max(4, x - 75),
        y: Math.max(4, y - 8),
        width: 160,
        height: 18,
        fill: "#fde047",
        opacity: 0.42,
        stroke: null,
        strokeWidth: 0,
      });
      logAction("HIGHLIGHT", `Placed highlight bar on p.${pageIndex + 1}`);
      setMode("select");
    } else if (activeMode === "sign" && pendingSignature) {
      const sigW = 165;
      const sigH = Math.max(36, Math.round(sigW / (pendingSignature.aspect || 3)));
      await core.addImage(pendingSignature.dataUrl, {
        pageIndex,
        x: Math.max(8, x - sigW / 2),
        y: Math.max(8, y - sigH / 2),
        width: sigW,
        lockAspect: true,
      });
      logAction("SIGNATURE", `Placed "${pendingSignature.label}" on p.${pageIndex + 1}`);
      pendingSignature = null;
      setMode("select");
      showStatus("Signature placed. Drag to reposition or resize from corners.", "success", "SIGNED");
    }
  });

  // Render Interactive AcroForm Widgets on Top of PdfCanvas Pages
  function renderFormWidgetsOnPages() {
    if (!core.getState().pageCount) return;
    const zoom = core.getState().zoom || 1;
    const pageEls = pdfSurface.querySelectorAll(".pc-page");

    pageEls.forEach((pageEl) => {
      const pageIndex = Number(pageEl.dataset.pageIndex || 0);
      let layer = pageEl.querySelector(".verbal-form-layer");
      if (!layer) {
        layer = document.createElement("div");
        layer.className = "verbal-form-layer";
        pageEl.appendChild(layer);
      }
      layer.innerHTML = "";

      const widgets = widgetsByPage.get(pageIndex) || [];
      for (const w of widgets) {
        const val = formValues[w.fieldName];
        if (w.fieldType === "checkbox") {
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "pdf-widget-checkbox";
          cb.checked = Boolean(val);
          cb.style.left = `${w.x * zoom}px`;
          cb.style.top = `${w.y * zoom}px`;
          cb.style.width = `${Math.max(12, w.width * zoom)}px`;
          cb.style.height = `${Math.max(12, w.height * zoom)}px`;
          cb.title = w.fieldName;
          cb.addEventListener("change", () => {
            setFormField(w.fieldName, cb.checked);
          });
          layer.appendChild(cb);
        } else if (w.fieldType === "radio") {
          const rb = document.createElement("input");
          rb.type = "radio";
          rb.name = `pdf_radio_${w.fieldName}`;
          rb.className = "pdf-widget-checkbox";
          rb.checked = val === w.buttonValue;
          rb.style.left = `${w.x * zoom}px`;
          rb.style.top = `${w.y * zoom}px`;
          rb.style.width = `${Math.max(12, w.width * zoom)}px`;
          rb.style.height = `${Math.max(12, w.height * zoom)}px`;
          rb.addEventListener("change", () => {
            setFormField(w.fieldName, w.buttonValue);
          });
          layer.appendChild(rb);
        } else if (w.fieldType === "dropdown") {
          const sel = document.createElement("select");
          sel.className = "pdf-widget-select";
          sel.style.left = `${w.x * zoom}px`;
          sel.style.top = `${w.y * zoom}px`;
          sel.style.width = `${w.width * zoom}px`;
          sel.style.height = `${w.height * zoom}px`;
          sel.style.fontSize = `${Math.max(9, 10.5 * zoom)}px`;
          for (const optVal of w.options || []) {
            const opt = document.createElement("option");
            opt.value = optVal;
            opt.textContent = optVal;
            if (val === optVal) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener("change", () => {
            setFormField(w.fieldName, sel.value);
          });
          layer.appendChild(sel);
        } else if (w.fieldType === "text") {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.className = "pdf-widget-input";
          inp.value = val ? String(val) : "";
          inp.placeholder = w.fieldName;
          inp.style.left = `${w.x * zoom}px`;
          inp.style.top = `${w.y * zoom}px`;
          inp.style.width = `${w.width * zoom}px`;
          inp.style.height = `${w.height * zoom}px`;
          inp.style.fontSize = `${Math.max(9, 10.5 * zoom)}px`;
          inp.style.padding = `0 ${4 * zoom}px`;
          inp.addEventListener("change", () => {
            setFormField(w.fieldName, inp.value);
          });
          layer.appendChild(inp);
        }
      }
    });
  }

  function setFormField(fieldQuery, value) {
    const needle = String(fieldQuery || "").toLowerCase().trim();
    const target =
      formFields.find((f) => f.name.toLowerCase() === needle) ||
      formFields.find((f) => f.name.toLowerCase().includes(needle));
    if (!target) return null;

    if (target.type === "checkbox") {
      formValues[target.name] = Boolean(value);
    } else if (target.type === "dropdown" || target.type === "radio") {
      const valLower = String(value).toLowerCase();
      const opt =
        target.options.find((o) => o.toLowerCase() === valLower) ||
        target.options.find((o) => o.toLowerCase().includes(valLower));
      if (!opt) return null;
      formValues[target.name] = opt;
    } else {
      formValues[target.name] = String(value);
    }

    logAction("FORM", `Set "${target.name}" → ${formValues[target.name]}`);
    renderFormWidgetsOnPages();
    refreshSidebars();
    return target;
  }

  function refreshSidebars() {
    // Form Fields
    formCountBadge.textContent = formFields.length;
    if (!formFields.length) {
      formFieldsList.innerHTML =
        '<div class="empty-state">No AcroForm fields in this PDF. Use <strong>Add Text</strong>, <strong>Check</strong>, or <strong>Sign</strong> to fill flat forms.</div>';
    } else {
      formFieldsList.innerHTML = "";
      for (const f of formFields) {
        const card = document.createElement("div");
        card.className = "sidebar-field-card";
        const lbl = document.createElement("label");
        lbl.innerHTML = `<span>${escapeHtml(f.name)}</span><span class="field-type-tag">${f.type}</span>`;
        card.appendChild(lbl);

        const cur = formValues[f.name];
        if (f.type === "checkbox") {
          const wrap = document.createElement("label");
          wrap.className = "checkbox-inline";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = Boolean(cur);
          cb.addEventListener("change", () => setFormField(f.name, cb.checked));
          wrap.appendChild(cb);
          wrap.appendChild(document.createTextNode(cur ? "Checked" : "Unchecked"));
          card.appendChild(wrap);
        } else if (f.type === "dropdown" || f.type === "radio") {
          const sel = document.createElement("select");
          for (const optVal of f.options) {
            const opt = document.createElement("option");
            opt.value = optVal;
            opt.textContent = optVal;
            if (cur === optVal) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener("change", () => setFormField(f.name, sel.value));
          card.appendChild(sel);
        } else {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.value = cur ? String(cur) : "";
          inp.placeholder = `Enter ${f.name}...`;
          inp.addEventListener("change", () => setFormField(f.name, inp.value));
          card.appendChild(inp);
        }
        formFieldsList.appendChild(card);
      }
    }

    // Edits List (combine live PdfCanvas original edits + action log)
    const origEdits = core.getState().pageCount ? core.getOriginalEdits() : [];
    editsCountBadge.textContent = origEdits.length + actionLog.length;
    if (!origEdits.length && !actionLog.length) {
      editsLogList.innerHTML = '<div class="empty-state">No edits yet.</div>';
    } else {
      editsLogList.innerHTML = "";
      for (const e of origEdits) {
        const div = document.createElement("div");
        div.className = "edit-log-item";
        div.innerHTML = `
          <div class="edit-log-main">
            <span class="edit-log-kind">PDFIUM TEXT · p.${e.pageIndex + 1}</span>
            <div>${escapeHtml(e.originalText)} → <strong>${escapeHtml(e.newText || "(deleted)")}</strong></div>
          </div>
        `;
        editsLogList.appendChild(div);
      }
      for (const entry of actionLog) {
        const div = document.createElement("div");
        div.className = "edit-log-item";
        div.innerHTML = `
          <div class="edit-log-main">
            <span class="edit-log-kind">${escapeHtml(entry.kind)} · ${escapeHtml(entry.time)}</span>
            <div>${escapeHtml(entry.summary)}</div>
          </div>
        `;
        editsLogList.appendChild(div);
      }
    }

    // Pages Nav
    const pages = core.getState().pageCount ? core.getPages() : [];
    const curPage = core.getCurrentPage();
    pagesCountBadge.textContent = pages.length;
    pagesNavList.innerHTML = "";
    pages.forEach((p, idx) => {
      const btn = document.createElement("div");
      btn.className = "page-nav-item" + (idx === curPage ? " active" : "");
      btn.innerHTML = `<span>Page ${idx + 1}</span><small>${Math.round(p.width)}×${Math.round(p.height)} pt</small>`;
      btn.addEventListener("click", () => core.goToPage(idx));
      pagesNavList.appendChild(btn);
    });
  }

  function updateControls() {
    const state = core.getState();
    const total = state.pageCount || 0;
    const cur = state.currentPage || 0;
    pageIndicator.textContent = total ? `Page ${cur + 1} / ${total}` : "Page 0 / 0";
    prevPageBtn.disabled = !total || cur <= 0;
    nextPageBtn.disabled = !total || cur >= total - 1;
    zoomLabel.textContent = `${Math.round((state.zoom || 1) * 100)}%`;
    undoBtn.disabled = !state.canUndo && docUndoBytesStack.length === 0;
    redoBtn.disabled = !state.canRedo;
  }

  // Navigation & Zoom
  prevPageBtn.addEventListener("click", () => {
    if (core.getState().pageCount) core.goToPage(Math.max(0, core.getCurrentPage() - 1));
  });
  nextPageBtn.addEventListener("click", () => {
    if (core.getState().pageCount) {
      core.goToPage(Math.min(core.getState().pageCount - 1, core.getCurrentPage() + 1));
    }
  });
  zoomInBtn.addEventListener("click", () => core.zoomIn());
  zoomOutBtn.addEventListener("click", () => core.zoomOut());
  zoomFitBtn.addEventListener("click", () => core.fitWidth());

  // Undo / Redo (handles both PdfCanvas object undo and PDFium byte-snapshot undo)
  async function doUndo() {
    if (core.getState().canUndo) {
      core.undo();
      showStatus("Undid last edit.", "info", "UNDO");
      return;
    }
    if (docUndoBytesStack.length > 0) {
      const prevBytes = docUndoBytesStack.pop();
      await loadPdfBytes(prevBytes, fileName, { resetHistory: false });
      showStatus("Restored document before last PDFium batch edit.", "info", "UNDO");
    }
  }
  function doRedo() {
    if (core.getState().canRedo) {
      core.redo();
      showStatus("Redid edit.", "info", "REDO");
    }
  }
  undoBtn.addEventListener("click", doUndo);
  redoBtn.addEventListener("click", doRedo);

  // Quick Actions
  quickWhiteoutBtn.addEventListener("click", () => setMode("whiteout"));
  quickDeleteSelectedBtn.addEventListener("click", () => {
    core.deleteSelected();
    quickDeleteSelectedBtn.disabled = true;
  });

  quickDateBtn.addEventListener("click", () => {
    if (!core.getState().pageCount) return;
    const today = new Date().toISOString().slice(0, 10);
    const dateField = formFields.find((f) => /date signed|date/i.test(f.name) && !formValues[f.name]);
    if (dateField) {
      setFormField(dateField.name, today);
      core.goToPage(dateField.pageIndex || 0);
      showStatus(`Filled "${dateField.name}" with ${today}.`, "success", "DATE");
      return;
    }
    const pageIndex = core.getCurrentPage();
    const page = core.getPages()[pageIndex];
    core.addText(page.width * 0.62, page.height * 0.78, {
      pageIndex,
      text: today,
      ...getCurrentStyle(),
    });
    logAction("DATE", `Added date (${today}) on p.${pageIndex + 1}`);
    setMode("select");
  });

  quickSignBtn.addEventListener("click", openSignatureModal);
  openSignModalBtn.addEventListener("click", openSignatureModal);

  // Unify Document Font (from paperline-pdf-editor)
  async function handleUnifyFont(targetFont) {
    if (!core.getState().pageCount) return;
    unifyFontBtn.disabled = true;
    try {
      const priorBytes = await core.exportPdf();
      showStatus(`Rewriting PDF text objects to ${targetFont}...`, "info", "UNIFY FONT");
      const res = await unifyFontsWithPdfium(core, targetFont);
      if (!res.changed) {
        showStatus("No editable PDF text objects found to unify (page may be scanned or rotated).", "error", "NO CHANGE");
        return;
      }
      docUndoBytesStack.push(new Uint8Array(priorBytes));
      await loadPdfBytes(res.bytes, fileName, { resetHistory: false });
      logAction("UNIFY FONT", `Applied ${targetFont} to ${res.changed} text run(s)`);
      showStatus(
        res.failed
          ? `Unified ${res.changed} text run(s) to ${targetFont} (${res.failed} could not be rewritten).`
          : `Unified ${res.changed} text run(s) to ${targetFont}.`,
        "success",
        "UNIFIED"
      );
    } catch (err) {
      showStatus(`Could not unify fonts: ${err?.message || err}`, "error", "ERROR");
    } finally {
      unifyFontBtn.disabled = false;
    }
  }
  unifyFontBtn.addEventListener("click", () => handleUnifyFont(unifyFontSelect.value));

  // Signature Modal Logic
  function openSignatureModal() {
    signatureModal.classList.remove("hidden");
    updateTypedPreview();
  }
  function closeModal(id) {
    $(id).classList.add("hidden");
  }
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".sig-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".sig-tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".sig-panel").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      activeSigTab = tab.dataset.sigTab;
      $(`sig-panel-${activeSigTab}`).classList.add("active");
    });
  });

  document.querySelectorAll(".sig-style-option").forEach((opt) => {
    opt.addEventListener("click", () => {
      document.querySelectorAll(".sig-style-option").forEach((o) => o.classList.remove("active"));
      opt.classList.add("active");
      activeSigStyle = opt.dataset.style;
      updateTypedPreview();
    });
  });

  function updateTypedPreview() {
    const name = sigTypeInput.value.trim() || "Jane Doe";
    document.querySelectorAll(".sig-style-option .preview-font").forEach((el) => {
      el.textContent = name;
    });
    const ctx = sigTypeCanvas.getContext("2d");
    ctx.clearRect(0, 0, sigTypeCanvas.width, sigTypeCanvas.height);
    const res = window.SignaturePadController.renderTypedSignature(name, activeSigStyle, "#111827");
    if (res) {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(
          (sigTypeCanvas.width - 24) / img.width,
          (sigTypeCanvas.height - 20) / img.height
        );
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (sigTypeCanvas.width - w) / 2, (sigTypeCanvas.height - h) / 2, w, h);
      };
      img.src = res.dataUrl;
    }
  }
  sigTypeInput.addEventListener("input", updateTypedPreview);

  async function handleSigUpload() {
    if (!lastUploadedSigFile) return;
    uploadedSigResult = await window.SignaturePadController.processUploadedImage(
      lastUploadedSigFile,
      sigRemoveBg.checked
    );
    sigUploadPreviewImg.src = uploadedSigResult.dataUrl;
    sigUploadPreviewWrap.classList.remove("hidden");
  }
  sigUploadInput.addEventListener("change", async () => {
    const file = sigUploadInput.files?.[0];
    if (!file) return;
    lastUploadedSigFile = file;
    await handleSigUpload();
  });
  sigRemoveBg.addEventListener("change", handleSigUpload);

  function addSavedSignature(sig) {
    savedSignatures.unshift({ id: "sig_" + Date.now(), ...sig });
    if (savedSignatures.length > 6) savedSignatures.pop();
    renderSavedSignatures();
  }

  function renderSavedSignatures() {
    if (!savedSignatures.length) {
      savedSignaturesList.innerHTML =
        '<div class="empty-state">No saved signatures yet. Click "+ Create" or type <code>sign as "Your Name"</code>.</div>';
      return;
    }
    savedSignaturesList.innerHTML = "";
    for (const sig of savedSignatures) {
      const card = document.createElement("div");
      card.className = "saved-sig-card";
      card.innerHTML = `<img src="${sig.dataUrl}" alt="${escapeHtml(sig.label)}" /><span class="btn btn-xs btn-secondary">Place</span>`;
      card.addEventListener("click", () => {
        if (!core.getState().pageCount) return;
        pendingSignature = sig;
        setMode("sign");
        showStatus("Click anywhere on the PDF to place this signature.", "info", "SIGN");
      });
      savedSignaturesList.appendChild(card);
    }
  }

  sigSavePlaceBtn.addEventListener("click", () => {
    let result = null;
    let label = "Drawn Signature";
    if (activeSigTab === "draw") {
      result = drawPad.exportPng();
      if (!result) return showStatus("Please draw your signature first.", "error", "EMPTY");
    } else if (activeSigTab === "type") {
      const name = sigTypeInput.value.trim();
      if (!name) return showStatus("Please type your name first.", "error", "EMPTY");
      result = window.SignaturePadController.renderTypedSignature(name, activeSigStyle, "#111827");
      label = name;
    } else if (activeSigTab === "upload") {
      result = uploadedSigResult;
      label = "Uploaded Signature";
      if (!result) return showStatus("Please upload an image first.", "error", "EMPTY");
    }

    if (result) {
      addSavedSignature({ ...result, label });
      closeModal("signature-modal");
      if (core.getState().pageCount) {
        pendingSignature = { ...result, label };
        setMode("sign");
        showStatus("Signature saved! Click anywhere on the PDF to place it.", "success", "SIGN");
      }
    }
  });

  // Bulk Replace Helper (PDFium direct rewrite + automatic fallback overlay)
  async function runBulkReplace({ find, replace, pageIndex = null, caseSensitive = false }) {
    const priorBytes = await core.exportPdf().catch(() => null);
    const res = await replaceTextWithFallback(core, {
      find,
      replace,
      pageIndex,
      caseSensitive,
      strictBlack: Boolean(formatGuardStrict?.checked),
    });

    if (res.changed === 0 && res.fallbackChanged === 0) {
      return { total: 0 };
    }

    if (res.bytes) {
      if (priorBytes) docUndoBytesStack.push(new Uint8Array(priorBytes));
      await loadPdfBytes(res.bytes, fileName, { resetHistory: false });
    }

    if (res.fallbackTargets && res.fallbackTargets.length > 0) {
      for (const ft of res.fallbackTargets) {
        core.addShape("rect", {
          pageIndex: ft.pageIndex,
          x: Math.max(0, ft.x - 1),
          y: Math.max(0, ft.y - 1),
          width: Math.max(12, ft.width + 4),
          height: Math.max(10, ft.height + 2),
          fill: "#ffffff",
          stroke: null,
          strokeWidth: 0,
        });
        if (ft.newText) {
          core.addText(ft.x, ft.y, {
            pageIndex: ft.pageIndex,
            text: ft.newText,
            fontFamily: ft.fontFamily || "helvetica",
            fontSize: ft.fontSize || Number(toolFontSize.value) || 10,
            color: formatGuardStrict?.checked ? "#000000" : ft.color || "#000000",
          });
        }
      }
    }

    return {
      total: res.changed + res.fallbackChanged,
      pdfiumCount: res.changed,
      fallbackCount: res.fallbackChanged,
    };
  }

  // Find & Replace Modal
  function openFindModal() {
    if (!core.getState().pageCount) return;
    findMatchesInfo.textContent = "";
    findModal.classList.remove("hidden");
    findQueryInput.focus();
  }
  findReplaceBtn.addEventListener("click", openFindModal);

  replaceAllBtn.addEventListener("click", async () => {
    const q = findQueryInput.value;
    const rep = replaceQueryInput.value;
    if (!q) return;
    replaceAllBtn.disabled = true;
    findMatchesInfo.textContent = "Applying...";
    try {
      const outcome = await runBulkReplace({
        find: q,
        replace: rep,
        caseSensitive: findCaseSensitive.checked,
      });
      if (outcome.total > 0) {
        logAction("REPLACE", `"${q}" → "${rep}" (${outcome.total}x)`);
        closeModal("find-modal");
        showStatus(
          `Updated ${outcome.total} match(es): "${q}" → "${rep}"` +
            (outcome.fallbackCount ? ` (${outcome.fallbackCount} via whiteout overlay)` : " directly in PDF text objects."),
          "success",
          "REPLACED"
        );
      } else {
        findMatchesInfo.textContent = "No editable match found (if scanned, use Whiteout + Add Text).";
      }
    } catch (err) {
      showStatus(`Replace failed: ${err?.message || err}`, "error", "ERROR");
    } finally {
      replaceAllBtn.disabled = false;
    }
  });

  // Verbal Help Modal
  verbalHelpBtn.addEventListener("click", () => helpModal.classList.remove("hidden"));

  // Verbal Command Execution
  async function executeVerbalCommand(raw, { fromSpeech = false } = {}) {
    const cmd = window.VerbalCommandParser.parse(raw, { fromSpeech });
    if (cmd.type === "empty") return;

    if (cmd.type === "undo") return doUndo();
    if (cmd.type === "redo") return doRedo();
    if (cmd.type === "zoom_in") return core.zoomIn();
    if (cmd.type === "zoom_out") return core.zoomOut();

    if (!core.getState().pageCount) {
      showStatus("Load a PDF (or click Sample PDF) before running verbal edits.", "error", "NO PDF");
      return;
    }

    switch (cmd.type) {
      case "replace": {
        const outcome = await runBulkReplace({
          find: cmd.find,
          replace: cmd.replace,
          pageIndex: cmd.pageIndex,
        });
        if (outcome.total > 0) {
          logAction("VERBAL REPLACE", `"${cmd.find}" → "${cmd.replace}" (${outcome.total}x)`);
          showStatus(
            `Replaced "${cmd.find}" with "${cmd.replace}" (${outcome.total}x).`,
            "success",
            "WORDS EDITED"
          );
        } else {
          showStatus(
            `Could not find "${cmd.find}". For scanned pages, use Whiteout + Add Text.`,
            "error",
            "NOT FOUND"
          );
        }
        break;
      }
      case "delete_text": {
        const outcome = await runBulkReplace({
          find: cmd.find,
          replace: "",
          pageIndex: cmd.pageIndex,
        });
        if (outcome.total > 0) {
          logAction("VERBAL DELETE", `Deleted "${cmd.find}" (${outcome.total}x)`);
          showStatus(`Deleted "${cmd.find}" (${outcome.total}x).`, "success", "DELETED");
        } else {
          showStatus(`Could not find "${cmd.find}" to delete.`, "error", "NOT FOUND");
        }
        break;
      }
      case "insert_around": {
        const priorBytes = await core.exportPdf().catch(() => null);
        const res = await insertAroundWithPdfium(core, {
          ...cmd,
          strictBlack: Boolean(formatGuardStrict?.checked),
        });
        if (res.changed > 0 && res.bytes) {
          if (priorBytes) docUndoBytesStack.push(new Uint8Array(priorBytes));
          await loadPdfBytes(res.bytes, fileName, { resetHistory: false });
          logAction("INSERT", `Inserted "${cmd.insertText}" ${cmd.position} "${cmd.anchor}"`);
          showStatus(`Inserted "${cmd.insertText}" ${cmd.position} "${cmd.anchor}".`, "success", "INSERTED");
        } else {
          showStatus(`Could not rewrite anchor "${cmd.anchor}" in PDFium text objects.`, "error", "NOT FOUND");
        }
        break;
      }
      case "unify_font": {
        await handleUnifyFont(cmd.font);
        break;
      }
      case "highlight": {
        if (!core.pdf) {
          showStatus("Load a PDF first to highlight text.", "error", "NO PDF");
          break;
        }
        const matches = await findFallbackTextMatches(core.pdf, core.getPages(), cmd.find, {
          pageIndex: cmd.pageIndex,
        });
        if (!matches.length) {
          showStatus(`Could not find "${cmd.find}" to highlight.`, "error", "NOT FOUND");
          break;
        }
        for (const m of matches) {
          core.addShape("rect", {
            pageIndex: m.pageIndex,
            x: Math.max(0, m.x - 1),
            y: Math.max(0, m.y - 1),
            width: Math.max(12, m.width + 2),
            height: Math.max(10, m.height + 2),
            fill: "#fde047",
            opacity: 0.42,
            stroke: null,
            strokeWidth: 0,
          });
        }
        logAction("HIGHLIGHT", `Highlighted "${cmd.find}" (${matches.length}x)`);
        setMode("select");
        showStatus(`Highlighted "${cmd.find}" (${matches.length} match(es)).`, "success", "HIGHLIGHTED");
        break;
      }
      case "check_format": {
        const rep = await runFormatAudit({ syncToolStyle: false });
        if (rep) {
          showStatus(
            rep.issuesCount === 0
              ? "Format Guard: All VMock presentation checks look clean!"
              : `Format Guard found ${rep.issuesCount} issue(s). Click Auto-Fix in the right panel.`,
            rep.issuesCount === 0 ? "success" : "error",
            "FORMAT AUDIT"
          );
        }
        break;
      }
      case "fix_format": {
        await runFormatAutoFix();
        break;
      }
      case "fill_field": {
        const target = setFormField(cmd.field, cmd.value);
        if (target) {
          core.goToPage(target.pageIndex || 0);
          showStatus(`Filled "${target.name}" with "${cmd.value}".`, "success", "FORM FILLED");
        } else {
          showStatus(`No form field matching "${cmd.field}" found.`, "error", "NO FIELD");
        }
        break;
      }
      case "check_field": {
        const target = setFormField(cmd.field, cmd.checked);
        if (target) {
          core.goToPage(target.pageIndex || 0);
          showStatus(`${cmd.checked ? "Checked" : "Unchecked"} "${target.name}".`, "success", "FORM FILLED");
        } else {
          showStatus(`No checkbox matching "${cmd.field}" found.`, "error", "NO FIELD");
        }
        break;
      }
      case "sign": {
        if (cmd.name) {
          const sig = window.SignaturePadController.renderTypedSignature(cmd.name, "script", "#1e3a8a");
          if (sig) {
            addSavedSignature({ ...sig, label: cmd.name });
            const pages = core.getPages();
            let targetIdx = pages.length - 1;
            let p = pages[targetIdx];
            let sigX = Math.max(48, p.width * 0.1);
            let sigY = Math.max(60, p.height * 0.62);
            if (core.pdf) {
              const cues = await findFallbackTextMatches(core.pdf, pages, "signature");
              if (cues.length) {
                const cue = cues[cues.length - 1];
                targetIdx = cue.pageIndex;
                p = pages[targetIdx];
                sigX = Math.max(36, cue.x + 12);
                sigY = Math.min(p.height - 60, cue.y + cue.height + 8);
              }
            }
            await core.addImage(sig.dataUrl, {
              pageIndex: targetIdx,
              x: sigX,
              y: sigY,
              width: 170,
              lockAspect: true,
            });
            logAction("SIGN", `Signed as "${cmd.name}" on p.${targetIdx + 1}`);
            core.goToPage(targetIdx);
            setMode("select");
            showStatus(`Placed signature for "${cmd.name}" on Page ${targetIdx + 1}. Drag to adjust.`, "success", "SIGNED");
          }
        } else {
          openSignatureModal();
        }
        break;
      }
      case "add_date":
        quickDateBtn.click();
        break;
      case "goto_page":
        core.goToPage(cmd.pageIndex);
        break;
      case "next_page":
        nextPageBtn.click();
        break;
      case "prev_page":
        prevPageBtn.click();
        break;
      case "export":
        exportPdfBtn.click();
        break;
      default:
        showStatus(
          `Didn't recognize "${raw}". Try: replace "old" with "new", fill "Full Name" with "Jane Doe", check "Agree", or sign as "Jane Doe".`,
          "error",
          "UNKNOWN"
        );
    }
  }

  runVerbalBtn.addEventListener("click", async () => {
    const val = verbalInput.value.trim();
    if (!val) return;
    verbalInput.value = "";
    await executeVerbalCommand(val);
  });

  verbalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runVerbalBtn.click();
    }
  });

  // Quick command chips
  document.querySelectorAll(".cmd-chip").forEach((chip) => {
    chip.addEventListener("click", async () => {
      const tpl = chip.dataset.cmd || "";
      if (!tpl) return;
      if (chip.dataset.autorun === "true") {
        await executeVerbalCommand(tpl);
        return;
      }
      verbalInput.value = tpl;
      verbalInput.focus();
      const firstEmpty = tpl.indexOf('""');
      if (firstEmpty !== -1) {
        verbalInput.setSelectionRange(firstEmpty + 1, firstEmpty + 1);
      }
    });
  });

  // Web Speech API Voice Recognition
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isListening = false;
  let startWatchdog = null;

  function resetMicUi() {
    clearTimeout(startWatchdog);
    isListening = false;
    voiceMicBtn.classList.remove("listening");
    voiceMicLabel.textContent = "Speak Command";
  }

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      clearTimeout(startWatchdog);
      isListening = true;
      voiceMicBtn.classList.add("listening");
      voiceMicLabel.textContent = "Listening...";
      showStatus("Listening... speak your command now (click button again to stop).", "info", "VOICE");
    };

    recognition.onresult = (event) => {
      let transcript = "";
      let isFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) isFinal = true;
      }
      verbalInput.value = transcript.trim();
      if (isFinal && transcript.trim()) {
        executeVerbalCommand(transcript.trim(), { fromSpeech: true }).catch((err) => {
          showStatus(`Command failed: ${err?.message || err}`, "error", "VOICE");
        });
      }
    };

    recognition.onerror = (e) => {
      resetMicUi();
      const hints = {
        network:
          "Browser speech service is unreachable (common if Google Speech is blocked). Press Win+H inside the command box on Windows for built-in Voice Typing, or type your command.",
        "not-allowed":
          "Microphone permission was denied. Allow microphone access in your browser address bar, or press Win+H in the command box.",
        "service-not-allowed":
          "Speech recognition is disabled in this browser. Press Win+H inside the command box on Windows or type your command.",
        "audio-capture":
          "No microphone device detected. Connect a mic or type your command directly.",
        "no-speech":
          "No speech detected. Try speaking closer to the microphone or type your command.",
      };
      showStatus(
        hints[e.error] || `Voice error (${e.error}). Press Win+H in the command box or type your command.`,
        "error",
        "VOICE"
      );
      verbalInput.focus();
    };

    recognition.onend = () => {
      resetMicUi();
    };
  }

  voiceMicBtn.addEventListener("click", () => {
    if (!recognition) {
      showStatus(
        "Web Speech API is not supported in this browser. Press Win+H inside the command box on Windows for Voice Typing, or type your command.",
        "error",
        "VOICE"
      );
      verbalInput.focus();
      return;
    }
    if (isListening) {
      resetMicUi();
      try {
        recognition.stop();
      } catch {}
      showStatus("Voice listening stopped.", "info", "VOICE");
      return;
    }
    // Give immediate visual feedback before async onstart/onerror arrives
    isListening = true;
    voiceMicBtn.classList.add("listening");
    voiceMicLabel.textContent = "Starting mic...";
    showStatus("Starting microphone... Allow mic access if prompted (or press Win+H in the command box).", "info", "VOICE");

    clearTimeout(startWatchdog);
    startWatchdog = setTimeout(() => {
      if (!isListening) return;
      try {
        recognition.abort();
      } catch {}
      resetMicUi();
      showStatus(
        "Microphone / speech service did not respond in time (speech server may be blocked or mic busy). Press Win+H inside the command box on Windows or type your command.",
        "error",
        "VOICE TIMEOUT"
      );
      verbalInput.focus();
    }, 4500);

    try {
      recognition.start();
    } catch (err) {
      resetMicUi();
      showStatus(`Could not start voice input: ${err?.message || err}`, "error", "VOICE");
      verbalInput.focus();
    }
  });

  // Export PDF (AcroForm-preserving + PDFium edits + Encrypted PDF fallback)
  exportPdfBtn.addEventListener("click", async () => {
    if (!core.getState().pageCount) return;
    try {
      exportPdfBtn.disabled = true;
      exportPdfBtn.textContent = "Exporting...";
      const { bytes, mode } = await exportHybridPdf(core, {
        formFields,
        formValues,
        flattenForms: flattenCheckbox.checked,
      });
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const base = fileName.replace(/\.pdf$/i, "");
      a.href = url;
      a.download = `${base}_edited.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showStatus(
        mode === "unlocked-raster"
          ? `Downloaded "${a.download}" (unlocked restricted PDF cleanly).`
          : `Downloaded "${a.download}".`,
        "success",
        "EXPORTED"
      );
    } catch (err) {
      console.error(err);
      showStatus(`Export failed: ${err?.message || err}`, "error", "EXPORT ERROR");
    } finally {
      exportPdfBtn.disabled = false;
      exportPdfBtn.textContent = "⬇ Export PDF";
    }
  });

  // Global Shortcuts
  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    const editingField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && core.getState().pageCount) {
      e.preventDefault();
      openFindModal();
    } else if (e.key === "Escape") {
      closeModal("signature-modal");
      closeModal("find-modal");
      closeModal("help-modal");
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !editingField && !core.getState().canUndo && docUndoBytesStack.length > 0) {
      e.preventDefault();
      doUndo();
    }
  });

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  setMode("text-edit");
})();
