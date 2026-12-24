Paperline original-text editing demo vendor files

Runtime files are stored locally and loaded from this app's own /vendor/original-edit/ path:
- editor.bundle.js: pdfcanvas 0.8.0 browser bundle (includes its JavaScript dependencies)
- core.bundle.js: pdfcanvas 0.8.0 core bundle used by the Paperline original-style interface
- pdf.worker.min.js: pdfjs-dist 6.5.438 worker
- pdfium.wasm: @embedpdf/pdfium 2.x WebAssembly engine
- fonts/: local Liberation Sans and Work Sans fallback fonts used for preview and fallback text editing

The demo does not request these runtime dependencies from a CDN. Opening and editing PDFs stays in the browser. The local server must serve .js as JavaScript; pdfium.wasm is fetched as bytes.

License texts for the bundled libraries are in ./licenses/.
