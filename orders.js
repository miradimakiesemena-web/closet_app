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
      + '<select id="o-c">' + CURS + "</select></div></div>"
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
