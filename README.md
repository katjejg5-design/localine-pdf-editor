# Paperline — VerbalPDF Editor (`Antigravity` branch)

A privacy-first, browser-based PDF editor for **editing words and sentences**, **filling forms**, and **signing PDFs** — controlled through direct on-page editing, typed natural-language commands, or voice dictation.

> **100% Client-Side Processing:** Your PDF files stay on your device and are never uploaded to any server. All rendering, PDFium WebAssembly text rewriting, form filling, signature compositing, and PDF export happen locally in the browser. The included local server only serves static application files.

---

## Features

- **Direct Word & Sentence Editing (`Edit Words`):** Powered by PDFium WebAssembly (`pdfium.wasm`) and `pdfcanvas`, allowing you to click existing PDF text lines, drag across characters to select substrings, and rewrite real PDF text objects in place. Deleting a full line shifts following lines in the same text block up to close the gap.
- **Unify Document Font:** Rewrite all supported PDF text runs across the document to Arial (`helvetica`), Times (`times`), or Courier (`courier`) style while preserving font size, bold/italic style, and ink color (with one-click Undo).
- **Form Filling (Interactive AcroForm + Flat PDFs):**
  - Automatically detects AcroForm text inputs, checkboxes, radio groups, and dropdowns both directly on the page and in the **Form Fields** sidebar.
  - Preserves AcroForm fields on export, with an optional **Flatten forms** toggle to bake values permanently into the PDF.
  - For flat (non-fillable) PDFs, use **Add Text**, **Check (`✓`)**, and **Add Date** anywhere on the page.
- **Signing:** Draw a signature on the canvas pad, type your name in three signature styles, or upload a PNG/JPG image (with optional automatic white-background removal), then drag and resize it on any page.
- **Verbal & Voice Command Bar:** Type natural-language instructions or click **Speak Command** to dictate edits using your browser's Web Speech API.
- **Built-in Sample PDF:** Click **Sample PDF** to generate a 2-page fillable employment agreement locally in-browser and test every feature immediately without supplying your own file.

---

## Quick Start

### Option 1: Node.js (macOS / Linux / Windows)
Requires **Node.js 18+** (no `npm install` step required):

```bash
node server.js
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). On Windows, you can also launch via `start-paperline.ps1`.

### Option 2: Windows PowerShell (No Node.js required)
Double-click `launch.bat`, or run:

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -OpenBrowser
```

This starts a lightweight local static server and opens [http://localhost:8765](http://localhost:8765).

> **Why a local HTTP server is required:** Opening `public/index.html` directly over `file://` triggers browser CORS restrictions on ES modules, Web Workers (`pdf.worker.min.js`), and `pdfium.wasm`. Running on `localhost` / `127.0.0.1` also enables microphone permissions for voice commands.

---

## How Difficult PDFs Are Handled & Known Limitations

| PDF Type / Scenario | Behavior & Fallback |
| --- | --- |
| **Standard & Subsetted-Font PDFs** | Rewrites original PDF text objects directly via PDFium WASM, automatically substituting bundled `Liberation Sans` or `Work Sans` TTF fonts when an edit introduces characters missing from the original embedded font. |
| **Rotated Text, Form XObjects, or Unsupported Glyphs** | When `PdfiumTextEngine` cannot modify a text object directly, bulk **Find & Replace** and verbal `replace`/`delete` commands automatically fall back to placing a clean whiteout rectangle + replacement text layer at the PDF.js text coordinates. |
| **Scanned / Image-Only PDFs** | Detected automatically on load (no OCR is performed). Use **Whiteout**, **Add Text**, **Check**, **Highlight**, and **Sign** to edit visually anywhere on the page. |
| **Permissions-Restricted PDFs** | PDFs with an empty open-password and editing/copying restrictions load for editing; if standard export is blocked by encryption flags, export automatically falls back to 2× page rasterization with placed edits composited onto an unlocked PDF. PDFs requiring a user open-password cannot be opened without the password. |
| **Offline Usage Note** | Core PDF rendering and PDFium WASM assets (`public/vendor/original-edit/`) are self-hosted with no runtime CDN requirement. Note that `pdf-lib` (`1.17.1`) is loaded via jsDelivr CDN in `public/index.html` for AcroForm inspection/saving, the **Sample PDF** generator, and encrypted-PDF export fallback; standard PDF viewing and PDFium text editing continue to work even if the CDN is unreachable. |
| **Voice Dictation Browser Support** | **Speak Command** relies on the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), which is primarily supported in Chromium-based browsers (Chrome, Edge) over `localhost` or HTTPS. Typed verbal commands work in all modern browsers. |

---

## Verbal & Voice Commands

Click **Speak Command** or type into the command bar and press **Apply** (`Enter`):

- **Edit Words & Sentences**
  - `replace "old phrase" with "new phrase"` (or `change ... to ...`)
  - `replace "draft" with "final" on page 2`
  - `delete "unwanted sentence"` (or `remove "..."`)
  - `insert "Effective immediately." after "Section 1"` (or `before "..."`)
  - `unify font to Arial` (also `Times` or `Courier`)
- **Fill Forms & Sign**
  - `fill "Full Name" with "Jordan Lee"` (or `set "Email" to "..."`)
  - `check "Agree to Terms"` / `uncheck "Subscribe"`
  - `select "Engineering" in "Department"`
  - `sign as "Jordan Lee"` (generates and places a signature)
  - `add date` (fills an empty date field or stamps today's date)
- **Navigation & Controls**
  - `go to page 2` · `next page` · `previous page`
  - `zoom in` · `zoom out`
  - `undo` · `redo` · `export pdf`

**Keyboard Shortcuts:** `Ctrl+F` (Find & Replace) · `Ctrl+Z` (Undo) · `Ctrl+Y` (Redo) · `Esc` (Close modals)

---

## Project Structure

```text
paperline-pdf-editor/
├── server.js                    # Node.js static server (serves public/ on 127.0.0.1:4173)
├── start-paperline.ps1          # Windows launcher for server.js
├── serve.ps1                    # Zero-dependency PowerShell static server (localhost:8765)
├── launch.bat                   # Windows one-click launcher for serve.ps1
├── package.json                 # Package metadata & npm start script
├── ORIGINAL-TEXT-DEMO.md        # Notes on standalone original-text editing demo
└── public/
    ├── index.html               # VerbalPDF application shell
    ├── styles.css               # Studio layout & component styles
    ├── original-text-demo.html  # Standalone minimal original-text editing demo
    ├── js/
    │   ├── app.js               # UI controller, PdfCanvas integration, voice recognition
    │   ├── pdf-engine.js        # PDFium bulk edit/unify, PDF.js fallback, AcroForm & encrypted export
    │   ├── verbal-parser.js     # Natural-language command parser
    │   ├── signature-pad.js     # Drawn, typed, and uploaded signature processor
    │   └── sample-pdf.js        # In-browser fillable 2-page Sample PDF generator
    └── vendor/original-edit/    # Self-hosted PdfCanvas, PDF.js worker, PDFium WASM, fonts & licenses
```

---

## Third-Party Libraries & Licenses

Runtime vendor bundles and license notices are included under `public/vendor/original-edit/`:

- **pdfcanvas** (`core.bundle.js`, `editor.bundle.js`) — MIT License ([`PDFCanvas-LICENSE.txt`](public/vendor/original-edit/licenses/PDFCanvas-LICENSE.txt))
- **PDFium / `@embedpdf/pdfium`** (`pdfium.wasm`) — Apache-2.0 / BSD-style License ([`PDFium-LICENSE.txt`](public/vendor/original-edit/licenses/PDFium-LICENSE.txt), [`PDFium-WASM-APACHE-2.0.txt`](public/vendor/original-edit/licenses/PDFium-WASM-APACHE-2.0.txt))
- **PDF.js** (`pdf.worker.min.js`) — Apache-2.0 License ([`PDFjs-LICENSE.txt`](public/vendor/original-edit/licenses/PDFjs-LICENSE.txt))
- **pdf-lib** — MIT License ([`pdf-lib-LICENSE.md`](public/vendor/original-edit/licenses/pdf-lib-LICENSE.md))
- **Fallback Fonts** (`Liberation Sans`, `Work Sans`) — See [`LICENSE-Liberation.txt`](public/vendor/original-edit/fonts/LICENSE-Liberation.txt) and [`LICENSE-WorkSans.txt`](public/vendor/original-edit/fonts/LICENSE-WorkSans.txt)
