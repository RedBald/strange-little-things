const $ = (selector) => document.querySelector(selector);
const menuButton = $(".menu-button");
const navigation = $("#site-nav");
menuButton?.addEventListener("click", () => {
  const open = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!open));
  navigation?.classList.toggle("is-open", !open);
});
navigation?.addEventListener("click", (event) => {
  if (event.target instanceof HTMLAnchorElement) {
    navigation.classList.remove("is-open");
    menuButton?.setAttribute("aria-expanded", "false");
  }
});

const albumFilter = $("#album-filter"), statusFilter = $("#status-filter");
const grid = $("#product-grid"), albumGrid = $("#album-grid"), count = $("#collection-count");
const dialog = $("#creation-dialog"), photoArea = $("#dialog-photo");
const statuses = {available:"Available",sold:"Sold","not-for-sale":"Not for sale",unconfirmed:"Photo highlight"};
let albums = [], creations = [], activeCreation = null, photoIndex = 0, lastTrigger = null;
function element(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function albumOf(item) { return albums.find((album) => album.id === item.album); }
function placeholder(album, name) {
  const art = element("div", "placeholder-art placeholder-" + (album?.motif || "sprout"));
  art.setAttribute("role", "img");
  art.setAttribute("aria-label", "Illustrated placeholder for " + name);
  for (const [cls, text] of [["placeholder-moon","☾"],["placeholder-plant",album?.symbol || "❧"],["placeholder-stars","✦ · ✧"]]) {
    const part = element("span", cls, text);
    part.setAttribute("aria-hidden","true");
    art.append(part);
  }
  return art;
}
function validPhoto(photo) {
  return photo && typeof photo.src === "string" && /^assets\/creations\/[a-zA-Z0-9][a-zA-Z0-9_./-]*\.(webp|png|jpe?g)$/i.test(photo.src) && !photo.src.includes("..") && typeof photo.alt === "string" && photo.alt.trim().length > 0;
}
function photosOf(item) { return Array.isArray(item.photos) ? item.photos.filter(validPhoto) : []; }
function imageFor(item, index = 0, eager = false) {
  const photo = photosOf(item)[index];
  if (!photo) return placeholder(albumOf(item), item.name);
  const image = element("img", "creation-image");
  image.src = photo.src;
  image.alt = photo.alt;
  image.loading = eager ? "eager" : "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.replaceWith(placeholder(albumOf(item), item.name)), {once:true});
  return image;
}
function statusLabel(item) { return (item.demo ? "Example: " : "") + (statuses[item.status] || "Availability not listed"); }
function showPhoto() {
  const photos = photosOf(activeCreation);
  photoArea.replaceChildren(imageFor(activeCreation, photoIndex, true));
  $("#photo-controls").hidden = photos.length < 2;
  $("#photo-count").textContent = photos.length ? (photoIndex + 1) + " / " + photos.length : "Illustrated example";
}
function movePhoto(direction) {
  if (!activeCreation) return;
  const size = photosOf(activeCreation).length;
  if (size < 2) return;
  photoIndex = (photoIndex + direction + size) % size;
  showPhoto();
}
function openCreation(item, trigger) {
  activeCreation = item; photoIndex = 0; lastTrigger = trigger;
  $("#dialog-album").textContent = albumOf(item)?.name || "The Collection";
  $("#dialog-title").textContent = item.name;
  $("#dialog-status").textContent = item.status === "unconfirmed" ? "Availability not listed" : statusLabel(item);
  $("#dialog-description").textContent = item.description;
  showPhoto();
  dialog.showModal();
}
$("#close-dialog").addEventListener("click", () => dialog.close());
$("#previous-photo").addEventListener("click", () => movePhoto(-1));
$("#next-photo").addEventListener("click", () => movePhoto(1));
dialog.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault(); movePhoto(event.key === "ArrowLeft" ? -1 : 1);
  }
});
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener("close", () => { lastTrigger?.focus(); lastTrigger = null; activeCreation = null; });
function creationCard(item) {
  const article = element("article", "product-card");
  const wrap = element("div", "product-image-wrap");
  wrap.append(imageFor(item));
  if(item.status !== "unconfirmed") wrap.append(element("span", "product-badge status-" + item.status, statusLabel(item)));
  const body = element("div", "product-body");
  const meta = element("div","product-meta",albumOf(item)?.name || "The Collection");
  const actions = element("div","product-actions");
  const button = element("button","button button-primary",photosOf(item).length ? "View photos" : "View creation");
  button.type = "button";
  button.setAttribute("aria-label", button.textContent + ": " + item.name);
  button.addEventListener("click", () => openCreation(item, button));
  actions.append(button);
  body.append(meta,element("h3","",item.name),actions);
  article.append(wrap,body);
  return article;
}
function render() {
  const filtered = creations.filter((item) => (albumFilter.value === "all" || item.album === albumFilter.value) && (statusFilter.value === "all" || item.status === statusFilter.value));
  grid.replaceChildren(...filtered.map(creationCard));
  count.textContent = filtered.length + (filtered.length === 1 ? " creation" : " creations");
  if (!filtered.length) grid.append(element("p","collection-empty","Nothing in this little corner yet. Try another album or status."));
}
function renderAlbums() {
  for (const album of albums) {
    const option = element("option","",album.name); option.value = album.id; albumFilter.append(option);
    const article = element("article","");
    const symbol = element("span","",album.symbol); symbol.setAttribute("aria-hidden","true");
    const button = element("button","album-button",album.name);
    button.type = "button";
    button.addEventListener("click", () => {
      albumFilter.value = album.id; statusFilter.value = "all"; render();
      albumFilter.focus({preventScroll:true});
      $("#featured").scrollIntoView({block:"start"});
    });
    const amount = creations.filter(item => item.album === album.id).length;
    article.append(symbol,button,element("p","",album.description),element("small","album-count",amount + (amount === 1 ? " creation" : " creations")));
    albumGrid.append(article);
  }
}
albumFilter.addEventListener("change",render);
statusFilter.addEventListener("change",render);
$("#reset-filters").addEventListener("click",() => { albumFilter.value = "all"; statusFilter.value = "all"; render(); });
async function initialize() {
  try {
    const response = await fetch("collection.json",{cache:"no-store"});
    if (!response.ok) throw new Error("Collection unavailable");
    const data = await response.json();
    if (!Array.isArray(data.albums) || !Array.isArray(data.creations)) throw new Error("Invalid collection");
    albums = data.albums;
    creations = data.creations.slice().sort((a,b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    renderAlbums(); render();
  } catch (error) {
    count.textContent = "The collection could not be loaded. Please try refreshing.";
    console.error(error);
  }
}
initialize();
