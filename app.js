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
  var COLS = ["expenses", "deliveries", "notes", "images", "messages"];
  var S = {};
  var sb = supabase.createClient(CFG.url, CFG.key);
  var me = null;
  var isAdmin = false;
  var online = navigator.onLine;
  var tab = "liv";
  var syncing = false;
  var listening = false;
  var STAT = ["Commandée", "En transit", "Livrée", "Problème"];
  var TABS = [
    ["dep", "💶 Dépenses"],
    ["liv", "🚚 Livraisons"],
    ["note", "📝 Notes"],
    ["img", "🖼️ Galerie"],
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
  function esc(s) {
    var d = document.createElement("div");
    d.textContent = s == null ? "" : String(s);
    return d.innerHTML;
  }

  // Formate un montant en euros pour l’écran (ex. 1 234,50 €).
  function eur(n) {
    return (n || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        + " €";
  }

  // Formate un montant pour le PDF (sa police ne gère pas le symbole €).
  function eurp(n) {
    return (n || 0).toFixed(2).replace(".", ",") + " EUR";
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

  // Fusionne une ligne reçue du serveur : la version la plus récente gagne.
  function merge(r) {
    var l = S[r.col];
    if (!l) {
      return false;
    }
    var c = l[r.id];
    if (!c || r.updated_at > c.updatedAt) {
      l[r.id] = r.data;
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
      var p = await sb.from("profiles").select("name,role").eq("id", me.id).single();
      if (p.data) {
        role = p.data.role;
        localStorage.setItem("at-role", role);
        localStorage.setItem("at-name", p.data.name || "");
      }
    }
    if (role !== "admin" && role !== "employe") {
      show(false);
      $("am").textContent = "Compte créé : en attente de validation par un administrateur.";
      return;
    }
    isAdmin = role === "admin";
    show(true);
    if (isAdmin && tab === "liv" && !localStorage.getItem("at-tab")) {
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
  $("d-date").value = $("l-date").value = new Date().toISOString().slice(0, 10);

  // Total de la ligne de dépense en cours de saisie (quantité × prix unitaire).
  function line() {
    return (parseFloat($("d-qty").value) || 0) * (parseFloat($("d-pu").value) || 0);
  }
  ["d-qty", "d-pu"].forEach(function (i) {
    $(i).oninput = function () {
      $("d-line").textContent = eur(line());
    };
  });
  $("d-add").onclick = function () {
    var d = $("d-desc").value.trim();
    if (!d || !line() || !isAdmin) {
      return;
    }
    put("expenses", {
      id: newId(),
      desc: d,
      cat: $("d-cat").value,
      qty: parseFloat($("d-qty").value) || 0,
      pu: parseFloat($("d-pu").value) || 0,
      date: $("d-date").value,
      by: myName()
    });
    $("d-desc").value = "";
    $("d-pu").value = "";
    $("d-qty").value = "1";
    $("d-line").textContent = eur(0);
  };
  $("d-f").onchange = render;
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

  // Réduit une image (900 px max, JPEG) pour qu’elle reste légère à synchroniser.
  function shrink(f) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () {
        var im = new Image();
        im.onload = function () {
          var s = Math.min(1, 900 / Math.max(im.width, im.height));
          var cv = document.createElement("canvas");
          cv.width = Math.round(im.width * s);
          cv.height = Math.round(im.height * s);
          cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
          var q = .7;
          var u = cv.toDataURL("image/jpeg", q);
          while (u.length > 180000 && q > .3) {
            q -= .1;
            u = cv.toDataURL("image/jpeg", q);
          }
          res(u);
        };
        im.onerror = rej;
        im.src = r.result;
      };
      r.onerror = rej;
      r.readAsDataURL(f);
    });
  }
  $("i-file").onchange = async function (e) {
    var fs = [].slice.call(e.target.files);
    for (var i = 0; i < fs.length; i++) {
      try {
        put("images", {
          id: newId(),
          src: await shrink(fs[i]),
          cap: $("i-cap").value.trim(),
          by: myName()
        });
      } catch (x) {
      }
    }
    e.target.value = "";
    $("i-cap").value = "";
  };

  // Envoie le message saisi dans le chat.
  function send() {
    var t = $("c-in").value.trim();
    if (!t) {
      return;
    }
    put("messages", {
      id: newId(), text: t, by: myName(), uid: me.id
    });
    $("c-in").value = "";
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
  // Affichage des écrans
  // ============================================================
  // Redessine tous les écrans à partir des données locales.
  function render() {
    if (!isAdmin && tab === "dep") {
      tab = "liv";
    }
    TABS.forEach(function (t) {
      $("p-" + t[0]).classList.toggle("hide", t[0] !== tab);
    });
    [].forEach.call($("nav").children, function (b) {
      b.className = b.dataset.t === tab ? "act" : "";
      b.style.display = (b.dataset.t === "dep" && !isAdmin) ? "none" : "";
    });
    $("who").textContent = myName() + (isAdmin ? " · admin" : "");
    status();
    var all = live("expenses");
    var f = $("d-f").value;
    var tot = 0;
    var by = {};
    all.forEach(function (x) {
      var t = x.qty * x.pu;
      tot += t;
      by[x.cat] = (by[x.cat] || 0) + t;
    });
    var h = '<div><b>' + eur(tot) + '</b><span>Total général</span></div>';
    Object.keys(by).forEach(function (k) {
      h += '<div><b>' + eur(by[k]) + '</b><span>' + esc(k) + '</span></div>';
    });
    $("tot").innerHTML = h;
    var sh = all.filter(function (x) {
      return !f || x.cat === f;
    }).sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt;
    });
    var sub = sh.reduce(function (s, x) {
      return s + x.qty * x.pu;
    }, 0);
    $("d-list").innerHTML = sh.length ? sh.map(function (x) {
      return '<div class="row"><div><b>'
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
          + '</div></div><div style="text-align:right"><b>'
          + eur(x.qty * x.pu)
          + '</b><br><button data-del="expenses|'
          + x.id
          + '">✕</button></div></div>';
    }).join("")
        + (f ? '<div class="row"><b>Sous-total</b><b>' + eur(sub) + '</b></div>' : "")
      : '<span class="mut">Aucune dépense.</span>';
    var ds = live("deliveries").sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "") || b.updatedAt - a.updatedAt;
    });
    $("l-list").innerHTML = ds.length ? '<div style="overflow-x:auto"><table><thead><tr>'
          + '<th>Date</th><th>Fournisseur</th><th>Article</th><th>Qté</th>'
          + '<th>Chantier</th><th>Statut</th><th>Remarque</th><th></th>'
          + '</tr></thead><tbody>'
        + ds.map(function (x) {
      return '<tr><td>'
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
      return '<div class="card"><b>'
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
      return '<div class="card" style="padding:6px"><img src="'
          + esc(x.src)
          + '" alt="'
          + esc(x.cap)
          + '"><div class="mut" style="margin-top:4px">'
          + esc(x.cap)
          + pend(x)
          + '<br>'
          + esc(x.by)
          + ' <button data-del="images|'
          + x.id
          + '">✕</button></div></div>';
    }).join("") : '<p class="mut">Aucune image.</p>';
    var ms = live("messages").sort(function (a, b) {
      return a.updatedAt - b.updatedAt;
    }).slice(-150);
    var cl = $("c-list");
    var nw = cl.dataset.n !== String(ms.length);
    cl.innerHTML = ms.map(function (x) {
      return '<div class="msg'
          + (me && x.uid === me.id ? " me" : "")
          + '"><small>'
          + esc(x.by)
          + ' · '
          + new Date(x.updatedAt).toLocaleTimeString(
            "fr-FR",
            { hour: "2-digit", minute: "2-digit" }
          )
          + pend(x)
          + '</small>'
          + esc(x.text)
          + '</div>';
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
  start();
})();
