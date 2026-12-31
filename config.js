/* VINYL Beat storefront settings.
   Edit the values below, save, and re-upload this file. Nothing else needs to change.
   Public shop copy uses "Big G" and "Vinyl Beat / Beat Mode Productions (Winnipeg, MB)" only. */
window.VINYL_BEAT_CONFIG = {
  shopName: "VINYL Beat",
  tagline: "Rare Vinyl. Worldwide Crates.",
  city: "Winnipeg, MB, Canada",

  // Catalog source.
  // Leave "./inventory.csv" to use the CSV file sitting next to this page.
  // OR paste a published Google Sheet CSV link so a new row in the sheet updates the live shop.
  // In Google Sheets: File > Share > Publish to web > choose the sheet > Comma-separated values (.csv) > Publish.
  // A normal "anyone with the link can view" share link also works; the shop converts it to CSV.
  inventoryCsvUrl: "./inventory.csv",

  // Set to true to preview EXAMPLE-* sample records locally.
  showSampleRecords: false,

  // Interac e-Transfer address buyers should send payment to.
  // Leave blank until you choose the address. Do not invent one.
  // While blank, checkout tells the buyer to message Vinyl Beat for the e-Transfer address.
  // When set, checkout shows that address plus Autodeposit instructions.
  // Example shape only (not a real address): "payments@yourdomain.com"
  etransferEmail: "gtmm204@gmail.com",

  // Optional PayPal.Me handle, without the paypal.me/ prefix. Example: "vinylbeat"
  // Leave blank to fall back to "Request PayPal Invoice / Message Vinyl Beat".
  paypalMeHandle: "studioquest",

  // Paste the exact Vinyl Beat Facebook Page URL here.
  facebookPageUrl: "https://www.facebook.com/share/199FqZqnZf/",

  // Buyer-facing shipping charges in CAD. Planning defaults, not live carrier quotes.
  // extraLpCanada is added for each additional LP in the same order.
  shipping: { pickup: 0, canada: 22, usa: 25, intl: 60, extraLpCanada: 3 },

  // Genre crate sections, in display order. Empty sections stay visible.
  genres: ["Classic Rock", "Metal", "Hip Hop", "Soundtracks", "Compilations", "Country", "Folk", "Jazz", "R&B & Soul", "Other"],

  // Shipping estimates in CAD: first record, then each additional record.
  // Rounded up from Canada Post counter rates to cover tax and the LP mailer.
  // 4 or more records: buyer is asked to message for a combined quote.
  shippingQuoteFrom: 4,
  shippingZones: [
    { id: "pickup", label: "Winnipeg pickup — Free", first: 0, additional: 0 },
    { id: "manitoba", label: "Manitoba", first: 18, additional: 4 },
    { id: "west", label: "Prairies / West (SK, AB, BC)", first: 24, additional: 5 },
    { id: "central", label: "Central (ON, QC)", first: 24, additional: 5 },
    { id: "atlantic", label: "Atlantic & North", first: 28, additional: 5 },
    { id: "usa", label: "USA (tracked)", first: 26, additional: 8 },
    { id: "intl", label: "International (tracked)", first: 80, additional: 20 }
  ],
  // Beat Mode family links shown in the "Part of the Beat Mode Family" strip,
  // the checkout "Explore Beat Mode" footer, and the printable mailer insert slips.
  // Only include links you have checked are live. Remove an entry to hide it.
  ecosystem: [
    { name: "BeatMode.ca", url: "https://beatmode.ca/", blurb: "Beat Mode Canada: student-made Canadian music and classroom tools." },
    { name: "Beat Mode Edu", url: "https://beatmode.ca/edu", blurb: "Free music education ideas and tools for Canadian classrooms." },
    { name: "Spatial Studio", url: "https://spatial.beatmode.ca/", blurb: "Free in-browser spatial and translation studio for producers." },
    { name: "Spatial Studio v2.0 Offline Pro", url: "https://beatmode.gumroad.com/l/nqqcqa", blurb: "The offline Pro edition of Spatial Studio on Gumroad." },
    { name: "@BeatModeHQ on X", url: "https://x.com/BeatModeHQ", blurb: "Follow Beat Mode Canada for beats, drops, and studio news." },
    { name: "Vinyl Beat on Facebook", url: "https://www.facebook.com/share/199FqZqnZf/", blurb: "Weekly crate drops and claims on the Vinyl Beat Facebook Page." }
  ],

  // One-line Beat Mode plug the Seller Lister can add to posts.
  crossPromoLine: "More from Beat Mode: free Spatial Studio at spatial.beatmode.ca and Canadian music education at beatmode.ca",

  // Public shop address printed on the mailer insert slips.
  storefrontUrl: "https://beatmode204.github.io/vinyl-beat/"
};
