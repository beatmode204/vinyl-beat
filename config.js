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

  // Interac e-Transfer address buyers should send payment to.
  // Leave blank until you choose the address. Do not invent one.
  // While blank, checkout tells the buyer to message Vinyl Beat for the e-Transfer address.
  // When set, checkout shows that address plus Autodeposit instructions.
  // Example shape only (not a real address): "payments@yourdomain.com"
  etransferEmail: "gtmm204@gmail.com",

  // Optional PayPal.Me handle, without the paypal.me/ prefix. Example: "vinylbeat"
  // Leave blank to fall back to "Request PayPal Invoice / Message Vinyl Beat".
  paypalMeHandle: "",

  // Paste the exact Vinyl Beat Facebook Page URL here.
  facebookPageUrl: "https://www.facebook.com/beatmode204/",

  // Buyer-facing shipping charges in CAD. Planning defaults, not live carrier quotes.
  // extraLpCanada is added for each additional LP in the same order.
  shipping: { pickup: 0, canada: 22, usa: 25, intl: 60, extraLpCanada: 3 },
  // Beat Mode family links shown in the "Part of the Beat Mode Family" strip,
  // the checkout "Explore Beat Mode" footer, and the printable mailer insert slips.
  // Only include links you have checked are live. Remove an entry to hide it.
  ecosystem: [
    { name: "BeatMode.ca", url: "https://beatmode.ca/", blurb: "Beat Mode Canada: student-made Canadian music and classroom tools." },
    { name: "Beat Mode Edu", url: "https://beatmode.ca/edu", blurb: "Free music education ideas and tools for Canadian classrooms." },
    { name: "Spatial Studio", url: "https://spatial.beatmode.ca/", blurb: "Free in-browser spatial and translation studio for producers." },
    { name: "Spatial Studio v2.0 Offline Pro", url: "https://beatmode.gumroad.com/l/nqqcqa", blurb: "The offline Pro edition of Spatial Studio on Gumroad." },
    { name: "@BeatModeHQ on X", url: "https://x.com/BeatModeHQ", blurb: "Follow Beat Mode Canada for beats, drops, and studio news." },
    { name: "Vinyl Beat on Facebook", url: "https://www.facebook.com/beatmode204/", blurb: "Weekly crate drops and claims on the Vinyl Beat Facebook Page." }
  ],

  // One-line Beat Mode plug the Seller Lister can add to posts.
  crossPromoLine: "More from Beat Mode: free Spatial Studio at spatial.beatmode.ca and Canadian music education at beatmode.ca",

  // Public shop address printed on the mailer insert slips.
  storefrontUrl: "https://beatmode204.github.io/vinyl-beat/"
};
