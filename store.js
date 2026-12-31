/* VINYL Beat storefront. Plain JS, no build step.
   Works in the browser and can be required from Node for tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VinylBeatStore = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { api.initUI(); });
    else api.initUI();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULTS = {
    shopName: "VINYL Beat",
    tagline: "Rare Vinyl. Worldwide Crates.",
    city: "Winnipeg, MB, Canada",
    inventoryCsvUrl: "./inventory.csv",
    etransferEmail: "",
    paypalMeHandle: "",
    facebookPageUrl: "https://www.facebook.com/",
    shipping: { pickup: 0, canada: 22, usa: 25, intl: 60, extraLpCanada: 3 }
  };
  const CART_KEY = "vinylbeat.crate.cart.v1";
  const SIGNATURE = "Vinyl Beat Vault (Winnipeg, MB)";

  function cfg() {
    const raw = (typeof window !== "undefined" && window.VINYL_BEAT_CONFIG) || {};
    const shipping = Object.assign({}, DEFAULTS.shipping, raw.shipping || {});
    return Object.assign({}, DEFAULTS, raw, { shipping: shipping });
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }
  function num(v) {
    const n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  function clean(v) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  }
  function money(n) {
    return "$" + round2(n).toFixed(2);
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseCsv(text) {
    const src = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let i = 0;
    let quoted = false;
    while (i < src.length) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cell += '"'; i += 2; continue; }
          quoted = false; i += 1; continue;
        }
        cell += ch; i += 1; continue;
      }
      if (ch === '"') { quoted = true; i += 1; continue; }
      if (ch === ",") { row.push(cell); cell = ""; i += 1; continue; }
      if (ch === "\n" || ch === "\r") {
        row.push(cell); cell = "";
        if (row.some(function (c) { return clean(c) !== ""; })) rows.push(row);
        row = [];
        if (ch === "\r" && src[i + 1] === "\n") i += 2; else i += 1;
        continue;
      }
      cell += ch; i += 1;
    }
    if (cell !== "" || row.length) {
      row.push(cell);
      if (row.some(function (c) { return clean(c) !== ""; })) rows.push(row);
    }
    return rows;
  }

  function headerKey(h) {
    return clean(h).toLowerCase().replace(/[_#]/g, " ").replace(/\s+/g, " ");
  }

  const HEADER_MAP = {
    "sku": "sku",
    "date added": "dateAdded",
    "artist": "artist",
    "title": "title",
    "label": "label",
    "catalog number": "catalog",
    "catalog": "catalog",
    "year": "year",
    "format": "format",
    "sleeve grade": "sleeve",
    "media grade": "media",
    "condition notes": "notes",
    "asking price (cad)": "price",
    "asking price": "price",
    "price": "price",
    "status": "status",
    "listing url": "listingUrl",
    "notes": "producer",
    "crate": "crate",
    "tier": "tier",
    "genre": "genre",
    "image url": "image",
    "image": "image",
    "featured": "featured"
  };

  function recordsFromCsv(text) {
    const rows = parseCsv(text);
    if (!rows.length) return [];
    const headers = rows[0].map(headerKey);
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const rec = {
        sku: "", dateAdded: "", artist: "", title: "", label: "", catalog: "",
        year: "", format: "", sleeve: "", media: "", notes: "", price: 0,
        status: "", listingUrl: "", producer: "", crate: "", tier: "", genre: "", image: ""
      };
      headers.forEach(function (h, idx) {
        const key = HEADER_MAP[h];
        if (!key) return;
        rec[key] = clean(rows[r][idx]);
      });
      rec.price = round2(num(rec.price));
      rec.crate = ""; // Physical storage locations are private.
      if (!rec.sku && !rec.artist && !rec.title) continue;
      if (!rec.sku) rec.sku = "ROW-" + r;
      out.push(rec);
    }
    return out;
  }

  function isSample(rec) {
    return /^EXAMPLE/i.test(clean(rec.sku)) || /example row/i.test(clean(rec.producer) + " " + clean(rec.notes));
  }

  // Placeholder rows: SKU starts with EXAMPLE-, or Status is Sample.
  function isPlaceholderRecord(rec) {
    if (!rec) return false;
    return /^EXAMPLE-/i.test(clean(rec.sku)) || clean(rec.status).toLowerCase() === "sample";
  }

  function showSampleRecords(config) {
    const c = config || cfg();
    return c.showSampleRecords === true;
  }

  function visibleCatalog(records, config) {
    const list = Array.isArray(records) ? records : [];
    if (showSampleRecords(config)) return list.slice();
    return list.filter(function (rec) { return !isPlaceholderRecord(rec); });
  }

  function hasRealAvailable(records) {
    return (records || []).some(function (rec) {
      return !isPlaceholderRecord(rec) && statusKind(rec) === "available";
    });
  }

  function facebookHref(config) {
    const c = config || cfg();
    return safeLink(c.facebookPageUrl) || "https://www.facebook.com/share/199FqZqnZf/";
  }

  function openingCrateHtml(config) {
    const fb = escapeHtml(facebookHref(config));
    return '<article class="opening-crate" id="openingCrate">' +
      '<p class="opening-kicker">Vinyl Beat · Winnipeg, MB</p>' +
      "<h2>Opening Crate Drop Coming Soon — Winnipeg, MB</h2>" +
      "<p>Real pressings from the Vinyl Beat Vault are being graded and photographed now. Follow Vinyl Beat on Facebook for first dibs on Crate Drop #1, or message us with your wantlist.</p>" +
      '<div class="opening-actions">' +
      '<a class="btn primary" data-fb-link href="' + fb + '" target="_blank" rel="noopener">Follow on Facebook</a>' +
      '<a class="btn" data-fb-link href="' + fb + '" target="_blank" rel="noopener">Message Wantlist / Early Dibs</a>' +
      
      "</div></article>";
  }

  function statusKind(rec) {
    const s = clean(rec.status).toLowerCase();
    if (!s || s === "available" || s === "listed" || s === "queued" || s === "example") return "available";
    if (s === "sold") return "sold";
    if (s === "hold" || s === "pending" || s === "reserved") return "hold";
    return "available";
  }

  function normalizeInventoryUrl(url) {
    const u = clean(url) || "./inventory.csv";
    const published = /docs\.google\.com\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)/.exec(u);
    if (published) {
      if (/output=csv|format=csv/.test(u)) return u;
      return "https://docs.google.com/spreadsheets/d/e/" + published[1] + "/pub?output=csv";
    }
    const sheet = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(u);
    if (sheet && !/output=csv|format=csv/.test(u)) {
      return "https://docs.google.com/spreadsheets/d/" + sheet[1] + "/export?format=csv";
    }
    return u;
  }

  const DEFAULT_GENRES = ["Classic Rock", "Metal", "Hip Hop", "Soundtracks", "Compilations", "Country", "Folk", "Jazz", "R&B & Soul", "Other"];
  const DEFAULT_ZONES = [
    { id: "pickup", label: "Winnipeg pickup — Free", first: 0, additional: 0 },
    { id: "manitoba", label: "Manitoba", first: 18, additional: 4 },
    { id: "west", label: "Prairies / West (SK, AB, BC)", first: 24, additional: 5 },
    { id: "central", label: "Central (ON, QC)", first: 24, additional: 5 },
    { id: "atlantic", label: "Atlantic & North", first: 28, additional: 5 },
    { id: "usa", label: "USA (tracked)", first: 26, additional: 8 },
    { id: "intl", label: "International (tracked)", first: 80, additional: 20 }
  ];
  const QUOTE_NOTE = "Estimate — final quote confirmed by message before payment";

  function genreList(config) {
    const c = config || cfg();
    return Array.isArray(c.genres) && c.genres.length ? c.genres.slice() : DEFAULT_GENRES.slice();
  }

  function genreSlug(name) {
    return clean(name).toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function normalizeGenre(value, config) {
    const v = clean(value);
    const list = genreList(config);
    const hit = list.find(function (g) { return g.toLowerCase() === v.toLowerCase(); });
    if (hit) return hit;
    const slug = genreSlug(v);
    const bySlug = list.find(function (g) { return genreSlug(g) === slug; });
    return bySlug || "Other";
  }

  function groupByGenre(records, config) {
    const list = genreList(config);
    const groups = list.map(function (name) {
      return { name: name, slug: genreSlug(name), records: [] };
    });
    const index = {};
    groups.forEach(function (g, i) { index[g.name] = i; });
    (records || []).forEach(function (rec) {
      const name = normalizeGenre(rec.genre, config);
      groups[index[name]].records.push(rec);
    });
    return groups;
  }

  function zoneList(source) {
    if (Array.isArray(source)) return source;
    if (source && Array.isArray(source.shippingZones)) return source.shippingZones;
    const c = cfg();
    if (Array.isArray(c.shippingZones) && c.shippingZones.length) return c.shippingZones;
    return DEFAULT_ZONES;
  }

  function findZone(method, source) {
    const zones = zoneList(source);
    let id = clean(method) || "manitoba";
    if (id === "canada") id = "atlantic";
    return zones.find(function (z) { return z.id === id; }) || zones.find(function (z) { return z.id === "manitoba"; }) || zones[0];
  }

  function quoteThreshold(source) {
    const c = source && source.shippingQuoteFrom ? source : cfg();
    const n = num(c.shippingQuoteFrom);
    return n > 0 ? n : 4;
  }

  function shippingQuote(method, count, source) {
    const zone = findZone(method, source);
    const n = Math.max(0, count | 0);
    if (n === 0 || zone.id === "pickup") {
      return { amount: 0, quoteRequired: false, zone: zone, count: n };
    }
    if (n >= quoteThreshold(source)) {
      return { amount: null, quoteRequired: true, zone: zone, count: n };
    }
    const amount = round2(num(zone.first) + Math.max(0, n - 1) * num(zone.additional));
    return { amount: amount, quoteRequired: false, zone: zone, count: n };
  }

  function shippingFor(method, count, source) {
    const q = shippingQuote(method, count, source);
    return q.quoteRequired ? null : q.amount;
  }

  function orderTotals(items, method, source) {
    const list = items || [];
    const subtotal = round2(list.reduce(function (sum, rec) { return sum + num(rec.price); }, 0));
    const q = shippingQuote(method, list.length, source);
    const ship = q.quoteRequired ? null : q.amount;
    return {
      count: list.length,
      subtotal: subtotal,
      shipping: ship,
      quoteRequired: q.quoteRequired,
      zone: q.zone,
      total: q.quoteRequired ? subtotal : round2(subtotal + ship)
    };
  }

  function separateShipping(items, method, source) {
    const list = items || [];
    if (!list.length || findZone(method, source).id === "pickup") return 0;
    return round2(list.reduce(function (sum) {
      const one = shippingFor(method, 1, source);
      return sum + (one == null ? 0 : one);
    }, 0));
  }

  function deliveryLabel(method, source) {
    const zone = findZone(method, source);
    if (zone.id === "pickup") return "Winnipeg Local Pickup";
    return zone.label;
  }

  function shipText(totals) {
    if (!totals || totals.quoteRequired) return "Message for combined quote";
    return money(totals.shipping) + " CAD";
  }

  function totalText(totals) {
    if (!totals) return "$0.00 CAD";
    if (totals.quoteRequired) return money(totals.subtotal) + " CAD + shipping quote";
    return money(totals.total) + " CAD";
  }

  function defaultPayTab(method) {
    const id = findZone(method).id;
    return id === "usa" || id === "intl" ? "paypal" : "etransfer";
  }

  function itemLabel(rec) {
    const artist = clean(rec.artist) || "Unknown Artist";
    const title = clean(rec.title) || "Unknown Title";
    return clean(rec.sku) + " — " + artist + " - " + title;
  }

  function referenceMemo(items) {
    const list = items || [];
    if (!list.length) return "";
    if (list.length === 1) return itemLabel(list[0]);
    const skus = list.map(function (r) { return clean(r.sku); }).join(" + ");
    return skus + " — Crate bundle (" + list.length + " LPs)";
  }

  function configuredEmail(config) {
    const email = clean((config || cfg()).etransferEmail);
    if (!email || /yourdomain\.com/i.test(email)) return "";
    return email;
  }

  function etransferDetails(items, method, config) {
    const c = config || cfg();
    const totals = orderTotals(items, method, c);
    const email = configuredEmail(c);
    const memo = referenceMemo(items);
    const lines = [
      "Interac e-Transfer — Vinyl Beat",
      "Amount: " + totalText(totals),
      email ? "Send to: " + email : "Send to: Message Vinyl Beat for the e-Transfer address",
      "Message / memo: " + memo,
      "Delivery: " + deliveryLabel(method)
    ];
    if (email) lines.push("If Autodeposit is on, no security question is needed.");
    else lines.push("The e-Transfer address is not published yet. Message Vinyl Beat on Facebook and we will send it.");
    return {
      email: email,
      amount: totals.quoteRequired ? null : totals.total,
      memo: memo,
      text: lines.join("\n"),
      configured: !!email
    };
  }

  function claimMessage(items, method, payMethod, config) {
    const c = config || cfg();
    const totals = orderTotals(items, method, c);
    const lines = ["Hi Vinyl Beat! I'd like to claim:"];
    (items || []).forEach(function (rec) {
      lines.push(itemLabel(rec) + " — " + money(rec.price) + " CAD");
    });
    lines.push("Delivery: " + deliveryLabel(method));
    lines.push("Records: " + money(totals.subtotal) + " CAD");
    lines.push("Shipping: " + shipText(totals));
    lines.push("Total: " + totalText(totals));
    if (totals.quoteRequired) lines.push("Please confirm combined shipping before payment.");
    else lines.push(QUOTE_NOTE + ".");
    lines.push(payMethod === "paypal" ? "I'll pay by PayPal." : "I'll pay by Interac e-Transfer.");
    lines.push("Please confirm this is still available.");
    lines.push(c.tagline || DEFAULTS.tagline);
    return lines.join("\n");
  }

  function paypalHandle(config) {
    let h = clean((config || cfg()).paypalMeHandle);
    h = h.replace(/^https?:\/\/(www\.)?paypal\.me\//i, "").replace(/^@/, "").replace(/\/+$/, "");
    if (!h || /your/i.test(h)) return "";
    return h.replace(/[^A-Za-z0-9._-]/g, "");
  }

  function paypalLink(items, method, config) {
    const handle = paypalHandle(config);
    if (!handle) return "";
    const totals = orderTotals(items, method, config || cfg());
    if (totals.quoteRequired) return "";
    const total = totals.total;
    return "https://www.paypal.me/" + encodeURIComponent(handle) + "/" + total.toFixed(2) + "CAD";
  }

  function paypalInvoiceRequest(items, method, config) {
    const totals = orderTotals(items, method, config || cfg());
    return [
      "Hi Vinyl Beat! Please send a PayPal invoice for " + totalText(totals) + ".",
      "Order: " + referenceMemo(items),
      "Delivery: " + deliveryLabel(method),
      "Thank you!"
    ].join("\n");
  }

  function placeholderSvg(rec) {
    const artist = escapeHtml((clean(rec && rec.artist) || "VINYL Beat").slice(0, 28));
    const title = escapeHtml((clean(rec && rec.title) || "Rare Vinyl").slice(0, 32));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">' +
      '<rect width="600" height="600" fill="#16161b"/>' +
      '<rect x="28" y="28" width="544" height="544" rx="18" fill="#1d1d24" stroke="#f59e0b" stroke-width="4"/>' +
      '<circle cx="300" cy="268" r="168" fill="#0b0b0e"/>' +
      '<circle cx="300" cy="268" r="150" fill="none" stroke="#2a2a32" stroke-width="2"/>' +
      '<circle cx="300" cy="268" r="118" fill="none" stroke="#2a2a32" stroke-width="2"/>' +
      '<circle cx="300" cy="268" r="86" fill="none" stroke="#3a3a44" stroke-width="2"/>' +
      '<circle cx="300" cy="268" r="46" fill="#f59e0b"/>' +
      '<circle cx="300" cy="268" r="10" fill="#0f0f12"/>' +
      '<text x="300" y="500" text-anchor="middle" fill="#f6f1e7" font-family="Segoe UI, sans-serif" font-size="28">' + artist + '</text>' +
      '<text x="300" y="536" text-anchor="middle" fill="#f59e0b" font-family="Segoe UI, sans-serif" font-size="22">' + title + '</text>' +
      '</svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function safeImageUrl(url) {
    const u = clean(url);
    if (!u) return "";
    if (/^(https?:)?\/\//i.test(u) || u.charAt(0) === "/" || u.indexOf("./") === 0 || /^[\w.-]+\//.test(u) || /\.(jpe?g|png|webp|gif|svg)$/i.test(u)) {
      if (/^javascript:/i.test(u)) return "";
      return u;
    }
    return "";
  }

  /* ---------------- UI ---------------- */
  const state = {
    records: [],
    cart: [],
    query: "",
    status: "available",
    genre: "",
    section: "",
    view: "grouped",
    format: "",
    grade: "",
    sort: "newest",
    checkoutItems: [],
    delivery: "manitoba",
    payTab: "etransfer",
    loadError: ""
  };


  function safeLink(url) {
    const u = clean(url);
    return /^https:\/\//i.test(u) ? u : "";
  }

  function ecosystemLinks(config) {
    const c = config || cfg();
    const list = Array.isArray(c.ecosystem) ? c.ecosystem : [];
    return list.map(function (item) {
      item = item || {};
      return { name: clean(item.name), url: safeLink(item.url), blurb: clean(item.blurb) };
    }).filter(function (item) { return item.name && item.url; });
  }

  function ecosystemCardsHtml(config) {
    return ecosystemLinks(config).map(function (item) {
      return '<a class="family-card" href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">' +
        "<strong>" + escapeHtml(item.name) + "</strong>" +
        (item.blurb ? "<span>" + escapeHtml(item.blurb) + "</span>" : "") +
        "</a>";
    }).join("");
  }

  function ecosystemChipsHtml(config) {
    return ecosystemLinks(config).map(function (item) {
      return '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">' + escapeHtml(item.name) + "</a>";
    }).join("");
  }

  function renderEcosystem() {
    const cards = ecosystemCardsHtml(cfg());
    const section = $("familySection");
    if (section && $("familyGrid")) {
      $("familyGrid").innerHTML = cards;
      section.hidden = !cards;
    }
    const co = $("checkoutFamily");
    if (co && $("checkoutFamilyLinks")) {
      $("checkoutFamilyLinks").innerHTML = ecosystemChipsHtml(cfg());
      co.hidden = !cards;
    }
  }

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
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(String(text || ""));
      else fallbackCopy(String(text || ""));
      toast(okMsg || "Copied");
    } catch (e) {
      try { fallbackCopy(String(text || "")); toast(okMsg || "Copied"); }
      catch (e2) { toast("Copy failed — select the text and copy it manually"); }
    }
  }

  function loadCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.map(clean).filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) { /* private mode */ }
  }

  function findRecord(sku) {
    return state.records.find(function (r) { return r.sku === sku; }) || null;
  }
  function cartRecords() {
    return state.cart.map(findRecord).filter(Boolean);
  }

  function uniqueValues(key) {
    const set = {};
    state.records.forEach(function (r) {
      const v = clean(r[key]);
      if (v) set[v] = true;
    });
    return Object.keys(set).sort(function (a, b) { return a.localeCompare(b); });
  }

  function fillSelect(id, values, allLabel) {
    const sel = $(id);
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = "";
    const all = document.createElement("option");
    all.value = "";
    all.textContent = allLabel;
    sel.appendChild(all);
    values.forEach(function (v) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    });
    if (values.indexOf(current) !== -1) sel.value = current;
  }

  function matches(rec) {
    if (state.status === "available" && !inDefaultBrowse(rec)) return false;
    if (state.status === "sold" && statusKind(rec) !== "sold") return false;
    if (state.status === "in-stock" && statusKind(rec) !== "available") return false;
    if (state.section && normalizeGenre(rec.genre) !== state.section) return false;
    if (state.genre && normalizeGenre(rec.genre) !== state.genre) return false;
    if (state.format && clean(rec.format) !== state.format) return false;
    if (state.grade) {
      const g = state.grade.toUpperCase();
      const grades = (clean(rec.sleeve) + " " + clean(rec.media)).toUpperCase();
      if (grades.indexOf(g) === -1) return false;
    }
    const q = state.query.toLowerCase();
    if (!q) return true;
    const hay = [rec.sku, rec.artist, rec.title, rec.label, rec.catalog, rec.genre, rec.year, rec.format, rec.notes, rec.producer].join(" ").toLowerCase();
    return q.split(/\s+/).every(function (part) { return hay.indexOf(part) !== -1; });
  }

  function sorted(list) {
    const copy = list.slice();
    if (state.sort === "price-asc") copy.sort(function (a, b) { return a.price - b.price; });
    else if (state.sort === "price-desc") copy.sort(function (a, b) { return b.price - a.price; });
    else copy.sort(function (a, b) { return clean(b.dateAdded).localeCompare(clean(a.dateAdded)) || clean(a.sku).localeCompare(clean(b.sku)); });
    return copy;
  }

  function sellerGrade(rec) {
    const sleeve = clean(rec.sleeve);
    const media = clean(rec.media);
    if (sleeve && media && sleeve !== media) return sleeve + " / " + media;
    return sleeve || media || "";
  }

    function isNewArrival(rec, now) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean(rec && rec.dateAdded));
    if (!m) return false;
    const added = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(added);
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return false;
    const n = now ? new Date(now) : new Date();
    const today = Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
    const days = Math.round((today - added) / 86400000);
    return days >= 0 && days <= 14;
  }

  function featuredRecords(records) {
    const available = (records || []).filter(function (r) { return statusKind(r) === "available"; });
    const flagged = available.filter(function (r) { return /^(yes|y|true|1)$/i.test(clean(r.featured)); });
    return (flagged.length ? flagged : available).slice().sort(function (a, b) {
      return b.price - a.price || clean(a.sku).localeCompare(clean(b.sku));
    }).slice(0, flagged.length ? flagged.length : 4);
  }

  // Keep sold records visible in the default browse view.
  function inDefaultBrowse(rec) {
    const s = statusKind(rec);
    return s === "available" || s === "sold";
  }

  function cardHtml(rec) {
    const img = safeImageUrl(rec.image) || placeholderSvg(rec);
    const inCart = state.cart.indexOf(rec.sku) !== -1;
    const sold = statusKind(rec) !== "available";
    const genre = normalizeGenre(rec.genre);
    const grade = sellerGrade(rec);
    let note = clean(rec.notes);
    const gradeOnly = /^seller grade:\s*/i;
    if (gradeOnly.test(note)) {
      const rest = note.replace(gradeOnly, "").replace(/\.$/, "").trim();
      if (!grade || rest.toLowerCase() === grade.toLowerCase() || rest.toLowerCase() === ("good (g)") && grade.toUpperCase() === "G") note = "";
    }
    const gradeLabel = grade ? "Seller grade: " + grade : "Grade on request — message for photos";
    return '<article class="vcard' + (statusKind(rec) === "sold" ? " is-sold" : "") + '" data-sku="' + escapeHtml(rec.sku) + '">' +
      '<button type="button" class="cover" data-zoom="' + escapeHtml(rec.sku) + '" aria-label="View larger cover of ' + escapeHtml((rec.artist || "") + " – " + (rec.title || "")) + '">' +
      '<span class="vinyl" aria-hidden="true"></span>' +
      '<img src="' + escapeHtml(img) + '" alt="' + escapeHtml((rec.artist || "") + " – " + (rec.title || "")) + '">' +
      (statusKind(rec) === "sold" ? '<span class="sold-stamp"><span>Sold</span></span>' : sold ? '<span class="soldtag">On hold</span>' : "") +
      (!sold && isNewArrival(rec) ? '<span class="new-ribbon">New Arrival</span>' : "") +
      "</button>" +
      '<div class="vbody">' +
      "<h3>" + escapeHtml(rec.artist || "Unknown Artist") + "</h3>" +
      '<p class="album">' + escapeHtml(rec.title || "Unknown Title") + "</p>" +
      (note ? '<p class="note">' + escapeHtml(note) + "</p>" : "") +
      '<div class="cardfoot">' +
      '<p class="price">' + money(rec.price) + ' <span>CAD</span></p>' +
      '<span class="badge grade-badge" title="' + escapeHtml(gradeLabel) + '">' + escapeHtml(grade || "Ask") + "</span>" +
      "</div>" +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-buy="' + escapeHtml(rec.sku) + '" ' + (sold ? " disabled" : "") + '>' + (statusKind(rec) === "sold" ? "Sold" : "Buy Now") + '</button>' +
      '<button type="button" class="btn crate-mini' + (inCart ? " in" : "") + '" data-cart="' + escapeHtml(rec.sku) + '" aria-label="' + (inCart ? "Remove from crate" : "Add to crate") + '" title="' + (inCart ? "In your crate" : "Add to crate") + '"' + (sold ? " disabled" : "") + ">" + (inCart ? "✓" : "+") + "</button>" +
      "</div></div></article>";
  }

  function sectionHtml(group, records) {
    const count = records.length;
    const body = count
      ? '<div class="grid">' + records.map(cardHtml).join("") + "</div>"
      : '<div class="crate-empty"><p>Crate filling up — message your wantlist</p>' +
        '<a class="btn wantlist-btn" href="https://www.facebook.com/share/199FqZqnZf/" target="_blank" rel="noopener" aria-label="Message your wantlist for ' + escapeHtml(group.name) + ' on Facebook">Message your wantlist</a></div>';
    return '<section class="crate-section' + (count ? "" : " is-empty") + '" id="section-' + escapeHtml(group.slug) + '" data-genre="' + escapeHtml(group.name) + '">' +
      '<header class="crate-divider"><h2>' + escapeHtml(group.name) + '</h2><span>' + count + (count === 1 ? " record" : " records") + "</span></header>" +
      body + "</section>";
  }

  function renderGenreNav() {
    const nav = $("genreNav");
    if (!nav) return;
    const groups = groupByGenre(state.records.filter(function (rec) {
      if (state.status === "available") return inDefaultBrowse(rec);
      if (state.status === "sold") return statusKind(rec) === "sold";
      if (state.status === "in-stock") return statusKind(rec) === "available";
      return true;
    }));
    const active = state.section || "";
    const chips = ['<button type="button" class="crate-tab' + (active === "" && state.view === "grouped" ? " active" : "") + '" data-section="">All crates</button>',
      '<button type="button" class="crate-tab' + (state.view === "all" ? " active" : "") + '" data-view="all">All</button>'];
    groups.forEach(function (g) {
      const empty = g.records.length === 0;
      chips.push('<button type="button" class="crate-tab' + (active === g.name ? " active" : "") + (empty ? " dim" : "") + '" data-section="' + escapeHtml(g.name) + '">' + escapeHtml(g.name === "Compilations" ? "Comps" : g.name) + ' <span>' + g.records.length + "</span></button>");
    });
    nav.innerHTML = chips.join("");
  }

  function renderGrid() {
    const grid = $("grid");
    const list = sorted(state.records.filter(matches));
    $("resultCount").textContent = list.length + (list.length === 1 ? " record" : " records");
    renderGenreNav();
    if (state.loadError) {
      grid.innerHTML = '<p class="empty">' + escapeHtml(state.loadError) + "</p>";
      return;
    }
    if (!state.records.length) {
      $("resultCount").textContent = "Opening crate drop coming soon";
      grid.innerHTML = openingCrateHtml(cfg());
      return;
    }
    if (!list.length && (state.query || state.genre || state.format || state.grade || state.section)) {
      grid.innerHTML = '<p class="empty">No records match these filters.</p>';
      if (state.section) {
        const groups = groupByGenre([]);
        const g = groups.find(function (x) { return x.name === state.section; });
        if (g) grid.innerHTML = sectionHtml(g, []);
      }
      return;
    }
    if (state.view === "all" && !state.section) {
      grid.classList.add("flat");
      grid.innerHTML = '<div class="grid">' + list.map(cardHtml).join("") + "</div>";
      return;
    }
    grid.classList.remove("flat");
    const groups = groupByGenre(list);
    const shown = state.section ? groups.filter(function (g) { return g.name === state.section; }) : groups;
    grid.innerHTML = shown.map(function (g) { return sectionHtml(g, g.records); }).join("");
  }

  function renderCarousel() {
    const wrap = $("crateFlip");
    const track = $("flipTrack");
    if (!wrap || !track) return;
    const featured = featuredRecords(state.records);
    wrap.hidden = !featured.length;
    track.innerHTML = featured.map(function (rec, i) {
      const name = escapeHtml((rec.artist || "") + " – " + (rec.title || ""));
      const img = safeImageUrl(rec.image) || placeholderSvg(rec);
      return '<article class="flip-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + featured.length + '" data-sku="' + escapeHtml(rec.sku) + '">' +
        '<button type="button" class="flip-cover" data-zoom="' + escapeHtml(rec.sku) + '" aria-label="View larger cover of ' + name + '">' +
        '<span class="flip-vinyl" aria-hidden="true"></span><img src="' + escapeHtml(img) + '" alt="' + name + '">' +
        (isNewArrival(rec) ? '<span class="new-ribbon">New Arrival</span>' : "") +
        '</button><div class="flip-info"><div class="flip-text"><span class="flip-genre">' + escapeHtml(normalizeGenre(rec.genre)) + '</span>' +
        '<h3>' + escapeHtml(rec.artist || "Unknown Artist") + '</h3><p>' + escapeHtml(rec.title || "") + '</p>' +
        '<p class="flip-grade">' + escapeHtml(sellerGrade(rec) ? "Seller grade: " + sellerGrade(rec) : "Grade on request — message for photos") + '</p></div>' +
        '<p class="price">' + money(rec.price) + ' <span>CAD</span></p></div>' +
        '<div class="actions"><button type="button" class="btn primary" data-buy="' + escapeHtml(rec.sku) + '">Buy Now</button>' +
        '<button type="button" class="btn" data-flip-cart="' + escapeHtml(rec.sku) + '">' + (state.cart.indexOf(rec.sku) !== -1 ? "In Crate ✓" : "+ Add to Crate") + '</button></div>' +
        '</article>';
    }).join("");
    track.scrollLeft = 0;
    updateCarousel();
  }

  function updateCarousel() {
    const track = $("flipTrack");
    if (!track) return;
    const prev = $("flipPrev"), next = $("flipNext");
    if (prev) prev.disabled = track.scrollLeft <= 2;
    if (next) next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  }

  function moveCarousel(direction) {
    const track = $("flipTrack");
    const slide = track && track.querySelector(".flip-slide");
    if (!slide) return;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * (slide.getBoundingClientRect().width + gap), behavior: reduced ? "auto" : "smooth" });
  }

  function syncFlipCart() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-flip-cart]"), function (btn) {
      btn.textContent = state.cart.indexOf(btn.getAttribute("data-flip-cart")) !== -1 ? "In Crate ✓" : "+ Add to Crate";
    });
  }

  function toggleThemeLabel() {
    const btn = $("themeToggle");
    if (!btn) return;
    const light = document.documentElement.getAttribute("data-theme") === "light";
    btn.textContent = light ? "◐ Wood mode" : "☀ Light mode";
    btn.setAttribute("aria-label", light ? "Switch to warm wood mode" : "Switch to light mode");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", light ? "#f6ecd6" : "#3b2718");
  }

  function renderCart() {
    syncFlipCart();
    const items = cartRecords();
    $("cartCount").textContent = String(items.length);
    const box = $("cartItems");
    if (!items.length) {
      box.innerHTML = '<p class="muted">Your crate is empty. Add records to bundle them into one payment.</p>';
    } else {
      box.innerHTML = items.map(function (rec) {
        return '<div class="cartrow"><div><strong>' + escapeHtml(rec.artist) + " – " + escapeHtml(rec.title) + "</strong><span>" + escapeHtml(rec.sku) + " · " + money(rec.price) + " CAD</span></div>" +
          '<button type="button" class="btn small ghost" data-remove="' + escapeHtml(rec.sku) + '">Remove</button></div>';
      }).join("");
    }
    const method = $("cartDelivery").value || "manitoba";
    const totals = orderTotals(items, method, cfg());
    const separate = separateShipping(items, method, cfg());
    const saved = totals.quoteRequired ? 0 : round2(Math.max(0, separate - (totals.shipping || 0)));
    $("cartSubtotal").textContent = money(totals.subtotal) + " CAD";
    $("cartShip").textContent = shipText(totals);
    $("cartTotal").textContent = totalText(totals);
    $("cartSave").textContent = totals.quoteRequired
      ? "4 or more records: message for a combined shipping quote before payment."
      : items.length > 1 && saved > 0
      ? "Combined shipping saves " + money(saved) + " CAD versus shipping each LP separately. " + QUOTE_NOTE + "."
      : QUOTE_NOTE + ".";
    $("cartCheckout").disabled = !items.length;
  }

  function openCart(open) {
    $("cartPanel").classList.toggle("open", open);
    $("cartPanel").setAttribute("aria-hidden", open ? "false" : "true");
    $("scrim").hidden = !open && $("checkout").hidden;
    document.body.classList.toggle("lock", open || !$("checkout").hidden);
  }

  function openCheckout(items) {
    const purchasable = items.filter(function (r) { return statusKind(r) === "available"; });
    if (!purchasable.length) { toast("This record is no longer available"); return; }
    state.checkoutItems = purchasable;
    const methods = state.delivery || "manitoba";
    state.payTab = defaultPayTab(methods);
    $("checkout").hidden = false;
    $("scrim").hidden = false;
    document.body.classList.add("lock");
    renderCheckout();
    $("checkoutClose").focus();
  }

  function closeCheckout() {
    $("checkout").hidden = true;
    if (!$("cartPanel").classList.contains("open")) $("scrim").hidden = true;
    document.body.classList.toggle("lock", $("cartPanel").classList.contains("open"));
  }

  function renderCheckout() {
    const items = state.checkoutItems;
    const method = state.delivery;
    const c = cfg();
    const totals = orderTotals(items, method, c);
    $("checkoutItems").innerHTML = items.map(function (rec) {
      return "<li><span>" + escapeHtml(itemLabel(rec)) + "</span><strong>" + money(rec.price) + "</strong></li>";
    }).join("");
    $("coSubtotal").textContent = money(totals.subtotal) + " CAD";
    $("coShip").textContent = shipText(totals);
    $("coTotal").textContent = totalText(totals);
    Array.prototype.forEach.call(document.querySelectorAll("[name=delivery]"), function (input) {
      input.checked = input.value === method;
    });

    const et = etransferDetails(items, method, c);
    $("etAmount").textContent = et.amount == null ? "Message for combined quote" : money(et.amount) + " CAD";
    $("etEmail").textContent = et.configured ? et.email : "Message Vinyl Beat for the e-Transfer address";
    $("etMemo").textContent = et.memo;
    $("etHint").textContent = et.configured
      ? "Send the exact CAD total by Interac e-Transfer. If Autodeposit is on, you will not need a security question. Put the memo in the message field so the payment matches this record."
      : "The shop e-Transfer address is not set yet. Copy the claim message and send it to Vinyl Beat on Facebook. We will reply with the e-Transfer address.";

    const link = paypalLink(items, method, c);
    $("ppAmount").textContent = totalText(totals);
    const ppBtn = $("ppOpen");
    if (link) {
      ppBtn.hidden = false;
      ppBtn.href = link;
      ppBtn.textContent = "Pay " + money(totals.total) + " CAD with PayPal";
      $("ppHint").textContent = "Opens PayPal.Me for this exact CAD total. PayPal is the easy option for USA and worldwide buyers.";
      $("ppCopyInvoice").hidden = true;
    } else {
      ppBtn.hidden = true;
      $("ppCopyInvoice").hidden = false;
      $("ppHint").textContent = "PayPal.Me is not set yet. Copy a ready invoice request and message Vinyl Beat on Facebook.";
    }

    const fb = $("fbLink");
    fb.href = c.facebookPageUrl || "https://www.facebook.com/";

    const etTab = $("tabEtransfer");
    const ppTab = $("tabPaypal");
    const etOn = state.payTab !== "paypal";
    etTab.classList.toggle("active", etOn);
    ppTab.classList.toggle("active", !etOn);
    etTab.setAttribute("aria-selected", etOn ? "true" : "false");
    ppTab.setAttribute("aria-selected", etOn ? "false" : "true");
    $("panelEtransfer").hidden = !etOn;
    $("panelPaypal").hidden = etOn;
  }

  function applyBranding() {
    const c = cfg();
    document.title = c.shopName + " — " + c.tagline;
    $("shopName").textContent = c.shopName;
    $("tagline").textContent = c.tagline;
    if ($("cityLine")) $("cityLine").textContent = c.city;
    $("footTag").textContent = c.tagline;
    const fb = c.facebookPageUrl || "https://www.facebook.com/";
    if ($("fbNav")) $("fbNav").href = fb;
    $("fbFoot").href = fb;
    Array.prototype.forEach.call(document.querySelectorAll("[data-fb-link]"), function (a) {
      a.href = fb;
    });
    const donateEmail = $("donateEmail");
    if (donateEmail && c.etransferEmail) donateEmail.textContent = c.etransferEmail;
  }

  async function loadInventory() {
    const url = normalizeInventoryUrl(cfg().inventoryCsvUrl);
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load inventory (" + res.status + ").");
      const text = await res.text();
      state.records = visibleCatalog(recordsFromCsv(text), cfg());
      state.loadError = "";
      const known = {};
      state.records.forEach(function (r) { known[r.sku] = true; });
      state.records.forEach(function (r) { if (statusKind(r) !== "available") known[r.sku] = false; });
      state.cart = state.cart.filter(function (sku) { return known[sku]; });
      saveCart();
    } catch (e) {
      state.records = [];
      state.loadError = "The catalog could not be loaded. If you opened this file directly, serve the folder over http, or check inventoryCsvUrl in config.js.";
    }
    const grid = $("grid");
    if (grid) grid.removeAttribute("aria-busy");
    renderCarousel();
    fillSelect("genreFilter", genreList(cfg()), "All genres");
    fillSelect("formatFilter", uniqueValues("format"), "All formats");
    renderGrid();
    renderCart();
  }


  function setSection(name, view) {
    state.section = name || "";
    state.view = view || "grouped";
    state.genre = "";
    if ($("genreFilter")) $("genreFilter").value = state.section;
    renderGrid();
  }

  function applyHash() {
    const hash = decodeURIComponent((location.hash || "").replace(/^#/, "")).toLowerCase();
    if (!hash) return;
    if (hash === "all") { setSection("", "all"); return; }
    const hit = genreList(cfg()).find(function (g) { return genreSlug(g) === hash; });
    if (hit) setSection(hit, "grouped");
  }

  function fillDeliveryControls() {
    const zones = zoneList(cfg());
    const cart = $("cartDelivery");
    if (cart) {
      const current = cart.value || "manitoba";
      cart.innerHTML = zones.map(function (z) {
        return '<option value="' + escapeHtml(z.id) + '">' + escapeHtml(z.label) + (z.id === "pickup" ? "" : " — est.") + "</option>";
      }).join("");
      cart.value = zones.some(function (z) { return z.id === current; }) ? current : "manitoba";
    }
    const box = $("deliveryChoices");
    if (box) {
      box.innerHTML = zones.map(function (z, i) {
        const checked = z.id === (state.delivery || "manitoba") ? " checked" : "";
        return '<label><input type="radio" name="delivery" value="' + escapeHtml(z.id) + '"' + checked + "> " + escapeHtml(z.label) + "</label>";
      }).join("");
    }
    const est = $("estZone");
    if (est) {
      est.innerHTML = zones.map(function (z) {
        return '<option value="' + escapeHtml(z.id) + '"' + (z.id === "manitoba" ? " selected" : "") + ">" + escapeHtml(z.label) + "</option>";
      }).join("");
    }
  }

  function renderEstimate() {
    const out = $("estResult");
    if (!out) return;
    const zone = $("estZone") ? $("estZone").value : "manitoba";
    const count = Math.max(1, parseInt($("estCount") && $("estCount").value, 10) || 1);
    const q = shippingQuote(zone, count, cfg());
    if (q.quoteRequired) {
      out.textContent = "Message for combined quote. " + QUOTE_NOTE + ".";
      return;
    }
    if (q.zone.id === "pickup") {
      out.textContent = "Winnipeg pickup — Free.";
      return;
    }
    const extra = count > 1 ? " (" + money(q.zone.first) + " first record + " + money(q.zone.additional) + " each additional)" : " (first record)";
    out.textContent = money(q.amount) + " CAD" + extra + ". " + QUOTE_NOTE + ".";
  }

  function openLightbox(sku) {
    const rec = findRecord(sku);
    const box = $("lightbox");
    if (!rec || !box) return;
    $("lightboxImg").src = safeImageUrl(rec.image) || placeholderSvg(rec);
    $("lightboxImg").alt = (rec.artist || "") + " – " + (rec.title || "");
    $("lightboxCap").textContent = (rec.artist || "") + " – " + (rec.title || "") + " · " + rec.sku;
    box.hidden = false;
    document.body.classList.add("lock");
  }

  function closeLightbox() {
    const box = $("lightbox");
    if (!box || box.hidden) return;
    box.hidden = true;
    if (!$("cartPanel").classList.contains("open") && $("checkout").hidden) document.body.classList.remove("lock");
  }

  function bind() {
    $("search").addEventListener("input", function () { state.query = $("search").value; renderGrid(); });
    $("statusFilter").addEventListener("change", function () { state.status = $("statusFilter").value; renderGrid(); });
    $("genreFilter").addEventListener("change", function () {
      state.genre = "";
      state.section = $("genreFilter").value;
      state.view = "grouped";
      renderGrid();
    });
    const genreNav = $("genreNav");
    if (genreNav) {
      genreNav.addEventListener("click", function (e) {
        const btn = e.target.closest("[data-section], [data-view]");
        if (!btn) return;
        if (btn.getAttribute("data-view") === "all") {
          setSection("", "all");
          history.replaceState(null, "", "#all");
          return;
        }
        const name = btn.getAttribute("data-section") || "";
        setSection(name, "grouped");
        history.replaceState(null, "", name ? "#" + genreSlug(name) : "#crates");
      });
    }
    window.addEventListener("hashchange", applyHash);
    ["estZone", "estCount"].forEach(function (id) {
      const el = $(id);
      if (el) el.addEventListener("input", renderEstimate);
      if (el) el.addEventListener("change", renderEstimate);
    });
    const lightbox = $("lightbox");
    if (lightbox) {
      lightbox.addEventListener("click", function (e) {
        if (e.target === lightbox || e.target.closest("[data-close-lightbox]")) closeLightbox();
      });
    }
    $("formatFilter").addEventListener("change", function () { state.format = $("formatFilter").value; renderGrid(); });
    $("gradeFilter").addEventListener("change", function () { state.grade = $("gradeFilter").value; renderGrid(); });
    $("sortFilter").addEventListener("change", function () { state.sort = $("sortFilter").value; renderGrid(); });

    toggleThemeLabel();
    if ($("themeToggle")) $("themeToggle").addEventListener("click", function () {
      const light = document.documentElement.getAttribute("data-theme") !== "light";
      if (light) document.documentElement.setAttribute("data-theme", "light");
      else document.documentElement.removeAttribute("data-theme");
      try { localStorage.setItem("vinylbeat.theme", light ? "light" : "wood"); } catch (e) { /* private mode */ }
      toggleThemeLabel();
    });
    if ($("flipTrack")) {
      $("flipPrev").addEventListener("click", function () { moveCarousel(-1); });
      $("flipNext").addEventListener("click", function () { moveCarousel(1); });
      $("flipTrack").addEventListener("scroll", updateCarousel, { passive: true });
      window.addEventListener("resize", updateCarousel);
      $("flipTrack").addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          moveCarousel(e.key === "ArrowRight" ? 1 : -1);
        }
      });
    }
    function recordClick(e) {
      const buy = e.target.closest("[data-buy]");
      const add = e.target.closest("[data-cart], [data-flip-cart]");
      const zoom = e.target.closest("[data-zoom]");
      if (zoom) {
        openLightbox(zoom.getAttribute("data-zoom"));
      } else if (buy) {
        const rec = findRecord(buy.getAttribute("data-buy"));
        if (rec) openCheckout([rec]);
      } else if (add) {
        const sku = add.getAttribute("data-cart") || add.getAttribute("data-flip-cart");
        const rec = findRecord(sku);
        if (!rec || statusKind(rec) !== "available") return;
        const idx = state.cart.indexOf(sku);
        if (idx === -1) { state.cart.push(sku); toast("Added to crate"); }
        else { state.cart.splice(idx, 1); toast("Removed from crate"); }
        saveCart();
        renderGrid();
        renderCart();
      }
    }
    $("grid").addEventListener("click", recordClick);
    if ($("flipTrack")) $("flipTrack").addEventListener("click", recordClick);

    $("cartOpen").addEventListener("click", function () { openCart(true); renderCart(); });
    $("cartClose").addEventListener("click", function () { openCart(false); });
    $("scrim").addEventListener("click", function () { openCart(false); closeCheckout(); });
    $("cartDelivery").addEventListener("change", renderCart);
    $("cartItems").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-remove]");
      if (!btn) return;
      state.cart = state.cart.filter(function (sku) { return sku !== btn.getAttribute("data-remove"); });
      saveCart();
      renderGrid();
      renderCart();
    });
    $("cartCheckout").addEventListener("click", function () {
      const items = cartRecords();
      if (!items.length) return;
      state.delivery = $("cartDelivery").value || "manitoba";
      openCart(false);
      openCheckout(items);
    });

    $("checkoutClose").addEventListener("click", closeCheckout);
    Array.prototype.forEach.call(document.querySelectorAll("[name=delivery]"), function (input) {
      input.addEventListener("change", function () {
        if (!input.checked) return;
        state.delivery = input.value;
        state.payTab = defaultPayTab(state.delivery);
        renderCheckout();
      });
    });
    $("tabEtransfer").addEventListener("click", function () { state.payTab = "etransfer"; renderCheckout(); });
    $("tabPaypal").addEventListener("click", function () { state.payTab = "paypal"; renderCheckout(); });
    $("copyEt").addEventListener("click", function () {
      copyText(etransferDetails(state.checkoutItems, state.delivery, cfg()).text, "e-Transfer details copied");
    });
    $("copyClaimEt").addEventListener("click", function () {
      copyText(claimMessage(state.checkoutItems, state.delivery, "etransfer", cfg()), "Claim message copied");
    });
    $("copyClaimPp").addEventListener("click", function () {
      copyText(claimMessage(state.checkoutItems, state.delivery, "paypal", cfg()), "Claim message copied");
    });
    $("ppCopyInvoice").addEventListener("click", function () {
      copyText(paypalInvoiceRequest(state.checkoutItems, state.delivery, cfg()), "PayPal invoice request copied");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { closeCheckout(); openCart(false); closeLightbox(); }
    });
    const copyDonate = $("copyDonateEmail");
    if (copyDonate) {
      copyDonate.addEventListener("click", function () {
        const email = clean(cfg().etransferEmail) || "gtmm204@gmail.com";
        copyText(email, "Email copied");
      });
    }
  }

  function initUI() {
    if (!$("grid")) return;
    applyBranding();
    renderEcosystem();
    state.cart = loadCart();
    fillDeliveryControls();
    bind();
    renderEstimate();
    loadInventory().then(function () { applyHash(); });
  }

  return {
    DEFAULTS: DEFAULTS,
    SIGNATURE: SIGNATURE,
    parseCsv: parseCsv,
    recordsFromCsv: recordsFromCsv,
    normalizeInventoryUrl: normalizeInventoryUrl,
    shippingFor: shippingFor,
    shippingQuote: shippingQuote,
    groupByGenre: groupByGenre,
    genreList: genreList,
    genreSlug: genreSlug,
    normalizeGenre: normalizeGenre,
    sellerGrade: sellerGrade,
    isNewArrival: isNewArrival,
    featuredRecords: featuredRecords,
    orderTotals: orderTotals,
    separateShipping: separateShipping,
    referenceMemo: referenceMemo,
    etransferDetails: etransferDetails,
    claimMessage: claimMessage,
    paypalLink: paypalLink,
    paypalInvoiceRequest: paypalInvoiceRequest,
    statusKind: statusKind,
    isSample: isSample,
    isPlaceholderRecord: isPlaceholderRecord,
    showSampleRecords: showSampleRecords,
    visibleCatalog: visibleCatalog,
    hasRealAvailable: hasRealAvailable,
    openingCrateHtml: openingCrateHtml,
    defaultPayTab: defaultPayTab,
    placeholderSvg: placeholderSvg,
    initUI: initUI,
    ecosystemLinks: ecosystemLinks,
    ecosystemCardsHtml: ecosystemCardsHtml,
    ecosystemChipsHtml: ecosystemChipsHtml
  };
});
