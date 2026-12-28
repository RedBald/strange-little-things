# Strange Little Things portfolio preview

A static Cloudflare Pages portfolio for Lisa's creations. The original approved woodland artwork, lavender and pink palette, layout, and About Lisa section are retained. No online sales, checkout, or payment handling is enabled.

## Run locally
Requires Node.js 20 or newer.

```sh
npm run dev
npm run check
```

Visit http://localhost:8080 for the local preview. The build copies src to dist.

## Update albums
Edit src/collection.json. Each album has a unique id, name, description, motif and symbol. Each creation has a unique id, album id, name, description, status (available, sold, not-for-sale, unconfirmed), featured flag, demo flag, and photos array. Photos use { "src": "assets/creations/example.webp", "alt": "Descriptive alternative text" }. Only approved local photos should be added under src/assets/creations/. Empty photo arrays use decorative placeholders. The current entries use photos supplied by the owner. Six sold statuses are confirmed by supplied listing screenshots; five are unconfirmed photo highlights. Review these before launch. No prices or unverified item links are published. Run npm run check and commit the rebuilt dist alongside source.

The supplied Marketplace profile is linked in the Facebook section. The site does not accept orders. Update both src/index.html and src/site-config.json if the URL changes.

## Release safeguards
Work in a branch and review a Cloudflare Pages preview before merging. Staging noindex metadata, headers and robots.txt are preserved. No custom domain changes, payment provider, analytics, customer accounts, databases or uploads are enabled. The old demo manager has been replaced by an informational page at /admin/; a real secure publishing portal is a separate project. Do not interpret noindex as access control.

The public collection intentionally displays a single photo-only gallery, with no category or status filters. Confirmed sold pieces carry a Sold badge on their main photo. Clicking a photo opens its name, description and known availability. All current pieces are air plants; album and status metadata remain available internally for future expansion.

## Lisa’s private preview editor

Open the private setup link on Lisa’s phone once, then bookmark /lisa/. Add Photo chooses a photo and Publish adds it to the preview. Mark Sold adds a Sold badge and keeps it in the gallery. Remove Photo asks for confirmation and hides the photo from the gallery. The original remains in storage so an operator can restore it.

The editor and its API are restricted to the gallery-v1 branch alias. The preview environment uses a dedicated D1 database bound as LISA_GALLERY. Apply migrations/lisa-gallery.sql and migrations/lisa-gallery-removals.sql to initialize a new database. Provision one-use setup links by inserting the SHA-256 hash of a random 32-byte hex token in editor_invites with an expiry in Unix seconds. The token belongs in the #setup= URL fragment. A redeemed link opens a session on that browser for up to 90 days. To revoke a device, remove its invite row. Original gallery photos stay in collection.json. Published photos and Sold overrides are stored in the preview database.
