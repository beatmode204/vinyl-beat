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
  shipping: { pickup: 0, canada: 22, usa: 25, intl: 60, extraLpCanada: 3 }
};
