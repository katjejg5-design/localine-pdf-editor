# VerbalPDF — PDFium Direct Text, Form & Signature Editor

A standalone browser-based PDF editing tool for **editing words and sentences**, **filling forms**, and **signing PDFs** — controlled via direct clicking, typed natural-language commands, or voice dictation.

## Quick Start

1. Double-click `launch.bat` (or run `powershell -ExecutionPolicy Bypass -File .\serve.ps1 -OpenBrowser`) to start the local server at `http://localhost:8765/`.
   > Serving over `http://localhost` is required for `pdfium.wasm` and ES module loading, and enables microphone permissions for **Speak Command**.
2. Click **Sample PDF** to test immediately with a 2-page fillable agreement, or drag and drop any `.pdf`.

## How It Handles Difficult PDFs

- **Standard & Subsetted-Font PDFs:** Uses bundled **PDFium WASM** (`vendor/original-edit/pdfium.wasm`) + local `LiberationSans` / `WorkSans` TTF fallback fonts via `PdfCanvas` and `PdfiumTextEngine` to edit real PDF text objects in place (including dragging across characters in a line, paragraph reflow on line deletion, and **Unify Document Font**).
- **Rotated Text, Form XObjects, or Unsupported Glyphs:** When PDFium cannot modify a text object directly, bulk replacements and inline edits automatically fall back to clean whiteout + replacement text layers.
- **Scanned / Image-Only PDFs:** Detected automatically on load; use **Whiteout**, **Add Text**, **Check**, and **Sign** anywhere on the page.
- **Interactive & Flat Forms:** Detects AcroForm text inputs, checkboxes, radio buttons, and dropdowns on the page and in the **Form Fields** sidebar, preserving AcroForm fields on export (with optional **Flatten forms**).
- **Permissions-Restricted PDFs:** Automatically unlocks/rasterizes restricted pages during export if standard `pdf-lib` export is blocked by encryption flags.

## Verbal & Voice Commands

Click **Speak Command** (Chrome/Edge) or type in the command bar:
- `replace "old" with "new"` / `change old to new on page 2`
- `insert "Note:" before "Section 1"`
- `delete "unwanted sentence"`
- `unify font to Arial` (or `Times` / `Courier`)
- `fill "Full Name" with "Jane Doe"`
- `check "Agree to Terms"` / `uncheck "Subscribe"`
- `select "Engineering" in "Department"`
- `sign as "Jane Doe"` / `add date`
- `undo` / `redo` / `go to page 2` / `export`
