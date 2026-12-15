// Shared by lockDown's windows (index.html and connections.html): the DOM helper and the connections web. All text
// goes on the page with textContent, never innerHTML, so the user's own text can't become markup or script.
"use strict";

/** An element with properties (`class`, `text`, `on...` handlers, attributes) and children. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// ------------------------------------------------------------------ analyze connections
// Which logins and identities could be tied to each other by what they share (Rust: links.rs), drawn as a web:
// accounts are dots, shared details are lines, thicker and redder the more they give away. Passwords are never
// compared: the analysis reads only the plain fields.

const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
};
/** A title as the graph shows it: no invisible or direction-changing characters (they'd reorder the text around
 * them), at most 3 accents stacked on a letter, and cut to `max` characters as the eye sees them (an emoji or an
 * accented letter is never split). */
function plainLabel(s, max = 60) {
  const t = String(s || "")
    // (Joiners stay: they hold emoji like 👨‍👩‍👧 together and can't move text.)
    .replace(/[­؜᠎​‎‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/\p{Cc}/gu, "")
    .replace(/(\p{M}{3})\p{M}+/gu, "$1");
  const parts = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t)].map((x) => x.segment);
  return parts.length > max ? parts.slice(0, max - 1).join("") + "…" : t;
}
/** How strong a link is, in words and colour. */
function linkLevel(bits, r) {
  return bits >= r.linked ? { name: "same person", cls: "linked", color: "#c4161c", width: 4 }
    : bits >= r.likely ? { name: "likely the same person", cls: "likely", color: "#e07b00", width: 3 }
    : { name: "a hint", cls: "hint", color: "#8e99ab", width: 1.5 };
}

/** Places the accounts: links pull together (harder the stronger they are), everything pushes apart, and a little
 * gravity keeps loners in view. Starts from a circle, so the same vault gives the same picture. */
function layoutWeb(n, edges, W, H) {
  const p = Array.from({ length: n }, (_, i) => ({ x: W / 2 + (W / 3) * Math.cos((2 * Math.PI * i) / n), y: H / 2 + (H / 3) * Math.sin((2 * Math.PI * i) / n) }));
  const k = Math.sqrt((W * H) / Math.max(n, 1)) * 0.75;
  // Each step compares every pair: fewer steps for big vaults, so the window never hangs (about 4 million pairs in all).
  const steps = Math.max(30, Math.min(400, Math.floor(4e6 / Math.max(n * n, 1))));
  for (let step = 0, t = W / 8; step < steps; step++, t *= 0.985) {
    const d = p.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = p[i].x - p[j].x, dy = p[i].y - p[j].y;
      const dist = Math.max(Math.hypot(dx, dy), 0.01), f = (k * k) / dist;
      dx /= dist; dy /= dist;
      d[i].x += dx * f; d[i].y += dy * f; d[j].x -= dx * f; d[j].y -= dy * f;
    }
    for (const e of edges) {
      let dx = p[e.a].x - p[e.b].x, dy = p[e.a].y - p[e.b].y;
      const dist = Math.max(Math.hypot(dx, dy), 0.01), f = ((dist * dist) / k) * Math.min(2, 0.4 + e.bits / 25);
      if (dist < 130) continue; // close enough: pulling further would put their labels on top of each other
      dx /= dist; dy /= dist;
      d[e.a].x -= dx * f; d[e.a].y -= dy * f; d[e.b].x += dx * f; d[e.b].y += dy * f;
    }
    for (let i = 0; i < n; i++) {
      d[i].x += (W / 2 - p[i].x) * 0.05 * k / 10; d[i].y += (H / 2 - p[i].y) * 0.05 * k / 10;
      const len = Math.max(Math.hypot(d[i].x, d[i].y), 0.01), m = Math.min(len, t);
      p[i].x = Math.min(W - 60, Math.max(60, p[i].x + (d[i].x / len) * m));
      p[i].y = Math.min(H - 42, Math.max(26, p[i].y + (d[i].y / len) * m));
    }
  }
  return p;
}

/** The web for analysis `r` (Rust: analyze_links, at least two accounts). `open(id)` opens an account. Returns the
 * parts to put on the page and `ready()`, to call once they're on screen (it fits the view to their real size). */
function buildWeb(r, open) {
  // Titles are the user's text: shown only as text, and cleaned once here for everything below.
  for (const nd of r.nodes) nd.title = plainLabel(nd.title) || "(untitled)";
  const n = r.nodes.length;
  const W = 720;
  const groupOf = new Map();
  r.groups.forEach((g, gi) => g.forEach((i) => groupOf.set(i, gi)));
  const GROUP_COLORS = ["#c4161c", "#7b3fb5", "#1f78b4", "#2e8b57", "#b8860b", "#d0368a"];
  // Hints (weak links) are only drawn on request in a big vault: with dozens of accounts they turn the web into a
  // tangle. Their reasons still show when an account is picked.
  let showHints = n <= 15;
  const svg = svgEl("svg", { class: "web", role: "img", "aria-label": "Your accounts and what links them" });
  const scroller = h("div", { class: "webView" }, svg);
  const details = h("div", { class: "webDetails" });
  const loners = h("p", { class: "note" });
  let nodeEls = new Map(), edgeEls = [], pos = [], hubs = [], worldW = W, worldH = 460;
  // "web": every account; "rings": one account in the middle, what it shares around it, and who shares it outside.
  let mode = "web", ringsAt = -1;
  // The web's patches (one per set of linked accounts, and the "not linked" grid), for the zoomed-out overview.
  let partBoxes = [], bubbleLayer = null;
  const VIEW_H = 460;
  /** Height over width of the view as it's shown (it fits the window), or as it will be before it's on screen. */
  const ratio = () => { const b = svg.getBoundingClientRect(); return b.width && b.height ? b.height / b.width : VIEW_H / W; };
  let view = { x: 0, y: 0, w: W, h: VIEW_H };

  /** What's drawn. A detail three or more accounts share (an email domain of your own, a username used everywhere) becomes a dot of
   * its own with a line to each of them: drawn pair by pair, 30 accounts on one domain would be 435 lines. Lines
   * between two accounts are left only for what just those two share. Accounts that share nothing aren't drawn;
   * they're named below the web. Each set of linked accounts gets its own patch, biggest first, rows top to bottom. */
  function render() {
    if (mode === "rings") return renderRings(ringsAt);
    const N = r.nodes.length;
    const shown = showHints ? r.edges : r.edges.filter((e) => e.bits >= r.likely);
    const det = new Map();
    for (const e of shown) for (const x of e.reasons) {
      let d = det.get(x.detail);
      if (!d) det.set(x.detail, (d = { id: x.detail, what: x.what, bits: x.bits, acc: new Set() }));
      d.acc.add(e.a); d.acc.add(e.b);
    }
    const shared = new Set([...det].filter(([, d]) => d.acc.size >= 3).map(([k]) => k));
    hubs = [...shared].map((k) => det.get(k)).filter((d) => showHints || d.bits >= r.likely);
    const edges = [];
    hubs.forEach((d, hi) => { d.at = N + hi; for (const a of d.acc) edges.push({ a, b: N + hi, bits: d.bits, hub: d }); });
    for (const e of shown) {
      const rest = e.reasons.filter((x) => !shared.has(x.detail));
      if (!rest.length) continue;
      const bits = Math.round(rest.reduce((t, x) => t + x.bits, 0) * 10) / 10;
      if (showHints || bits >= r.likely) edges.push({ a: e.a, b: e.b, bits, orig: e });
    }
    const total = N + hubs.length;
    const parent = Array.from({ length: total }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (const e of edges) parent[find(e.a)] = find(e.b);
    const comps = new Map();
    const linked = new Set(edges.flatMap((e) => [e.a, e.b]));
    for (const i of linked) { const c = find(i); if (!comps.has(c)) comps.set(c, []); comps.get(c).push(i); }
    const parts = [...comps.values()].sort((a, b) => b.length - a.length);
    // Each set of linked accounts gets a patch with room to spread (bigger sets, bigger patches), packed in rows
    // about as wide as the whole is tall; the view then pans and zooms over it.
    const boxes = parts.map((part) => {
      const side = 100 + 85 * Math.sqrt(part.length);
      return { part, w: side * 1.4, h: side };
    });
    const rowW = Math.max(W, Math.sqrt(boxes.reduce((t, b) => t + b.w * b.h, 0)) * 1.5);
    pos = [];
    let x = 0, y = 0, rowH = 0;
    worldW = 0;
    partBoxes = [];
    for (const { part, w, h: hh } of boxes) {
      if (x > 0 && x + w > rowW) { x = 0; y += rowH; rowH = 0; }
      partBoxes.push({ x, y, w, h: hh, part });
      const local = new Map(part.map((i, k) => [i, k]));
      const le = edges.filter((e) => local.has(e.a)).map((e) => ({ a: local.get(e.a), b: local.get(e.b), bits: e.bits }));
      layoutWeb(part.length, le, w, hh).forEach((pt, k) => { pos[part[k]] = { x: x + pt.x, y: y + pt.y }; });
      x += w; rowH = Math.max(rowH, hh); worldW = Math.max(worldW, x);
    }
    // Accounts tied to nothing: a grid of their own under the rest, no lines, so it's plain they stand alone.
    const alone = r.nodes.map((_, i) => i).filter((i) => !linked.has(i));
    const aloneTop = parts.length ? y + rowH + 50 : 40, cols = Math.max(6, Math.floor((parts.length ? worldW : W) / 110));
    alone.forEach((i, k) => { pos[i] = { x: 70 + (k % cols) * 110, y: aloneTop + 40 + Math.floor(k / cols) * 85 }; });
    worldH = alone.length ? aloneTop + 40 + Math.ceil(alone.length / cols) * 85 : Math.max(y + rowH, 200);
    if (alone.length) partBoxes.push({ x: 0, y: aloneTop - 30, w: 140 + (Math.min(cols, alone.length) - 1) * 110, h: worldH - aloneTop + 30, part: alone, alone: true });
    draw(edges, [...linked, ...alone], linked);
    if (alone.length) {
      const head = svgEl("text", { x: 30, y: aloneTop, class: "aloneHead" });
      head.textContent = `Not linked to anything (${alone.length})`;
      svg.insertBefore(head, svg.querySelector(".edges"));
      svg.insertBefore(svgEl("line", { x1: 30, y1: aloneTop + 8, x2: 30 + (Math.min(cols, alone.length) - 1) * 110 + 80, y2: aloneTop + 8, class: "aloneRule" }), svg.querySelector(".edges"));
    }
    drawBubbles();
    loners.textContent = !alone.length || showHints ? "" :
      "Accounts under \"Not linked to anything\" share nothing with your others, or only hints (show hints to see those).";
    place();
    drawMini();
    fit();
    sizeHubs();
  }
  /** Draws accounts and shared details (`order`: node indexes, shared details from N up, at `pos`) and `edges`.
   * Accounts not in `linked` are drawn as standing alone. */
  function draw(edges, order, linked) {
    const N = r.nodes.length;
    svg.replaceChildren();
    // The background: dragging it pans, clicking it shows the summary.
    svg.append(svgEl("rect", { x: -1e5, y: -1e5, width: 2e5, height: 2e5, fill: "transparent", class: "webBg" }));
    const edgeLayer = svgEl("g", { class: "edges" }), nodeLayer = svgEl("g", { class: "nodes" });
    svg.append(edgeLayer, nodeLayer);
    edgeEls = edges.map((e) => {
      const lv = linkLevel(e.bits, r);
      const line = svgEl("line", { stroke: lv.color, "stroke-width": e.hub ? Math.max(1.5, lv.width - 1.5) : lv.width, "stroke-linecap": "round", class: `link ${lv.cls}` });
      if (lv.cls === "hint") line.setAttribute("stroke-dasharray", "5 4");
      const hit = svgEl("line", { stroke: "transparent", "stroke-width": 12, class: "hit" });
      const tip = svgEl("title");
      tip.textContent = e.hub ? `${r.nodes[e.a].title}: ${e.hub.what}` : `${r.nodes[e.a].title} and ${r.nodes[e.b].title}: ${lv.name}`;
      hit.append(tip);
      hit.addEventListener("click", () => (e.hub ? showHub(e.hub) : showEdge(e.orig)));
      edgeLayer.append(line, hit);
      return { e, line, hit };
    });
    nodeEls = new Map();
    for (const i of order) {
      const g = svgEl("g", { class: "node", tabindex: "0" });
      if (i >= N) {
        // A shared detail: a label in a rounded box, edged in its link colour.
        const d = hubs[i - N], lv = linkLevel(d.bits, r);
        // The note in brackets ("a common provider") is left to the details pane.
        // Shown whole: a long one goes on two lines, the kind of tie over its value ("same email address" / the address).
        const text = plainLabel(d.what.replace(/\s*\([^()]*\)$/, ""), 80);
        const m = [...text].length > 28 && text.match(/^(same (?:email address|email domain|username|name|surname|date of birth|phone)|similar usernames)\s+(.+)$/);
        const rows = m ? [m[1], m[2]] : [text];
        const w = 12 + 6.1 * Math.max(...rows.map((s) => [...s].length)); // a first guess; sizeHubs() measures once it's on screen
        const h = rows.length > 1 ? 36 : 22;
        g.classList.add("hub");
        g.append(svgEl("rect", { x: -w / 2, y: -h / 2, width: w, height: h, rx: 11, fill: "#fff", stroke: lv.color, "stroke-width": 2 }));
        const label = svgEl("text", { y: 4, "text-anchor": "middle", class: "hubLabel" });
        if (rows.length > 1) {
          rows.forEach((s, n) => { const t = svgEl("tspan", { x: 0, y: n ? 11 : -3 }); t.textContent = s; label.append(t); });
        } else label.textContent = text;
        const tip = svgEl("title"); tip.textContent = `${d.what}: shared by ${d.acc.size} accounts`;
        g.append(label, tip);
        g.addEventListener("click", () => { if (!g.moved) showHub(d); });
        g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); showHub(d); } });
      } else {
        const nd = r.nodes[i];
        g.append(svgEl("circle", { r: 22, fill: "transparent" })); // the whole round area answers clicks, not just the icon's painted parts
        const gi = groupOf.get(i);
        if (gi !== undefined) g.append(svgEl("circle", { r: 22, fill: "none", stroke: GROUP_COLORS[gi % GROUP_COLORS.length], "stroke-width": 3, opacity: ".75" }));
        if (!linked.has(i)) g.classList.add("alone");
        const ic = (nd.kind === "login" && nd.website && siteIcon(nd.website, 28)) || icon(nd.kind === "identity" ? "identity" : "key", 28);
        ic.setAttribute("x", -14); ic.setAttribute("y", -14);
        const label = svgEl("text", { y: 32, "text-anchor": "middle", class: "label" });
        label.textContent = plainLabel(nd.title, 16);
        const tip = svgEl("title"); tip.textContent = nd.title;
        g.append(ic, label, tip);
        g.addEventListener("click", () => { if (!g.moved) showNode(i); });
        g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); showNode(i); } });
      }
      dragNode(g, i);
      nodeLayer.append(g);
      nodeEls.set(i, g);
    }
  }
  /** The rings view: account `c` in the middle, the details it shares in a ring around it, and the accounts that
   * share them in an outer ring: what else is exposed if this account leaks. */
  function renderRings(c) {
    const N = r.nodes.length;
    const mine = r.edges.filter((e) => (e.a === c || e.b === c) && (showHints || e.bits >= r.likely));
    const det = new Map();
    for (const e of mine) {
      const o = e.a === c ? e.b : e.a;
      for (const x of e.reasons) {
        let d = det.get(x.detail);
        if (!d) det.set(x.detail, (d = { id: x.detail, what: x.what, bits: x.bits, acc: new Set([c]) }));
        d.acc.add(o);
      }
    }
    hubs = [...det.values()].sort((a, b) => b.bits - a.bits || b.acc.size - a.acc.size);
    const edges = [];
    hubs.forEach((d, k) => {
      d.at = N + k;
      edges.push({ a: c, b: d.at, bits: d.bits, hub: d });
      for (const o of d.acc) if (o !== c) edges.push({ a: o, b: d.at, bits: d.bits, hub: d });
    });
    const others = [...new Set(mine.map((e) => (e.a === c ? e.b : e.a)))];
    const R1 = Math.max(170, (hubs.length * 190) / (2 * Math.PI));
    const R2 = Math.max(R1 + 190, (others.length * 100) / (2 * Math.PI));
    pos = [];
    pos[c] = { x: 0, y: 0 };
    hubs.forEach((d, k) => {
      d.angle = (2 * Math.PI * k) / Math.max(hubs.length, 1) - Math.PI / 2;
      pos[d.at] = { x: R1 * Math.cos(d.angle), y: R1 * Math.sin(d.angle) };
    });
    // Each account goes out beyond the details it shares (weighted by how much each gives away), then they're
    // nudged apart so none sit on top of each other.
    const want = others.map((o) => {
      let sx = 0, sy = 0;
      for (const d of hubs) if (d.acc.has(o)) { sx += Math.cos(d.angle) * d.bits; sy += Math.sin(d.angle) * d.bits; }
      return { o, t: Math.atan2(sy, sx) };
    }).sort((a, b) => a.t - b.t);
    const gap = Math.min((2 * Math.PI) / Math.max(want.length, 1), 100 / R2);
    for (let k = 1; k < want.length; k++) want[k].t = Math.max(want[k].t, want[k - 1].t + gap);
    const over = want.length > 1 ? want[want.length - 1].t - (want[0].t + 2 * Math.PI - gap) : 0;
    if (over > 0) want.forEach((w, k) => { w.t -= (over * k) / (want.length - 1); });
    for (const { o, t } of want) pos[o] = { x: R2 * Math.cos(t), y: R2 * Math.sin(t) };
    partBoxes = []; bubbleLayer = null;
    const all = [c, ...hubs.map((d) => d.at), ...others];
    draw(edges, all, new Set(all));
    // Guide rings, and the account in the middle marked.
    const under = svg.querySelector(".edges");
    for (const R of others.length ? [R1, R2] : [R1]) svg.insertBefore(svgEl("circle", { r: R, fill: "none", class: "ringGuide" }), under);
    nodeEls.get(c).insertBefore(svgEl("circle", { r: 28, class: "ringCentre" }), nodeEls.get(c).firstChild);
    loners.textContent = "";
    place();
    drawMini();
    fit();
    sizeHubs();
  }
  /** The overview, shown when zoomed out too far to read: each set of linked accounts as one labelled patch. Click
   * one to zoom into it. */
  function drawBubbles() {
    const N = r.nodes.length;
    bubbleLayer = svgEl("g", { class: "bubbles" });
    for (const b of partBoxes) {
      const accts = b.part.filter((i) => i < N);
      if (!accts.length) continue;
      let caption, main;
      if (b.alone) caption = main = "share nothing with the rest";
      else {
        // What ties it together most: its most shared details.
        const tie = hubs.filter((d) => b.part.includes(d.at)).sort((x, y) => y.acc.size - x.acc.size || y.bits - x.bits).slice(0, 2);
        const whats = tie.length ? tie.map((d) => d.what.replace(/\s*\([^()]*\)$/, ""))
          : [(r.edges.find((e) => b.part.includes(e.a) && b.part.includes(e.b)) || { reasons: [{ what: "" }] }).reasons[0].what];
        caption = whats.join(" · ");
        main = whats[0]; // the patch shows the main tie in full; the tooltip has all of them

      }
      const gi = accts.map((i) => groupOf.get(i)).find((x) => x !== undefined);
      const color = b.alone ? "#8e99ab" : gi !== undefined ? GROUP_COLORS[gi % GROUP_COLORS.length] : "#5c6878";
      const g = svgEl("g", { class: "bubble", tabindex: "0" });
      const inset = Math.min(b.w, b.h) * 0.06;
      g.append(svgEl("rect", { x: b.x + inset, y: b.y + inset, width: b.w - 2 * inset, height: b.h - 2 * inset, rx: Math.min(b.w, b.h) / 4,
        fill: color, "fill-opacity": ".14", stroke: color, "stroke-width": 2, "vector-effect": "non-scaling-stroke" }));
      const count = svgEl("text", { x: b.x + b.w / 2, y: b.y + b.h / 2, "text-anchor": "middle", class: "bubbleCount" });
      count.textContent = b.alone ? `${accts.length} not linked` : `${accts.length} accounts`;
      const cap = svgEl("text", { x: b.x + b.w / 2, y: b.y + b.h / 2, "text-anchor": "middle", class: "bubbleCaption" });
      // fitBubbles() lays these out to the patch: the kind of tie on one line, its value wrapped below.
      Object.assign(g.dataset, { long: count.textContent, short: String(accts.length), caption: plainLabel(main, 200),
        cx: String(b.x + b.w / 2), cy: String(b.y + b.h / 2), width: String(b.w * 0.82), height: String(b.h * 0.8) });
      const tip = svgEl("title"); tip.textContent = `${count.textContent}: ${caption}. Click to zoom in.`;
      g.append(count, cap, tip);
      const go = () => { const w = Math.max(b.w, b.h / ratio()); setView({ x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - (w * ratio()) / 2, w, h: w * ratio() }); };
      g.addEventListener("click", go);
      g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } });
      bubbleLayer.append(g);
    }
    svg.append(bubbleLayer);
  }
  /** Zoomed out past reading (an account's icon under 12 pixels): the overview's patches over a faded web. */
  function showOverview() {
    const px = svg.getBoundingClientRect().width || W;
    const scale = view.w / px; // drawing units per pixel
    const on = mode === "web" && !!bubbleLayer && bubbleLayer.childElementCount > 1 && 28 / scale < 12;
    svg.classList.toggle("overview", on);
    if (bubbleLayer) bubbleLayer.style.fontSize = `${(12 * scale).toFixed(1)}px`;
    if (on) fitBubbles();
  }
  /** Each overview label within its patch (measured, so only while shown). The count on top; under it the kind of
   * tie ("same email address") and its value, wrapped over as many lines as the patch has room for, breaking before
   * the "@" of an email, or else after ".", "_", "-" or a space, where it can. Only a value too long for every line gets a "…". */
  function fitBubbles() {
    const fs = parseFloat(bubbleLayer.style.fontSize) || 12; // drawing units per em
    for (const g of bubbleLayer.children) {
      const room = +g.dataset.width, tall = +g.dataset.height, cx = +g.dataset.cx, cy = +g.dataset.cy;
      const count = g.querySelector(".bubbleCount"), cap = g.querySelector(".bubbleCaption");
      count.textContent = g.dataset.long;
      if (count.getComputedTextLength() > room) count.textContent = g.dataset.short;
      cap.replaceChildren();
      const line = (text) => { const t = svgEl("tspan", { x: cx }); t.textContent = text; cap.append(t); return t; };
      const width = (t) => t.getComputedTextLength();
      // Lines that fit under the count (1.6em) in the patch's height, 1.25em each, at most 4.
      const maxLines = Math.max(0, Math.min(4, Math.floor((tall - 2.2 * fs) / (1.25 * fs))));
      const lines = [];
      if (maxLines && count.textContent !== g.dataset.short) {
        const m = g.dataset.caption.match(/^(same (?:email address|email domain|username|name|surname|date of birth|phone)|similar usernames|share nothing with the rest)(?:\s+(.+))?$/);
        const kind = m ? m[1] : "", value = m ? (m[2] || "") : g.dataset.caption;
        if (kind) lines.push(kind);
        const gs = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].map((x) => x.segment);
        const probe = line("");
        let at = 0;
        while (at < gs.length && lines.length < maxLines) {
          const last = lines.length === maxLines - 1;
          let end = at, brk = -1, beforeAt = -1;
          for (let k = at + 1; k <= gs.length; k++) {
            probe.textContent = gs.slice(at, k).join("") + (last && k < gs.length ? "…" : "");
            if (width(probe) > room) break;
            end = k;
            if (/[._\- ]/.test(gs[k - 1])) brk = k;
            if (gs[k] === "@") beforeAt = k;
          }
          if (beforeAt > at) brk = beforeAt; // "name" / "@site.com" reads best
          if (end === at) break; // not even one character fits
          if (!last && end < gs.length && brk > at) end = brk;
          lines.push(gs.slice(at, end).join("").trim() + (last && end < gs.length ? "…" : ""));
          at = end;
        }
        probe.remove();
        for (const text of lines) line(text);
        // The kind alone, wider than the patch, says nothing: drop the caption.
        if ([...cap.children].some((t) => width(t) > room)) { cap.replaceChildren(); lines.length = 0; }
      }
      // Centre the block: count (1.6em, the caption's font is 1em) then the lines.
      const block = 1.6 * fs + lines.length * 1.25 * fs;
      const top = cy - block / 2;
      count.setAttribute("y", String(top + 1.3 * fs));
      [...cap.children].forEach((t, n) => t.setAttribute("y", String(top + 1.6 * fs + (n + 1) * 1.25 * fs - 0.25 * fs)));
      cap.style.display = lines.length ? "" : "none";
    }
  }
  /** The details that hold the most accounts together: for each set of strongly linked accounts (3 or more), which
   * single shared detail, changed on all but one of the accounts that have it, splits off the most of them. In
   * graph terms, the bridges and cut points between the accounts, one detail at a time. */
  function chokePoints() {
    const strong = r.edges.filter((e) => e.bits >= r.likely);
    const up = r.nodes.map((_, i) => i);
    const find = (x) => (up[x] === x ? x : (up[x] = find(up[x])));
    for (const e of strong) up[find(e.a)] = find(e.b);
    const clusters = new Map();
    for (const e of strong) for (const i of [e.a, e.b]) { const k = find(i); if (!clusters.has(k)) clusters.set(k, new Set()); clusters.get(k).add(i); }
    const fixes = [], stuck = [];
    for (const set of clusters.values()) {
      if (set.size < 3) continue;
      const members = [...set];
      const inner = strong.filter((e) => set.has(e.a));
      const details = new Map();
      for (const e of inner) for (const x of e.reasons) if (!details.has(x.detail)) details.set(x.detail, x);
      let any = false;
      for (const [id, x] of details) {
        const p = new Map(members.map((i) => [i, i]));
        const f = (v) => { while (p.get(v) !== v) v = p.get(v); return v; };
        for (const e of inner) {
          const left = e.bits - e.reasons.filter((y) => y.detail === id).reduce((t, y) => t + y.bits, 0);
          if (left >= r.likely) p.set(f(e.a), f(e.b));
        }
        const sizes = new Map();
        for (const i of members) { const k = f(i); sizes.set(k, (sizes.get(k) || 0) + 1); }
        const freed = members.length - Math.max(...sizes.values());
        if (!freed) continue;
        any = true;
        const carriers = new Set();
        for (const e of r.edges) if (e.reasons.some((y) => y.detail === id)) for (const i of [e.a, e.b]) if (set.has(i)) carriers.add(i);
        fixes.push({ id, what: x.what, size: members.length, freed, carriers: [...carriers] });
      }
      if (!any) stuck.push(members.length);
    }
    fixes.sort((a, b) => b.freed - a.freed || a.carriers.length - b.carriers.length);
    return { fixes, stuck };
  }
  const chokes = chokePoints();
  function showFix(c) {
    if (mode !== "web") { mode = "web"; render(); setRingsBtn(); }
    const lines = new Set(edgeEls.map((x) => x.e).filter((e) => (e.hub && e.hub.id === c.id) || (e.orig && e.orig.reasons.some((y) => y.detail === c.id))));
    const keep = new Set(c.carriers);
    for (const e of lines) { keep.add(e.a); keep.add(e.b); }
    focusOn(keep, lines);
    const near = c.carriers.filter((k) => nodeEls.has(k)).map((k) => pos[k]);
    if (near.length) lookAt({ x: near.reduce((t, p) => t + p.x, 0) / near.length, y: near.reduce((t, p) => t + p.y, 0) / near.length });
    picker.value = "";
    const accts = [...c.carriers].sort((a, b) => r.nodes[a].title.localeCompare(r.nodes[b].title));
    details.replaceChildren(
      h("div", { class: "webHead" }, h("b", { text: `${c.what[0].toUpperCase()}${c.what.slice(1)}` })),
      h("p", { text: `${accts.length} accounts in a group of ${c.size} have this. Change it on all but one of them (a made-up identity, ` +
        `another email of its own) and ${c.freed} ${c.freed === 1 ? "account is" : "accounts are"} no longer tied to the rest.` }),
      h("div", { class: "webAccts" }, ...accts.map((i) => h("div", {}, h("span", { text: r.nodes[i].title }), openBtn(i)))),
      h("p", {}, h("a", { href: "#", text: "Back to the summary", onclick: (ev) => { ev.preventDefault(); showSummary(); } })));
  }
  /** Fits each shared detail's box to its text as drawn (only possible once the web is on screen). */
  function sizeHubs() {
    if (!svg.isConnected) return;
    for (const g of svg.querySelectorAll(".node.hub")) {
      const t = g.querySelector("text"), rect = g.querySelector("rect");
      const spans = t.querySelectorAll("tspan");
      const w = (spans.length ? Math.max(...[...spans].map((s) => s.getComputedTextLength())) : t.getComputedTextLength()) + 18;
      rect.setAttribute("x", -w / 2); rect.setAttribute("width", w);
    }
  }
  function place() {
    for (const [i, g] of nodeEls) g.setAttribute("transform", `translate(${pos[i].x.toFixed(1)} ${pos[i].y.toFixed(1)})`);
    for (const { e, line, hit } of edgeEls) for (const l of [line, hit]) {
      l.setAttribute("x1", pos[e.a].x); l.setAttribute("y1", pos[e.a].y); l.setAttribute("x2", pos[e.b].x); l.setAttribute("y2", pos[e.b].y);
    }
  }
  /** Drag an account to move it (its lines follow); a click without moving shows its details. */
  function dragNode(g, i) {
    g.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation(); ev.preventDefault(); // dragging an account moves it, not the view
      g.moved = false;
      const m = svg.getScreenCTM().inverse(), start = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
      const from = { ...pos[i] };
      const move = (mv) => {
        const pt = new DOMPoint(mv.clientX, mv.clientY).matrixTransform(m);
        if (Math.hypot(pt.x - start.x, pt.y - start.y) > 3) g.moved = true;
        pos[i] = { x: from.x + pt.x - start.x, y: from.y + pt.y - start.y };
        place();
      };
      const up = () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); if (g.moved) drawMini(); };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
    });
  }
  /** Fades everything but `keep` (node indexes) and the lines between them; null shows all. */
  function focusOn(keep, lines) {
    for (const [i, g] of nodeEls) g.classList.toggle("dim", !!keep && !keep.has(i));
    for (const { e, line } of edgeEls) line.classList.toggle("dim", !!lines && !lines.has(e));
  }
  const reasonList = (e) => h("ul", {}, ...e.reasons.map((x) => h("li", { text: `${x.what} (${x.bits} bits)` })));
  const openBtn = (i) => h("button", { class: "small", text: "Open", title: `Open ${r.nodes[i].title}`, onclick: () => open(r.nodes[i].id) });
  function showNode(i) {
    if (mode === "rings" && i !== ringsAt) { ringsAt = i; render(); }
    // Every link of this account, hints included, whether or not they're drawn.
    const mine = r.edges.filter((e) => e.a === i || e.b === i).sort((x, y) => y.bits - x.bits);
    // Its own lines, and every line of a shared detail it has: the accounts it shares that with are tied to it through it.
    const lines = edgeEls.map((x) => x.e).filter((e) => e.a === i || e.b === i || (e.hub && e.hub.acc.has(i)));
    const keep = new Set([i, ...mine.map((e) => (e.a === i ? e.b : e.a)), ...lines.flatMap((e) => [e.a, e.b])]);
    if (mode === "rings") focusOn(null, null);
    else focusOn(keep, new Set(lines));
    // Centre on the account and what its drawn lines reach (hints that aren't drawn don't count).
    const near = [i, ...lines.flatMap((e) => [e.a, e.b])].filter((k) => nodeEls.has(k)).map((k) => pos[k]);
    if (near.length && mode === "web") lookAt({ x: near.reduce((t, p) => t + p.x, 0) / near.length, y: near.reduce((t, p) => t + p.y, 0) / near.length });
    picker.value = String(i);
    details.replaceChildren(
      h("div", { class: "webHead" }, h("b", { text: r.nodes[i].title || "(untitled)" }), openBtn(i)),
      ...(mine.length ? [] : [h("p", { text: "Nothing ties this account to your others. Keep it that way: give it details of its own." })]),
      ...mine.map((e) => {
        const other = e.a === i ? e.b : e.a, lv = linkLevel(e.bits, r);
        return h("div", { class: `webLink ${lv.cls}` }, h("div", {}, h("b", { text: r.nodes[other].title }), ` – ${lv.name} (${e.bits} bits)`), reasonList(e));
      }));
  }
  function showHub(d) {
    const lv = linkLevel(d.bits, r);
    const accts = [...d.acc].sort((a, b) => r.nodes[a].title.localeCompare(r.nodes[b].title));
    focusOn(new Set([d.at, ...accts]), new Set(edgeEls.map((x) => x.e).filter((e) => e.hub === d)));
    details.replaceChildren(
      h("div", { class: "webHead" }, h("b", { text: `${d.what[0].toUpperCase()}${d.what.slice(1)}` })),
      h("p", { text: `${accts.length} accounts share this, worth ${d.bits} bits: ` + (lv.cls === "hint"
        ? "on its own, only a hint that they're the same person."
        : `on its own, enough to make them ${lv.name}. Giving some of them a detail of their own (a made-up identity, another email) breaks the tie.`) }),
      h("div", { class: "webAccts" }, ...accts.map((i) => h("div", {}, h("span", { text: r.nodes[i].title }), openBtn(i)))));
  }
  function showEdge(e) {
    const lv = linkLevel(e.bits, r);
    focusOn(new Set([e.a, e.b]), new Set(edgeEls.map((x) => x.e).filter((x) => x.orig === e)));
    details.replaceChildren(
      h("div", { class: "webHead" }, h("b", { text: `${r.nodes[e.a].title} and ${r.nodes[e.b].title}` })),
      h("div", { class: `webLink ${lv.cls}` }, h("div", { text: `${lv.name[0].toUpperCase()}${lv.name.slice(1)}: ${e.bits} bits` }), reasonList(e)));
  }
  function showSummary() {
    focusOn(null, null);
    picker.value = "";
    const fixList = chokes.fixes.length ? [
      h("p", { class: "webSub" }, h("b", { text: "Fix these first" })),
      ...chokes.fixes.slice(0, 6).map((c) => h("div", { class: "webFix" },
        h("div", {}, h("b", { text: plainLabel(c.what, 60) })),
        h("div", { class: "note", text: `On ${c.carriers.length} accounts. Change it on all but one and ${c.freed} of a group of ${c.size} are no longer tied to the rest.` }),
        h("button", { class: "small", type: "button", text: "Show", onclick: () => showFix(c) }))),
    ] : [];
    const stuckNote = chokes.stuck.length ? [h("p", { class: "note", text: (chokes.stuck.length === 1 ? `A group of ${chokes.stuck[0]} accounts` : `${chokes.stuck.length} groups`) +
      " can't be split by changing one detail: their accounts share several things each. Pick an account and use the rings view to see them all." })] : [];
    details.replaceChildren(...fixList, ...stuckNote,
      r.groups.length
        ? h("p", { text: `${r.groups.length === 1 ? "One group" : `${r.groups.length} groups`} of accounts could be tied together:` })
        : h("p", { text: "No accounts could be tied together by what they share." }),
      ...r.groups.map((g, gi) => h("div", { class: "webGroup", style: `border-left-color: ${GROUP_COLORS[gi % GROUP_COLORS.length]}` },
        g.map((i) => r.nodes[i].title || "(untitled)").join(", "))),
      h("p", { class: "note", text: "Click an account or a line to see what links them. A made-up identity, or an email of its own, unties an account." }));
  }
  // ---- the view: drag the background to pan, the wheel to zoom (at the pointer), buttons to zoom and fit.
  function setView(v) {
    const b = bounds(), maxW = Math.max(b.w, b.h * (1 / ratio())) * 1.6;
    const w = Math.min(Math.max(240, maxW), Math.max(240, v.w)), h = w * ratio();
    // Clamped: keep the middle of what was asked for.
    view = w === v.w ? { x: v.x, y: v.y, w, h } : { x: v.x + v.w / 2 - w / 2, y: v.y + v.h / 2 - h / 2, w, h };
    svg.setAttribute("viewBox", `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`);
    miniBox.setAttribute("x", view.x); miniBox.setAttribute("y", view.y);
    miniBox.setAttribute("width", view.w); miniBox.setAttribute("height", view.h);
    showOverview();
  }
  /** Where everything drawn is (accounts may have been dragged anywhere), with room for labels. */
  function bounds() {
    const pts = [...nodeEls.keys()].map((i) => pos[i]);
    if (!pts.length) return { x: 0, y: 0, w: W, h: VIEW_H };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x = Math.min(...xs) - 70, y = Math.min(...ys) - 40;
    return { x, y, w: Math.max(...xs) + 70 - x, h: Math.max(...ys) + 50 - y };
  }
  // ---- the minimap, top right: every cluster small, and a box for what the view shows. Click or drag in it to go there.
  const mini = svgEl("svg", { class: "webMini", "aria-hidden": "true" });
  const miniDots = svgEl("g");
  const miniBox = svgEl("rect", { class: "miniBox", fill: "rgba(59,120,216,.12)", stroke: "#3b78d8", "vector-effect": "non-scaling-stroke", "stroke-width": 1.5 });
  mini.append(miniDots, miniBox);
  function drawMini() {
    const b = bounds(), side = Math.max(b.w, b.h * (160 / 100));
    mini.setAttribute("viewBox", `${b.x + b.w / 2 - side / 2} ${b.y + b.h / 2 - side * (100 / 160) / 2} ${side} ${side * (100 / 160)}`);
    miniDots.replaceChildren();
    for (const { e } of edgeEls) {
      miniDots.append(svgEl("line", { x1: pos[e.a].x, y1: pos[e.a].y, x2: pos[e.b].x, y2: pos[e.b].y, stroke: linkLevel(e.bits, r).color,
        "stroke-width": 1, "vector-effect": "non-scaling-stroke", opacity: ".5" }));
    }
    const dot = side / 70;
    for (const i of nodeEls.keys()) {
      const gi = groupOf.get(i), hub = i >= r.nodes.length;
      miniDots.append(svgEl("circle", { cx: pos[i].x, cy: pos[i].y, r: hub ? dot * 0.7 : dot,
        fill: hub ? "#fff" : gi !== undefined ? GROUP_COLORS[gi % GROUP_COLORS.length] : "#5c6878", stroke: hub ? "#1d2b45" : "none", "vector-effect": "non-scaling-stroke" }));
    }
  }
  mini.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation(); ev.preventDefault();
    const go = (mv) => {
      const p = new DOMPoint(mv.clientX, mv.clientY).matrixTransform(mini.getScreenCTM().inverse());
      setView({ ...view, x: p.x - view.w / 2, y: p.y - view.h / 2 });
    };
    go(ev);
    const up = () => { document.removeEventListener("pointermove", go); document.removeEventListener("pointerup", up); };
    document.addEventListener("pointermove", go);
    document.addEventListener("pointerup", up);
  });
  /** Everything in view, with a margin. */
  function fit() {
    const b = bounds(), w = Math.max(b.w, b.h * (1 / ratio()));
    setView({ x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - (w * ratio()) / 2, w, h: w * ratio() });
  }
  /** Zooms by `f` keeping the point `at` (in drawing units) where it is on screen. */
  function zoom(f, at = { x: view.x + view.w / 2, y: view.y + view.h / 2 }) {
    const w = view.w * f, h = view.h * f;
    setView({ x: at.x - (at.x - view.x) * f, y: at.y - (at.y - view.y) * f, w, h });
  }
  /** Centres the view on a point, zooming in if it's too far out to read. */
  function lookAt(p) {
    const w = Math.min(view.w, 900);
    setView({ x: p.x - w / 2, y: p.y - (w * ratio()) / 2, w, h: w * ratio() });
  }
  const toDrawing = (cx, cy) => new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());
  svg.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault(); // no text selection while dragging
    const start = { x: ev.clientX, y: ev.clientY }, from = { ...view };
    const scale = view.w / svg.getBoundingClientRect().width;
    let moved = false;
    svg.classList.add("panning");
    const move = (mv) => {
      if (Math.hypot(mv.clientX - start.x, mv.clientY - start.y) > 3) moved = true;
      setView({ ...from, x: from.x - (mv.clientX - start.x) * scale, y: from.y - (mv.clientY - start.y) * scale });
    };
    const up = () => {
      svg.classList.remove("panning");
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
      if (!moved) showSummary();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });
  svg.addEventListener("wheel", (ev) => { ev.preventDefault(); zoom(ev.deltaY > 0 ? 1.15 : 1 / 1.15, toDrawing(ev.clientX, ev.clientY)); }, { passive: false });
  scroller.append(mini);
  const zoomBtns = h("span", { class: "webZoom" },
    h("button", { class: "small", type: "button", text: "+", title: "Zoom in", "aria-label": "Zoom in", onclick: () => zoom(1 / 1.4) }),
    h("button", { class: "small", type: "button", text: "−", title: "Zoom out", "aria-label": "Zoom out", onclick: () => zoom(1.4) }),
    h("button", { class: "small", type: "button", text: "Fit", title: "Show everything", onclick: () => fit() }));

  // Find any account by name, drawn or not.
  const order = r.nodes.map((_, i) => i).sort((a, b) => r.nodes[a].title.localeCompare(r.nodes[b].title));
  const picker = h("select", { "aria-label": "Look up an account", onchange: () => (picker.value === "" ? showSummary() : showNode(+picker.value)) },
    h("option", { value: "", text: `Look up an account (${n})…` }), ...order.map((i) => h("option", { value: String(i), text: plainLabel(r.nodes[i].title, 40) })));
  // Rings view: the picked account (or the most linked one) in the middle.
  const ringsBtn = h("button", { type: "button", class: "ringsBtn", onclick: () => {
    if (mode === "rings") { const at = ringsAt; mode = "web"; render(); setRingsBtn(); showNode(at); return; }
    let at = picker.value === "" ? -1 : +picker.value;
    if (at < 0) {
      const deg = r.nodes.map((_, i) => r.edges.filter((e) => (e.a === i || e.b === i) && e.bits >= r.likely).length);
      at = deg.indexOf(Math.max(...deg));
    }
    mode = "rings"; ringsAt = at; render(); setRingsBtn(); showNode(at);
  } });
  function setRingsBtn() {
    ringsBtn.textContent = mode === "rings" ? "Back to the web" : "Rings view";
    ringsBtn.title = mode === "rings" ? "Show all accounts again" : "The picked account in the middle, what it shares around it, and who else shares it";
  }
  setRingsBtn();
  const hints = h("input", { type: "checkbox", id: "webHints" });
  hints.checked = showHints;
  hints.addEventListener("change", () => { showHints = hints.checked; render(); showSummary(); });
  render(); showSummary();

  const legend = h("div", { class: "webLegend" },
    ...[[r.linked, `same person (${r.linked}+ bits)`], [r.likely, `likely (${r.likely}+ bits)`], [0, "a hint"]].map(([b, t]) => {
      const lv = linkLevel(b, r);
      const s = svgEl("svg", { width: 28, height: 10, "aria-hidden": "true" });
      const l = svgEl("line", { x1: 2, y1: 5, x2: 26, y2: 5, stroke: lv.color, "stroke-width": lv.width });
      if (lv.cls === "hint") l.setAttribute("stroke-dasharray", "5 4");
      s.append(l);
      return h("span", {}, s, t);
    }),
    h("span", { class: "webHintsToggle" }, hints, h("label", { for: "webHints", text: "Show hints" })));
  return {
    tools: h("div", { class: "webTools" }, picker, ringsBtn, zoomBtns),
    view: scroller,
    side: h("div", { class: "webSide" }, legend, loners, details),
    note: h("p", { class: "note", text: "Bits measure how much a shared detail narrows down who you are: 33 bits picks one person out of 8 billion. " +
      "They're rough estimates (names by US Census counts). Passwords aren't compared, and nothing leaves this device." }),
    ready: () => { fit(); sizeHubs(); }, // once the web is on screen and has its real size
  };
}
