/**
 * closet v3.0 – page Paiement (administrateurs) : acomptes et soldes des commandes.
 */
(function () {
  "use strict";

  var CL = window.CL;
  var S = CL.S;
  var esc = CL.esc;
  var lastTab = null;
  var MODES = ["Espèces", "Mobile Money", "Virement", "Carte"];
  function $(id) { return document.getElementById(id); }
  function byDate(a, b) { return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt; }

  // Montant d'un paiement converti en $ (taux du jour pour les FC).
  function usdOf(p) {
    var r = CL.rateNow();
    return p.cur === "fc" ? (r ? p.amt / r : 0) : p.amt;
  }
  function money(usd) {
    var r = CL.rateNow();
    return CL.usdFmt(usd) + (r ? " · " + CL.fmtFc(usd * r) : "");
  }

  // Formulaire (dessiné une fois par ouverture de la page, pour ne pas perdre la saisie).
  function drawForm() {
    var orders = CL.live("orders").sort(byDate);
    var today = new Date().toISOString().slice(0, 10);
    $("payForm").innerHTML = '<div class="box"><h3>💳 Enregistrer un paiement</h3>'
      + '<select id="p-o"><option value="">Commande concernée (facultatif)</option>'
      + orders.map(function (o) { return '<option value="' + o.id + '">' + esc(o.cl || "Client") + " — " + esc(o.ar) + "</option>"; }).join("")
      + "</select>"
      + '<div class="g2"><input id="p-a" type="number" min="0" step="any" placeholder="Montant">'
      + '<select id="p-c"><option value="usd">$</option><option value="fc">FC</option></select></div>'
      + '<div class="g2"><select id="p-m">' + MODES.map(function (m) { return "<option>" + m + "</option>"; }).join("") + "</select>"
      + '<input id="p-d" type="date" value="' + today + '"></div>'
      + '<input id="p-n" placeholder="Remarque (ex. acompte, solde)">'
      + '<button class="pri" id="p-save" style="width:100%">Enregistrer le paiement</button></div>';
    $("p-save").onclick = function () {
      var a = parseFloat($("p-a").value) || 0;
      if (!a) { return; }
      CL.put("payments", {
        id: CL.newId(), oid: $("p-o").value, amt: a, cur: $("p-c").value, mode: $("p-m").value,
        date: $("p-d").value, note: $("p-n").value.trim(), by: CL.myName()
      });
      $("p-a").value = $("p-n").value = "";
    };
  }

  // Bilan, soldes par commande et liste des paiements.
  function drawLists() {
    var pays = CL.live("payments").sort(byDate), orders = CL.live("orders").sort(byDate);
    var cm = CL.thisMonth(), due = 0, paid = {};
    var month = pays.filter(function (p) { return (p.date || "").slice(0, 7) === cm; })
      .reduce(function (s, p) { return s + usdOf(p); }, 0);
    pays.forEach(function (p) { if (p.oid) { paid[p.oid] = (paid[p.oid] || 0) + usdOf(p); } });
    var rows = orders.map(function (o) {
      var t = CL.orderUsd(o).total, pd = paid[o.id] || 0, left = Math.max(t - pd, 0);
      due += left;
      return "<tr><td>" + esc(o.cl) + "</td><td>" + CL.usdFmt(t) + "</td><td>" + CL.usdFmt(pd)
        + "</td><td><b>" + (left ? CL.usdFmt(left) : "✓ soldé") + "</b></td></tr>";
    }).join("");
    $("payBal").innerHTML = '<div class="tot"><div><b>' + money(month) + "</b><span>Encaissé ce mois</span></div>"
      + "<div><b>" + money(due) + "</b><span>Reste à encaisser</span></div></div>"
      + '<div class="box"><h3>Solde par commande</h3><div style="overflow-x:auto"><table><thead><tr>'
      + "<th>Client</th><th>Total</th><th>Payé</th><th>Reste</th></tr></thead><tbody>"
      + (rows || '<tr><td colspan="4" class="mut">Aucune commande.</td></tr>') + "</tbody></table></div></div>";
    $("payList").innerHTML = '<button class="sm" data-selmode="1" style="margin-bottom:8px">☑️ Sélectionner</button><div class="card">'
      + (pays.map(function (p) {
        var o = S.orders[p.oid];
        return '<div class="row' + (CL.SEL["payments|" + p.id] ? " sel" : "") + '" data-sel="payments|' + p.id + '"><div><b>'
          + esc(p.mode) + "</b>" + (p.pending ? ' <span class="pend">⏳</span>' : "")
          + '<div class="mut">' + esc(p.date) + (o ? " · " + esc(o.cl) : "") + (p.note ? " · " + esc(p.note) : "")
          + '</div></div><div style="text-align:right"><b>' + (p.cur === "fc" ? CL.fmtFc(p.amt) : CL.usdFmt(p.amt)) + "</b></div></div>";
      }).join("") || '<span class="mut">Aucun paiement enregistré.</span>') + "</div>";
  }

  var prev = CL.onRender;
  CL.onRender = function () {
    prev();
    var t = CL.tab();
    if (t === "pay") {
      if (t !== lastTab) { drawForm(); }
      drawLists();
    }
    lastTab = t;
  };
})();
