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

  // Lignes d'une commande : un client peut commander plusieurs modèles.
  // (Anciennes commandes : un seul article, stocké directement dans la commande.)
  function linesOf(o) {
    return o.lines && o.lines.length ? o.lines
      : [{ ar: o.ar, qty: o.qty, pu: o.pu, color: o.color, colorName: o.colorName }];
  }
  CL.orderLines = linesOf;

  // Total d'une commande : marchandise (somme des lignes) + coût de livraison, en $.
  CL.orderUsd = function (o) {
    var goods = linesOf(o).reduce(function (s, l) { return s + toUsd((l.qty || 0) * (l.pu || 0), o.cur); }, 0);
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
  function val(v) { return v == null ? "" : esc(v); }
  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }
  function options(list, v) {
    return list.map(function (o) { return "<option" + (o === v ? " selected" : "") + ">" + o + "</option>"; }).join("");
  }


  // ---- WhatsApp : le numéro devient un lien (sans « 0 » initial, le pays par défaut est la RDC +243)
  function waLink(phone, msg) {
    var d = String(phone || "").replace(/[^\d+]/g, "");
    if (!d) { return ""; }
    if (d.charAt(0) === "+") { d = d.slice(1); }
    else if (d.slice(0, 2) === "00") { d = d.slice(2); }
    else if (d.charAt(0) === "0") { d = "243" + d.slice(1); }
    return "https://wa.me/" + d + (msg ? "?text=" + encodeURIComponent(msg) : "");
  }
  function phoneHtml(phone, msg) {
    return phone ? '<a class="wa" href="' + waLink(phone, msg) + '" target="_blank" rel="noopener">💬 ' + esc(phone) + "</a>" : "—";
  }

  // ---- Livreurs : membres de l'application (cliquables) + « autre livreur »
  function memberName(m) { return m.pseudo || m.name || "Membre"; }
  function driversHtml(o) {
    var out = (o.drv || []).map(function (id) {
      var m = CL.members().filter(function (x) { return x.id === id; })[0];
      return '<span class="clk" data-user="' + esc(id) + '">' + esc(m ? memberName(m) : "Membre") + "</span>";
    });
    if (o.dr) { out.push(esc(o.dr)); }
    return out.join(", ") || "—";
  }

  function articles(o) { return linesOf(o).map(function (l) { return l.ar; }).filter(Boolean).join(", "); }
  function qtyOf(o) { return linesOf(o).reduce(function (s, l) { return s + (l.qty || 0); }, 0); }
  function colorsOf(o) {
    return linesOf(o).filter(function (l) { return l.color; }).map(function (l) {
      return '<span class="sw" style="background:' + esc(l.color) + '"></span>' + esc(l.colorName || "") + " " + esc(l.color.toUpperCase());
    }).join(" · ");
  }
  function unitPrice(o, l) { return o.cur === "fc" ? CL.fmtFc(l.pu) : CL.usdFmt(l.pu); }

  // ============================================================
  // Page Commandes : bilan, liste sélectionnable, grille des livraisons
  // ============================================================
  // Dernières mesures par photo liées à la commande (module « Mesures »).
  function measLine(o) {
    var m = CL.measuresOf ? CL.measuresOf(o.id) : null;
    return m ? '<div class="mut">📐 ' + esc(m.list.map(function (x) { return x.nom + " " + x.valeur + " " + m.unite; }).join(" · ")) + "</div>" : "";
  }

  // ---- État de la page : mois choisi, tri, barre de recherche
  var MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  var monthSel = "";                                                   // « 2026-01 » ou "" (mois en cours + mois dernier)
  var sortBy = localStorage.getItem("at-cmd-sort") || "date_desc";
  var searchOpen = false;
  var SORTS = {
    date_desc: byDate,
    date_asc: function (a, b) { return -byDate(a, b); },
    az: function (a, b) { return (a.cl || "").localeCompare(b.cl || "", "fr"); },
    za: function (a, b) { return (b.cl || "").localeCompare(a.cl || "", "fr"); },
    model: function (a, b) { return articles(a).localeCompare(articles(b), "fr"); }
  };

  function monthName(ym) { return MONTHS[parseInt(ym.slice(5, 7), 10) - 1] + " " + ym.slice(0, 4); }

  // Commandes affichées : celles du mois choisi (s'il y en a un), triées selon le filtre.
  function visible() {
    return CL.live("orders").filter(function (o) { return !monthSel || CL.monthOf(o) === monthSel; })
      .sort(SORTS[sortBy] || byDate);
  }

  function drawCmd() {
    var all = CL.live("orders"), list = visible(), r = CL.rateNow();
    var cm = CL.thisMonth(), pm = CL.monthShift(cm, -1);

    // Cartes : « marchandise » = prix des meubles seulement ; « livraison » = coût des livraisons.
    function sum(m, k) {
      return all.filter(function (o) { return CL.monthOf(o) === m; })
        .reduce(function (s, o) { return s + CL.orderUsd(o)[k]; }, 0);
    }
    function card(usd, label, tr, key) {
      return "<div><b>" + show(usd, key) + "</b><span>" + label + "</span>" + (tr || "") + "</div>";
    }
    var cards, picker = "";
    if (monthSel) {
      var pv = CL.monthShift(monthSel, -1);
      // Pour un mois passé, « ce mois » / « mois dernier » deviennent « nouveau » / « mois précédent ».
      var fix = function (tr) {
        return monthSel === cm ? tr : String(tr).replace("nouveau ce mois", "nouveau").replace("vs mois dernier", "vs mois précédent");
      };
      cards = card(sum(monthSel, "goods"), monthSel === cm ? "Ce mois" : monthName(monthSel),
          fix(CL.trend(sum(monthSel, "goods"), sum(pv, "goods"))), "s1")
        + card(sum(monthSel, "deliv"), "Livraison", fix(CL.trend(sum(monthSel, "deliv"), sum(pv, "deliv"))), "s2");
      var mi = parseInt(monthSel.slice(5, 7), 10) - 1, cy = new Date().getFullYear();
      var ys = all.map(function (o) { return parseInt((o.date || "").slice(0, 4), 10); }).filter(Boolean);
      var lo = Math.min.apply(null, ys.concat([cy - 1, parseInt(monthSel.slice(0, 4), 10)]));
      var years = [];
      for (var y = lo; y <= cy + 1; y++) { years.push(y); }
      picker = '<p class="msec">Sélectionner le mois</p><div class="g2"><label class="selbox"><small>Mois</small><select id="cMonth">'
        + MONTHS.map(function (n, i) { return '<option value="' + i + '"' + (i === mi ? " selected" : "") + ">" + n + "</option>"; }).join("")
        + '</select></label><label class="selbox"><small>Année</small><select id="cYear">'
        + years.map(function (v) { return "<option" + (String(v) === monthSel.slice(0, 4) ? " selected" : "") + ">" + v + "</option>"; }).join("")
        + "</select></label></div>";
    } else {
      cards = card(sum(cm, "goods"), "Ce mois", CL.trend(sum(cm, "goods"), sum(pm, "goods")), "m1")
        + card(sum(pm, "goods"), "Mois dernier", "", "m2")
        + card(sum(cm, "deliv"), "Livraison", CL.trend(sum(cm, "deliv"), sum(pm, "deliv")), "m3");
    }

    var rows = list.map(function (o) {
      var p = CL.orderUsd(o), n = linesOf(o).length;
      return '<div class="row' + (CL.SEL["orders|" + o.id] ? " sel" : "") + '" data-sel="orders|' + o.id + '"><div style="min-width:0">'
        + "<b>" + esc(o.cl || "Client") + "</b>" + (o.pending ? ' <span class="pend">⏳</span>' : "")
        + '<div class="mut">' + esc(articles(o)) + "</div>"
        + '<div class="mut">' + plural(n, "modèle", "modèles") + " · " + plural(qtyOf(o), "pièce", "pièces") + " · " + esc(o.date)
        + (o.ctel ? " · " + phoneHtml(o.ctel, "Bonjour " + (o.cl || "") + ", ") : "") + "</div>"
        + (colorsOf(o) ? '<div class="mut">' + colorsOf(o) + "</div>" : "")
        + measLine(o)
        + '<div class="mut">🚚 ' + esc(o.status || STATUTS[0]) + (o.ad ? " · " + esc(o.ad) : "") + "</div></div>"
        + '<div style="text-align:right"><button class="amt" data-oflip="' + o.id + '">' + show(p.total, o.id)
        + '</button><div class="mut">Livraison ' + show(p.deliv, "d" + o.id) + "</div></div></div>";
    }).join("") || '<span class="mut">Aucune commande' + (monthSel ? " pour ce mois" : ". Touchez « + » pour en créer une") + ".</span>";
    var grid = list.map(function (o) {
      var p = CL.orderUsd(o);
      return "<tr><td>" + esc(o.ddate || "—") + "</td><td>" + esc(o.cl) + "</td><td>" + esc(o.ad) + "</td><td>" + driversHtml(o)
        + '</td><td><select data-ost="' + o.id + '">' + options(STATUTS, o.status || STATUTS[0]) + "</select></td><td>"
        + '<button class="amt" data-oflip="g' + o.id + '">' + show(p.deliv, "g" + o.id) + "</button></td></tr>";
    }).join("");
    $("cmdBody").innerHTML =
      '<div class="cmdtop"><div class="seg"><button class="' + (cur === "usd" ? "act" : "") + '" data-ccur="usd">$</button>'
      + '<button class="' + (cur === "fc" ? "act" : "") + '" data-ccur="fc">FC</button></div>'
      + '<button class="ib2" id="cFilter" aria-label="Filtrer les commandes"><span class="ms">filter_alt</span></button></div>'
      + picker + '<div class="tot">' + cards + "</div>"
      + '<button class="pri" data-go="cnew" style="width:100%;margin:10px 0 8px;border-radius:14px">➕ Nouvelle commande</button>'
      + '<div class="g2" style="margin-bottom:10px"><button class="sm flat" data-selmode="1">Sélectionner</button>'
      + '<button class="sm flat" data-opdf="1">Exporter en PDF</button></div>'
      + (r ? "" : '<p class="mut">Taux du jour non défini : un administrateur doit le saisir dans Paramètres.</p>')
      + '<div class="card">' + rows + "</div>"
      + '<div class="box"><h3>🚚 Livraisons des commandes</h3><div style="overflow-x:auto"><table><thead><tr>'
      + "<th>Prévue le</th><th>Client</th><th>Adresse</th><th>Livreur</th><th>Statut</th><th>Coût</th></tr></thead><tbody>"
      + (grid || '<tr><td colspan="6" class="mut">Aucune livraison.</td></tr>') + "</tbody></table></div></div>";
  }

  // ---- Fenêtres d'options : bouton à trois carreaux (en-tête) et entonnoir (tri)
  function openSheet(html) {
    $("sheet").innerHTML = html;
    $("sheet").style.display = $("shade").style.display = "block";
    $("shade").onclick = closeSheet;
    $("sx").onclick = closeSheet;
  }
  function closeSheet() { $("sheet").style.display = $("shade").style.display = "none"; }

  function openMenu() {
    openSheet('<h2>Options<button class="sm" id="sx">Fermer</button></h2>'
      + '<button class="mopt" data-mo="month"><span class="ms">calendar_month</span>Sélectionner le mois</button>'
      + '<button class="mopt" data-mo="all"><span class="ms">restart_alt</span>Revenir au mois en cours</button>'
      + '<button class="mopt" data-mo="rate"><span class="ms">currency_exchange</span>Taux du jour</button>');
  }

  function openSort() {
    var S2 = [["az", "Par nom (A → Z)"], ["za", "Par nom (Z → A)"], ["date_desc", "Par date (récentes d’abord)"],
      ["date_asc", "Par date (anciennes d’abord)"], ["model", "Par modèle (A → Z)"]];
    openSheet('<h2>Trier les commandes<button class="sm" id="sx">Fermer</button></h2>' + S2.map(function (s) {
      return '<button class="mopt" data-so="' + s[0] + '"><span class="ms">' + (sortBy === s[0] ? "radio_button_checked" : "radio_button_unchecked")
        + "</span>" + s[1] + "</button>";
    }).join(""));
  }

  document.addEventListener("click", function (e) {
    var t = e.target, mo = t.closest("[data-mo]"), so = t.closest("[data-so]");
    if (t.closest("#cFilter")) { openSort(); }
    if (mo) {
      var a = mo.dataset.mo;
      closeSheet();
      if (a === "month") { monthSel = monthSel || CL.thisMonth(); drawCmd(); }
      if (a === "all") { monthSel = ""; drawCmd(); }
      if (a === "rate") { CL.go("set"); }
    }
    if (so) {
      sortBy = so.dataset.so;
      localStorage.setItem("at-cmd-sort", sortBy);
      closeSheet();
      drawCmd();
    }
  });

  document.addEventListener("change", function (e) {
    if (e.target.id !== "cMonth" && e.target.id !== "cYear") { return; }
    var m = parseInt($("cMonth").value, 10) + 1;
    monthSel = $("cYear").value + "-" + (m < 10 ? "0" : "") + m;
    drawCmd();
  });

  // ---- Icônes de l'en-tête (page Commandes seulement) : recherche et options
  function setActions(t) {
    var el = $("pact"), w = document.querySelector("#p-cmd .srchw");
    if (w) { w.style.display = searchOpen ? "" : "none"; }
    if (t !== "cmd") { if (el.innerHTML) { el.innerHTML = ""; } return; }
    if (el.innerHTML) { return; }
    el.innerHTML = '<button class="ib2" id="cSearchBtn" aria-label="Rechercher"><span class="ms">search</span></button>'
      + '<button class="ib2" id="cMore" aria-label="Options"><span class="ms">more_vert</span></button>';
    $("cMore").onclick = openMenu;
    $("cSearchBtn").onclick = function () {
      var i = w.querySelector("input");
      searchOpen = !searchOpen;
      w.style.display = searchOpen ? "" : "none";
      if (searchOpen) { i.focus(); } else { i.value = ""; i.dispatchEvent(new Event("input")); }
    };
  }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-ccur]"), f = e.target.closest("[data-oflip]");
    if (c) {
      cur = c.dataset.ccur;
      flip = {};
      localStorage.setItem("at-cmd-cur", cur);
    }
    if (f) { flip[f.dataset.oflip] = !flip[f.dataset.oflip]; }
    if (c || f) { drawCmd(); if (CL.tab() === "cdet") { drawDetail(); } }
  });

  // Toucher une commande (hors mode sélection, hors boutons et liens) ouvre sa fiche complète.
  document.addEventListener("click", function (e) {
    var row = e.target.closest("#cmdBody .card [data-sel]");
    if (!row || e.target.closest("button,a,input,select,textarea,[data-user]") || document.body.dataset.sel === "1") { return; }
    CL.orderView = row.dataset.sel.split("|")[1];
    CL.go("cdet");
    window.scrollTo(0, 0);
  });

  // ============================================================
  // Fiche d'une commande : toutes les informations
  // ============================================================
  function drawDetail() {
    var o = S.orders[CL.orderView];
    if (!o || o.deleted) { CL.go("cmd"); return; }
    var p = CL.orderUsd(o), L = linesOf(o), r = CL.rateNow();
    function row(label, html) { return '<div class="row"><span class="mut">' + label + "</span><span style=\"text-align:right\">" + html + "</span></div>"; }
    var paid = 0;
    if (CL.admin()) {
      CL.live("payments").forEach(function (x) {
        if (x.oid === o.id) { paid += x.cur === "fc" ? (r ? x.amt / r : 0) : x.amt; }
      });
    }
    var meas = CL.live("measures").filter(function (m) { return m.oid === o.id; });
    var lines = L.map(function (l) {
      var t = (l.qty || 0) * (l.pu || 0);
      return "<tr><td><b>" + esc(l.ar) + "</b>" + (l.color ? '<br><span class="mut"><span class="sw" style="background:' + esc(l.color) + '"></span>'
        + esc(l.colorName || "") + " · " + esc(l.color.toUpperCase()) + "</span>" : "") + "</td><td>" + (l.qty || 0) + "</td><td>"
        + unitPrice(o, l) + "</td><td><b>" + (o.cur === "fc" ? CL.fmtFc(t) : CL.usdFmt(t)) + "</b></td></tr>";
    }).join("");
    $("cdetBody").innerHTML =
      '<div class="box"><h3><span>' + esc(o.cl || "Client") + '</span><button class="amt" data-oflip="v' + o.id + '">' + show(p.total, "v" + o.id) + "</button></h3>"
      + row("Statut", "🚚 " + esc(o.status || STATUTS[0])) + row("Date de commande", esc(o.date || "—"))
      + row("Téléphone du client", phoneHtml(o.ctel, "Bonjour " + (o.cl || "") + ", au sujet de votre commande : " + articles(o)))
      + row("Enregistrée par", esc(o.by || "—")) + "</div>"
      + '<div class="box"><h3>🪑 Modèles commandés</h3><div style="overflow-x:auto"><table><thead><tr><th>Article</th><th>Qté</th><th>Prix unit.</th><th>Total</th></tr></thead><tbody>'
      + lines + "</tbody></table></div>"
      + row("Total marchandise", both(p.goods)) + row("Livraison", both(p.deliv)) + row("<b>Total général</b>", "<b>" + both(p.total) + "</b>")
      + (CL.admin() ? row("Déjà payé", both(paid)) + row("Reste à payer", "<b>" + both(Math.max(p.total - paid, 0)) + "</b>") : "") + "</div>"
      + '<div class="box"><h3>🚚 Livraison</h3>' + row("Adresse", esc(o.ad || "—")) + row("Date prévue", esc(o.ddate || "—"))
      + row("Livreurs", driversHtml(o)) + row("Téléphone contact", phoneHtml(o.tel, "Bonjour, au sujet de la livraison de la commande de " + (o.cl || "") + ". "))
      + row("Transport", fmtOrd(o.tr, o.dcur)) + row("Manutention", fmtOrd(o.ha, o.dcur)) + row("Autres frais", fmtOrd(o.ot, o.dcur)) + "</div>"
      + (meas.length ? '<div class="box"><h3>📐 Mesures</h3>' + meas.map(function (m) {
        return '<div class="row"><span><b>' + esc(m.label) + '</b></span><span class="mut" style="text-align:right">'
          + esc(m.list.map(function (x) { return x.nom + " " + x.valeur + " " + m.unite; }).join(" · ")) + "</span></div>";
      }).join("") + "</div>" : "")
      + '<button class="pri" id="o-edit" style="width:100%">✏️ Modifier cette commande</button>';
    $("o-edit").onclick = function () { CL.orderEdit = o.id; CL.go("cnew"); };
  }
  function fmtOrd(v, c) { return v ? (c === "fc" ? CL.fmtFc(v) : CL.usdFmt(v)) : "—"; }

  // ---- Export PDF de la liste des commandes
  function pn(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }

  function exportPdf() {
    var list = visible(), r = CL.rateNow(), tot = 0;
    var rows = list.map(function (o) {
      var p = CL.orderUsd(o);
      tot += p.total;
      return [o.date, o.cl, articles(o), qtyOf(o),
        linesOf(o).filter(function (l) { return l.color; }).map(function (l) { return (l.colorName || "") + " " + l.color.toUpperCase(); }).join(", "),
        "$ " + pn(p.total), r ? pn(p.total * r) + " FC" : "-", o.status || STATUTS[0]];
    });
    CL.pdf("Commandes" + (monthSel ? " – " + monthName(monthSel) : ""), ["Date", "Client", "Articles", "Qté", "Couleurs", "Total $", "Total FC", "Livraison"],
      [24, 36, 66, 14, 40, 24, 36, 29], rows,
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

  // Lignes saisies (les lignes vides sont ignorées).
  function readLines() {
    return [].map.call($("o-lines").children, function (row) {
      var set = !!row.dataset.cset;
      return {
        ar: row.querySelector(".ol-ar").value.trim(),
        qty: parseFloat(row.querySelector(".ol-q").value) || 0,
        pu: parseFloat(row.querySelector(".ol-p").value) || 0,
        color: set ? row.querySelector(".ol-col").value : "",
        colorName: set ? (row.querySelector(".ol-coln").value.trim() || row.dataset.auto) : ""
      };
    }).filter(function (l) { return l.ar || l.qty * l.pu; });
  }

  function summary() {
    var p = CL.orderUsd({
      lines: readLines(), cur: $("o-c").value, tr: num("o-t"), ha: num("o-h"), ot: num("o-a"), dcur: $("o-dc").value
    });
    function line(l, v) {
      return '<div class="row"><span>' + l + "</span><span><b>" + both(v) + "</b></span></div>";
    }
    $("o-sum").innerHTML = line("Total commande", p.goods) + line("Total livraison", p.deliv)
      + line("<b>Total général</b>", p.total)
      + (CL.rateNow() ? "" : '<p class="mut">Taux du jour non défini : les montants en FC ne sont pas convertis.</p>');
  }

  // ---- Couleur du produit : sélecteur, nom le plus proche et code hexadécimal (une couleur par ligne)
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

  function showColor(row) {
    var c = row.querySelector(".ol-col"), n = row.querySelector(".ol-coln");
    row.querySelector(".ol-colt").innerHTML = row.dataset.cset
      ? '<span class="sw" style="background:' + c.value + '"></span><b>' + esc(n.value.trim() || row.dataset.auto)
        + "</b> · " + c.value.toUpperCase()
      : "Touchez le carré pour choisir une couleur (facultatif).";
  }

  function initColor(row) {
    var c = row.querySelector(".ol-col"), n = row.querySelector(".ol-coln");
    row.dataset.auto = colorName(c.value);
    c.oninput = function () {
      var before = row.dataset.auto;
      row.dataset.cset = "1";
      row.dataset.auto = colorName(c.value);
      if (!n.value.trim() || n.value === before) { n.value = row.dataset.auto; }
      showColor(row);
    };
    n.oninput = function () { showColor(row); };
    showColor(row);
  }

  // Une ligne = un modèle de meuble : article, quantité, prix unitaire, couleur.
  function lineRow(l) {
    l = l || {};
    var row = document.createElement("div");
    row.className = "oline";
    row.dataset.cset = l.color ? "1" : "";
    row.innerHTML = '<input class="ol-ar" placeholder="Article / modèle" value="' + val(l.ar) + '">'
      + '<div class="g2"><input class="ol-q" type="number" min="0" step="any" placeholder="Quantité" value="' + val(l.qty == null ? 1 : l.qty) + '">'
      + '<input class="ol-p" type="number" min="0" step="any" placeholder="Prix unitaire" value="' + val(l.pu) + '"></div>'
      + '<label class="mut" style="display:block;margin-top:4px">🎨 Couleur du produit</label>'
      + '<div class="g2"><input class="ol-col" type="color" value="' + esc(l.color || "#8b4513") + '" style="height:44px;padding:4px">'
      + '<input class="ol-coln" placeholder="Nom de la couleur" value="' + val(l.colorName) + '"></div>'
      + '<p class="mut ol-colt"></p>'
      + '<button class="sm ol-del" type="button">🗑️ Retirer cette ligne</button>';
    $("o-lines").appendChild(row);
    initColor(row);
    return row;
  }

  // Le bouton « Retirer » n'apparaît que s'il y a plusieurs lignes.
  function refreshLines() {
    var rows = $("o-lines").children;
    [].forEach.call(rows, function (row, i) {
      row.querySelector(".ol-del").style.display = rows.length > 1 ? "" : "none";
      row.dataset.n = i + 1;
    });
    summary();
  }

  // Membres de l'application proposés comme livreurs.
  function driversBox(o) {
    var M = CL.members(), sel = o.drv || [];
    if (!M.length) {
      return '<p class="mut">Liste de l’équipe indisponible (connexion requise une fois) : utilisez « Autre livreur ».</p>';
    }
    return M.map(function (m) {
      return '<label class="drv"><input type="checkbox" class="o-drv" value="' + esc(m.id) + '"' + (sel.indexOf(m.id) >= 0 ? " checked" : "")
        + ' style="width:auto;margin:0">' + CL.avatar(m.avatar_path, memberName(m), 28) + "<span>" + esc(memberName(m))
        + '</span><span class="role" style="margin-left:auto">' + (m.role === "admin" ? "Admin" : "Technicien") + "</span></label>";
    }).join("");
  }

  function drawNew() {
    var o = CL.orderEdit ? S.orders[CL.orderEdit] : null, today = new Date().toISOString().slice(0, 10);
    o = o || { date: today, ddate: today, status: STATUTS[0], cur: "usd", dcur: "usd" };
    $("cnewBody").innerHTML =
      '<div class="box"><h3>🧾 Informations de la commande</h3>'
      + '<input id="o-cl" placeholder="Client" value="' + val(o.cl) + '">'
      + '<input id="o-ctel" type="tel" placeholder="Téléphone du client (WhatsApp)" value="' + val(o.ctel) + '">'
      + '<div class="g2"><input id="o-d" type="date" value="' + val(o.date) + '"><select id="o-c" aria-label="Devise des prix">' + CURS + "</select></div>"
      + '<div id="o-lines"></div>'
      + '<button class="sm" id="o-add" type="button" style="width:100%;margin-top:8px;border-radius:999px">➕ Ajouter la ligne</button></div>'
      + '<div class="box"><h3>🚚 Informations de la livraison</h3>'
      + '<input id="v-ad" placeholder="Adresse / lieu de livraison" value="' + val(o.ad) + '">'
      + '<div class="g2"><input id="v-dt" type="date" value="' + val(o.ddate) + '">'
      + '<select id="v-st">' + options(STATUTS, o.status) + "</select></div>"
      + '<label class="mut" style="display:block;margin:6px 0 2px">👥 Livreurs (membres de l’application)</label>' + driversBox(o)
      + '<div class="g2" style="margin-top:8px"><input id="v-lv" placeholder="Autre livreur" value="' + val(o.dr) + '">'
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
    linesOf(o).forEach(function (l) { lineRow(l); });
    refreshLines();
    $("o-add").onclick = function () {
      lineRow().querySelector(".ol-ar").focus();
      refreshLines();
    };
    $("o-lines").onclick = function (e) {
      var del = e.target.closest(".ol-del");
      if (del && $("o-lines").children.length > 1) {
        $("o-lines").removeChild(del.closest(".oline"));
        refreshLines();
      }
    };
    $("cnewBody").oninput = $("cnewBody").onchange = summary;
    $("o-save").onclick = function () {
      var lines = readLines().filter(function (l) { return l.ar && l.qty; });
      if (!lines.length) { alert("Saisissez au moins un article avec sa quantité."); return; }
      var it = CL.orderEdit ? S.orders[CL.orderEdit] : { id: CL.newId() };
      it.cl = $("o-cl").value.trim(); it.ctel = $("o-ctel").value.trim();
      it.date = $("o-d").value; it.cur = $("o-c").value;
      it.lines = lines;
      it.ar = lines.map(function (l) { return l.ar; }).join(", ");   // résumé (recherche, PDF, paiements)
      it.qty = lines.reduce(function (s, l) { return s + l.qty; }, 0);
      delete it.pu; delete it.color; delete it.colorName;
      it.ad = $("v-ad").value.trim(); it.ddate = $("v-dt").value; it.status = $("v-st").value;
      it.drv = [].map.call(document.querySelectorAll(".o-drv:checked"), function (c) { return c.value; });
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
    setActions(t);
    if (t === "cmd") { drawCmd(); }
    if (t === "cdet") { drawDetail(); }
    if (t === "cnew") {
      if (changed) { drawNew(); }
      $("ptitle").textContent = CL.orderEdit ? "✏️ Modifier la commande" : "➕ Nouvelle commande";
    }
  };
})();
