/**
 * closet v3.0 – sélection de lignes : modifier, copier, supprimer.
 * Appui long sur une ligne (ou bouton « Sélectionner »), puis toucher les lignes voulues.
 */
(function () {
  "use strict";

  var CL = window.CL;
  var S = CL.S;
  var SEL = CL.SEL;           // lignes sélectionnées : { "collection|id": true }
  var esc = CL.esc;
  function $(id) { return document.getElementById(id); }

  var mode = false;           // mode sélection actif
  var lastTab = null;
  var pressTimer = null;
  var justPressed = false;    // évite que le relâchement d'un appui long désélectionne

  // Champs proposés à la modification, par type d'élément.
  // [clé, libellé, type, options]
  var FORMS = {
    measures: [["label", "Intitulé", "text"]],
    messages: [["text", "Message", "textarea"]],
    payments: [
      ["amt", "Montant", "number"],
      ["mode", "Mode", "select", ["Espèces", "Mobile Money", "Virement", "Carte"]],
      ["date", "Date", "date"],
      ["note", "Remarque", "text"]
    ],
    expenses: [
      ["desc", "Description", "text"],
      ["cat", "Catégorie", "select", ["Ébénisterie", "Décoration intérieure", "Installation électrique", "Ration", "Autre"]],
      ["qty", "Quantité", "number"],
      ["pu", "Prix unitaire (FC)", "number"],
      ["date", "Date", "date"]
    ],
    deliveries: [
      ["date", "Date", "date"],
      ["sup", "Fournisseur", "text"],
      ["item", "Article", "text"],
      ["qty", "Quantité", "number"],
      ["site", "Chantier / client", "text"],
      ["status", "Statut", "select", ["Commandée", "En transit", "Livrée", "Problème"]],
      ["note", "Remarque", "text"]
    ],
    notes: [
      ["title", "Titre", "text"],
      ["body", "Texte", "textarea"]
    ],
    images: [
      ["cap", "Nom", "text"],
      ["price", "Prix indicatif ($)", "number"],
      ["desc", "Description", "textarea"]
    ]
  };

  // Messages : chacun ne modifie que les siens ; un admin peut supprimer ceux des autres.
  function blocked(ks, action) {
    return ks.some(function (k) {
      if (k.indexOf("messages|") !== 0) { return false; }
      var it = itemOf(k), own = it && it.uid === CL.me().id;
      return action === "edit" ? !own : !(own || CL.admin());
    });
  }

  function keys() {
    return Object.keys(SEL).filter(function (k) { return SEL[k]; });
  }
  function itemOf(k) {
    var p = k.split("|");
    return S[p[0]] && S[p[0]][p[1]];
  }

  // Met à jour la barre d'actions et l'affichage des lignes.
  function refresh() {
    var n = keys().length;
    document.body.dataset.sel = mode ? "1" : "";
    $("selbar").style.display = mode ? "flex" : "none";
    $("selcount").textContent = n + " sélectionné" + (n > 1 ? "s" : "");
    $("selEdit").disabled = n !== 1;
    $("selCopy").disabled = $("selDel").disabled = n === 0;
    CL.render();
  }

  function setMode(on) {
    mode = on;
    if (!on) {
      keys().forEach(function (k) { delete SEL[k]; });
    }
    refresh();
  }

  function toggle(k) {
    if (SEL[k]) { delete SEL[k]; } else { SEL[k] = true; }
    refresh();
  }

  // ---- Entrée dans le mode sélection et choix des lignes
  document.addEventListener("click", function (e) {
    if (justPressed) { justPressed = false; return; }
    if (e.target.closest("[data-selmode]")) { setMode(true); return; }
    var row = e.target.closest("[data-sel]");
    if (mode && row && !e.target.closest("select,input,button,a,textarea")) {
      toggle(row.dataset.sel);
    }
  });

  document.addEventListener("pointerdown", function (e) {
    var row = e.target.closest("[data-sel]");
    if (!row || mode || e.target.closest("select,input,button,a,textarea")) { return; }
    pressTimer = setTimeout(function () {
      mode = true;
      justPressed = true;
      toggle(row.dataset.sel);
    }, 550);
  });
  ["pointerup", "pointercancel"].forEach(function (ev) {
    document.addEventListener(ev, function () { clearTimeout(pressTimer); });
  });
  window.addEventListener("scroll", function () { clearTimeout(pressTimer); });

  // ---- Supprimer
  $("selDel").onclick = function () {
    var ks = keys();
    if (blocked(ks, "del")) { alert("Vous ne pouvez supprimer que vos propres messages."); return; }
    if (!ks.length || !confirm("Supprimer " + ks.length + " élément(s) ?")) { return; }
    ks.forEach(function (k) {
      var it = itemOf(k);
      if (it) {
        it.deleted = true;
        CL.put(k.split("|")[0], it);
      }
    });
    setMode(false);
  };

  // ---- Copier : nouvelle ligne identique, datée d'aujourd'hui
  $("selCopy").onclick = function () {
    // Messages : « Copier » place le texte dans le presse-papiers.
    if (keys().every(function (k) { return k.indexOf("messages|") === 0; })) {
      var txt = keys().map(function (k) { return itemOf(k).text; }).join("\n");
      if (navigator.clipboard) { navigator.clipboard.writeText(txt); }
      setMode(false);
      return;
    }
    var today = new Date().toISOString().slice(0, 10);
    keys().forEach(function (k) {
      var it = itemOf(k);
      if (!it) { return; }
      var c = JSON.parse(JSON.stringify(it));
      delete c.updatedAt;
      delete c.pending;
      delete c.deleted;
      c.id = CL.newId();
      c.by = CL.myName();
      if (c.date) { c.date = today; }
      CL.put(k.split("|")[0], c);
    });
    setMode(false);
  };

  // ---- Modifier : formulaire généré à partir de FORMS (les commandes ont leur propre page)
  function field(f, v) {
    var a = ' data-f="' + f[0] + '"';
    if (f[2] === "select") {
      return "<select" + a + ">" + f[3].map(function (o) {
        return "<option" + (o === v ? " selected" : "") + ">" + esc(o) + "</option>";
      }).join("") + "</select>";
    }
    if (f[2] === "textarea") { return "<textarea" + a + ' rows="3">' + esc(v) + "</textarea>"; }
    return "<input" + a + ' type="' + f[2] + '"' + (f[2] === "number" ? ' step="any"' : "")
      + ' value="' + esc(v) + '">';
  }

  function closeSheet() {
    $("sheet").style.display = $("shade").style.display = "none";
  }

  $("selEdit").onclick = function () {
    var k = keys()[0], col = k.split("|")[0], it = itemOf(k);
    if (!it) { return; }
    if (blocked([k], "edit")) { alert("Vous ne pouvez modifier que vos propres messages."); return; }
    if (col === "orders") {
      CL.orderEdit = it.id;
      setMode(false);
      CL.go("cnew");
      return;
    }
    $("sheet").innerHTML = '<h2>✏️ Modifier<button class="sm" id="xe">Fermer</button></h2>'
      + FORMS[col].map(function (f) {
        return '<label class="mut">' + f[1] + "</label>" + field(f, it[f[0]]);
      }).join("")
      + '<button class="pri" id="se" style="width:100%;margin-top:8px">Enregistrer</button>';
    $("sheet").style.display = $("shade").style.display = "block";
    $("xe").onclick = $("shade").onclick = closeSheet;
    $("se").onclick = function () {
      [].forEach.call($("sheet").querySelectorAll("[data-f]"), function (el) {
        var f = FORMS[col].filter(function (x) { return x[0] === el.dataset.f; })[0];
        it[f[0]] = f[2] === "number" ? parseFloat(el.value) || 0 : el.value.trim();
      });
      if (col === "messages") { it.edited = true; }
      CL.put(col, it);
      closeSheet();
      setMode(false);
    };
  };

  $("selCancel").onclick = function () { setMode(false); };

  // Quitter le mode sélection quand on change de page.
  var prev = CL.onRender;
  CL.onRender = function () {
    prev();
    var t = CL.tab();
    if (t !== lastTab) {
      lastTab = t;
      if (mode) { setTimeout(function () { setMode(false); }, 0); }
    }
  };
})();
