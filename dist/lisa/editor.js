const endpoint = "/api/gallery-editor";
const previewHost = "gallery-v1.strange-little-things.pages.dev";
const productionHost = "strangelittlethings.com";
const gallery = location.hostname === productionHost ? "live gallery" : "preview gallery";
const status = document.querySelector("#editor-status");
const editor = document.querySelector("#editor");
const add = document.querySelector("#add-photo");
const fileInput = document.querySelector("#photo-input");
const publish = document.querySelector("#publish");
const thumbnail = document.querySelector("#selected-photo");
const grid = document.querySelector("#editor-gallery");
const filters = document.querySelector("#editor-filters");
const filterButtons = filters.querySelectorAll("button");
const count = document.querySelector("#editor-count");
const loadMore = document.querySelector("#editor-more");
const pageSize = 12;
let items = [];
let matches = [];
let filter = "all";
const removeDialog = document.querySelector("#remove-dialog");
const removeDescription = document.querySelector("#remove-description");
const removeError = document.querySelector("#remove-error");
const keepPhoto = document.querySelector("#keep-photo");
const confirmRemove = document.querySelector("#confirm-remove");
let draft;
let removal;

function say(message) {
  status.textContent = message;
}

async function post(path, body, contentType) {
  return fetch(endpoint + path, {
    method: "POST",
    headers: contentType ? { "Content-Type": contentType } : {},
    body,
    cache: "no-store",
  });
}

async function refreshGallery() {
  const [base, edits] = await Promise.all([
    fetch("/collection.json", {cache: "no-store"}).then(response => response.json()),
    fetch(endpoint + "/manifest", {cache: "no-store"}).then(response => response.json()),
  ]);
  const sold = new Set(edits.sold);
  const unsold = new Set(edits.unsold);
  const hidden = new Set(edits.hidden);
  items = [
    ...edits.photos.map(row => ({
      ...row, name: "Air plant arrangement", src: endpoint + "/photo/" + row.id,
    })),
    ...base.creations.filter(item => item.photos.length && !hidden.has(item.id)).map(item => ({
      id: item.id, name: item.name, src: "/" + item.photos[0].src, sold: sold.has(item.id) || (item.status === "sold" && !unsold.has(item.id)),
    })),
  ];

  renderGallery();
  filters.hidden = false;
}

function appendPhotos(limit) {
  const shown = grid.childElementCount;
  grid.append(...matches.slice(shown, shown + limit).map(createCard));
  const visible = grid.childElementCount;
  count.textContent = "Showing " + visible + " of " + matches.length + (matches.length === 1 ? " photo" : " photos");
  loadMore.hidden = visible >= matches.length;
}

function renderGallery(limit = pageSize) {
  matches = items.filter(item => filter === "all" || Boolean(item.sold) === (filter === "sold"));
  grid.replaceChildren();
  appendPhotos(limit);
  if (!matches.length) count.textContent = filter === "all" ? "No photos yet." : "No photos match this filter.";
}

function focusPhotoAt(index) {
  const card = grid.children[Math.min(index, grid.childElementCount - 1)];
  (card?.querySelector("button") ?? filters.querySelector('[aria-pressed="true"]')).focus();
}

for (const button of filterButtons) {
  button.addEventListener("click", () => {
    if (filter === button.dataset.status) return;
    filter = button.dataset.status;
    for (const option of filterButtons) option.setAttribute("aria-pressed", String(option === button));
    renderGallery();
  });
}

loadMore.addEventListener("click", () => {
  const firstNew = grid.childElementCount;
  appendPhotos(pageSize);
  focusPhotoAt(firstNew);
});

function createCard(item) {
  const card = document.createElement("article");
  card.className = "editor-card";
  const image = document.createElement("img");
  image.src = item.src;
  image.alt = item.name;
  image.loading = "lazy";
  card.append(image);
  const saleButton = document.createElement("button");
  saleButton.type = "button";
  saleButton.className = "button button-secondary";
  function renderAvailability() {
    saleButton.textContent = item.sold ? "Mark Unsold" : "Mark Sold";
    saleButton.setAttribute("aria-label", saleButton.textContent + ": " + item.name);
    badge.hidden = !item.sold;
  }
  const badge = document.createElement("span");
  badge.className = "gallery-badge";
  badge.textContent = "Sold";
  renderAvailability();
  saleButton.addEventListener("click", async () => {
    const photoIndex = [...grid.children].indexOf(card);
    saleButton.disabled = true;
    const sold = !item.sold;
    try {
      const response = await post("/sold/" + item.id, JSON.stringify({sold}), "application/json");
      if (!response.ok) throw Error();
      item.sold = sold;
      if (filter === "all") {
        renderAvailability();
      } else {
        const restoreFocus = saleButton === document.activeElement;
        renderGallery(Math.max(pageSize, grid.childElementCount));
        if (restoreFocus) focusPhotoAt(photoIndex);
      }
      say(sold ? "Marked sold." : "Marked unsold.");
    } catch {
      say("Couldn’t update the sold status. Please try again.");
    } finally {
      saleButton.disabled = false;
    }
  });
  card.append(badge, saleButton);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-secondary";
  remove.textContent = "Remove Photo";
  remove.setAttribute("aria-label", "Remove Photo: " + item.name);
  remove.addEventListener("click", () => {
    removal = {item, card};
    removeDescription.textContent = item.name + " will be taken off the " + gallery + ".";
    removeError.textContent = "";
    removeDialog.showModal();
  });
  card.append(remove);
  return card;
}

removeDialog.addEventListener("cancel", event => {
  if (confirmRemove.disabled) event.preventDefault();
});
removeDialog.addEventListener("close", () => {
  removal = undefined;
});

confirmRemove.addEventListener("click", async () => {
  if (!removal || confirmRemove.disabled) return;
  const {item, card} = removal;
  confirmRemove.disabled = true;
  keepPhoto.disabled = true;
  removeError.textContent = "Removing photo…";
  try {
    const response = await post("/remove/" + item.id);
    if (!response.ok) throw Error();
    removeDialog.close();
    const photoIndex = [...grid.children].indexOf(card);
    const limit = Math.max(pageSize, grid.childElementCount);
    items = items.filter(photo => photo.id !== item.id);
    renderGallery(limit);
    if (photoIndex >= 0) focusPhotoAt(photoIndex);
    say("Photo removed from the " + gallery + ".");
  } catch {
    removeError.textContent = "Couldn’t remove the photo. Please try again.";
  } finally {
    keepPhoto.disabled = false;
    confirmRemove.disabled = false;
  }
});

async function preparedPhoto(file) {
  if (file.size > 30_000_000) throw Error();
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", {alpha:false});
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .78));
    if (!blob || blob.size > 1_400_000) throw Error();
    return blob;
  } finally {
    image.close();
  }
}

function clearDraft() {
  draft = undefined;
  thumbnail.removeAttribute("src");
  thumbnail.hidden = true;
  publish.disabled = true;
}

add.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  fileInput.value = "";
  if (!file) return;
  clearDraft();
  add.disabled = true;
  say("Getting your photo ready…");
  try {
    const blob = await preparedPhoto(file);
    draft = {blob, id: "lisa-" + crypto.randomUUID()};
    thumbnail.src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    thumbnail.hidden = false;
    publish.disabled = false;
    say("Ready when you are.");
  } catch {
    say("Couldn’t open that photo. Try a JPG, PNG, or a screenshot.");
  } finally {
    add.disabled = false;
  }
});

publish.addEventListener("click", async () => {
  if (!draft) return;
  publish.disabled = true;
  add.disabled = true;
  say("Publishing your photo…");
  try {
    const response = await post("/publish/" + draft.id, draft.blob, "image/jpeg");
    if (!response.ok) throw Error();
    clearDraft();
    say("Photo published to the " + gallery + ".");
    await refreshGallery().catch(() => say("Photo published. Reload to see it here."));
  } catch {
    publish.disabled = false;
    say("Couldn’t publish the photo. Please try again.");
  } finally {
    add.disabled = false;
  }
});

async function start() {
  if (location.hash) history.replaceState(null, "", location.pathname);
  if (location.hostname !== previewHost && location.hostname !== productionHost) {
    say("This page is available on the gallery preview.");
    return;
  }
  try {
    const session = await post("/session");
    if (!session.ok) {
      say("Couldn’t verify your sign-in. Reopen this page to try again.");
      return;
    }
    editor.hidden = false;
    say("");
    await refreshGallery();
  } catch {
    say("Couldn’t load the gallery. Please try again.");
  }
}

start();
