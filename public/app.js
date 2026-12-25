import { PdfCanvas, PdfiumTextEngine } from './vendor/original-edit/core.bundle.js';

const $ = (selector) => document.querySelector(selector);
const stage = $('#stage');
const surface = $('#pdfSurface');
const fileInput = $('#file');
let mode = 'select';
let fileName = '';
let selectedOriginal = null;
let pendingText = '';
let normalizeUndoBytes = null;

const core = new PdfCanvas(surface, {
  workerSrc: './vendor/original-edit/pdf.worker.min.js',
  pdfiumWasmUrl: './vendor/original-edit/pdfium.wasm',
  fontAssetsUrl: './vendor/original-edit/fonts/',
  initialZoom: 'fit-width',
  accent: '#256b4c',
  onError: (error) => {
    $('#status').textContent = 'PDF preview error';
    console.error(error);
  }
});

$('#drop').onclick = () => fileInput.click();
$('#openBtn').onclick = () => fileInput.click();
$('#drop').ondragover = (event) => {
  event.preventDefault();
  $('#drop').style.background = '#f0f6f1';
};
$('#drop').ondragleave = () => { $('#drop').style.background = ''; };
$('#drop').ondrop = (event) => {
  event.preventDefault();
  $('#drop').style.background = '';
  if (event.dataTransfer.files[0]) loadFile(event.dataTransfer.files[0]);
};
fileInput.onchange = (event) => {
  if (event.target.files[0]) loadFile(event.target.files[0]);
};

async function loadFile(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    alert('Please choose a PDF file.');
    return;
  }
  try {
    $('#status').textContent = 'Opening PDF…';
    normalizeUndoBytes = null;
    $('#undoNormalizeBtn').disabled = true;
    await core.load(file, { fileName: file.name });
    fileName = file.name;
    $('#name').textContent = fileName;
    $('#empty').classList.add('hidden');
    $('#status').textContent = `${core.getState().pageCount} pages`;
    selectedOriginal = null;
    $('#directInput').value = '';
    core.setTool('text-edit');
    setMode('select');
    updatePageLabel();
    updateList();
  } catch (error) {
    $('#status').textContent = 'Could not open PDF';
    console.error(error);
    alert(`Could not open this PDF: ${error.message || error}`);
  }
}

core.on('load', ({ pageCount }) => {
  $('#empty').classList.add('hidden');
  $('#status').textContent = `${pageCount} pages`;
  $('#normalizeBtn').disabled = !pageCount;
  updatePageLabel();
});
core.on('pagechange', () => {
  updatePageLabel();
  updateList();
});
core.on('change', ({ reason }) => {
  if (reason === 'history' || reason === 'text' || reason === 'object') updateList();
  $('#undo').disabled = !core.getState().canUndo;
});
core.on('originaledit', ({ edit }) => {
  selectedOriginal = edit;
  $('#directInput').value = edit ? edit.newText : '';
  $('#fontFamily').disabled = !!edit;
  $('#formatAlign').disabled = !!edit;
  if (edit) {
    $('#detailTitle').textContent = 'Edit original text';
    $('#detailSub').textContent = 'Type directly in the highlighted line. Press Enter or click away to finish.';
    $('#formatSize').value = Math.round(edit.fontSizeOverride || edit.fontSize || 16);
    $('#boldBtn').classList.toggle('active', edit.boldOverride ?? edit.bold);
    $('#italicBtn').classList.toggle('active', edit.italicOverride ?? edit.italic);
    $('#formatColor').value = edit.colorOverride || edit.color || '#202822';
  }
  updateList();
});
core.on('selectionchange', ({ object }) => {
  if (!object || object.type !== 'text') return;
  $('#fontFamily').value = object.fontFamily === 'times' ? 'TimesRoman' : object.fontFamily === 'courier' ? 'Courier' : 'Helvetica';
  $('#formatSize').value = Math.round(object.fontSize || 16);
  $('#boldBtn').classList.toggle('active', !!object.bold);
  $('#italicBtn').classList.toggle('active', !!object.italic);
  $('#formatColor').value = object.color || '#202822';
  $('#formatAlign').value = object.align || 'left';
});
core.on('error', ({ error }) => {
  $('#status').textContent = 'PDF editing error';
  console.error(error);
});

function updatePageLabel() {
  const state = core.getState();
  $('#pageLabel').textContent = state.pageCount ? `${state.currentPage + 1} / ${state.pageCount}` : '— / —';
}

function setMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll('.tool').forEach((button) => {
    button.classList.toggle('on', button.dataset.mode === mode);
  });
  $('#textControls').classList.toggle('hidden', mode !== 'text');
  $('#signControls').classList.toggle('hidden', mode !== 'sign');
  $('#detailTitle').textContent = mode === 'text' ? 'Add text' : mode === 'sign' ? 'Add a signature' : 'Edit details';
  $('#detailSub').textContent = mode === 'select'
    ? 'Click existing text and edit it directly on the page.'
    : mode === 'text' ? 'Add text to the current page, then move it into place.'
      : 'Place a drawn or typed signature on the current page.';
  if (core.getState().pageCount) core.setTool(mode === 'select' ? 'text-edit' : mode === 'text' ? 'text' : 'select');
}

document.querySelectorAll('.tool').forEach((button) => {
  button.onclick = () => setMode(button.dataset.mode);
});

function styleForObject() {
  const fontFamily = $('#fontFamily').value === 'TimesRoman' ? 'times' : $('#fontFamily').value === 'Courier' ? 'courier' : 'helvetica';
  return {
    fontFamily,
    fontSize: Math.max(6, Math.min(72, Number($('#formatSize').value) || 16)),
    bold: $('#boldBtn').classList.contains('active'),
    italic: $('#italicBtn').classList.contains('active'),
    color: $('#formatColor').value,
    align: $('#formatAlign').value
  };
}

function applyCurrentStyle() {
  if (selectedOriginal) {
    const style = styleForObject();
    core.updateOriginalText({
      boldOverride: style.bold,
      italicOverride: style.italic,
      fontSizeOverride: style.fontSize,
      colorOverride: style.color
    });
    return;
  }
  const selection = core.getSelection();
  if (selection?.type === 'text') core.updateSelected(styleForObject());
}

['boldBtn', 'italicBtn'].forEach((id) => {
  $('#' + id).onclick = () => {
    $('#' + id).classList.toggle('active');
    applyCurrentStyle();
  };
});
['fontFamily', 'formatSize', 'formatColor', 'formatAlign'].forEach((id) => {
  $('#' + id).onchange = applyCurrentStyle;
});

$('#placeText').onclick = () => {
  if (!core.getState().pageCount) return alert('Choose a PDF first.');
  const text = $('#textInput').value.trim();
  if (!text) return $('#textInput').focus();
  const pageIndex = core.getCurrentPage();
  const page = core.getPages()[pageIndex];
  const style = styleForObject();
  const object = core.addText(page.width * 0.2, page.height * 0.25, {
    pageIndex,
    text,
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    bold: style.bold,
    italic: style.italic,
    color: style.color,
    align: style.align
  });
  if (object) {
    core.setTool('select');
    setMode('select');
    $('#textInput').value = '';
    $('#status').textContent = 'Text added · drag to move';
  }
};

$('#placeSig').onclick = async () => {
  if (!core.getState().pageCount) return alert('Choose a PDF first.');
  const drawn = signatureData();
  const typed = $('#typedSig').value.trim();
  if (!drawn && !typed) return alert('Draw or type your signature first.');
  try {
    if (drawn) await core.addSignature(drawn);
    else {
      const pageIndex = core.getCurrentPage();
      const page = core.getPages()[pageIndex];
      core.addText(page.width * 0.2, page.height * 0.25, {
        pageIndex, text: typed, fontFamily: 'times', fontSize: 22, italic: true, color: '#173c2b'
      });
    }
    core.setTool('select');
    setMode('select');
    $('#status').textContent = 'Signature added · drag to move';
  } catch (error) {
    alert(`Could not add signature: ${error.message || error}`);
  }
};

async function replaceAll() {
  if (!core.getState().pageCount) return alert('Choose a PDF first.');
  const find = $('#findInput').value.trim();
  const withText = $('#replaceInput').value;
  if (!find) return alert('Enter the text you want to find.');
  $('#replaceBtn').disabled = true;
  $('#replaceStatus').textContent = 'Searching PDF text objects…';
  let engine;
  try {
    const source = await core.exportPdf();
    engine = await PdfiumTextEngine.create('./vendor/original-edit/pdfium.wasm', source, './vendor/original-edit/fonts/');
    const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const rx = new RegExp(escaped, 'ig');
    const edits = [];
    for (const page of core.getPages()) {
      for (const run of engine.readPage(page.index, page.rotation || 0)) {
        rx.lastIndex = 0;
        if (!rx.test(run.text)) continue;
        rx.lastIndex = 0;
        const newText = run.text.replace(rx, withText);
        if (newText !== run.text) edits.push({ ...run, pageIndex: page.index, originalText: run.text, newText, background: '#ffffff', pageRotation: page.rotation || 0 });
      }
    }
    if (!edits.length) {
      $('#replaceStatus').textContent = 'No match found in editable text objects. Try a shorter phrase from one line.';
      return;
    }
    const result = engine.applyEdits(edits);
    const failedKeys = new Set(result.failed.map((edit) => edit.key));
    const changed = edits.length - result.failed.length;
    if (changed) {
      normalizeUndoBytes = null;
      $('#undoNormalizeBtn').disabled = true;
      await core.load(result.bytes, { fileName });
      core.setTool('text-edit');
      setMode('select');
      updatePageLabel();
      updateList();
    }
    $('#replaceStatus').textContent = result.failed.length
      ? `Updated ${changed}; ${result.failed.length} match(es) could not be written to their original text objects.`
      : `Updated ${changed} text object(s) directly in the PDF.`;
    if (!changed && failedKeys.size) alert('The text was found, but PDFium could not write it into the original objects.');
  } catch (error) {
    $('#replaceStatus').textContent = 'Replace failed. See details in the browser console.';
    console.error(error);
    alert(`Could not replace text: ${error.message || error}`);
  } finally {
    engine?.destroy();
    $('#replaceBtn').disabled = false;
  }
}
$('#replaceBtn').onclick = replaceAll;

async function normalizeDocumentFont() {
  if (!core.getState().pageCount) return alert('Choose a PDF first.');
  const targetFont = $('#normalizeFont').value;
  const fontLabel = $('#normalizeFont').selectedOptions[0].textContent;
  const button = $('#normalizeBtn');
  button.disabled = true;
  $('#normalizeStatus').textContent = 'Reading text from every page…';
  let engine;
  try {
    const source = await core.exportPdf();
    engine = await PdfiumTextEngine.create('./vendor/original-edit/pdfium.wasm', source, './vendor/original-edit/fonts/');
    const edits = [];
    for (const page of core.getPages()) {
      for (const run of engine.readPage(page.index, page.rotation || 0)) {
        if (!run.text.trim()) continue;
        edits.push({ ...run, pageIndex: page.index, originalText: run.text, newText: run.text, fontFamilyOverride: targetFont, pageRotation: page.rotation || 0 });
      }
    }
    if (!edits.length) {
      $('#normalizeStatus').textContent = 'No editable text objects were found in this PDF.';
      return;
    }
    $('#normalizeStatus').textContent = `Applying ${fontLabel} to ${edits.length} text run(s)…`;
    const result = engine.applyEdits(edits);
    const changed = edits.length - result.failed.length;
    if (!changed) {
      $('#normalizeStatus').textContent = 'Could not apply the selected font to the PDF text objects.';
      return;
    }
    await core.load(result.bytes, { fileName });
    normalizeUndoBytes = new Uint8Array(source);
    $('#undoNormalizeBtn').disabled = false;
    core.setTool('text-edit');
    setMode('select');
    updatePageLabel();
    updateList();
    $('#undo').disabled = false;
    $('#normalizeStatus').textContent = result.failed.length
      ? `Applied ${fontLabel} to ${changed} text run(s); ${result.failed.length} could not be changed.`
      : `Applied ${fontLabel} to ${changed} text run(s). Use Undo to restore the original font layout.`;
  } catch (error) {
    $('#normalizeStatus').textContent = 'Could not unify fonts. See details in the browser console.';
    console.error(error);
    alert(`Could not unify document fonts: ${error.message || error}`);
  } finally {
    engine?.destroy();
    button.disabled = false;
  }
}
$('#normalizeBtn').onclick = normalizeDocumentFont;

async function undoFontUnification() {
  if (!normalizeUndoBytes) return;
  const previous = normalizeUndoBytes;
  normalizeUndoBytes = null;
  $('#undoNormalizeBtn').disabled = true;
  await core.load(previous, { fileName });
  core.setTool('text-edit');
  setMode('select');
  updatePageLabel();
  updateList();
  $('#undo').disabled = !core.getState().canUndo;
  $('#normalizeStatus').textContent = 'Restored the document before font unification.';
}
$('#undoNormalizeBtn').onclick = undoFontUnification;

$('#undo').onclick = async () => {
  if (core.getState().canUndo) {
    core.undo();
    return;
  }
  if (normalizeUndoBytes) await undoFontUnification();
};
$('#prev').onclick = () => {
  if (core.getState().pageCount) core.goToPage(Math.max(0, core.getCurrentPage() - 1));
};
$('#next').onclick = () => {
  if (core.getState().pageCount) core.goToPage(Math.min(core.getState().pageCount - 1, core.getCurrentPage() + 1));
};
$('#download').onclick = async () => {
  if (!core.getState().pageCount) return alert('Choose a PDF first.');
  try {
    $('#status').textContent = 'Preparing PDF…';
    await core.download({ fileName: `edited-${(fileName || 'document.pdf').replace(/[^\w.-]+/g, '_')}` });
    $('#status').textContent = 'PDF saved';
  } catch (error) {
    $('#status').textContent = 'Could not save PDF';
    console.error(error);
    alert(`Could not save this PDF: ${error.message || error}`);
  }
};

function updateList() {
  if (!core.getState().pageCount) {
    $('#editListWrap').classList.add('hidden');
    return;
  }
  const pageIndex = core.getCurrentPage();
  const edits = core.getOriginalEdits().filter((edit) => edit.pageIndex === pageIndex);
  $('#editListWrap').classList.toggle('hidden', !edits.length);
  $('#editList').replaceChildren(...edits.map((edit) => {
    const row = document.createElement('div');
    row.className = 'item';
    const label = document.createElement('span');
    label.textContent = `${edit.originalText} → ${edit.newText}`;
    row.appendChild(label);
    return row;
  }));
}

const pad = $('#sigpad');
const ctx = pad.getContext('2d');
let drawing = false;
function sizePad() {
  const rect = pad.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  pad.width = Math.max(1, rect.width * dpr);
  pad.height = Math.max(1, rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#203d2c';
}
sizePad();
window.addEventListener('resize', sizePad);
pad.onpointerdown = (event) => {
  drawing = true;
  pad.setPointerCapture(event.pointerId);
  const rect = pad.getBoundingClientRect();
  ctx.beginPath();
  ctx.moveTo(event.clientX - rect.left, event.clientY - rect.top);
};
pad.onpointermove = (event) => {
  if (!drawing) return;
  const rect = pad.getBoundingClientRect();
  ctx.lineTo(event.clientX - rect.left, event.clientY - rect.top);
  ctx.stroke();
};
pad.onpointerup = () => { drawing = false; };
$('#clearSig').onclick = () => {
  ctx.clearRect(0, 0, pad.width, pad.height);
  $('#typedSig').value = '';
};

function signatureData() {
  try {
    const pixels = ctx.getImageData(0, 0, pad.width, pad.height).data;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index]) return pad.toDataURL('image/png');
    }
  } catch (error) {
    console.error(error);
  }
  return null;
}

setMode('select');
