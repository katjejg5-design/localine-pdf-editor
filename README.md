# Paperline PDF Editor

**Paperline PDF Editor** is a local, privacy-first browser PDF editor for direct in-place text editing, text placement, form filling, and signatures.

> **100% Client-Side Processing:** PDF files stay on your device and are never uploaded to any server. The local server only serves static files, while all PDF rendering, PDFium WebAssembly text rewriting, placement, and exporting run directly inside your browser.

---

## How the Core Editor Works

Paperline bundles **PDF.js**, the **PDFium WebAssembly** engine (`pdfium.wasm`), **pdfcanvas**, and local **Liberation Sans / Work Sans** fallback fonts under `public/vendor/original-edit/`:

- Edit supported existing PDF text objects directly in place, or press and drag within a text line to select specific characters before editing.
- When an edit introduces a character that was not in the original text run, Paperline rewrites the full run with one font so the new character does not appear in a different typeface from the rest of its line.
- Deleting a full line moves following lines and nearby vector bullets in the same aligned text block up to close the gap, while stopping at larger paragraph or section breaks.
- Find and replace supported text objects directly throughout a document.
- Optionally **Unify document font** to apply Arial, Times, or Courier style to every supported text run while preserving size, bold/italic style, and color. Font width changes can affect spacing, and scanned pages or text in unsupported PDF structures cannot be normalized; Undo restores the prior document.

See [ORIGINAL-TEXT-DEMO.md](ORIGINAL-TEXT-DEMO.md) for the direct editing flow and standalone demo route (`/original-text-demo.html`).

---

## Branches: `main` / `codex` vs `Antigravity`

This repository maintains two complementary interfaces built on the same local `public/vendor/original-edit/` PDFium core:

### `main` & `codex` Branches *(Current Branch: `codex`)* — Original Paperline Editor (100% Offline)
- Uses the original green Paperline layout (`public/index.html`, `public/styles.css`, `public/app.js`).
- Focused on direct PDFium text editing, find-and-replace, font unification, movable text placement, and drawn/typed signatures.
- **Zero runtime CDN dependencies:** all runtime scripts, WASM binaries, and fonts are served locally from `public/vendor/original-edit/`.
- Launched via Node.js 18+ (`node server.js` or `start-paperline.ps1` on `http://127.0.0.1:4173`).

### `Antigravity` Branch — VerbalPDF Studio, Forms & Difficult-PDF Fallbacks
Branched off `codex` on the same PDFium core, adding an expanded studio interface:
- **Verbal & Voice Command Bar:** Type natural-language commands or dictate edits via microphone (Web Speech API) for word/sentence replacements, form filling, signing, and navigation.
- **Interactive AcroForm Filling & Flattening:** Auto-detects PDF form fields (text inputs, checkboxes, radio groups, dropdowns) on the page and in a **Form Fields** sidebar, preserves AcroForm data on export, and offers an optional **Flatten forms** toggle.
- **Signature Pad + Image Upload:** Draw, type in 3 styles, or upload PNG/JPG signatures with automatic white-background removal, plus a built-in 2-page fillable **Sample PDF**.
- **Fallback Tiers for Difficult PDFs:** Automatic whiteout + text overlays when PDFium cannot rewrite rotated/XObject text, **Whiteout / Check / Highlight** tools for scanned PDFs, and 2× rasterized unlocked export for permissions-restricted PDFs.
- **No-Node.js Windows Launcher:** Includes `serve.ps1` and `launch.bat` for running locally with built-in Windows PowerShell (`http://localhost:8765`).

---

## Run Locally

Requirements: **Node.js 18 or newer**. No `npm install` step is needed.

```powershell
node server.js
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). You can also start the app with `start-paperline.ps1` on Windows.

> **Why a local HTTP server is required:** Opening `public/index.html` directly over `file://` triggers browser CORS restrictions on ES modules, Web Workers (`pdf.worker.min.js`), and `pdfium.wasm`.

---

## Features & Limitations

- Edit supported existing PDF text objects in place and drag within a text line to select characters.
- Find and replace supported text objects throughout a document.
- Unify all editable document text to Arial, Times, or Courier style (with Undo).
- Add movable text boxes, drawn signatures, and typed signatures.
- **Limitations:** Direct text-object editing does not apply to scanned/image-only pages (no OCR), and some rotated text, Form XObjects, or special embedded fonts may not support a replacement glyph. Bulk replacement reports any matches PDFium could not update. (See the `Antigravity` branch if you need whiteout/overlay fallbacks for scanned or restricted PDFs, or interactive AcroForm filling.)

---

## Project Structure

```text
paperline-pdf-editor/
├── server.js                    # Node.js static server (serves public/ on 127.0.0.1:4173)
├── start-paperline.ps1          # Windows launcher for server.js
├── package.json                 # Package metadata & npm start script
├── ORIGINAL-TEXT-DEMO.md        # Notes on standalone original-text editing demo
└── public/
    ├── index.html               # Original green Paperline application shell
    ├── styles.css               # Original Paperline styles
    ├── app.js                   # Direct text editing, font unification, text & signature tools
    ├── original-text-demo.html  # Standalone minimal original-text editing demo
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
---

## Disclaimer & Contribution Policy

- **No Warranty ("AS IS"):** This software is provided "as is", without warranty of any kind, express or implied. The authors and contributors are not liable for any data loss, formatting changes, or damages arising from its use. Always keep a backup of your original PDF files and inspect exported PDFs before submitting official, legal, academic, or financial documents.
- **Visual Signatures Only:** Signatures drawn, typed, or uploaded with this tool are embedded as visual images in the PDF and are **not** cryptographic PKI/digital certificates. Confirm with your recipient if a legally certified digital signature is required.
- **Repository Access & Contributions:** This repository is publicly visible for viewing, cloning, and forking. Direct pushes and branch modifications are restricted to authorized repository contributors/maintainers; external contributions must be submitted via Pull Request and are subject to branch protection and maintainer review.
