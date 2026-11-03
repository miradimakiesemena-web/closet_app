/**
 * closet – page Mesures : intègre le composant <mesure-photo> (mesure-photo.js).
 * Le composant calibre une photo avec une référence (carte bancaire, A4…) puis mesure deux points.
 * Ici on enregistre le résultat (photo annotée + mesures) dans les données de l'application,
 * éventuellement rattaché à une commande.
 */
(function () {
  "use strict";

  var CL = window.CL;
  var S = CL.S;
  var esc = CL.esc;
  var lastTab = null;
  var draft = null;   // mesures validées, pas encore enregistrées
  function $(id) { return document.getElementById(id); }

  // Texte « Largeur 120 cm · Hauteur 240 cm ».
  function text(m) {
    return m.list.map(function (x) { return x.nom + " " + String(x.valeur).replace(".", ",") + " " + m.unite; }).join(" · ");
  }

  // Dernières mesures enregistrées pour une commande (utilisé par la page Commandes).
  CL.measuresOf = function (oid) {
    var l = CL.live("measures").filter(function (m) { return m.oid === oid; })
      .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    return l[0] || null;
  };

  // La photo annotée du composant est réduite avant d'être stockée (1280 px, ~200 Ko).
  function shrink(url) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1280 / Math.max(im.width, im.height)), cv = document.createElement("canvas");
        cv.width = Math.round(im.width * s);
        cv.height = Math.round(im.height * s);
        cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
        var q = 0.75, u = cv.toDataURL("image/jpeg", q);
        while (u.length > 200000 && q > 0.4) { q -= 0.1; u = cv.toDataURL("image/jpeg", q); }
        res(u);
      };
      im.src = url;
    });
  }

  function drawOrders() {
    $("mes-o").innerHTML = '<option value="">Commande concernée (facultatif)</option>'
      + CL.live("orders").sort(function (a, b) { return b.updatedAt - a.updatedAt; }).map(function (o) {
        return '<option value="' + o.id + '">' + esc(o.cl || "Client") + " — " + esc(o.ar) + "</option>";
      }).join("");
  }

  function drawList() {
    var list = CL.live("measures").sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    $("mesList").innerHTML = list.map(function (m) {
      var o = S.orders[m.oid];
      return '<div class="row' + (CL.SEL["measures|" + m.id] ? " sel" : "") + '" data-sel="measures|' + m.id
        + '" style="gap:10px;align-items:center"><img class="mthumb" loading="lazy" alt="" src="' + esc(CL.imageUrl(m)) + '">'
        + '<div style="flex:1;min-width:0"><b>' + esc(m.label) + "</b>" + (m.pending ? ' <span class="pend">⏳</span>' : "")
        + '<div class="mut">' + esc(text(m)) + "</div>"
        + '<div class="mut">' + (o ? "🧾 " + esc(o.cl) + " · " : "") + esc(m.by) + "</div></div></div>";
    }).join("") || '<span class="mut">Aucune mesure enregistrée.</span>';
  }

  // Le composant annonce les mesures validées : on affiche le résumé à enregistrer.
  $("mpEl").addEventListener("mesures-validees", function (e) {
    draft = e.detail;
    $("mesImg").src = draft.imageAnnotee;
    $("mesTxt").textContent = text({ list: draft.mesures, unite: draft.unite });
    drawOrders();
    $("mesDone").classList.remove("hide");
    $("mesDone").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  $("mes-save").onclick = async function () {
    if (!draft) { return; }
    var src = await shrink(draft.imageAnnotee);
    CL.put("measures", {
      id: CL.newId(),
      oid: $("mes-o").value,
      label: $("mes-l").value.trim() || "Mesures",
      unite: draft.unite,
      list: draft.mesures.map(function (m) { return { nom: m.nom, valeur: m.valeur }; }),
      src: src,
      by: CL.myName()
    });
    draft = null;
    $("mes-l").value = "";
    $("mesDone").classList.add("hide");
    $("mpEl").reset();
  };
  $("mes-no").onclick = function () {
    draft = null;
    $("mesDone").classList.add("hide");
  };

  var prev = CL.onRender;
  CL.onRender = function () {
    prev();
    var t = CL.tab();
    if (t === "mes") {
      if (t !== lastTab) { drawOrders(); }
      drawList();
    }
    lastTab = t;
  };
})();
