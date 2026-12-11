/**
 * closet v3.0 – tableau de bord, annonces, profil, équipe, notifications.
 * S'appuie sur window.CL, exposé par app.js (données locales, Supabase, rôle).
 */
(function () {
  "use strict";

  var CL = window.CL;
  var S = CL.S;
  var sb = CL.sb;
  var esc = CL.esc;
  function $(id) { return document.getElementById(id); }

  var TITLES = {
    dep: "💶 Dépenses", ration: "🍽️ Ration", liv: "🚚 Livraisons", note: "📝 Notes",
    img: "🗂️ Catalogue", chat: "💬 Chat d’équipe", ann: "📢 Annonces", team: "👥 Équipe",
    set: "⚙️ Paramètres", svc: "Services", cmd: "🧾 Commandes", cnew: "➕ Nouvelle commande", pay: "💳 Paiement", cdet: "🧾 Détail de la commande", mes: "📐 Mesures"
  };
  var lastTab = null;   // dernier onglet affiché (évite de redessiner les formulaires)
  var editId = null;    // annonce en cours de modification
  var pendingPhoto = null;

  // ============================================================
  // Devises : le taux du jour est enregistré par un administrateur
  // ============================================================
  function rate() {
    var r = S.settings.rate;
    return r && !r.deleted ? Number(r.value) || 0 : 0;
  }
  function fc(n) { return Math.round(n).toLocaleString("fr-FR") + " FC"; }
  function usd(n) { return "$ " + n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }); }

  // [montant principal, montant converti] selon la devise d'origine.
  function both(base, v) {
    var r = rate();
    if (base === "fc") { return [fc(v), r ? "≈ " + usd(v / r) : "taux non défini"]; }
    return [usd(v), r ? "≈ " + fc(v * r) : "taux non défini"];
  }

  // ============================================================
  // Cartes du tableau de bord
  // ============================================================
  function monthOf(x) {
    return (x.date || new Date(x.updatedAt).toISOString()).slice(0, 7);
  }
  function countMonth(list, m) {
    return list.filter(function (x) { return monthOf(x) === m; }).length;
  }
  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }

  // Évolution en % : vert si c'est bon signe, rouge sinon (badUp : une hausse est mauvaise).
  function trend(cur, prev, badUp) {
    if (!prev) { return cur ? '<div class="tr good">nouveau ce mois</div>' : '<div class="tr mut">—</div>'; }
    var p = (cur - prev) / prev * 100;
    if (Math.abs(p) < 0.5) { return '<div class="tr mut">= stable</div>'; }
    var good = (p > 0) !== !!badUp;
    return '<div class="tr ' + (good ? "good" : "bad") + '">' + (p > 0 ? "↗ +" : "↘ ")
      + p.toFixed(0) + ' % <span>vs mois dernier</span></div>';
  }

  function card(ic, title, color, main, sub, tr, go) {
    return '<button class="sc" data-go="' + go + '" style="--c:' + color + '"><div class="ico">' + ic
      + '</div><div class="nm">' + title + '</div><div class="big">' + main + '</div><div class="sec">'
      + sub + "</div>" + tr + "</button>";
  }

  function cardsHtml() {
    var cm = CL.thisMonth(), pm = CL.monthShift(cm, -1), h = "";
    var ex = CL.live("expenses");
    var ra = ex.filter(function (x) { return x.cat === "Ration"; });
    var dl = CL.live("deliveries"), im = CL.live("images"), ms = CL.live("messages");
    var nt = CL.live("notes"), od = CL.live("orders"), b;
    if (CL.admin()) {
      b = both("fc", CL.monthTotal(ex, cm));
      h += card("💶", "Dépenses du mois", "#ef4444", b[0], b[1],
        trend(CL.monthTotal(ex, cm), CL.monthTotal(ex, pm), 1), "dep");
      b = both("fc", CL.monthTotal(ra, cm));
      h += card("🍽️", "Ration du mois", "#f59e0b", b[0], b[1],
        trend(CL.monthTotal(ra, cm), CL.monthTotal(ra, pm), 1), "ration");
    }
    var ot = function (m) {
      return od.filter(function (x) { return monthOf(x) === m; }).reduce(function (s, x) {
        return s + (CL.orderUsd ? CL.orderUsd(x).total : 0);
      }, 0);
    };
    b = both("usd", ot(cm));
    h += card("🧾", "Commandes du mois", "#3b82f6", b[0],
      b[1] + " · " + plural(countMonth(od, cm), "commande", "commandes"), trend(ot(cm), ot(pm)), "cmd");
    var open = od.filter(function (x) { return x.status !== "Livrée"; }).length;
    var done = od.filter(function (x) { return x.status === "Livrée" && monthOf(x) === cm; }).length;
    h += card("🚚", "Livraisons", "#22c55e", open + " en cours", plural(done, "livrée", "livrées") + " ce mois",
      trend(countMonth(od, cm), countMonth(od, pm)), "cmd");
    h += card("🗂️", "Catalogue", "#a855f7", plural(im.length, "pièce", "pièces"),
      plural(countMonth(im, cm), "ajoutée", "ajoutées") + " ce mois",
      trend(countMonth(im, cm), countMonth(im, pm)), "img");
    var day = new Date().setHours(0, 0, 0, 0), week = Date.now() - 7 * 864e5;
    var today = ms.filter(function (x) { return x.updatedAt >= day; }).length;
    var notes7 = nt.filter(function (x) { return x.updatedAt >= week; }).length;
    h += card("💬", "Chat et notes", "#14b8a6", plural(today, "message", "messages") + " auj.",
      plural(notes7, "note", "notes") + " cette semaine",
      trend(countMonth(ms, cm), countMonth(ms, pm)), "chat");
    return h;
  }

  // ============================================================
  // Activité récente et notifications
  // ============================================================
  var KINDS = {
    expenses:      ["💶", "Dépense enregistrée", function (x) { return x.desc + " · " + fc(x.qty * x.pu); }],
    deliveries:    ["🚚", "Livraison", function (x) { return x.item + " · " + x.status; }],
    notes:         ["📝", "Note", function (x) { return x.title; }],
    images:        ["🗂️", "Catalogue", function (x) { return x.cap; }],
    messages:      ["💬", "Message de " + "l’équipe", function (x) { return x.by + " : " + x.text; }],
    announcements: ["📢", "Annonce", function (x) { return x.t; }]
  };

  // Éléments visibles, du plus récent au plus ancien (option : seulement ceux des autres).
  function recent(onlyOthers, limit) {
    var out = [];
    Object.keys(KINDS).forEach(function (c) {
      if (c === "expenses" && !CL.admin()) { return; }
      CL.live(c).forEach(function (x) {
        if (!onlyOthers || x.by !== CL.myName()) { out.push({ c: c, x: x }); }
      });
    });
    out.sort(function (a, b) { return b.x.updatedAt - a.x.updatedAt; });
    return out.slice(0, limit);
  }

  function when(ts) {
    var d = new Date(ts);
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  }

  function itemRow(e, mark) {
    var k = KINDS[e.c];
    return '<div class="it"><div class="ico" style="--c:#2f7bff">' + k[0] + '</div><div class="tx"><b>'
      + (mark ? "● " : "") + k[1] + "</b><small>" + esc(k[2](e.x)) + "</small></div><time>"
      + when(e.x.updatedAt) + "</time></div>";
  }

  function seen() { return Number(localStorage.getItem("at-seen") || 0); }
  function unread() {
    return recent(true, 50).filter(function (e) { return e.x.updatedAt > seen(); }).length;
  }

  function openNotifs() {
    var s = seen();
    var list = recent(true, 15);
    $("sheet").innerHTML = '<h2>🔔 Notifications<button class="sm" id="xs">Fermer</button></h2>'
      + (list.map(function (e) { return itemRow(e, e.x.updatedAt > s); }).join("")
        || '<p class="mut">Rien de nouveau.</p>');
    $("sheet").style.display = $("shade").style.display = "block";
    $("xs").onclick = $("shade").onclick = function () {
      $("sheet").style.display = $("shade").style.display = "none";
    };
    localStorage.setItem("at-seen", String(Date.now()));
    drawBadge();
  }

  function drawBadge() {
    var n = unread();
    $("nb").textContent = n > 9 ? "9+" : n;
    $("nb").style.display = n ? "grid" : "none";
  }

  // Notification dans la barre du téléphone quand un collègue ajoute quelque chose
  // (fonctionne quand l'application est ouverte ou en arrière-plan).
  CL.onRemote = function (r) {
    var d = r.data;
    if (!d || d.by === CL.myName() || !KINDS[r.col]) { return; }
    if (r.col === "expenses" && !CL.admin()) { return; }
    if (Date.now() - r.updated_at > 300000) { return; }
    if (!("Notification" in window) || Notification.permission !== "granted") { return; }
    navigator.serviceWorker.ready.then(function (reg) {
      reg.showNotification(KINDS[r.col][1], { body: KINDS[r.col][2](d), icon: "icon.svg" });
    });
  };

  // ============================================================
  // Annonces : lecture pour tous, publication réservée aux administrateurs
  // ============================================================
  function annonces() {
    return CL.live("announcements").sort(function (a, b) {
      return (b.pin || 0) - (a.pin || 0) || b.updatedAt - a.updatedAt;
    });
  }

  function annRow(a, withActions) {
    return '<div class="box"><h3>' + (a.pin ? "📌 " : "") + esc(a.t) + '</h3><p style="margin:0 0 8px">'
      + esc(a.b) + '</p><div class="mut">' + esc(a.by) + " · " + when(a.updatedAt)
      + (withActions ? ' <button class="sm" data-e="' + a.id + '">Modifier</button> <button class="sm" data-x="'
        + a.id + '">Supprimer</button>' : "") + "</div></div>";
  }

  function drawAnnHome() {
    $("annList").innerHTML = annonces().slice(0, 2).map(function (a) {
      return '<div class="it"><div class="ico" style="--c:#f43f5e">' + (a.pin ? "📌" : "📢")
        + '</div><div class="tx"><b>' + esc(a.t) + "</b><small>" + esc(a.b) + "</small></div><time>"
        + when(a.updatedAt) + "</time></div>";
    }).join("") || '<p class="mut">Aucune annonce.</p>';
  }

  function drawAnnForm() {
    editId = null;
    $("annForm").innerHTML = CL.admin()
      ? '<div class="box"><h3>Publier une annonce</h3><input id="at" placeholder="Titre">'
        + '<textarea id="ab" rows="3" placeholder="Message pour toute l’équipe"></textarea>'
        + '<label class="mut" style="display:block;margin-bottom:8px"><input type="checkbox" id="ap" style="width:auto;margin:0 6px 0 0">📌 Épingler en haut</label>'
        + '<button class="pri" id="apub">Publier</button></div>'
      : '<div class="box mut">🔒 Lecture seule : seuls les administrateurs publient les annonces.</div>';
    if (!CL.admin()) { return; }
    $("apub").onclick = function () {
      var t = $("at").value.trim(), b = $("ab").value.trim();
      if (!t || !b) { return; }
      var it = editId ? S.announcements[editId] : { id: CL.newId(), by: CL.myName() };
      it.t = t; it.b = b; it.pin = $("ap").checked ? 1 : 0;
      CL.put("announcements", it);
      drawAnnForm();
    };
  }

  function drawAnnList() {
    $("al").innerHTML = annonces().map(function (a) { return annRow(a, CL.admin()); }).join("")
      || '<p class="mut">Aucune annonce.</p>';
  }

  $("al").onclick = function (e) {
    var d = e.target.dataset, it;
    if (!CL.admin()) { return; }
    if (d.x && S.announcements[d.x]) { S.announcements[d.x].deleted = true; CL.put("announcements", S.announcements[d.x]); }
    if (d.e && (it = S.announcements[d.e])) {
      editId = it.id;
      $("at").value = it.t; $("ab").value = it.b; $("ap").checked = !!it.pin;
      $("apub").textContent = "Enregistrer les modifications";
      window.scrollTo(0, 0);
    }
  };

  // ============================================================
  // Profil (table profiles) et photo (Storage « avatars »)
  // ============================================================
  function cached(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

  function avatar(path, name, size) {
    var st = 'style="width:' + size + "px;height:" + size + "px;font-size:" + Math.round(size / 2.4) + 'px"';
    if (path) {
      var url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      return '<img class="pav" ' + st + ' src="' + esc(url) + '" alt="">';
    }
    return '<span class="pav" ' + st + ">" + esc((name || "?").charAt(0).toUpperCase()) + "</span>";
  }

  async function squareBlob(file) {
    var bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    var s = Math.min(bmp.width, bmp.height), cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    cv.getContext("2d").drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 256, 256);
    return new Promise(function (res) { cv.toBlob(res, "image/jpeg", 0.8); });
  }

  async function loadProfile() {
    if (!navigator.onLine || !CL.me()) { return; }
    var r = await sb.from("profiles").select("name,pseudo,phone,bio,avatar_path")
      .eq("id", CL.me().id).single();
    if (r.data) {
      localStorage.setItem("at-profile", JSON.stringify(r.data));
      localStorage.setItem("at-name", r.data.pseudo || r.data.name || "");
      if (lastTab === "set") { drawSettings(); }
    }
  }

  function drawSettings() {
    var p = cached("at-profile") || {};
    var admin = CL.admin(), r = rate();
    var perm = "Notification" in window ? Notification.permission : "unsupported";
    $("setBody").innerHTML =
      '<details class="box" open><summary>👤 Mon profil</summary><div style="text-align:center;margin:14px 0">'
      + '<div id="pph">' + avatar(p.avatar_path, p.pseudo || p.name, 96) + "</div>"
      + '<label class="sm" style="display:inline-block;margin-top:10px;cursor:pointer">📷 Ajouter / changer la photo'
      + '<input id="pf" type="file" accept="image/*" hidden></label></div>'
      + '<input id="pn" placeholder="Nom ou pseudo"><input id="pt" type="tel" placeholder="Téléphone (ex. +243 …)">'
      + '<textarea id="pbio" rows="3" maxlength="160" placeholder="Bio (160 caractères maximum)"></textarea>'
      + '<div class="mut" id="pc" style="margin-bottom:8px"></div><button class="pri" id="ps">Enregistrer le profil</button>'
      + '<p class="mut" id="pmsg"></p></details>'
      + '<div class="box"><h3>🎨 Apparence</h3><div class="curbar" style="margin:0"><button class="sm" data-theme="dark">🌙 Sombre</button><button class="sm" data-theme="light">☀️ Éclairé</button></div></div>'
      + '<div class="box"><h3>💱 Taux du jour</h3><p class="mut">Combien de FC vaut 1 $ aujourd’hui.'
      + (admin ? "" : " Seul un administrateur peut le modifier.") + "</p>"
      + '<div style="display:flex;gap:8px;align-items:center"><span style="white-space:nowrap">1 $ =</span>'
      + '<input id="rin" type="number" min="0" step="any" value="' + (r || "") + '" style="margin:0"'
      + (admin ? "" : " disabled") + "><span>FC</span></div>"
      + (admin ? '<button class="pri" id="rs" style="margin-top:10px">Enregistrer le taux</button>' : "") + "</div>"
      + '<div class="box"><h3>🔔 Notifications</h3><p class="mut">Alertes dans la barre du téléphone quand un collègue ajoute une annonce, un message, etc.</p>'
      + '<button class="sm" id="pn2">' + (perm === "granted" ? "✓ Activées" : perm === "denied" ? "Refusées dans le navigateur" : "Activer") + "</button></div>"
      + '<p class="mut" style="text-align:center">closet v3.2</p>';
    $("pn").value = p.pseudo || p.name || ""; $("pt").value = p.phone || ""; $("pbio").value = p.bio || "";
    function count() { $("pc").textContent = $("pbio").value.length + " / 160"; }
    count(); $("pbio").oninput = count;
    $("pf").onchange = async function (e) {
      if (!e.target.files[0]) { return; }
      pendingPhoto = await squareBlob(e.target.files[0]);
      $("pph").innerHTML = '<img class="pav" style="width:96px;height:96px" src="' + URL.createObjectURL(pendingPhoto) + '" alt="">';
    };
    $("ps").onclick = saveProfile;
    if (admin) { $("rs").onclick = saveRate; }
    $("pn2").onclick = function () {
      if ("Notification" in window) { Notification.requestPermission().then(drawSettings); }
    };
  }

  async function saveProfile() {
    var msg = $("pmsg");
    if (!navigator.onLine) { msg.textContent = "Connexion requise pour enregistrer le profil."; return; }
    var uid = CL.me().id, fields = {
      pseudo: $("pn").value.trim(), phone: $("pt").value.trim(), bio: $("pbio").value.trim()
    };
    if (pendingPhoto) {
      var path = uid + "/" + Date.now() + ".jpg";
      var up = await sb.storage.from("avatars").upload(path, pendingPhoto, { contentType: "image/jpeg" });
      if (up.error) { msg.textContent = "Photo non envoyée : " + up.error.message; return; }
      fields.avatar_path = path; pendingPhoto = null;
    }
    var r = await sb.from("profiles").update(fields).eq("id", uid);
    msg.textContent = r.error ? "Erreur : " + r.error.message : "✓ Profil enregistré";
    if (!r.error) { await loadProfile(); }
  }

  function saveRate() {
    var v = parseFloat($("rin").value);
    if (!(v > 0)) { return; }
    var it = S.settings.rate || { id: "rate" };
    it.value = v; it.by = CL.myName(); it.deleted = false;
    CL.put("settings", it);
  }

  // ============================================================
  // Équipe
  // ============================================================
  async function drawTeam() {
    var list = cached("at-team") || [];
    if (navigator.onLine) {
      var r = await sb.from("profiles").select("id,name,pseudo,phone,bio,avatar_path,role");
      if (r.data) { list = r.data; localStorage.setItem("at-team", JSON.stringify(list)); }
    }
    $("teamList").innerHTML = list.map(function (m) {
      var n = m.pseudo || m.name || "Sans nom";
      return '<div class="box" style="display:flex;gap:12px;align-items:center"><span class="clk" data-user="' + esc(m.id) + '">' + avatar(m.avatar_path, n, 52) + "</span>"
        + '<div style="min-width:0"><b class="clk" data-user="' + esc(m.id) + '">' + esc(n) + '</b><span class="role">' + (m.role === "admin" ? "Admin" : "Technicien")
        + '</span><div class="mut">' + (m.phone ? '<a href="tel:' + esc(m.phone) + '">' + esc(m.phone) + "</a>" : "Téléphone non renseigné")
        + '</div><div class="mut">' + esc(m.bio || "") + "</div></div></div>";
    }).join("") || '<p class="mut">Aucun membre à afficher.</p>';
  }

  // ============================================================
  // Services (toutes les sections) et navigation
  // ============================================================
  function drawServices() {
    var T = [["dep", "💶", "Dépenses", "#ef4444", 1], ["ration", "🍽️", "Ration", "#f59e0b", 1], ["pay", "💳", "Paiement", "#10b981", 1],
      ["cmd", "🧾", "Commandes", "#3b82f6"], ["liv", "🚚", "Livraisons", "#22c55e"],
      ["img", "🗂️", "Catalogue", "#a855f7"], ["note", "📝", "Notes", "#14b8a6"], ["mes", "📐", "Mesures", "#0ea5e9"],
      ["chat", "💬", "Chat", "#06b6d4"], ["ann", "📢", "Annonces", "#f43f5e"],
      ["team", "👥", "Équipe", "#8b5cf6"], ["set", "⚙️", "Paramètres", "#94a3b8"]];
      ["devis", "request_quote", "Devis", "#6366f1"]
    $("svcTiles").innerHTML = T.filter(function (t) { return !t[4] || CL.admin(); }).map(function (t) {
      return '<button class="tile" data-go="' + t[0] + '" style="--c:' + t[3] + '"><i>' + t[1] + "</i>" + t[2] + "</button>";
    }).join("");
  }

  // Tout élément portant data-go ouvre la page indiquée.
  document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-go]");

  if (b) {
    if (b.dataset.go === "devis") {
      window.location.href = "page_devis.html";
      return;
    }

    CL.go(b.dataset.go);
    window.scrollTo(0, 0);
  }
  });
  $("pback").onclick = function () { CL.go("home"); };
  $("bBell").onclick = openNotifs;
  $("bSet").onclick = $("bRate").onclick = function () { CL.go("set"); };
  $("annAll").onclick = $("annList").onclick = function () { CL.go("ann"); };

  // ============================================================
  // Affichage : appelé par app.js après chaque render()
  // ============================================================
  CL.onRender = function () {
    var t = CL.tab(), changed = t !== lastTab;
    lastTab = t;
    document.body.dataset.tab = t;
    $("ptitle").textContent = TITLES[t] || "";
    drawBadge();
    drawHeaderAvatar();
    preloadTeam();
    if (t === "home") {
      var n = CL.myName();
      $("hi").textContent = "Bonjour" + (n && n !== "Anonyme" ? " " + n : "") + " 👋";
      $("rl").textContent = CL.admin() ? "Administrateur" : "Technicien";
      $("bRate").innerHTML = rate() ? "💱 Taux du jour : <b>1 $ = " + rate().toLocaleString("fr-FR") + " FC</b>" : "💱 Définir le taux du jour";
      $("stats").innerHTML = cardsHtml();
      $("act").innerHTML = recent(false, 5).map(function (e) { return itemRow(e); }).join("")
        || '<p class="mut">Aucune activité pour l’instant.</p>';
      drawAnnHome();
      $("oth").innerHTML = '<button class="tile" data-go="ann" style="--c:#f43f5e"><i>📢</i>Annonces</button>'
        + '<button class="tile" data-go="team" style="--c:#8b5cf6"><i>👥</i>Équipe</button>'
        + '<button class="tile" data-go="mes" style="--c:#0ea5e9"><i>📐</i>Mesures</button>';
    }
    if (t === "ann") { if (changed) { drawAnnForm(); } drawAnnList(); }
    if (changed && t === "set") { drawSettings(); loadProfile(); markTheme(); }
    if (changed && t === "team") { drawTeam(); }
    if (changed && t === "svc") { drawServices(); }
  };

  CL.trend = trend;
  CL.monthOf = monthOf;

  // ============================================================
  // Mode sombre / éclairé
  // ============================================================
  function markTheme() {
    var cur = document.documentElement.dataset.theme || "dark";
    [].forEach.call(document.querySelectorAll("button[data-theme]"), function (b) {
      b.className = b.dataset.theme === cur ? "sm act" : "sm";
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-theme]");
    if (!b) { return; }
    document.documentElement.dataset.theme = b.dataset.theme;
    localStorage.setItem("at-theme", b.dataset.theme);
    document.querySelector('meta[name="theme-color"]').content = b.dataset.theme === "light" ? "#eef2f9" : "#000000";
    markTheme();
  });

  // ============================================================
  // Photo de profil dans l'en-tête, profils cliquables (équipe et chat)
  // ============================================================
  var teamLoaded = false;

  function drawHeaderAvatar() {
    var p = cached("at-profile") || {};
    $("hav").innerHTML = avatar(p.avatar_path, p.pseudo || p.name || CL.myName(), 42);
  }
  $("hav").onclick = function () { CL.go("set"); };

  function member(uid, name) {
    var L = cached("at-team") || [];
    return L.filter(function (m) { return m.id === uid; })[0]
      || L.filter(function (m) { return (m.pseudo || m.name) === name; })[0] || null;
  }

  // Charge une fois la liste de l'équipe (photos du chat).
  async function preloadTeam() {
    if (teamLoaded || !CL.me() || !navigator.onLine) { return; }
    teamLoaded = true;
    var r = await sb.from("profiles").select("id,name,pseudo,phone,bio,avatar_path,role");
    if (r.data) {
      localStorage.setItem("at-team", JSON.stringify(r.data));
      if (CL.tab() === "chat") { CL.render(); }
    }
  }

  // En-tête d'un message reçu : photo + nom cliquables.
  // Pour la page Commandes : liste de l'équipe, photos et fiches de profil.
  CL.members = function () { return cached("at-team") || []; };
  CL.avatar = avatar;

  CL.msgHead = function (x) {
    var m = member(x.uid, x.by), n = x.by || "?";
    return '<div class="mhead" data-user="' + esc(x.uid || "") + '" data-uname="' + esc(n) + '">'
      + avatar(m && m.avatar_path, n, 22) + '<span class="mname">' + esc(n) + "</span></div>";
  };

  // Fiche d'un membre.
  function openUser(uid, name) {
    var m = member(uid, name) || { name: name };
    var n = m.pseudo || m.name || name || "Utilisateur";
    $("sheet").innerHTML = '<h2>Profil<button class="sm" id="xu">Fermer</button></h2><div style="text-align:center">'
      + avatar(m.avatar_path, n, 96) + '<h3 style="margin:10px 0 4px">' + esc(n) + '</h3><span class="role" style="margin:0">'
      + (m.role === "admin" ? "Administrateur" : "Technicien") + "</span></div>"
      + '<div class="box" style="margin-top:14px"><div class="row"><span>📞 Téléphone</span><span>'
      + (m.phone ? '<a href="tel:' + esc(m.phone) + '">' + esc(m.phone) + "</a>" : "Non renseigné")
      + '</span></div><div class="row"><span>📝 Bio</span><span style="text-align:right">' + esc(m.bio || "—") + "</span></div></div>";
    $("sheet").style.display = $("shade").style.display = "block";
    $("xu").onclick = $("shade").onclick = function () { $("sheet").style.display = $("shade").style.display = "none"; };
  }
  document.addEventListener("click", function (e) {
    var u = e.target.closest("[data-user]");
    if (!u || document.body.dataset.sel === "1") { return; }
    openUser(u.dataset.user, u.dataset.uname || u.textContent.trim());
  });

  CL.onRender();
})();
