// Overplay multiplayer settings (Overplay Supabase project, NOT Talvio).
// Both values are public by design: they are meant to sit in website code.
// Paste them between the quotes, save, and tell Claude "done".
//
// 1. URL: Supabase dashboard > Overplay Project > the URL under the project name
//    (looks like https://zhmbfmjtagdrknilepqm.supabase.co)
// 2. Publishable key: Project Settings > API Keys > "Publishable key" (starts with sb_publishable_)
//    Never paste the "secret" key here.
window.OP_MP = {
  url: "https://zhmbfmjtagdrknilepqm.supabase.co",
  key: "sb_publishable_OeXQxDDNmAgn-A-mAWNjdw_dLDyL9Gt",
  // 3. Stripe Payment Link for the €4.99 creator fee (Stripe > Payment Links > copy link, starts with https://buy.stripe.com/)
  creatorLink: "", turnstile: "0x4AAAAAAG2hNmyb4K9nyl1u"
};
