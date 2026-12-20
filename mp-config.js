// Overplay public client settings (publishable values only).
window.OP_MP = {
  url: "https://zhmbfmjtagdrknilepqm.supabase.co",
  key: "sb_publishable_OeXQxDDNmAgn-A-mAWNjdw_dLDyL9Gt",
  creatorLink: "https://buy.stripe.com/test_aFacMY9KL82LahC8QD2cg00",      // OverPRO Stripe Payment Link (subscription mode, €9.99 / month)
  overproPortal: "",    // Stripe customer portal login link (https://billing.stripe.com/p/login/...); public, not a secret. Empty: button hidden
  turnstile: "0x4AAAAAAG4RSRodpwrqiSO_",   // Cloudflare Turnstile widget "Overplay sign-up" (public site key; the secret is only in Supabase)
  // Studio backend parts that are live. Studio never calls anything missing here (no 404s in the console) and shows "being set up".
  // Add an edge function name once it is deployed ("overplay-ai", "overa-image", "photo-search"), or the number of a Supabase SQL
  // file once it has been run ("015" studio pro, "020" decks, "022" projects + templates). Remove the whole line to probe everything.
  studioLive: ["015", "020", "022"]
};
