/* ============ ART NOVA STUDIO — brush library ============ */
(function () {
  const ANS = window.ANS, U = ANS.util;

  const B = [
    { id: "pencil", nameKey: "brush.pencil", group: "dry", mask: "grain", hardness: .55, spacing: .09, flow: .85, sizeMul: .8, scatter: .04, grain: .55, pressureSize: .7, pressureFlow: .45 },
    { id: "pen", nameKey: "brush.pen", group: "ink", mask: "hard", hardness: .95, spacing: .06, flow: 1, sizeMul: .9, pressureSize: .9, pressureFlow: .1 },
    { id: "ink", nameKey: "brush.ink", group: "ink", mask: "soft", hardness: .88, spacing: .035, flow: .95, sizeMul: 1, pressureSize: .95, pressureFlow: .25 },
    { id: "brush", nameKey: "brush.brush", group: "paint", mask: "soft", hardness: .35, spacing: .1, flow: .8, sizeMul: 1.25, pressureSize: .8, pressureFlow: .5 },
    { id: "airbrush", nameKey: "brush.airbrush", group: "paint", mask: "soft", hardness: .02, spacing: .05, flow: .13, sizeMul: 1.7, pressureSize: .4, pressureFlow: .85 },
    { id: "marker", nameKey: "brush.marker", group: "ink", mask: "soft", hardness: .78, spacing: .05, flow: .35, sizeMul: 1.5, pressureSize: .35, pressureFlow: .2, aspect: .62 },
    { id: "calligraphy", nameKey: "brush.calligraphy", group: "ink", mask: "hard", hardness: .9, spacing: .04, flow: 1, sizeMul: 1.2, aspect: .28, fixedAngle: -Math.PI / 4, pressureSize: .8, pressureFlow: .05 },
    { id: "watercolor", nameKey: "brush.watercolor", group: "paint", mask: "soft", hardness: .12, spacing: .07, flow: .16, sizeMul: 1.6, scatter: .12, grain: .25, bleed: true, pressureSize: .5, pressureFlow: .7 },
    { id: "oil", nameKey: "brush.oil", group: "paint", mask: "canvas", hardness: .5, spacing: .05, flow: .7, sizeMul: 1.2, scatter: .05, grain: .45, pressureSize: .6, pressureFlow: .4 },
    { id: "acrylic", nameKey: "brush.acrylic", group: "paint", mask: "canvas", hardness: .7, spacing: .05, flow: .85, sizeMul: 1.15, grain: .3, pressureSize: .6, pressureFlow: .35 },
    { id: "charcoal", nameKey: "brush.charcoal", group: "dry", mask: "chalk", hardness: .6, spacing: .08, flow: .7, sizeMul: 1.3, scatter: .09, grain: .8, pressureSize: .75, pressureFlow: .55 },
    { id: "pastel", nameKey: "brush.pastel", group: "dry", mask: "chalk", hardness: .5, spacing: .07, flow: .6, sizeMul: 1.35, scatter: .07, grain: .6, pressureSize: .6, pressureFlow: .5 },
    { id: "crayon", nameKey: "brush.crayon", group: "dry", mask: "chalk", hardness: .7, spacing: .06, flow: .55, sizeMul: 1.1, grain: .7, pressureSize: .4, pressureFlow: .45 },
    { id: "chalk", nameKey: "brush.chalk", group: "dry", mask: "chalk", hardness: .35, spacing: .09, flow: .5, sizeMul: 1.5, scatter: .1, grain: .9, pressureSize: .5, pressureFlow: .6 },
    { id: "pixel", nameKey: "brush.pixel", group: "fx", mask: "square", hardness: 1, spacing: .35, flow: 1, sizeMul: 1, pixelSnap: true, pressureSize: 0, pressureFlow: 0 },
    { id: "texture", nameKey: "brush.texture", group: "paint", mask: "canvas", hardness: .6, spacing: .12, flow: .75, sizeMul: 1.4, grain: .55, pressureSize: .5, pressureFlow: .4 },
    { id: "glow", nameKey: "brush.glow", group: "fx", mask: "glow", hardness: .05, spacing: .06, flow: .22, sizeMul: 1.5, blend: "lighter", pressureSize: .5, pressureFlow: .6 },
    { id: "neon", nameKey: "brush.neon", group: "fx", mask: "glow", hardness: .55, spacing: .04, flow: .8, sizeMul: 1.1, blend: "lighter", core: true, pressureSize: .6, pressureFlow: .3 },
    { id: "spray", nameKey: "brush.spray", group: "fx", mask: "dots", hardness: .5, spacing: .12, flow: .5, sizeMul: 1.8, scatter: .35, pressureSize: .4, pressureFlow: .7 },
    { id: "ribbon", nameKey: "brush.ribbon", group: "ink", mask: "hard", hardness: 1, spacing: .02, flow: 1, sizeMul: 1, pressureSize: 1, pressureFlow: 0, taper: true }
  ];

  const byId = {};
  B.forEach((b) => {
    b.spacing = b.spacing == null ? .1 : b.spacing;
    b.flow = b.flow == null ? 1 : b.flow;
    b.sizeMul = b.sizeMul == null ? 1 : b.sizeMul;
    b.pressureSize = b.pressureSize == null ? .8 : b.pressureSize;
    b.pressureFlow = b.pressureFlow == null ? .3 : b.pressureFlow;
    b.blend = b.blend || "source-over";
    b.scatter = b.scatter || 0;
    b.grain = b.grain || 0;
    b.aspect = b.aspect || 1;
    byId[b.id] = b;
  });

  const MASK_PX = 128;
  const maskCache = {};

  function noiseCanvas(px, density, seed, block) {
    block = block || 2;
    const n = Math.max(4, Math.floor(px / block));
    const small = U.canvas(n, n), sx = small.getContext("2d");
    const img = sx.createImageData(n, n);
    let s = seed || 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rnd();
      const a = v < density ? 255 : Math.round(255 * Math.pow((v - density) / Math.max(.001, 1 - density), 1.6) * .95);
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = Math.max(0, Math.min(255, a));
    }
    sx.putImageData(img, 0, 0);
    const c = U.canvas(px, px), x = c.getContext("2d");
    x.imageSmoothingEnabled = false;
    x.drawImage(small, 0, 0, px, px);
    return c;
  }

  function radialBase(px, hardness, mask) {
    const c = U.canvas(px, px), x = c.getContext("2d");
    const r = px / 2;
    const g = x.createRadialGradient(r, r, 0, r, r, r);
    if (mask === "glow") {
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(.25, "rgba(255,255,255,.55)");
      g.addColorStop(.55, "rgba(255,255,255,.18)");
      g.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      const h = U.clamp(hardness, 0, 1);
      const inner = Math.pow(h, .6) * .92;
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(Math.max(.02, inner * .8), "rgba(255,255,255,1)");
      g.addColorStop(Math.min(.985, inner), "rgba(255,255,255,.92)");
      g.addColorStop(Math.min(.999, inner + (1 - inner) * .35), "rgba(255,255,255,.45)");
      g.addColorStop(1, "rgba(255,255,255,0)");
    }
    x.fillStyle = g;
    x.beginPath();
    x.arc(r, r, r, 0, Math.PI * 2);
    x.fill();
    return c;
  }

  function makeMask(brush, px) {
    px = px || MASK_PX;
    const key = brush.id + "|" + brush.mask + "|" + px + "|" + (brush.hardness || 0) + "|" + (brush.grain || 0) + "|" + (brush.core ? 1 : 0);
    if (maskCache[key]) return maskCache[key];
    const c = U.canvas(px, px), x = c.getContext("2d");
    const r = px / 2;

    if (brush.mask === "square") {
      x.fillStyle = "#fff";
      x.fillRect(px * .12, px * .12, px * .76, px * .76);
    } else if (brush.mask === "dots") {
      x.fillStyle = "rgba(255,255,255,.85)";
      let s = 99;
      const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
      for (let i = 0; i < 46; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * .95;
        const rad = px * (.006 + rnd() * .018);
        x.globalAlpha = .25 + rnd() * .6;
        x.beginPath(); x.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, rad, 0, Math.PI * 2); x.fill();
      }
      x.globalAlpha = 1;
    } else if (brush.mask === "chalk" || brush.mask === "grain" || brush.mask === "canvas") {
      const base = radialBase(px, brush.hardness, "soft");
      x.drawImage(base, 0, 0);
      x.globalCompositeOperation = "destination-in";
      const dens = brush.mask === "chalk" ? U.clamp(.35 + (brush.grain || .5) * .5, .2, .85)
        : brush.mask === "canvas" ? .78 : .55;
      const nz = noiseCanvas(px, dens, brush.id.length * 7919 + 13, brush.mask === "chalk" ? 3 : 2);
      x.drawImage(nz, 0, 0);
      x.globalCompositeOperation = "source-over";
      if (brush.mask === "canvas") {
        // fine weave lines
        x.globalCompositeOperation = "destination-out";
        x.strokeStyle = "rgba(0,0,0,.18)";
        x.lineWidth = Math.max(1, px / 64);
        for (let i = 0; i < px; i += px / 16) {
          x.beginPath(); x.moveTo(i, 0); x.lineTo(i, px); x.stroke();
          x.beginPath(); x.moveTo(0, i); x.lineTo(px, i); x.stroke();
        }
        x.globalCompositeOperation = "source-over";
      }
    } else {
      x.drawImage(radialBase(px, brush.hardness == null ? .7 : brush.hardness, brush.mask), 0, 0);
      if (brush.core) {
        const g = x.createRadialGradient(r, r, 0, r, r, r * .45);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g;
        x.beginPath(); x.arc(r, r, r * .45, 0, Math.PI * 2); x.fill();
      }
    }
    maskCache[key] = c;
    return c;
  }

  /* tint a mask to a colour, cached per stroke */
  function tint(mask, color, alpha) {
    const c = U.canvas(mask.width, mask.height), x = c.getContext("2d");
    x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = color;
    x.globalAlpha = alpha == null ? 1 : alpha;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  /* draw a preview squiggle for a brush card */
  function preview(brush, canvas, color) {
    const w = canvas.width, h = canvas.height;
    const x = canvas.getContext("2d");
    x.clearRect(0, 0, w, h);
    const size = Math.max(6, h * .74);
    const bucket = size <= 28 ? 48 : size <= 60 ? 96 : 160;
    const mask = makeMask(brush, bucket);
    const tip = tint(mask, color || "#e9e9f2");
    const path = [];
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      path.push({
        x: 6 + t * (w - 12),
        y: h / 2 + Math.sin(t * Math.PI * 1.6 - .4) * (h * .22),
        p: Math.sin(t * Math.PI) * .9 + .1
      });
    }
    let acc = 0;
    const spacing = Math.max(1.2, size * Math.max(.05, brush.spacing) * 1.15);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const d = U.dist(a.x, a.y, b.x, b.y);
      acc += d;
      if (acc >= spacing || i === 1) {
        acc = 0;
        const s = size * (brush.sizeMul || 1) * (1 - (1 - b.p) * (brush.pressureSize || 0));
        x.globalAlpha = U.clamp(brush.flow * 1.1, .05, 1);
        x.globalCompositeOperation = brush.blend || "source-over";
        x.drawImage(tip, b.x - s / 2, b.y - s / 2, s, s);
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }

  ANS.brushes = {
    list: B,
    byId,
    get(id) { return byId[id] || byId.pen; },
    makeMask,
    tint,
    preview,
    groups: ["ink", "paint", "dry", "fx"],
    addCustom(def) {
      const b = Object.assign({}, def);
      b.id = def.id || ("custom-" + U.uid("b"));
      b.name = def.name;
      b.custom = true;
      byId[b.id] = b;
      return b;
    }
  };
})();
