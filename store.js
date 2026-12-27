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
  const SIGNATURE = "Big G — Vinyl Beat / Beat Mode Productions (Winnipeg, MB)";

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
    "image": "image"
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
      if (!rec.sku && !rec.artist && !rec.title) continue;
      if (!rec.sku) rec.sku = "ROW-" + r;
      out.push(rec);
    }
    return out;
  }

  function isSample(rec) {
    return /^EXAMPLE/i.test(clean(rec.sku)) || /example row/i.test(clean(rec.producer) + " " + clean(rec.notes));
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

  function shippingFor(method, count, shipping) {
    const s = Object.assign({}, DEFAULTS.shipping, shipping || {});
    const n = Math.max(0, count | 0);
    if (n === 0 || method === "pickup") return 0;
    const base = method === "usa" ? num(s.usa) : method === "intl" ? num(s.intl) : num(s.canada);
    const extra = Math.max(0, n - 1) * num(s.extraLpCanada);
    return round2(base + extra);
  }

  function orderTotals(items, method, shipping) {
    const list = items || [];
    const subtotal = round2(list.reduce(function (sum, rec) { return sum + num(rec.price); }, 0));
    const ship = shippingFor(method, list.length, shipping);
    return { count: list.length, subtotal: subtotal, shipping: ship, total: round2(subtotal + ship) };
  }

  function separateShipping(items, method, shipping) {
    const list = items || [];
    if (!list.length || method === "pickup") return 0;
    return round2(list.reduce(function (sum) { return sum + shippingFor(method, 1, shipping); }, 0));
  }

  function deliveryLabel(method) {
    if (method === "pickup") return "Winnipeg Local Pickup";
    if (method === "usa") return "USA Tracked Shipping";
    if (method === "intl") return "Worldwide Tracked Shipping";
    return "Canada Tracked Shipping";
  }

  function defaultPayTab(method) {
    return method === "usa" || method === "intl" ? "paypal" : "etransfer";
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
    const totals = orderTotals(items, method, c.shipping);
    const email = configuredEmail(c);
    const memo = referenceMemo(items);
    const lines = [
      "Interac e-Transfer — Vinyl Beat",
      "Amount: " + money(totals.total) + " CAD",
      email ? "Send to: " + email : "Send to: Message Vinyl Beat for the e-Transfer address",
      "Message / memo: " + memo,
      "Delivery: " + deliveryLabel(method)
    ];
    if (email) lines.push("If Autodeposit is on, no security question is needed.");
    else lines.push("The e-Transfer address is not published yet. Message Vinyl Beat on Facebook and we will send it.");
    return {
      email: email,
      amount: totals.total,
      memo: memo,
      text: lines.join("\n"),
      configured: !!email
    };
  }

  function claimMessage(items, method, payMethod, config) {
    const c = config || cfg();
    const totals = orderTotals(items, method, c.shipping);
    const lines = ["Hi Vinyl Beat! I'd like to claim:"];
    (items || []).forEach(function (rec) {
      lines.push(itemLabel(rec) + " — " + money(rec.price) + " CAD");
    });
    lines.push("Delivery: " + deliveryLabel(method));
    lines.push("Records: " + money(totals.subtotal) + " CAD");
    lines.push("Shipping: " + money(totals.shipping) + " CAD");
    lines.push("Total: " + money(totals.total) + " CAD");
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
    const total = orderTotals(items, method, (config || cfg()).shipping).total;
    return "https://www.paypal.me/" + encodeURIComponent(handle) + "/" + total.toFixed(2) + "CAD";
  }

  function paypalInvoiceRequest(items, method, config) {
    const totals = orderTotals(items, method, (config || cfg()).shipping);
    return [
      "Hi Vinyl Beat! Please send a PayPal invoice for " + money(totals.total) + " CAD.",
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
    format: "",
    grade: "",
    sort: "newest",
    checkoutItems: [],
    delivery: "canada",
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
    if (state.status === "available" && statusKind(rec) !== "available") return false;
    if (state.status === "sold" && statusKind(rec) !== "sold") return false;
    if (state.genre && clean(rec.genre) !== state.genre) return false;
    if (state.format && clean(rec.format) !== state.format) return false;
    if (state.grade) {
      const g = state.grade.toUpperCase();
      if (clean(rec.sleeve).toUpperCase() !== g && clean(rec.media).toUpperCase() !== g) return false;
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
    else copy.sort(function (a, b) { return clean(b.dateAdded).localeCompare(clean(a.dateAdded)) || clean(b.sku).localeCompare(clean(a.sku)); });
    return copy;
  }

  function gradeBadge(label, grade) {
    if (!clean(grade)) return "";
    return '<span class="badge">' + escapeHtml(label) + " " + escapeHtml(grade) + "</span>";
  }

  function cardHtml(rec) {
    const img = safeImageUrl(rec.image) || placeholderSvg(rec);
    const inCart = state.cart.indexOf(rec.sku) !== -1;
    const sold = statusKind(rec) !== "available";
    const meta = [rec.year, rec.format, rec.label, rec.catalog ? "Cat# " + rec.catalog : ""].filter(Boolean).join(" · ");
    const note = clean(rec.notes);
    const producer = clean(rec.producer).replace(/^EXAMPLE ROW[^.]*\.\s*/i, "");
    return '<article class="vcard" data-sku="' + escapeHtml(rec.sku) + '">' +
      '<div class="cover"><img src="' + escapeHtml(img) + '" alt="' + escapeHtml((rec.artist || "") + " – " + (rec.title || "")) + '" loading="lazy">' +
      (isSample(rec) ? '<span class="sample">Sample</span>' : "") +
      (sold ? '<span class="soldtag">' + escapeHtml(statusKind(rec) === "sold" ? "Sold" : "On hold") + "</span>" : "") +
      "</div>" +
      '<div class="vbody">' +
      '<p class="sku">' + escapeHtml(rec.sku) + (rec.genre ? " · " + escapeHtml(rec.genre) : "") + "</p>" +
      "<h3>" + escapeHtml(rec.artist || "Unknown Artist") + "</h3>" +
      '<p class="album">' + escapeHtml(rec.title || "Unknown Title") + "</p>" +
      '<p class="meta">' + escapeHtml(meta) + "</p>" +
      '<div class="badges">' + gradeBadge("Sleeve", rec.sleeve) + gradeBadge("Media", rec.media) + "</div>" +
      (note ? '<p class="note">' + escapeHtml(note) + "</p>" : "") +
      (producer && !/^EXAMPLE/i.test(producer) && !/^Sample listing/i.test(producer) ? '<p class="producer">Producer\'s Note: ' + escapeHtml(producer) + "</p>" : "") +
      '<p class="price">' + money(rec.price) + ' <span>CAD</span></p>' +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-buy="' + escapeHtml(rec.sku) + '"' + (sold ? " disabled" : "") + ">Buy Now (e-Transfer / PayPal)</button>" +
      '<button type="button" class="btn" data-cart="' + escapeHtml(rec.sku) + '"' + (sold ? " disabled" : "") + ">" + (inCart ? "In Crate ✓" : "+ Add to Crate") + "</button>" +
      "</div></div></article>";
  }

  function renderGrid() {
    const grid = $("grid");
    const list = sorted(state.records.filter(matches));
    $("resultCount").textContent = list.length + (list.length === 1 ? " record" : " records");
    if (state.loadError) {
      grid.innerHTML = '<p class="empty">' + escapeHtml(state.loadError) + "</p>";
      return;
    }
    if (!list.length) {
      grid.innerHTML = '<p class="empty">No records match these filters.</p>';
      return;
    }
    grid.innerHTML = list.map(cardHtml).join("");
  }

  function renderCart() {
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
    const method = $("cartDelivery").value || "canada";
    const totals = orderTotals(items, method, cfg().shipping);
    const separate = separateShipping(items, method, cfg().shipping);
    const saved = round2(Math.max(0, separate - totals.shipping));
    $("cartSubtotal").textContent = money(totals.subtotal) + " CAD";
    $("cartShip").textContent = money(totals.shipping) + " CAD";
    $("cartTotal").textContent = money(totals.total) + " CAD";
    $("cartSave").textContent = items.length > 1 && saved > 0
      ? "Combined shipping saves " + money(saved) + " CAD versus shipping each LP separately."
      : items.length > 1 ? "Shipping is combined into one payment." : "Add another LP to combine shipping.";
    $("cartCheckout").disabled = !items.length;
  }

  function openCart(open) {
    $("cartPanel").classList.toggle("open", open);
    $("cartPanel").setAttribute("aria-hidden", open ? "false" : "true");
    $("scrim").hidden = !open && $("checkout").hidden;
    document.body.classList.toggle("lock", open || !$("checkout").hidden);
  }

  function openCheckout(items) {
    state.checkoutItems = items.slice();
    const methods = state.delivery || "canada";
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
    const totals = orderTotals(items, method, c.shipping);
    $("checkoutItems").innerHTML = items.map(function (rec) {
      return "<li><span>" + escapeHtml(itemLabel(rec)) + "</span><strong>" + money(rec.price) + "</strong></li>";
    }).join("");
    $("coSubtotal").textContent = money(totals.subtotal) + " CAD";
    $("coShip").textContent = money(totals.shipping) + " CAD";
    $("coTotal").textContent = money(totals.total) + " CAD";
    Array.prototype.forEach.call(document.querySelectorAll("[name=delivery]"), function (input) {
      input.checked = input.value === method;
    });

    const et = etransferDetails(items, method, c);
    $("etAmount").textContent = money(et.amount) + " CAD";
    $("etEmail").textContent = et.configured ? et.email : "Message Vinyl Beat for the e-Transfer address";
    $("etMemo").textContent = et.memo;
    $("etHint").textContent = et.configured
      ? "Send the exact CAD total by Interac e-Transfer. If Autodeposit is on, you will not need a security question. Put the memo in the message field so the payment matches this record."
      : "The shop e-Transfer address is not set yet. Copy the claim message and send it to Vinyl Beat on Facebook. We will reply with the e-Transfer address.";

    const link = paypalLink(items, method, c);
    $("ppAmount").textContent = money(totals.total) + " CAD";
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
    $("cityLine").textContent = c.city;
    $("footTag").textContent = c.tagline;
    const fb = c.facebookPageUrl || "https://www.facebook.com/";
    $("fbNav").href = fb;
    $("fbFoot").href = fb;
  }

  async function loadInventory() {
    const url = normalizeInventoryUrl(cfg().inventoryCsvUrl);
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load inventory (" + res.status + ").");
      const text = await res.text();
      state.records = recordsFromCsv(text);
      state.loadError = "";
      const known = {};
      state.records.forEach(function (r) { known[r.sku] = true; });
      state.cart = state.cart.filter(function (sku) { return known[sku]; });
      saveCart();
    } catch (e) {
      state.records = [];
      state.loadError = "The catalog could not be loaded. If you opened this file directly, serve the folder over http, or check inventoryCsvUrl in config.js.";
    }
    fillSelect("genreFilter", uniqueValues("genre"), "All genres");
    fillSelect("formatFilter", uniqueValues("format"), "All formats");
    renderGrid();
    renderCart();
  }

  function bind() {
    $("search").addEventListener("input", function () { state.query = $("search").value; renderGrid(); });
    $("statusFilter").addEventListener("change", function () { state.status = $("statusFilter").value; renderGrid(); });
    $("genreFilter").addEventListener("change", function () { state.genre = $("genreFilter").value; renderGrid(); });
    $("formatFilter").addEventListener("change", function () { state.format = $("formatFilter").value; renderGrid(); });
    $("gradeFilter").addEventListener("change", function () { state.grade = $("gradeFilter").value; renderGrid(); });
    $("sortFilter").addEventListener("change", function () { state.sort = $("sortFilter").value; renderGrid(); });

    $("grid").addEventListener("click", function (e) {
      const buy = e.target.closest("[data-buy]");
      const add = e.target.closest("[data-cart]");
      if (buy) {
        const rec = findRecord(buy.getAttribute("data-buy"));
        if (rec) openCheckout([rec]);
      } else if (add) {
        const sku = add.getAttribute("data-cart");
        const idx = state.cart.indexOf(sku);
        if (idx === -1) { state.cart.push(sku); toast("Added to crate"); }
        else { state.cart.splice(idx, 1); toast("Removed from crate"); }
        saveCart();
        renderGrid();
        renderCart();
      }
    });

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
      state.delivery = $("cartDelivery").value || "canada";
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
      if (e.key === "Escape") { closeCheckout(); openCart(false); }
    });
  }

  function initUI() {
    if (!$("grid")) return;
    applyBranding();
    renderEcosystem();
    state.cart = loadCart();
    bind();
    loadInventory();
  }

  return {
    DEFAULTS: DEFAULTS,
    SIGNATURE: SIGNATURE,
    parseCsv: parseCsv,
    recordsFromCsv: recordsFromCsv,
    normalizeInventoryUrl: normalizeInventoryUrl,
    shippingFor: shippingFor,
    orderTotals: orderTotals,
    separateShipping: separateShipping,
    referenceMemo: referenceMemo,
    etransferDetails: etransferDetails,
    claimMessage: claimMessage,
    paypalLink: paypalLink,
    paypalInvoiceRequest: paypalInvoiceRequest,
    statusKind: statusKind,
    isSample: isSample,
    defaultPayTab: defaultPayTab,
    placeholderSvg: placeholderSvg,
    initUI: initUI,
    ecosystemLinks: ecosystemLinks,
    ecosystemCardsHtml: ecosystemCardsHtml,
    ecosystemChipsHtml: ecosystemChipsHtml
  };
});
