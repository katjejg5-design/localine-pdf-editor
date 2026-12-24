# Original text editing

The main Paperline app now uses the original green layout with direct PDF text editing. Start it with `start-paperline.ps1`, then open the home page:

`http://127.0.0.1:4173/`

The standalone demo at `http://127.0.0.1:4173/original-text-demo.html` shows the full editor shell. Both pages use local PDF.js and PDFium files under `public/vendor/original-edit/`; they do not require a CDN at runtime. Open a PDF, choose **Select & edit**, click a text line and edit it directly, then use **Save edited PDF**.

**Find and replace** also writes supported matches directly into PDF text objects. Add text and signatures remain available as movable PDF elements.

Direct editing is limited by the PDF's structure: scanned pages have no text object, and some rotated text, form XObjects, or embedded fonts may not support a replacement glyph. A bulk replacement reports any matches that PDFium could not update.
