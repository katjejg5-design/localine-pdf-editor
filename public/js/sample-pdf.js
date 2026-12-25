/**
 * Generates a realistic 2-page fillable PDF agreement & intake form using pdf-lib
 * so users can immediately test word/sentence editing, verbal commands, form filling,
 * and signing without needing an external file first.
 */
window.SamplePDFGenerator = (() => {
  async function generateSamplePdfBytes() {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
    const form = pdfDoc.getForm();

    const pageWidth = 612;
    const pageHeight = 792;

    // --- PAGE 1 ---
    const p1 = pdfDoc.addPage([pageWidth, pageHeight]);

    // Header band
    p1.drawRectangle({
      x: 0,
      y: pageHeight - 78,
      width: pageWidth,
      height: 78,
      color: rgb(0.08, 0.14, 0.28),
    });

    p1.drawText("EMPLOYMENT & CONFIDENTIALITY AGREEMENT", {
      x: 48,
      y: pageHeight - 40,
      size: 16,
      font: helveticaBold,
      color: rgb(1, 1, 1),
    });

    p1.drawText("Document ID: AG-2026-041  |  Draft copy for internal review only.", {
      x: 48,
      y: pageHeight - 60,
      size: 10,
      font: helvetica,
      color: rgb(0.78, 0.85, 0.96),
    });

    // Intro Paragraph (great for word & sentence editing)
    let y = pageHeight - 114;
    p1.drawText("1. PARTIES AND EFFECTIVE DATE", {
      x: 48,
      y,
      size: 12,
      font: helveticaBold,
      color: rgb(0.08, 0.14, 0.28),
    });

    y -= 22;
    const p1Lines = [
      "This Agreement is entered into as of February 1, 2026 between Acme Innovations Inc.",
      "and the Candidate listed below. The initial term of this engagement shall be twelve",
      "(12) months from the Start Date, subject to standard performance review.",
    ];
    for (const line of p1Lines) {
      p1.drawText(line, {
        x: 48,
        y,
        size: 11,
        font: helvetica,
        color: rgb(0.12, 0.16, 0.22),
      });
      y -= 17;
    }

    // Form Section
    y -= 14;
    p1.drawText("2. CANDIDATE INFORMATION (FILLABLE FORM)", {
      x: 48,
      y,
      size: 12,
      font: helveticaBold,
      color: rgb(0.08, 0.14, 0.28),
    });

    y -= 28;
    const addLabelAndField = (label, fieldName, xLabel, xField, width, defaultVal = "") => {
      p1.drawText(label, {
        x: xLabel,
        y: y + 5,
        size: 10.5,
        font: helveticaBold,
        color: rgb(0.2, 0.25, 0.33),
      });
      const field = form.createTextField(fieldName);
      if (defaultVal) field.setText(defaultVal);
      field.addToPage(p1, {
        x: xField,
        y: y - 2,
        width,
        height: 22,
        borderWidth: 1,
        borderColor: rgb(0.65, 0.72, 0.82),
        backgroundColor: rgb(0.97, 0.98, 1),
      });
      field.setFontSize(11);
    };

    addLabelAndField("Full Name:", "Full Name", 48, 165, 395, "");
    y -= 34;
    addLabelAndField("Email Address:", "Email Address", 48, 165, 395, "");
    y -= 34;
    addLabelAndField("Start Date:", "Start Date", 48, 165, 170, "");

    // Department Dropdown on same row
    p1.drawText("Department:", {
      x: 355,
      y: y + 5,
      size: 10.5,
      font: helveticaBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    const deptDropdown = form.createDropdown("Department");
    deptDropdown.addOptions(["Engineering", "Product", "Design", "Operations", "Legal"]);
    deptDropdown.select("Engineering");
    deptDropdown.addToPage(p1, {
      x: 430,
      y: y - 2,
      width: 130,
      height: 22,
      borderWidth: 1,
      borderColor: rgb(0.65, 0.72, 0.82),
      backgroundColor: rgb(0.97, 0.98, 1),
    });

    y -= 38;
    // Checkbox
    const remoteCheck = form.createCheckBox("Remote Work Eligible");
    remoteCheck.addToPage(p1, {
      x: 48,
      y: y - 2,
      width: 16,
      height: 16,
      borderWidth: 1,
      borderColor: rgb(0.45, 0.55, 0.68),
    });
    p1.drawText("Remote Work Eligible (hybrid schedule approved by manager)", {
      x: 72,
      y: y + 2,
      size: 10.5,
      font: helvetica,
      color: rgb(0.15, 0.2, 0.28),
    });

    // Compensation & Clause paragraph
    y -= 42;
    p1.drawText("3. CONFIDENTIALITY & INTELLECTUAL PROPERTY", {
      x: 48,
      y,
      size: 12,
      font: helveticaBold,
      color: rgb(0.08, 0.14, 0.28),
    });

    y -= 22;
    const p1ClauseLines = [
      "Candidate agrees to hold all proprietary technical specifications, source code,",
      "and customer lists in strict confidence during and after employment.",
      "Any dispute arising under this section shall be governed by the laws of California.",
    ];
    for (const line of p1ClauseLines) {
      p1.drawText(line, {
        x: 48,
        y,
        size: 11,
        font: helvetica,
        color: rgb(0.12, 0.16, 0.22),
      });
      y -= 17;
    }

    p1.drawText("Page 1 of 2 — Acme Innovations Inc.", {
      x: 48,
      y: 34,
      size: 9,
      font: timesItalic,
      color: rgb(0.45, 0.5, 0.58),
    });

    // --- PAGE 2 ---
    const p2 = pdfDoc.addPage([pageWidth, pageHeight]);
    let y2 = pageHeight - 64;

    p2.drawText("4. ACKNOWLEDGMENT & SIGNATURES", {
      x: 48,
      y: y2,
      size: 14,
      font: helveticaBold,
      color: rgb(0.08, 0.14, 0.28),
    });

    y2 -= 26;
    const p2Lines = [
      "By signing below, Candidate acknowledges having read, understood, and agreed",
      "to all terms and obligations set forth in this Agreement.",
      "Please verify every sentence above before affixing your signature.",
    ];
    for (const line of p2Lines) {
      p2.drawText(line, {
        x: 48,
        y: y2,
        size: 11,
        font: helvetica,
        color: rgb(0.12, 0.16, 0.22),
      });
      y2 -= 17;
    }

    y2 -= 20;
    const agreeCheck = form.createCheckBox("Agree to Terms");
    agreeCheck.addToPage(p2, {
      x: 48,
      y: y2 - 2,
      width: 16,
      height: 16,
      borderWidth: 1,
      borderColor: rgb(0.45, 0.55, 0.68),
    });
    p2.drawText("I Agree to the Terms and Conditions of this Agreement", {
      x: 72,
      y: y2 + 2,
      size: 11,
      font: helveticaBold,
      color: rgb(0.1, 0.15, 0.22),
    });

    y2 -= 30;
    const updatesCheck = form.createCheckBox("Receive Policy Updates");
    updatesCheck.addToPage(p2, {
      x: 48,
      y: y2 - 2,
      width: 16,
      height: 16,
      borderWidth: 1,
      borderColor: rgb(0.45, 0.55, 0.68),
    });
    p2.drawText("Send optional annual compliance and policy updates by email", {
      x: 72,
      y: y2 + 2,
      size: 10.5,
      font: helvetica,
      color: rgb(0.15, 0.2, 0.28),
    });

    // Signature Box
    y2 -= 55;
    p2.drawRectangle({
      x: 48,
      y: y2 - 90,
      width: 320,
      height: 95,
      borderWidth: 1,
      borderColor: rgb(0.75, 0.8, 0.88),
      color: rgb(0.985, 0.99, 1),
    });

    p2.drawText("Authorized Signature (sign inside box):", {
      x: 56,
      y: y2 - 14,
      size: 9.5,
      font: helveticaBold,
      color: rgb(0.35, 0.42, 0.52),
    });

    p2.drawLine({
      start: { x: 60, y: y2 - 72 },
      end: { x: 354, y: y2 - 72 },
      thickness: 1,
      color: rgb(0.6, 0.65, 0.72),
    });

    // Date Signed Field next to Signature Box
    p2.drawText("Date Signed:", {
      x: 390,
      y: y2 - 14,
      size: 10.5,
      font: helveticaBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    const dateField = form.createTextField("Date Signed");
    dateField.addToPage(p2, {
      x: 390,
      y: y2 - 46,
      width: 170,
      height: 24,
      borderWidth: 1,
      borderColor: rgb(0.65, 0.72, 0.82),
      backgroundColor: rgb(0.97, 0.98, 1),
    });
    dateField.setFontSize(11);

    p2.drawText("Page 2 of 2 — Acme Innovations Inc.", {
      x: 48,
      y: 34,
      size: 9,
      font: timesItalic,
      color: rgb(0.45, 0.5, 0.58),
    });

    return await pdfDoc.save();
  }

  return { generateSamplePdfBytes };
})();
