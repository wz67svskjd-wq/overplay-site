// Overplay public client settings (publishable values only).
window.OP_MP = {
  url: "https://zhmbfmjtagdrknilepqm.supabase.co",
  key: "sb_publishable_OeXQxDDNmAgn-A-mAWNjdw_dLDyL9Gt",
  overproOpen: false,   // founder, 25 Dec 2026: OverPRO is a work in progress. false = a cross, no price and nothing to buy, on every page; true = on sale again (then also run gen/terms.py)
  liveFree: true,   // founder, 28 Dec 2026: everybody sees what is going on live. The live win chance on the match page: true = everybody sees the three percentages, false = OverPRO only. Why it moved, the line of the match, the next goal and how it could end are OverPRO either way
  creatorLink: "https://buy.stripe.com/test_aFacMY9KL82LahC8QD2cg00",      // OverPRO Stripe Payment Link (subscription mode, €9.99 / month)
  overproPortal: "https://app.link.com",    // where members cancel or change their card (Managed Payments: their own Link account); public
  seller: { name: "", address: "", kvk: "", vat: "" },   // who runs Overplay, shown on the terms page under Contact (Dutch rules ask a business to show it)
  turnstile: "0x4AAAAAAG4RSRodpwrqiSO_",   // Cloudflare Turnstile widget "Overplay sign-up" (public site key; the secret is only in Supabase)
  // Studio backend parts that are live. Studio never calls anything missing here (no 404s in the console) and shows "being set up".
  // Add an edge function name once it is deployed ("overplay-ai", "overa-image", "photo-search"), or the number of a Supabase SQL
  // file once it has been run ("015" studio pro, "020" decks, "022" projects + templates). Remove the whole line to probe everything.
  studioLive: ["015", "020", "022", "028"]
};
