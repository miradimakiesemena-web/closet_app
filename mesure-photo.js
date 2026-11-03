/*!
 * <mesure-photo> : module de prise de mesures par photo (web component, sans dépendance)
 *
 * Principe : photo prise de face + objet de référence de taille connue dans le même plan.
 * L'utilisateur place 2 points sur la référence (calibration), puis 2 points par mesure.
 *
 * Utilisation :
 *   <script type="module" src="mesure-photo.js"></script>
 *   <mesure-photo unite="cm"></mesure-photo>
 *
 *   el.addEventListener('mesures-validees', e => console.log(e.detail));
 *   // e.detail = { unite, referenceMm, mmParPixel, mesures:[{nom, mm, valeur}], imageAnnotee }
 *
 * API : el.getMesures(), el.reset()
 * Attribut : unite="cm" (défaut) ou "mm"
 * Thème (variables CSS) : --mp-accent, --mp-ref, --mp-bg, --mp-fg, --mp-border, --mp-radius
 */

const REFS = {
  carte: { nom: "Carte bancaire (bord long) · 85,6 mm", mm: 85.6 },
  a4l: { nom: "Feuille A4 (grand côté) · 297 mm", mm: 297 },
  a4c: { nom: "Feuille A4 (petit côté) · 210 mm", mm: 210 },
  perso: { nom: "Autre longueur connue", mm: null },
};
const NOMS = ["Largeur", "Hauteur", "Profondeur"];
const MAX_PX = 2400; // plus grand côté de l'image de travail
const COL_REF = "#d9480f";
const COL_MES = "#0b7a6b";

const fmt = (n, d = 1) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dist = (s) =>
  s.pts.length === 2 ? Math.hypot(s.pts[1].x - s.pts[0].x, s.pts[1].y - s.pts[0].y) : 0;

const CSS = `
:host{display:block;font:inherit;color:var(--mp-fg,#1c1b19);--r:var(--mp-radius,10px)}
.mp{display:grid;gap:12px}
.aide{margin:0;min-height:2.8em;line-height:1.4}
.aide.err{color:#b42318}
.info{font-size:.85em;opacity:.75;margin:0}
.btn{font:inherit;padding:.7em 1.1em;border-radius:var(--r);border:1px solid var(--mp-border,#c9c5bd);
  background:var(--mp-bg,#fff);color:inherit;cursor:pointer;text-align:center}
.btn.pri{background:var(--mp-accent,${COL_MES});border-color:transparent;color:#fff}
.btn[disabled]{opacity:.45;cursor:not-allowed}
.btn:focus-within,.btn:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
.vide,.actions,.calib{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.stage{position:relative;border-radius:var(--r);overflow:hidden;background:#222}
canvas.cv{display:block;width:100%;height:auto;touch-action:none;cursor:crosshair}
canvas.loupe{position:absolute;top:8px;left:8px;width:120px;height:120px;border-radius:50%;
  border:3px solid #fff;box-shadow:0 2px 8px #0006;pointer-events:none}
canvas.loupe.droite{left:auto;right:8px}
select,input[type=number],input[type=text]{font:inherit;padding:.5em .6em;border-radius:var(--r);
  border:1px solid var(--mp-border,#c9c5bd);background:var(--mp-bg,#fff);color:inherit;min-width:0}
input[type=number]{width:7em}
ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
li{display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center}
li .nom{font-weight:600;padding:.5em 0}
.val{font-variant-numeric:tabular-nums;font-weight:600;min-width:5.5em;text-align:right}
.sw{display:inline-block;width:.7em;height:.7em;border-radius:50%;margin-right:.5em}
.x{padding:.4em .7em}
[hidden]{display:none!important}
@media (prefers-reduced-motion:no-preference){.btn{transition:background-color .15s}}
`;

const HTML = `
<div class="mp">
  <p class="aide" role="status"></p>

  <div class="vide">
    <label class="btn pri">Prendre une photo
      <input type="file" accept="image/*" capture="environment" data-f hidden>
    </label>
    <label class="btn">Choisir dans la galerie
      <input type="file" accept="image/*" data-f hidden>
    </label>
  </div>

  <div class="calib" hidden>
    <label>Référence
      <select class="ref"></select>
    </label>
    <label class="perso" hidden>Longueur (mm)
      <input type="number" class="refmm" min="1" step="0.1" inputmode="decimal">
    </label>
  </div>

  <div class="stage" hidden>
    <canvas class="cv"></canvas>
    <canvas class="loupe" width="240" height="240" hidden></canvas>
  </div>

  <ul class="liste" hidden></ul>
  <p class="info" hidden></p>

  <div class="actions" hidden>
    <button type="button" class="btn add">Ajouter une mesure</button>
    <button type="button" class="btn pri ok">Valider les mesures</button>
    <button type="button" class="btn neuf">Autre photo</button>
  </div>
</div>`;

class MesurePhoto extends HTMLElement {
  static get observedAttributes() {
    return ["unite"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.img = null; // canvas hors-écran (image de travail)
    this.segs = [];
    this.refKey = "carte";
    this.refMm = REFS.carte.mm;
    this.drag = null;
    this.msg = "";
  }

  get unite() {
    return this.getAttribute("unite") === "mm" ? "mm" : "cm";
  }

  connectedCallback() {
    if (this.$) return;
    this.shadowRoot.innerHTML = `<style>${CSS}</style>${HTML}`;
    const q = (s) => this.shadowRoot.querySelector(s);
    this.$ = {
      aide: q(".aide"),
      vide: q(".vide"),
      calib: q(".calib"),
      ref: q(".ref"),
      perso: q(".perso"),
      refmm: q(".refmm"),
      stage: q(".stage"),
      liste: q(".liste"),
      info: q(".info"),
      actions: q(".actions"),
    };
    this.cv = q("canvas.cv");
    this.lp = q("canvas.loupe");

    for (const [k, r] of Object.entries(REFS)) {
      this.$.ref.append(new Option(r.nom, k));
    }
    this.$.ref.onchange = () => {
      this.refKey = this.$.ref.value;
      this.refMm = REFS[this.refKey].mm;
      this.$.refmm.value = this.refMm ?? "";
      this.maj();
    };
    this.$.refmm.oninput = () => {
      this.refMm = parseFloat(this.$.refmm.value) || null;
      this.maj(false);
    };

    this.shadowRoot.querySelectorAll("[data-f]").forEach((i) => {
      i.onchange = () => i.files[0] && this.charger(i.files[0]);
    });
    q(".add").onclick = () => this.ajouterMesure();
    q(".ok").onclick = () => this.valider();
    q(".neuf").onclick = () => this.reset();

    this.cv.addEventListener("pointerdown", (e) => this.down(e));
    this.cv.addEventListener("pointermove", (e) => this.move(e));
    this.cv.addEventListener("pointerup", (e) => this.up(e));
    this.cv.addEventListener("pointercancel", (e) => this.up(e));
    window.addEventListener("resize", () => this.dessiner());

    this.maj();
  }

  attributeChangedCallback() {
    if (this.$) this.maj();
  }

  /* ---------- API publique ---------- */

  reset() {
    this.img = null;
    this.segs = [];
    this.msg = "";
    this.shadowRoot.querySelectorAll("[data-f]").forEach((i) => (i.value = ""));
    this.maj();
  }

  getMesures() {
    const e = this.echelle();
    const mesures = e
      ? this.segs
          .filter((s) => !s.ref && s.pts.length === 2)
          .map((s) => {
            const mm = dist(s) * e;
            return { nom: s.nom, mm: +mm.toFixed(1), valeur: +(this.unite === "mm" ? mm : mm / 10).toFixed(1) };
          })
      : [];
    return {
      unite: this.unite,
      referenceMm: this.refMm,
      mmParPixel: e ? +e.toFixed(4) : null,
      mesures,
      imageAnnotee: this.img ? this.cv.toDataURL("image/jpeg", 0.85) : null,
    };
  }

  /* ---------- Chargement ---------- */

  async charger(file) {
    let bmp;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      try {
        bmp = await createImageBitmap(file);
      } catch {
        this.msg = "Impossible de lire cette image. Essayez une photo JPG ou PNG.";
        return this.maj();
      }
    }
    const f = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * f);
    const h = Math.round(bmp.height * f);
    this.img = document.createElement("canvas");
    this.img.width = this.cv.width = w;
    this.img.height = this.cv.height = h;
    this.img.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    this.segs = [
      { ref: true, nom: "Référence", pts: [] },
      { nom: NOMS[0], pts: [] },
    ];
    this.msg = "";
    this.maj();
  }

  /* ---------- Calculs ---------- */

  echelle() {
    const r = this.segs.find((s) => s.ref);
    if (!r || r.pts.length < 2 || !this.refMm) return null;
    const d = dist(r);
    return d > 0 ? this.refMm / d : null;
  }

  valeurTexte(mm) {
    return this.unite === "mm" ? `${fmt(mm)} mm` : `${fmt(mm / 10)} cm`;
  }

  /* ---------- Interaction ---------- */

  k() {
    const w = this.cv.getBoundingClientRect().width || this.cv.width;
    return this.cv.width / w;
  }

  pos(e) {
    const r = this.cv.getBoundingClientRect();
    return {
      x: Math.min(this.cv.width, Math.max(0, (e.clientX - r.left) * (this.cv.width / r.width))),
      y: Math.min(this.cv.height, Math.max(0, (e.clientY - r.top) * (this.cv.height / r.height))),
    };
  }

  down(e) {
    if (!this.img) return;
    e.preventDefault();
    const p = this.pos(e);
    const seuil = 30 * this.k();
    let best = null;
    let bd = seuil;
    this.segs.forEach((s, si) =>
      s.pts.forEach((q, i) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < bd) {
          bd = d;
          best = { si, i };
        }
      })
    );
    if (!best) {
      const si = this.segs.findIndex((s) => s.pts.length < 2);
      if (si < 0) return;
      this.segs[si].pts.push(p);
      best = { si, i: this.segs[si].pts.length - 1 };
    }
    this.drag = best;
    this.msg = "";
    this.cv.setPointerCapture(e.pointerId);
    this.dessiner();
    this.loupe(this.segs[best.si].pts[best.i]);
  }

  move(e) {
    if (!this.drag) return;
    const p = this.pos(e);
    this.segs[this.drag.si].pts[this.drag.i] = p;
    this.dessiner();
    this.loupe(p);
  }

  up() {
    if (!this.drag) return;
    this.drag = null;
    this.lp.hidden = true;
    this.maj();
  }

  ajouterMesure() {
    const n = this.segs.filter((s) => !s.ref).length;
    this.segs.push({ nom: NOMS[n] || `Mesure ${n + 1}`, pts: [] });
    this.msg = "";
    this.maj();
  }

  valider() {
    const d = this.getMesures();
    if (!d.mesures.length) {
      this.msg = "Calibrez la référence et placez au moins une mesure avant de valider.";
      return this.maj(false);
    }
    this.dispatchEvent(new CustomEvent("mesures-validees", { detail: d, bubbles: true, composed: true }));
  }

  /* ---------- Rendu ---------- */

  loupe(p) {
    const L = this.lp;
    const x = L.getContext("2d");
    const S = L.width;
    const src = 48;
    x.fillStyle = "#000";
    x.fillRect(0, 0, S, S);
    x.imageSmoothingEnabled = false;
    x.drawImage(this.img, p.x - src / 2, p.y - src / 2, src, src, 0, 0, S, S);
    x.strokeStyle = "#fff";
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(S / 2, S / 2 - 30);
    x.lineTo(S / 2, S / 2 + 30);
    x.moveTo(S / 2 - 30, S / 2);
    x.lineTo(S / 2 + 30, S / 2);
    x.stroke();
    const r = this.cv.getBoundingClientRect();
    const k = this.k();
    L.classList.toggle("droite", p.x / k < r.width / 2 && p.y / k < 150);
    L.hidden = false;
  }

  dessiner() {
    if (!this.img) return;
    const c = this.cv;
    const ctx = c.getContext("2d");
    const k = this.k();
    const e = this.echelle();
    ctx.drawImage(this.img, 0, 0);
    for (const s of this.segs) {
      const col = s.ref ? COL_REF : COL_MES;
      const [a, b] = s.pts;
      if (a && b) {
        ctx.lineWidth = 2.5 * k;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (const p of s.pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6 * k, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 2 * k;
        ctx.strokeStyle = "#fff";
        ctx.stroke();
      }
      if (a && b) {
        const txt = s.ref ? (this.refMm ? `${fmt(this.refMm)} mm` : "?") : e ? this.valeurTexte(dist(s) * e) : "";
        if (!txt) continue;
        ctx.font = `600 ${15 * k}px system-ui, sans-serif`;
        const w = ctx.measureText(txt).width + 14 * k;
        const h = 24 * k;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 18 * k;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(mx - w / 2, my - h / 2, w, h, 6 * k);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(txt, mx, my);
      }
    }
  }

  aideTexte() {
    if (this.msg) return this.msg;
    if (!this.img) return "Posez la référence à plat à côté de l'objet, dans le même plan, puis prenez la photo bien de face, téléphone parallèle à la surface.";
    const ref = this.segs.find((s) => s.ref);
    if (!this.refMm) return "Saisissez la longueur réelle de la référence.";
    if (ref.pts.length < 2) return "Touchez les deux extrémités de la référence. Glissez un point pour l'ajuster.";
    const cours = this.segs.find((s) => !s.ref && s.pts.length < 2);
    if (cours) return `Touchez les deux extrémités de « ${cours.nom} ».`;
    return "Ajoutez une autre mesure ou validez.";
  }

  maj(refaireListe = true) {
    const $ = this.$;
    const a = this.img !== null;
    $.aide.textContent = this.aideTexte();
    $.aide.classList.toggle("err", !!this.msg);
    $.vide.hidden = a;
    $.stage.hidden = !a;
    $.calib.hidden = !a;
    $.actions.hidden = !a;
    $.liste.hidden = !a;
    $.perso.hidden = this.refKey !== "perso";
    if (this.refKey === "perso" && document.activeElement !== $.refmm && refaireListe) {
      $.refmm.value = this.refMm ?? "";
    }
    if (!a) return;

    const e = this.echelle();
    $.info.hidden = !e;
    if (e) {
      $.info.textContent = `Échelle : 1 pixel ≈ ${fmt(e, 2)} mm. Un écart de 2 pixels sur un point change la mesure d'environ ${fmt(e * 2)} mm.`;
    }
    this.$.actions.querySelector(".add").disabled = this.segs.some((s) => s.pts.length < 2);

    if (refaireListe) {
      $.liste.replaceChildren();
      for (const s of this.segs) {
        const li = document.createElement("li");
        const val = document.createElement("span");
        val.className = "val";
        if (s.ref) {
          const nom = document.createElement("span");
          nom.className = "nom";
          nom.innerHTML = `<span class="sw" style="background:${COL_REF}"></span>`;
          nom.append("Référence");
          val.textContent = this.refMm ? `${fmt(this.refMm)} mm` : "";
          li.append(nom, val, document.createElement("span"));
        } else {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.value = s.nom;
          inp.setAttribute("aria-label", "Nom de la mesure");
          inp.oninput = () => {
            s.nom = inp.value;
            this.dessiner();
          };
          val.textContent = e && s.pts.length === 2 ? this.valeurTexte(dist(s) * e) : "";
          const x = document.createElement("button");
          x.type = "button";
          x.className = "btn x";
          x.textContent = "Supprimer";
          x.onclick = () => {
            this.segs = this.segs.filter((q) => q !== s);
            if (!this.segs.some((q) => !q.ref)) this.segs.push({ nom: NOMS[0], pts: [] });
            this.maj();
          };
          li.append(inp, val, x);
        }
        $.liste.append(li);
      }
    }
    this.dessiner();
  }
}

if (!customElements.get("mesure-photo")) customElements.define("mesure-photo", MesurePhoto);
