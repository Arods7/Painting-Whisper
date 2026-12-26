"use strict";

const DAY_MS = 86400000;
const byId = id => document.getElementById(id);
let artworks = [];
let displayedDay = null;
let activeArt = null;
let rolloverTimer;
let imageVersion = 0;

function dayIndex(n, now = Date.now()) {
  return ((Math.floor(now / DAY_MS) % n) + n) % n;
}

function faDate(now) {
  return new Intl.DateTimeFormat("fa-IR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    calendar: "persian", timeZone: "UTC"
  }).format(new Date(now));
}

function toast(message) {
  const element = byId("toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 3500);
}

function loadImage(art) {
  const version = ++imageVersion;
  const image = byId("art");
  const candidates = [...new Set([art.local, art.imgSmall, art.img]
    .filter(value => typeof value === "string" && value.trim())
    .map(value => value.replace(/^http:\/\//, "https://")))];
  let candidateIndex = 0;
  let imageTimer;
  image.classList.remove("loaded");
  image.hidden = false;
  byId("imageError").hidden = true;
  byId("skeleton").classList.remove("gone");
  image.alt = art.title + " — " + (art.artist === "Unknown" ? "هنرمند ناشناس" : art.artist);
  const finish = loaded => {
    clearTimeout(imageTimer);
    image.onload = image.onerror = null;
    byId("skeleton").classList.add("gone");
    image.hidden = !loaded;
    byId("imageError").hidden = loaded;
    if (loaded) image.classList.add("loaded");
  };
  const next = () => {
    clearTimeout(imageTimer);
    if (version !== imageVersion) return;
    if (candidateIndex >= candidates.length) return finish(false);
    image.src = candidates[candidateIndex++];
    imageTimer = setTimeout(next, 15000);
  };
  image.onload = () => { if (version === imageVersion) finish(true); };
  image.onerror = next;
  next();
}

function renderToday() {
  if (!artworks.length) return;
  const now = Date.now();
  const today = Math.floor(now / DAY_MS);
  if (today !== displayedDay) {
    displayedDay = today;
    activeArt = artworks[dayIndex(artworks.length, now)];
    document.title = activeArt.title + " — Painting Whisper";
    byId("title").textContent = activeArt.title;
    byId("artist").textContent = activeArt.artist === "Unknown" ? "هنرمند ناشناس" : activeArt.artist;
    byId("year").textContent = activeArt.year || "—";
    byId("medium").textContent = activeArt.medium || "";
    byId("dateLabel").textContent = faDate(now);
    byId("btnInfo").disabled = false;
    byId("btnShare").disabled = false;
    byId("artwrap").setAttribute("aria-busy", "false");
    loadImage(activeArt);
  }
  clearTimeout(rolloverTimer);
  rolloverTimer = setTimeout(renderToday, DAY_MS - now % DAY_MS + 100);
}

byId("btnInfo").onclick = () => {
  if (activeArt) window.open(activeArt.metUrl, "_blank", "noopener,noreferrer");
};

byId("btnShare").onclick = async () => {
  renderToday();
  if (!activeArt) return;
  const url = location.href;
  if (navigator.share) {
    try {
      await navigator.share({ title: "Painting Whisper", text: activeArt.title + " — " + activeArt.artist, url });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("لینک سایت کپی شد ✓");
  } catch {
    toast("کپی نشد — لینک: " + url);
  }
};

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) renderToday();
});
window.addEventListener("pageshow", renderToday);

async function init() {
  try {
    const response = await fetch("data.json?v=20261226-1");
    if (!response.ok) throw new Error("Artwork data request failed");
    const data = await response.json();
    if (!Array.isArray(data) || !data.length || data.some(art =>
      !art || typeof art.title !== "string" || typeof art.artist !== "string" ||
      typeof art.local !== "string" || !/^https:\/\/www\.metmuseum\.org\//.test(art.metUrl)
    )) throw new Error("Artwork data is invalid");
    artworks = data;
    renderToday();
  } catch {
    byId("title").textContent = "خطا در بارگذاری داده";
    byId("medium").textContent = "اتصال اینترنت را بررسی کنید و صفحه را دوباره بارگذاری کنید.";
    byId("skeleton").classList.add("gone");
    byId("art").hidden = true;
    byId("artwrap").setAttribute("aria-busy", "false");
  }
}

init();
