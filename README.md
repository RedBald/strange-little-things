# Strange Little Things portfolio

A static Cloudflare Pages portfolio for Lisa's creations. The original approved woodland artwork, lavender and pink palette, layout, and About Lisa section are retained. No online sales, checkout, or payment handling is enabled.

## Run locally
Requires Node.js 20 or newer.

```sh
npm run dev
npm run check
```

Visit http://localhost:8080 for the local preview. The build copies src to dist.

## Update albums
Edit src/collection.json. Each album has a unique id, name, description, motif and symbol. Each creation has a unique id, album id, name, description, status (available, sold, not-for-sale, unconfirmed), featured flag, demo flag, and photos array. Photos use { "src": "assets/creations/example.webp", "alt": "Descriptive alternative text" }. Only approved local photos should be added under src/assets/creations/. Empty photo arrays use decorative placeholders. The current entries use photos supplied by the owner. All current creations are marked sold at launch. No prices or unverified item links are published. Run npm run check and commit the rebuilt dist alongside source.

The supplied Marketplace profile is linked in the Facebook section. The site does not accept orders. Update both src/index.html and src/site-config.json if the URL changes.

## Release safeguards
Work in a branch and review a Cloudflare Pages preview before merging. Cloudflare Pages builds the public gallery from main. Preview builds retain their staging banner and noindex controls. The live editor uses its own Access application and D1 database. Configure both before enabling live publishing. The public gallery does not enable checkout, analytics, customer accounts, or uploads.

The public collection intentionally displays a single photo-only gallery, with no category or status filters. Confirmed sold pieces carry a Sold badge on their main photo. Clicking a photo opens its name, description and known availability. All current pieces are air plants; album and status metadata remain available internally for future expansion.

## Private gallery editors

Bookmark /lisa/ on the site you intend to edit and sign in using Cloudflare Access’s emailed code. Add Photo chooses a photo and Publish adds it to that site’s gallery. Mark Sold and Mark Unsold change the badge on the same gallery. Remove Photo asks for confirmation and hides the photo from the gallery. The original remains in storage so an operator can restore it.

The editor and its write API are restricted to the gallery-v1 branch alias and strangelittlethings.com. Each environment uses its own database and Access audience. Cloudflare Access applies to /lisa/ and the editor’s private API routes. The Pages Function also validates the signed Access token and checks the editor email against an allowlist. Set EDITOR_ACCESS_ISSUER, EDITOR_ACCESS_AUD, and the comma-separated EDITOR_ACCESS_EMAILS in each Pages environment. Keep the Access policy in sync with that allowlist.

The preview uses a dedicated D1 database bound as LISA_GALLERY. Apply the SQL files in migrations/ to initialize a new database. Original photos stay in collection.json. Published photos and gallery edits live in D1. A successful editor page open creates one access event with the verified editor email. The preview calls the private gallery-access-alerts Worker through the LISA_ALERTS service binding. It sends the email to the configured owner address. Its schedule retries events that remain queued. It requires the D1 database, a restricted Email Sending binding, and the ALERT_FROM and ALERT_TO variables.
