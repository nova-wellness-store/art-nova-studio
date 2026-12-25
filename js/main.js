/* ============ ART NOVA STUDIO — boot, home, settings ============ */
(function () {
  const ANS = window.ANS, U = ANS.util;
  const $ = U.$;
  const M = ANS.main = {};

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", ANS.settings.data.theme || "dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", ANS.settings.data.theme === "light" ? "#f2f2f6" : "#101014");
  }
  function applyLang() {
    I18N.set(ANS.settings.data.lang || "ar");
    I18N.apply();
    const btn = $("#btn-lang");
    if (btn) btn.textContent = I18N.lang === "ar" ? "EN" : "ع";
    applyTheme();
    if (ANS.ui) {
      ANS.ui.buildBrushGrid();
      ANS.ui.renderPalette();
      ANS.ui.renderRecent();
      ANS.ui.syncLayerProps && ANS.ui.syncLayerProps();
    }
  }

  /* ---------------- home ---------------- */
  async function refreshHome() {
    const list = await ANS.panels.listProjects();
    const grid = $("#recent-grid");
    const empty = $("#recent-empty");
    const count = $("#gallery-count");
    const bcount = $("#brush-count");
    if (count) count.textContent = I18N.t("home.count", { n: list.length });
    if (bcount) bcount.textContent = ANS.brushes.list.length + " + " + (ANS.settings.data.customBrushes || []).length;
    if (!grid) return;
    grid.innerHTML = "";
    if (!list.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    list.slice(0, 6).forEach((p) => {
      const b = U.el("button", "thumb");
      const img = new Image();
      img.src = p.thumb;
      b.appendChild(img);
      const nm = U.el("span", "thumb-name", p.name);
      b.appendChild(nm);
      b.onclick = () => ANS.panels.openProject(p.id);
      grid.appendChild(b);
    });
  }

  async function galleryDialog() {
    const list = await ANS.panels.listProjects();
    const rows = list.length
      ? `<div class="recent-grid" id="gal-grid">${list.map((p) => `<button class="thumb" data-id="${p.id}"><img src="${p.thumb}"><span class="thumb-name">${escapeHtml(p.name)}</span><span class="thumb-del" data-del="${p.id}">✕</span></button>`).join("")}</div>`
      : `<p class="hint">${I18N.t("home.noRecent")}</p>`;
    U.dialog({
      title: I18N.t("home.gallery"),
      sub: I18N.t("home.count", { n: list.length }),
      body: rows,
      actions: [{ label: I18N.t("dlg.ok"), primary: true, value: true }],
      onMount: (d) => {
        d.querySelectorAll("[data-id]").forEach((b) => {
          b.onclick = async (ev) => {
            const del = ev.target.closest("[data-del]");
            if (del) {
              ev.stopPropagation();
              const ok = await U.confirm(I18N.t("dlg.deleteProject"), I18N.t("dlg.deleteProjectSub", { name: (list.find((x) => x.id === del.dataset.del) || {}).name || "" }));
              if (ok) {
                await ANS.db.del("project:" + del.dataset.del);
                const l2 = list.filter((x) => x.id !== del.dataset.del);
                await ANS.db.set("projects", l2);
                const wrap = d.closest(".dialog-wrap"); if (wrap) wrap.remove();
                galleryDialog();
                refreshHome();
              }
              return;
            }
            const ok = await ANS.panels.openProject(b.dataset.id);
            if (ok) { const wrap = d.closest(".dialog-wrap"); if (wrap) wrap.remove(); }
          };
        });
      }
    });
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------------- install ---------------- */
  let deferredPrompt = null;
  function isStandalone() {
    return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  function refreshInstallCard() {
    const card = $("#btn-install");
    if (!card) return;
    card.style.display = isStandalone() ? "none" : "";
  }
  function installDialog() {
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const steps = isIOS ? I18N.t("install.ios") : I18N.t("install.android");
    const actions = [];
    if (deferredPrompt) {
      actions.push({
        label: I18N.t("install.now"), primary: true, value: true,
        onClick: () => {
          const dp = deferredPrompt;
          deferredPrompt = null;
          try {
            dp.prompt();
            if (dp.userChoice) dp.userChoice.then(() => refreshInstallCard()).catch(() => {});
          } catch (e) { /* fall through to the written steps */ }
          setTimeout(refreshInstallCard, 600);
        }
      });
      actions.push({ label: I18N.t("dlg.cancel"), value: false });
    } else {
      actions.push({ label: I18N.t("dlg.ok"), primary: true, value: true });
    }
    U.dialog({
      title: I18N.t("install.title"),
      sub: I18N.t("install.hint"),
      body: `<div class="stage-list">
        <div class="stage-item">${steps}</div>
        <div class="stage-item">${I18N.t("install.done")}</div>
      </div>`,
      actions
    });
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    refreshInstallCard();
  });
  window.addEventListener("appinstalled", () => { deferredPrompt = null; refreshInstallCard(); });

  /* ---------------- settings ---------------- */
  async function settingsDialog() {
    let used = "—";
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        used = U.bytesLabel(est.usage || 0);
      }
    } catch (e) {}
    const d = ANS.settings.data;
    U.dialog({
      title: I18N.t("settings.title"),
      body: `
        <div class="field"><label class="fl">${I18N.t("settings.language")}</label>
          <select id="st-lang"><option value="ar" ${d.lang === "ar" ? "selected" : ""}>العربية</option><option value="en" ${d.lang === "en" ? "selected" : ""}>English</option></select></div>
        <div class="field"><label class="fl">${I18N.t("settings.theme")}</label>
          <select id="st-theme"><option value="dark" ${d.theme === "dark" ? "selected" : ""}>${I18N.t("settings.dark")}</option><option value="light" ${d.theme === "light" ? "selected" : ""}>${I18N.t("settings.light")}</option></select></div>
        <label class="switch-row"><input type="checkbox" id="st-grid" ${d.grid ? "checked" : ""}><span>${I18N.t("settings.grid")}</span></label>
        <label class="switch-row"><input type="checkbox" id="st-pressure" ${d.pressure ? "checked" : ""}><span>${I18N.t("settings.pressure")}</span></label>
        <label class="switch-row"><input type="checkbox" id="st-palm" ${d.palm ? "checked" : ""}><span>${I18N.t("settings.palm")}</span></label>
        <label class="switch-row"><input type="checkbox" id="st-autosave" ${d.autosave ? "checked" : ""}><span>${I18N.t("settings.autosave")}</span></label>
        <div class="stage-item" style="margin-top:10px">${I18N.t("settings.storage")}: <b>${used}</b></div>
        <button class="menu-item" id="st-clear" style="margin-top:10px;color:#ff8a8a">${I18N.t("settings.clearAll")}</button>
        <p class="hint">${I18N.t("settings.clearAllSub")}</p>`,
      actions: [{ label: I18N.t("settings.done"), primary: true, value: true }],
      onMount: (dlg) => {
        dlg.querySelector("#st-lang").onchange = (e) => { ANS.settings.set("lang", e.target.value); applyLang(); refreshHome(); };
        dlg.querySelector("#st-theme").onchange = (e) => { ANS.settings.set("theme", e.target.value); applyTheme(); };
        dlg.querySelector("#st-grid").onchange = (e) => { ANS.settings.set("grid", e.target.checked); ANS.ui.requestRender(); };
        dlg.querySelector("#st-pressure").onchange = (e) => ANS.settings.set("pressure", e.target.checked);
        dlg.querySelector("#st-palm").onchange = (e) => ANS.settings.set("palm", e.target.checked);
        dlg.querySelector("#st-autosave").onchange = (e) => ANS.settings.set("autosave", e.target.checked);
        dlg.querySelector("#st-clear").onclick = async () => {
          const ok = await U.confirm(I18N.t("settings.clearAll"), I18N.t("settings.clearAllSub"));
          if (!ok) return;
          await ANS.db.clear();
          ANS.settings.data = Object.assign({}, ANS.settings.data, { lastProjectId: null, recentColours: [], customBrushes: [] });
          ANS.settings.save();
          refreshHome();
          U.toast(I18N.t("toast.saved"));
        };
      }
    });
  }

  /* ---------------- later stages ---------------- */
  function laterDialog() {
    U.dialog({
      title: I18N.t("later.title"),
      sub: I18N.t("later.sub"),
      body: `<div class="stage-list">
        ${[1, 2, 3, 4, 5, 6].map((i) => `<div class="stage-item">${I18N.t("later." + i)}</div>`).join("")}
      </div><p class="hint">${I18N.t("later.note")}</p>`,
      actions: [{ label: I18N.t("dlg.ok"), primary: true, value: true }]
    });
  }

  /* ---------------- brush library (from home) ---------------- */
  function brushLibraryDialog() {
    const all = ANS.brushes.list.concat((ANS.settings.data.customBrushes || []).map((b) => Object.assign({}, b, { custom: true })));
    U.dialog({
      title: I18N.t("home.brushes"),
      sub: I18N.t("studio.brushHint"),
      body: `<div class="brush-grid" id="lib-grid"></div>`,
      actions: [{ label: I18N.t("dlg.ok"), value: true }],
      onMount: (d) => {
        const grid = d.querySelector("#lib-grid");
        all.forEach((b) => {
          const card = U.el("button", "brush-card");
          const c = U.canvas(140, 68);
          ANS.brushes.preview(b, c, "#e9e9f2");
          card.appendChild(c);
          const nm = U.el("span", "bn");
          nm.textContent = b.custom ? b.name : I18N.t(b.nameKey);
          card.appendChild(nm);
          card.onclick = async () => {
            ANS.state.brushId = b.id;
            const doc = new ANS.Doc({ name: I18N.t("new.defaultName"), width: 1080, height: 1920 });
            await ANS.panels.saveProject(doc);
            ANS.panels.openDoc(doc);
            const wrap = d.closest(".dialog-wrap"); if (wrap) wrap.remove();
          };
          grid.appendChild(card);
        });
      }
    });
  }

  /* ---------------- image import ---------------- */
  function importImage() {
    const input = $("#file-image");
    input.value = "";
    input.onchange = () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const maxDim = 3000;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const doc = new ANS.Doc({ name: (f.name || "photo").replace(/\.[^.]+$/, ""), width: w, height: h });
        const layer = doc.addLayer({ name: I18N.t("layer.reference"), type: "ref", opacity: 1 });
        layer.ctx.drawImage(img, 0, 0, w, h);
        layer.locked = true;
        layer.thumbDirty = true;
        doc.activeId = doc.layers[0].id;
        ANS.panels.saveProject(doc).then(() => {
          ANS.panels.openDoc(doc);
          U.toast(I18N.t("toast.imported"));
        });
        URL.revokeObjectURL(url);
      };
      img.onerror = () => { U.toast(I18N.t("toast.importErr")); URL.revokeObjectURL(url); };
      img.src = url;
    };
    input.click();
  }

  /* ---------------- continue ---------------- */
  async function continueLast() {
    const id = ANS.settings.data.lastProjectId;
    if (id) {
      const ok = await ANS.panels.openProject(id);
      if (ok) return;
    }
    const list = await ANS.panels.listProjects();
    if (list.length) { await ANS.panels.openProject(list[0].id); return; }
    ANS.panels.newProjectDialog();
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    await ANS.settings.load();
    applyLang();
    ANS.ui.initStudio();
    ANS.panels.init();
    applyLang();

    $("#btn-new").onclick = () => ANS.panels.newProjectDialog();
    $("#btn-continue").onclick = continueLast;
    $("#btn-gallery").onclick = galleryDialog;
    $("#btn-gallery-2").onclick = galleryDialog;
    $("#btn-import").onclick = importImage;
    $("#btn-templates").onclick = () => ANS.panels.templatesDialog();
    $("#btn-brushes-lib").onclick = brushLibraryDialog;
    $("#btn-settings").onclick = settingsDialog;
    $("#btn-later").onclick = laterDialog;
    const instBtn = $("#btn-install");
    if (instBtn) instBtn.onclick = installDialog;
    refreshInstallCard();
    $("#btn-lang").onclick = () => {
      ANS.settings.set("lang", I18N.lang === "ar" ? "en" : "ar");
      applyLang();
      refreshHome();
    };
    $("#btn-theme").onclick = () => {
      ANS.settings.set("theme", ANS.settings.data.theme === "dark" ? "light" : "dark");
      applyTheme();
    };

    // rail / dock tool options button
    const optBtn = $("#btn-open-opts");
    if (optBtn) optBtn.onclick = () => ANS.panels.open("toolopts");

    await refreshHome();

    const splash = $("#splash");
    setTimeout(() => splash.classList.add("hide"), 420);
    setTimeout(() => splash.remove(), 1200);

    // service worker
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").then((reg) => {
        reg.addEventListener("updatefound", () => {});
      }).catch(() => {});
    }
  }

  M.refreshHome = refreshHome;
  M.newProjectDialog = (o) => ANS.panels.newProjectDialog(o);
  M.galleryDialog = galleryDialog;
  M.settingsDialog = settingsDialog;
  M.laterDialog = laterDialog;
  M.importImage = importImage;
  M.boot = boot;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
