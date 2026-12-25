/* ============ ART NOVA STUDIO — core utils ============ */
(function () {
  const ANS = window.ANS = window.ANS || {};

  const U = ANS.util = {
    $: (s, r) => (r || document).querySelector(s),
    $$: (s, r) => Array.from((r || document).querySelectorAll(s)),
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    uid: (p) => (p || "id") + "-" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4),
    now: () => Date.now(),
    debounce(fn, ms) {
      let t = 0;
      return function (...a) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, a), ms);
      };
    },
    throttle(fn, ms) {
      let last = 0, timer = 0, lastArgs = null;
      return function (...a) {
        lastArgs = a;
        const run = () => { last = Date.now(); timer = 0; fn.apply(this, lastArgs); };
        const wait = ms - (Date.now() - last);
        if (wait <= 0) run();
        else if (!timer) timer = setTimeout(run, wait);
      };
    },
    // ---- colour ----
    hexToRgb(hex) {
      let h = String(hex || "").trim().replace("#", "");
      if (h.length === 3) h = h.split("").map((c) => c + c).join("");
      if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 139, g: 92, b: 246 };
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    },
    rgbToHex(r, g, b) {
      const h = (n) => U.clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
      return "#" + h(r) + h(g) + h(b);
    },
    rgbToHsv(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let h = 0;
      if (d !== 0) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60; if (h < 0) h += 360;
      }
      return { h, s: max === 0 ? 0 : d / max, v: max };
    },
    hsvToRgb(h, s, v) {
      h = ((h % 360) + 360) % 360;
      const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
      let r = 0, g = 0, b = 0;
      if (h < 60) { r = c; g = x; }
      else if (h < 120) { r = x; g = c; }
      else if (h < 180) { g = c; b = x; }
      else if (h < 240) { g = x; b = c; }
      else if (h < 300) { r = x; b = c; }
      else { r = c; b = x; }
      return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
    },
    // ---- dom ----
    el(tag, cls, html) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (html != null) e.innerHTML = html;
      return e;
    },
    canvas(w, h) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w));
      c.height = Math.max(1, Math.round(h));
      return c;
    },
    // ---- misc ----
    download(blob, filename) {
      const a = document.createElement("a");
      const url = URL.createObjectURL(blob);
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
    },
    bytesLabel(n) {
      if (!n) return "0 KB";
      if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
      return (n / 1024 / 1024).toFixed(1) + " MB";
    },
    dateLabel(ts) {
      try {
        return new Date(ts).toLocaleDateString(I18N.lang === "ar" ? "ar-EG" : "en-GB", { day: "2-digit", month: "short" });
      } catch (e) { return ""; }
    },
    toast(msg, ms) {
      const t = document.getElementById("toast");
      if (!t) return;
      t.textContent = msg;
      t.classList.add("show");
      clearTimeout(U._toastT);
      U._toastT = setTimeout(() => t.classList.remove("show"), ms || 2100);
    },
    // minimal modal helper
    dialog(opts) {
      const holder = document.getElementById("overlay-holder");
      const target = (holder && !holder.closest(".hidden")) ? holder : document.body;
      const wrap = U.el("div", "dialog-wrap");
      const d = U.el("div", "dialog");
      d.innerHTML = `<h3></h3>${opts.sub ? '<p class="dsub"></p>' : ""}<div class="dbody"></div>`;
      d.querySelector("h3").textContent = opts.title || "";
      if (opts.sub) d.querySelector(".dsub").innerHTML = opts.sub;
      const body = d.querySelector(".dbody");
      if (opts.body) body.innerHTML = opts.body;
      const actions = U.el("div", "dialog-actions");
      const close = (v) => { wrap.remove(); if (opts.onClose) opts.onClose(v); };
      (opts.actions || [{ label: I18N.t("dlg.ok"), primary: true, value: true }]).forEach((a) => {
        const b = U.el("button", "btn " + (a.primary ? "primary" : "ghost"));
        b.textContent = a.label;
        b.onclick = () => { const keep = a.onClick && a.onClick(d) === false; if (!keep) close(a.value); };
        actions.appendChild(b);
      });
      d.appendChild(actions);
      wrap.appendChild(d);
      target.appendChild(wrap);
      if (opts.onMount) opts.onMount(d, close);
      return { root: d, close };
    },
    confirm(title, sub, okLabel) {
      return new Promise((res) => {
        U.dialog({
          title, sub,
          actions: [
            { label: I18N.t("dlg.cancel"), value: false },
            { label: okLabel || I18N.t("dlg.delete"), primary: true, value: true }
          ],
          onClose: (v) => res(!!v)
        });
      });
    }
  };

  /* ---------- tiny IndexedDB key-value store ---------- */
  const DB = ANS.db = (function () {
    const NAME = "art-nova-studio", STORE = "kv";
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return dbp;
    }
    async function tx(mode, fn) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let out;
        try { out = fn(store); } catch (e) { reject(e); return; }
        t.oncomplete = () => resolve(out && out.__req ? out.__req.result : out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    }
    return {
      get: (key) => tx("readonly", (s) => { const r = s.get(key); return { __req: r }; }),
      set: (key, val) => tx("readwrite", (s) => { s.put(val, key); return null; }),
      del: (key) => tx("readwrite", (s) => { s.delete(key); return null; }),
      clear: () => tx("readwrite", (s) => { s.clear(); return null; }),
      keys: () => tx("readonly", (s) => { const r = s.getAllKeys(); return { __req: r }; })
    };
  })();

  /* ---------- settings ---------- */
  const DEFAULTS = {
    lang: "ar",
    theme: "dark",
    grid: false,
    pressure: true,
    palm: true,
    autosave: true,
    palette: ["#8b5cf6", "#111118", "#f5f5fa", "#c9c9d6", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#a3e635", "#0ea5e9", "#78350f"],
    recentColours: [],
    customBrushes: [],
    lastProjectId: null
  };
  const Settings = ANS.settings = {
    data: Object.assign({}, DEFAULTS),
    async load() {
      try {
        const s = await DB.get("settings");
        if (s) this.data = Object.assign({}, DEFAULTS, s);
      } catch (e) { /* fresh start */ }
      return this.data;
    },
    save: U.debounce(function () {
      DB.set("settings", Settings.data).catch(() => {});
    }, 350),
    set(k, v) { this.data[k] = v; this.save(); }
  };
})();
