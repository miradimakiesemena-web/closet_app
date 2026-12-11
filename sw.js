// Service worker : met en cache l’application pour le mode hors ligne.
var C = "closet-v3-6"; // changer ce numéro force la mise à jour du cache
var F = [
  "./",
  "index.html",
  "config.js",
  "app.js",
  "v3.js",
  "actions.js",
  "orders.js",
  "payments.js",
  "mesure-photo.js",
  "mesures.js",
  "search.js",
  "viewer.js",
  "icons.js",
  "manifest.json",
  "icon.svg",
  "page_devis.html",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(C).then(function (c) {
    return c.addAll(F);
  }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || (e.request.url.indexOf("supabase.co") > -1 
      && e.request.url.indexOf("/storage/v1/object/public/") === -1)) {
    return;
  }
  e.respondWith(fetch(e.request).then(function (r) {
    var k = r.clone();
    caches.open(C).then(function (c) {
      c.put(e.request, k);
    });
    return r;
  }).catch(function () {
    return caches.match(e.request);
  }));
});
