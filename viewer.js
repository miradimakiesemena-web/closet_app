/**
 * closet – visionneuse du catalogue : toucher un produit affiche l'image en grand avec sa description.
 * Flèches ← → pour passer au produit suivant ou précédent.
 */
(function () {
  "use strict";

  var CL = window.CL;
  var ids = [], pos = 0;
  function $(id) { return document.getElementById(id); }

  var v = document.createElement("div");
  v.className = "viewer";
  v.innerHTML = '<div class="vtop"><button class="vbtn" id="vPrev" aria-label="Précédent"><span class="ms">chevron_left</span></button>'
    + '<span id="vCount" style="opacity:.8"></span>'
    + '<button class="vbtn" id="vNext" aria-label="Suivant"><span class="ms">chevron_right</span></button>'
    + '<button class="vbtn" id="vClose" aria-label="Fermer"><span class="ms">close</span></button></div>'
    + '<div class="vimg"><img id="vImg" alt=""></div><div class="vinfo" id="vInfo"></div>';
  document.body.appendChild(v);

  function show() {
    var x = CL.S.images[ids[pos]];
    if (!x) { close(); return; }
    var r = CL.rateNow();
    $("vImg").src = CL.imageUrl(x);
    $("vImg").alt = x.cap || "";
    $("vCount").textContent = (pos + 1) + " / " + ids.length;
    $("vInfo").innerHTML = "<h3>" + CL.esc(x.cap) + "</h3>"
      + (x.price ? "<b>" + CL.usdFmt(x.price) + (r ? " · " + CL.fmtFc(x.price * r) : "") + "</b>" : "")
      + "<p>" + (x.desc ? CL.esc(x.desc) : "Aucune description.") + "</p>"
      + '<p style="font-size:12px;opacity:.7">Ajouté par ' + CL.esc(x.by || "") + "</p>";
    v.style.display = "flex";
  }

  function close() { v.style.display = "none"; $("vImg").src = ""; }
  function step(d) { pos = (pos + d + ids.length) % ids.length; show(); }

  // Toucher une pièce du catalogue (hors mode sélection et hors boutons) ouvre la visionneuse.
  document.addEventListener("click", function (e) {
    var card = e.target.closest("#i-list [data-sel]");
    if (!card || e.target.closest("button,a,input,select,textarea") || document.body.dataset.sel === "1") { return; }
    ids = [].map.call(document.querySelectorAll("#i-list [data-sel]"), function (el) {
      return el.dataset.sel.split("|")[1];
    }).filter(function (id) { return CL.S.images[id] && !CL.S.images[id].deleted; });
    pos = Math.max(0, ids.indexOf(card.dataset.sel.split("|")[1]));
    show();
  });

  $("vClose").onclick = close;
  $("vPrev").onclick = function () { step(-1); };
  $("vNext").onclick = function () { step(1); };
  document.addEventListener("keydown", function (e) {
    if (v.style.display !== "flex") { return; }
    if (e.key === "Escape") { close(); }
    if (e.key === "ArrowLeft") { step(-1); }
    if (e.key === "ArrowRight") { step(1); }
  });
})();
