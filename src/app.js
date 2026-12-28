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

const grid = $("#product-grid"), count = $("#collection-count");
const galleryFilters = $("#gallery-filters");
const filterButtons = galleryFilters.querySelectorAll("button");
const loadMore = $("#gallery-more");
const pageSize = 12;
let filter = "all", matchingCreations = [], shown = 0;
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
const editorPhotoPath = /^\/api\/gallery-editor\/photo\/lisa-[a-f0-9-]{36}$/;

async function loadEditorGallery() {
  if (!["gallery-v1.strange-little-things.pages.dev", "strangelittlethings.com"].includes(location.hostname)) return null;
  try {
    const response = await fetch("/api/gallery-editor/manifest", {
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function validPhoto(photo) {
  return photo && typeof photo.src === "string" && (editorPhotoPath.test(photo.src) || /^assets\/creations\/[a-zA-Z0-9][a-zA-Z0-9_./-]*\.(webp|png|jpe?g)$/i.test(photo.src)) && !photo.src.includes("..") && typeof photo.alt === "string" && photo.alt.trim().length > 0;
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
  const button = element("button", "gallery-photo");
  button.type = "button";
  const sold = item.status === "sold";
  const label = "View photo and details: " + item.name;
  button.setAttribute("aria-label", sold ? label + " (" + statusLabel(item) + ")" : label);
  button.append(imageFor(item));
  if (sold) {
    const badge = element("span", "gallery-badge", statusLabel(item));
    badge.setAttribute("aria-hidden", "true");
    button.append(badge);
  }
  button.addEventListener("click", () => openCreation(item, button));
  return button;
}
function showNextPage() {
  const cards = matchingCreations.slice(shown, shown + pageSize).map(creationCard);
  grid.append(...cards);
  shown += cards.length;
  count.textContent = shown === matchingCreations.length
    ? shown + (shown === 1 ? " creation" : " creations")
    : "Showing " + shown + " of " + matchingCreations.length + " creations";
  loadMore.hidden = shown >= matchingCreations.length;
  return cards[0];
}
function applyFilter() {
  matchingCreations = creations.filter(item =>
    photosOf(item).length && (filter === "all" || (item.status === "sold") === (filter === "sold"))
  );
  shown = 0;
  grid.replaceChildren();
  showNextPage();
  if (!shown) {
    const message = filter === "all" ? "More little things are on the way." : "No pieces match this filter.";
    grid.append(element("p", "collection-empty", message));
  }
}
for (const button of filterButtons) {
  button.addEventListener("click", () => {
    if (filter === button.dataset.status) return;
    filter = button.dataset.status;
    for (const option of filterButtons) {
      option.setAttribute("aria-pressed", String(option === button));
    }
    applyFilter();
  });
}
loadMore.addEventListener("click", () => showNextPage()?.focus());

async function initialize() {
  try {
    const [response, edits] = await Promise.all([
      fetch("collection.json", {cache: "no-store"}),
      loadEditorGallery(),
    ]);
    if (!response.ok) throw new Error("Collection unavailable");
    const data = await response.json();
    if (!Array.isArray(data.albums) || !Array.isArray(data.creations)) throw new Error("Invalid collection");
    albums = data.albums;
    creations = data.creations.slice().sort((a,b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    if (edits) {
      const sold = new Set(edits.sold);
      const unsold = new Set(edits.unsold);
      const hidden = new Set(edits.hidden);
      creations = creations.filter(item => !hidden.has(item.id))
        .map(item => {
          if (sold.has(item.id)) return {...item, status: "sold"};
          if (unsold.has(item.id)) return {...item, status: "available"};
          return item;
        });
      creations.unshift(...edits.photos.map(item => ({
        id: item.id,
        album: "air-plants",
        name: "Air plant arrangement",
        description: "",
        status: item.sold ? "sold" : "available",
        photos: [{src: "/api/gallery-editor/photo/" + item.id, alt: "Air plant arrangement"}],
      })));
    }
    applyFilter();
    galleryFilters.hidden = false;
  } catch (error) {
    count.textContent = "The collection could not be loaded. Please try refreshing.";
    console.error(error);
  }
}
initialize();
