"use strict";

const cacheName = "study-workbench-shell-11";
const pixelAssets = ["desktop-pet.png", "plus-sprites.png", "plus-desk.png", "plus-desk-happy.png", "tile_0001.png",
  "tile_0002.png", "tile_0005.png", "tile_0015.png", "tile_0016.png", "PixelifySans.ttf",
  "PixelifySans-OFL.txt", "Kenney-LICENSE.txt", "Pixelarticons-LICENSE.txt"];
const shell = ["/", "/styles.css", "/app.js", "/pixel-workbench.js", "/workbench-organizer.js", "/mobile-sync.js", "/manifest.webmanifest",
  "/academic-rules.js", "/academics.js", "/workbench-192.png", "/workbench-512.png", "/vendor/qr/qrcode.js",
  ...pixelAssets.map((file) => "/assets/pixel/" + file)];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith("study-workbench-shell-") && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname === "/index.html" ? "/" : url.pathname;
  if (!shell.includes(path)) return;
  event.respondWith(caches.open(cacheName).then(async (cache) =>
    (await cache.match(path)) || fetch(request)));
});
