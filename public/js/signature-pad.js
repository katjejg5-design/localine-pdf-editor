/**
 * SignaturePadController: Supports drawing smooth signatures, generating
 * typed calligraphic signatures, and uploading signature images with optional
 * white-background removal.
 */
window.SignaturePadController = (() => {
  function trimCanvasToPng(sourceCanvas) {
    const ctx = sourceCanvas.getContext("2d");
    const { width, height } = sourceCanvas;
    const data = ctx.getImageData(0, 0, width, height).data;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 10) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) return null;

    const pad = 10;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    out.getContext("2d").drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return {
      dataUrl: out.toDataURL("image/png"),
      aspect: sw / sh,
    };
  }

  function getTypedFontCss(style) {
    if (style === "formal") return 'italic 54px Georgia, "Times New Roman", serif';
    if (style === "modern") return 'italic 600 50px "Trebuchet MS", sans-serif';
    return '58px "Brush Script MT", "Segoe Script", "Apple Chancery", cursive';
  }

  function renderTypedSignature(name, style = "script", color = "#111827") {
    const clean = (name || "").trim();
    if (!clean) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 170;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.font = getTypedFontCss(style);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(clean, canvas.width / 2, canvas.height / 2, canvas.width - 40);
    return trimCanvasToPng(canvas);
  }

  function initDrawPad(canvas, onClearBtn, colorButtons) {
    const ctx = canvas.getContext("2d");
    let drawing = false;
    let penColor = "#111827";
    let lastPt = null;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      lastPt = getPos(e);
      ctx.beginPath();
      ctx.arc(lastPt.x, lastPt.y, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = penColor;
      ctx.fill();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing || !lastPt) return;
      const pt = getPos(e);
      ctx.strokeStyle = penColor;
      ctx.lineWidth = 2.8;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      lastPt = pt;
    });

    const endDraw = () => {
      drawing = false;
      lastPt = null;
    };
    canvas.addEventListener("pointerup", endDraw);
    canvas.addEventListener("pointercancel", endDraw);

    const clear = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    onClearBtn.addEventListener("click", clear);

    colorButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        colorButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        penColor = btn.dataset.sigColor || "#111827";
      });
    });

    return {
      clear,
      exportPng: () => trimCanvasToPng(canvas),
    };
  }

  async function processUploadedImage(file, removeWhiteBg = true) {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = imgUrl;
      });
      const maxW = 560;
      const scale = Math.min(1, maxW / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (removeWhiteBg) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      return trimCanvasToPng(canvas) || {
        dataUrl: canvas.toDataURL("image/png"),
        aspect: canvas.width / canvas.height,
      };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  return {
    initDrawPad,
    renderTypedSignature,
    processUploadedImage,
  };
})();
