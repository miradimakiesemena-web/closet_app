/**
 * closet – barres de recherche : page Services (les sections) et chaque section listée dans Services.
 * Le filtre s'applique en direct et reste actif quand la liste est redessinée (synchronisation, ajout…).
 */
(function () {
  "use strict";

  // page → [conteneur de la liste, éléments filtrés]
  var PAGES = {
    svc: ["#svcTiles", ".tile"],
    dep: ["#d-list", "[data-sel]"],
    ration: ["#r-list", "[data-sel]"],
    liv: ["#l-list", "tr[data-sel]"],
    note: ["#n-list", "[data-sel]"],
    img: ["#i-list", "[data-sel]"],
    cmd: ["#cmdBody", "[data-sel]"],
    pay: ["#payList", "[data-sel]"],
    mes: ["#mesList", "[data-sel]"],
    ann: ["#al", ".box"],
    team: ["#teamList", ".box"],
    chat: ["#c-list", ".mrow"]
  };
  var query = {};

  // Minuscules sans accents : « ébénisterie » se trouve en tapant « ebeni ».
  function norm(s) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  // Texte visible d'un élément, sans le nom des icônes.
  function textOf(el) {
    var c = el.cloneNode(true);
    [].forEach.call(c.querySelectorAll(".ms"), function (n) { n.remove(); });
    return norm(c.textContent);
  }

  function apply(page) {
    var cfg = PAGES[page], box = document.querySelector(cfg[0]), q = norm(query[page] || "").trim();
    if (!box) { return; }
    [].forEach.call(box.querySelectorAll(cfg[1]), function (el) {
      el.style.display = !q || textOf(el).indexOf(q) >= 0 ? "" : "none";
    });
  }

  Object.keys(PAGES).forEach(function (page) {
    var section = document.getElementById("p-" + page), box = document.querySelector(PAGES[page][0]);
    if (!section || !box) { return; }

    var wrap = document.createElement("div");
    wrap.className = "srchw";
    wrap.innerHTML = '<span class="ms" aria-hidden="true">search</span>'
      + '<input type="search" placeholder="Rechercher…" aria-label="Rechercher">';
    section.insertBefore(wrap, section.firstChild);

    wrap.querySelector("input").addEventListener("input", function (e) {
      query[page] = e.target.value;
      apply(page);
    });
    new MutationObserver(function () { apply(page); }).observe(box, { childList: true });
  });
})();
