/**
 * closet – application de gestion d’équipe (dépenses, livraisons, notes, galerie, chat).
 * Fonctionne hors ligne (stockage local) et se synchronise avec Supabase.
 * Données : table « items » (col, id, data, updated_at). Rôles : profiles.role.
 */
(function () {
  "use strict";

  // ============================================================
  // Configuration et état de l’application
  // ============================================================
  var $ = function (i) {
    return document.getElementById(i);
  };
  var COLS = ["expenses", "deliveries", "notes", "images", "messages", "announcements", "settings", "orders", "payments", "measures", "ordercosts"];
  var S = {};
  var sb = supabase.createClient(CFG.url, CFG.key);
  var me = null;
  var isAdmin = false;
  var online = navigator.onLine;
  var tab = "home";
  var syncing = false;
  var listening = false;
  var STAT = ["Commandée", "En transit", "Livrée", "Problème"];
  var TABS = [
    ["home", "🏠"],
    ["cnew", "➕"],
    ["svc", "Services"],
    ["ann", "📢"],
    ["team", "👥"],
    ["set", "⚙️"],
    ["cmd", "🧾"],
    ["pay", "💳"],
    ["mes", "📐"],
    ["cdet", "🧾"],
    ["dep", "💶 Dépenses"],
    ["ration", "🍽️ Ration"],
    ["liv", "🚚 Livraisons"],
    ["note", "📝 Notes"],
    ["img", "🗂️ Catalogue"],
    ["chat", "💬 Chat"]
  ];
  COLS.forEach(function (c) {
    S[c] = {};
  });
  try {
    var o = JSON.parse(localStorage.getItem("at1") || "{}");
    COLS.forEach(function (c) {
      if (o[c]) {
        S[c] = o[c];
      }
    });
  } catch (e) {
    // erreur ignorée volontairement (stockage ou réseau indisponible)
  }

  // ============================================================
  // Stockage local et fonctions utilitaires
  // ============================================================
  // Enregistre toutes les données dans le navigateur (mode hors ligne).
  function save() {
    try {
      localStorage.setItem("at1", JSON.stringify(S));
    } catch (e) {
      // erreur ignorée volontairement (stockage ou réseau indisponible)
    }
  }

  // Neutralise les caractères HTML : affiche du texte saisi en toute sécurité.
  // Texte sûr à insérer dans du HTML ou dans un attribut (guillemets compris).
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ============================================================
  // Devises : FC (dépenses, ration) et $ (catalogue, commandes)
  // Le taux du jour est enregistré par un administrateur (Paramètres).
  // ============================================================
  var viewCur = "fc";   // devise d’affichage de la section en cours de dessin
  var flipped = {};     // lignes converties une à une (touche sur le montant)
  var VIEW = { dep: "fc", ration: "fc", img: "usd" };
  try {
    Object.assign(VIEW, JSON.parse(localStorage.getItem("at-cur")) || {});
  } catch (e) {
    // réglages d’affichage par défaut
  }

  // Lignes sélectionnées (voir actions.js) : { "collection|id": true }
  var SEL = {};
  function selAttr(c, id) {
    return ' data-sel="' + c + "|" + id + '"';
  }
  function selCls(c, id) {
    return SEL[c + "|" + id] ? " sel" : "";
  }
  function selAll(c, id) {
    return (SEL[c + "|" + id] ? ' class="sel"' : "") + selAttr(c, id);
  }

  // Taux du jour : combien de FC valent 1 $ (0 si non défini).
  function rateNow() {
    var r = S.settings && S.settings.rate;
    return r && !r.deleted ? Number(r.value) || 0 : 0;
  }

  function fmtFc(n) {
    return Math.round(n || 0).toLocaleString("fr-FR") + " FC";
  }

  function usdFmt(n) {
    return "$ " + (n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  }

  // Montant calculé en FC, affiché dans la devise choisie pour la section.
  function eur(n) {
    return viewCur === "usd" && rateNow() ? usdFmt(n / rateNow()) : fmtFc(n);
  }

  // Idem pour une ligne : toucher le montant la bascule FC ↔ $.
  function eurRow(n, id) {
    var c = flipped[id] ? (viewCur === "usd" ? "fc" : "usd") : viewCur;
    return c === "usd" && rateNow() ? usdFmt(n / rateNow()) : fmtFc(n);
  }

  // Prix du catalogue (saisi en $) : affichable en FC.
  function priceFmt(n, id) {
    var c = flipped["p" + id] ? (VIEW.img === "usd" ? "fc" : "usd") : VIEW.img;
    return c === "fc" && rateNow() ? fmtFc(n * rateNow()) : usdFmt(n);
  }

  // « 1 250 000 FC ≈ $ 446 » sous les champs de saisie.
  function eurPlus(n) {
    return fmtFc(n) + (rateNow() ? " ≈ " + usdFmt(n / rateNow()) : "");
  }

  // Boutons FC / $ en haut de Dépenses, Ration et Catalogue + message d’aide.
  function drawCurSwitch() {
    [].forEach.call(document.querySelectorAll("[data-cur]"), function (b) {
      var p = b.dataset.cur.split(":");
      b.className = VIEW[p[0]] === p[1] ? "sm act" : "sm";
    });
    var txt = rateNow()
      ? "Touchez un montant pour le convertir ligne par ligne. Taux : 1 $ = " + rateNow().toLocaleString("fr-FR") + " FC"
      : "Taux du jour non défini : un administrateur doit le saisir dans Paramètres.";
    [].forEach.call(document.querySelectorAll(".curhint"), function (el) {
      el.textContent = txt;
    });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-flip],[data-cur]") : null;
    if (!b) {
      return;
    }
    if (b.dataset.flip) {
      flipped[b.dataset.flip] = !flipped[b.dataset.flip];
    }
    if (b.dataset.cur) {
      var p = b.dataset.cur.split(":");
      VIEW[p[0]] = p[1];
      flipped = {};
      localStorage.setItem("at-cur", JSON.stringify(VIEW));
    }
    render();
  });

  // Formate un montant pour le PDF (sa police ne gère pas le symbole €).
  function eurp(n) {
    return Math.round(n || 0) + " FC";
  }

  // Prénom de l’utilisateur connecté.
  function myName() {
    return localStorage.getItem("at-name") || "Anonyme";
  }

  // Identifiant unique pour un nouvel élément.
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // Éléments d’une collection, sans ceux qui ont été supprimés.
  function live(c) {
    return Object.keys(S[c]).map(function (k) {
      return S[c][k];
    }).filter(function (x) {
      return !x.deleted;
    });
  }

  // Pastille ⏳ affichée tant qu’un élément n’est pas envoyé au serveur.
  function pend(x) {
    return x.pending ? ' <span class="pend">⏳</span>' : "";
  }

  // Crée ou modifie un élément : sauvegarde locale, affichage, puis envoi au serveur.
  function put(c, it) {
    it.updatedAt = Date.now();
    it.pending = true;
    S[c][it.id] = it;
    save();
    render();
    sync();
  }

  // Suppression « douce » : l’élément est marqué supprimé pour que tous les appareils le sachent.
  function del(c, id) {
    var it = S[c][id];
    if (it) {
      it.deleted = true;
      put(c, it);
    }
  }

  // ============================================================
  // Synchronisation avec Supabase (hors ligne → en ligne)
  // ============================================================
  // Met à jour le badge Synchronisé / Hors ligne.
  function status() {
    var p = 0;
    var el = $("st");
    COLS.forEach(function (c) {
      for (var k in S[c]) {
        if (S[c][k].pending) {
          p++;
        }
      }
    });
    if (!online) {
      el.className = "st off";
      el.textContent = "Hors ligne" + (p ? " · " + p + " en attente" : "");
    } else {
      el.className = "st on";
      el.textContent = p ? "Synchronisation…" : "Synchronisé";
    }
  }

  // Envoie au serveur tous les éléments créés ou modifiés hors ligne.
  async function sync() {
    status();
    if (!online || !me || syncing) {
      return;
    }
    syncing = true;
    try {
      await uploadPendingImages();
      var rows = [];
      COLS.forEach(function (c) {
        for (var k in S[c]) {
          var x = S[c][k];
          if (x.pending) {
            var d = Object.assign({}, x);
            delete d.pending;
            rows.push({
              col: c, id: k, data: d, updated_at: x.updatedAt
            });
          }
        }
      });
      if (rows.length) {
        var r = await sb.from("items").upsert(rows);
        if (!r.error) {
          rows.forEach(function (w) {
            var l = S[w.col][w.id];
            if (l && l.updatedAt === w.updated_at) {
              delete l.pending;
            }
          });
          save();
        }
      }
    } catch (e) {
      // erreur ignorée volontairement (stockage ou réseau indisponible)
    }
    syncing = false;
    status();
  }

  // Nettoie une ligne reçue du serveur : un compte malveillant ne doit pas pouvoir y glisser du code.
  // Nombres réels, couleurs « #rrggbb », images « data:image » ou simple nom de fichier.
  var NUM_KEYS = ["qty", "pu", "price", "amt", "tr", "ha", "ot", "value", "updatedAt", "ts", "adv"];
  function cleanData(d) {
    if (!d || typeof d !== "object") {
      return null;
    }
    NUM_KEYS.forEach(function (k) {
      if (k in d) { d[k] = Number(d[k]) || 0; }
    });
    if (d.color && !/^#[0-9a-f]{6}$/i.test(d.color)) { d.color = ""; }
    if (d.src && !/^data:image\/(jpeg|png|webp|gif);base64,/.test(d.src)) { delete d.src; }
    if (d.path && !/^[\w\/.-]{1,120}$/.test(d.path)) { delete d.path; }
    ["lines", "list", "exp", "ration"].forEach(function (k) {
      if (Array.isArray(d[k])) { d[k].forEach(cleanData); }
    });
    return d;
  }

  // Fusionne une ligne reçue du serveur : la version la plus récente gagne.
  function merge(r) {
    var l = S[r.col];
    if (!l || !/^[\w-]{1,64}$/.test(String(r.id))) {
      return false;
    }
    var c = l[r.id];
    if (!c || r.updated_at > c.updatedAt) {
      r.data = cleanData(r.data);
      if (!r.data) {
        return false;
      }
      r.data.id = r.id;
      l[r.id] = r.data;
      if (window.CL && CL.onRemote) {
        CL.onRemote(r);
      }
      return true;
    }
    return false;
  }

  // Télécharge les données du serveur et les fusionne avec les données locales.
  async function pull() {
    var r = await sb.from("items").select("*");
    if (r.data) {
      var ch = false;
      r.data.forEach(function (x) {
        if (merge(x)) {
          ch = true;
        }
      });
      if (ch) {
        save();
        render();
      }
    }
  }

  // Reçoit en direct les changements faits par les autres membres (chat, livraisons…).
  function listen() {
    if (listening) {
      return;
    }
    listening = true;
    sb.channel("items").on("postgres_changes", {
      event: "*", schema: "public", table: "items"
    }, function (p) {
      if (p.new && p.new.col && merge(p.new)) {
        save();
        render();
      }
    }).subscribe();
  }

  // ============================================================
  // Authentification et rôles
  // ============================================================
  // Affiche l’application (true) ou l’écran de connexion (false).
  function show(a) {
    $("auth").classList.toggle("hide", a);
    $("app").classList.toggle("hide", !a);
  }

  // Point d’entrée : vérifie la session et le rôle, puis charge et synchronise les données.
  async function start() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) {
      show(false);
      return;
    }
    me = s.user;
    var role = localStorage.getItem("at-role");
    if (online) {
      var p = await sb.from("profiles").select("name,pseudo,role").eq("id", me.id).single();
      if (p.data) {
        role = p.data.role;
        localStorage.setItem("at-role", role);
        localStorage.setItem("at-name", p.data.pseudo || p.data.name || "");
      }
    }
    if (role !== "admin" && role !== "employe") {
      show(false);
      $("am").textContent = "Compte créé : en attente de validation par un administrateur.";
      return;
    }
    isAdmin = role === "admin";
    show(true);
    if (isAdmin && tab === "__aucun__" && !localStorage.getItem("at-tab")) {
      tab = "dep";
    }
    render();
    if (online) {
      await pull();
      listen();
    }
    sync();
  }
  $("li").onclick = async function () {
    var r = await sb.auth.signInWithPassword({
      email: $("em").value.trim(),
      password: $("pw").value
    });
    if (r.error) {
      $("am").textContent = r.error.message;
    } else {
      start();
    }
  };
  $("su").onclick = async function () {
    var r = await sb.auth.signUp({
      email: $("em").value.trim(),
      password: $("pw").value,
      options: { data: { name: $("nm").value.trim() } }
    });
    $("am").textContent = r.error
      ? r.error.message
      : "Compte créé. Confirmez votre e-mail si demandé, "
          + "attendez la validation d’un administrateur, puis connectez-vous.";
  };
  $("lo").onclick = async function () {
    await sb.auth.signOut();
    localStorage.clear();
    location.reload();
  };
  window.addEventListener("online", function () {
    online = true;
    sync();
    pull();
  });
  window.addEventListener("offline", function () {
    online = false;
    status();
  });
  setInterval(function () {
    if (online) {
      sync();
    }
  }, 15000);

  // ============================================================
  // Interface : navigation et formulaires
  // ============================================================
  TABS.forEach(function (t) {
    var b = document.createElement("button");
    b.textContent = t[1];
    b.dataset.t = t[0];
    b.onclick = function () {
      tab = t[0];
      localStorage.setItem("at-tab", "1");
      render();
    };
    $("nav").appendChild(b);
  });
  $("d-date").value = $("l-date").value = $("r-date").value = new Date().toISOString().slice(0, 10);
  $("d-m").value = $("r-m").value = calMonth();

  // ============================================================
  // Saisie de plusieurs produits / dépenses dans une même liste
  // ============================================================
  // pre : « d » (dépenses) ou « r » (ration). Une ligne = description, quantité, prix unitaire en FC.
  function initLines(pre, getCat) {
    var box = $(pre + "-lines");

    function val(row, cls) {
      return row.querySelector(cls).value;
    }

    function lineTotal(row) {
      return (parseFloat(val(row, ".l-qty")) || 0) * (parseFloat(val(row, ".l-pu")) || 0);
    }

    function refresh() {
      var sum = 0;
      [].forEach.call(box.children, function (row) {
        var t = lineTotal(row);
        sum += t;
        row.querySelector(".l-tot").textContent = t ? "= " + fmtFc(t) : "";
      });
      $(pre + "-line").textContent = eurPlus(sum);
    }

    function addRow() {
      var row = document.createElement("div");
      row.className = "lrow";
      row.innerHTML = '<input class="l-desc" placeholder="Produit ou dépense">'
        + '<input class="l-qty" type="number" min="0" step="any" value="1" aria-label="Quantité">'
        + '<input class="l-pu" type="number" min="0" step="any" placeholder="Prix unitaire (FC)" aria-label="Prix unitaire">'
        + '<button class="sm l-del" type="button" aria-label="Retirer la ligne">✕</button>'
        + '<div class="l-tot mut"></div>';
      box.appendChild(row);
      return row;
    }

    box.addEventListener("input", refresh);
    box.addEventListener("click", function (e) {
      var del = e.target.closest(".l-del");
      if (!del) {
        return;
      }
      box.removeChild(del.closest(".lrow"));
      if (!box.children.length) {
        addRow();
      }
      refresh();
    });
    // « Entrée » dans le prix unitaire ouvre directement la ligne suivante.
    box.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.classList.contains("l-pu")) {
        e.preventDefault();
        $(pre + "-more").click();
      }
    });
    $(pre + "-more").onclick = function () {
      addRow().querySelector(".l-desc").focus();
    };

    // Enregistre toutes les lignes complètes ; celles qui restent incomplètes sont conservées.
    $(pre + "-add").onclick = function () {
      if (!isAdmin) {
        return;
      }
      [].slice.call(box.children).forEach(function (row) {
        var desc = val(row, ".l-desc").trim();
        if (!desc || !lineTotal(row)) {
          return;
        }
        put("expenses", {
          id: newId(),
          desc: desc,
          cat: getCat(),
          qty: parseFloat(val(row, ".l-qty")) || 0,
          pu: parseFloat(val(row, ".l-pu")) || 0,
          date: $(pre + "-date").value,
          by: myName()
        });
        box.removeChild(row);
      });
      if (!box.children.length) {
        addRow();
      }
      refresh();
    };

    addRow();
    refresh();
  }

  initLines("d", function () {
    return $("d-cat").value;
  });
  initLines("r", function () {
    return RATION;
  });

  $("d-f").onchange = render;
  $("d-m").onchange = $("r-m").onchange = render;
  $("l-add").onclick = function () {
    var it = $("l-item").value.trim();
    if (!it) {
      return;
    }
    put("deliveries", {
      id: newId(),
      date: $("l-date").value,
      sup: $("l-sup").value.trim(),
      item: it,
      qty: parseFloat($("l-qty").value) || 0,
      site: $("l-site").value.trim(),
      note: $("l-note").value.trim(),
      status: STAT[0],
      by: myName()
    });
    ["l-sup", "l-item", "l-site", "l-note"].forEach(function (i) {
      $(i).value = "";
    });
    $("l-qty").value = "1";
  };
  $("n-add").onclick = function () {
    var t = $("n-t").value.trim();
    var b = $("n-b").value.trim();
    if (!t && !b) {
      return;
    }
    put("notes", {
      id: newId(), title: t || "Sans titre", body: b, by: myName()
    });
    $("n-t").value = $("n-b").value = "";
  };

  // ============================================================
  // Catalogue : compression d’image dans le navigateur + Supabase Storage
  // ============================================================
  var BUCKET = "catalogue";     // bucket Supabase (voir migration-v2.2.sql)
  var RATION = "Ration";        // catégorie de dépense de la page Ration
  var MAX_SIDE = 1280;          // taille maximale du grand côté (px)
  var TARGET_BYTES = 150000;    // poids visé après compression
  var catalogImage = null;      // image compressée, en attente d’enregistrement

  // Poids lisible : 3,2 Mo ou 140 Ko.
  function formatSize(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " Mo" : Math.round(n / 1024) + " Ko";
  }

  // Charge une image en respectant son orientation (photos de téléphone).
  function loadBitmap(file) {
    var viaImage = function () {
      return new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () {
          res(im);
        };
        im.onerror = rej;
        im.src = URL.createObjectURL(file);
      });
    };
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(viaImage);
    }
    return viaImage();
  }

  function canvasToBlob(cv, type, q) {
    return new Promise(function (res) {
      cv.toBlob(res, type, q);
    });
  }

  function blobToDataUrl(b) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () {
        res(r.result);
      };
      r.onerror = rej;
      r.readAsDataURL(b);
    });
  }

  // Réduit l’image (WebP si le navigateur le permet, sinon JPEG) jusqu’à ~150 Ko :
  // qualité décroissante, puis dimensions réduites de 25 % si c’est encore trop lourd.
  async function shrink(file) {
    if (!file || !/^image\//.test(file.type) || file.size > 15 * 1024 * 1024) {
      throw new Error("image invalide (type ou taille)");
    }
    var bmp = await loadBitmap(file);
    var side = MAX_SIDE;
    var best = null;
    for (var round = 0; round < 4; round++) {
      var s = Math.min(1, side / Math.max(bmp.width, bmp.height));
      var cv = document.createElement("canvas");
      cv.width = Math.round(bmp.width * s);
      cv.height = Math.round(bmp.height * s);
      cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
      for (var qi = 8; qi >= 4; qi--) {
        var type = "image/webp";
        var blob = await canvasToBlob(cv, type, qi / 10);
        if (!blob || blob.type !== type) {
          type = "image/jpeg";
          blob = await canvasToBlob(cv, type, qi / 10);
        }
        best = blob;
        if (blob.size <= TARGET_BYTES) {
          return { src: await blobToDataUrl(blob), bytes: blob.size, original: file.size };
        }
      }
      side = Math.round(side * 0.75);
    }
    return { src: await blobToDataUrl(best), bytes: best.size, original: file.size };
  }

  // Envoie vers Supabase Storage les images en attente, puis retire leur copie locale lourde.
  // Si l’envoi échoue, l’image reste dans la base (ancien fonctionnement) : rien n’est perdu.
  async function uploadPendingImages() {
    var cols = ["images", "measures", "messages"];   // catalogue, mesures annotées, photos du chat
    for (var ci = 0; ci < cols.length; ci++) {
      for (var k in S[cols[ci]]) {
        var it = S[cols[ci]][k];
        if (!it.pending || !it.src) {
          continue;
        }
        try {
          var blob = await (await fetch(it.src)).blob();
          var path = it.id + (blob.type === "image/webp" ? ".webp" : ".jpg");
          var up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type });
          if (!up.error || /exists|duplicate/i.test(up.error.message || "")) {
            it.path = path;
            delete it.src;
            save();
          }
        } catch (e) {
          // envoi reporté à la prochaine synchronisation
        }
      }
    }
  }

  // Adresse d’affichage d’une image du catalogue (copie locale ou Storage).
  function imageUrl(x) {
    if (x.src) {
      return x.src;
    }
    return x.path ? sb.storage.from(BUCKET).getPublicUrl(x.path).data.publicUrl : "";
  }

  // Choix d’un fichier : compression immédiate et aperçu.
  $("i-file").onchange = async function (e) {
    var f = e.target.files[0];
    if (!f) {
      return;
    }
    $("i-info").textContent = "Compression en cours…";
    try {
      catalogImage = await shrink(f);
      $("i-prev").src = catalogImage.src;
      $("i-prev").style.display = "block";
      $("i-info").textContent = "Image compressée : " + formatSize(catalogImage.original)
        + " → " + formatSize(catalogImage.bytes);
    } catch (x) {
      catalogImage = null;
      $("i-info").textContent = "Image illisible, essayez un autre fichier.";
    }
  };

  // Bouton « Enregistrer » : ajoute la pièce au catalogue.
  $("i-save").onclick = function () {
    var name = $("i-cap").value.trim();
    if (!catalogImage || !name) {
      $("i-info").textContent = "Choisissez une image et saisissez un nom.";
      return;
    }
    put("images", {
      id: newId(),
      src: catalogImage.src,
      cap: name,
      desc: $("i-desc").value.trim(),
      price: parseFloat($("i-price").value) || 0,
      by: myName()
    });
    catalogImage = null;
    $("i-cap").value = $("i-desc").value = $("i-price").value = $("i-file").value = "";
    $("i-prev").style.display = "none";
    $("i-info").textContent = "Pièce enregistrée dans le catalogue.";
  };

  // Envoie le message saisi dans le chat.
  function send() {
    var t = $("c-in").value.trim();
    if (!t) {
      return;
    }
    put("messages", {
      id: newId(), text: t, by: myName(), uid: me.id, ts: Date.now()
    });
    $("c-in").value = "";
  }

  // Envoie une photo dans le chat (réduite, puis envoyée vers le stockage dès que la connexion revient).
  async function sendImage(file) {
    try {
      var img = await shrink(file);
      put("messages", {
        id: newId(), text: $("c-in").value.trim(), src: img.src, by: myName(), uid: me.id, ts: Date.now()
      });
      $("c-in").value = "";
    } catch (e) {
      alert("Choisissez une image (15 Mo maximum).");
    }
  }
  $("c-att").onclick = function () { $("c-file").click(); };
  $("c-file").onchange = function (e) {
    if (e.target.files[0]) { sendImage(e.target.files[0]); }
    e.target.value = "";
  };

  // Toucher une photo du chat l’agrandit (avec un bouton pour l’enregistrer dans le téléphone).
  document.addEventListener("click", function (e) {
    var im = e.target.closest ? e.target.closest("[data-mimg]") : null;
    if (!im || document.body.dataset.sel === "1") {
      return;
    }
    var m = S.messages[im.dataset.mimg];
    if (m && window.CL && CL.showImage) {
      CL.showImage(imageUrl(m), m.text || ("Photo de " + m.by), "closet-" + m.id + ".jpg");
    }
  });

  // « Aujourd’hui », « Hier » ou « mercredi 12 novembre 2026 ».
  function dayLabel(ts) {
    var d = new Date(ts), t = new Date(), y = new Date(Date.now() - 864e5);
    if (d.toDateString() === t.toDateString()) { return "Aujourd’hui"; }
    if (d.toDateString() === y.toDateString()) { return "Hier"; }
    return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  $("c-send").onclick = send;
  $("c-in").onkeydown = function (e) {
    if (e.key === "Enter") {
      send();
    }
  };
  document.addEventListener("click", function (e) {
    var d = e.target.dataset && e.target.dataset.del;
    if (d) {
      var p = d.split("|");
      del(p[0], p[1]);
    }
  });
  document.addEventListener("change", function (e) {
    var s = e.target.dataset && e.target.dataset.st;
    if (s && S.deliveries[s]) {
      var it = S.deliveries[s];
      it.status = e.target.value;
      put("deliveries", it);
    }
  });

  // ============================================================
  // Export PDF
  // ============================================================
  // Construit un PDF (A4 paysage) : titre, tableau et ligne de total.
  function makePdf(title, head, w, rows, foot) {
    var J = window.jspdf;
    if (!J) {
      alert("Bibliothèque PDF indisponible (connexion requise la première fois).");
      return;
    }
    var doc = new J.jsPDF({
      orientation: "landscape", unit: "mm", format: "a4"
    });
    var y = 30;
    var x;
    doc.setFontSize(16);
    doc.text(title, 14, 16);
    doc.setFontSize(9);
    doc.text(
      "Édité le " + new Date().toLocaleDateString("fr-FR") + " par " + myName(),
      14,
      22
    );
    function hd() {
      doc.setFont("helvetica", "bold");
      x = 14;
      head.forEach(function (h, i) {
        doc.text(h, x, y);
        x += w[i];
      });
      doc.line(14, y + 1.5, 283, y + 1.5);
      y += 7;
      doc.setFont("helvetica", "normal");
    }
    hd();
    rows.forEach(function (r) {
      if (y > 195) {
        doc.addPage();
        y = 16;
        hd();
      }
      x = 14;
      r.forEach(function (c, i) {
        doc.text(String(c == null ? "" : c).slice(0, Math.floor(w[i] / 1.9)), x, y);
        x += w[i];
      });
      y += 6;
    });
    if (foot) {
      y += 3;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text(foot, 14, y);
    }
    return doc.output("blob");
  }

  // Déclenche le téléchargement d’un fichier généré dans le navigateur.
  function dl(b, n) {
    if (!b) {
      return;
    }
    var a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = n;
    a.click();
  }
  $("d-pdf").onclick = function () {
    if (!isAdmin) {
      return;
    }
    var f = $("d-f").value;
    var t = 0;
    var rows = live("expenses").filter(function (x) {
      return !f || x.cat === f;
    }).sort(function (a, b) {
      return (a.date || "").localeCompare(b.date || "");
    }).map(function (x) {
      t += x.qty * x.pu;
      return [x.date, x.desc, x.cat, x.qty, eurp(x.pu), eurp(x.qty * x.pu), x.by];
    });
    dl(
      makePdf(
        "Dépenses" + (f ? " – " + f : ""),
        ["Date", "Description", "Catégorie", "Qté", "Prix unit.", "Total", "Saisi par"],
        [25, 85, 50, 20, 30, 30, 29],
        rows,
        "TOTAL : " + eurp(t)
      ),
      "depenses.pdf"
    );
  };
  $("l-pdf").onclick = function () {
    var s = live("deliveries").sort(function (a, b) {
      return (a.date || "").localeCompare(b.date || "");
    });
    dl(makePdf("Livraisons",
      ["Date", "Fournisseur", "Article", "Qté", "Chantier", "Statut", "Remarque"],
      [25, 45, 70, 15, 45, 30, 39],
      s.map(function (x) {
      return [x.date, x.sup, x.item, x.qty, x.site, x.status, x.note];
    }), s.length + " livraison(s)"), "livraisons.pdf");
  };

  // ============================================================
  // Période de travail et bilans (comparaison avec la période précédente)
  // Par défaut : le mois calendaire. Un admin peut choisir une date de début et une date de fin
  // (réglage partagé « period »). Une période est repérée par une clé :
  //   « 2026-11 » (mois calendaire)  ou  « 2026-10-25..2026-11-24 » (période choisie).
  // ============================================================
  var MONTHS_BACK = 6; // nombre de périodes affichées dans l’historique

  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseIso(s) { return new Date(s + "T12:00:00"); }
  function addDays(s, n) {
    var d = parseIso(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  function daysBetween(a, b) { return Math.round((parseIso(b) - parseIso(a)) / 864e5); }

  // Période choisie par l’admin : { start, end } ou null (mois calendaire).
  function workPeriod() {
    var p = S.settings && S.settings.period;
    return p && !p.deleted && p.start && p.end && p.start <= p.end ? p : null;
  }

  // Mois calendaire en cours, au format « 2026-11 ».
  function calMonth() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }

  // Clé de la période en cours (période choisie, sinon mois calendaire).
  function thisMonth() {
    var p = workPeriod();
    return p ? p.start + ".." + p.end : calMonth();
  }

  // Période précédente (delta -1) ou suivante (+1), de même durée pour une période choisie.
  function monthShift(key, delta) {
    if (key.indexOf("..") > -1) {
      var a = key.split(".."), len = daysBetween(a[0], a[1]) + 1;
      return addDays(a[0], delta * len) + ".." + addDays(a[1], delta * len);
    }
    var d = new Date(key + "-15T12:00:00");
    d.setMonth(d.getMonth() + delta);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }

  function monthLabel(key) {
    if (key.indexOf("..") > -1) {
      var a = key.split("..");
      var f = function (s) { return parseIso(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }); };
      return f(a[0]) + " → " + f(a[1]);
    }
    return new Date(key + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  }

  // Une date appartient-elle à la période (clé) ?
  function inKey(date, key) {
    var d = String(date || "").slice(0, 10);
    if (!d) { return false; }
    if (key.indexOf("..") > -1) {
      var a = key.split("..");
      return d >= a[0] && d <= a[1];
    }
    return d.slice(0, 7) === key;
  }

  // Période affichée par un sélecteur de mois : la période choisie l’emporte sur le sélecteur.
  function viewKey(pickerId) {
    return workPeriod() ? thisMonth() : ($(pickerId).value || thisMonth());
  }

  // Total des dépenses d’une période (option : une seule catégorie).
  function monthTotal(list, key, cat) {
    return list.reduce(function (s, x) {
      var ok = inKey(x.date, key) && (!cat || x.cat === cat);
      return s + (ok ? x.qty * x.pu : 0);
    }, 0);
  }

  // Évolution « ↗ +120 FC (+12,5 %) » : rouge si ça augmente, vert si ça baisse.
  function trend(cur, prev) {
    var diff = cur - prev;
    if (Math.abs(diff) < 0.005) {
      return '<span class="mut">= stable</span>';
    }
    var pct = prev > 0
      ? " (" + (diff > 0 ? "+" : "") + (diff / prev * 100).toFixed(1).replace(".", ",") + " %)"
      : "";
    return '<span class="' + (diff > 0 ? "up" : "down") + '">'
      + (diff > 0 ? "↗ +" : "↘ ") + eur(diff) + pct + "</span>";
  }

  // Bilan d’une période : total, comparaison, détail par catégorie et historique.
  function monthlyHtml(list, key) {
    var prev = monthShift(key, -1);
    var cur = monthTotal(list, key);
    var before = monthTotal(list, prev);
    var h = '<div class="tot"><div><b>' + eur(cur) + "</b><span>" + monthLabel(key) + "</span></div>"
      + "<div><b>" + eur(before) + "</b><span>" + monthLabel(prev) + "</span></div></div>"
      + "<p>" + trend(cur, before) + ' <span class="mut">vs période précédente</span></p>';
    var cats = {};
    list.forEach(function (x) {
      if (inKey(x.date, key) || inKey(x.date, prev)) {
        cats[x.cat] = 1;
      }
    });
    Object.keys(cats).forEach(function (c) {
      h += '<div class="row"><span>' + esc(c) + "</span><span>" + eur(monthTotal(list, key, c)) + " "
        + trend(monthTotal(list, key, c), monthTotal(list, prev, c)) + "</span></div>";
    });
    h += '<p class="mut" style="margin-top:10px">Dernières périodes</p>';
    for (var i = 0; i < MONTHS_BACK; i++) {
      var m = monthShift(key, -i);
      var t = monthTotal(list, m);
      h += '<div class="row"><span>' + monthLabel(m) + "</span><span>" + eur(t) + " "
        + trend(t, monthTotal(list, monthShift(m, -1))) + "</span></div>";
    }
    return h;
  }

  // ============================================================
  // Affichage des écrans
  // ============================================================
  // Redessine tous les écrans à partir des données locales.
  function render() {
    if (!isAdmin && (tab === "dep" || tab === "ration" || tab === "pay")) {
      tab = "home";
    }
    TABS.forEach(function (t) {
      $("p-" + t[0]).classList.toggle("hide", t[0] !== tab);
    });
    [].forEach.call($("nav").children, function (b) {
      b.className = b.dataset.t === tab ? "act" : "";
      var adminOnly = b.dataset.t === "dep" || b.dataset.t === "ration";
      b.style.display = (adminOnly && !isAdmin) ? "none" : "";
    });
    $("who").textContent = myName() + (isAdmin ? " · admin" : "");
    if (window.CL && CL.onRender) {
      CL.onRender();
    }
    status();
    drawCurSwitch();
    $("d-m").style.display = $("r-m").style.display = workPeriod() ? "none" : "";
    var all = live("expenses");
    var f = $("d-f").value;
    var tot = 0;
    var by = {};
    all.forEach(function (x) {
      var t = x.qty * x.pu;
      tot += t;
      by[x.cat] = (by[x.cat] || 0) + t;
    });
    viewCur = VIEW.dep;
    var h = '<div><b>' + eur(tot) + '</b><span>Total général</span></div>';
    Object.keys(by).forEach(function (k) {
      h += '<div><b>' + eur(by[k]) + '</b><span>' + esc(k) + '</span></div>';
    });
    $("tot").innerHTML = h;
    $("d-mo").innerHTML = monthlyHtml(all, viewKey("d-m"));
    viewCur = VIEW.ration;
    var rationList = all.filter(function (x) {
      return x.cat === RATION;
    });
    $("r-mo").innerHTML = monthlyHtml(rationList, viewKey("r-m"));
    $("r-list").innerHTML = rationList.length ? rationList.sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "");
    }).map(function (x) {
      return '<div class="row' + selCls("expenses", x.id) + '"' + selAttr("expenses", x.id)
        + '><div><b>' + esc(x.desc) + "</b>" + pend(x)
        + '<div class="mut">' + esc(x.date) + " · " + x.qty + " × " + eur(x.pu) + " · " + esc(x.by) + "</div></div>"
        + '<div style="text-align:right"><button class="amt" data-flip="' + x.id + '">'
        + eurRow(x.qty * x.pu, x.id) + '</button><br><button data-del="expenses|'
        + x.id + '">✕</button></div></div>';
    }).join("") : '<span class="mut">Aucune dépense de ration.</span>';
    viewCur = VIEW.dep;
    var sh = all.filter(function (x) {
      return !f || x.cat === f;
    }).sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt;
    });
    var sub = sh.reduce(function (s, x) {
      return s + x.qty * x.pu;
    }, 0);
    $("d-list").innerHTML = sh.length ? sh.map(function (x) {
      return '<div class="row' + selCls("expenses", x.id) + '"' + selAttr("expenses", x.id) + '><div><b>'
          + esc(x.desc)
          + '</b>'
          + pend(x)
          + '<div class="mut">'
          + esc(x.cat)
          + ' · '
          + esc(x.date)
          + ' · '
          + x.qty
          + ' × '
          + eur(x.pu)
          + ' · '
          + esc(x.by)
          + '</div></div><div style="text-align:right"><button class="amt" data-flip="' + x.id + '">'
          + eurRow(x.qty * x.pu, x.id)
          + '</button><br><button data-del="expenses|'
          + x.id
          + '">✕</button></div></div>';
    }).join("")
        + (f ? '<div class="row"><b>Sous-total</b><b>' + eur(sub) + '</b></div>' : "")
      : '<span class="mut">Aucune dépense.</span>';
    viewCur = "fc";
    var ds = live("deliveries").sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt;
    });
    $("l-list").innerHTML = ds.length ? '<div style="overflow-x:auto"><table><thead><tr>'
          + '<th>Date</th><th>Fournisseur</th><th>Article</th><th>Qté</th>'
          + '<th>Chantier</th><th>Statut</th><th>Remarque</th><th></th>'
          + '</tr></thead><tbody>'
        + ds.map(function (x) {
      return '<tr' + selAll("deliveries", x.id) + '><td>'
          + esc(x.date)
          + '</td><td>'
          + esc(x.sup)
          + '</td><td>'
          + esc(x.item)
          + pend(x)
          + '</td><td>'
          + x.qty
          + '</td><td>'
          + esc(x.site)
          + '</td><td><select data-st="'
          + x.id
          + '">'
          + STAT.map(function (s) {
        return '<option' + (s === x.status ? ' selected' : '') + '>' + s + '</option>';
      }).join('')
          + '</select></td><td>' + esc(x.note)
          + '</td><td><button data-del="deliveries|' + x.id + '">✕</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<span class="mut">Aucune livraison.</span>';
    var ns = live("notes").sort(function (a, b) {
      return b.updatedAt - a.updatedAt;
    });
    $("n-list").innerHTML = ns.length ? ns.map(function (x) {
      return '<div class="card' + selCls("notes", x.id) + '"' + selAttr("notes", x.id) + '><b>'
          + esc(x.title)
          + '</b>'
          + pend(x)
          + '<div style="white-space:pre-wrap;margin:6px 0">'
          + esc(x.body)
          + '</div><div class="mut">'
          + esc(x.by)
          + ' · '
          + new Date(x.updatedAt).toLocaleString("fr-FR")
          + ' <button data-del="notes|'
          + x.id
          + '">Supprimer</button></div></div>';
    }).join("") : '<p class="mut">Aucune note.</p>';
    var is = live("images").sort(function (a, b) {
      return b.updatedAt - a.updatedAt;
    });
    $("i-list").innerHTML = is.length ? is.map(function (x) {
      return '<div class="card' + selCls("images", x.id) + '" style="padding:6px"' + selAttr("images", x.id)
        + '><img src="' + esc(imageUrl(x))
        + '" alt="' + esc(x.cap) + '" loading="lazy">'
        + '<div style="margin-top:6px"><b>' + esc(x.cap) + "</b>" + pend(x)
        + (x.price ? '<div><button class="amt" data-flip="p' + x.id + '"><b>' + priceFmt(x.price, x.id) + "</b></button></div>" : "")
        + (x.desc ? '<div class="mut">' + esc(x.desc) + "</div>" : "")
        + '<div class="mut">' + esc(x.by) + ' <button data-del="images|' + x.id + '">✕</button></div></div></div>';
    }).join("") : '<p class="mut">Aucune pièce dans le catalogue.</p>';
    var ms = live("messages").sort(function (a, b) {
      return (a.ts || a.updatedAt) - (b.ts || b.updatedAt);
    }).slice(-150);
    var cl = $("c-list");
    var nw = cl.dataset.n !== String(ms.length);
    var lastDay = "";
    cl.innerHTML = ms.map(function (x) {
      var t0 = x.ts || x.updatedAt, mine = me && x.uid === me.id, sep = "";
      if (new Date(t0).toDateString() !== lastDay) {
        lastDay = new Date(t0).toDateString();
        sep = '<div class="cday">' + dayLabel(t0) + "</div>";
      }
      var head = mine ? "" : (window.CL && CL.msgHead ? CL.msgHead(x) : '<div class="mhead"><span class="mname">' + esc(x.by) + "</span></div>");
      var time = new Date(t0).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      var photo = (x.src || x.path)
        ? '<img class="mimg" data-mimg="' + esc(x.id) + '" loading="lazy" alt="Photo" src="' + esc(imageUrl(x)) + '">' : "";
      return sep + '<div class="mrow' + (mine ? " me" : "") + (SEL["messages|" + x.id] ? " sel" : "")
        + '" data-sel="messages|' + x.id + '"><div class="msg' + (mine ? " me" : "") + '">' + head + photo
        + (x.text ? '<div class="mtxt">' + esc(x.text) + "</div>" : "") + '<small class="mmeta">'
        + (x.edited ? "modifié · " : "") + time + pend(x) + "</small></div></div>";
    }).join("") || '<p class="mut">Aucun message.</p>';
    if (tab === "chat" && nw) {
      window.scrollTo(0, document.body.scrollHeight);
    }
    cl.dataset.n = String(ms.length);
  }

  // ============================================================
  // Démarrage
  // ============================================================
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {
    });
  }
  // ============================================================
  // Navigation : le bouton retour revient à la page précédente
  // ============================================================
  var navStack = [];   // pages visitées avant la page courante

  // Ouvre une page. replace = true : la page courante n’est pas gardée dans l’historique
  // (utile après un enregistrement, pour ne pas revenir au formulaire).
  function go(t, replace) {
    if (t === tab) {
      render();
      return;
    }
    if (t === "home") {
      navStack = [];
    } else if (!replace) {
      navStack.push(tab);
      if (navStack.length > 40) { navStack.shift(); }
    }
    tab = t;
    try { history[replace ? "replaceState" : "pushState"]({ app: 1 }, ""); } catch (e) { /* historique indisponible */ }
    render();
  }

  // Page précédente (appelée par le bouton retour du téléphone).
  function back() {
    tab = navStack.pop() || "home";
    render();
  }

  // Flèche de l’application : même chemin que le bouton retour du téléphone.
  function goBack() {
    if (navStack.length) { history.back(); } else { go("home"); }
  }
  window.addEventListener("popstate", back);
  try { history.replaceState({ app: 1 }, ""); } catch (e) { /* historique indisponible */ }

  // Passerelle pour v3.js (tableau de bord, annonces, profil, équipe).
  window.CL = {
    SEL: SEL, render: render,
    imageUrl: imageUrl,
    pdf: function (title, head, w, rows, foot, name) {
      dl(makePdf(title, head, w, rows, foot), name);
    }, fmtFc: fmtFc, usdFmt: usdFmt, rateNow: rateNow, monthLabel: monthLabel,
    orderEdit: null,
    S: S, sb: sb, put: put, live: live, esc: esc, newId: newId, myName: myName,
    thisMonth: thisMonth, monthShift: monthShift, monthTotal: monthTotal,
    me: function () { return me; },
    admin: function () { return isAdmin; },
    tab: function () { return tab; },
    go: go, back: goBack, inKey: inKey, workPeriod: workPeriod, calMonth: calMonth,
    addDays: addDays, daysBetween: daysBetween, iso: iso, monthName: monthLabel
  };

  start();
})();
