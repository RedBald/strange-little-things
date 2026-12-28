import { access, readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const root=path.resolve("dist");
const required=["index.html","privacy.html","404.html","styles.css","gallery.js","collection.json","site-config.json","robots.txt","_headers","admin/index.html","assets/logo-cottagecore.webp","assets/logo-raccoon-shop.webp","assets/logo-woodland-badge.webp","assets/favicon.png"];
for(const file of required) await access(path.join(root,file));
const read=(name)=>readFile(path.join(root,name),"utf8");
const [html,css,app,source,configText,robots,headers,admin]=await Promise.all(["index.html","styles.css","gallery.js","collection.json","site-config.json","robots.txt","_headers","admin/index.html"].map(read));
const collection=JSON.parse(source), config=JSON.parse(configText);
for(const part of ["The Collection","id=\"featured\"","class=\"product-grid photo-gallery\"","id=\"creation-dialog\"","id=\"about\"","id=\"facebook\"","Website by RedBald LLC","Lisa has always loved the simple, creative parts of life.","aria-label=\"Primary navigation\"","<main id=\"main\">","<footer class=\"site-footer\">","width=\"900\" height=\"900\"","href=\"privacy.html\""]) assert.ok(html.includes(part),"Missing: "+part);
assert.ok(css.includes("object-fit:contain") && css.includes("Palatino Linotype"));
assert.ok(app.includes("showModal()") && app.includes("collection.json") && app.includes("gallery-photo"));
for (const label of ["All", "Not sold", "Sold", "Load more"]) assert.ok(html.includes(">" + label + "</button>"));
assert.ok(!/album-filter|status-filter|reset-filters|album-grid|href="#categories"/.test(html));
assert.ok(!/albumFilter|statusFilter|renderAlbums/.test(app));
assert.ok(admin.includes("noindex"));
if (process.env.CF_PAGES_BRANCH === "main") {
  assert.ok(!html.includes("noindex") && !html.includes("Staging garden"));
  assert.ok(robots.includes("Allow: /\n") && !headers.toLowerCase().includes("x-robots-tag"));
  assert.ok(robots.includes("Disallow: /lisa/"));
} else {
  assert.ok(html.includes("noindex") && robots.includes("Disallow: /\n") && headers.toLowerCase().includes("x-robots-tag: noindex, nofollow"));
}
await access(path.join(root, "lisa/index.html"));
assert.ok(config.mode==="portfolio" && config.facebookUrl.startsWith("https://www.facebook.com/marketplace/profile/"));
assert.ok(html.includes(config.facebookUrl.replaceAll("&","&amp;")));
assert.ok(!html.includes("href=\"admin/\""));
assert.ok(!/purchaseUrl|checkoutUrl|add.to.cart/i.test(app+source));
assert.ok(Array.isArray(collection.albums) && collection.albums.length >= 4);
assert.ok(Array.isArray(collection.creations));
const albumIds=new Set(collection.albums.map(a=>a.id));
assert.equal(albumIds.size,collection.albums.length);
const creationIds=new Set();
assert.ok(collection.creations.length>0);
for(const item of collection.creations){
  assert.ok(typeof item.id==="string" && !creationIds.has(item.id)); creationIds.add(item.id);
  assert.ok(albumIds.has(item.album) && item.album === "air-plants" && item.name && item.description);
  assert.ok(["available","sold","not-for-sale","unconfirmed"].includes(item.status));
  assert.equal(typeof item.demo,"boolean"); assert.equal(typeof item.featured,"boolean");
  assert.ok(Array.isArray(item.photos));
  if(!item.demo) assert.ok(item.photos.length>0);
  for(const photo of item.photos){
    assert.match(photo.src,/^assets\/creations\/[a-zA-Z0-9][a-zA-Z0-9_./-]*\.(webp|png|jpe?g)$/i);
    assert.ok(!photo.src.includes("..") && typeof photo.alt==="string" && photo.alt.trim());
    await access(path.join(root,photo.src));
  }
}
for(const photo of ["plant-room.webp","plant-table.webp","plant-closeup.webp"]){
  assert.ok(!(html+css+app+source).includes(photo));
  await assert.rejects(access(path.join(root,"assets",photo)));
}
for(const file of ["products.json","admin/admin.js","admin/admin.css"]) await assert.rejects(access(path.join(root,file)));
console.log("Portfolio checks passed: "+required.length+" required files, album and creation data, links, staging controls, and photo rules.");
