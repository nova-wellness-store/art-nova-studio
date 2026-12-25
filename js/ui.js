/* ============ ART NOVA STUDIO — studio UI & input ============ */
(function () {
  const ANS = window.ANS, U = ANS.util, P = ANS.paint;
  const $ = U.$;

  const S = ANS.state = {
    doc: null,
    tool: "brush",
    brushId: "pen",
    color: "#141420",
    color2: "#8b5cf6",
    size: 14,
    opacity: 100,
    hardness: 70,
    flow: 100,
    spacing: 20,
    scatter: 0,
    psize: 80,
    pflow: 40,
    smoothing: 45,
    shape: "rect",
    shapeFill: false,
    shapeStroke: 4,
    selectMode: "rect",
    gradientRadial: false,
    fillTolerance: 32,
    fillExpand: 1,
    dragOffset: null,
    dpr: 1,
    needsRender: false
  };

  const view = $("#view"), stage = $("#stage");

  /* ---------------- render ---------------- */
  function stageRect() { return stage.getBoundingClientRect(); }

  function resizeView() {
    const r = stageRect();
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    S.dpr = dpr;
    view.width = Math.max(1, Math.round(r.width * dpr));
    view.height = Math.max(1, Math.round(r.height * dpr));
    view.style.width = r.width + "px";
    view.style.height = r.height + "px";
    requestRender();
  }

  function requestRender() {
    if (S.needsRender) return;
    S.needsRender = true;
    requestAnimationFrame(() => {
      S.needsRender = false;
      render();
    });
  }

  function render() {
    const doc = S.doc;
    const ctx = view.getContext("2d");
    const r = stageRect();
    const w = r.width, h = r.height, dpr = S.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!doc) return;
    const v = doc.view;
    ctx.save();
    ctx.translate(w / 2 + v.x, h / 2 + v.y);
    ctx.rotate(v.rot);
    ctx.scale(v.scale, v.scale);
    ctx.translate(-doc.width / 2, -doc.height / 2);

    // paper
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = 22 / v.scale;
    ctx.shadowOffsetY = 6 / v.scale;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, doc.width, doc.height);
    ctx.restore();

    // layers
    doc.layers.forEach((l) => {
      if (!l.visible || l.opacity <= 0) return;
      const off = S.dragOffset && S.dragOffset.layerId === l.id ? S.dragOffset : null;
      ctx.save();
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = l.blend || "source-over";
      ctx.drawImage(l.canvas, off ? off.dx : 0, off ? off.dy : 0);
      ctx.restore();
    });

    // live stroke / shape preview
    if (doc.stroke) {
      ctx.save();
      ctx.globalCompositeOperation = doc.stroke.erase ? "destination-out" : (doc.stroke.blend || "source-over");
      ctx.drawImage(doc.live, 0, 0);
      ctx.restore();
    } else if (S.livePreview) {
      ctx.save();
      ctx.globalCompositeOperation = S.livePreview.erase ? "destination-out" : "source-over";
      ctx.drawImage(doc.live, 0, 0);
      ctx.restore();
    }

    // grid
    if (ANS.settings.data.grid) {
      ctx.save();
      ctx.strokeStyle = "rgba(120,120,150,.18)";
      ctx.lineWidth = 1 / v.scale;
      const step = Math.max(40, Math.round(doc.width / 12));
      for (let x = step; x < doc.width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, doc.height); ctx.stroke(); }
      for (let y = step; y < doc.height; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(doc.width, y); ctx.stroke(); }
      ctx.restore();
    }

    // selection outline
    if (doc.selection) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,.95)";
      ctx.lineWidth = 1.6 / v.scale;
      ctx.setLineDash([6 / v.scale, 5 / v.scale]);
      ctx.stroke(doc.selection.path);
      ctx.strokeStyle = "rgba(20,20,30,.85)";
      ctx.lineDashOffset = 5 / v.scale;
      ctx.stroke(doc.selection.path);
      ctx.restore();
    }

    // canvas border
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,.35)";
    ctx.lineWidth = 1 / v.scale;
    ctx.strokeRect(0, 0, doc.width, doc.height);
    ctx.restore();
    ctx.restore();
  }

  /* ---------------- colour ---------------- */
  function setColour(hex, remember) {
    if (!hex) return;
    S.color = hex;
    $("#colour-swatch").style.background = hex;
    const rgb = U.hexToRgb(hex);
    $("#in-hex").value = hex.toUpperCase();
    $("#in-r").value = rgb.r; $("#in-g").value = rgb.g; $("#in-b").value = rgb.b;
    $("#out-r").textContent = rgb.r; $("#out-g").textContent = rgb.g; $("#out-b").textContent = rgb.b;
    setRangeFill($("#in-r")); setRangeFill($("#in-g")); setRangeFill($("#in-b"));
    const hsv = U.rgbToHsv(rgb.r, rgb.g, rgb.b);
    wheelState.h = hsv.h; wheelState.s = hsv.s; wheelState.v = hsv.v;
    drawWheel();
    renderHarmony(hex);
    if (remember) pushRecent(hex);
  }
  function pushRecent(hex) {
    const rec = ANS.settings.data.recentColours || [];
    const i = rec.indexOf(hex);
    if (i >= 0) rec.splice(i, 1);
    rec.unshift(hex);
    ANS.settings.data.recentColours = rec.slice(0, 12);
    ANS.settings.save();
    renderRecent();
  }

  const wheelState = { h: 260, s: .62, v: .96, ringCache: null, ringHue: -1 };
  const wheel = $("#wheel");
  function svRect() {
    const size = wheel.width, R = size / 2, ringW = size * .12;
    const innerR = R - ringW - 3;
    const side = innerR * Math.SQRT2 * .995;
    return { x: R - side / 2, y: R - side / 2, w: side, h: side };
  }

  function drawWheel() {
    const ctx = wheel.getContext("2d");
    const size = wheel.width, R = size / 2, cx = R, cy = R;
    const ringW = size * .12;
    ctx.clearRect(0, 0, size, size);
    // hue ring
    if (!wheelState.ringCache || wheelState.ringCache.width !== size) {
      const rc = U.canvas(size, size), rx = rc.getContext("2d");
      const img = rx.createImageData(size, size);
      const rIn = R - ringW, rOut = R - 1;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x - cx, dy = y - cy;
          const d = Math.hypot(dx, dy);
          const o = (y * size + x) * 4;
          if (d < rIn - 1 || d > rOut + 1) { img.data[o + 3] = 0; continue; }
          let a = Math.atan2(dy, dx) * 180 / Math.PI;
          if (a < 0) a += 360;
          const c = U.hsvToRgb(a, 1, 1);
          const edge = Math.min(1, Math.min(d - (rIn - 1), (rOut + 1) - d));
          img.data[o] = c.r; img.data[o + 1] = c.g; img.data[o + 2] = c.b;
          img.data[o + 3] = 255 * U.clamp(edge, 0, 1);
        }
      }
      rx.putImageData(img, 0, 0);
      wheelState.ringCache = rc;
    }
    ctx.drawImage(wheelState.ringCache, 0, 0);
    // sv square inscribed in the ring
    const sq = svRect();
    const hue = U.hsvToRgb(wheelState.h, 1, 1);
    const gradW = ctx.createLinearGradient(sq.x, 0, sq.x + sq.w, 0);
    gradW.addColorStop(0, "#ffffff");
    gradW.addColorStop(1, `rgb(${hue.r},${hue.g},${hue.b})`);
    ctx.fillStyle = gradW;
    ctx.fillRect(sq.x, sq.y, sq.w, sq.h);
    const gradB = ctx.createLinearGradient(0, sq.y, 0, sq.y + sq.h);
    gradB.addColorStop(0, "rgba(0,0,0,0)");
    gradB.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = gradB;
    ctx.fillRect(sq.x, sq.y, sq.w, sq.h);
    // sv marker
    ctx.beginPath();
    ctx.arc(sq.x + wheelState.s * sq.w, sq.y + (1 - wheelState.v) * sq.h, 7, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 1; ctx.stroke();
    // hue marker
    const a = wheelState.h * Math.PI / 180;
    const rr = R - ringW / 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, ringW * .38, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1; ctx.stroke();
  }

  let wheelDrag = null;
  function wheelPoint(e) {
    const r = wheel.getBoundingClientRect();
    const scale = wheel.width / r.width;
    return { x: (e.clientX - r.left) * scale, y: (e.clientY - r.top) * scale };
  }
  wheel.addEventListener("pointerdown", (e) => {
    const p = wheelPoint(e);
    const R = wheel.width / 2, ringW = wheel.width * .12;
    const d = Math.hypot(p.x - R, p.y - R);
    wheelDrag = d > R - ringW - 4 ? "ring" : "sv";
    wheel.setPointerCapture(e.pointerId);
    handleWheel(p);
  });
  wheel.addEventListener("pointermove", (e) => { if (wheelDrag) handleWheel(wheelPoint(e)); });
  wheel.addEventListener("pointerup", () => { if (wheelDrag) { wheelDrag = null; pushRecent(S.color); } });
  wheel.addEventListener("pointercancel", () => { wheelDrag = null; });
  function handleWheel(p) {
    const R = wheel.width / 2, ringW = wheel.width * .12;
    if (wheelDrag === "ring") {
      let a = Math.atan2(p.y - R, p.x - R) * 180 / Math.PI;
      if (a < 0) a += 360;
      wheelState.h = a;
    } else {
      const sq = svRect();
      wheelState.s = U.clamp((p.x - sq.x) / sq.w, 0, 1);
      wheelState.v = U.clamp(1 - (p.y - sq.y) / sq.h, 0, 1);
    }
    const c = U.hsvToRgb(wheelState.h, wheelState.s, wheelState.v);
    const hex = U.rgbToHex(c.r, c.g, c.b);
    S.color = hex;
    $("#colour-swatch").style.background = hex;
    $("#in-hex").value = hex.toUpperCase();
    $("#in-r").value = c.r; $("#in-g").value = c.g; $("#in-b").value = c.b;
    $("#out-r").textContent = c.r; $("#out-g").textContent = c.g; $("#out-b").textContent = c.b;
    setRangeFill($("#in-r")); setRangeFill($("#in-g")); setRangeFill($("#in-b"));
    drawWheel();
    renderHarmony(hex);
  }

  function renderHarmony(hex) {
    const rgb = U.hexToRgb(hex);
    const hsv = U.rgbToHsv(rgb.r, rgb.g, rgb.b);
    const wrap = $("#harmony-swatches");
    wrap.innerHTML = "";
    const sets = [0, 180, -30, 30, 120, -120, 60, -60];
    const sat = Math.max(.62, hsv.s), val = Math.max(.68, hsv.v);
    sets.forEach((d) => {
      const c = U.hsvToRgb(hsv.h + d, sat, val);
      const sw = U.el("button", "sw");
      sw.style.background = U.rgbToHex(c.r, c.g, c.b);
      sw.onclick = () => setColour(U.rgbToHex(c.r, c.g, c.b), true);
      wrap.appendChild(sw);
    });
  }
  function renderPalette() {
    const wrap = $("#palette-swatches");
    wrap.innerHTML = "";
    (ANS.settings.data.palette || []).forEach((hex) => {
      const sw = U.el("button", "sw");
      sw.style.background = hex;
      sw.onclick = () => setColour(hex, true);
      wrap.appendChild(sw);
    });
  }
  function renderRecent() {
    const wrap = $("#recent-swatches");
    wrap.innerHTML = "";
    (ANS.settings.data.recentColours || []).forEach((hex) => {
      const sw = U.el("button", "sw");
      sw.style.background = hex;
      sw.onclick = () => setColour(hex, false);
      wrap.appendChild(sw);
    });
  }

  /* ---------------- range fill ---------------- */
  function setRangeFill(input) {
    if (!input) return;
    const min = parseFloat(input.min || 0), max = parseFloat(input.max || 100);
    const p = ((parseFloat(input.value) - min) / (max - min)) * 100;
    input.style.setProperty("--p", p + "%");
  }

  /* ---------------- brush state ---------------- */
  function currentBrush() {
    if (S.tool === "eraser") {
      return {
        id: "eraser", mask: "soft", hardness: U.clamp(S.hardness / 100, 0, 1),
        spacing: .06, flow: 1, sizeMul: 1, blend: "source-over",
        pressureSize: S.psize / 100, pressureFlow: S.pflow / 100
      };
    }
    const base = ANS.brushes.get(S.brushId);
    return Object.assign({}, base, { hardness: base.mask === "soft" || base.mask === "glow" ? U.clamp(S.hardness / 100, 0, 1) : base.hardness });
  }
  function applyBrushDefaults(b) {
    if (!b) return;
    S.spacing = Math.round(U.clamp(b.spacing || .1, .01, .6) * 100);
    S.scatter = Math.round(U.clamp(b.scatter || 0, 0, 1) * 100);
    S.psize = Math.round(U.clamp(b.pressureSize == null ? .8 : b.pressureSize, 0, 1) * 100);
    S.pflow = Math.round(U.clamp(b.pressureFlow == null ? .3 : b.pressureFlow, 0, 1) * 100);
    if (b.mask === "soft" || b.mask === "glow") S.hardness = Math.round(U.clamp(b.hardness, 0, 1) * 100);
    syncSliders();
  }
  function strokeOptions() {
    return {
      opacity: S.opacity / 100,
      flow: S.flow / 100,
      spacing: U.clamp(S.spacing / 100, .01, .6),
      scatter: S.scatter / 100,
      pressureSize: S.psize / 100,
      pressureFlow: S.pflow / 100,
      smoothing: S.smoothing / 100,
      erase: S.tool === "eraser"
    };
  }

  /* ---------------- tools ---------------- */
  const TOOLS = [
    { id: "brush", key: "tool.brush", icon: '<path d="M15.5 3.5l5 5-9 9-5-5 9-9Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M6.5 12.5L4 20l7.5-2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' },
    { id: "eraser", key: "tool.eraser", icon: '<path d="M9 20h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14.5 4.5l5 5-8.5 8.5H6l-1.5-1.5L14.5 4.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' },
    { id: "fill", key: "tool.fill", icon: '<path d="M5 13l7-7 7 7-7 7-7-7Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M19 15c1.5 2 2 2.8 2 3.8a2 2 0 0 1-4 0c0-1 .5-1.8 2-3.8Z" fill="currentColor"/>' },
    { id: "eyedropper", key: "tool.eyedropper", icon: '<path d="M4 20l2.5-.5L19 7a2.5 2.5 0 0 0-3.5-3.5L3 16l-1 5 2-1Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' },
    { id: "gradient", key: "tool.gradient", icon: '<rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 17l12-10" stroke="currentColor" stroke-width="1.7"/>' },
    { id: "shape", key: "tool.shape", icon: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="15.5" cy="15.5" r="5" fill="none" stroke="currentColor" stroke-width="1.7"/>' },
    { id: "line", key: "tool.line", icon: '<path d="M4 20L20 4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    { id: "text", key: "tool.text", icon: '<path d="M5 6h14M12 6v13" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    { id: "select", key: "tool.select", icon: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3"/>' },
    { id: "transform", key: "tool.transform", icon: '<path d="M12 3v18M3 12h18" stroke="currentColor" stroke-width="1.6"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' },
    { id: "pan", key: "tool.pan", icon: '<path d="M12 3v18M3 12h18" stroke="currentColor" stroke-width="1.5" opacity=".45"/><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' }
  ];

  function buildRail() {
    const rail = $("#rail");
    rail.innerHTML = "";
    TOOLS.forEach((t) => {
      const b = U.el("button", "tool-btn" + (t.id === S.tool ? " active" : ""));
      b.dataset.tool = t.id;
      b.innerHTML = `<svg viewBox="0 0 24 24">${t.icon}</svg>`;
      b.title = I18N.t(t.key);
      b.onclick = () => setTool(t.id);
      rail.appendChild(b);
    });
  }
  function setTool(id) {
    S.tool = id;
    U.$$("#rail .tool-btn").forEach((b) => b.classList.toggle("active", b.dataset.tool === id));
    const hint = $("#tool-hint");
    hint.textContent = I18N.t("hint." + id);
    hint.classList.add("show");
    clearTimeout(setTool._t);
    setTool._t = setTimeout(() => hint.classList.remove("show"), 3200);
    if (id === "brush" || id === "eraser") {
      if (id === "eraser" && S.size < 20) S.size = 40;
      $("#sld-size").value = S.size;
      $("#out-size").textContent = Math.round(S.size);
      setRangeFill($("#sld-size"));
    }
    // tool options live behind the dock options button, so the canvas is never covered by surprise
    const hasOpts = id === "select" || id === "shape" || id === "line" || id === "fill" || id === "gradient" || id === "transform";
    const optsBtn = $("#btn-open-opts");
    if (optsBtn) optsBtn.classList.toggle("has-opts", hasOpts);
    requestRender();
  }

  /* ---------------- pointer input ---------------- */
  const pointers = new Map();
  let mode = null;
  let p0 = null, lastScreen = null, pinch = null;
  let shapePrev = null, gradPrev = null, selectPrev = null, movePrev = null;

  function localPt(e) {
    const r = view.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function pressureOf(e, speed) {
    if (!ANS.settings.data.pressure) return .5;
    if (e.pointerType === "pen") return e.pressure > 0 ? e.pressure : .5;
    if (e.pointerType === "touch") return U.clamp(.72 - (speed || 0) / 3200, .28, .8);
    return .55;
  }

  let lastPenTs = 0;
  view.addEventListener("pointerdown", (e) => {
    if (!S.doc) return;
    if (e.pointerType === "pen") lastPenTs = Date.now();
    if (e.pointerType === "touch" && ANS.settings.data.palm && Date.now() - lastPenTs < 1600) {
      return; // palm rejection: ignore touches while the stylus is in use
    }
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, localPt(e));
    if (pointers.size === 2) {
      startPinch();
      return;
    }
    if (pointers.size > 2) return;
    const doc = S.doc;
    const r = stageRect();
    const sp = localPt(e);
    const dp = doc.view.toDoc(sp, doc, r.width, r.height);
    p0 = dp; lastScreen = sp;
    const layer = doc.active;
    const locked = !layer || layer.locked || layer.type === "guide";

    if (S.tool === "pan") { mode = "pan"; return; }
    if (S.tool === "brush" || S.tool === "eraser") {
      if (locked) { U.toast(I18N.t("toast.locked")); return; }
      const brush = currentBrush();
      const st = doc.brushState(brush, S.size, S.color, strokeOptions());
      if (!doc.beginStroke({ x: dp.x, y: dp.y, p: pressureOf(e, 0) }, st)) { U.toast(I18N.t("toast.locked")); return; }
      mode = "draw";
      requestRender();
      return;
    }
    if (S.tool === "fill") {
      if (locked) { U.toast(I18N.t("toast.locked")); return; }
      const n = P.floodFill(doc, dp.x, dp.y, S.color, { tolerance: S.fillTolerance, expand: S.fillExpand });
      U.toast(n ? I18N.t("toast.fillDone") : I18N.t("toast.fillNone"));
      requestRender();
      return;
    }
    if (S.tool === "eyedropper") {
      const hex = P.pickColour(doc, dp.x, dp.y);
      if (hex) { setColour(hex, true); U.toast(hex.toUpperCase()); }
      return;
    }
    if (S.tool === "gradient") {
      if (locked) { U.toast(I18N.t("toast.locked")); return; }
      mode = "gradient";
      gradPrev = { p0: dp };
      return;
    }
    if (S.tool === "shape" || S.tool === "line") {
      if (locked) { U.toast(I18N.t("toast.locked")); return; }
      mode = "shape";
      shapePrev = { p0: dp };
      return;
    }
    if (S.tool === "text") {
      mode = "text";
      return;
    }
    if (S.tool === "select") {
      mode = "select";
      selectPrev = { p0: dp, pts: [dp], kind: S.selectMode };
      return;
    }
    if (S.tool === "transform") {
      if (locked) { U.toast(I18N.t("toast.locked")); return; }
      mode = "move";
      movePrev = { start: dp, dx: 0, dy: 0, layerId: layer.id };
      return;
    }
  }, { passive: false });

  view.addEventListener("pointermove", (e) => {
    if (!S.doc) return;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, localPt(e));
    if (pinch) { handlePinch(); return; }
    if (!mode) return;
    const doc = S.doc;
    const r = stageRect();
    const sp = localPt(e);
    const dp = doc.view.toDoc(sp, doc, r.width, r.height);

    if (mode === "pan") {
      doc.view.x += sp.x - lastScreen.x;
      doc.view.y += sp.y - lastScreen.y;
      lastScreen = sp;
      requestRender();
      return;
    }
    if (mode === "draw") {
      const speed = lastScreen ? U.dist(sp.x, sp.y, lastScreen.x, lastScreen.y) * 60 : 0;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      if (evs && evs.length) {
        evs.forEach((ev) => {
          const s2 = { x: ev.clientX - r.left, y: ev.clientY - r.top };
          const d2 = doc.view.toDoc(s2, doc, r.width, r.height);
          doc.extendStroke({ x: d2.x, y: d2.y, p: pressureOf(ev, speed) });
        });
        const last = evs[evs.length - 1];
        lastScreen = { x: last.clientX - r.left, y: last.clientY - r.top };
      } else {
        doc.extendStroke({ x: dp.x, y: dp.y, p: pressureOf(e, speed) });
        lastScreen = sp;
      }
      requestRender();
      return;
    }
    if (mode === "shape") {
      const lc = doc.liveCtx;
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.clearRect(0, 0, doc.width, doc.height);
      let p1 = dp;
      if (S.tool === "line" && e.shiftKey) {
        const ang = Math.atan2(dp.y - p0.y, dp.x - p0.x);
        const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
        const len = U.dist(p0.x, p0.y, dp.x, dp.y);
        p1 = { x: p0.x + Math.cos(snapped) * len, y: p0.y + Math.sin(snapped) * len };
      }
      shapePrev.p1 = p1;
      P.drawShape(lc, S.tool === "line" ? "line" : S.shape, p0, p1, {
        color: S.color, strokeWidth: S.shapeStroke * (S.size / 14), fill: S.shapeFill
      });
      S.livePreview = true;
      requestRender();
      return;
    }
    if (mode === "gradient") {
      const lc = doc.liveCtx;
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.clearRect(0, 0, doc.width, doc.height);
      const g = S.gradientRadial
        ? lc.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, Math.max(1, U.dist(p0.x, p0.y, dp.x, dp.y)))
        : lc.createLinearGradient(p0.x, p0.y, dp.x, dp.y);
      g.addColorStop(0, S.color);
      g.addColorStop(1, S.color2);
      lc.fillStyle = g;
      if (doc.selection) { lc.save(); lc.clip(doc.selection.path); lc.fillRect(0, 0, doc.width, doc.height); lc.restore(); }
      else lc.fillRect(0, 0, doc.width, doc.height);
      gradPrev.p1 = dp;
      S.livePreview = true;
      requestRender();
      return;
    }
    if (mode === "select") {
      if (selectPrev.kind === "lasso") {
        selectPrev.pts.push(dp);
        P.makeSelection(doc, "lasso", selectPrev.p0, dp, selectPrev.pts);
      } else {
        P.makeSelection(doc, selectPrev.kind, selectPrev.p0, dp);
      }
      requestRender();
      return;
    }
    if (mode === "move") {
      movePrev.dx = dp.x - movePrev.start.x;
      movePrev.dy = dp.y - movePrev.start.y;
      S.dragOffset = { layerId: movePrev.layerId, dx: movePrev.dx, dy: movePrev.dy };
      requestRender();
      return;
    }
  }, { passive: false });

  function endPointer(e) {
    if (pointers.has(e.pointerId)) pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    const doc = S.doc;
    if (!doc || !mode) { mode = null; return; }
    if (mode === "draw") {
      const changed = doc.endStroke();
      if (changed) pushRecent(S.color);
      requestRender();
    } else if (mode === "shape") {
      S.livePreview = false;
      if (shapePrev && shapePrev.p1) {
        const a = shapePrev.p0, b = shapePrev.p1;
        const pad = S.shapeStroke * (S.size / 14) + 6;
        P.commitLive(doc, {
          x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - pad,
          w: Math.abs(b.x - a.x) + pad * 2, h: Math.abs(b.y - a.y) + pad * 2
        });
      }
      doc.liveCtx.clearRect(0, 0, doc.width, doc.height);
      requestRender();
    } else if (mode === "gradient") {
      S.livePreview = false;
      if (gradPrev && gradPrev.p1) {
        P.commitLive(doc, { x: 0, y: 0, w: doc.width, h: doc.height });
      }
      doc.liveCtx.clearRect(0, 0, doc.width, doc.height);
      requestRender();
    } else if (mode === "select") {
      if (doc.selection) U.toast(I18N.t("toast.selectMade"));
      requestRender();
    } else if (mode === "move") {
      S.dragOffset = null;
      if (movePrev && (Math.abs(movePrev.dx) > .5 || Math.abs(movePrev.dy) > .5)) {
        doc.translateLayer(Math.round(movePrev.dx), Math.round(movePrev.dy), movePrev.layerId);
      }
      requestRender();
    } else if (mode === "text") {
      ANS.panels.textDialog(p0);
    }
    mode = null;
    shapePrev = gradPrev = selectPrev = movePrev = null;
  }
  view.addEventListener("pointerup", endPointer);
  view.addEventListener("pointercancel", (e) => {
    pointers.delete(e.pointerId);
    if (S.doc && S.doc.stroke) S.doc.cancelStroke();
    S.livePreview = false;
    pinch = null;
    mode = null;
    requestRender();
  });

  function startPinch() {
    const doc = S.doc;
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    pinch = {
      dist: Math.max(1, U.dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y)),
      ang: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x),
      mid,
      view: { x: doc.view.x, y: doc.view.y, scale: doc.view.scale, rot: doc.view.rot }
    };
    if (doc.stroke) doc.cancelStroke();
    mode = null;
  }
  function handlePinch() {
    const doc = S.doc;
    if (!doc || !pinch || pointers.size < 2) return;
    const pts = Array.from(pointers.values());
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const dist = Math.max(1, U.dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y));
    const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    const r = stageRect();
    const v = doc.view;
    const saved = { x: v.x, y: v.y, scale: v.scale, rot: v.rot };
    // doc point under the original midpoint
    v.x = pinch.view.x; v.y = pinch.view.y; v.scale = pinch.view.scale; v.rot = pinch.view.rot;
    const anchor = v.toDoc(pinch.mid, doc, r.width, r.height);
    v.scale = U.clamp(pinch.view.scale * (dist / pinch.dist), .04, 24);
    v.rot = pinch.view.rot + (ang - pinch.ang);
    v.x = 0; v.y = 0;
    const now = v.toScreen(anchor, doc, r.width, r.height);
    v.x = mid.x - now.x;
    v.y = mid.y - now.y;
    requestRender();
  }

  stage.addEventListener("wheel", (e) => {
    if (!S.doc) return;
    e.preventDefault();
    const doc = S.doc;
    const r = stageRect();
    const sp = { x: e.clientX - r.left, y: e.clientY - r.top };
    const factor = Math.exp(-e.deltaY * 0.0018);
    doc.view.zoomAt(sp, factor, doc, r.width, r.height);
    requestRender();
  }, { passive: false });

  // keyboard shortcuts (desktop / tablet with keyboard)
  window.addEventListener("keydown", (e) => {
    if (!S.doc || $("#studio").classList.contains("hidden")) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); doRedo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); ANS.panels.saveNow(); return; }
    const map = { b: "brush", e: "eraser", g: "fill", i: "eyedropper", t: "text", v: "transform", h: "pan", l: "line", u: "shape", m: "select" };
    if (map[k]) { setTool(map[k]); return; }
    if (k === "[") { S.size = Math.max(1, S.size - 2); syncSliders(); }
    if (k === "]") { S.size = Math.min(300, S.size + 2); syncSliders(); }
    if (k === "escape") { ANS.panels.closeAll(); }
  });

  /* ---------------- undo / redo ---------------- */
  function doUndo() {
    if (!S.doc) return;
    if (S.doc.doUndo()) { refreshLayers(); requestRender(); U.toast(I18N.t("toast.undone"), 900); }
    else U.toast(I18N.t("toast.maxUndo"), 900);
  }
  function doRedo() {
    if (!S.doc) return;
    if (S.doc.doRedo()) { refreshLayers(); requestRender(); U.toast(I18N.t("toast.redone"), 900); }
    else U.toast(I18N.t("toast.maxRedo"), 900);
  }

  /* ---------------- sliders & dock ---------------- */
  function syncSliders() {
    const set = (id, val, out) => {
      const el = $(id); if (!el) return;
      el.value = val;
      const o = $(out); if (o) o.textContent = Math.round(val);
      setRangeFill(el);
    };
    set("#sld-size", S.size, "#out-size");
    set("#sld-opacity", S.opacity, "#out-opacity");
    set("#sld-hardness", S.hardness, "#out-hardness");
    set("#sld-flow", S.flow, "#out-flow");
    set("#sld-spacing", S.spacing, "#out-spacing");
    set("#sld-scatter", S.scatter, "#out-scatter");
    set("#sld-psize", S.psize, "#out-psize");
    set("#sld-pflow", S.pflow, "#out-pflow");
    set("#sld-smooth", S.smoothing, "#out-smooth");
  }
  function bindSlider(id, key, out, after) {
    const el = $(id);
    if (!el) return;
    const h = () => {
      S[key] = parseFloat(el.value);
      const o = $(out); if (o) o.textContent = Math.round(S[key]);
      setRangeFill(el);
      if (after) after();
    };
    el.addEventListener("input", h);
    setRangeFill(el);
  }

  /* ---------------- layers panel ---------------- */
  function refreshLayers() {
    const doc = S.doc;
    if (!doc) return;
    const list = $("#layer-list");
    list.innerHTML = "";
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i];
      const row = U.el("div", "layer-row" + (l.id === doc.activeId ? " active" : ""));
      row.dataset.id = l.id;
      row.dataset.index = i;
      const handle = U.el("div", "drag-handle", "≡");
      const thumbWrap = U.el("div", "lthumb");
      const tc = U.canvas(84, 84);
      if (l.thumbDirty || !l.thumb) { l.thumb = doc.layerThumb(l, 84); l.thumbDirty = false; }
      const timg = new Image();
      timg.src = l.thumb;
      timg.style.width = "100%"; timg.style.height = "100%"; timg.style.objectFit = "cover";
      thumbWrap.appendChild(timg);
      const meta = U.el("div", "lmeta");
      meta.innerHTML = `<div class="lname"></div><div class="lsub"></div>`;
      meta.querySelector(".lname").textContent = l.name;
      meta.querySelector(".lsub").textContent = Math.round(l.opacity * 100) + "% · " + blendLabel(l.blend) + (l.type === "ref" ? " · " + I18N.t("layer.reference") : "");
      const act = U.el("div", "lact");
      const eye = U.el("button", l.visible ? "on" : "");
      eye.innerHTML = l.visible
        ? '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M3 4l18 16" stroke="currentColor" stroke-width="1.7"/><path d="M2 12s3.6-6.5 10-6.5c2 0 3.7.6 5.1 1.5M22 12s-3.6 6.5-10 6.5c-1.6 0-3-.4-4.2-1" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
      eye.title = "visibility";
      eye.onclick = (ev) => { ev.stopPropagation(); doc.setLayerProp(l.id, "visible", !l.visible); refreshLayers(); requestRender(); };
      const lock = U.el("button", l.locked ? "on" : "");
      lock.innerHTML = l.locked
        ? '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>'
        : '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 6.6-1.6" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
      lock.title = "lock";
      lock.onclick = (ev) => { ev.stopPropagation(); doc.setLayerProp(l.id, "locked", !l.locked); refreshLayers(); };
      act.appendChild(eye); act.appendChild(lock);
      row.appendChild(handle); row.appendChild(thumbWrap); row.appendChild(meta); row.appendChild(act);
      row.onclick = () => { doc.activeId = l.id; refreshLayers(); syncLayerProps(); requestRender(); };
      // drag reorder
      handle.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const startY = ev.clientY;
        row.classList.add("dragging");
        let dragStartY = startY, startBase = startY;
        const mv = (me) => {
          const step = row.offsetHeight + 6;
          const shift = Math.round((me.clientY - startBase) / step);
          if (shift !== 0) {
            const from = doc.layers.findIndex((x) => x.id === l.id);
            const to = U.clamp(from + shift, 0, doc.layers.length - 1);
            if (to !== from) {
              doc.moveLayer(from, to);
              startBase = me.clientY;
              refreshLayers();
              const nr = U.$(`#layer-list .layer-row[data-id="${l.id}"]`);
              if (nr) nr.classList.add("dragging");
            }
          }
        };
        const up = () => {
          window.removeEventListener("pointermove", mv);
          window.removeEventListener("pointerup", up);
          refreshLayers(); requestRender();
        };
        window.addEventListener("pointermove", mv);
        window.addEventListener("pointerup", up);
      });
      list.appendChild(row);
    }
    $("#layer-count").textContent = doc.layers.length;
    syncLayerProps();
  }
  function blendLabel(b) {
    const map = {
      "source-over": "blend.normal", multiply: "blend.multiply", screen: "blend.screen", overlay: "blend.overlay",
      darken: "blend.darken", lighten: "blend.lighten", "color-dodge": "blend.dodge", "color-burn": "blend.burn",
      "hard-light": "blend.hard", "soft-light": "blend.soft", difference: "blend.diff", hue: "blend.hue",
      saturation: "blend.sat", color: "blend.color", luminosity: "blend.lum"
    };
    return I18N.t(map[b] || "blend.normal");
  }
  function syncLayerProps() {
    const doc = S.doc;
    if (!doc) return;
    const l = doc.active;
    if (!l) return;
    $("#sld-layer-opacity").value = Math.round(l.opacity * 100);
    $("#out-layer-opacity").textContent = Math.round(l.opacity * 100);
    setRangeFill($("#sld-layer-opacity"));
    $("#sel-blend").value = l.blend || "source-over";
    const al = $("#btn-alpha-lock");
    al.classList.toggle("primary", !!l.alphaLock);
    al.textContent = l.alphaLock ? I18N.t("studio.alphaLockOn") : I18N.t("studio.alphaLock");
  }

  /* ---------------- brush panel ---------------- */
  function buildBrushGrid() {
    const grid = $("#brush-grid");
    grid.innerHTML = "";
    const custom = ANS.settings.data.customBrushes || [];
    const all = ANS.brushes.list.concat(custom.map((c) => Object.assign({}, c, { custom: true })));
    all.forEach((b) => {
      const card = U.el("button", "brush-card" + (b.id === S.brushId ? " active" : ""));
      card.dataset.id = b.id;
      const c = U.canvas(140, 68);
      ANS.brushes.preview(b, c, "#e9e9f2");
      card.appendChild(c);
      const name = U.el("span", "bn");
      name.textContent = b.custom ? b.name : I18N.t(b.nameKey);
      card.appendChild(name);
      card.onclick = () => {
        S.brushId = b.id;
        S.tool = "brush";
        applyBrushDefaults(b);
        U.$$("#brush-grid .brush-card").forEach((x) => x.classList.toggle("active", x.dataset.id === b.id));
        U.$$("#rail .tool-btn").forEach((x) => x.classList.toggle("active", x.dataset.tool === "brush"));
        ANS.panels.close("brush");
        U.toast(name.textContent, 1100);
      };
      grid.appendChild(card);
    });
  }

  /* ---------------- init ---------------- */
  function initStudio() {
    buildRail();
    buildBrushGrid();
    syncSliders();
    setColour(S.color, false);
    applyBrushDefaults(ANS.brushes.get(S.brushId));
    renderPalette();
    renderRecent();

    bindSlider("#sld-size", "size");
    bindSlider("#sld-opacity", "opacity");
    bindSlider("#sld-hardness", "hardness");
    bindSlider("#sld-flow", "flow");
    bindSlider("#sld-spacing", "spacing");
    bindSlider("#sld-scatter", "scatter");
    bindSlider("#sld-psize", "psize");
    bindSlider("#sld-pflow", "pflow");
    bindSlider("#sld-smooth", "smoothing");

    $("#in-hex").addEventListener("change", () => {
      const v = $("#in-hex").value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(v)) setColour(v.startsWith("#") ? v : "#" + v, true);
      else $("#in-hex").value = S.color.toUpperCase();
    });
    ["r", "g", "b"].forEach((ch) => {
      $("#in-" + ch).addEventListener("input", () => {
        const rgb = { r: +$("#in-r").value, g: +$("#in-g").value, b: +$("#in-b").value };
        setColour(U.rgbToHex(rgb.r, rgb.g, rgb.b), false);
      });
    });
    $("#btn-pick-colour").onclick = () => { setTool("eyedropper"); ANS.panels.close("colour"); };
    $("#btn-save-palette").onclick = () => {
      const p = ANS.settings.data.palette || [];
      if (!p.includes(S.color)) p.push(S.color);
      ANS.settings.data.palette = p.slice(-24);
      ANS.settings.save();
      renderPalette();
      U.toast(I18N.t("toast.paletteSaved"), 1200);
    };
    $("#colour-chip").onclick = () => ANS.panels.open("colour");
    $("#btn-open-brushes").onclick = () => ANS.panels.open("brush");
    $("#btn-open-effects").onclick = () => ANS.panels.open("effects");
    $("#btn-layers").onclick = () => ANS.panels.open("layers");
    $("#btn-export").onclick = () => ANS.panels.open("export");
    $("#btn-undo").onclick = doUndo;
    $("#btn-redo").onclick = doRedo;
    $("#btn-symmetry").onclick = () => {
      const order = ["off", "v", "h", "both"];
      const cur = S.doc ? S.doc.symmetry : "off";
      const next = order[(order.indexOf(cur) + 1) % order.length];
      if (S.doc) S.doc.symmetry = next;
      const keys = { off: "studio.symOff", v: "studio.symV", h: "studio.symH", both: "studio.symBoth" };
      $("#btn-symmetry").classList.toggle("active", next !== "off");
      $("#btn-symmetry").style.color = next === "off" ? "" : "var(--purple-2)";
      U.toast(I18N.t(keys[next]), 1200);
    };
    $("#btn-fullscreen").onclick = () => {
      const st = document.getElementById("studio");
      st.classList.toggle("chrome-hidden");
      const hidden = st.classList.contains("chrome-hidden");
      $("#btn-fullscreen").style.color = hidden ? "var(--purple-2)" : "";
      setTimeout(resizeView, 60);
    };
    $("#btn-rename").onclick = () => ANS.panels.renameDialog();
    $("#btn-home").onclick = () => ANS.panels.leaveStudio();
    $("#btn-rot-view").onclick = () => {
      if (!S.doc) return;
      S.doc.view.rot += Math.PI / 2;
      requestRender();
    };
    U.$$("[data-zoom]").forEach((b) => {
      b.onclick = () => {
        const doc = S.doc; if (!doc) return;
        const r = stageRect();
        const kind = b.dataset.zoom;
        if (kind === "fit") doc.view.fit(doc, r.width, r.height);
        else {
          const f = kind === "in" ? 1.25 : .8;
          doc.view.zoomAt({ x: r.width / 2, y: r.height / 2 }, f, doc, r.width, r.height);
        }
        requestRender();
      };
    });

    // layer controls
    $("#btn-add-layer").onclick = () => { S.doc.addLayer(); refreshLayers(); requestRender(); U.toast(I18N.t("toast.layerAdded"), 900); };
    $("#btn-dup-layer").onclick = () => { S.doc.duplicateLayer(); refreshLayers(); requestRender(); };
    $("#btn-merge-layer").onclick = () => {
      if (S.doc.mergeDown()) { refreshLayers(); requestRender(); U.toast(I18N.t("toast.merged"), 900); }
    };
    $("#btn-clear-layer").onclick = async () => {
      if (await U.confirm(I18N.t("dlg.clearLayer"), "", I18N.t("dlg.ok"))) {
        S.doc.clearLayer(); refreshLayers(); requestRender();
      }
    };
    $("#btn-del-layer").onclick = async () => {
      if (S.doc.layers.length <= 1) { U.toast(I18N.t("toast.needLayer")); return; }
      if (await U.confirm(I18N.t("dlg.deleteLayer"), "", I18N.t("dlg.delete"))) {
        S.doc.deleteLayer(); refreshLayers(); requestRender(); U.toast(I18N.t("toast.layerDeleted"), 900);
      }
    };
    $("#sld-layer-opacity").addEventListener("input", (e) => {
      const l = S.doc && S.doc.active;
      if (!l) return;
      l.opacity = parseFloat(e.target.value) / 100;
      $("#out-layer-opacity").textContent = e.target.value;
      setRangeFill(e.target);
      S.doc.changed(false);
      refreshLayers();
      requestRender();
    });
    $("#sel-blend").addEventListener("change", (e) => {
      const l = S.doc && S.doc.active;
      if (!l) return;
      l.blend = e.target.value;
      S.doc.changed(false);
      refreshLayers();
      requestRender();
    });
    $("#btn-alpha-lock").onclick = () => {
      const l = S.doc && S.doc.active;
      if (!l) return;
      l.alphaLock = !l.alphaLock;
      syncLayerProps();
      refreshLayers();
    };

    window.addEventListener("resize", () => {
      resizeView();
      if (S.doc && S.doc.view.fitted) {
        const r = stageRect();
        if (r.width > 10) { S.doc.view.fit(S.doc, r.width, r.height); requestRender(); }
      }
    });
    window.addEventListener("orientationchange", () => setTimeout(resizeView, 250));
    resizeView();
  }

  ANS.ui = {
    S, initStudio, render, requestRender, resizeView, refreshLayers, syncLayerProps,
    setColour, setTool, buildBrushGrid, renderPalette, renderRecent, doUndo, doRedo,
    syncSliders, stageRect, currentBrush, strokeOptions, applyBrushDefaults, setRangeFill, wheelState, drawWheel,
    openDoc(doc) {
      S.doc = doc;
      doc.onChange = () => {
        ANS.panels.markDirty();
        if (ANS.settings.data.autosave) ANS.panels.scheduleSave();
        refreshLayers();
      };
      $("#doc-name").textContent = doc.name;
      const r = stageRect();
      if (r.width > 10 && r.height > 10) doc.view.fit(doc, r.width, r.height);
      refreshLayers();
      resizeView();
      requestRender();
      ANS.panels.markSaved();
    }
  };
})();
