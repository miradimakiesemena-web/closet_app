/**
 * closet – icônes Material Symbols (Google Fonts).
 * Les emoji écrits dans les textes de l'application sont remplacés automatiquement
 * par l'icône Google correspondante (voir la table ICONS : un seul endroit à modifier).
 * Catalogue des icônes : https://fonts.google.com/icons
 */
(function () {
  "use strict";

  // Emoji (sans le sélecteur de variante) → nom de l'icône Material Symbols.
  var ICONS = {
    "\u{1F4B6}": "payments",          // 💶 dépenses
    "\u{1F37D}": "restaurant",        // 🍽 ration
    "\u{1F69A}": "local_shipping",    // 🚚 livraisons
    "\u{1F4DD}": "edit_note",         // 📝 notes
    "\u{1F5C2}": "photo_library",     // 🗂 catalogue
    "\u{1F4AC}": "chat",              // 💬 chat
    "\u{1F4E2}": "campaign",          // 📢 annonces
    "\u{1F465}": "groups",            // 👥 équipe
    "\u2699": "settings",             // ⚙ paramètres
    "\u{1F514}": "notifications",     // 🔔 notifications
    "\u{1F3E0}": "home",              // 🏠 accueil
    "\u{1F9FE}": "receipt_long",      // 🧾 commandes
    "\u{1F4B3}": "credit_card",       // 💳 paiement
    "\u{1F4D0}": "straighten",        // 📐 mesures
    "\u{1F4F7}": "photo_camera",      // 📷 photo
    "\u{1F4C4}": "picture_as_pdf",    // 📄 PDF
    "\u2611": "checklist",            // ☑ sélectionner
    "\u270F": "edit",                 // ✏ modifier
    "\u{1F5D1}": "delete",            // 🗑 supprimer
    "\u{1F4CC}": "push_pin",          // 📌 épingler
    "\u{1F512}": "lock",              // 🔒 lecture seule
    "\u{1F3A8}": "palette",           // 🎨 apparence / couleur
    "\u{1F319}": "dark_mode",         // 🌙 mode sombre
    "\u2600": "light_mode",           // ☀ mode éclairé
    "\u{1F4B1}": "currency_exchange", // 💱 taux du jour
    "\u{1F464}": "person",            // 👤 profil
    "\u{1F4DE}": "call",              // 📞 téléphone
    "\u23F3": "schedule",             // ⏳ en attente d'envoi
    "\u2715": "close",                // ✕ fermer / retirer
    "\u2705": "check_circle",         // ✅ validé
    "\u2795": "add",                  // ➕ ajouter
    "\u{1F4C5}": "calendar_month",    // 📅 bilan mensuel
    "\u{1F4B0}": "paid",              // 💰 coût de livraison
    "\u{1F4CB}": "content_copy",      // 📋 copier
    "\u{1FA9A}": "carpenter",         // 🪚 logo
    "\u{1F44B}": "waving_hand",       // 👋 bonjour
    "\u{1F50D}": "search",            // 🔍 recherche
    "\u2197": "trending_up",          // ↗ hausse
    "\u2198": "trending_down"         // ↘ baisse
  };

  var RE = new RegExp("(" + Object.keys(ICONS).join("|") + ")\\uFE0F?", "gu");
  var SKIP = "script,style,textarea,.ms,.mtxt,[style*='pre-wrap']";   // contenus saisis par les utilisateurs

  function icon(name) {
    var s = document.createElement("span");
    s.className = "ms";
    s.setAttribute("aria-hidden", "true");
    s.textContent = name;
    return s;
  }

  function convert(node) {
    var p = node.parentElement;
    if (!p || p.closest(SKIP)) { return; }
    RE.lastIndex = 0;
    if (!RE.test(node.data)) { return; }
    if (p.tagName === "OPTION" || p.tagName === "TITLE") {      // pas d'élément possible : on retire l'emoji
      node.data = node.data.replace(RE, "").replace(/^\s+/, "");
      return;
    }
    var frag = document.createDocumentFragment(), last = 0, m;
    RE.lastIndex = 0;
    while ((m = RE.exec(node.data))) {
      frag.appendChild(document.createTextNode(node.data.slice(last, m.index)));
      frag.appendChild(icon(ICONS[m[1]]));
      last = m.index + m[0].length;
    }
    frag.appendChild(document.createTextNode(node.data.slice(last)));
    node.replaceWith(frag);
  }

  function convertTree(root) {
    if (root.nodeType === 3) { convert(root); return; }
    if (root.nodeType !== 1) { return; }
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (w.nextNode()) { list.push(w.currentNode); }
    list.forEach(convert);
    [].forEach.call(root.querySelectorAll("[placeholder]"), function (el) {   // pas d'icône dans un placeholder
      el.placeholder = el.placeholder.replace(RE, "").replace(/^\s+/, "");
    });
  }

  var CFG = { childList: true, subtree: true, characterData: true };
  var obs = new MutationObserver(function (muts) {
    var nodes = [];
    muts.forEach(function (m) {
      if (m.type === "characterData") { nodes.push(m.target); }
      m.addedNodes.forEach(function (n) { nodes.push(n); });
    });
    obs.disconnect();
    nodes.forEach(function (n) { if (document.body.contains(n)) { convertTree(n); } });
    obs.observe(document.body, CFG);
  });

  convertTree(document.body);
  obs.observe(document.body, CFG);

  // Les icônes restent invisibles tant que la police n'est pas chargée (évite d'afficher « home », « settings »…).
  if (document.fonts && document.fonts.load) {
    document.fonts.load('24px "Material Symbols Outlined"').then(function () {
      document.documentElement.classList.add("ico-on");
    }).catch(function () {});
  }
})();
