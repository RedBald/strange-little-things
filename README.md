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
Edit src/collection.json. Each album has a unique id, name, description, motif and symbol. Each creation has a unique id, album id, name, description, status (available, sold, not-for-sale), featured flag, demo flag, and photos array. Photos use { "src": "assets/creations/example.webp", "alt": "Descriptive alternative text" }. Only approved local photos should be added under src/assets/creations/. Empty photo arrays use decorative placeholders. All current examples are explicitly marked demo; replace them with approved real entries before launch. Run npm run check and commit the rebuilt dist alongside source.

The supplied Marketplace profile is linked in the Facebook section. The site does not accept orders. Update both src/index.html and src/site-config.json if the URL changes.

## Release safeguards
Work in a branch and review a Cloudflare Pages preview before merging. Staging noindex metadata, headers and robots.txt are preserved. No custom domain changes, payment provider, analytics, customer accounts, databases or uploads are enabled. The old demo manager has been replaced by an informational page at /admin/; a real secure publishing portal is a separate project. Do not interpret noindex as access control.
