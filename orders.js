/**
 * closet v3.0 – Commandes : liste, grille des livraisons, formulaire
 * (informations, livraison, coût de livraison). Montants en $ par défaut, convertibles en FC.
 */
(function () {
  "use strict";

  var CL = window.CL;
  var S = CL.S;
  var esc = CL.esc;
  function $(id) { return document.getElementById(id); }

  var STATUTS = ["À livrer", "En transit", "Livrée", "Problème"];
  var cur = localStorage.getItem("at-cmd-cur") || "usd";   // devise d'affichage
  var flip = {};                                           // montants convertis un à un
  var lastTab = null;

  function num(id) { return parseFloat($(id).value) || 0; }
  function byDate(a, b) {
    return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt;
  }

  // Montant converti en $ (les FC passent par le taux du jour).
  function toUsd(v, c) {
    var r = CL.rateNow();
    return c === "fc" ? (r ? v / r : 0) : v;
  }

  // Total d'une commande : marchandise + coût de livraison, en $.
  CL.orderUsd = function (o) {
    var goods = toUsd((o.qty || 0) * (o.pu || 0), o.cur);
    var deliv = toUsd((o.tr || 0) + (o.ha || 0) + (o.ot || 0), o.dcur);
    return { goods: goods, deliv: deliv, total: goods + deliv };
  };

  // Montant (en $) affiché dans la devise choisie ; toucher le montant l'inverse.
  function show(usd, key) {
    var c = flip[key] ? (cur === "usd" ? "fc" : "usd") : cur, r = CL.rateNow();
    return c === "fc" && r ? CL.fmtFc(usd * r) : CL.usdFmt(usd);
  }
  function both(usd) {
    var r = CL.rateNow();
    return CL.usdFmt(usd) + (r ? " · " + CL.fmtFc(usd * r) : "");
  }
  function price(o) { return o.cur === "fc" ? CL.fmtFc(o.pu) : CL.usdFmt(o.pu); }
  function options(list, v) {
    return list.map(function (o) { return "<option" + (o === v ? " selected" : "") + ">" + o + "</option>"; }).join("");
  }

  // ============================================================
  // Page Commandes : bilan, liste sélectionnable, grille des livraisons
  // ============================================================
  // Dernières mesures par photo liées à la commande (module « Mesures »).
  function measLine(o) {
    var m = CL.measuresOf ? CL.measuresOf(o.id) : null;
    return m ? '<div class="mut">📐 ' + esc(m.list.map(function (x) { return x.nom + " " + x.valeur + " " + m.unite; }).join(" · ")) + "</div>" : "";
  }

  function drawCmd() {
    var list = CL.live("orders").sort(byDate);
    var cm = CL.thisMonth(), pm = CL.monthShift(cm, -1), r = CL.rateNow();
    function month(m) {
      return list.filter(function (o) { return CL.monthOf(o) === m; })
        .reduce(function (s, o) { return s + CL.orderUsd(o).total; }, 0);
    }
    var rows = list.map(function (o) {
      var p = CL.orderUsd(o);
      return '<div class="row' + (CL.SEL["orders|" + o.id] ? " sel" : "") + '" data-sel="orders|' + o.id + '"><div>'
        + "<b>" + esc(o.ar) + "</b>" + (o.pending ? ' <span class="pend">⏳</span>' : "")
        + '<div class="mut">' + esc(o.cl) + " · " + o.qty + " × " + price(o) + " · " + esc(o.date) + "</div>"
        + (o.color ? '<div class="mut"><span class="sw" style="background:' + esc(o.color) + '"></span>'
          + esc(o.colorName || "") + " · " + esc(o.color.toUpperCase()) + "</div>" : "")
        + measLine(o)
        + '<div class="mut">🚚 ' + esc(o.status || STATUTS[0]) + (o.ad ? " · " + esc(o.ad) : "") + "</div></div>"
        + '<div style="text-align:right"><button class="amt" data-oflip="' + o.id + '">' + show(p.total, o.id)
        + '</button><div class="mut">dont livraison ' + show(p.deliv, "d" + o.id) + "</div></div></div>";
    }).join("") || '<span class="mut">Aucune commande. Touchez « + » pour en créer une.</span>';
    var grid = list.map(function (o) {
      var p = CL.orderUsd(o);
      return "<tr><td>" + esc(o.ddate || "—") + "</td><td>" + esc(o.cl) + "</td><td>" + esc(o.ad) + "</td><td>" + esc(o.dr)
        + '</td><td><select data-ost="' + o.id + '">' + options(STATUTS, o.status || STATUTS[0]) + "</select></td><td>"
        + '<button class="amt" data-oflip="g' + o.id + '">' + show(p.deliv, "g" + o.id) + "</button></td></tr>";
    }).join("");
    $("cmdBody").innerHTML =
      '<div class="curbar"><span class="mut">Afficher en :</span>'
      + '<button class="sm' + (cur === "usd" ? " act" : "") + '" data-ccur="usd">$</button>'
      + '<button class="sm' + (cur === "fc" ? " act" : "") + '" data-ccur="fc">FC</button></div>'
      + '<p class="mut curhint">' + (r ? "Touchez un montant pour le convertir. Taux : 1 $ = " + r.toLocaleString("fr-FR") + " FC"
        : "Taux du jour non défini : un administrateur doit le saisir dans Paramètres.") + "</p>"
      + '<button class="pri" data-go="cnew" style="width:100%;margin-bottom:10px">➕ Nouvelle commande</button>'
      + '<button class="sm" data-selmode="1" style="margin-bottom:8px">☑️ Sélectionner</button>'
      + '<button class="sm" data-opdf="1" style="margin:0 0 8px 8px">📄 Exporter en PDF</button>'
      + '<div class="tot"><div><b>' + show(month(cm), "m1") + "</b><span>Ce mois</span>" + CL.trend(month(cm), month(pm)) + "</div>"
      + "<div><b>" + show(month(pm), "m2") + "</b><span>Mois dernier</span></div></div>"
      + '<div class="card">' + rows + "</div>"
      + '<div class="box"><h3>🚚 Livraisons des commandes</h3><div style="overflow-x:auto"><table><thead><tr>'
      + "<th>Prévue le</th><th>Client</th><th>Adresse</th><th>Livreur</th><th>Statut</th><th>Coût</th></tr></thead><tbody>"
      + (grid || '<tr><td colspan="6" class="mut">Aucune livraison.</td></tr>') + "</tbody></table></div></div>";
  }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-ccur]"), f = e.target.closest("[data-oflip]");
    if (c) {
      cur = c.dataset.ccur;
      flip = {};
      localStorage.setItem("at-cmd-cur", cur);
    }
    if (f) { flip[f.dataset.oflip] = !flip[f.dataset.oflip]; }
    if (c || f) { drawCmd(); }
  });
  // ---- Export PDF de la liste des commandes
  function pn(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }

  function exportPdf() {
    var list = CL.live("orders").sort(byDate).reverse(), r = CL.rateNow(), tot = 0;
    var rows = list.map(function (o) {
      var p = CL.orderUsd(o);
      tot += p.total;
      return [o.date, o.cl, o.ar, o.qty, (o.colorName || "") + (o.color ? " " + o.color.toUpperCase() : ""),
        "$ " + pn(p.total), r ? pn(p.total * r) + " FC" : "-", o.status || STATUTS[0]];
    });
    CL.pdf("Commandes", ["Date", "Client", "Article", "Qté", "Couleur", "Total $", "Total FC", "Livraison"],
      [24, 40, 60, 14, 40, 24, 36, 31], rows,
      "TOTAL : $ " + pn(tot) + (r ? "  (" + pn(tot * r) + " FC)" : ""), "commandes.pdf");
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-opdf]")) { exportPdf(); }
  });

  document.addEventListener("change", function (e) {
    var id = e.target.dataset && e.target.dataset.ost;
    if (id && S.orders[id]) {
      S.orders[id].status = e.target.value;
      CL.put("orders", S.orders[id]);
    }
  });

  // ============================================================
  // Formulaire : nouvelle commande ou modification
  // ============================================================
  var CURS = '<option value="usd">$</option><option value="fc">FC</option>';

  function summary() {
    var p = CL.orderUsd({
      qty: num("o-q"), pu: num("o-p"), cur: $("o-c").value,
      tr: num("o-t"), ha: num("o-h"), ot: num("o-a"), dcur: $("o-dc").value
    });
    function line(l, v) {
      return '<div class="row"><span>' + l + "</span><span><b>" + both(v) + "</b></span></div>";
    }
    $("o-sum").innerHTML = line("Total commande", p.goods) + line("Total livraison", p.deliv)
      + line("<b>Total général</b>", p.total)
      + (CL.rateNow() ? "" : '<p class="mut">Taux du jour non défini : les montants en FC ne sont pas convertis.</p>');
  }

  // ---- Couleur du produit : sélecteur, nom le plus proche et code hexadécimal
  var COLORS = [["Noir", "#000000"], ["Blanc", "#FFFFFF"], ["Gris", "#808080"], ["Gris clair", "#C0C0C0"],
    ["Anthracite", "#383E42"], ["Rouge", "#FF0000"], ["Bordeaux", "#800020"], ["Rose", "#FFC0CB"],
    ["Orange", "#FFA500"], ["Jaune", "#FFD700"], ["Beige", "#F5F5DC"], ["Crème", "#FFFDD0"], ["Ivoire", "#FFFFF0"],
    ["Marron", "#8B4513"], ["Chocolat", "#4B2E1E"], ["Chêne", "#B5835A"], ["Noyer", "#5C4033"], ["Acajou", "#6F2F1D"],
    ["Sable", "#C2B280"], ["Cuivre", "#B87333"], ["Or", "#D4AF37"], ["Vert", "#008000"], ["Vert olive", "#808000"],
    ["Vert menthe", "#98FF98"], ["Kaki", "#BDB76B"], ["Turquoise", "#40E0D0"], ["Bleu ciel", "#87CEEB"],
    ["Bleu", "#0000FF"], ["Bleu marine", "#000080"], ["Violet", "#800080"], ["Lavande", "#E6E6FA"]];
  var colorSet = false, autoName = "";

  function hexRgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }

  function colorName(hex) {
    var c = hexRgb(hex), best = COLORS[0], d = Infinity;
    COLORS.forEach(function (k) {
      var r = hexRgb(k[1]), s = Math.pow(r[0] - c[0], 2) + Math.pow(r[1] - c[1], 2) + Math.pow(r[2] - c[2], 2);
      if (s < d) { d = s; best = k; }
    });
    return best[0];
  }

  function colorHtml(o) {
    return '<label class="mut" style="display:block;margin-top:4px">🎨 Couleur du produit</label>'
      + '<div class="g2"><input id="o-col" type="color" value="' + esc(o.color || "#8b4513") + '" style="height:44px;padding:4px">'
      + '<input id="o-coln" placeholder="Nom de la couleur" value="' + esc(o.colorName || "") + '"></div>'
      + '<p class="mut" id="o-colt"></p>';
  }

  function showColor() {
    var hex = $("o-col").value;
    $("o-colt").innerHTML = colorSet
      ? '<span class="sw" style="background:' + hex + '"></span><b>' + esc($("o-coln").value.trim() || autoName)
        + "</b> · " + hex.toUpperCase()
      : "Touchez le carré pour choisir une couleur (facultatif).";
  }

  function initColor(o) {
    colorSet = !!o.color;
    autoName = colorName($("o-col").value);
    $("o-col").oninput = function () {
      var before = autoName;
      colorSet = true;
      autoName = colorName(this.value);
      if (!$("o-coln").value.trim() || $("o-coln").value === before) { $("o-coln").value = autoName; }
      showColor();
    };
    $("o-coln").oninput = showColor;
    showColor();
  }

  function drawNew() {
    var o = CL.orderEdit ? S.orders[CL.orderEdit] : null, today = new Date().toISOString().slice(0, 10);
    o = o || { qty: 1, date: today, ddate: today, status: STATUTS[0], cur: "usd", dcur: "usd" };
    function val(v) { return v == null ? "" : esc(v); }
    $("cnewBody").innerHTML =
      '<div class="box"><h3>🧾 Informations de la commande</h3>'
      + '<input id="o-cl" placeholder="Client" value="' + val(o.cl) + '">'
      + '<input id="o-ar" placeholder="Article / description" value="' + val(o.ar) + '">'
      + '<div class="g2"><input id="o-q" type="number" min="0" step="any" placeholder="Quantité" value="' + val(o.qty) + '">'
      + '<input id="o-d" type="date" value="' + val(o.date) + '"></div>'
      + '<div class="g2"><input id="o-p" type="number" min="0" step="any" placeholder="Prix unitaire" value="' + val(o.pu) + '">'
      + '<select id="o-c">' + CURS + "</select></div>"
      + colorHtml(o) + "</div>"
      + '<div class="box"><h3>🚚 Informations de la livraison</h3>'
      + '<input id="v-ad" placeholder="Adresse / lieu de livraison" value="' + val(o.ad) + '">'
      + '<div class="g2"><input id="v-dt" type="date" value="' + val(o.ddate) + '">'
      + '<select id="v-st">' + options(STATUTS, o.status) + "</select></div>"
      + '<div class="g2"><input id="v-lv" placeholder="Livreur / transporteur" value="' + val(o.dr) + '">'
      + '<input id="v-tel" type="tel" placeholder="Téléphone contact" value="' + val(o.tel) + '"></div></div>'
      + '<div class="box"><h3>💰 Coût de la livraison</h3>'
      + '<div class="g2"><input id="o-t" type="number" min="0" step="any" placeholder="Transport" value="' + val(o.tr) + '">'
      + '<input id="o-h" type="number" min="0" step="any" placeholder="Manutention" value="' + val(o.ha) + '"></div>'
      + '<div class="g2"><input id="o-a" type="number" min="0" step="any" placeholder="Autres frais" value="' + val(o.ot) + '">'
      + '<select id="o-dc">' + CURS + "</select></div></div>"
      + '<div class="box" id="o-sum"></div>'
      + '<button class="pri" id="o-save" style="width:100%">Enregistrer la commande</button>';
    $("o-c").value = o.cur || "usd";
    $("o-dc").value = o.dcur || "usd";
    initColor(o);
    ["o-q", "o-p", "o-c", "o-t", "o-h", "o-a", "o-dc"].forEach(function (i) {
      $(i).oninput = $(i).onchange = summary;
    });
    summary();
    $("o-save").onclick = function () {
      if (!$("o-ar").value.trim() || !num("o-q")) { alert("Saisissez l’article et la quantité."); return; }
      var it = CL.orderEdit ? S.orders[CL.orderEdit] : { id: CL.newId() };
      it.cl = $("o-cl").value.trim(); it.ar = $("o-ar").value.trim();
      it.qty = num("o-q"); it.pu = num("o-p"); it.cur = $("o-c").value; it.date = $("o-d").value;
      it.ad = $("v-ad").value.trim(); it.ddate = $("v-dt").value; it.status = $("v-st").value;
      it.dr = $("v-lv").value.trim(); it.tel = $("v-tel").value.trim();
      it.tr = num("o-t"); it.ha = num("o-h"); it.ot = num("o-a"); it.dcur = $("o-dc").value;
      it.color = colorSet ? $("o-col").value : "";
      it.colorName = colorSet ? ($("o-coln").value.trim() || autoName) : "";
      it.by = CL.myName();
      CL.put("orders", it);
      CL.orderEdit = null;
      CL.go("cmd");
    };
  }

  // ============================================================
  // Affichage : appelé après chaque render()
  // ============================================================
  var prev = CL.onRender;
  CL.onRender = function () {
    prev();
    var t = CL.tab(), changed = t !== lastTab;
    if (lastTab === "cnew" && t !== "cnew") { CL.orderEdit = null; }
    lastTab = t;
    if (t === "cmd") { drawCmd(); }
    if (t === "cnew") {
      if (changed) { drawNew(); }
      $("ptitle").textContent = CL.orderEdit ? "✏️ Modifier la commande" : "➕ Nouvelle commande";
    }
  };
})();
