/* ============ ART NOVA STUDIO — paint engine ============ */
(function () {
  const ANS = window.ANS, U = ANS.util;
  const MAX_UNDO = 45;
  const MAX_UNDO_BYTES = 220 * 1024 * 1024;

  function makeLayer(doc, opts) {
    const canvas = U.canvas(doc.width, doc.height);
    const l = {
      id: (opts && opts.id) || U.uid("L"),
      name: (opts && opts.name) || "Layer",
      type: (opts && opts.type) || "paint",
      canvas,
      ctx: canvas.getContext("2d", { willReadFrequently: true }),
      visible: opts && opts.visible != null ? opts.visible : true,
      locked: !!(opts && opts.locked),
      opacity: opts && opts.opacity != null ? opts.opacity : 1,
      blend: (opts && opts.blend) || "source-over",
      alphaLock: false,
      textMeta: (opts && opts.textMeta) || null,
      thumb: null,
      thumbDirty: true
    };
    return l;
  }

  class View {
    constructor() { this.x = 0; this.y = 0; this.scale = 1; this.rot = 0; }
    center(stageW, stageH) { return { cx: stageW / 2 + this.x, cy: stageH / 2 + this.y }; }
    toScreen(p, doc, stageW, stageH) {
      const { cx, cy } = this.center(stageW, stageH);
      const dx = p.x - doc.width / 2, dy = p.y - doc.height / 2;
      const c = Math.cos(this.rot), s = Math.sin(this.rot);
      return { x: cx + (dx * c - dy * s) * this.scale, y: cy + (dx * s + dy * c) * this.scale };
    }
    toDoc(p, doc, stageW, stageH) {
      const { cx, cy } = this.center(stageW, stageH);
      const rx = (p.x - cx) / this.scale, ry = (p.y - cy) / this.scale;
      const c = Math.cos(-this.rot), s = Math.sin(-this.rot);
      return { x: rx * c - ry * s + doc.width / 2, y: rx * s + ry * c + doc.height / 2 };
    }
    fit(doc, stageW, stageH) {
      this.scale = Math.min(stageW / doc.width, stageH / doc.height) * 0.9;
      this.x = 0; this.y = 0; this.rot = 0;
      this.fitted = true;
    }
    zoomAt(screenPt, factor, doc, stageW, stageH) {
      this.fitted = false;
      const before = this.toDoc(screenPt, doc, stageW, stageH);
      this.scale = U.clamp(this.scale * factor, 0.04, 24);
      const after = this.toDoc(screenPt, doc, stageW, stageH);
      // shift so the doc point under the finger stays put
      const dx = after.x - before.x, dy = after.y - before.y;
      const c = Math.cos(this.rot), s = Math.sin(this.rot);
      this.x += (dx * c - dy * s) * this.scale;
      this.y += (dx * s + dy * c) * this.scale;
    }
  }

  class Doc {
    constructor(opts) {
      opts = opts || {};
      this.id = opts.id || U.uid("doc");
      this.name = opts.name || I18N.t("new.defaultName");
      this.width = Math.round(opts.width || 1080);
      this.height = Math.round(opts.height || 1920);
      this.createdAt = opts.createdAt || Date.now();
      this.updatedAt = Date.now();
      this.layers = [];
      this.activeId = null;
      this.undo = [];
      this.redo = [];
      this.undoBytes = 0;
      this.view = new View();
      this.selection = null; // {path:Path2D, bounds:{x,y,w,h}}
      this.symmetry = "off";
      this.live = U.canvas(this.width, this.height);
      this.liveCtx = this.live.getContext("2d", { willReadFrequently: true });
      this.stroke = null;
      this.onChange = null;
      this._thumbT = 0;
      const l = makeLayer(this, { name: I18N.t("layer.name", { n: 1 }) });
      this.layers.push(l);
      this.activeId = l.id;
    }

    /* ---------- basics ---------- */
    get active() { return this.layers.find((l) => l.id === this.activeId) || null; }
    get activeIndex() { return this.layers.findIndex((l) => l.id === this.activeId); }
    layer(id) { return this.layers.find((l) => l.id === id) || null; }
    changed(structural) {
      this.updatedAt = Date.now();
      if (this.onChange) this.onChange(structural);
    }
    countLayers() { return this.layers.length; }

    /* ---------- undo ---------- */
    pushUndo(cmd) {
      cmd.bytes = cmd.bytes || 0;
      this.undo.push(cmd);
      this.undoBytes += cmd.bytes;
      this.redo.length = 0;
      while (this.undo.length > MAX_UNDO || this.undoBytes > MAX_UNDO_BYTES) {
        const old = this.undo.shift();
        this.undoBytes -= old.bytes || 0;
        if (old.dispose) old.dispose();
      }
    }
    canUndo() { return this.undo.length > 0; }
    canRedo() { return this.redo.length > 0; }
    doUndo() {
      const cmd = this.undo.pop();
      if (!cmd) return false;
      this.undoBytes -= cmd.bytes || 0;
      cmd.undo();
      this.redo.push(cmd);
      this.changed(true);
      return true;
    }
    doRedo() {
      const cmd = this.redo.pop();
      if (!cmd) return false;
      cmd.redo();
      this.undo.push(cmd);
      this.undoBytes += cmd.bytes || 0;
      this.changed(true);
      return true;
    }

    /* ---------- layer ops ---------- */
    addLayer(opts) {
      const l = makeLayer(this, Object.assign({ name: I18N.t("layer.name", { n: this.layers.length + 1 }) }, opts || {}));
      const at = opts && opts.index != null ? opts.index : this.layers.length;
      this.layers.splice(at, 0, l);
      this.activeId = l.id;
      const doc = this;
      this.pushUndo({
        undo() { doc.layers.splice(doc.layers.indexOf(l), 1); doc.activeId = (doc.layers[Math.max(0, at - 1)] || doc.layers[0] || {}).id || null; },
        redo() { doc.layers.splice(at, 0, l); doc.activeId = l.id; }
      });
      this.changed(true);
      return l;
    }
    duplicateLayer(id) {
      const src = this.layer(id || this.activeId);
      if (!src) return null;
      const copy = makeLayer(this, { name: src.name + " " + I18N.t("layer.copy"), type: src.type, opacity: src.opacity, blend: src.blend, visible: src.visible });
      copy.ctx.drawImage(src.canvas, 0, 0);
      copy.textMeta = src.textMeta ? Object.assign({}, src.textMeta) : null;
      const at = this.layers.indexOf(src) + 1;
      this.layers.splice(at, 0, copy);
      this.activeId = copy.id;
      const doc = this;
      this.pushUndo({
        undo() { doc.layers.splice(doc.layers.indexOf(copy), 1); doc.activeId = src.id; },
        redo() { doc.layers.splice(at, 0, copy); doc.activeId = copy.id; }
      });
      this.changed(true);
      return copy;
    }
    deleteLayer(id) {
      if (this.layers.length <= 1) return false;
      const idx = this.layers.findIndex((l) => l.id === (id || this.activeId));
      if (idx < 0) return false;
      const l = this.layers[idx];
      this.layers.splice(idx, 1);
      this.activeId = (this.layers[Math.min(idx, this.layers.length - 1)] || {}).id;
      const doc = this;
      this.pushUndo({
        undo() { doc.layers.splice(idx, 0, l); doc.activeId = l.id; },
        redo() { doc.layers.splice(doc.layers.indexOf(l), 1); doc.activeId = doc.layers[0].id; }
      });
      this.changed(true);
      return true;
    }
    mergeDown(id) {
      const idx = this.layers.findIndex((l) => l.id === (id || this.activeId));
      if (idx <= 0) return false;
      const src = this.layers[idx], dst = this.layers[idx - 1];
      const before = dst.ctx.getImageData(0, 0, this.width, this.height);
      dst.ctx.save();
      dst.ctx.globalAlpha = src.opacity;
      dst.ctx.globalCompositeOperation = src.blend;
      dst.ctx.drawImage(src.canvas, 0, 0);
      dst.ctx.restore();
      this.layers.splice(idx, 1);
      this.activeId = dst.id;
      dst.thumbDirty = true;
      const doc = this;
      const bytes = before.data.length;
      this.pushUndo({
        bytes,
        undo() { dst.ctx.putImageData(before, 0, 0); doc.layers.splice(idx, 0, src); doc.activeId = src.id; dst.thumbDirty = true; },
        redo() { doc.layers.splice(doc.layers.indexOf(src), 1); dst.ctx.save(); dst.ctx.globalAlpha = src.opacity; dst.ctx.globalCompositeOperation = src.blend; dst.ctx.drawImage(src.canvas, 0, 0); dst.ctx.restore(); doc.activeId = dst.id; dst.thumbDirty = true; }
      });
      this.changed(true);
      return true;
    }
    moveLayer(from, to) {
      if (from === to || from < 0 || to < 0 || from >= this.layers.length || to >= this.layers.length) return false;
      const l = this.layers.splice(from, 1)[0];
      this.layers.splice(to, 0, l);
      const doc = this;
      this.pushUndo({
        undo() { const x = doc.layers.splice(to, 1)[0]; doc.layers.splice(from, 0, x); },
        redo() { const x = doc.layers.splice(from, 1)[0]; doc.layers.splice(to, 0, x); }
      });
      this.changed(true);
      return true;
    }
    setLayerProp(id, prop, value, silent) {
      const l = this.layer(id);
      if (!l) return;
      const old = l[prop];
      if (old === value) return;
      l[prop] = value;
      if (!silent) {
        const doc = this;
        const last = this.undo[this.undo.length - 1];
        if (last && last.propCmd && last.propCmd.layerId === id && last.propCmd.prop === prop && Date.now() - last.propCmd.at < 1200) {
          last.propCmd.at = Date.now();
        } else {
          const cmd = {
            undo() { l[prop] = old; doc.changed(true); },
            redo() { l[prop] = value; doc.changed(true); }
          };
          cmd.propCmd = { layerId: id, prop, at: Date.now() };
          this.pushUndo(cmd);
        }
        this.changed(true);
      }
    }
    clearLayer(id) {
      const l = this.layer(id || this.activeId);
      if (!l) return false;
      const before = l.ctx.getImageData(0, 0, this.width, this.height);
      l.ctx.clearRect(0, 0, this.width, this.height);
      l.thumbDirty = true;
      const doc = this;
      this.pushUndo({
        bytes: before.data.length,
        undo() { l.ctx.putImageData(before, 0, 0); l.thumbDirty = true; doc.changed(true); },
        redo() { l.ctx.clearRect(0, 0, doc.width, doc.height); l.thumbDirty = true; doc.changed(true); }
      });
      this.changed(true);
      return true;
    }
    flipLayer(axis, id) {
      const l = this.layer(id || this.activeId);
      if (!l) return false;
      const before = l.ctx.getImageData(0, 0, this.width, this.height);
      const tmp = U.canvas(this.width, this.height);
      tmp.getContext("2d").drawImage(l.canvas, 0, 0);
      l.ctx.save();
      l.ctx.setTransform(1, 0, 0, 1, 0, 0);
      l.ctx.clearRect(0, 0, this.width, this.height);
      if (axis === "h") { l.ctx.translate(this.width, 0); l.ctx.scale(-1, 1); }
      else { l.ctx.translate(0, this.height); l.ctx.scale(1, -1); }
      l.ctx.drawImage(tmp, 0, 0);
      l.ctx.restore();
      l.thumbDirty = true;
      const after = l.ctx.getImageData(0, 0, this.width, this.height);
      const doc = this;
      this.pushUndo({
        bytes: before.data.length + after.data.length,
        undo() { l.ctx.putImageData(before, 0, 0); l.thumbDirty = true; doc.changed(true); },
        redo() { l.ctx.putImageData(after, 0, 0); l.thumbDirty = true; doc.changed(true); }
      });
      this.changed(true);
      return true;
    }
    translateLayer(dx, dy, id) {
      const l = this.layer(id || this.activeId);
      if (!l) return;
      const before = l.ctx.getImageData(0, 0, this.width, this.height);
      const tmp = U.canvas(this.width, this.height);
      tmp.getContext("2d").drawImage(l.canvas, 0, 0);
      l.ctx.clearRect(0, 0, this.width, this.height);
      l.ctx.drawImage(tmp, dx, dy);
      l.thumbDirty = true;
      const after = l.ctx.getImageData(0, 0, this.width, this.height);
      const doc = this;
      this.pushUndo({
        bytes: before.data.length + after.data.length,
        undo() { l.ctx.putImageData(before, 0, 0); l.thumbDirty = true; doc.changed(true); },
        redo() { l.ctx.putImageData(after, 0, 0); l.thumbDirty = true; doc.changed(true); }
      });
      this.changed(true);
    }

    /* ---------- pixel undo helper ---------- */
    pixelCmd(layer, rect, before, after) {
      const doc = this;
      return {
        bytes: before.data.length + after.data.length,
        undo() { layer.ctx.putImageData(before, rect.x, rect.y); layer.thumbDirty = true; doc.changed(true); },
        redo() { layer.ctx.putImageData(after, rect.x, rect.y); layer.thumbDirty = true; doc.changed(true); }
      };
    }

    /* ---------- selection ---------- */
    setSelection(path, bounds) { this.selection = path ? { path, bounds } : null; this.changed(false); }
    clearSelection() { this.selection = null; this.changed(false); }

    /* ---------- stroke engine ---------- */
    brushState(brush, size, color, opts) {
      const st = {
        brush, size: Math.max(1, size), color: color || "#000",
        opacity: opts && opts.opacity != null ? opts.opacity : 1,
        erase: !!(opts && opts.erase),
        flow: opts && opts.flow != null ? opts.flow : (brush.flow || 1),
        spacing: opts && opts.spacing != null ? opts.spacing : (brush.spacing || .1),
        scatter: opts && opts.scatter != null ? opts.scatter : (brush.scatter || 0),
        pressureSize: opts && opts.pressureSize != null ? opts.pressureSize : (brush.pressureSize || 0),
        pressureFlow: opts && opts.pressureFlow != null ? opts.pressureFlow : (brush.pressureFlow || 0),
        smoothing: opts && opts.smoothing != null ? opts.smoothing : .45,
        tip: null, aspect: brush.aspect || 1, fixedAngle: brush.fixedAngle || 0,
        blend: brush.blend || "source-over",
        last: null, lastP: .5, acc: 0, dirty: null, stamps: 0, seed: Math.random() * 1e6
      };
      const bucket = st.size <= 20 ? 48 : st.size <= 44 ? 80 : st.size <= 90 ? 128 : 200;
      const mask = ANS.brushes.makeMask(brush, bucket);
      st.tip = ANS.brushes.tint(mask, st.erase ? "#000" : st.color);
      return st;
    }

    beginStroke(pt, st) {
      const l = this.active;
      if (!l || l.locked || l.type === "guide") return false;
      this.liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.liveCtx.clearRect(0, 0, this.width, this.height);
      // the live canvas always accumulates a positive mask; erasing is applied at commit
      this.liveCtx.globalCompositeOperation = "source-over";
      this.liveCtx.imageSmoothingEnabled = st.brush.id !== "pixel";
      this.stroke = st;
      st.layerId = l.id;
      st.last = { x: pt.x, y: pt.y, p: pt.p };
      st.acc = st.size * st.spacing;
      this.dab(pt.x, pt.y, pt.p, 1);
      return true;
    }
    extendStroke(pt) {
      const st = this.stroke;
      if (!st || !st.last) return;
      const smooth = U.clamp(st.smoothing, 0, .92);
      const nx = st.last.x + (pt.x - st.last.x) * (1 - smooth * .75);
      const ny = st.last.y + (pt.y - st.last.y) * (1 - smooth * .75);
      const p = pt.p == null ? st.last.p : st.last.p + (pt.p - st.last.p) * .55;
      const d = U.dist(st.last.x, st.last.y, nx, ny);
      if (d < .12) return;
      const step = Math.max(.8, st.size * st.spacing * (st.brush.aspect || 1));
      let travelled = 0;
      let guard = 0;
      while (travelled + step <= d && guard++ < 4000) {
        const t = (travelled + step) / d;
        const x = st.last.x + (nx - st.last.x) * t;
        const y = st.last.y + (ny - st.last.y) * t;
        this.dab(x, y, p, 1);
        travelled += step;
      }
      st.last = { x: nx, y: ny, p };
    }
    dab(x, y, pressure, mult) {
      const st = this.stroke;
      if (!st) return;
      const pr = pressure == null ? .5 : U.clamp(pressure, 0, 1);
      const sizeFactor = 1 - st.pressureSize * (1 - pr);
      let size = st.size * sizeFactor * (st.brush.sizeMul || 1);
      if (st.brush.id === "pixel") size = Math.max(1, Math.round(st.size));
      const alpha = U.clamp(st.flow * st.opacity * (1 - st.pressureFlow * (1 - pr)), 0, 1) * (mult || 1);
      if (size < .6 || alpha <= .002) return;
      const ctx = this.liveCtx;
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = st.blend || "source-over";
      const px = st.brush.id === "pixel" ? Math.round(x / size) * size : x;
      const py = st.brush.id === "pixel" ? Math.round(y / size) * size : y;
      const wob = st.scatter ? (Math.random() - .5) * st.scatter * size * 2 : 0;
      const wob2 = st.scatter ? (Math.random() - .5) * st.scatter * size * 2 : 0;
      const w = size * (st.aspect || 1), h = size;
      const angle = st.fixedAngle || 0;
      const draw = (cx, cy) => {
        if (angle) {
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
          ctx.drawImage(st.tip, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(st.tip, cx - w / 2, cy - h / 2, w, h);
        }
      };
      draw(px + wob, py + wob2);
      if (st.brush.bleed) {
        ctx.globalAlpha = alpha * .18;
        draw(px + wob * 2.2, py + wob2 * 2.2);
      }
      // symmetry
      if (this.symmetry !== "off") {
        const mx = this.width - px, my = this.height - py;
        if (this.symmetry === "v" || this.symmetry === "both") draw(mx + wob, py + wob2);
        if (this.symmetry === "h" || this.symmetry === "both") draw(px + wob, my + wob2);
        if (this.symmetry === "both") draw(mx + wob, my + wob2);
      }
      const r = size * Math.max(1, st.aspect || 1) * 1.2 + 2;
      if (!st.dirty) st.dirty = { x0: px - r, y0: py - r, x1: px + r, y1: py + r };
      else {
        st.dirty.x0 = Math.min(st.dirty.x0, px - r); st.dirty.y0 = Math.min(st.dirty.y0, py - r);
        st.dirty.x1 = Math.max(st.dirty.x1, px + r); st.dirty.y1 = Math.max(st.dirty.y1, py + r);
      }
      if (this.symmetry !== "off") {
        st.dirty.x0 = Math.min(st.dirty.x0, 0); st.dirty.y0 = Math.min(st.dirty.y0, 0);
        st.dirty.x1 = Math.max(st.dirty.x1, this.width); st.dirty.y1 = Math.max(st.dirty.y1, this.height);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      st.stamps++;
    }
    endStroke() {
      const st = this.stroke;
      this.stroke = null;
      if (!st || !st.dirty) { this.liveCtx.clearRect(0, 0, this.width, this.height); return false; }
      const l = this.layer(st.layerId);
      this.liveCtx.globalCompositeOperation = "source-over";
      this.liveCtx.globalAlpha = 1;
      if (!l) return false;
      const pad = 3;
      const rect = {
        x: U.clamp(Math.floor(st.dirty.x0) - pad, 0, this.width - 1),
        y: U.clamp(Math.floor(st.dirty.y0) - pad, 0, this.height - 1),
        w: 0, h: 0
      };
      rect.w = U.clamp(Math.ceil(st.dirty.x1) + pad, 1, this.width) - rect.x;
      rect.h = U.clamp(Math.ceil(st.dirty.y1) + pad, 1, this.height) - rect.y;
      if (rect.w < 1 || rect.h < 1) return false;
      const before = l.ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
      l.ctx.save();
      l.ctx.globalCompositeOperation = st.erase ? "destination-out" : "source-over";
      l.ctx.globalAlpha = 1;
      if (this.selection) {
        l.ctx.beginPath();
        l.ctx.rect(rect.x, rect.y, rect.w, rect.h);
        l.ctx.clip();
      }
      l.ctx.drawImage(this.live, 0, 0);
      l.ctx.restore();
      let after = l.ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
      if (l.alphaLock && !st.erase) {
        const d = after.data, b = before.data;
        let touched = false;
        for (let i = 3; i < d.length; i += 4) {
          if (b[i] === 0 && d[i] !== 0) { d[i] = 0; touched = true; }
        }
        if (touched) { l.ctx.putImageData(after, rect.x, rect.y); after = l.ctx.getImageData(rect.x, rect.y, rect.w, rect.h); }
      }
      this.liveCtx.clearRect(0, 0, this.width, this.height);
      this.pushUndo(this.pixelCmd(l, rect, before, after));
      l.thumbDirty = true;
      this.changed(false);
      return true;
    }
    cancelStroke() {
      this.stroke = null;
      this.liveCtx.clearRect(0, 0, this.width, this.height);
    }

    /* ---------- compositing ---------- */
    drawInto(ctx, scale, opts) {
      opts = opts || {};
      const s = scale || 1;
      const transparent = !!opts.transparent;
      if (!transparent) { ctx.save(); ctx.fillStyle = opts.background || "#ffffff"; ctx.fillRect(0, 0, this.width * s, this.height * s); ctx.restore(); }
      this.layers.forEach((l) => {
        if (!l.visible || l.opacity <= 0) return;
        ctx.save();
        ctx.globalAlpha = l.opacity;
        ctx.globalCompositeOperation = l.blend || "source-over";
        if (s !== 1) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; }
        ctx.drawImage(l.canvas, 0, 0, this.width * s, this.height * s);
        ctx.restore();
      });
      if (this.stroke && !opts.skipLive) {
        ctx.save();
        ctx.globalCompositeOperation = this.stroke.erase ? "destination-out" : (this.stroke.blend || "source-over");
        ctx.drawImage(this.live, 0, 0, this.width * s, this.height * s);
        ctx.restore();
      }
    }
    composite(scale, transparent) {
      const c = U.canvas(this.width * (scale || 1), this.height * (scale || 1));
      this.drawInto(c.getContext("2d"), scale || 1, { transparent });
      return c;
    }
    exportBlob(fmt, scale, quality, transparent) {
      const c = this.composite(scale, transparent);
      return new Promise((resolve) => {
        c.toBlob((b) => resolve(b), "image/" + fmt, fmt === "png" ? undefined : (quality == null ? .92 : quality));
      });
    }
    thumb(size) {
      const s = Math.max(1, (size || 260) / Math.max(this.width, this.height));
      const c = U.canvas(Math.round(this.width * s), Math.round(this.height * s));
      this.drawInto(c.getContext("2d"), s, { transparent: false, background: "#ffffff" });
      return c.toDataURL("image/jpeg", .72);
    }
    layerThumb(l, size) {
      const s = Math.max(1, (size || 84) / Math.max(this.width, this.height));
      const c = U.canvas(Math.round(this.width * s), Math.round(this.height * s));
      const x = c.getContext("2d");
      x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(l.canvas, 0, 0, c.width, c.height);
      return c.toDataURL("image/png");
    }

    /* ---------- persistence ---------- */
    toRecord() {
      return {
        id: this.id, name: this.name, width: this.width, height: this.height,
        createdAt: this.createdAt, updatedAt: this.updatedAt, activeId: this.activeId,
        symmetry: this.symmetry,
        layers: this.layers.map((l) => ({
          id: l.id, name: l.name, type: l.type, visible: l.visible, locked: l.locked,
          opacity: l.opacity, blend: l.blend, alphaLock: l.alphaLock, textMeta: l.textMeta,
          data: l.canvas.toDataURL("image/png")
        }))
      };
    }
    static fromRecord(rec) {
      const doc = new Doc({ id: rec.id, name: rec.name, width: rec.width, height: rec.height, createdAt: rec.createdAt });
      doc.layers = [];
      doc.undo = []; doc.redo = [];
      (rec.layers || []).forEach((lr) => {
        const l = makeLayer(doc, { id: lr.id, name: lr.name, type: lr.type, visible: lr.visible, locked: lr.locked, opacity: lr.opacity, blend: lr.blend });
        l.alphaLock = !!lr.alphaLock;
        l.textMeta = lr.textMeta || null;
        doc.layers.push(l);
        if (lr.data) {
          const img = new Image();
          img.onload = () => { l.ctx.drawImage(img, 0, 0); l.thumbDirty = true; if (doc.onChange) doc.onChange(true); };
          img.src = lr.data;
        }
      });
      if (!doc.layers.length) doc.layers.push(makeLayer(doc, { name: "Layer 1" }));
      doc.activeId = rec.activeId && doc.layer(rec.activeId) ? rec.activeId : doc.layers[doc.layers.length - 1].id;
      doc.symmetry = rec.symmetry || "off";
      doc.updatedAt = rec.updatedAt || Date.now();
      return doc;
    }
    resize(w, h) {
      w = Math.round(w); h = Math.round(h);
      if (w === this.width && h === this.height) return;
      const oldW = this.width, oldH = this.height;
      this.layers.forEach((l) => {
        const c = U.canvas(w, h);
        const x = c.getContext("2d", { willReadFrequently: true });
        const dx = Math.round((w - oldW) / 2), dy = Math.round((h - oldH) / 2);
        x.drawImage(l.canvas, dx, dy);
        l.canvas = c; l.ctx = x; l.thumbDirty = true;
      });
      this.width = w; this.height = h;
      this.live = U.canvas(w, h);
      this.liveCtx = this.live.getContext("2d", { willReadFrequently: true });
      this.undo = []; this.redo = []; this.undoBytes = 0;
      this.changed(true);
    }
  }

  ANS.Doc = Doc;
  ANS.View = View;
  ANS.makeLayer = makeLayer;
})();
