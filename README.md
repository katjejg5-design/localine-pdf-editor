# Paperline PDF Editor

A local browser PDF editor for direct text editing, text placement, and signatures.

## Run locally

Requirements: Node.js 18 or newer. No npm install step is needed.

```powershell
node server.js
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). You can also start the app with `start-paperline.ps1` on Windows.

## Features

- Edit supported existing PDF text objects in place.
- Find and replace supported text objects throughout a document.
- Add movable text, drawn signatures, and typed signatures.
- Preview and save PDFs locally in the browser.

The PDF.js worker, PDFium WebAssembly engine, and JavaScript bundles are included under `public/vendor/original-edit/`. The app does not need a CDN at runtime. PDF files are not uploaded to the local server.

Direct editing depends on the PDF's structure and fonts. Scanned pages have no text objects to edit, and some rotated text, form XObjects, or embedded fonts may not support replacement characters. Find and replace reports objects it could not update.

See [ORIGINAL-TEXT-DEMO.md](ORIGINAL-TEXT-DEMO.md) for the direct editing flow and demo route.

## Project structure

- `server.js` serves the static app from `public/` on localhost.
- `public/index.html`, `public/styles.css`, and `public/app.js` contain the original-style interface and app behavior.
- `public/vendor/original-edit/` contains local editor dependencies and their license notices.
