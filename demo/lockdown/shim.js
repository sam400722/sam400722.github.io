// lockDown in a browser: the real app's page (index.html, app.js, web.js, style.css, unchanged) with Tauri's
// window.__TAURI__ answered here instead of by Rust. The vault is made up and lives in this page's memory only:
// nothing is saved, nothing is sent. The analysis, identities and password rules are ports of the Rust
// (links.rs, identity.rs, lockdown_core); anything that needs files, the clipboard's contents or the operating
// system says so instead of pretending.
"use strict";
(() => {
  if (/connections\.html$/.test(location.pathname)) return; // that window uses the main window's vault
  const D = window.LD_DATA;
  const now = () => Date.now();
  const rand = (n) => { const a = new Uint32Array(2); crypto.getRandomValues(a); return Math.floor(((a[0] * 2 ** 21) + (a[1] >>> 11)) / 2 ** 53 * n); };
  const chars = (s) => Array.from(s);
  const isCtl = (c) => /\p{Cc}/u.test(c);
  const NOT_HERE = (what) => `${what} needs the desktop app: this browser demo has no files, no system settings and no network`;

  // ------------------------------------------------------------------ names (names.rs)
  const firstW = new Map(), surW = new Map();
  for (const [n, w] of D.female.concat(D.male)) { const l = n.toLowerCase(); firstW.set(l, (firstW.get(l) || 0) + w); }
  for (const [n, c] of D.surnames) { const l = n.toLowerCase(); if (!surW.has(l)) surW.set(l, c); }

  // ------------------------------------------------------------------ links.rs
  const LINKED = 33, LIKELY = 20, SHOWN = 8;
  const invisible = (c) => /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(c);
  const clean = (s) => chars(s).filter((c) => !invisible(c)).map((c) => {
    const p = c.codePointAt(0);
    return p >= 0xff01 && p <= 0xff5e ? String.fromCodePoint(p - 0xfee0) : p === 0x3000 ? " " : c;
  }).join("");
  const shown = (s) => {
    let out = "", marks = 0, count = 0;
    for (const c of chars(clean(s))) {
      const mark = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/.test(c);
      marks = mark ? marks + 1 : 0;
      if (marks > 3 || isCtl(c)) continue;
      if (count === 60) { out += "…"; break; }
      out += c; count++;
    }
    return out;
  };
  const normName = (n) => clean(n).trim().toLowerCase().replace(/[-_.]/g, " ").split(/\s+/).filter(Boolean).join(" ");
  const firstNameBits = (n) => { const w = firstW.get(n.toLowerCase()) || 0; return w === 0 ? 16.6 : -Math.log2(w / 200000); };
  const surnameBits = (n) => { const c = surW.get(n.toLowerCase()); return c ? -Math.log2(c / 295000000) : 19.9; };
  const knownName = (w) => { const l = w.toLowerCase(); return firstW.has(l) ? firstNameBits(w) : surW.has(l) ? surnameBits(w) : null; };
  const isAscii = (s) => /^[\x00-\x7f]*$/.test(s);
  const isAlnum = (c) => /[\p{Alphabetic}\p{N}]/u.test(c);
  const isAlpha = (c) => /\p{Alphabetic}/u.test(c);
  const utf8Len = (s) => new TextEncoder().encode(s).length;
  function lettersBits(run) {
    if (!isAscii(run) || run.length > 32) return Math.min(2 * chars(run).length, 40);
    if (run.length >= 3) { const b = knownName(run); if (b != null) return b; }
    let best = null;
    for (let i = 1; i < run.length; i++) {
      const a = run.slice(0, i), b = run.slice(i);
      if (b.length < 3) continue;
      const first = a.length === 1 ? 4.7 : a.length >= 3 ? knownName(a) : null, last = knownName(b);
      if (first != null && last != null) best = best == null ? first + last : Math.min(best, first + last);
    }
    return best == null ? 2 * chars(run).length : best;
  }
  function handleBits(h) {
    if (chars(h).length > 64) return 40;
    h = h.toLowerCase();
    let bits = 0;
    const runs = [];
    for (const c of chars(h)) {
      const digit = /[0-9]/.test(c);
      if (!isAlnum(c)) { bits += 0.5; runs.push([digit, ""]); continue; }
      const last = runs[runs.length - 1];
      if (last && last[0] === digit) last[1] += c; else runs.push([digit, c]);
    }
    for (const [digit, run] of runs) {
      if (!run) continue;
      if (digit) {
        const year = run.length === 4 && +run >= 1940 && +run <= 2015;
        bits += year || run.length === 2 ? 6 : 3.3 * run.length;
      } else bits += lettersBits(run);
    }
    return Math.min(bits, 40);
  }
  const BIG = { "gmail.com": 2, "googlemail.com": 2, "outlook.com": 3, "hotmail.com": 3, "live.com": 3.5, "yahoo.com": 4, "icloud.com": 4, "me.com": 5,
    "aol.com": 6, "gmx.com": 7, "gmx.de": 6, "web.de": 6, "mail.ru": 5, "yandex.ru": 5, "proton.me": 9, "protonmail.com": 9, "pm.me": 10, "tuta.com": 12,
    "tutanota.com": 12, "fastmail.com": 12, "anonaddy.me": 11, "anonaddy.com": 11, "addy.io": 11, "simplelogin.com": 11, "aleeas.com": 11, "duck.com": 9,
    "ymail.com": 6, "msn.com": 6, "hotmail.co.uk": 6, "outlook.de": 7, "outlook.fr": 7, "live.co.uk": 7, "gmx.net": 6, "gmx.at": 8, "t-online.de": 7,
    "orange.fr": 7, "free.fr": 7, "libero.it": 7, "comcast.net": 7, "verizon.net": 8, "att.net": 8, "qq.com": 4, "163.com": 5, "naver.com": 6, "zoho.com": 10,
    "hey.com": 12, "mailbox.org": 12, "posteo.de": 12, "disroot.org": 13, "riseup.net": 13, "protonmail.ch": 10, "proton.ch": 10, "tuta.io": 12,
    "tutamail.com": 12, "keemail.me": 13, "passmail.net": 9, "passmail.com": 9, "passinbox.com": 10, "passfwd.com": 10, "simplelogin.fr": 11, "slmail.me": 11,
    "simplelogin.co": 11, "8alias.com": 11, "8shield.net": 11, "dralias.com": 11, "silomails.com": 11, "slmails.com": 11, "mozmail.com": 9,
    "privaterelay.appleid.com": 6, "4wrd.cc": 11, "mailer.me": 11, "anonaddy.net": 11 };
  function domainBits(d) {
    if (d in BIG) return [BIG[d], "a common provider"];
    if (Object.keys(BIG).some((x) => d.endsWith("." + x))) return [30, "yours alone"];
    return [22, "few people use it"];
  }
  const digits = (s) => s.replace(/[^0-9]/g, "");
  function tokens(p) {
    const out = [];
    const handle = (h) => {
      h = clean(h).trim().toLowerCase();
      if (!h) return;
      const bits = handleBits(h);
      out.push({ key: "h:" + h, group: "handle", bits, what: `same username "${shown(h)}"` });
      const stem = chars(h).filter(isAlpha).join(""), n = chars(stem).length;
      if (n >= 4 && stem !== h) out.push({ key: "s:" + stem, group: "handle", bits: Math.max(lettersBits(stem) - 2, 0), what: `similar usernames ("${shown(stem)}")` });
      else if (stem === h && n >= 4) out.push({ key: "s:" + stem, group: "handle", bits: Math.max(bits - 2, 0), what: `similar usernames ("${shown(stem)}")` });
    };
    const email = (e) => {
      e = clean(e).trim().toLowerCase();
      const at = e.lastIndexOf("@");
      if (at < 0) return;
      const local = e.slice(0, at), domain = e.slice(at + 1);
      if (!local || !domain.includes(".")) return;
      out.push({ key: "e:" + e, group: "email", bits: LINKED, what: `same email address ${shown(e)}` });
      const [b, why] = domainBits(domain);
      out.push({ key: "d:" + domain, group: "domain", bits: b, what: `same email domain ${shown(domain)} (${why})` });
      handle(local);
    };
    for (const [name, value] of p.fields) {
      const n = normName(name), v = clean(value).trim();
      if (!v) continue;
      if (["username", "user name", "user", "login", "handle", "user id", "screen name"].includes(n)) { v.includes("@") ? email(v) : handle(v); }
      else if (["email", "e mail", "email address", "e mail address"].includes(n)) email(v);
      else if (n === "full name" || n === "name") {
        const parts = v.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          const f = parts[0], l = parts[parts.length - 1];
          out.push({ key: "n:" + v.toLowerCase(), group: "name", bits: Math.min(firstNameBits(f) + surnameBits(l), LINKED), what: `same name ${shown(v)}` });
          out.push({ key: "l:" + l.toLowerCase(), group: "name", bits: surnameBits(l), what: `same surname ${shown(l)}` });
        }
      } else if (["date of birth", "birthday", "birth date", "dob"].includes(n)) {
        const d = digits(v);
        if (d.length >= 6) out.push({ key: "b:" + d, group: "birth", bits: 14.4, what: `same date of birth ${shown(v)}` });
      } else if (["phone", "phone number", "mobile", "telephone"].includes(n)) {
        const d = digits(v);
        if (d.length >= 7) out.push({ key: "p:" + d.slice(Math.max(0, d.length - 9)), group: "phone", bits: LINKED, what: "same phone number" });
      } else if (n === "address") out.push({ key: "a:" + normName(v), group: "address", bits: 25, what: "same address" });
      else if (n.includes("passport") || n.includes("id number") || n === "id") {
        out.push({ key: "i:" + chars(v).filter(isAlnum).join("").toLowerCase(), group: "id", bits: LINKED, what: "same ID number" });
      }
    }
    return out;
  }
  function analyze(profiles) {
    const toks = profiles.map((p) => tokens(p)), keys = toks.map((t) => new Set(t.map((x) => x.key)));
    const edges = [], details = new Map(), r1 = (x) => Math.round(x * 10) / 10;
    for (let a = 0; a < profiles.length; a++) for (let b = a + 1; b < profiles.length; b++) {
      let best = [];
      for (const t of toks[a]) {
        if (!keys[b].has(t.key)) continue;
        const i = best.findIndex((x) => x.group === t.group);
        if (i < 0) best.push(t); else if (best[i].bits < t.bits) best[i] = t;
      }
      if (best.some((t) => t.group === "email")) best = best.filter((t) => t.group !== "handle" && t.group !== "domain");
      const bits = best.reduce((s, t) => s + t.bits, 0);
      if (bits >= SHOWN) {
        best.sort((x, y) => y.bits - x.bits);
        const reasons = best.map((t) => {
          if (!details.has(t.key)) details.set(t.key, details.size);
          return { what: t.what, bits: r1(t.bits), detail: details.get(t.key) };
        });
        edges.push({ a, b, bits: r1(bits), reasons });
      }
    }
    const parent = profiles.map((_, i) => i);
    const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    for (const e of edges) if (e.bits >= LIKELY) { const x = root(e.a), y = root(e.b); if (x !== y) parent[x] = y; }
    const byRoot = new Map();
    profiles.forEach((_, i) => { const r = root(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(i); });
    const groups = [...byRoot.entries()].sort((x, y) => x[0] - y[0]).map((x) => x[1]).filter((g) => g.length > 1).sort((x, y) => y.length - x.length);
    return { nodes: profiles.map((p) => ({ id: p.id, title: p.title, kind: p.kind, website: p.website })), edges, groups, linked: LINKED, likely: LIKELY };
  }

  // ------------------------------------------------------------------ identity.rs
  const weighted = (t) => { let r = rand(t.reduce((s, x) => s + x[1], 0)); for (const [n, w] of t) { if (r < w) return n; r -= w; } return t[t.length - 1][0]; };
  function makeHandle(first, last, year) {
    const f = first.toLowerCase(), l = last.toLowerCase(), i = f[0], yy = String(year % 100).padStart(2, "0");
    const dg = (min, max) => { const n = min + rand(max - min + 1); let s = ""; for (let k = 0; k < n; k++) s += rand(10); return s; };
    const SHAPES = [14, 10, 6, 10, 14, 8, 14, 8, 8, 4, 4];
    let r = rand(100), shape = 0;
    while (r >= SHAPES[shape]) { r -= SHAPES[shape]; shape++; }
    return [() => f + l, () => `${f}.${l}`, () => `${f}_${l}`, () => i + l, () => f + l + yy, () => f + yy, () => f + l + dg(1, 3), () => i + l + yy,
      () => f + l[0] + dg(2, 4), () => l + f, () => `${f}_${l}${yy}`][shape]();
  }
  const daysIn = (y, m) => m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  function generateIdentity() {
    const first = weighted(rand(2) === 0 ? D.female : D.male), last = weighted(D.surnames);
    const year = 1962 + rand(31), month = 1 + rand(12), day = 1 + rand(daysIn(year, month));
    const username = makeHandle(first, last, year);
    return { fullName: `${first} ${last}`, username, birthDate: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
  }

  // ------------------------------------------------------------------ lockdown_core: passwords
  function generatePassword(len, symbols) {
    const classes = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789"];
    if (symbols) classes.push("!@#$%^&*-_=+?");
    const set = classes.join("");
    len = Math.min(128, Math.max(8, len));
    for (;;) {
      let pw = "";
      for (let i = 0; i < len; i++) pw += set[rand(set.length)];
      if (classes.every((c) => [...pw].some((ch) => c.includes(ch)))) return pw;
    }
  }
  // secure.rs: the strength meter.
  function strength(pw) {
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    const c = chars(pw);
    let bits = c.length * Math.log2(Math.max(pool, 1));
    const repeats = c.some((x, i) => i >= 2 && c[i - 2] === x && c[i - 1] === x);
    const lower = pw.toLowerCase();
    if (repeats || ["password", "1234", "qwerty", "letmein"].some((p) => lower.startsWith(p))) bits *= 0.5;
    const words = pw.split(/[\s\-_.]/).filter((w) => chars(w).length >= 3).length;
    if (words >= 4) bits = Math.max(bits, words * 12.9);
    return Math.round(bits);
  }

  // ------------------------------------------------------------------ drawing a secret (secure.rs render): pixels, never text on the page
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  function render(text, px) {
    px = Math.min(96, Math.max(8, px | 0));
    const font = `${px}px Consolas, "Lucida Console", "DejaVu Sans Mono", Menlo, monospace`;
    ink.font = font;
    const pad = Math.max(Math.floor(px / 4), 2);
    const w = Math.max(1, Math.ceil(ink.measureText(text).width) + 2 * pad), h = Math.max(1, Math.ceil(px * 1.17) + pad);
    ink.canvas.width = w; ink.canvas.height = h;
    ink.font = font; ink.textBaseline = "top"; ink.fillStyle = "#fff";
    ink.clearRect(0, 0, w, h); ink.fillText(text, pad, Math.floor(pad / 2) + Math.round(px * 0.08));
    const d = ink.getImageData(0, 0, w, h).data;
    let bin = "";
    for (let i = 3; i < d.length; i += 4) bin += String.fromCharCode(d[i]);
    ink.clearRect(0, 0, w, h);
    return { width: w, height: h, alpha: btoa(bin) };
  }
  async function copyText(value, secs) {
    try { await navigator.clipboard.writeText(value); }
    catch {
      const t = document.createElement("textarea");
      t.value = value; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
      const ok = document.execCommand("copy"); t.remove();
      if (!ok) throw "your browser didn't let the demo copy here";
    }
    setTimeout(() => navigator.clipboard.writeText("").catch(() => {}), secs * 1000);
  }

  // ------------------------------------------------------------------ recovery words (words.rs)
  const WORDS = D.words;
  const split = (t) => t.split(/[\s,;]+/).map((w) => w.replace(/^[0-9]+/, "").replace(/^[.):]+/, "")).filter(Boolean);
  const lookup = (typed) => {
    const w = typed.toLowerCase(), i = WORDS.indexOf(w);
    if (i >= 0) return i;
    if (w.length < 4) return -1;
    const hits = WORDS.map((x, k) => [x, k]).filter(([x]) => x.startsWith(w));
    return hits.length === 1 ? hits[0][1] : -1;
  };
  const sha0 = async (b) => new Uint8Array(await crypto.subtle.digest("SHA-256", b))[0];
  async function keyFileWords(kf) {
    const bits = new Uint8Array(33); bits.set(kf); bits[32] = await sha0(kf);
    const out = [];
    for (let i = 0; i < 24; i++) { let n = 0; for (let k = 0; k < 11; k++) { const b = i * 11 + k; n = (n << 1) | ((bits[b >> 3] >> (7 - (b & 7))) & 1); } out.push(WORDS[n]); }
    return out;
  }
  async function checkWords(text) {
    const ws = split(text);
    let unknown = null;
    ws.forEach((w, i) => { if (unknown == null && lookup(w) < 0) unknown = i + 1; });
    let complete = false;
    if (ws.length === 24 && unknown == null) {
      const bits = new Uint8Array(33);
      ws.forEach((w, i) => { const v = lookup(w); for (let k = 0; k < 11; k++) if ((v >> (10 - k)) & 1) { const b = i * 11 + k; bits[b >> 3] |= 1 << (7 - (b & 7)); } });
      complete = (await sha0(bits.slice(0, 32))) === bits[32];
    }
    return { count: ws.length, unknown, complete };
  }

  // ------------------------------------------------------------------ the made-up vault
  const MINE = "kowalczyk.example"; // a made-up domain of Alex's own (.example is reserved: no real address)
  const vault = { items: [], allowShots: false, unlocked: true, confirmedUntil: 0, keyFile: crypto.getRandomValues(new Uint8Array(32)) };
  const isSecretName = (n) => n.toLowerCase().includes("password");
  const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const seal = (it) => {
    for (const f of it.fields) {
      f.secret = isSecretName(f.name);
      if (f.secret) { if (f.value || f.sealed == null) { f.sealed = f.value; f.value = ""; } }
      else if (f.sealed != null) { f.value = f.sealed; delete f.sealed; }
    }
  };
  const hasValue = (f) => !!(f.sealed || f.value);
  const secretOf = (it, i) => { const f = it.fields[i]; return f ? (f.secret ? f.sealed || "" : f.value) : null; };
  const find = (id) => vault.items.find((x) => x.id === id);
  function upsert(item) {
    const t = now();
    item.modified = t; item.deleted = false;
    const old = item.id && find(item.id);
    if (old) {
      const names = [];
      for (const f of item.fields) {
        const k = names.filter((n) => n === f.name).length;
        names.push(f.name);
        if (isSecretName(f.name) && !f.value && f.sealed == null) {
          const prev = old.fields.filter((g) => g.name === f.name)[k];
          if (prev) f.sealed = prev.sealed;
        }
      }
    }
    seal(item);
    if (!item.id) { item.id = newId(); item.created = t; vault.items.push(item); return item.id; }
    if (!old) throw "no such item";
    item.created = old.created;
    vault.items[vault.items.indexOf(old)] = item;
    return item.id;
  }
  {
    const DAY = 86400000, t0 = now();
    let age = 0;
    const add = (kind, title, fields, fav = false) => {
      const it = { id: newId(), kind, title, favorite: fav, fields: fields.map(([name, value]) => ({ name, value })), created: 0, modified: 0, deleted: false };
      seal(it); age += 0.6 + rand(30) / 10;
      it.created = it.modified = t0 - Math.round(age * DAY) - rand(DAY);
      vault.items.push(it);
    };
    const pw = () => generatePassword(16 + rand(12), rand(3) > 0);
    const L = (title, user, site, email, extra = [], fav = false) =>
      add("login", title, [["Username", user], ...(email ? [["Email", email]] : []), ["Password", pw()], ["Website", site], ...extra], fav);
    const own = (local) => `${local}@${MINE}`;
    L("GitHub", "octo-demo", "https://github.com", "octo.demo@proton.me", [["Notes", "Recovery codes are in the note of the same name."]], true);
    L("Gmail", "alex.demo@gmail.com", "https://mail.google.com", "", [["Notes", "Recovery phone: +1 617 555 0142"]], true);
    L("Steam", "pixel_pilot", "https://store.steampowered.com", own("steam"));
    L("Discord", "pixel_pilot", "https://discord.com", own("discord"));
    L("Twitch", "pixel_pilot", "https://twitch.tv", own("twitch"));
    L("Spotify", "pixel_pilot", "https://open.spotify.com", "alex.demo@gmail.com");
    L("PayPal", "alex.demo@gmail.com", "https://paypal.com", "", [["Phone", "+1 (617) 555-0142"]]);
    L("Example Bank", "alexk1996", "https://example.com", "alex.demo@gmail.com", [["Phone", "617-555-0142"], ["Notes", "Card PIN is not stored here."]]);
    L("Amazon", "alex.demo@gmail.com", "https://amazon.com", "");
    L("Netflix", "alex.demo@gmail.com", "https://netflix.com", "");
    L("Chess.com", "knightowl_demo", "https://chess.com", own("chess"));
    L("Bandcamp", "knightowl_demo", "https://bandcamp.com", own("bandcamp"));
    L("Dropbox", "octo-demo", "https://dropbox.com", "octo.demo@proton.me");
    L("Linear", "octo.demo", "https://linear.app", "octo.demo@proton.me");
    L("Proton Mail", "octo.demo@proton.me", "https://proton.me", "", [["Notes", "Second inbox, for work and code."]]);
    L("Reddit", "lucillesantiago", "https://reddit.com", "lucille.santiago@example.org");
    L("Your company", "good candidate", "", "", [["Full name", "Sam Geraskin"], ["Notes", "Hire me."]]);
    L("Duolingo", "vortexquill", "https://duolingo.com", own("duolingo"));
    add("identity", "Real me", [["Full name", "Alex Kowalczyk"], ["Username", "alexk1996"], ["Email", "alex.demo@gmail.com"], ["Phone", "+1 617 555 0142"],
      ["Address", "41 Maple Avenue\nSpringfield, MA 01103"], ["Date of birth", "1996-03-14"], ["ID / passport number", ""], ["Notes", ""]]);
    add("identity", "Passport", [["Full name", "Alex Kowalczyk"], ["Date of birth", "14/03/1996"], ["ID / passport number", "X 4821 0937"], ["Notes", "Expires 2031."]]);
    add("identity", "Lucille Santiago", [["Full name", "Lucille Santiago"], ["Username", "lucillesantiago"], ["Email", "lucille.santiago@example.org"],
      ["Date of birth", "1984-07-09"], ["Notes", "Made up, for forums and sign-ups."]]);
    add("identity", "Sam Geraskin", [["Full name", "Sam Geraskin"], ["Username", "good candidate"], ["Notes", "Me."]]);
    add("note", "Wi-Fi at home", [["Note", "Network: Maple-5G\nGuest network: Maple-Guest\nThe router's own password is under Router admin."]]);
    add("note", "Recovery codes", [["Note", "GitHub recovery codes\n4f2a1-91c3e  77b0d-2e6a1  c39f8-0d14b\n5ea72-b8c90  91d3f-64a07  0b6e2-f15c8"]]);
    add("note", "Router admin", [["Note", "Address: 192.168.1.1\nUser: admin\nFirmware updated in March."]]);
    add("note", "Library card", [["Note", "Springfield City Library\nCard 2 9087 01234 5678"]]);
  }

  // ------------------------------------------------------------------ password boxes (the slots Rust keeps)
  const slots = new Map();
  const slotOk = (s) => { if (!s || s.length > 64) throw "bad input slot"; return s; };
  const stateOf = (v) => ({ len: chars(v).length, bits: strength(v) });
  const peek = (s) => slots.get(slotOk(s)) || "";
  const take = (s) => { const v = peek(s); slots.delete(s); return v; };
  const need = (s) => { const v = take(s); if (!v) throw "type the password first"; return v; };
  const requireConfirmed = () => { if (now() > vault.confirmedUntil) throw "type your master password again first"; };
  const requireOpen = () => { if (!vault.unlocked) throw "the vault is locked"; };

  // ------------------------------------------------------------------ events, shared by this window and the connections window
  const listeners = [];
  function listen(win, event, fn) {
    const l = { win, event, fn };
    listeners.push(l);
    return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
  }
  function emit(event, payload, win = null) {
    for (const l of listeners.slice()) if (l.event === event && (!win || l.win === win)) { try { l.fn({ event, id: 0, payload }); } catch (e) { console.error(e); } }
  }
  const toPortfolio = (msg) => { try { if (window.parent !== window) window.parent.postMessage(msg, "*"); } catch { /* not framed */ } };

  // The connections window: the real connections.html in a frame of its own over this window, moved by its title bar.
  let conn = null;
  function openConnections() {
    if (conn) { conn.box.hidden = false; conn.box.style.zIndex = 60; emit("connections-refresh", null, "connections"); return; }
    const box = document.createElement("div"), frame = document.createElement("iframe");
    box.className = "ldConn";
    frame.src = "connections.html"; frame.title = "Analyze connections";
    box.append(frame); document.body.append(box);
    conn = { box, frame, max: false, place: null };
  }
  function closeConnections() {
    if (!conn) return;
    for (const l of listeners.slice()) if (l.win === "connections") listeners.splice(listeners.indexOf(l), 1);
    conn.box.remove(); conn = null;
    emit("connections-closed", null, "main");
  }
  const connWindow = {
    minimize() { if (conn) { conn.box.hidden = true; emit("connections-closed", null, "main"); } },
    toggleMaximize() { if (conn) { conn.max = !conn.max; conn.box.classList.toggle("max", conn.max); } },
    close: closeConnections,
    moveBy(dx, dy) {
      if (!conn || conn.max) return;
      const b = conn.box, r = b.getBoundingClientRect();
      b.style.left = Math.min(Math.max(-r.width + 80, r.left + dx), innerWidth - 80) + "px";
      b.style.top = Math.min(Math.max(0, r.top + dy), innerHeight - 40) + "px";
      b.style.transform = "none";
    },
  };
  const style = document.createElement("style");
  style.textContent = ".ldConn{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1000px,94vw);height:min(680px,90vh);" +
    "z-index:60;resize:both;overflow:hidden;min-width:420px;min-height:320px;box-shadow:0 12px 40px rgb(0 0 0/.45);border-radius:8px 8px 0 0}" +
    ".ldConn[hidden]{display:none}.ldConn iframe{display:block;width:100%;height:100%;border:0;background:#ece9d8}" +
    ".ldConn.max{left:0!important;top:0!important;transform:none!important;width:100%!important;height:100%!important;resize:none;border-radius:0}";
  document.head.append(style);

  // ------------------------------------------------------------------ the commands
  const profiles = () => vault.items.filter((i) => i.kind === "login" || i.kind === "identity").map((i) => {
    const plain = i.fields.filter((f) => !f.secret);
    return { id: i.id, title: i.title, kind: i.kind, website: (plain.find((f) => f.name.toLowerCase() === "website") || {}).value || "", fields: plain.map((f) => [f.name, f.value]) };
  });
  const C = {
    status: () => ({ exists: true, version: 3, unlocked: vault.unlocked, mobile: matchMedia("(max-width: 760px)").matches, // a phone-sized screen gets the Android layout
      captureGuard: true, x11: false, injected: false, ptraceOpen: false,
      keyFile: "E:\\lockDown.ldkey", testKeyDir: null }),
    unlock: ({ passwordSlot }) => { need(passwordSlot); vault.unlocked = true; return null; },
    create_vault: () => { throw NOT_HERE("Making a new vault"); },
    upgrade_vault: () => { throw NOT_HERE("Upgrading a vault"); },
    reset_vault: () => { throw NOT_HERE("Starting over"); },
    lock: () => { vault.unlocked = false; vault.confirmedUntil = 0; slots.clear(); closeConnections(); },
    still_here: () => {},
    quit: () => toPortfolio("close-demo"),
    confirm_master_password: ({ passwordSlot }) => { requireOpen(); need(passwordSlot); vault.confirmedUntil = now() + 60000; },
    save_key_file_copy: () => { requireConfirmed(); throw NOT_HERE("Saving a key file"); },
    draw_words: async ({ slot, px }) => {
      let words;
      if (slot) words = split(peek(slot));
      else { requireConfirmed(); words = await keyFileWords(vault.keyFile); }
      return words.map((w, i) => render(`${String(i + 1).padStart(2)}. ${w.toLowerCase()}`, px));
    },
    check_recovery_words: ({ slot }) => checkWords(peek(slot)),
    restore_key_file: () => { throw NOT_HERE("Saving a rebuilt key file"); },
    change_password: ({ currentSlot, newSlot }) => { take(currentSlot); take(newSlot); throw NOT_HERE("Re-encrypting the vault file"); },
    set_decoy_password: ({ currentSlot, decoySlot }) => { take(currentSlot); take(decoySlot); throw NOT_HERE("Writing a decoy vault into the file"); },
    list_items: () => {
      requireOpen();
      return vault.items.map((i) => ({ id: i.id, kind: i.kind, title: i.title, favorite: i.favorite, modified: i.modified,
        fields: i.fields.map((f) => ({ name: f.name, value: f.secret ? "" : f.value, secret: f.secret, filled: hasValue(f) })) }));
    },
    get_item: ({ id }) => {
      requireOpen();
      const i = find(id); if (!i) throw "no such item";
      return { ...i, fields: i.fields.map((f) => ({ name: f.name, value: f.secret ? "" : f.value, secret: f.secret })) };
    },
    render_secret: ({ source, px }) => {
      let text;
      if (source.slot) text = peek(source.slot);
      else if (source.id != null && source.field != null) { requireOpen(); const i = find(source.id); text = i && secretOf(i, source.field); if (text == null) throw "no such field"; }
      else throw "nothing to show";
      return render(text, px);
    },
    copy_field: async ({ id, field }) => { requireOpen(); const i = find(id), v = i && secretOf(i, field); if (v == null) throw "no such field"; await copyText(v, 30); },
    save_item: ({ item, secretSlots, keptSecrets }) => {
      requireOpen();
      item = JSON.parse(JSON.stringify(item));
      for (const [i, slot] of Object.entries(secretSlots || {})) { const v = take(slot); if (item.fields[i] && v) item.fields[i].value = v; }
      for (const f of item.fields) f.secret = isSecretName(f.name);
      const old = item.id && find(item.id);
      if (old) for (const [ni, oi] of Object.entries(keptSecrets || {})) {
        const f = item.fields[ni], prev = old.fields[oi];
        if (f && prev && !f.value && isSecretName(f.name) && f.name === prev.name) f.value = secretOf(old, +oi) || "";
      }
      return upsert(item);
    },
    delete_item: ({ id }) => { requireOpen(); const i = find(id); if (!i) throw "no such item"; vault.items.splice(vault.items.indexOf(i), 1); },
    key_file_same_drive: () => false,
    generate_identity: () => { requireOpen(); return generateIdentity(); },
    analyze_links: () => { requireOpen(); return analyze(profiles()); },
    open_connections_window: () => { requireOpen(); openConnections(); },
    open_in_main: ({ id }) => emit("open-item", id, "main"),
    connections_active: () => emit("user-active", null, "main"),
    screen_readers: () => ({ shielded: true, apps: [] }),
    secure_input: ({ slot, op, text }) => {
      let v = peek(slot);
      if (op === "insert") { for (const c of chars(text || "")) { if (isCtl(c)) continue; if (chars(v).length >= 512) break; v += c; } }
      else if (op === "back") v = chars(v).slice(0, -1).join("");
      else if (op === "clear") v = "";
      else if (op === "paste") throw "pasting into password boxes needs the desktop app (lockDown reads the clipboard itself, which a web page may not): type it instead";
      else throw "unknown edit";
      slots.set(slot, v);
      return stateOf(v);
    },
    secure_equal: ({ a, b }) => peek(a) === peek(b),
    secure_generate: ({ slot, length, symbols }) => { const v = generatePassword(length, symbols); slots.set(slotOk(slot), v); return stateOf(v); },
    secure_copy: async ({ slot, secs }) => { const v = peek(slot); if (!v) throw "nothing to copy"; await copyText(v, Math.min(120, Math.max(10, secs))); },
    secure_move: ({ from, to }) => { const v = take(from); slots.set(slotOk(to), v); return stateOf(v); },
    export_vault: ({ passwordSlot }) => { take(passwordSlot); throw NOT_HERE("Exporting to a file"); },
    import_vault: ({ passwordSlot }) => { take(passwordSlot); throw NOT_HERE("Importing a file"); },
    import_proton_pass: ({ passphraseSlot }) => { if (passphraseSlot) take(passphraseSlot); throw NOT_HERE("Importing from Proton Pass"); },
    import_browser: () => { throw NOT_HERE("Importing a browser's passwords"); },
    delete_export_file: () => { throw NOT_HERE("Deleting a file"); },
    get_settings: () => ({ allowScreenshots: vault.allowShots }),
    set_allow_screenshots: () => { throw NOT_HERE("Hiding the window from screenshots"); },
    bait_status: () => ({ supported: true, files: [], accessUpdates: true, auditAvailable: true, audit: false, auditReadable: null, alerts: [], trusted: [],
      planned: ["C:\\Users\\you\\Documents\\Passwords backup.txt", "C:\\Users\\you\\Documents\\wallet seed.txt", "C:\\Users\\you\\Documents\\Passwords.kdbx",
        "C:\\Users\\you\\Downloads\\Chrome Passwords.csv"] }),
    bait_warnings: () => [],
    bait_create: () => { throw NOT_HERE("Making bait files"); },
    bait_remove: () => {}, bait_audit: () => { throw NOT_HERE("Turning on Windows' file-access log"); },
    bait_dismiss: () => {}, bait_untrust: () => {},
  };
  async function invoke(cmd, args = {}) {
    const f = C[cmd];
    if (!f) throw `unknown command ${cmd}`;
    await new Promise((r) => setTimeout(r)); // answers arrive later, as they do from Rust
    return f(args);
  }
  window.__LD_BACKEND__ = { invoke, listen, emit, connWindow, toPortfolio };
})();

// Each window's own window.__TAURI__: the main one, or the connections window (connections.html), whose calls go to
// the main window's backend.
(() => {
  const own = window.__LD_BACKEND__;
  let B = own, win = "main";
  if (!own || /connections\.html$/.test(location.pathname)) {
    try { B = window.parent.__LD_BACKEND__; } catch { B = null; }
    win = "connections";
  }
  if (!B) throw new Error("lockDown demo: no backend");
  // Paths for the file dialogs: the commands that would use them say they need the desktop app.
  const fake = (o = {}) => {
    const f = (o.filters && o.filters[0]) || {}, ext = (f.extensions || ["txt"])[0];
    if (/key file/i.test(f.name || "")) return "E:\\lockDown.ldkey";
    return `C:\\Users\\you\\Downloads\\${o.defaultPath || ({ lockdown: "lockdown-export.lockdown", zip: "Proton Pass export.pgp", csv: "Chrome Passwords.csv" }[ext] || "file." + ext)}`;
  };
  const mainWindow = { minimize: () => B.toPortfolio("min-demo"), toggleMaximize: () => B.toPortfolio("max-demo"), close: () => B.toPortfolio("close-demo") };
  window.__TAURI__ = {
    core: { invoke: (cmd, args) => B.invoke(cmd, args) },
    event: { listen: (ev, fn) => Promise.resolve(B.listen(win, ev, fn)), emit: (ev, p) => { B.emit(ev, p); return Promise.resolve(); } },
    dialog: { open: (o) => Promise.resolve(fake(o)), save: (o) => Promise.resolve(fake(o)) },
    window: { getCurrentWindow: () => (win === "main" ? mainWindow : B.connWindow) },
  };
  // A title bar marked data-tauri-drag-region moves its window (the connections window; the main one stays put),
  // and a double-click on it maximizes.
  if (win === "connections") {
    document.addEventListener("pointerdown", (e) => {
      const bar = e.target.closest && e.target.closest("[data-tauri-drag-region]");
      if (!bar || e.button !== 0 || e.target.closest("button")) return;
      let x = e.screenX, y = e.screenY;
      bar.setPointerCapture(e.pointerId);
      const move = (ev) => { B.connWindow.moveBy(ev.screenX - x, ev.screenY - y); x = ev.screenX; y = ev.screenY; };
      const up = () => { bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up); };
      bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up);
    });
  }
  document.addEventListener("dblclick", (e) => {
    if (e.target.closest && e.target.closest(".title-bar[data-tauri-drag-region]") && !e.target.closest("button")) window.__TAURI__.window.getCurrentWindow().toggleMaximize();
  });
})();
