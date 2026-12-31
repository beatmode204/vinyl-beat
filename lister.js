/* Vinyl Beat Web Lister. Pure client-side. No build step.
   Runs in the browser and can be required from Node for tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VinylBeat = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { api.initUI(); });
    else api.initUI();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TAGLINE = "Rare Vinyl. Worldwide Crates.";
  const SIGNATURE = "Curated by Big G — Vinyl Beat / Beat Mode Productions, Winnipeg, MB.";
  const TRUST = "Seller: Big G — Vinyl Beat / Beat Mode Productions (Winnipeg, MB). Message Vinyl Beat with any questions.";
  const SHIP = { ca: 22, us: 25, intl: 60 };
  const PAYPAL = {
    ca: { pct: 0.029, fixed: 0.30 },
    us: { pct: 0.037, fixed: 0.30 }
  };
  const CSV_COLUMNS = [
    "SKU", "Date Added", "Artist", "Title", "Label", "Catalog Number", "Year",
    "Format", "Sleeve Grade", "Media Grade", "Condition Notes",
    "Asking Price (CAD)", "Domestic Ship (CAD)", "US Ship (CAD)",
    "Intl Ship (CAD)", "Status", "Listing URL", "Notes", "Crate #", "Tier",
    "Genre", "Image URL", "Featured"
  ];
  const GRADES = ["M", "NM", "VG+", "VG", "G+", "G", "P"];
  const FIELDS = ["artist", "title", "label", "catalog_number", "year", "format", "sleeve_grade", "media_grade", "condition_notes", "producer_note"];
  const QUEUE_KEY = "vinylbeat.queue.v1";
  const SETTINGS_KEY = "vinylbeat.settings.v1";
  const MAX_DIM = 1024;

  const EXTRACTION_PROMPT = [
    "You are labeling a vinyl record for sale from photos of the FRONT cover and BACK cover.",
    "Return ONLY a JSON object with exactly these keys:",
    "{",
    '  "artist": "",',
    '  "title": "",',
    '  "label": "",',
    '  "catalog_number": "",',
    '  "year": "",',
    '  "format": "",',
    '  "sleeve_grade": "",',
    '  "media_grade": "",',
    '  "condition_notes": "",',
    '  "producer_note": ""',
    "}",
    "Rules:",
    "- Read only what is visible on the photos. If a field is not visible, use an empty string. Never invent a catalog number, year, label, or artist.",
    "- sleeve_grade and media_grade must be one of: M, NM, VG+, VG, G+, G, P — or empty if you cannot judge.",
    "- Cover photos usually do not show the vinyl itself. Leave media_grade empty unless the disc is visible.",
    "- condition_notes: short visible sleeve notes only (ring wear, corner dings, seam splits, stickers, shrink, writing, price tags).",
    "- format examples: LP 12in 33 RPM, 2LP, 7in 45 RPM, 12in single.",
    "- producer_note: one short sentence grounded in what is visible; empty if unsure.",
    "- No markdown, no commentary, JSON only."
  ].join("\n");

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function money(n) {
    const v = round2(n);
    const sign = v < 0 ? "-" : "";
    return sign + "$" + Math.abs(v).toFixed(2);
  }

  function num(v) {
    const n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }

  function clean(v) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  }

  function normGrade(value) {
    const key = clean(value).toUpperCase().replace(/\.$/, "");
    const aliases = {
      "MINT": "M", "M": "M", "SEALED": "M",
      "NEAR MINT": "NM", "NM": "NM",
      "VERY GOOD PLUS": "VG+", "VG+": "VG+", "VG PLUS": "VG+", "VG +": "VG+",
      "VERY GOOD": "VG", "VG": "VG",
      "GOOD PLUS": "G+", "G+": "G+", "GOOD+": "G+", "G +": "G+",
      "GOOD": "G", "G": "G",
      "POOR": "P", "P": "P", "FAIR": "G", "F": "G"
    };
    if (!key) return "";
    return aliases[key] || clean(value);
  }

  function tierFromPrice(price) {
    const p = num(price);
    if (p >= 40) return "A";
    if (p >= 15) return "B";
    return "C";
  }

  function resolveTier(tier, price) {
    const t = clean(tier).toUpperCase();
    if (t === "A" || t === "B" || t === "C") return t;
    return tierFromPrice(price);
  }

  function formatSku(n) {
    return "VB-" + String(n).padStart(4, "0");
  }

  function nextSku(queue) {
    let best = 0;
    (queue || []).forEach(function (r) {
      const m = /^VB-(\d+)$/.exec(clean(r.sku));
      if (m) best = Math.max(best, parseInt(m[1], 10));
    });
    return formatSku(best + 1);
  }

  function todayISO(d) {
    const dt = d instanceof Date ? d : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function parenBits(rec) {
    const year = clean(rec.year);
    const format = clean(rec.format);
    const label = clean(rec.label);
    const cat = clean(rec.catalog_number);
    const left = [year, format].filter(Boolean).join(" ");
    const right = [label, cat].filter(Boolean).join(" ");
    return [left, right].filter(Boolean).join(", ");
  }

  function recordHeadline(rec) {
    const artist = clean(rec.artist) || "Unknown Artist";
    const title = clean(rec.title) || "Unknown Title";
    const bits = parenBits(rec);
    return artist + " – " + title + (bits ? " (" + bits + ")" : "");
  }

  function marketplaceTitle(rec) {
    return recordHeadline(rec) + " – Vinyl Record";
  }

  function gradeLine(label, grade, notes) {
    const g = normGrade(grade);
    const n = clean(notes);
    if (!g && !n) return "• " + label + ": See photos — ask for close-ups";
    if (!g) return "• " + label + ": " + n;
    return "• " + label + ": " + g + (n ? " – " + n : "");
  }

  function priceText(price) {
    const p = num(price);
    if (!(p > 0)) return "$[PRICE]";
    const m = money(p);
    return m.replace(/\.00$/, "");
  }

  function marketplaceBody(rec, opts) {
    const producer = clean(rec.producer_note);
    const lines = [
      "Price: " + priceText(rec.price) + " CAD",
      "",
      "Condition (Goldmine):",
      gradeLine("Sleeve", rec.sleeve_grade, rec.condition_notes),
      gradeLine("Media", rec.media_grade, rec.media_notes || (normGrade(rec.media_grade) ? "" : "Graded on request — cover photos don't show the vinyl")),
      ""
    ];
    if (producer) lines.push("Producer's Note: " + producer, "");
    lines.push(
      "Pickup & Shipping from Winnipeg, MB:",
      "• Winnipeg local pickup: Free (Cash or Interac e-Transfer)",
      "• Canada tracked shipping: Send your postal code for an exact quote (combine multiple LPs to save)",
      "• USA & Worldwide: Tracked shipping via PayPal Goods & Services",
      "",
      "Packed disc-outside-jacket in a sturdy LP mailer with cardboard stiffeners.",
      "",
      TAGLINE,
      SIGNATURE + " Message Vinyl Beat to claim or bundle!"
    );
    appendPromo(lines, opts);
    return lines.join("\n");
  }

  function pagePost(rec, opts) {
    const producer = clean(rec.producer_note);
    const lines = [
      recordHeadline(rec),
      "",
      "Price: " + priceText(rec.price) + " CAD",
      "",
      "Condition (Goldmine):",
      gradeLine("Sleeve", rec.sleeve_grade, rec.condition_notes),
      gradeLine("Media", rec.media_grade, rec.media_notes),
      ""
    ];
    if (producer) lines.push("Producer's Note: " + producer, "");
    lines.push(
      "Comment CLAIM or send a message to Vinyl Beat to reserve it.",
      "",
      "• Winnipeg local pickup: Free (Cash or Interac e-Transfer)",
      "• Canada tracked shipping + Interac e-Transfer",
      "• USA & Worldwide tracked shipping via PayPal Goods & Services",
      "",
      TAGLINE,
      SIGNATURE,
      TRUST
    );
    appendPromo(lines, opts);
    return lines.join("\n");
  }

  function singleMarketplacePost(rec, opts) {
    return "TITLE:\n" + marketplaceTitle(rec) + "\n\nDESCRIPTION:\n" + marketplaceBody(rec, opts);
  }

  function crateLine(rec, index) {
    const year = clean(rec.year);
    const grade = normGrade(rec.sleeve_grade) || normGrade(rec.media_grade);
    const meta = [year, grade].filter(Boolean).join(", ");
    const artist = clean(rec.artist) || "Unknown Artist";
    const title = clean(rec.title) || "Unknown Title";
    const sold = clean(rec.status).toUpperCase() === "SOLD" ? " [SOLD]" : "";
    return "#" + index + " " + artist + " – " + title + (meta ? " (" + meta + ")" : "") + " — " + priceText(rec.price) + " CAD" + sold;
  }

  function crateDropPost(records, opts) {
    const list = (records || []).slice();
    const options = opts || {};
    const size = options.chunkSize || 40;
    if (!list.length) return "";
    const chunks = [];
    for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
    return chunks.map(function (chunk, ci) {
      const dropNo = options.dropNumber != null ? Number(options.dropNumber) + ci : ci + 1;
      const genre = clean(options.genre) || "Curated";
      const lines = [
        "VINYL CRATE DROP #" + dropNo + " – " + genre + " Vinyl Records (Prices Below)",
        "",
        TAGLINE,
        "",
        "Message me the record # to claim! Bundle discounts on 3+ LPs.",
        ""
      ];
      chunk.forEach(function (rec, idx) { lines.push(crateLine(rec, idx + 1)); });
      lines.push(
        "",
        "Pickup & Shipping from Winnipeg, MB:",
        "• Local Winnipeg pickup: Free (Cash or Interac e-Transfer)",
        "• Canada tracked shipping: Interac e-Transfer (combine LPs in one mailer to save!)",
        "• USA & Worldwide: Tracked shipping via PayPal Goods & Services",
        "",
        SIGNATURE + " Follow the Vinyl Beat Facebook Page for weekly drops!"
      );
      appendPromo(lines, options);
      return lines.join("\n");
    }).join("\n\n----------\n\n");
  }


  const DEFAULT_PROMO_LINE = "More from Beat Mode: free Spatial Studio at spatial.beatmode.ca and Canadian music education at beatmode.ca";
  const DEFAULT_STORE_URL = "https://beatmode204.github.io/vinyl-beat/";

  function siteConfig() {
    return (typeof window !== "undefined" && window.VINYL_BEAT_CONFIG) || {};
  }

  function crossPromoLine(config) {
    const c = config || siteConfig();
    return clean(c.crossPromoLine) || DEFAULT_PROMO_LINE;
  }

  // opts.crossPromo === true appends the one-line Beat Mode plug.
  function appendPromo(lines, opts) {
    if (!opts || opts.crossPromo !== true) return lines;
    const line = crossPromoLine(opts.config);
    if (line) lines.push("", line);
    return lines;
  }

  function displayUrl(url) {
    return clean(url).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function findEco(config, pattern) {
    const list = Array.isArray(config.ecosystem) ? config.ecosystem : [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i] || {};
      if (pattern.test(clean(item.url)) && /^https:\/\//i.test(clean(item.url))) return clean(item.url);
    }
    return "";
  }

  // Links printed on each mailer slip, pulled from config.js (only https links).
  function mailerLinks(config) {
    const c = config || siteConfig();
    const out = [];
    const shop = /^https:\/\//i.test(clean(c.storefrontUrl)) ? clean(c.storefrontUrl) : DEFAULT_STORE_URL;
    out.push({ label: "Shop", url: shop });
    const fb = /^https:\/\//i.test(clean(c.facebookPageUrl)) ? clean(c.facebookPageUrl) : findEco(c, /facebook\.com/i);
    if (fb) out.push({ label: "Facebook", url: fb });
    const edu = findEco(c, /beatmode\.ca\/edu/i) || findEco(c, /^https:\/\/(www\.)?beatmode\.ca\/?$/i);
    if (edu) out.push({ label: "BeatMode.ca", url: edu });
    const spatial = findEco(c, /spatial\.beatmode\.ca/i);
    if (spatial) out.push({ label: "Spatial Studio", url: spatial });
    const x = findEco(c, /x\.com\/BeatModeHQ/i);
    if (x) out.push({ label: "X", url: x });
    return out;
  }

  function mailerSlipHtml(config) {
    const links = mailerLinks(config).map(function (l) {
      return "<li><strong>" + escHtml(l.label) + "</strong>" + escHtml(displayUrl(l.url)) + "</li>";
    }).join("");
    return '<div class="slip">' +
      '<p class="slip-brand">VINYL Beat</p>' +
      '<p class="slip-tag">' + escHtml(TAGLINE) + "</p>" +
      '<p class="slip-thanks">Thank you for digging with Vinyl Beat! Your record was hand-inspected, graded honestly, and packed disc-outside-jacket for the trip.</p>' +
      '<p class="slip-from">From Big G (Beat Mode Productions &middot; Winnipeg, MB)</p>' +
      "<ul>" + links + "</ul>" +
      '<p class="slip-foot">Follow Vinyl Beat for weekly crate drops. Tell a friend who digs.</p>' +
      "</div>";
  }

  function mailerSheetHtml(config, count) {
    const n = count || 4;
    let html = "";
    for (let i = 0; i < n; i++) html += mailerSlipHtml(config);
    return html;
  }

  function csvEscape(value) {
    const s = value == null ? "" : String(value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function csvRow(values) {
    return values.map(csvEscape).join(",");
  }

  function recordToCsvValues(rec) {
    return [
      clean(rec.sku),
      clean(rec.date_added) || todayISO(),
      clean(rec.artist),
      clean(rec.title),
      clean(rec.label),
      clean(rec.catalog_number),
      clean(rec.year),
      clean(rec.format),
      normGrade(rec.sleeve_grade),
      normGrade(rec.media_grade),
      clean(rec.condition_notes),
      num(rec.price) ? round2(num(rec.price)).toFixed(2) : "",
      round2(rec.ship_ca != null ? rec.ship_ca : SHIP.ca).toFixed(2),
      round2(rec.ship_us != null ? rec.ship_us : SHIP.us).toFixed(2),
      round2(rec.ship_intl != null ? rec.ship_intl : SHIP.intl).toFixed(2),
      clean(rec.status) || "Available",
      clean(rec.listing_url),
      clean(rec.notes || rec.producer_note),
      "", // Storage locations stay in the private ledger; never export them publicly.
      resolveTier(rec.tier, rec.price),
      clean(rec.genre),
      clean(rec.image || rec.image_url),
      /^(yes|y|true|1)$/i.test(clean(rec.featured)) ? "Yes" : ""
    ];
  }

  function batchCsv(records) {
    const rows = [csvRow(CSV_COLUMNS)];
    (records || []).forEach(function (rec) { rows.push(csvRow(recordToCsvValues(rec))); });
    return rows.join("\r\n") + "\r\n";
  }

  function paypalFee(amount, region) {
    const rule = PAYPAL[region];
    if (!rule) return 0;
    return round2(num(amount) * rule.pct + rule.fixed);
  }

  function payout(price, shipping) {
    const p = round2(Math.max(0, num(price)));
    const ship = shipping || {};
    const caShip = ship.ca != null ? num(ship.ca) : SHIP.ca;
    const usShip = ship.us != null ? num(ship.us) : SHIP.us;
    const intlShip = ship.intl != null ? num(ship.intl) : SHIP.intl;
    const caCollected = round2(p + caShip);
    const usCollected = round2(p + usShip);
    const caFee = p > 0 ? paypalFee(caCollected, "ca") : 0;
    const usFee = p > 0 ? paypalFee(usCollected, "us") : 0;
    const caItemFee = p > 0 ? paypalFee(p, "ca") : 0;
    const usItemFee = p > 0 ? paypalFee(p, "us") : 0;
    return {
      price: p,
      pickup: { collected: p, fee: 0, net: p, shipping: 0 },
      paypalCa: {
        shipping: round2(caShip),
        collected: caCollected,
        fee: caFee,
        net: p > 0 ? round2(caCollected - caFee) : 0,
        itemFee: caItemFee,
        itemNet: round2(p - caItemFee)
      },
      paypalUs: {
        shipping: round2(usShip),
        collected: usCollected,
        fee: usFee,
        net: p > 0 ? round2(usCollected - usFee) : 0,
        itemFee: usItemFee,
        itemNet: round2(p - usItemFee)
      },
      intlShipping: round2(intlShip)
    };
  }

  function stripFences(text) {
    let s = String(text || "").trim();
    const fence = "`" + "`" + "`";
    if (s.indexOf(fence) === 0) {
      s = s.slice(3).replace(/^(json|text)?\s*/i, "");
      const end = s.lastIndexOf(fence);
      if (end !== -1) s = s.slice(0, end);
    }
    return s.trim();
  }

  function extractJsonObject(text) {
    const s = stripFences(text);
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    const slice = s.slice(start, end + 1);
    try { return JSON.parse(slice); } catch (e) { /* loose retry */ }
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, "$1")); } catch (e2) { return null; }
  }

  const KEY_ALIASES = {
    "artist": "artist",
    "artist name": "artist",
    "title": "title",
    "album": "title",
    "album title": "title",
    "record title": "title",
    "label": "label",
    "record label": "label",
    "catalog number": "catalog_number",
    "catalog #": "catalog_number",
    "catalog no": "catalog_number",
    "cat#": "catalog_number",
    "cat #": "catalog_number",
    "cat no": "catalog_number",
    "catalogue": "catalog_number",
    "catalogue number": "catalog_number",
    "year": "year",
    "release year": "year",
    "format": "format",
    "sleeve grade": "sleeve_grade",
    "sleeve": "sleeve_grade",
    "cover grade": "sleeve_grade",
    "media grade": "media_grade",
    "vinyl grade": "media_grade",
    "media": "media_grade",
    "vinyl": "media_grade",
    "condition notes": "condition_notes",
    "condition": "condition_notes",
    "notes": "condition_notes",
    "producer note": "producer_note",
    "producer's note": "producer_note",
    "producers note": "producer_note"
  };

  function canonKey(raw) {
    const k = clean(raw).toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ");
    if (KEY_ALIASES[k]) return KEY_ALIASES[k];
    const underscored = k.replace(/ /g, "_");
    if (FIELDS.indexOf(underscored) !== -1) return underscored;
    return null;
  }

  function normalizeExtracted(obj) {
    const out = {};
    FIELDS.forEach(function (f) { out[f] = ""; });
    if (!obj || typeof obj !== "object") return out;
    Object.keys(obj).forEach(function (k) {
      const field = canonKey(k);
      if (!field) return;
      let val = obj[k];
      if (val == null) val = "";
      if (typeof val === "object") val = JSON.stringify(val);
      out[field] = clean(val);
    });
    out.sleeve_grade = normGrade(out.sleeve_grade);
    out.media_grade = normGrade(out.media_grade);
    return out;
  }

  function parseKeyValue(text) {
    const out = {};
    const lines = String(text || "").split(/\r?\n/);
    let current = null;
    lines.forEach(function (line) {
      const m = /^\s*[-*•]?\s*([A-Za-z][A-Za-z0-9 _#'\/]{0,40}?)\s*[:\-–]\s*(.*)$/.exec(line);
      if (m && canonKey(m[1])) {
        current = canonKey(m[1]);
        out[current] = clean(m[2]);
      } else if (current && clean(line)) {
        out[current] = clean(out[current] + " " + line);
      } else {
        current = null;
      }
    });
    return out;
  }

  function parseAiResult(text) {
    const json = extractJsonObject(text);
    if (json && typeof json === "object" && !Array.isArray(json)) {
      const normalized = normalizeExtracted(json);
      const filled = FIELDS.some(function (f) { return normalized[f]; });
      if (filled) return { ok: true, source: "json", fields: normalized };
    }
    const kv = parseKeyValue(stripFences(text));
    const normalized = normalizeExtracted(kv);
    const filled = FIELDS.some(function (f) { return normalized[f]; });
    return { ok: filled, source: filled ? "keyvalue" : "none", fields: normalized };
  }

  function dataUrlToBase64(dataUrl) {
    const i = String(dataUrl || "").indexOf(",");
    return i === -1 ? String(dataUrl || "") : String(dataUrl).slice(i + 1);
  }

  function geminiRequest(model, prompt, images) {
    const parts = [{ text: prompt }];
    (images || []).forEach(function (img) {
      parts.push({ inline_data: { mime_type: img.mime || "image/jpeg", data: dataUrlToBase64(img.dataUrl) } });
    });
    return {
      url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model || "gemini-2.5-flash") + ":generateContent",
      headers: { "Content-Type": "application/json" },
      body: {
        contents: [{ role: "user", parts: parts }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
      }
    };
  }

  function normalizeEndpoint(endpoint) {
    let url = clean(endpoint) || "https://api.x.ai/v1/chat/completions";
    url = url.replace(/\/+$/, "");
    if (/\/chat\/completions$/i.test(url)) return url;
    if (/\/v1$/i.test(url)) return url + "/chat/completions";
    return url + "/chat/completions";
  }

  function openaiRequest(endpoint, model, prompt, images) {
    const content = [{ type: "text", text: prompt }];
    (images || []).forEach(function (img) {
      content.push({ type: "image_url", image_url: { url: img.dataUrl } });
    });
    return {
      url: normalizeEndpoint(endpoint),
      headers: { "Content-Type": "application/json" },
      body: {
        model: model,
        temperature: 0.1,
        messages: [{ role: "user", content: content }]
      }
    };
  }

  function extractModelText(provider, payload) {
    if (!payload) return "";
    if (provider === "gemini") {
      const cand = (payload.candidates || [])[0] || {};
      const parts = ((cand.content || {}).parts) || [];
      return parts.map(function (p) { return p.text || ""; }).join("\n").trim();
    }
    const msg = (((payload.choices || [])[0] || {}).message) || {};
    if (typeof msg.content === "string") return msg.content.trim();
    if (Array.isArray(msg.content)) return msg.content.map(function (c) { return c.text || ""; }).join("\n").trim();
    return "";
  }

  const state = { front: null, back: null, queue: [] };

  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function fallbackCopy(value) {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (!ok) throw new Error("copy failed");
  }

  async function copyText(text, okMsg) {
    const value = String(text || "");
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else fallbackCopy(value);
      toast(okMsg || "Copied");
    } catch (e) {
      try { fallbackCopy(value); toast(okMsg || "Copied"); }
      catch (e2) { toast("Copy failed — select the text and copy manually"); }
    }
  }

  function loadQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function saveQueue() {
    const slim = state.queue.map(function (r) {
      const copy = Object.assign({}, r);
      delete copy.front;
      delete copy.back;
      delete copy.image;
      return copy;
    });
    localStorage.setItem(QUEUE_KEY, JSON.stringify(slim));
  }

  function loadSettings() {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  }

  function saveSettings(s) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  }


  const GENRE_RULES = [
    { genre: "Soundtracks", words: ["soundtrack", "ost", "motion picture", "original score"] },
    { genre: "Compilations", words: ["greatest hits", "best of", "original artists", "sampler", "various", "compilation", " hits"] },
    { genre: "Metal", words: ["iron maiden", "venom", "black sabbath", "sabbath", "metallica", "slayer", "megadeth", "judas priest", "motorhead", "anthrax"] },
    { genre: "Classic Rock", words: ["rush", "led zeppelin", "zeppelin", "pink floyd", "floyd", "eagles", "the who", "beatles", "rolling stones", "ac/dc", "queen", "deep purple"] },
    { genre: "Country", words: ["johnny cash", "cash", "haggard", "parton", "willie nelson", "nelson", "waylon", "conway twitty"] },
    { genre: "Hip Hop", words: ["hip hop", "hip-hop", "rapper"] },
    { genre: "Folk", words: ["folk", "bob dylan"] },
    { genre: "Jazz", words: ["jazz", "miles davis", "coltrane"] },
    { genre: "R&B & Soul", words: ["rhythm and blues", "r&b", "soul", "motown", "funk"] }
  ];

  function suggestGenre(artist, title, label) {
    const hay = (" " + clean(artist) + " " + clean(title) + " " + clean(label) + " ").toLowerCase();
    for (let i = 0; i < GENRE_RULES.length; i++) {
      const rule = GENRE_RULES[i];
      for (let j = 0; j < rule.words.length; j++) {
        if (hay.indexOf(rule.words[j]) !== -1) return rule.genre;
      }
    }
    return "Other";
  }


  function autoFillGenre(force) {
    const sel = $("genre");
    if (!sel) return;
    if (!force && sel.dataset.manual === "1") return;
    const guess = suggestGenre($("artist").value, $("title").value, $("label").value);
    sel.value = guess;
    if ($("genreHint")) $("genreHint").textContent = "Suggested crate: " + guess + ". Change it if needed.";
  }

  function readForm() {
    const price = $("price").value;
    const tierSel = $("tier").value;
    return {
      artist: $("artist").value,
      title: $("title").value,
      label: $("label").value,
      catalog_number: $("catalog").value,
      year: $("year").value,
      format: $("format").value,
      sleeve_grade: $("sleeve").value,
      media_grade: $("media").value,
      condition_notes: $("notes").value,
      producer_note: $("producer").value,
      price: price,
      crate: $("crate").value,
      tier: tierSel === "auto" ? tierFromPrice(price) : tierSel,
      sku: $("sku").value,
      genre: $("genre") ? $("genre").value : ""
    };
  }

  function setSelect(id, value) {
    const sel = $(id);
    const v = clean(value);
    if (!v) { sel.value = ""; return; }
    const exists = Array.prototype.some.call(sel.options, function (o) { return o.value === v; });
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    }
    sel.value = v;
  }

  function fillFields(fields) {
    const map = {
      artist: "artist",
      title: "title",
      label: "label",
      catalog_number: "catalog",
      year: "year",
      format: "format",
      condition_notes: "notes",
      producer_note: "producer"
    };
    Object.keys(map).forEach(function (k) {
      if (fields[k]) $(map[k]).value = fields[k];
    });
    if (fields.sleeve_grade) setSelect("sleeve", normGrade(fields.sleeve_grade));
    if (fields.media_grade) setSelect("media", normGrade(fields.media_grade));
    renderOutputs();
  }

  function tierLabel(t) {
    if (t === "A") return " · gems $40+";
    if (t === "B") return " · solid $15–$39.99";
    return " · bundle under $15";
  }

  function updateTierHint() {
    const price = $("price").value;
    const sel = $("tier").value;
    const auto = tierFromPrice(price);
    $("tierHint").textContent = sel === "auto"
      ? "Auto tier from price: " + auto + tierLabel(auto)
      : "Manual tier: " + sel + tierLabel(sel);
    $("sku").value = nextSku(state.queue);
  }

  function renderPayout(price) {
    const p = payout(price);
    const rows = [
      ["Winnipeg pickup / Interac e-Transfer", "$0.00", money(p.pickup.net), "Asking price only. No payment fee."],
      ["PayPal Canada (2.9% + $0.30)", money(p.paypalCa.fee), money(p.paypalCa.net), "Price + " + money(p.paypalCa.shipping) + " CA shipping = " + money(p.paypalCa.collected) + " collected. Item only: net " + money(p.paypalCa.itemNet)],
      ["PayPal US (3.7% + $0.30)", money(p.paypalUs.fee), money(p.paypalUs.net), "Price + " + money(p.paypalUs.shipping) + " US shipping = " + money(p.paypalUs.collected) + " collected. Item only: net " + money(p.paypalUs.itemNet)]
    ];
    const body = $("payoutBody");
    body.innerHTML = "";
    rows.forEach(function (r) {
      const tr = document.createElement("tr");
      r.forEach(function (cell, i) {
        const td = document.createElement(i === 0 ? "th" : "td");
        if (i === 0) td.scope = "row";
        td.textContent = cell;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    $("shipHint").textContent = "Suggested tracked shipping to charge buyers: Canada " + money(SHIP.ca) + " · USA " + money(SHIP.us) + " · International " + money(SHIP.intl) + ". Planning defaults, not a live quote. PayPal nets that include shipping are before your actual postage cost.";
  }

  function renderOutputs() {
    const rec = readForm();
    $("outTitle").textContent = marketplaceTitle(rec);
    $("outBody").textContent = marketplaceBody(rec, { crossPromo: promoOn("market") });
    $("outPage").textContent = pagePost(rec, { crossPromo: promoOn("page") });
    renderPayout(rec.price);
    updateTierHint();
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || (file.type && file.type.indexOf("image/") !== 0)) {
        reject(new Error("Please choose an image."));
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#111113";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        const b64 = dataUrlToBase64(dataUrl);
        resolve({ dataUrl: dataUrl, width: w, height: h, bytes: Math.round(b64.length * 0.75) });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read that image."));
      };
      img.src = url;
    });
  }

  function showPreview(side, photo) {
    const img = $(side + "Preview");
    const meta = $(side + "Meta");
    const zone = $(side + "Zone");
    if (!photo) {
      img.removeAttribute("src");
      img.hidden = true;
      meta.textContent = "Tap to take or choose a photo";
      zone.classList.remove("has-photo");
      return;
    }
    img.src = photo.dataUrl;
    img.hidden = false;
    meta.textContent = photo.width + "×" + photo.height + " · ~" + Math.max(1, Math.round(photo.bytes / 1024)) + " KB JPEG";
    zone.classList.add("has-photo");
  }

  async function handleFile(side, file) {
    try {
      const photo = await compressImage(file);
      state[side] = photo;
      showPreview(side, photo);
      toast((side === "front" ? "Front" : "Back") + " cover ready");
    } catch (e) {
      toast(e.message || "Image error");
    }
  }

  function bindDrop(side) {
    const zone = $(side + "Zone");
    const input = $(side + "Input");
    zone.addEventListener("click", function () { input.click(); });
    zone.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
    });
    input.addEventListener("change", function () {
      if (input.files && input.files[0]) handleFile(side, input.files[0]);
      input.value = "";
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add("drag"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove("drag"); });
    });
    zone.addEventListener("drop", function (e) {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(side, file);
    });
  }

  function currentProvider() { return $("provider").value; }

  function syncProviderFields() {
    const p = currentProvider();
    $("customEndpointWrap").hidden = p !== "custom";
    const model = $("model");
    if (model.dataset.auto !== "0") {
      if (p === "gemini") model.value = "gemini-2.5-flash";
      else model.value = "grok-2-vision-1212";
    }
  }

  function persistSettingsFromForm() {
    const remember = $("rememberKey").checked;
    const s = {
      provider: currentProvider(),
      model: $("model").value,
      endpoint: $("endpoint").value,
      remember: remember
    };
    if (remember) s.apiKey = $("apiKey").value;
    saveSettings(s);
  }

  function restoreSettings() {
    const s = loadSettings();
    if (s.provider) $("provider").value = s.provider;
    if (s.model) { $("model").value = s.model; $("model").dataset.auto = "0"; }
    if (s.endpoint) $("endpoint").value = s.endpoint;
    $("rememberKey").checked = !!s.remember && !!s.apiKey;
    if (s.remember && s.apiKey) $("apiKey").value = s.apiKey;
    syncProviderFields();
  }

  async function analyzePhotos() {
    const status = $("aiStatus");
    if (!state.front && !state.back) {
      status.textContent = "Add a front and/or back photo first.";
      return;
    }
    const key = $("apiKey").value.trim();
    if (!key) {
      status.textContent = "No API key entered. Use the free Grok paste mode below, or add your own key.";
      return;
    }
    const provider = currentProvider();
    const model = $("model").value.trim();
    const images = [];
    if (state.front) images.push({ dataUrl: state.front.dataUrl, mime: "image/jpeg" });
    if (state.back) images.push({ dataUrl: state.back.dataUrl, mime: "image/jpeg" });
    let order = "";
    if (state.front && state.back) order = "The first image is the FRONT cover. The second image is the BACK cover.";
    else if (state.front) order = "The image is the FRONT cover.";
    else order = "The image is the BACK cover.";
    const prompt = EXTRACTION_PROMPT + "\n" + order;
    let req;
    if (provider === "gemini") req = geminiRequest(model || "gemini-2.5-flash", prompt, images);
    else if (provider === "xai") req = openaiRequest("https://api.x.ai/v1/chat/completions", model || "grok-2-vision-1212", prompt, images);
    else req = openaiRequest($("endpoint").value, model, prompt, images);

    const headers = Object.assign({}, req.headers);
    if (provider === "gemini") headers["x-goog-api-key"] = key;
    else headers["Authorization"] = "Bearer " + key;

    status.textContent = "Analyzing photos…";
    $("analyzeBtn").disabled = true;
    try {
      const res = await fetch(req.url, { method: "POST", headers: headers, body: JSON.stringify(req.body) });
      const text = await res.text();
      let payload = null;
      try { payload = JSON.parse(text); } catch (e) { payload = null; }
      if (!res.ok) {
        const msg = payload && payload.error ? (payload.error.message || JSON.stringify(payload.error)) : text.slice(0, 240);
        throw new Error("Provider returned " + res.status + ": " + msg);
      }
      const modelText = extractModelText(provider === "gemini" ? "gemini" : "openai", payload);
      const parsed = parseAiResult(modelText || text);
      if (!parsed.ok) throw new Error("The model replied, but no record fields could be read. Try the paste box.");
      fillFields(parsed.fields);
      status.textContent = "Labeled from photos. Review the fields, then copy the listing.";
      persistSettingsFromForm();
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      const cors = /Failed to fetch|NetworkError|Load failed|CORS/i.test(msg);
      status.textContent = cors
        ? "The browser could not reach that API (often a CORS block). Use the free Grok paste mode, or point the custom endpoint at a proxy you control."
        : msg;
    } finally {
      $("analyzeBtn").disabled = false;
    }
  }

  function applyPaste() {
    const parsed = parseAiResult($("pasteBox").value);
    if (!parsed.ok) {
      $("pasteStatus").textContent = "Couldn't find JSON or Key: Value lines. Paste the AI result and try again.";
      return;
    }
    fillFields(parsed.fields);
    autoFillGenre(true);
    $("pasteStatus").textContent = "Filled from " + (parsed.source === "json" ? "JSON" : "Key: Value lines") + ". Check the fields before posting.";
  }

  function saveToQueue() {
    const rec = readForm();
    if (!clean(rec.artist) && !clean(rec.title)) {
      toast("Add an artist or title before saving");
      return;
    }
    if (!(num(rec.price) > 0)) {
      toast("Enter the asking price");
      return;
    }
    const item = {
      sku: nextSku(state.queue),
      date_added: todayISO(),
      artist: clean(rec.artist),
      title: clean(rec.title),
      label: clean(rec.label),
      catalog_number: clean(rec.catalog_number),
      year: clean(rec.year),
      format: clean(rec.format),
      sleeve_grade: normGrade(rec.sleeve_grade),
      media_grade: normGrade(rec.media_grade),
      condition_notes: clean(rec.condition_notes),
      producer_note: clean(rec.producer_note),
      price: round2(num(rec.price)),
      crate: clean(rec.crate),
      tier: resolveTier($("tier").value, rec.price),
      genre: clean(rec.genre) || suggestGenre(rec.artist, rec.title, rec.label),
      status: "Queued",
      ship_ca: SHIP.ca,
      ship_us: SHIP.us,
      ship_intl: SHIP.intl
    };
    state.queue.push(item);
    saveQueue();
    renderQueue();
    $("sku").value = nextSku(state.queue);
    toast("Saved " + item.sku);
  }

  function renderQueue() {
    const list = $("queueList");
    list.innerHTML = "";
    $("queueCount").textContent = state.queue.length + (state.queue.length === 1 ? " record" : " records");
    if (!state.queue.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Queue is empty. Label a record, then tap Save to Batch Queue.";
      list.appendChild(empty);
      return;
    }
    state.queue.forEach(function (rec, idx) {
      const card = document.createElement("article");
      card.className = "qitem";
      const head = document.createElement("div");
      head.className = "qhead";
      const title = document.createElement("strong");
      title.textContent = rec.sku + " · " + (clean(rec.artist) || "Unknown Artist") + " – " + (clean(rec.title) || "Unknown Title");
      const meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = [rec.crate ? "Crate " + rec.crate : "", "Tier " + (rec.tier || ""), money(rec.price)].filter(Boolean).join(" · ");
      head.appendChild(title);
      head.appendChild(meta);
      const actions = document.createElement("div");
      actions.className = "qactions";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn small";
      copyBtn.textContent = "Copy Single Marketplace Post";
      copyBtn.addEventListener("click", function () { copyText(singleMarketplacePost(rec, { crossPromo: promoOn("market") }), "Copied " + rec.sku); });
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "btn small ghost";
      rm.textContent = "Remove";
      rm.addEventListener("click", function () {
        state.queue.splice(idx, 1);
        saveQueue();
        renderQueue();
        updateTierHint();
      });
      actions.appendChild(copyBtn);
      actions.appendChild(rm);
      card.appendChild(head);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function downloadCsv() {
    if (!state.queue.length) { toast("Queue is empty"); return; }
    const csv = batchCsv(state.queue);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vinyl-beat-batch-" + todayISO() + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("CSV downloaded");
  }

  function nextRecord() {
    state.front = null;
    state.back = null;
    showPreview("front", null);
    showPreview("back", null);
    ["artist", "title", "label", "catalog", "year", "notes", "producer", "price", "pasteBox"].forEach(function (id) { $(id).value = ""; });
    $("format").value = "LP 12in 33 RPM";
    $("sleeve").value = "";
    $("media").value = "";
    $("tier").value = "auto";
    $("aiStatus").textContent = "";
    $("pasteStatus").textContent = "";
    $("sku").value = nextSku(state.queue);
    renderOutputs();
    toast("Ready for the next record" + ($("crate").value ? " · crate " + $("crate").value : ""));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function bindTabs() {
    const tabs = Array.prototype.slice.call(document.querySelectorAll("[data-tab]"));
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (t) {
          const on = t === tab;
          t.classList.toggle("active", on);
          t.setAttribute("aria-selected", on ? "true" : "false");
        });
        Array.prototype.forEach.call(document.querySelectorAll("[data-panel]"), function (p) {
          p.hidden = p.getAttribute("data-panel") !== tab.getAttribute("data-tab");
        });
      });
    });
  }


  function promoOn(kind) {
    const el = $(kind === "market" ? "promoMarket" : "promoPage");
    if (!el) return kind !== "market";
    return !!el.checked;
  }

  function printMailerSlips() {
    const sheet = $("mailerSheet");
    if (sheet) sheet.innerHTML = mailerSheetHtml(siteConfig(), 4);
    window.print();
  }

  function initUI() {
    if (!$("price")) return;
    state.queue = loadQueue();
    bindDrop("front");
    bindDrop("back");
    bindTabs();
    restoreSettings();

    ["artist", "title", "label", "catalog", "year", "format", "sleeve", "media", "notes", "producer", "price", "crate"].forEach(function (id) {
      $(id).addEventListener("input", renderOutputs);
      $(id).addEventListener("change", renderOutputs);
    });
    $("tier").addEventListener("change", renderOutputs);

    $("analyzeBtn").addEventListener("click", analyzePhotos);
    $("saveKeyBtn").addEventListener("click", function () {
      persistSettingsFromForm();
      toast($("rememberKey").checked ? "Settings saved on this device" : "Key will not be remembered");
    });
    $("forgetKeyBtn").addEventListener("click", function () {
      $("apiKey").value = "";
      $("rememberKey").checked = false;
      const s = loadSettings();
      delete s.apiKey;
      s.remember = false;
      saveSettings(s);
      toast("API key removed from this device");
    });
    $("provider").addEventListener("change", function () {
      $("model").dataset.auto = "1";
      syncProviderFields();
    });
    $("model").addEventListener("input", function () { $("model").dataset.auto = "0"; });

    $("copyPromptBtn").addEventListener("click", function () { copyText(EXTRACTION_PROMPT, "Grok vision prompt copied"); });
    $("applyPasteBtn").addEventListener("click", applyPaste);

    ["artist", "title", "label"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("input", function () { autoFillGenre(false); renderOutputs(); });
    });
    if ($("genre")) $("genre").addEventListener("change", function () { $("genre").dataset.manual = "1"; });
    $("copyTitleBtn").addEventListener("click", function () { copyText(marketplaceTitle(readForm()), "Title copied"); });
    $("copyBodyBtn").addEventListener("click", function () { copyText(marketplaceBody(readForm(), { crossPromo: promoOn("market") }), "Description copied"); });
    $("copyAllBtn").addEventListener("click", function () { copyText(singleMarketplacePost(readForm(), { crossPromo: promoOn("market") }), "Title and description copied"); });
    $("copyPageBtn").addEventListener("click", function () { copyText(pagePost(readForm(), { crossPromo: promoOn("page") }), "Page post copied"); });
    ["promoPage", "promoMarket"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("change", renderOutputs);
    });
    if ($("printMailerBtn")) $("printMailerBtn").addEventListener("click", printMailerSlips);

    $("saveQueueBtn").addEventListener("click", saveToQueue);
    $("nextBtn").addEventListener("click", nextRecord);
    $("copyCrateBtn").addEventListener("click", function () {
      if (!state.queue.length) { toast("Queue is empty"); return; }
      copyText(crateDropPost(state.queue, { crossPromo: promoOn("page") }), state.queue.length > 40 ? "Copied crate drops, split every 40 records" : "Crate drop copied");
    });
    $("downloadCsvBtn").addEventListener("click", downloadCsv);
    $("clearQueueBtn").addEventListener("click", function () {
      if (!state.queue.length) return;
      if (!confirm("Clear the whole batch queue on this device?")) return;
      state.queue = [];
      saveQueue();
      renderQueue();
      updateTierHint();
      toast("Queue cleared");
    });

    $("sku").value = nextSku(state.queue);
    if ($("mailerSheet")) $("mailerSheet").innerHTML = mailerSheetHtml(siteConfig(), 4);
    if ($("promoPreview")) $("promoPreview").textContent = "Line added: " + crossPromoLine();
    renderQueue();
    renderOutputs();
  }

  return {
    TAGLINE: TAGLINE,
    SIGNATURE: SIGNATURE,
    TRUST: TRUST,
    SHIP: SHIP,
    PAYPAL: PAYPAL,
    CSV_COLUMNS: CSV_COLUMNS,
    EXTRACTION_PROMPT: EXTRACTION_PROMPT,
    round2: round2,
    money: money,
    tierFromPrice: tierFromPrice,
    resolveTier: resolveTier,
    nextSku: nextSku,
    marketplaceTitle: marketplaceTitle,
    marketplaceBody: marketplaceBody,
    pagePost: pagePost,
    singleMarketplacePost: singleMarketplacePost,
    crateDropPost: crateDropPost,
    crossPromoLine: crossPromoLine,
    mailerLinks: mailerLinks,
    mailerSlipHtml: mailerSlipHtml,
    mailerSheetHtml: mailerSheetHtml,
    csvEscape: csvEscape,
    batchCsv: batchCsv,
    recordToCsvValues: recordToCsvValues,
    payout: payout,
    paypalFee: paypalFee,
    parseAiResult: parseAiResult,
    normalizeExtracted: normalizeExtracted,
    suggestGenre: suggestGenre,
    geminiRequest: geminiRequest,
    openaiRequest: openaiRequest,
    normalizeEndpoint: normalizeEndpoint,
    extractModelText: extractModelText,
    initUI: initUI
  };
});
