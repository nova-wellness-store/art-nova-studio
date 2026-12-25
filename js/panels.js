/* ============ ART NOVA STUDIO — panels, dialogs, projects ============ */
(function () {
  const ANS = window.ANS, U = ANS.util, P = ANS.paint;
  const $ = U.$;

  const scrim = $("#scrim");
  let openName = null;
  let dirty = false;

  /* ---------------- sheet infrastructure ---------------- */
  function sheetEl(name) {
    let el = document.querySelector(`[data-sheet="${name}"]`);
    return el;
  }
  function open(name) {
    if (name === "toolopts") ensureToolOpts();
    const el = sheetEl(name);
    if (!el) return;
    if (openName && openName !== name) close(openName, true);
    el.classList.add("open");
    scrim.classList.add("show");
    openName = name;
    if (name === "layers") ANS.ui.refreshLayers();
    if (name === "brush") ANS.ui.buildBrushGrid();
    if (name === "colour") ANS.ui.drawWheel();
    if (name === "toolopts") buildToolOpts();
    if (name === "export") updateExportInfo();
  }
  function close(name, silent) {
    const n = name || openName;
    if (!n) return;
    const el = sheetEl(n);
    if (el) el.classList.remove("open");
    if (!silent) { scrim.classList.remove("show"); openName = null; }
  }
  function closeAll() {
    U.$$(".sheet.open").forEach((s) => s.classList.remove("open"));
    scrim.classList.remove("show");
    openName = null;
  }
  scrim.addEventListener("click", () => closeAll());
  U.$$("[data-close]").forEach((b) => (b.onclick = () => closeAll()));

  /* ---------------- save / autosave ---------------- */
  const markDirty = () => { dirty = true; };
  const markSaved = () => { dirty = false; setSavedDot("saved"); };
  function setSavedDot(state) {
    const dot = $("#saved-dot");
    if (!dot) return;
    dot.className = "saved-dot" + (state === "saving" ? " saving" : state === "error" ? " error" : "");
    dot.title = I18N.t(state === "saving" ? "studio.saving" : state === "error" ? "studio.saveErr" : "studio.saved");
  }

  async function saveProject(doc) {
    if (!doc) return false;
    try {
      setSavedDot("saving");
      const rec = doc.toRecord();
      await ANS.db.set("project:" + doc.id, rec);
      const list = (await ANS.db.get("projects")) || [];
      const thumb = doc.thumb(300);
      const item = { id: doc.id, name: doc.name, w: doc.width, h: doc.height, updatedAt: doc.updatedAt, thumb };
      const i = list.findIndex((x) => x.id === doc.id);
      if (i >= 0) list[i] = item; else list.unshift(item);
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      await ANS.db.set("projects", list.slice(0, 80));
      ANS.settings.data.lastProjectId = doc.id;
      ANS.settings.save();
      markSaved();
      return true;
    } catch (e) {
      setSavedDot("error");
      return false;
    }
  }

  const scheduleSave = U.debounce(() => { if (ANS.state.doc) saveProject(ANS.state.doc); }, 1400);
  const saveNow = async () => { if (ANS.state.doc) await saveProject(ANS.state.doc); };

  window.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });
  window.addEventListener("pagehide", () => { saveNow(); });

  /* ---------------- project open / list ---------------- */
  async function listProjects() {
    try { return (await ANS.db.get("projects")) || []; } catch (e) { return []; }
  }
  async function openProject(id) {
    const rec = await ANS.db.get("project:" + id);
    if (!rec) { U.toast(I18N.t("toast.empty")); return false; }
    const doc = ANS.Doc.fromRecord(rec);
    openDoc(doc);
    return true;
  }
  function openDoc(doc) {
    $("#home").classList.add("hidden");
    $("#studio").classList.remove("hidden");
    document.body.classList.add("in-studio");
    ANS.ui.openDoc(doc);
    const fitNow = () => {
      ANS.ui.resizeView();
      const r = ANS.ui.stageRect();
      if (r.width > 10 && r.height > 10) doc.view.fit(doc, r.width, r.height);
      ANS.ui.requestRender();
    };
    requestAnimationFrame(fitNow);
    setTimeout(fitNow, 260);
  }
  async function leaveStudio() {
    await saveNow();
    $("#studio").classList.add("hidden");
    $("#home").classList.remove("hidden");
    document.body.classList.remove("in-studio");
    if (ANS.main && ANS.main.refreshHome) ANS.main.refreshHome();
  }

  /* ---------------- dialogs ---------------- */
  function renameDialog() {
    const doc = ANS.state.doc;
    if (!doc) return;
    U.dialog({
      title: I18N.t("dlg.rename"),
      body: `<div class="field"><input type="text" id="dlg-name" value="${(doc.name || "").replace(/"/g, "&quot;")}"></div>`,
      actions: [
        { label: I18N.t("dlg.cancel"), value: false },
        {
          label: I18N.t("dlg.ok"), primary: true, value: true, onClick: (d) => {
            const v = d.querySelector("#dlg-name").value.trim();
            if (v) { doc.name = v; $("#doc-name").textContent = v; doc.changed(true); }
          }
        }
      ]
    });
  }

  const FONTS = [
    { id: "sans-serif", label: "Sans" },
    { id: "serif", label: "Serif" },
    { id: "monospace", label: "Mono" },
    { id: "'Noto Kufi Arabic','Cairo',sans-serif", label: "Kufi" },
    { id: "'Amiri','Times New Roman',serif", label: "Naskh" }
  ];

  function textDialog(pt) {
    const doc = ANS.state.doc;
    if (!doc) return;
    const size = Math.round(doc.width / 9);
    U.dialog({
      title: I18N.t("dlg.textTitle"),
      body: `
        <div class="field"><label class="fl">${I18N.t("dlg.textPlaceholder")}</label>
          <textarea id="dlg-text" rows="3" placeholder="${I18N.t("dlg.textPlaceholder")}"></textarea></div>
        <div class="field"><label class="fl">${I18N.t("dlg.font")}</label>
          <select id="dlg-font">${FONTS.map((f) => `<option value="${f.id}">${f.label}</option>`).join("")}</select></div>
        <div class="field"><label class="fl">${I18N.t("dlg.fontSize")}</label>
          <input type="number" id="dlg-size" value="${size}" min="8" max="800"></div>`,
      actions: [
        { label: I18N.t("dlg.cancel"), value: false },
        {
          label: I18N.t("dlg.addText"), primary: true, value: true, onClick: (d) => {
            const text = d.querySelector("#dlg-text").value;
            if (!text.trim()) return false;
            P.addTextLayer(doc, {
              text,
              font: d.querySelector("#dlg-font").value,
              size: parseInt(d.querySelector("#dlg-size").value, 10) || size,
              color: ANS.state.color,
              x: pt ? U.clamp(pt.x, 40, doc.width - 40) : doc.width / 2,
              y: pt ? U.clamp(pt.y, 40, doc.height - 40) : doc.height / 2,
              align: "center"
            });
            ANS.ui.refreshLayers();
            ANS.ui.requestRender();
            U.toast(I18N.t("toast.textAdded"));
          }
        }
      ]
    });
  }

  function resizeDialog() {
    const doc = ANS.state.doc;
    if (!doc) return;
    U.dialog({
      title: I18N.t("dlg.resize"),
      sub: I18N.t("dlg.resizeSub", { w: doc.width, h: doc.height }),
      body: `<div class="row-2"><div class="field"><label class="fl">${I18N.t("new.width")}</label>
        <input type="number" id="rs-w" value="${doc.width}" min="64" max="8000"></div>
        <div class="field"><label class="fl">${I18N.t("new.height")}</label>
        <input type="number" id="rs-h" value="${doc.height}" min="64" max="8000"></div></div>`,
      actions: [
        { label: I18N.t("dlg.cancel"), value: false },
        {
          label: I18N.t("dlg.ok"), primary: true, value: true, onClick: (d) => {
            const w = U.clamp(parseInt(d.querySelector("#rs-w").value, 10) || doc.width, 64, 8000);
            const h = U.clamp(parseInt(d.querySelector("#rs-h").value, 10) || doc.height, 64, 8000);
            doc.resize(w, h);
            ANS.ui.resizeView();
            ANS.ui.requestRender();
            U.toast(I18N.t("toast.resized"));
          }
        }
      ]
    });
  }

  function aboutDialog() {
    U.dialog({
      title: "ART NOVA STUDIO",
      sub: "Your Imagination. Your Art. Your World.",
      body: `<div class="stage-list">
        <div class="stage-item"><b>v1.0</b> — ${I18N.lang === "ar" ? "محرك رسم وطبقات وفرش وتلوين وتصدير، بيشتغل من غير نت ومتركّب على الشاشة الرئيسية." : "Drawing engine, layers, brushes, colour and export. Works offline and installs to your home screen."}</div>
        <div class="stage-item">${I18N.t("later.note")}</div>
      </div>`,
      actions: [{ label: I18N.t("dlg.ok"), primary: true, value: true }]
    });
  }

  /* ---------------- tool options sheet (built on demand) ---------------- */
  function ensureToolOpts() {
    let el = sheetEl("toolopts");
    if (el) return el;
    el = U.el("aside", "sheet");
    el.dataset.sheet = "toolopts";
    el.innerHTML = `<div class="sheet-head"><h3></h3><button class="icon-btn close" data-close>✕</button></div>
      <div class="sheet-body" id="toolopts-body"></div>`;
    el.querySelector("[data-close]").onclick = () => closeAll();
    $("#studio").appendChild(el);
    return el;
  }
  function buildToolOpts() {
    const el = ensureToolOpts();
    const S = ANS.state;
    const body = el.querySelector("#toolopts-body");
    const titles = { fill: "tool.fill", shape: "tool.shape", line: "tool.line", select: "tool.select", gradient: "tool.gradient", text: "tool.text", transform: "tool.transform", eraser: "tool.eraser", brush: "tool.brush", eyedropper: "tool.eyedropper", pan: "tool.pan" };
    el.querySelector("h3").textContent = I18N.t(titles[S.tool] || "tool.brush");
    let html = "";
    if (S.tool === "fill") {
      html = `<label class="slider-row"><span>${I18N.t("fill.tolerance")}</span><input id="to-tol" type="range" min="0" max="120" value="${S.fillTolerance}"><output id="to-tol-o">${S.fillTolerance}</output></label>
        <label class="slider-row"><span>${I18N.t("fill.expand")}</span><input id="to-exp" type="range" min="0" max="12" value="${S.fillExpand}"><output id="to-exp-o">${S.fillExpand}</output></label>
        <button class="btn ghost sm" id="to-fillall" style="margin-top:10px;width:100%">${I18N.t("fill.all")}</button>`;
    } else if (S.tool === "shape" || S.tool === "line") {
      const shapes = S.tool === "line" ? ["line"] : ["rect", "ellipse", "polygon"];
      html = `<div class="seg" id="to-shape">${shapes.map((s) => `<button class="seg-btn ${S.shape === s ? "active" : ""}" data-shape="${s}">${I18N.t("shape." + s)}</button>`).join("")}</div>
        <label class="slider-row"><span>${I18N.t("shape.stroke")}</span><input id="to-sw" type="range" min="1" max="40" value="${S.shapeStroke}"><output id="to-sw-o">${S.shapeStroke}</output></label>
        <label class="switch-row"><input id="to-fill" type="checkbox" ${S.shapeFill ? "checked" : ""}><span>${I18N.t("shape.fill")}</span></label>
        <label class="slider-row" id="to-sides-row"><span>${I18N.t("shape.sides")}</span><input id="to-sides" type="range" min="3" max="12" value="${S.shapeSides || 6}"><output id="to-sides-o">${S.shapeSides || 6}</output></label>`;
    } else if (S.tool === "select") {
      html = `<div class="seg" id="to-sel">${["rect", "ellipse", "lasso"].map((s) => `<button class="seg-btn ${S.selectMode === s ? "active" : ""}" data-sel="${s}">${I18N.t("select." + s)}</button>`).join("")}</div>
        <div class="row-2"><button class="btn ghost sm" id="to-sel-all">${I18N.t("select.all")}</button>
        <button class="btn ghost sm" id="to-sel-none">${I18N.t("select.none")}</button></div>`;
    } else if (S.tool === "gradient") {
      html = `<div class="seg" id="to-grad"><button class="seg-btn ${!S.gradientRadial ? "active" : ""}" data-grad="0">${I18N.t("gradient.linear")}</button>
        <button class="seg-btn ${S.gradientRadial ? "active" : ""}" data-grad="1">${I18N.t("gradient.radial")}</button></div>
        <div class="sub-head"><h4>${I18N.t("gradient.second")}</h4></div>
        <div class="swatches" id="to-grad-swatches"></div>`;
    } else if (S.tool === "transform") {
      html = `<div class="row-2"><button class="btn ghost sm" id="to-flip-h">${I18N.t("transform.flipH")}</button>
        <button class="btn ghost sm" id="to-flip-v">${I18N.t("transform.flipV")}</button></div>
        <div class="row-2"><button class="btn ghost sm" id="to-rot90">${I18N.t("transform.rot90")}</button></div>`;
    } else if (S.tool === "text") {
      html = `<p class="hint">${I18N.t("hint.text")}</p>`;
    } else {
      html = `<p class="hint">${I18N.t("hint." + S.tool)}</p>`;
    }
    body.innerHTML = html;
    const S2 = ANS.state;

    if (S.tool === "fill") {
      const tol = body.querySelector("#to-tol"), exp = body.querySelector("#to-exp");
      tol.oninput = () => { S2.fillTolerance = +tol.value; body.querySelector("#to-tol-o").textContent = tol.value; ANS.ui.setRangeFill(tol); };
      exp.oninput = () => { S2.fillExpand = +exp.value; body.querySelector("#to-exp-o").textContent = exp.value; ANS.ui.setRangeFill(exp); };
      body.querySelector("#to-fillall").onclick = () => {
        const doc = S2.doc, layer = doc.active;
        if (!layer || layer.locked) return U.toast(I18N.t("toast.locked"));
        const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
        layer.ctx.save();
        layer.ctx.globalCompositeOperation = "source-over";
        layer.ctx.fillStyle = S2.color;
        layer.ctx.fillRect(0, 0, doc.width, doc.height);
        layer.ctx.restore();
        const after = layer.ctx.getImageData(0, 0, doc.width, doc.height);
        layer.thumbDirty = true;
        doc.pushUndo(doc.pixelCmd(layer, { x: 0, y: 0, w: doc.width, h: doc.height }, before, after));
        doc.changed(false);
        ANS.ui.requestRender();
        U.toast(I18N.t("toast.fillDone"));
        closeAll();
      };
    }
    if (S.tool === "shape" || S.tool === "line") {
      body.querySelectorAll("[data-shape]").forEach((b) => {
        b.onclick = () => { S2.shape = b.dataset.shape; body.querySelectorAll("[data-shape]").forEach((x) => x.classList.toggle("active", x === b)); };
      });
      const sw = body.querySelector("#to-sw");
      if (sw) sw.oninput = () => { S2.shapeStroke = +sw.value; body.querySelector("#to-sw-o").textContent = sw.value; ANS.ui.setRangeFill(sw); };
      const fl = body.querySelector("#to-fill");
      if (fl) fl.onchange = () => { S2.shapeFill = fl.checked; };
      const sides = body.querySelector("#to-sides");
      if (sides) sides.oninput = () => { S2.shapeSides = +sides.value; body.querySelector("#to-sides-o").textContent = sides.value; ANS.ui.setRangeFill(sides); };
    }
    if (S.tool === "select") {
      body.querySelectorAll("[data-sel]").forEach((b) => {
        b.onclick = () => { S2.selectMode = b.dataset.sel; body.querySelectorAll("[data-sel]").forEach((x) => x.classList.toggle("active", x === b)); };
      });
      body.querySelector("#to-sel-all").onclick = () => {
        const doc = S2.doc;
        const path = new Path2D();
        path.rect(0, 0, doc.width, doc.height);
        doc.setSelection(path, { x: 0, y: 0, w: doc.width, h: doc.height });
        ANS.ui.requestRender();
        closeAll();
      };
      body.querySelector("#to-sel-none").onclick = () => {
        S2.doc.clearSelection(); ANS.ui.requestRender(); U.toast(I18N.t("toast.selectCleared"), 900); closeAll();
      };
    }
    if (S.tool === "gradient") {
      body.querySelectorAll("[data-grad]").forEach((b) => {
        b.onclick = () => {
          S2.gradientRadial = b.dataset.grad === "1";
          body.querySelectorAll("[data-grad]").forEach((x) => x.classList.toggle("active", x === b));
        };
      });
      const wrap = body.querySelector("#to-grad-swatches");
      (ANS.settings.data.recentColours || []).slice(0, 10).forEach((hex) => {
        const sw = U.el("button", "sw");
        sw.style.background = hex;
        sw.onclick = () => { S2.color2 = hex; U.toast(hex.toUpperCase(), 900); };
        wrap.appendChild(sw);
      });
    }
    if (S.tool === "transform") {
      body.querySelector("#to-flip-h").onclick = () => { S2.doc.flipLayer("h"); ANS.ui.refreshLayers(); ANS.ui.requestRender(); U.toast(I18N.t("toast.flipped"), 900); };
      body.querySelector("#to-flip-v").onclick = () => { S2.doc.flipLayer("v"); ANS.ui.refreshLayers(); ANS.ui.requestRender(); U.toast(I18N.t("toast.flipped"), 900); };
      body.querySelector("#to-rot90").onclick = () => {
        const doc = S2.doc, l = doc.active;
        if (!l) return;
        const before = l.ctx.getImageData(0, 0, doc.width, doc.height);
        const tmp = U.canvas(doc.width, doc.height);
        tmp.getContext("2d").drawImage(l.canvas, 0, 0);
        l.ctx.clearRect(0, 0, doc.width, doc.height);
        l.ctx.save();
        l.ctx.translate(doc.width / 2, doc.height / 2);
        l.ctx.rotate(Math.PI / 2);
        l.ctx.drawImage(tmp, -doc.width / 2, -doc.height / 2);
        l.ctx.restore();
        l.thumbDirty = true;
        const after = l.ctx.getImageData(0, 0, doc.width, doc.height);
        doc.pushUndo(doc.pixelCmd(l, { x: 0, y: 0, w: doc.width, h: doc.height }, before, after));
        doc.changed(false);
        ANS.ui.requestRender();
      };
    }
  }

  /* ---------------- effects ---------------- */
  const FX = [
    { id: "sketch", key: "fx.sketch" },
    { id: "edges", key: "fx.lineart" },
    { id: "cartoon", key: "fx.cartoon" },
    { id: "oil", key: "fx.oil" },
    { id: "watercolor", key: "fx.watercolor" },
    { id: "grayscale", key: "fx.grayscale" },
    { id: "invert", key: "fx.invert" },
    { id: "posterize", key: "fx.posterize" },
    { id: "sharpen", key: "fx.sharpen" }
  ];
  function buildFx() {
    const grid = $("#fx-grid");
    if (!grid) return;
    grid.innerHTML = "";
    FX.forEach((f) => {
      const b = U.el("button", "fx-card");
      b.textContent = I18N.t(f.key);
      b.onclick = () => {
        const doc = ANS.state.doc;
        if (!doc) return;
        const ok = P.applyFilter(doc, f.id, { levels: f.id === "posterize" ? 5 : undefined });
        if (ok) {
          ANS.ui.refreshLayers();
          ANS.ui.requestRender();
          U.toast(I18N.t("fx.applied"), 1600);
        } else U.toast(I18N.t("toast.locked"));
      };
      grid.appendChild(b);
    });
    ["brightness", "contrast", "saturation", "blur"].forEach((k) => {
      const el = $("#fx-" + k);
      if (!el) return;
      el.oninput = () => {
        $("#fx-" + k + "-o").textContent = el.value;
        ANS.ui.setRangeFill(el);
      };
    });
    const apply = $("#btn-fx-apply");
    if (apply) apply.onclick = () => {
      const doc = ANS.state.doc;
      if (!doc) return;
      const ok = P.applyFilter(doc, "adjust", {
        brightness: +$("#fx-brightness").value,
        contrast: +$("#fx-contrast").value,
        saturation: +$("#fx-saturation").value,
        blur: +$("#fx-blur").value
      });
      if (ok) { ANS.ui.refreshLayers(); ANS.ui.requestRender(); U.toast(I18N.t("fx.applied"), 1600); }
      else U.toast(I18N.t("toast.locked"));
    };
    const reset = $("#btn-fx-reset");
    if (reset) reset.onclick = () => {
      ["brightness", "contrast", "saturation", "blur"].forEach((k) => {
        const el = $("#fx-" + k);
        el.value = 0; $("#fx-" + k + "-o").textContent = "0"; ANS.ui.setRangeFill(el);
      });
    };
  }

  /* ---------------- export ---------------- */
  let expFmt = "png";
  function updateExportInfo() {
    const doc = ANS.state.doc;
    if (!doc) return;
    const scale = +$("#exp-scale").value / 100;
    const w = Math.round(doc.width * scale), h = Math.round(doc.height * scale);
    $("#exp-info").textContent = I18N.t("exp.size", { w, h, fmt: expFmt.toUpperCase() }) + " · " + I18N.t("exp.layersNote");
    $("#exp-scale-o").textContent = Math.round(scale * 100) + "%";
    $("#row-quality").style.display = expFmt === "png" ? "none" : "";
    $("#row-transparent").style.display = expFmt === "jpeg" ? "none" : "";
  }
  function wireExport() {
    U.$$("#export-format .seg-btn").forEach((b) => {
      b.onclick = () => {
        expFmt = b.dataset.fmt;
        U.$$("#export-format .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        updateExportInfo();
      };
    });
    $("#exp-scale").oninput = () => { ANS.ui.setRangeFill($("#exp-scale")); updateExportInfo(); };
    $("#exp-quality").oninput = () => {
      $("#exp-quality-o").textContent = $("#exp-quality").value;
      ANS.ui.setRangeFill($("#exp-quality"));
    };
    ANS.ui.setRangeFill($("#exp-scale"));
    ANS.ui.setRangeFill($("#exp-quality"));
    $("#btn-do-export").onclick = () => doExport(false);
    $("#btn-do-share").onclick = () => doExport(true);
  }
  function fileName(doc, fmt) {
    const base = (doc.name || "art-nova").replace(/[^\w\u0600-\u06FF\- ]+/g, "").trim().replace(/\s+/g, "-") || "art-nova";
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    return `${base}-${stamp}.${fmt === "jpeg" ? "jpg" : fmt}`;
  }
  async function doExport(share) {
    const doc = ANS.state.doc;
    if (!doc) return;
    const scale = +$("#exp-scale").value / 100;
    const quality = +$("#exp-quality").value / 100;
    const transparent = expFmt !== "jpeg" && $("#exp-transparent").checked;
    const blob = await doc.exportBlob(expFmt, scale, quality, transparent);
    if (!blob) { U.toast(I18N.t("toast.exportErr") || "Export failed"); return; }
    const name = fileName(doc, expFmt);
    if (share && navigator.canShare) {
      try {
        const file = new File([blob], name, { type: blob.type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: doc.name });
          U.toast(I18N.t("toast.shared"));
          return;
        }
      } catch (e) { /* fall through to download */ }
    }
    U.download(blob, name);
    U.toast(share ? I18N.t("toast.noShare") : I18N.t("toast.exported"));
    closeAll();
  }

  /* ---------------- menu ---------------- */
  function wireMenu() {
    const doc = () => ANS.state.doc;
    $("#btn-menu-new").onclick = () => { closeAll(); ANS.main.newProjectDialog(); };
    $("#btn-menu-saveas").onclick = async () => {
      const d = doc();
      if (!d) return;
      const rec = d.toRecord();
      rec.id = U.uid("doc");
      rec.name = d.name + " " + (I18N.lang === "ar" ? "نسخة" : "copy");
      rec.createdAt = Date.now();
      const copy = ANS.Doc.fromRecord(rec);
      await saveProject(copy);
      closeAll();
      U.toast(I18N.t("toast.saved"));
    };
    $("#btn-menu-backup").onclick = () => {
      const d = doc();
      if (!d) return;
      const payload = { app: "ART NOVA STUDIO", version: 1, exportedAt: Date.now(), project: d.toRecord() };
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      U.download(blob, (d.name || "art-nova").replace(/\s+/g, "-") + ".nova.json");
      closeAll();
    };
    $("#btn-menu-import-backup").onclick = () => { closeAll(); $("#file-backup").click(); };
    $("#btn-menu-flip-h").onclick = () => { doc().flipLayer("h"); ANS.ui.refreshLayers(); ANS.ui.requestRender(); U.toast(I18N.t("toast.flipped"), 900); closeAll(); };
    $("#btn-menu-flip-v").onclick = () => { doc().flipLayer("v"); ANS.ui.refreshLayers(); ANS.ui.requestRender(); U.toast(I18N.t("toast.flipped"), 900); closeAll(); };
    $("#btn-menu-resize").onclick = () => { closeAll(); resizeDialog(); };
    $("#btn-menu-info").onclick = () => { closeAll(); aboutDialog(); };

    $("#file-backup").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const txt = await f.text();
        const data = JSON.parse(txt);
        if (!data || !data.project) throw new Error("bad");
        const rec = data.project;
        rec.id = U.uid("doc");
        const d = ANS.Doc.fromRecord(rec);
        await saveProject(d);
        openDoc(d);
        U.toast(I18N.t("toast.restored"));
      } catch (err) {
        U.toast(I18N.t("toast.badBackup"));
      }
      e.target.value = "";
    });
  }

  /* ---------------- templates ---------------- */
  function guideCanvas(doc, kind) {
    const l = doc.addLayer({ name: I18N.lang === "ar" ? "خطوط إرشاد" : "Guide lines", locked: true });
    l.type = "guide";
    const x = l.ctx, W = doc.width, H = doc.height;
    x.save();
    x.strokeStyle = "rgba(120,110,180,.55)";
    x.lineWidth = Math.max(1.5, W / 500);
    x.setLineDash([W / 90, W / 90]);
    if (kind === "portrait") {
      const cx = W / 2, cy = H * .42, r = Math.min(W, H) * .26;
      x.beginPath(); x.ellipse(cx, cy, r * .72, r, 0, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); x.stroke();
      x.beginPath(); x.moveTo(cx - r * .72, cy); x.lineTo(cx + r * .72, cy); x.stroke();
      x.beginPath(); x.moveTo(cx - r * .72, cy + r * .38); x.lineTo(cx + r * .72, cy + r * .38); x.stroke();
      x.beginPath(); x.moveTo(cx - r * .4, cy - r * .18); x.lineTo(cx - r * .1, cy - r * .18); x.stroke();
      x.beginPath(); x.moveTo(cx + r * .1, cy - r * .18); x.lineTo(cx + r * .4, cy - r * .18); x.stroke();
      x.beginPath(); x.moveTo(cx, cy + H * .18); x.lineTo(cx, cy + H * .32); x.stroke();
      x.beginPath(); x.moveTo(cx - W * .18, cy + H * .32); x.lineTo(cx + W * .18, cy + H * .32); x.stroke();
    } else if (kind === "anime") {
      const cx = W / 2, cy = H * .4, r = Math.min(W, H) * .24;
      x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r * 1.1); x.stroke();
      x.beginPath(); x.moveTo(cx - r, cy + r * .1); x.lineTo(cx + r, cy + r * .1); x.stroke();
      [.35, .65].forEach((t) => {
        const ex = cx - r * .42 + r * .84 * (t === .35 ? 0 : 1);
        x.beginPath(); x.ellipse(ex, cy + r * .18, r * .22, r * .12, 0, 0, Math.PI * 2); x.stroke();
      });
      x.beginPath(); x.moveTo(cx - r * .2, cy + r * .62); x.lineTo(cx + r * .2, cy + r * .62); x.stroke();
      x.beginPath(); x.moveTo(cx, cy + r * 1.1); x.lineTo(cx, cy + r * 1.9); x.stroke();
    } else if (kind === "calligraphy") {
      const top = H * .2, base = H * .72;
      [0, .28, .55, .78].forEach((t, i) => {
        const y = top + (base - top) * t;
        x.beginPath(); x.moveTo(W * .08, y); x.lineTo(W * .92, y); x.stroke();
      });
      x.setLineDash([]);
      x.strokeStyle = "rgba(160,120,240,.7)";
      x.lineWidth = Math.max(2, W / 300);
      x.beginPath(); x.moveTo(W * .5, top); x.lineTo(W * .5, base); x.stroke();
      for (let i = 0; i < 8; i++) {
        const px = W * .12 + (W * .76 / 7) * i;
        x.beginPath(); x.moveTo(px, top - H * .02); x.lineTo(px, base + H * .02); x.stroke();
      }
    } else if (kind === "comic") {
      x.setLineDash([]);
      x.lineWidth = Math.max(3, W / 260);
      x.strokeStyle = "rgba(40,40,60,.6)";
      const pad = W * .05, gut = W * .03;
      const cw = (W - pad * 2 - gut) / 2, ch = (H - pad * 2 - gut * 2) / 3;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          x.strokeRect(pad + c * (cw + gut), pad + r * (ch + gut), cw, ch);
        }
      }
    } else if (kind === "mandala") {
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * .45;
      [.25, .45, .65, .85].forEach((t) => { x.beginPath(); x.arc(cx, cy, R * t, 0, Math.PI * 2); x.stroke(); });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.stroke();
      }
      doc.symmetry = "both";
    }
    x.restore();
    l.thumbDirty = true;
    doc.activeId = doc.layers[doc.layers.length - 1].id;
    return l;
  }

  const TEMPLATES = [
    { id: "portrait", titleKey: "tpl.portrait", subKey: "tpl.portraitSub", w: 1080, h: 1440 },
    { id: "anime", titleKey: "tpl.anime", subKey: "tpl.animeSub", w: 1080, h: 1440 },
    { id: "calligraphy", titleKey: "tpl.calligraphy", subKey: "tpl.calligraphySub", w: 1440, h: 1080 },
    { id: "comic", titleKey: "tpl.comic", subKey: "tpl.comicSub", w: 1080, h: 1620 },
    { id: "mandala", titleKey: "tpl.mandala", subKey: "tpl.mandalaSub", w: 1200, h: 1200 },
    { id: "blank", titleKey: "tpl.blank", subKey: "tpl.blankSub", w: 1080, h: 1920 }
  ];
  function templatesDialog() {
    const rows = TEMPLATES.map((t) => `<button class="tpl-card" data-tpl="${t.id}">
        <canvas width="56" height="56" data-prev="${t.id}"></canvas>
        <span><span class="tct">${I18N.t(t.titleKey)}</span><span class="tcs">${I18N.t(t.subKey)}</span></span>
      </button>`).join("");
    U.dialog({
      title: I18N.t("tpl.title"),
      sub: I18N.t("tpl.sub"),
      body: `<div>${rows}</div>`,
      actions: [{ label: I18N.t("dlg.cancel"), value: false }],
      onMount: (d) => {
        d.querySelectorAll("[data-tpl]").forEach((b) => {
          b.onclick = async () => {
            const t = TEMPLATES.find((x) => x.id === b.dataset.tpl);
            const doc = new ANS.Doc({ name: I18N.t(t.titleKey), width: t.w, height: t.h });
            if (t.id !== "blank") guideCanvas(doc, t.id);
            await saveProject(doc);
            openDoc(doc);
            U.toast(I18N.t("toast.created"));
            const w = d.closest(".dialog-wrap");
            if (w) w.remove();
          };
          const c = b.querySelector("canvas");
          const cx = c.getContext("2d");
          cx.fillStyle = "#fff"; cx.fillRect(0, 0, 56, 56);
          cx.strokeStyle = "#8b5cf6"; cx.lineWidth = 1;
          for (let i = 1; i < 4; i++) { cx.beginPath(); cx.moveTo(0, i * 14); cx.lineTo(56, i * 14); cx.stroke(); }
        });
      }
    });
  }

  /* ---------------- new project ---------------- */
  const PRESETS = [
    { id: "phone", w: 1080, h: 1920, label: { ar: "موبايل", en: "Phone" } },
    { id: "square", w: 2048, h: 2048, label: { ar: "مربع", en: "Square" } },
    { id: "a4", w: 1754, h: 2480, label: { ar: "A4 (150dpi)", en: "A4 (150dpi)" } },
    { id: "tablet", w: 2732, h: 2048, label: { ar: "تابلت", en: "Tablet" } },
    { id: "hd", w: 1920, h: 1080, label: { ar: "شاشة", en: "Screen" } },
    { id: "custom", w: 1600, h: 1600, label: { ar: "مخصص", en: "Custom" } }
  ];
  function newProjectDialog(opts) {
    opts = opts || {};
    const presets = PRESETS.map((p, i) => `<button class="preset ${i === 0 ? "active" : ""}" data-preset="${p.id}">
        ${p.label[I18N.lang] || p.label.en}<small>${p.id === "custom" ? "" : p.w + " × " + p.h}</small></button>`).join("");
    U.dialog({
      title: I18N.t("new.title"),
      sub: I18N.t("new.sub"),
      body: `
        <div class="field"><label class="fl">${I18N.t("new.name")}</label>
          <input type="text" id="np-name" value="${I18N.t("new.defaultName")}"></div>
        <div class="field"><label class="fl">${I18N.t("new.size")}</label>
          <div class="preset-grid">${presets}</div></div>
        <div class="row-2" id="np-custom" style="display:none">
          <div class="field"><label class="fl">${I18N.t("new.width")}</label><input type="number" id="np-w" value="1600" min="64" max="8000"></div>
          <div class="field"><label class="fl">${I18N.t("new.height")}</label><input type="number" id="np-h" value="1600" min="64" max="8000"></div>
        </div>`,
      actions: [
        { label: I18N.t("new.cancel"), value: false },
        {
          label: I18N.t("new.create"), primary: true, value: true, onClick: async (d) => {
            let w = 1080, h = 1920;
            const active = d.querySelector(".preset.active");
            const pid = active ? active.dataset.preset : "phone";
            if (pid === "custom") {
              w = U.clamp(parseInt(d.querySelector("#np-w").value, 10) || 1600, 64, 8000);
              h = U.clamp(parseInt(d.querySelector("#np-h").value, 10) || 1600, 64, 8000);
            } else {
              const p = PRESETS.find((x) => x.id === pid);
              w = p.w; h = p.h;
            }
            const name = d.querySelector("#np-name").value.trim() || I18N.t("new.defaultName");
            const doc = new ANS.Doc({ name, width: w, height: h });
            if (opts.withImage) {
              const layer = doc.addLayer({ name: I18N.t("layer.reference"), type: "ref", opacity: 1 });
              layer.ctx.drawImage(opts.withImage, 0, 0, w, h);
              layer.locked = true;
              layer.thumbDirty = true;
            }
            await saveProject(doc);
            openDoc(doc);
            U.toast(I18N.t("toast.created"));
          }
        }
      ],
      onMount: (d) => {
        d.querySelectorAll("[data-preset]").forEach((b) => {
          b.onclick = () => {
            d.querySelectorAll("[data-preset]").forEach((x) => x.classList.toggle("active", x === b));
            d.querySelector("#np-custom").style.display = b.dataset.preset === "custom" ? "flex" : "none";
          };
        });
      }
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    buildFx();
    wireExport();
    wireMenu();
    U.$$("[data-close]").forEach((b) => (b.onclick = () => closeAll()));
  }

  ANS.panels = {
    init, open, close, closeAll, markDirty, markSaved, saveProject, saveNow, scheduleSave,
    listProjects, openProject, openDoc, leaveStudio, renameDialog, textDialog, resizeDialog,
    aboutDialog, templatesDialog, newProjectDialog, buildToolOpts, guideCanvas,
    setSavedDot
  };
})();
