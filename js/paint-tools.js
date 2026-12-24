/* ============ ART NOVA STUDIO — paint tools (fill, gradient, shapes, text, filters) ============ */
(function () {
  const ANS = window.ANS, U = ANS.util;

  /* ---------- selection helpers ---------- */
  function selectionMask(doc) {
    if (!doc.selection) return null;
    if (doc._selMask && doc._selMaskFor === doc.selection) return doc._selMask;
    const c = U.canvas(doc.width, doc.height);
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fill(doc.selection.path);
    doc._selMask = c;
    doc._selMaskFor = doc.selection;
    return c;
  }

  function inSelection(doc, x, y) {
    if (!doc.selection) return true;
    const b = doc.selection.bounds;
    if (x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) return false;
    const m = selectionMask(doc);
    if (!m) return true;
    const d = m.getContext("2d").getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    return d[3] > 8;
  }

  /* ---------- flood fill ---------- */
  function floodFill(doc, px, py, color, opts) {
    opts = opts || {};
    const layer = doc.active;
    if (!layer || layer.locked || layer.type === "guide") return 0;
    const W = doc.width, H = doc.height;
    px = Math.floor(px); py = Math.floor(py);
    if (px < 0 || py < 0 || px >= W || py >= H) return 0;
    const tolerance = Math.round(U.clamp(opts.tolerance == null ? 28 : opts.tolerance, 0, 255));
    const expand = Math.max(0, Math.round(opts.expand || 0));
    const img = layer.ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const si = (py * W + px) * 4;
    const tr = d[si], tg = d[si + 1], tb = d[si + 2], ta = d[si + 3];
    const rgb = U.hexToRgb(color);
    const fr = rgb.r, fg = rgb.g, fb = rgb.b;
    const selMask = doc.selection ? selectionMask(doc).getContext("2d").getImageData(0, 0, W, H).data : null;

    const match = (i) => {
      const dr = d[i] - tr, dg = d[i + 1] - tg, db = d[i + 2] - tb, da = d[i + 3] - ta;
      if (ta === 0) return d[i + 3] <= tolerance;
      return Math.abs(dr) <= tolerance && Math.abs(dg) <= tolerance && Math.abs(db) <= tolerance && Math.abs(da) <= tolerance;
    };
    if (selMask && selMask[si * 1 + 3] < 8) return 0;

    const visited = new Uint8Array(W * H);
    const stack = [px, py];
    let filled = 0;
    while (stack.length) {
      const y = stack.pop(), x = stack.pop();
      let x1 = x;
      while (x1 >= 0 && !visited[y * W + x1] && match((y * W + x1) * 4)) x1--;
      x1++;
      let spanUp = false, spanDown = false;
      while (x1 < W && !visited[y * W + x1] && match((y * W + x1) * 4)) {
        const idx = y * W + x1;
        visited[idx] = 1;
        if (!selMask || selMask[idx * 4 + 3] > 8) filled++;
        else { x1++; continue; }
        if (y > 0) {
          const up = (y - 1) * W + x1;
          const ok = !visited[up] && match(up * 4);
          if (ok && !spanUp) { stack.push(x1, y - 1); spanUp = true; }
          else if (!ok) spanUp = false;
        }
        if (y < H - 1) {
          const dn = (y + 1) * W + x1;
          const ok = !visited[dn] && match(dn * 4);
          if (ok && !spanDown) { stack.push(x1, y + 1); spanDown = true; }
          else if (!ok) spanDown = false;
        }
        x1++;
      }
    }
    if (!filled) return 0;

    // build mask, optionally grow it
    let mask = U.canvas(W, H);
    let mx = mask.getContext("2d");
    const mImg = mx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      if (visited[i]) {
        const o = i * 4;
        mImg.data[o] = 255; mImg.data[o + 1] = 255; mImg.data[o + 2] = 255; mImg.data[o + 3] = 255;
      }
    }
    mx.putImageData(mImg, 0, 0);
    if (expand > 0) {
      const grown = U.canvas(W, H), gx = grown.getContext("2d");
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        gx.drawImage(mask, Math.cos(ang) * expand, Math.sin(ang) * expand);
      }
      gx.drawImage(mask, 0, 0);
      mask = grown;
    }
    // tint
    const tinted = U.canvas(W, H), tx = tinted.getContext("2d");
    tx.drawImage(mask, 0, 0);
    tx.globalCompositeOperation = "source-in";
    tx.fillStyle = color;
    tx.fillRect(0, 0, W, H);

    const before = layer.ctx.getImageData(0, 0, W, H);
    layer.ctx.save();
    if (layer.alphaLock) layer.ctx.globalCompositeOperation = "source-atop";
    layer.ctx.drawImage(tinted, 0, 0);
    layer.ctx.restore();
    const after = layer.ctx.getImageData(0, 0, W, H);
    layer.thumbDirty = true;
    doc.pushUndo(doc.pixelCmd(layer, { x: 0, y: 0, w: W, h: H }, before, after));
    doc.changed(false);
    return filled;
  }

  /* ---------- gradient ---------- */
  function gradient(doc, p0, p1, colorA, colorB, opts) {
    opts = opts || {};
    const layer = doc.active;
    if (!layer || layer.locked || layer.type === "guide") return false;
    const W = doc.width, H = doc.height;
    const tmp = U.canvas(W, H), tx = tmp.getContext("2d");
    let g;
    if (opts.radial) {
      const r = Math.max(1, U.dist(p0.x, p0.y, p1.x, p1.y));
      g = tx.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, r);
    } else {
      g = tx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
    }
    g.addColorStop(0, colorA);
    g.addColorStop(1, colorB);
    tx.fillStyle = g;
    tx.fillRect(0, 0, W, H);
    const before = layer.ctx.getImageData(0, 0, W, H);
    layer.ctx.save();
    if (doc.selection) { layer.ctx.beginPath(); layer.ctx.clip(doc.selection.path); }
    layer.ctx.drawImage(tmp, 0, 0);
    layer.ctx.restore();
    const after = layer.ctx.getImageData(0, 0, W, H);
    layer.thumbDirty = true;
    doc.pushUndo(doc.pixelCmd(layer, { x: 0, y: 0, w: W, h: H }, before, after));
    doc.changed(false);
    return true;
  }

  /* ---------- shapes (drawn onto the live canvas, committed on release) ---------- */
  function drawShape(ctx, shape, p0, p1, opts) {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1, opts.strokeWidth || 2);
    ctx.strokeStyle = opts.color;
    ctx.fillStyle = opts.color;
    ctx.beginPath();
    if (shape === "rect") {
      ctx.rect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
    } else if (shape === "ellipse") {
      const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2;
      const rx = Math.abs(p1.x - p0.x) / 2, ry = Math.abs(p1.y - p0.y) / 2;
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    } else if (shape === "line") {
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
    } else if (shape === "polygon") {
      const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2;
      const r = U.dist(p0.x, p0.y, p1.x, p1.y) / 2;
      const n = Math.max(3, opts.sides || 6);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    if (opts.fill && shape !== "line") ctx.fill();
    else ctx.stroke();
    ctx.restore();
  }

  function commitLive(doc, rect, opts) {
    const layer = doc.active;
    if (!layer) return false;
    const r = {
      x: U.clamp(Math.floor(rect.x), 0, doc.width - 1),
      y: U.clamp(Math.floor(rect.y), 0, doc.height - 1),
      w: 0, h: 0
    };
    r.w = U.clamp(Math.ceil(rect.x + rect.w), 1, doc.width) - r.x;
    r.h = U.clamp(Math.ceil(rect.y + rect.h), 1, doc.height) - r.y;
    if (r.w < 1 || r.h < 1) return false;
    const before = layer.ctx.getImageData(r.x, r.y, r.w, r.h);
    layer.ctx.save();
    if (doc.selection) {
      layer.ctx.beginPath();
      layer.ctx.rect(r.x, r.y, r.w, r.h);
      layer.ctx.clip();
    }
    if (opts && opts.erase) layer.ctx.globalCompositeOperation = "destination-out";
    layer.ctx.drawImage(doc.live, 0, 0);
    layer.ctx.restore();
    const after = layer.ctx.getImageData(r.x, r.y, r.w, r.h);
    layer.thumbDirty = true;
    doc.pushUndo(doc.pixelCmd(layer, r, before, after));
    doc.liveCtx.clearRect(0, 0, doc.width, doc.height);
    doc.changed(false);
    return true;
  }

  /* ---------- eyedropper ---------- */
  function pickColour(doc, x, y) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return null;
    const c = U.canvas(1, 1), ctx = c.getContext("2d");
    doc.layers.forEach((l) => {
      if (!l.visible || l.opacity <= 0) return;
      ctx.save();
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = l.blend || "source-over";
      ctx.drawImage(l.canvas, -x, -y);
      ctx.restore();
    });
    const d = ctx.getImageData(0, 0, 1, 1).data;
    if (d[3] === 0) return null;
    const a = d[3] / 255;
    // flatten onto white for readability
    const r = Math.round(d[0] * a + 255 * (1 - a));
    const g = Math.round(d[1] * a + 255 * (1 - a));
    const b = Math.round(d[2] * a + 255 * (1 - a));
    return U.rgbToHex(r, g, b);
  }

  /* ---------- text ---------- */
  function addTextLayer(doc, opts) {
    const layer = doc.addLayer({ name: I18N.t("layer.text") + ": " + (opts.text || "").slice(0, 14), type: "text" });
    layer.textMeta = Object.assign({ x: doc.width / 2, y: doc.height / 2, align: "center" }, opts);
    renderTextLayer(doc, layer);
    return layer;
  }
  function renderTextLayer(doc, layer) {
    const m = layer.textMeta;
    if (!m) return;
    const ctx = layer.ctx;
    ctx.clearRect(0, 0, doc.width, doc.height);
    const size = m.size || Math.round(doc.width / 10);
    const family = m.font || "sans-serif";
    ctx.save();
    ctx.font = (m.weight || 700) + " " + size + "px " + family;
    ctx.fillStyle = m.color || "#111";
    ctx.textAlign = m.align || "center";
    ctx.textBaseline = "middle";
    const isArabic = /[\u0600-\u06FF]/.test(m.text || "");
    ctx.direction = isArabic ? "rtl" : "ltr";
    const maxW = doc.width * .9;
    const lines = [];
    (m.text || "").split("\n").forEach((para) => {
      if (!para) { lines.push(""); return; }
      const words = para.split(" ");
      let line = "";
      words.forEach((w) => {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
        else line = test;
      });
      lines.push(line);
    });
    const lh = size * 1.35;
    const startY = m.y - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, m.x, startY + i * lh));
    ctx.restore();
    layer.thumbDirty = true;
    doc.changed(true);
  }

  /* ---------- image filters ---------- */
  function boxBlur(src, w, h, r) {
    if (r <= 0) return src;
    const out = new Uint8ClampedArray(src.length);
    const tmp = new Uint8ClampedArray(src.length);
    const win = r * 2 + 1;
    // horizontal
    for (let y = 0; y < h; y++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let x = -r; x <= r; x++) sum += src[(y * w + U.clamp(x, 0, w - 1)) * 4 + c];
        for (let x = 0; x < w; x++) {
          tmp[(y * w + x) * 4 + c] = sum / win;
          const add = src[(y * w + U.clamp(x + r + 1, 0, w - 1)) * 4 + c];
          const sub = src[(y * w + U.clamp(x - r, 0, w - 1)) * 4 + c];
          sum += add - sub;
        }
      }
    }
    // vertical
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let y = -r; y <= r; y++) sum += tmp[(U.clamp(y, 0, h - 1) * w + x) * 4 + c];
        for (let y = 0; y < h; y++) {
          out[(y * w + x) * 4 + c] = sum / win;
          const add = tmp[(U.clamp(y + r + 1, 0, h - 1) * w + x) * 4 + c];
          const sub = tmp[(U.clamp(y - r, 0, h - 1) * w + x) * 4 + c];
          sum += add - sub;
        }
      }
    }
    return out;
  }

  const FILTERS = {
    grayscale(d, w, h) {
      for (let i = 0; i < d.length; i += 4) {
        const g = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
        d[i] = d[i + 1] = d[i + 2] = g;
      }
      return d;
    },
    invert(d) {
      for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
      return d;
    },
    posterize(d, w, h, levels) {
      const L = Math.max(2, levels || 6);
      const step = 255 / (L - 1);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = Math.round(d[i] / step) * step;
        d[i + 1] = Math.round(d[i + 1] / step) * step;
        d[i + 2] = Math.round(d[i + 2] / step) * step;
      }
      return d;
    },
    brightnessContrast(d, w, h, b, c) {
      const br = (b || 0) * 2.55, ct = (c || 0) * 2.55;
      const f = (259 * (ct + 255)) / (255 * (259 - ct));
      for (let i = 0; i < d.length; i += 4) {
        d[i] = U.clamp(f * (d[i] - 128) + 128 + br, 0, 255);
        d[i + 1] = U.clamp(f * (d[i + 1] - 128) + 128 + br, 0, 255);
        d[i + 2] = U.clamp(f * (d[i + 2] - 128) + 128 + br, 0, 255);
      }
      return d;
    },
    saturation(d, w, h, amt) {
      const s = 1 + (amt || 0) / 100;
      for (let i = 0; i < d.length; i += 4) {
        const g = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
        d[i] = U.clamp(g + (d[i] - g) * s, 0, 255);
        d[i + 1] = U.clamp(g + (d[i + 1] - g) * s, 0, 255);
        d[i + 2] = U.clamp(g + (d[i + 2] - g) * s, 0, 255);
      }
      return d;
    },
    sharpen(d, w, h) {
      const src = new Uint8ClampedArray(d);
      const k = [0, -1, 0, -1, 5, -1, 0, -1, 0];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const o = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) {
            let sum = 0, i = 0;
            for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) {
              sum += src[((y + ky) * w + (x + kx)) * 4 + c] * k[i++];
            }
            d[o + c] = U.clamp(sum, 0, 255);
          }
        }
      }
      return d;
    },
    edges(d, w, h) {
      const gray = new Float32Array(w * h);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) gray[p] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 0; continue; }
          const gx =
            -gray[(y - 1) * w + x - 1] - 2 * gray[y * w + x - 1] - gray[(y + 1) * w + x - 1] +
            gray[(y - 1) * w + x + 1] + 2 * gray[y * w + x + 1] + gray[(y + 1) * w + x + 1];
          const gy =
            -gray[(y - 1) * w + x - 1] - 2 * gray[(y - 1) * w + x] - gray[(y - 1) * w + x + 1] +
            gray[(y + 1) * w + x - 1] + 2 * gray[(y + 1) * w + x] + gray[(y + 1) * w + x + 1];
          const m = Math.min(255, Math.hypot(gx, gy));
          const ink = 255 - m;
          d[o] = d[o + 1] = d[o + 2] = 0;
          d[o + 3] = Math.max(d[o + 3], ink);
        }
      }
      return d;
    },
    sketch(d, w, h) {
      const gray = new Float32Array(w * h);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) gray[p] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
      const inv = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        const v = 255 - gray[p];
        inv[p * 4] = inv[p * 4 + 1] = inv[p * 4 + 2] = v;
        inv[p * 4 + 3] = 255;
      }
      const blurred = boxBlur(inv, w, h, Math.max(2, Math.round(Math.min(w, h) / 160)));
      for (let p = 0; p < w * h; p++) {
        const g = gray[p];
        const b = blurred[p * 4];
        let out = b >= 255 ? 255 : Math.min(255, (g * 255) / (255 - b + 1));
        const o = p * 4;
        d[o] = d[o + 1] = d[o + 2] = out;
        d[o + 3] = Math.max(d[o + 3], 255 - out);
      }
      // keep dark strokes visible on transparency
      for (let p = 0; p < w * h; p++) {
        const o = p * 4;
        const v = d[o];
        d[o] = d[o + 1] = d[o + 2] = 0;
        d[o + 3] = Math.max(d[o + 3], 255 - v);
      }
      return d;
    },
    cartoon(d, w, h) {
      FILTERS.posterize(d, w, h, 5);
      const edge = new Uint8ClampedArray(d);
      FILTERS.edges(edge, w, h);
      for (let i = 0; i < d.length; i += 4) {
        const e = edge[i + 3] / 255;
        d[i] *= (1 - e * .85);
        d[i + 1] *= (1 - e * .85);
        d[i + 2] *= (1 - e * .85);
      }
      return d;
    },
    oil(d, w, h) {
      const b = boxBlur(new Uint8ClampedArray(d), w, h, 2);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = b[i]; d[i + 1] = b[i + 1]; d[i + 2] = b[i + 2];
      }
      FILTERS.posterize(d, w, h, 10);
      return FILTERS.sharpen(d, w, h);
    },
    watercolor(d, w, h) {
      const b = boxBlur(new Uint8ClampedArray(d), w, h, 3);
      for (let i = 0; i < d.length; i += 4) { d[i] = b[i]; d[i + 1] = b[i + 1]; d[i + 2] = b[i + 2]; }
      FILTERS.posterize(d, w, h, 7);
      for (let i = 0; i < d.length; i += 4) {
        const n = (Math.random() - .5) * 10;
        d[i] += n; d[i + 1] += n; d[i + 2] += n;
      }
      return d;
    }
  };

  function applyFilter(doc, name, params, layer) {
    layer = layer || doc.active;
    if (!layer || layer.locked) return false;
    const W = doc.width, H = doc.height;
    const before = layer.ctx.getImageData(0, 0, W, H);
    const img = layer.ctx.getImageData(0, 0, W, H);
    let out;
    if (name === "adjust") {
      const d = img.data;
      FILTERS.brightnessContrast(d, W, H, params.brightness || 0, params.contrast || 0);
      if (params.saturation) FILTERS.saturation(d, W, H, params.saturation);
      if (params.blur > 0) {
        const b = boxBlur(d, W, H, Math.round(params.blur));
        for (let i = 0; i < d.length; i++) d[i] = b[i];
      }
      out = d;
    } else if (FILTERS[name]) {
      out = FILTERS[name](img.data, W, H, params && params.levels);
    } else return false;
    if (out && out !== img.data) img.data.set(out);
    layer.ctx.putImageData(img, 0, 0);
    const after = layer.ctx.getImageData(0, 0, W, H);
    layer.thumbDirty = true;
    doc.pushUndo(doc.pixelCmd(layer, { x: 0, y: 0, w: W, h: H }, before, after));
    doc.changed(false);
    return true;
  }

  /* ---------- selection builders ---------- */
  function makeSelection(doc, kind, p0, p1, points) {
    const path = new Path2D();
    let bounds;
    if (kind === "rect") {
      const x = Math.min(p0.x, p1.x), y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x), h = Math.abs(p1.y - p0.y);
      path.rect(x, y, w, h);
      bounds = { x, y, w, h };
    } else if (kind === "ellipse") {
      const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2;
      const rx = Math.abs(p1.x - p0.x) / 2, ry = Math.abs(p1.y - p0.y) / 2;
      path.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      bounds = { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 };
    } else {
      const pts = points || [];
      if (pts.length < 3) return false;
      path.moveTo(pts[0].x, pts[0].y);
      pts.forEach((p) => path.lineTo(p.x, p.y));
      path.closePath();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      pts.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
      bounds = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    if (bounds.w < 2 || bounds.h < 2) return false;
    doc.setSelection(path, bounds);
    return true;
  }

  function invertSelection(doc) {
    if (!doc.selection) return false;
    const full = new Path2D();
    full.rect(0, 0, doc.width, doc.height);
    full.addPath(doc.selection.path);
    // even-odd fill gives the inverse
    const inv = new Path2D();
    inv.rect(0, 0, doc.width, doc.height);
    const c = U.canvas(doc.width, doc.height), x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fill(full, "evenodd");
    // represent inverse by clipping mask canvas: store as mask path is hard, so build from bounding rect minus path
    doc.setSelection(inv, { x: 0, y: 0, w: doc.width, h: doc.height });
    doc._invertMask = c;
    return true;
  }

  ANS.paint = {
    floodFill, gradient, drawShape, commitLive, pickColour,
    addTextLayer, renderTextLayer, applyFilter, FILTERS,
    makeSelection, selectionMask, inSelection, boxBlur
  };
})();
