/* Energie-Atlas v1.6.0 – Baukasten-Card für Home Assistant (Glas-Design)
 * Gesamtpaket: Basis-Card + Themen-Module (Energie, Strom, Solar, Wechselrichter, Speicher, Zähler, Heizung, Klima,
 * Wetter, Aquarium, Netzwerk, Backups, Finanzen, Allrounder, Langzeitspeicher) + dot-gauge-card.
 * Alle Entitäten sind leer vorbelegt und werden im visuellen Editor gewählt.
 * Änderungen: siehe CHANGELOG.md
 * Erstellt mit Claude (Anthropic). Lizenz: MIT, siehe LICENSE.
 */
/* ===== dot-gauge-card ===== */
/* dot-gauge-card – Teil von Energie-Atlas */
(() => {
const DEF = {
  name: "", min: 0, max: 100, decimals: 1, needle: true,
  segments: [{ from: 0, color: "#43a047" }, { from: 60, color: "#ffa600" }, { from: 85, color: "#db4437" }],
  avg_min: 60, ref_days: 10, ref_window_h: 1, outlier: 100,
  mode: "ratio", k: 2, diff_scale: 5, cap: 5,
  speed: 0.2, live_speed: 0.6,
};
const CX = 100, CY = 100, R_RING = 84, R_LIVE = 53, R_AVG = 42, W_LINE = 3;
const C_LIVE = "var(--ea-akzent,#000080)", C_AVG = "#7f88c8", C_OFF = "#8a8a8a";
const escD = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const decOf = (d) => Math.min(20, Math.max(0, Math.round(Number(d)) || 0));
const fmt = (v, d = 1) => { d = decOf(d); return v == null || isNaN(v) ? "–" : v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/^-(?=[0,]+$)/, ""); };
const pt = (r, f) => { const a = Math.PI * (1 - f); return [CX + r * Math.cos(a), CY - r * Math.sin(a)]; };
const arc = (r, f0, f1) => {
  const [x0, y0] = pt(r, f0), [x1, y1] = pt(r, f1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

class DotGaugeCard extends HTMLElement {
  static getConfigElement() { return document.createElement("dot-gauge-card-editor"); }
  static getStubConfig() { return { entity: "", name: "" }; }
  setConfig(c) {
    if (!c) throw new Error("dot-gauge-card: Konfiguration fehlt");
    this._c = { ...DEF, ...c };
    for (const k of Object.keys(DEF)) if (this._c[k] === "" || this._c[k] == null) this._c[k] = DEF[k];   /* leer = Standard */
    { const a = String(this._c.segmente || "").split(/[;\n]+|(?<=[=:]\s*#?[0-9a-f]{3,8})\s*,/i).map((p) => /^\s*(-?[\d.,]+)\s*[=:]\s*(#?[0-9a-f]{3,8})\s*$/i.exec(p)).filter(Boolean)
        .map((m) => ({ from: Number(m[1].replace(",", ".")), color: m[2][0] === "#" ? m[2] : "#" + m[2] })).filter((x) => !isNaN(x.from));
      if (a.length) this._c.segments = a; }
    if (!Array.isArray(this._c.segments) || !this._c.segments.length) this._c.segments = DEF.segments;
    this._c.segments = this._c.segments.filter((s) => s && !isNaN(Number(s.from))).map((s) => ({ from: Number(s.from), color: escD(s.color) }));
    if (!this._c.segments.length) this._c.segments = DEF.segments;
    this._unit = null; this._ref = null; this._m60 = null; this._refAt = 0; this._key = null;
    this._req = (this._req || 0) + 1; this._loading = false;   /* laufenden Abruf der alten Entitaet verwerfen */
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._build();
    if (this._hass) this._fetch();
  }
  set hass(h) {
    this._hass = h;
    if (!this._c) return;
    const s = h.states[this._c.entity];
    if (s === this._s && this._key != null) { if (!this._loading && (!this._refAt || Date.now() - this._refAt > 5 * 60e3)) this._fetch(); return; }
    this._s = s;
    /* v1.4.0: nur echte Zahlen – „0.1.22“ oder eine Uhrzeit ist kein Messwert */
    this._val = s && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(s.state) ? Number(s.state) : null;
    if (s) this._unit = s.attributes.unit_of_measurement || "";
    this._paint();
    if (!this._loading && (!this._refAt || Date.now() - this._refAt > 5 * 60e3)) this._fetch();
  }
  connectedCallback() {
    this._run = true; this._t = performance.now(); this._vis = true;
    if (window.IntersectionObserver && !this._io) this._io = new IntersectionObserver((e) => { this._vis = e[e.length - 1].isIntersecting; if (this._vis) this._t = performance.now(); });
    if (this._io) this._io.observe(this);
    const ruhig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");   /* v1.5.2: dann stehen die Punkte, Wert und Ring laufen weiter */
    const loop = (t) => { if (!this._run) return; if (this._vis && t - (this._lf || 0) >= 33 && !(this._pos && ruhig && ruhig.matches)) { this._lf = t; this._pos = true; this._tick(t); } this._raf = requestAnimationFrame(loop); };
    this._raf = requestAnimationFrame(loop);
  }
  disconnectedCallback() { this._run = false; cancelAnimationFrame(this._raf); if (this._io) this._io.disconnect(); }
  getCardSize() { return 3; }

  _build() {
    this.shadowRoot.innerHTML = `<style>
      :host { display:block; }
      .w { padding:6px 4px 2px; color:var(--ea-text,var(--primary-text-color,#000)); font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); }
      .t { font-size:14px; font-weight:600; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:2px; }
      svg { display:block; width:100%; height:auto; overflow:visible; }
      .v { font-size:22px; font-weight:700; fill:var(--ea-text,var(--primary-text-color,#000)); font-variant-numeric: tabular-nums; }
      .u { font-size:12px; font-weight:400; opacity:.7; }
    </style>
    <div class="w"><div class="t" id="t"></div>
      <svg viewBox="0 0 200 106">
        <title id="tip"></title>
        <g id="ring"></g>
        <circle id="a1" r="3.5"/><circle id="a2" r="3.5"/>
        <circle id="l1" r="4.5"/><circle id="l2" r="4.5"/>
        <line id="nd" style="stroke:var(--ea-text,var(--primary-text-color,#000))" stroke-width="${W_LINE}" stroke-linecap="round" opacity="0.8"/>
        <text id="val" x="100" y="97" text-anchor="middle" class="v"></text>
      </svg>
    </div>`;
    const $ = (id) => this.shadowRoot.getElementById(id);
    this._el = { t: $("t"), tip: $("tip"), ring: $("ring"), a1: $("a1"), a2: $("a2"), l1: $("l1"), l2: $("l2"), nd: $("nd"), val: $("val") };
    this._el.t.textContent = this._c.name || "";
    this._el.t.style.display = this._c.name ? "" : "none";
    this._pl = 0.05; this._pa = 0.55; this._sl = null; this._sa = null;
  }

  _frac(v) { const c = this._c, span = (c.max - c.min) || 1; return Math.max(0, Math.min(1, (v - c.min) / span)); }

  _ratio() {
    const c = this._c, m = this._m60, ref = this._ref;
    if (m == null || !ref || !ref.ok || ref.avg == null) return null;
    let r;
    if (c.mode === "diff") {
      r = 1 + (m - ref.avg) / (Number(c.diff_scale) || 5);
    } else {
      const k = Number(c.k) || 0, den = ref.avg + k;
      r = den <= 0 ? 1 : (m + k) / den;
    }
    return Math.max(0, Math.min(Number(c.cap) || 5, r));
  }

  _paint() {
    if (!this._el) return;
    const c = this._c, v = this._val, d = decOf(c.decimals);
    const key = v == null ? "na" : `${v.toFixed(d + 1)}|${this._unit || ""}`;
    if (key !== this._key) {
      this._key = key;
      let g = "";
      if (v == null) {
        g = `<path d="${arc(R_RING, 0, 1)}" stroke="${C_OFF}" stroke-width="${W_LINE}" fill="none" stroke-dasharray="3 3" opacity="0.6"/>`;
      } else {
        const fv = this._frac(v);
        const seg = c.segments.slice().sort((a, b) => a.from - b.from);
        seg.forEach((s, i) => {
          const a = this._frac(s.from), b = i < seg.length - 1 ? this._frac(seg[i + 1].from) : 1;
          if (b <= a) return;
          g += `<path d="${arc(R_RING, a, b)}" stroke="${escD(s.color)}" stroke-width="${W_LINE}" fill="none" opacity="0.25"/>`;
          if (fv > a) g += `<path d="${arc(R_RING, a, Math.min(b, fv))}" stroke="${escD(s.color)}" stroke-width="${W_LINE}" fill="none"/>`;
        });
      }
      this._el.ring.innerHTML = g;
      const nd = this._el.nd;
      if (c.needle !== false && v != null) {
        const f = this._frac(v), [x0, y0] = pt(R_RING - 10, f), [x1, y1] = pt(R_RING + 7, f);
        nd.setAttribute("x1", x0.toFixed(2)); nd.setAttribute("y1", y0.toFixed(2));
        nd.setAttribute("x2", x1.toFixed(2)); nd.setAttribute("y2", y1.toFixed(2));
        nd.style.display = "";
      } else nd.style.display = "none";
      this._el.val.innerHTML = `${fmt(v, d)}<tspan class="u" dx="2">${v == null ? "" : escD(this._unit || "")}</tspan>`;
    }
    this._tipUpd();
  }

  _tipUpd() {
    if (!this._el) return;
    const c = this._c, d = decOf(c.decimals), u = this._unit || "", ref = this._ref, r = this._ratio();
    let s = `${c.name ? c.name + ": " : ""}${fmt(this._val, d)} ${u}`;
    s += `\nØ ${c.avg_min} min: ${fmt(this._m60, d)} ${u}`;
    if (ref) {
      s += `\nnormal (Ø ${ref.days} Tage, ±${c.ref_window_h} h): ${fmt(ref.avg, d)} ${u} · ${ref.n} Tage gewertet, ${ref.out} Ausreißer raus`;
      if (!ref.ok) s += "\nReferenz unsicher (zu wenig Tage)";
    }
    s += `\n1h-Tempo: ${r == null ? "–" : "×" + fmt(r, 2)}`;
    if (this._err) s += `\nFehler: ${this._err}`;
    this._el.tip.textContent = s;
  }

  async _fetch() {
    if (this._loading || !this._hass || !this._c || !this._c.entity) return;
    const req = this._req = (this._req || 0) + 1;
    this._loading = true; this._refAt = Date.now();
    const c = this._c, id = c.entity, now = new Date();
    try {
      const days = Math.max(1, Number(c.ref_days) || 10);
      const W = (Number(c.ref_window_h) || 1) * 3600e3;
      const am = (Number(c.avg_min) || 60) * 60e3;
      /* v1.4.0: ist der Atlas-Kern geladen, gehen gleiche Abfragen mehrerer Anzeigen gemeinsam raus */
      const U = (window.energieAtlas || {}).util || {};
      const q = (s, e, period) => (U.statistik ? U.statistik(this._hass, { ids: [id], von: s, bis: e, raster: period, typen: ["mean"] }) : this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: s.toISOString(), end_time: e.toISOString(),
        statistic_ids: [id], period, types: ["mean"],
      }));
      const hs = new Date(now.getTime() - days * 86400e3 - W - 3 * 3600e3);
      const [r5, rh] = await Promise.all([q(new Date(now.getTime() - am), now, "5minute"), q(hs, now, "hour")]);
      if (req !== this._req) return;   /* Konfiguration inzwischen geaendert */
      const ts = (x) => (typeof x === "number" ? x : Date.parse(x));
      const m5 = (r5[id] || []).filter((x) => x.mean != null);
      const need5 = Math.max(2, Math.floor(am / 300e3 / 2));
      this._m60 = m5.length >= need5 ? m5.reduce((a, x) => a + x.mean, 0) / m5.length : null;
      const hr = (rh[id] || []).filter((x) => x.mean != null).map((x) => ({ s: ts(x.start), m: x.mean }));
      const dv = [];
      for (let dd = 1; dd <= days; dd++) {
        const cd = new Date(now); cd.setDate(cd.getDate() - dd);
        const w0 = cd.getTime() - W, w1 = cd.getTime() + W;
        let sum = 0, ov = 0;
        for (const b of hr) {
          const o = Math.min(b.s + 3600e3, w1) - Math.max(b.s, w0);
          if (o > 0) { sum += b.m * o; ov += o; }
        }
        if (ov >= W) dv.push(sum / ov); // mind. halbes Fenster mit Daten, sonst Tag fehlt
      }
      const raw = dv.length ? dv.reduce((a, b) => a + b, 0) / dv.length : null;
      const ol = Number(c.outlier), of = 1 + (isNaN(ol) ? 100 : ol) / 100;
      const keep = raw == null ? [] : dv.filter((v) => (raw <= 0 ? true : v <= raw * of));
      const avg = keep.length ? keep.reduce((a, b) => a + b, 0) / keep.length : null;
      this._ref = { avg, n: keep.length, out: dv.length - keep.length, days, ok: keep.length >= Math.max(3, Math.ceil(days / 2)) };
      this._err = null;
    } catch (e) {
      if (req === this._req) this._err = e.message || String(e);
    } finally {
      if (req === this._req) { this._loading = false; this._tipUpd(); }
    }
  }

  _tick(t) {
    const dt = Math.min((t - (this._t || t)) / 1000, 0.1); this._t = t;
    const c = this._c, el = this._el;
    if (!c || !el) return;
    const tl = this._val == null ? 0 : this._frac(this._val) * (Number(c.live_speed) || 0.6);
    const r = this._ratio();
    const ta = r == null ? 0 : (Number(c.speed) || 0.2) * r;
    const k = 1 - Math.exp(-dt / 1.5);
    this._sl = this._sl == null ? tl : this._sl + (tl - this._sl) * k;
    this._sa = this._sa == null ? ta : this._sa + (ta - this._sa) * k;
    this._pl = (this._pl + this._sl * dt) % 1;
    this._pa = (this._pa + this._sa * dt) % 1;
    const liveOn = this._val != null, avgOn = r != null;
    const place = (e, p, R, col, op) => {
      const a = Math.PI + p * 2 * Math.PI;
      const x = CX + R * Math.cos(a), y = CY + R * Math.sin(a);
      e.setAttribute("cx", x.toFixed(2)); e.setAttribute("cy", y.toFixed(2));
      e.style.fill = col;
      e.style.opacity = (Math.max(0, Math.min(1, (CY + 1 - y) / 5)) * op).toFixed(3);
    };
    place(el.l1, this._pl, R_LIVE, liveOn ? C_LIVE : C_OFF, liveOn ? 1 : 0.35);
    place(el.l2, (this._pl + 0.5) % 1, R_LIVE, liveOn ? C_LIVE : C_OFF, liveOn ? 1 : 0.35);
    place(el.a1, this._pa, R_AVG, avgOn ? C_AVG : C_OFF, avgOn ? 1 : 0.35);
    place(el.a2, (this._pa + 0.5) % 1, R_AVG, avgOn ? C_AVG : C_OFF, avgOn ? 1 : 0.35);
  }
}

/* ---------- Editor ---------- */
const SCHEMA = [
  { name: "entity", label: "Entität", selector: { entity: {} } },
  { name: "name", label: "Titel", selector: { text: {} } },
  { name: "min", label: "Minimum", selector: { number: { mode: "box", step: "any" } } },
  { name: "max", label: "Maximum (= 100 % Live-Tempo)", selector: { number: { mode: "box", step: "any" } } },
  { name: "decimals", label: "Nachkommastellen", selector: { number: { min: 0, max: 4, step: 1, mode: "box" } } },
  { name: "needle", label: "Zeiger anzeigen", selector: { boolean: {} } },
  { name: "mode", label: "Vergleich 1h-Punkt", selector: { select: { mode: "dropdown", options: [
    { value: "ratio", label: "Faktor mit Offset k (Last, %)" },
    { value: "diff", label: "Differenz (Temperatur)" },
  ] } } },
  { name: "k", label: "Offset k (Faktor-Modus)", selector: { number: { mode: "box", step: "any" } } },
  { name: "diff_scale", label: "Differenz für doppeltes Tempo (Differenz-Modus)", selector: { number: { mode: "box", step: "any" } } },
  { name: "avg_min", label: "Mittelwert jetzt (Minuten)", selector: { number: { min: 5, max: 240, step: 5, mode: "box" } } },
  { name: "ref_days", label: "Referenz-Tage", selector: { number: { min: 3, max: 60, step: 1, mode: "box" } } },
  { name: "ref_window_h", label: "Referenz-Fenster ± Stunden", selector: { number: { min: 0.5, max: 6, step: 0.5, mode: "box" } } },
  { name: "outlier", label: "Ausreißer-Tag ab % über Ø", selector: { number: { min: 10, max: 1000, step: 10, mode: "box" } } },
  { name: "segmente", label: "Eigene Farbsegmente, z. B. 0=#43a047, 60=#ffa600, 85=#db4437 (leer = Standard)", selector: { text: {} } },
];
let _formLoaded;
const loadForm = () => {
  if (!_formLoaded) {
    _formLoaded = (async () => {
      if (customElements.get("ha-form") && customElements.get("ha-entity-picker")) return;
      try {
        const helpers = await window.loadCardHelpers();
        const card = await helpers.createCardElement({ type: "entities", entities: [] });
        if (card.constructor.getConfigElement) await card.constructor.getConfigElement();
      } catch (e) { /* ignorieren */ }
      await customElements.whenDefined("ha-form");
    })();
  }
  return _formLoaded;
};
class DotGaugeCardEditor extends HTMLElement {
  setConfig(c) { this._c = { ...c }; loadForm().then(() => this._render()); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
  _render() {
    if (!this._f) {
      this._f = document.createElement("ha-form");
      this._f.computeLabel = (s) => s.label || s.name;
      this._f.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const v = ev.detail.value, o = { ...this._c };
        for (const s of SCHEMA) { const x = v[s.name]; if (x === "" || x == null || (x === DEF[s.name] && this._c[s.name] === undefined)) delete o[s.name]; else o[s.name] = x; }
        this._c = o;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._c }, bubbles: true, composed: true }));
      });
      this.appendChild(this._f);
      const hint = document.createElement("div");
      hint.style.cssText = "font-size:12px;opacity:.7;margin-top:8px";
      hint.textContent = "Farbsegmente: Feld „Eigene Farbsegmente“ oben (oder segments im YAML).";
      this.appendChild(hint);
    }
    const { type, segments, ...rest } = { ...DEF, ...this._c };
    this._f.hass = this._hass;
    this._f.schema = SCHEMA;
    this._f.data = rest;
  }
}

if (!customElements.get("dot-gauge-card-editor")) customElements.define("dot-gauge-card-editor", DotGaugeCardEditor);
if (!customElements.get("dot-gauge-card")) {
  customElements.define("dot-gauge-card", DotGaugeCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "dot-gauge-card", name: "Dot-Gauge (Tempo-Punkte)", description: "Halbkreis mit Live- und 1h-Tempo-Punkt im Vergleich zur 10-Tage-Referenz" });
}
})();

/* ===== energie-atlas ===== */
/* energie-atlas – Teil von Energie-Atlas */
(() => {
const COL = { ok: "#43a047", warn: "#ffa600", bad: "#db4437", off: "#9e9e9e", base: "var(--ea-akzent,#000080)" };
const DEFC = ["#000080", "#ffa600", "#6a1b9a", "#43a047"];
const PRESET = {
  load: [{ from: 0, color: "#43a047" }, { from: 60, color: "#ffa600" }, { from: 85, color: "#db4437" }],
  ram: [{ from: 0, color: "#43a047" }, { from: 75, color: "#ffa600" }, { from: 90, color: "#db4437" }],
  temp: [{ from: 20, color: "#2196f3" }, { from: 35, color: "#43a047" }, { from: 60, color: "#ffa600" }, { from: 75, color: "#db4437" }],
  temp_hot: [{ from: 20, color: "#2196f3" }, { from: 35, color: "#43a047" }, { from: 70, color: "#ffa600" }, { from: 85, color: "#db4437" }],
};
/* v0.18: "0=#43a047, 60=#ffa600, 85=#db4437" -> [{from, color}] (leer/ungueltig = null) */
const parseSeg = (t) => { const a = String(t || "").split(/[;\n]+|(?<=[=:]\s*#?[0-9a-f]{3,8})\s*,/i).map((p) => /^\s*(-?[\d.,]+)\s*[=:]\s*(#?[0-9a-f]{3,8})\s*$/i.exec(p)).filter(Boolean)
  .map((m) => ({ from: Number(m[1].replace(",", ".")), color: m[2][0] === "#" ? m[2] : "#" + m[2] })).filter((x) => !isNaN(x.from)).sort((x, y) => x.from - y.from); return a.length ? a : null; };
const nf = (x, d) => { if (x === "" || x == null) return d; const v = Number(x); return isNaN(v) ? d : v; };
const comma = (s) => { s = String(s); return /^-?\d+\.\d+$/.test(s) ? s.replace(".", ",") : s; };
const dur = (sec) => `${Math.floor(sec / 86400)} T ${Math.floor((sec % 86400) / 3600)} h`;
const relH = (hrs, pre) => (hrs < 1 ? `${pre} ${Math.max(0, Math.round(hrs * 60))} min` : `${pre} ${Math.round(hrs)} h`);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ===================== v1.4.0: Grundregeln =====================
   Stehen nur hier und gelten in allen Modulen; tests/browser/regeln.js prueft jedes Modul dagegen.
   1 Zahl         nur echte Zahlen, auch mit Einheit dahinter ("12 W"). Version "0.1.22", Uhrzeit, Datum sind keine Zahl.
   2 Ausfall      Sensor fehlt, unavailable, unknown, leer: "–" bzw. "nicht erreichbar" – nie 0, "aus" oder "down".
   3 Null         eine 0 steht nur da, wenn 0 gemessen wurde.
   4 Einheit      Leistung wird in W, Energie in kWh gerechnet – egal, ob der Sensor W, kW, Wh, kWh oder MWh liefert.
   5 Ruecksprung  springt ein Zaehler zurueck (Tausch, Korrektur, Import), ist das kein Verbrauch: zaehlt nicht mit und wird gekennzeichnet.
   6 Luecke       fehlende Daten bleiben sichtbar; einer Summe, der etwas fehlt, sieht man das an. Nichts wird hochgerechnet.
                  Ein Mittelwert zaehlt nur die Zeit mit Daten; Zaehler und Nenner eines Anteils kommen aus denselben Geraeten.
   7 Tag          Kalendertag in Ortszeit (Zeitumstellung: 23 bzw. 25 Stunden). */
/* --- Zahl --- */
const ZAHL = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;   // nichts als eine Zahl (Kachel: sonst bleibt der Text stehen, z. B. Version 0.1.22)
const ZAHL_E = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(?:[^\d\s.,:;/+-]\D*)?$/i;   // Zahl, dahinter hoechstens eine Einheit
const zahl = (x) => { if (typeof x === "number") return Number.isFinite(x) ? x : null; const m = x == null ? null : ZAHL_E.exec(x), v = m ? Number(m[1]) : NaN; return Number.isFinite(v) ? v : null; };
const NF = {};
const nfo = (d) => { d = Math.min(20, Math.max(0, Math.round(Number(d)) || 0)); return NF[d] || (NF[d] = new Intl.NumberFormat("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d })); };
const NF2 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const zt = (f, v) => { const n = v == null || v === "" ? NaN : Number(v); return Number.isFinite(n) ? f.format(n).replace(/^-(?=[0,]+$)/, "") : "–"; };   // keine Zahl = "–", "-0" = "0"
const fmtN = (v, d = 0) => zt(nfo(d), v);                              // feste Nachkommastellen
const fmt = (v, d) => zt(d == null ? NF2 : nfo(d), v);                 // ohne d: hoechstens zwei
/* mit Vorzeichen: "+5 %", "−1,20 €"; gerundet 0 = "±0 %". z = andere Zeichen, z. B. ["▲ ", "▼ "] */
const vz = (v, d = 0, u = "", z = ["+", "−"]) => { const t = v == null || v === "" ? "–" : fmtN(Math.abs(v), d); return t === "–" ? t : `${/[1-9]/.test(t) ? (v > 0 ? z[0] : z[1]) : "±"}${t}${u ? " " + u : ""}`; };
const eur = (v, d = 2) => { const t = fmtN(v, d); return t === "–" ? t : `${t} €`; };
const decOf = (schritt) => { const s = String(schritt ?? 1); return s.includes(".") ? s.split(".")[1].length : 0; };   // Nachkommastellen eines Eingabeschritts
const fmtKwh = (v) => { const a = Math.abs(v); return v == null ? "–" : fmtN(v, a < 10 ? 2 : a < 100 ? 1 : 0); };
const fmtW = (v, vz = false) => { if (v == null || v === "" || !Number.isFinite(Number(v))) return "–"; const a = vz ? Number(v) : Math.abs(v), p = vz && a >= 0.5 ? "+" : ""; return Math.abs(a) >= 1200 ? `${p}${fmtN(a / 1000, 2)} kW` : `${p}${fmtN(a, 0)} W`; };   // Watt; vz = mit Vorzeichen
/* --- Zustand --- */
const st = (h, id) => (h && id && h.states[id]) || null;
const fehlt = (s) => !s || s.state == null || s.state === "" || s.state === "unavailable" || s.state === "unknown";
const num = (h, id) => { const s = st(h, id); return s ? zahl(s.state) : null; };
const unit = (h, id) => { const s = st(h, id); return s ? String(s.attributes.unit_of_measurement || "") : ""; };
/* Text eines Zustands; TR = eigene Uebersetzungen */
const AUS = { unavailable: "nicht erreichbar", unknown: "unbekannt" };
const text = (h, id) => { const s = st(h, id); return fehlt(s) ? null : s.state; };   // Zustand als Text, null = kein Wert
const ztext = (h, id, TR) => { const s = st(h, id); return !s || s.state == null || s.state === "" ? "–" : AUS[s.state] || (TR && TR[s.state]) || s.state; };
/* --- Einheit: Faktor auf W, kWh, m³, km/h, hPa, Mbit/s bzw. GB; unbekannte Einheit = Wert bleibt, wie er ist --- */
const F_W = { mW: 1e-3, W: 1, kW: 1e3, MW: 1e6, GW: 1e9 }, F_KWH = { Wh: 1e-3, kWh: 1, MWh: 1e3, GWh: 1e6, MJ: 1 / 3.6, GJ: 1e3 / 3.6 };
const F_M3 = { "m³": 1, L: 1e-3, "ft³": 0.0283168466, CCF: 2.83168466, gal: 0.00378541178 };
const F_KMH = { "km/h": 1, "m/s": 3.6, mph: 1.609344, kn: 1.852 }, F_HPA = { hPa: 1, mbar: 1, Pa: 0.01, kPa: 10, inHg: 33.8639, mmHg: 1.33322, psi: 68.9476 };
const F_RATE = { "bit/s": 1e-6, "kbit/s": 1e-3, "Kbit/s": 1e-3, "Mbit/s": 1, "Gbit/s": 1e3, "B/s": 8e-6, "kB/s": 8e-3, "KB/s": 8e-3, "MB/s": 8, "GB/s": 8e3, "KiB/s": 8.192e-3, "MiB/s": 8.388608, "GiB/s": 8589.934592 };
const F_MENGE = { B: 1e-9, kB: 1e-6, KB: 1e-6, MB: 1e-3, GB: 1, TB: 1e3, KiB: 1.024e-6, MiB: 1.048576e-3, GiB: 1.073741824, TiB: 1099.511627776 };
const fW = (h, id) => F_W[unit(h, id)] || 1, fKwh = (h, id) => F_KWH[unit(h, id)] || 1;
const messwert = (F) => (h, id) => { const v = num(h, id); return v == null ? null : v * (F[unit(h, id)] || 1); };
const pw = messwert(F_W), kwh = messwert(F_KWH), m3 = messwert(F_M3), kmh = messwert(F_KMH), hpa = messwert(F_HPA), mbit = messwert(F_RATE), gb = messwert(F_MENGE);
/* Einheit -> [Art fuer die Statistik, Name, Faktor]; von Hand eingetragene ("kw") auch ohne Gross-/Kleinschreibung. null = unbekannt */
const einheit = (u) => { const L = [["power", F_W], ["energy", F_KWH], ["volume", F_M3]], s = String(u || "").trim();
  for (const t of [(x) => x === s, (x) => x.toLowerCase() === s.toLowerCase()]) for (const [art, F] of L) { const k = Object.keys(F).reverse().find(t); if (k) return [art, k, F[k]]; } return null; };
/* Wert von einer Einheit in eine andere; null, wenn sie nicht zusammenpassen */
const umrechnen = (v, von, nach) => { if (v == null) return null; if (!von || !nach || von === nach) return v; const a = einheit(von), b = einheit(nach); return a && b && a[0] === b[0] ? (v * a[2]) / b[2] : null; };
/* --- Zeit --- */
const ts = (x) => (typeof x === "number" ? x : Date.parse(x));
const UHR = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const hhmm = (d) => { const t = d == null || d === "" ? NaN : +new Date(d); return isNaN(t) ? "–" : UHR.format(t); };
const zz = (n) => String(n).padStart(2, "0");                            // zweistellig
const schnitt = (a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };   // Mittel der vorhandenen Werte, sonst null
const dauer = (min) => { const m = Math.max(0, Math.round(min)); return `${Math.floor(m / 60)}:${zz(m % 60)}`; };   // Minuten -> "3:24"
const hm = (std) => `${dauer(std * 60)} h`;                              // Stunden -> "3:24 h"
const uhr = (min) => `${zz(Math.floor(min / 60) % 24)}:${zz(min % 60)}`;   // Minuten seit Mitternacht -> "07:05"
const WTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
/* Kalenderteile in der Zeitzone von Home Assistant: Tages- und Monatszeilen der Statistik beginnen um Mitternacht HA-Zeit */
const KTZ = {};
const kalender = (t, h) => {
  const tz = (h && h.config && h.config.time_zone) || "";
  if (!(tz in KTZ)) { try { KTZ[tz] = tz ? new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }) : null; } catch (e) { KTZ[tz] = null; } }
  const f = KTZ[tz];
  if (!f) { const d = new Date(t); return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), h: d.getHours(), mi: d.getMinutes() }; }
  const p = {}; for (const x of f.formatToParts(new Date(t))) p[x.type] = +x.value;
  return { y: p.year, m: p.month - 1, d: p.day, h: p.hour % 24, mi: p.minute };
};
/* --- Statistik: eine Stelle fuer alle Abfragen ---
   statistik(h, { ids, von, bis, raster, typen, einheiten, frisch }) -> { id: [Zeilen] }, Zeiten in ms.
   Was im selben Moment fuer denselben Zeitraum gebraucht wird, geht als EINE Abfrage an Home Assistant; dieselbe Abfrage wird erst
   wiederholt, wenn es neue 5-min-Werte gibt (Zurueckblaettern auf ein Board laedt sonst alles neu). frisch = immer neu fragen.
   v1.6.0: Was erst bei "bis" anfaengt, gehoert nicht dazu. HA schickt bei Tagen und Monaten auch den, der dort beginnt: Im Zehn-Tage-Schnitt
   der Zaehler (energie-wr) steckte so der angebrochene heutige Tag. Die Zeilen gehoeren allen: nicht veraendern. */
const SQ = { warte: new Map(), da: new Map(), fach: 0 }, M5 = 300e3;
/* v1.6.0: Vorrat im Browser (Paket energie-atlas-vorrat). Kommt es als eigene Ressource, kann es einen Moment nach dem Kern da sein; ohne das Paket wird immer alles gefragt */
let vwP = null; const vorrat = () => REG.vorrat || (vwP || (vwP = new Promise((ok) => { REG.vorratDa = ok; setTimeout(ok, 1000); }))).then(() => REG.vorrat);
const mitVorrat = (f) => { const V = vorrat(); return V && V.then ? V.then(f) : Promise.resolve(f(V)); };
const sqFach = (jetzt) => { const f = Math.floor((jetzt - 20e3) / M5); if (SQ.fach !== f) { SQ.fach = f; SQ.da.clear(); if (REG.vorrat) REG.vorrat.aufraeumen(); } };   // HA schreibt neue 5-min-Werte einige Sekunden nach dem Wechsel
/* Abfrage an Home Assistant: (Sensor, Beginn, Ende) -> Zeilen; was im selben Moment gebraucht wird, in einem Zug */
const statFrage = (h, per, typen, einh, frisch) => (id, a, b) => {
  const wk = JSON.stringify([a, b, per, typen, einh || 0, !!frisch]); let g = SQ.warte.get(wk);
  if (!g || g.ids.size >= 40) {
    const n = (g = { ids: new Set() }); SQ.warte.set(wk, n);
    n.p = new Promise((ok) => { n.los = ok; setTimeout(ok, 5); }).then(() => { if (SQ.warte.get(wk) === n) SQ.warte.delete(wk);
      return h.callWS({ type: "recorder/statistics_during_period", start_time: new Date(a).toISOString(), end_time: new Date(b).toISOString(), statistic_ids: [...n.ids], period: per, types: typen, ...(einh ? { units: einh } : {}) }); });
  }
  g.ids.add(id);
  return g.p.then((r) => { const z = r && Array.isArray(r[id]) ? r[id].filter(Boolean) : []; for (const x of z) { x.start = ts(x.start); x.end = ts(x.end); } return z; });
};
const statistik = (h, o) => {
  const ids = [...new Set([].concat(o.ids || []).filter((x) => typeof x === "string" && x.trim()))], jetzt = Date.now();
  const von = +new Date(o.von), bis = o.bis == null ? jetzt : +new Date(o.bis), per = o.raster || "hour", fein = per === "hour" || per === "5minute";
  if (!ids.length || !(bis > von)) return Promise.resolve({});
  const lauf = bis > jetzt - 60e3, a = Math.floor(von / M5) * M5, b = lauf ? Math.ceil((jetzt + 1) / M5) * M5 : bis, typen = [...(o.typen || ["change", "sum"])].sort();
  const key = JSON.stringify([a, b, per, typen, o.einheiten || 0]), frag = statFrage(h, per, typen, o.einheiten, o.frisch); sqFach(jetzt);
  const hole = (id) => {
    const k = id + key, c = SQ.da.get(k); if (c && !o.frisch) return c;
    const p = mitVorrat((V) => (V ? V.reihe(h, { id, a, b, per, typen, einh: o.einheiten, lauf, frisch: o.frisch }, frag) : frag(id, a, b)));
    SQ.da.set(k, p); p.catch(() => { if (SQ.da.get(k) === p) SQ.da.delete(k); });
    return p;
  };
  return Promise.all(ids.map(hole)).then((L) => { const out = {}; ids.forEach((id, i) => { const z = L[i].filter((r) => r.start < bis && (!fein || r.start >= von)); if (z.length) out[id] = z; }); return out; });
};
/* v1.4.2: Mittelwert eines Zeitraums nach der Zeit, zu der es Daten gibt. Tages- und Monatszeilen verraten nicht, wie viele Stunden ihnen fehlen: Ein
   Sensor, den es erst ab dem 15. gibt, liefert einen ganzen Monat, der nach Zeilenlaenge gewichtet doppelt zaehlt. HA kennt die Stunden und
   rechnet den Wert selbst (eine kleine Abfrage statt 8.760 Stundenzeilen). null = HA nennt keinen, dann gilt die Zeilenlaenge. */
const mittelHA = (h, id, von, bis) => {
  const a = +new Date(von), b = +new Date(bis), k = `Ø|${id}|${a}|${b}`; if (!id || !(b > a)) return Promise.resolve(null);
  sqFach(Date.now()); let p = SQ.da.get(k);
  if (!p) {
    const frag = () => h.callWS({ type: "recorder/statistic_during_period", fixed_period: { start_time: new Date(a).toISOString(), end_time: new Date(b).toISOString() }, statistic_id: id, types: ["mean"] }).then((r) => zahl(r && r.mean));
    const n = (p = mitVorrat((V) => (V && b < Date.now() - 2 * 36e5 ? V.fest(JSON.stringify(["M", id, a, b, unit(h, id)]), id, async () => { const m = await frag(); return m == null ? [] : [{ m }]; }).then((L) => (L[0] ? L[0].m : null)) : frag())));
    SQ.da.set(k, n); n.catch(() => { if (SQ.da.get(k) === n) SQ.da.delete(k); });
  }
  return p.catch(() => null);
};
const verlaufFrage = (h) => async (ids, a, b) => {
  const r = (await h.callWS({ type: "history/history_during_period", start_time: new Date(a).toISOString(), end_time: new Date(b).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false })) || {}, out = {};
  for (const id of ids) out[id] = (Array.isArray(r[id]) ? r[id] : []).filter(Boolean).map((p) => { const s = p.lu != null ? p.lu : p.lc; return { t: s != null ? s * 1000 : Date.parse(p.last_updated || p.last_changed), v: zahl(p.s != null ? p.s : p.state) }; }).filter((p) => !isNaN(p.t)).sort((x, y) => x.t - y.t);
  return out;
};
/* Rohwerte aus dem Verlauf als Zahlen: { id: [{ t, v }] }; v = null ab einem Ausfall (Luecke). fak(id) = Umrechnung, z. B. auf W */
const historie = async (h, ids, von, bis, fak) => {
  ids = [...new Set((ids || []).filter(Boolean))]; const out = {}; if (!ids.length) return out;
  const jetzt = Date.now(), t0 = +new Date(von), t1 = bis ? +new Date(bis) : jetzt;
  const r = await mitVorrat((V) => (V && t1 > jetzt - 60e3 && t1 - t0 > 2 * 36e5 ? V.verlauf(ids, t0, t1, verlaufFrage(h)) : verlaufFrage(h)(ids, t0, t1)));
  for (const id of ids) { const f = fak ? fak(id) : 1; out[id] = f === 1 ? r[id] : r[id].map((p) => ({ t: p.t, v: p.v == null ? null : p.v * f })); }
  return out;
};
/* --- Zaehler: Ruecksprung ---
   Ein Minus ist ein Ruecksprung, wenn es gegenueber den Nachbarzeilen spuerbar ist (kein Zittern der letzten Stelle). Passt ein Sprung in
   die Gegenrichtung dazu (Aussetzer des Geraets, vertippte und berichtigte Ablesung), heben sich beide auf und zaehlen normal (paar).
   sauber(zeilen): Ruecksprung -> change = null (Luecke), rueck = Betrag. Fehlen vor einer Zeile Daten, steckt deren Verbrauch in ihr (Home
   Assistant rechnet gegen den letzten Stand): auch = Beginn der Luecke. So eine Zeile zaehlt in der Summe, aber nicht als einzelner Tag.
   von = Beginn der Abfrage: erkennt auch eine Luecke ganz am Anfang (offen: sie kann schon frueher begonnen haben; nicht bei einem neuen
   Zaehler, dessen Summe bei 0 beginnt). */
const erste = (r) => r.sum != null && r.change != null && Math.abs(r.sum - r.change) < 1e-6;   /* allererste Zeile eines Zaehlers: Zuwachs = Anfangsstand */
const sauber = (rows, von) => {
  if (!Array.isArray(rows)) return [];
  const r0 = rows[0], len = r0 ? r0.end - r0.start : 0, vorn = von != null && r0 && r0.start - von >= (len > 36e5 ? 0.9 : 1) * len && !erste(r0);
  const ab = (r, i) => (r.change == null ? null : i ? (r.start - rows[i - 1].end > 6e4 ? rows[i - 1].end : null) : vorn ? +von : null);
  if (rows.some((r, i) => ab(r, i) != null)) rows = rows.map((r, i) => { const a = ab(r, i); return a == null ? r : i ? { ...r, auch: a } : { ...r, auch: a, offen: true }; });
  if (!rows.some((r) => r.change < 0)) return rows;
  const art = new Map();
  rows.forEach((r, i) => {
    const n = -r.change; if (!(n > 0)) return;
    const nah = rows.slice(Math.max(0, i - 50), i + 51).map((q) => q.change).filter((v) => v > 0).sort((x, y) => x - y), med = nah.length ? nah[nah.length >> 1] : 0;
    if (!(n > 0.3 * med && n > 0.001 * nah.reduce((x, y) => x + y, 0))) return;
    const viel = (q) => 3 * med * (q.auch != null ? 1 + (q.start - q.auch) / (q.end - q.start) : 1);   /* Verbrauch einer Luecke ist kein Sprung zurueck */
    const g = rows.findIndex((q, k) => Math.abs(k - i) <= 50 && !art.has(k) && !erste(q) && q.change > viel(q) && q.change >= 0.9 * n && q.change <= 1.5 * n + viel(q));
    if (g >= 0) { art.set(i, "paar"); art.set(g, "paar"); } else art.set(i, "rueck");
  });
  return art.size ? rows.map((r, i) => (art.get(i) === "rueck" ? { ...r, change: null, rueck: r.change } : art.get(i) === "paar" ? { ...r, paar: true } : r)) : rows;
};
const DATUM = (o) => { const f = new Intl.DateTimeFormat("de-DE", o); return (t) => { const n = t == null || t === "" ? NaN : +new Date(t); return isNaN(n) ? "–" : f.format(n); }; }, T2 = { day: "2-digit", month: "2-digit" };
const TAG_K = DATUM(T2), TAG_J = DATUM({ ...T2, year: "numeric" }), tagZeit = DATUM({ ...T2, hour: "2-digit", minute: "2-digit" });   // "28.12.", "28.12.2026", "28.12., 14:05"
const tagKurz = (t, mitJahr) => (mitJahr ? TAG_J : TAG_K)(t);
/* Tage von a bis (ohne) b als "15.12." bzw. "15.12.–17.12."; 12 h Abstand vom Rand, falls der Browser in einer anderen Zeitzone steht als Home Assistant */
const tage = (a, b, r = Math.min(12 * 3600e3, (b - a) / 2)) => { const x = tagKurz(a + r), y = tagKurz(b - r); return x === y ? x : `${x}–${y}`; };
/* Hinweistexte zu weggelassenen Ruecksprüngen und zu Luecken, "" = nichts */
const rueckText = (rows, u) => { const R = (rows || []).filter((r) => r.rueck != null); return R.length ? `Zähler-Rücksprung ${R.length > 1 ? `(${R.length}×) ` : `am ${tagKurz(R[0].start + Math.min(12 * 3600e3, ((R[0].end || R[0].start) - R[0].start) / 2), Date.now() - R[0].start > 300 * 864e5)} `}um ${fmtKwh(Math.abs(R.reduce((s, r) => s + r.rueck, 0)))}${u ? " " + u : ""} – zählt nicht als Verbrauch` : ""; };
const bisTag = (a, b) => `bis ${tagKurz(b - Math.min(12 * 3600e3, (b - a) / 2))}`;
const lueckText = (rows) => { const R = (rows || []).filter((r) => r.auch != null); return R.length ? `${R.slice(0, 3).map((r) => (r.offen ? bisTag : tage)(r.auch, r.start)).join(", ")}${R.length > 3 ? " …" : ""} ohne Daten, im Wert danach enthalten` : ""; };
/* mehrere Reihen: [[Name, Text], …] -> "PV, Netz: Text · Akku: Text"; gilt ein Text fuer alle, steht er ohne Namen da */
const hinweise = (L) => { const M = new Map(); for (const [n, t] of L) if (t) M.set(t, [...(M.get(t) || []), n]); return [...M].map(([t, n]) => (n.length === L.length || !n.some(Boolean) ? t : `${n.filter(Boolean).join(", ")}: ${t}`)).join(" · "); };
const hinwZeile = (t) => (t ? `<div class="ea-hz">${esc(t)}</div>` : "");
/* Zusatz hinter einer Summe, der etwas fehlt (Regel 6) */
const ohne = (namen) => (namen && namen.length ? ` <span class="ea-hin" title="${esc("ohne Daten: " + namen.join(", "))}">· ohne ${namen.length === 1 ? esc(namen[0]) : namen.length}</span>` : "");
/* Zaehlerstaende als fortlaufende Reihe [{ t, s: Summe, st: Stand }] ohne Ruecksprünge (Jahres- und Vertragsmodule); live = aktueller Stand */
const staende = (rows, live) => {
  const L = (rows || []).filter((r) => r && r.sum != null).sort((a, b) => a.end - b.end), jetzt = Date.now();
  const Z = sauber(L.map((r, i) => ({ start: r.start, end: r.end, change: i ? r.sum - L[i - 1].sum : 0 }))), pts = []; let s = L.length ? L[0].sum : 0;
  L.forEach((r, i) => { s += Z[i].change || 0; pts.push({ t: Math.min(r.end, jetzt), s, st: r.state }); });
  pts.rueck = Z.filter((z) => z.rueck != null);
  const e = pts[pts.length - 1];
  /* v1.3.4: neue Ablesung: gibt es schon eine Zeile bis "jetzt", dort eintragen, sonst als eigener Punkt */
  if (e && live != null && e.st != null && live > e.st) { const n = e.s + (live - e.st); if (jetzt - e.t > 60e3) pts.push({ t: jetzt, s: n, st: live, live: true }); else { e.s = n; e.st = live; } }
  return pts;
};
/* Stand einer solchen Reihe zur Zeit t, zwischen zwei Punkten geradlinig. Vor dem ersten Punkt null, nach dem letzten dessen Stand. rand = seltene
   Ablesungen: so viele ms darf ueber die Enden hinaus mit dem Tagesverbrauch der naechsten 60 Tage weitergerechnet werden, danach null. */
const standBei = (pts, t, rand = 0) => {
  const n = pts.length, e = pts[n - 1]; if (n < (rand ? 2 : 1)) return null;
  const rate = (i, dir) => { let j = i; while (pts[j + dir] && Math.abs(pts[j].t - pts[i].t) < 60 * 864e5) j += dir; return j === i ? 0 : Math.abs(pts[j].s - pts[i].s) / Math.abs(pts[j].t - pts[i].t); };
  if (t < pts[0].t) return pts[0].t - t > rand ? null : pts[0].s - rate(0, 1) * (pts[0].t - t);
  if (t >= e.t) return !rand || t === e.t ? e.s : t - e.t > rand ? null : e.s + rate(n - 1, -1) * (t - e.t);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].t <= t) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi]; return b.t === a.t ? a.s : a.s + ((b.s - a.s) * (t - a.t)) / (b.t - a.t);
};
/* Verbrauch zwischen zwei Zeitpunkten; null, wenn einer der beiden ausserhalb liegt */
const zuwachs = (pts, t0, t1, rand) => { const a = standBei(pts, t0, rand), b = standBei(pts, t1, rand); return a == null || b == null ? null : Math.max(0, b - a); };
/* Verbrauch je Kalendermonat ab Monat m (0–11) des Jahres y: { id: { "2026-11": { v, rueck, auch } } } (HA-Zeit). Die letzten 13 Monate aus
   Tageswerten, aeltere aus Monatswerten; ein Monat mit Ruecksprung wird aus seinen Tagen gerechnet, statt ganz wegzufallen.
   auch = erster fehlender Monat davor: Sein Verbrauch steckt in diesem Monat (HA rechnet gegen den letzten Stand). */
const monatswerte = async (h, ids, y, m, einheiten) => {
  ids = [...new Set((ids || []).filter(Boolean))];
  const n = kalender(Date.now(), h), q1 = y * 12 + m, q0 = Math.max(q1, (n.y - 1) * 12 + n.m), an = (q, tage) => new Date(Math.floor(q / 12), q % 12, 1 + tage).getTime(), out = {};
  const mon = (r) => { const d = kalender(r.start, h); return d.y * 12 + d.m; };
  const [T, M] = await Promise.all([statistik(h, { ids, von: an(q0, -2), raster: "day", einheiten }), q1 < q0 ? statistik(h, { ids, von: an(q1, -2), bis: an(q0, 2), raster: "month", einheiten }) : {}]);
  /* v1.4.1: Tage der Monate mit Ruecksprung in einem Rutsch (vorher eine Abfrage nach der anderen) */
  const MS = {}, RT = new Map(); for (const id of ids) MS[id] = sauber(M[id]);
  await Promise.all(ids.flatMap((id) => MS[id].filter((r) => { const q = mon(r); return r.rueck != null && q >= q1 && q < q0; }).map(async (r) => RT.set(r, (await statistik(h, { ids: [id], von: r.start, bis: r.end - 1, raster: "day", einheiten }))[id]))));
  for (const id of ids) {
    const je = new Map(), lege = (r, q) => { const o = je.get(q) || { v: null, rueck: 0 }; je.set(q, o); if (r.rueck != null) o.rueck += r.rueck; else if (r.change != null) o.v = (o.v || 0) + r.change; };
    for (const r of MS[id]) { const q = mon(r); if (q < q1 || q >= q0) continue;
      if (r.rueck == null) lege(r, q); else for (const t of sauber(RT.get(r))) lege(t, q); }
    for (const r of sauber(T[id])) { const q = mon(r); if (q >= q0) lege(r, q); }
    const o = (out[id] = {}); let vor = null;
    for (const q of [...je.keys()].sort((x, z) => x - z)) { const x = je.get(q); if (vor != null && q - vor > 1) x.auch = vor + 1; vor = q; o[`${Math.floor(q / 12)}-${q % 12}`] = x; }
  }
  return out;
};
const NA = { text: "–", metric: null };
const QI = { db: "mdi:server", ha: "mdi:home", warn: "mdi:home-alert", load: "mdi:timer-sand" };
/* v1.4.0: kleines Warnzeichen, wenn einem Wert etwas fehlt (Text im Tooltip) */
const hinw = (t) => `<span class="hw" title="${esc(t)}"><ha-icon icon="mdi:alert-outline"></ha-icon></span>`;
const qIcon = (k, tip, col, lbl) => `<span class="qi${k === "warn" ? " w" : ""}" title="${esc(tip)}">${col ? `<i style="background:${esc(col)}"></i>` : ""}<ha-icon icon="${QI[k] || QI.ha}"></ha-icon>${lbl ? esc(lbl) : ""}</span>`;

/* ---------- Transparenz (Prozentfelder -> CSS-Variablen; leer = bisheriger Wert) ---------- */
const pct = (x) => { if (x === "" || x == null) return null; const v = Number(x); return isNaN(v) ? null : Math.min(100, Math.max(0, v)) / 100; };
const GLAS_VARS = [["glas_deckkraft", "--ea-glas"], ["kachel_deckkraft", "--ea-kachel"], ["rand_deckkraft", "--ea-rand"], ["kachel_rand_deckkraft", "--ea-krand"]];
function glasVars(el, o, keys) { let any = false; for (const [k, v] of GLAS_VARS) if (keys.includes(k)) { const p = pct(o && o[k]); if (p != null) { el.style.setProperty(v, p); any = true; } }
  if (keys.includes("kachel_deckkraft")) { const p = pct(o && o.kachel_deckkraft); if (p != null) el.style.setProperty("--ea-kbf", p === 0 ? "none" : "blur(var(--ea-blur,10px))"); }
  return any; }
const kd = (o) => { const p = pct(o && o.deckkraft); return p == null ? "" : ` style="--ea-kachel:${p};--ea-kbf:${p === 0 ? "none" : "blur(var(--ea-blur,10px))"}"`; };
/* v0.15: Farben (Karte, Kacheln, Text) und Milchglas – leer = bisheriges Aussehen */
const rgbOf = (x) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(x || "").trim()); if (!m) return null; let h = m[1]; if (h.length === 3) h = h.split("").map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(","); };
function farbVars(el, o) {
  if (!el || !o) return false;
  const kr = rgbOf(o.hintergrund_farbe), kk = rgbOf(o.kachel_farbe), tx = rgbOf(o.textfarbe), rr = rgbOf(o.rand_farbe), ak = rgbOf(o.akzent_farbe), mi = pct(o.milch);
  if (kr) el.style.setProperty("--ea-rgb", kr);
  if (kk) el.style.setProperty("--ea-krgb", kk);
  if (rr) el.style.setProperty("--ea-rrgb", rr);
  if (ak) el.style.setProperty("--ea-akzent", `rgb(${ak})`);
  if (tx) { el.style.setProperty("--ea-text", `rgb(${tx})`); el.style.setProperty("--ea-tr", `rgba(${tx},0.12)`); el.style.setProperty("--ea-tr2", `rgba(${tx},0.2)`); }
  if (mi != null) { el.style.setProperty("--ea-milch", (mi * 0.45).toFixed(3)); el.style.setProperty("--ea-hell", (1 + mi * 0.25).toFixed(3)); el.style.setProperty("--ea-sat", (1 - mi * 0.5).toFixed(3)); }
  return !!(kk || rr);
}
/* Themen-Pakete haben eigene Kacheln (.inner/.tile/.drive) – nur wenn Transparenz eingestellt ist, wird sie dort uebernommen */
/* v0.16: Kachel-Unschaerfe folgt der Deckkraft (0 = aus) und der Karten-Unschaerfe; Rahmenfarbe einstellbar */
const OVR_BODY = `{ background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)) !important; border-color: rgba(var(--ea-rrgb,255,255,255),var(--ea-krand, 0.10)) !important;
  backdrop-filter: var(--ea-kbf, blur(var(--ea-blur,10px))) !important; -webkit-backdrop-filter: var(--ea-kbf, blur(var(--ea-blur,10px))) !important; }`;
/* v0.16: nur wenn Text- oder Akzentfarbe gesetzt ist – Schrift, SVG-Beschriftung ohne eigene Farbe, Titel-Icons */
const OVR_B_CSS = `.w, .glass { color: var(--ea-schrift) !important; } .w svg text:not([fill]), .glass svg text:not([fill]) { fill: var(--ea-schrift); } .title ha-icon { color: var(--ea-akzent,#000080) !important; }`;
const _sheets = {};
const RUHT_CSS = ":host(.ea-ruht) *, :host(.ea-ruht) *::before, :host(.ea-ruht) *::after { animation-play-state: paused !important; }";   // Module mit eigenem Schattenbaum; die uebrigen (Kacheln ...) stehen im CSS der Card
/* v1.5.2: Wer im System „Bewegung reduzieren“ einstellt, bekommt stehende Bilder; die Werte laufen weiter. Vorher hielten sich nur Heizung und Allrounder daran */
const STILL = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false }, stillAn = () => !!STILL.matches;
const STILL_CSS = "@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } .liq::before { display: none; } }";
function adoptCss(sr, key, css) {
  if (!sr) return; const f = sr.__ea || (sr.__ea = {}); if (f[key]) return; f[key] = true;
  try { if (!_sheets[key]) { _sheets[key] = new CSSStyleSheet(); _sheets[key].replaceSync(css); } sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, _sheets[key]]; }
  catch (e) { const st = document.createElement("style"); st.textContent = css; sr.appendChild(st); }
}
/* v0.18: welche Klassen eines Pakets Glaskacheln sind - nur diese bekommen den Override (vorher jedes .tile/.inner, z. B. auch die Klima-Raumkacheln).
   Neue Pakete: Klasse ea-glas an die Kachel oder REG.glas[type] = ".meine-kachel" setzen. */
const GLAS_SEL = [[/^(wx|energie|net|mst|wr|slc|sig|fin|yaml|klima)-/, ".inner"], [/^(zaehler|strom|vertrag|aq)-|^eingabe$/, ".tile"], [/^backup-/, ".drive"], [/^heiz-/, ".f"], [/^lzs-/, ".col, .card"],
  [/^(allround-kacheln|sankey|flow-grid|stacked-area|hydronic-flow|tree-flow)$/, ".inner, .tile"]];
const glasSel = (t) => { const r = REG.glas && REG.glas[t]; if (r != null) return r; for (const [re, s] of GLAS_SEL) if (re.test(t || "")) return s; return ""; };
const adoptGlas = (sr, t) => { const s = glasSel(t); adoptCss(sr, "glas:" + s, `${s ? s + ", " : ""}.ea-glas ${OVR_BODY}`); };

/* ===================== v1.5.0: gemeinsames Aussehen der Themen-Module =====================
   Ein Paket nennt die Bausteine, die es braucht, und schreibt danach nur noch, was bei ihm anders ist: stil("grund", "werte") + `…`.
   Vorher stand jeder dieser Bloecke in bis zu 13 Paketen. --ea-schrift (Textfarbe mit Ausweichwert) setzt der Kartenrahmen, siehe CSS. */
const SCHRIFT = "font-family:var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif));";
const GLAS = (deck, rand) => `background:rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,${deck})); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,${rand}));`;
const CSS_TEILE = {
  grund: `
  :host { display:block; }
  .glass { color:var(--ea-schrift); box-sizing:border-box; ${SCHRIFT} }
  .title { display:flex; align-items:center; justify-content:center; gap:8px; font-size:15px; font-weight:600; margin-bottom:10px; }
  .title ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
  .sub { font-size:11px; opacity:.6; text-align:center; margin-top:6px; }
  .num { font-variant-numeric:tabular-nums; }
  .err { color:#a11a1a; font-size:13px; }
  .load { opacity:.6; font-size:13px; text-align:center; padding:12px; }`,
  werte: `
  .inner { ${GLAS(0.05, 0.1)} border-radius:12px; }
  .kl { font-size:12px; opacity:.72; }
  .kv { font-size:18px; font-weight:700; }`,
  diagramm: `
  svg text { fill:var(--ea-schrift); font-size:11px; }
  .chartw { position:relative; }
  .tip { position:absolute; pointer-events:none; background:rgba(var(--ea-krgb,255,255,255),0.9); border:1px solid var(--ea-tr2,rgba(0,0,0,0.1)); border-radius:8px;
    padding:6px 8px; font-size:12px; white-space:nowrap; display:none; box-shadow:0 4px 14px rgba(0,0,0,0.15); z-index:2; }
  .tip b { display:block; margin-bottom:2px; }
  .tip i { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; }`,
  legende: `
  .legend { display:flex; justify-content:center; gap:14px; flex-wrap:wrap; font-size:12px; margin-top:6px; }
  .legend span { display:inline-flex; align-items:center; gap:6px; }
  .legend i { width:12px; height:6px; border-radius:2px; display:inline-block; }`,
  pillen: `
  .pills { display:flex; flex-wrap:wrap; gap:6px; }
  .pill { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:12px; font-size:12px; font-weight:600;
    background:rgba(var(--ea-krgb,255,255,255),0.45); border:1px solid rgba(var(--ea-rrgb,255,255,255),0.45); white-space:nowrap; }
  .pills .pill { white-space:normal; max-width:100%; box-sizing:border-box; overflow-wrap:anywhere; }
  .pill ha-icon { --mdc-icon-size:15px; }
  .pill.ok { color:#1b6b1b; } .pill.warn { color:#a35200; } .pill.bad { color:#a11a1a; background:rgba(255,205,205,0.6); }`,
  balken: `
  .hb { height:6px; border-radius:3px; background:var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; }
  .hb i { display:block; height:100%; border-radius:3px; transition:width .8s; }`,
  bidi: `
  .bidi { position:relative; height:6px; border-radius:3px; background:var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; }
  .bidi::after { content:""; position:absolute; left:50%; top:-2px; bottom:-2px; width:1px; background:var(--ea-text,rgba(0,0,0,0.35)); opacity:.4; }
  .bidi i { position:absolute; top:0; bottom:0; border-radius:3px; transition:all .6s; }`,
  box: `
  .box { padding:8px 10px; display:flex; flex-direction:column; }
  .box .kv { font-size:16px; }`,
  liste: `
  .list { padding:4px 12px; }
  .it { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; font-size:13px; }
  .it + .it { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
  .it span:first-child { opacity:.75; }
  .it b { text-align:right; font-variant-numeric:tabular-nums; }`,
  kennzahl: `
  .side { display:flex; flex-direction:column; gap:10px; }
  .kpis { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .kpi { padding:10px 12px; display:flex; align-items:center; gap:10px; }
  .ring { width:42px; height:42px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center; background:conic-gradient(var(--c) calc(var(--p) * 1%), var(--ea-tr,rgba(0,0,0,0.08)) 0); position:relative; }
  .ring::after { content:""; width:32px; height:32px; border-radius:50%; background:rgba(var(--ea-krgb,255,255,255),0.75); position:absolute; }
  .ring ha-icon { position:relative; z-index:1; --mdc-icon-size:18px; color:var(--c); }
  .ico { width:42px; height:42px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center; background:rgba(var(--ea-krgb,255,255,255),0.55); }
  .ico ha-icon { --mdc-icon-size:22px; color:var(--c); }`,
  /* v1.3.5: schmale Kennzahlen (Tablet hochkant): Zahl und Einheit bleiben in einer Zeile */
  kennzahl_eng: `
  .kpis { container-type:inline-size; } .kpi .kv { white-space:nowrap; }
  @container (max-width: 320px) { .kpi { padding:8px; gap:7px; } .kpi .kv { font-size:15px; } .kpi .ring { width:34px; height:34px; } .kpi .ring::after { width:26px; height:26px; } .kpi .ring ha-icon { --mdc-icon-size:16px; } }`,
  fluss: `
  .hero { display:grid; gap:14px; align-items:stretch; }
  .compact .hero { grid-template-columns:1fr; gap:10px; }
  .flow { position:relative; }
  .flow svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
  .ln { fill:none; stroke-width:2; vector-effect:non-scaling-stroke; opacity:.22; }
  .ln.on { opacity:1; stroke-width:4; stroke-linecap:round; stroke-dasharray:0.1 13; animation:eafluss linear infinite; }
  .ln.on.rev { animation-direction:reverse; }
  @keyframes eafluss { to { stroke-dashoffset:-26.2; } }
  .node { position:absolute; transform:translate(-50%, calc(var(--s) / -2)); display:flex; flex-direction:column; align-items:center; text-align:center; }
  .circ { width:var(--s); height:var(--s); border-radius:50%; display:flex; align-items:center; justify-content:center; background:rgba(var(--ea-krgb,255,255,255),var(--ea-kreis,0.82)); backdrop-filter:var(--ea-kbf,blur(6px)); -webkit-backdrop-filter:var(--ea-kbf,blur(6px));
    border:3px solid var(--c); box-shadow:0 0 0 4px rgba(255,255,255,0.15), 0 0 18px -6px var(--c); position:relative; }
  .circ ha-icon { color:var(--c); }
  .nv { font-weight:700; white-space:nowrap; }
  .nl { opacity:.75; white-space:nowrap; }`,
  zelle: `
  .liq { position:absolute; left:4px; right:4px; bottom:4px; border-radius:7px; transition:height .8s, background .8s; overflow:hidden; }
  .liq::after { content:""; position:absolute; inset:0; background:linear-gradient(90deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 45%, rgba(255,255,255,0.18)); }
  .liq.chg::before, .liq.dis::before { content:""; position:absolute; inset:0; background:linear-gradient(0deg, rgba(255,255,255,0), rgba(255,255,255,0.45), rgba(255,255,255,0)) no-repeat top/100% 40%; }
  .liq.chg::before { animation:eaauf 2.2s linear infinite; } .liq.dis::before { animation:eaab 2.2s linear infinite; }
  @keyframes eaauf { from { transform:translateY(100%) } to { transform:translateY(-40%) } }   /* v1.4.1: transform statt top - kein Layout je Bild */
  @keyframes eaab { from { transform:translateY(-40%) } to { transform:translateY(100%) } }
  .pct { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:18px; font-weight:800; text-shadow:0 0 5px rgba(255,255,255,0.95); }`,
  /* Tafel: Kacheln mit Ueberschrift, Wert und Vergleich, dazu Tabellen (Strom, Zaehler, Aquarium) */
  tafel: `
  .tiles { display:grid; gap:8px; }
  .tile { ${GLAS(0.05, 0.1)} border-radius:12px; padding:10px 12px; min-width:0; }
  .tile h4 { margin:0 0 6px; font-size:13px; font-weight:600; display:flex; align-items:center; gap:6px; }
  .tile h4 ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); flex:none; }
  .val { font-size:22px; font-weight:600; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .val small { font-size:11px; font-weight:400; opacity:.7; margin-left:3px; }
  .cmp { font-size:11px; opacity:.85; }
  .good { color:#1b7a1b; } .bad { color:#a11a1a; } .neutral { opacity:.6; }
  svg { display:block; }
  .compact .title { font-size:14px; margin-bottom:8px; }
  .compact .tiles { grid-template-columns:1fr 1fr; gap:6px; }
  .compact .tile { padding:8px 8px; }`,
  tabelle: `
  .bar { height:6px; border-radius:3px; background:var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; margin-top:8px; }
  .bar > div { height:100%; background:var(--ea-akzent,#000080); border-radius:3px; }
  .scroll { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }
  th, td { padding:8px 6px; font-size:13px; text-align:right; white-space:nowrap; }
  th { font-weight:600; font-size:12px; opacity:.7; border-bottom:1px solid var(--ea-tr2,rgba(0,0,0,0.15)); }
  td:first-child, th:first-child { text-align:left; }
  tr + tr td { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
  td .d { display:block; font-size:10px; font-weight:400; }
  .compact .tile h4 { font-size:12px; margin-bottom:4px; }
  .compact .cmp { font-size:10px; }
  .compact .legend { font-size:11px; gap:8px; }
  .compact th, .compact td { padding:6px 3px; font-size:12px; }
  .compact th { font-size:11px; }`,
  tage: `
  .stats { display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; margin-bottom:8px; }
  .compact .stats { grid-template-columns:1fr 1fr; }
  .stats > div { padding:8px 10px; display:flex; flex-direction:column; }
  .stats .kv { font-size:16px; }`,
};
const stil = (...namen) => namen.map((n) => CSS_TEILE[n]).join("");

/* ---------- Zeiträume (letzte X / Kalender / fester Monat oder Jahr) ---------- */
const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const MONL = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
function resolveRange(spec) {
  if (!spec) return null;
  const now = Date.now(), N = new Date(now), Y = N.getFullYear(), M = N.getMonth();
  const day0 = (y, m, d) => new Date(y, m, d).getTime(), today = day0(Y, M, N.getDate());
  const wk = (() => { const x = new Date(today); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); })();
  /* v1.1.3: ein Zeitraum, der erst in der Zukunft beginnt (y:2099), ist ungueltig – vorher Start nach Ende und "live" */
  /* v1.1.7: live heisst "Ende noch nicht erreicht" (vorher galt ein Zeitraum noch 60 s nach seinem Ende als live – "gestern" um 00:00:30 zeigte den aktuellen Wert statt Ø) */
  /* v1.4.2: t1 = null heisst "bis jetzt" (heute, diese Woche, letzte X) und ist immer live. Ein festes Ende (Mitternacht) gehoert nicht mehr zum
     Zeitraum: Genau um 00:00:00,000 galt "gestern" sonst noch als laufend und zeigte den aktuellen Wert statt Ø. */
  const R = (t0, t1, label, rolling) => (t0 > now ? null : { t0, t1: t1 == null ? now : Math.min(t1, now), label, live: t1 == null || t1 > now, rolling: !!rolling });
  let m;
  if ((m = /^last:(\d+)(h|d|mo)$/.exec(spec))) {
    const n = +m[1]; if (!(n > 0)) return null;
    if (m[2] === "h") return R(now - n * 3600e3, null, `letzte ${n} h`, true);
    if (m[2] === "d") return R(now - n * 864e5, null, `letzte ${n} Tage`, true);
    const x = new Date(now), tag = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() - n); x.setDate(Math.min(tag, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));   /* v1.1.2: 31.03. - 1 Monat = 28.02., nicht 03.03. */
    return R(x.getTime(), null, `letzte ${n} Monate`, true);
  }
  switch (spec) {
    case "today": return R(today, null, "heute");
    case "yesterday": return R(day0(Y, M, N.getDate() - 1), today, "gestern");
    case "week": return R(wk, null, "diese Woche");
    case "lastweek": { const x = new Date(wk); x.setDate(x.getDate() - 7); return R(x.getTime(), wk, "letzte Woche"); }
    case "month": return R(day0(Y, M, 1), null, "dieser Monat");
    case "lastmonth": return R(day0(Y, M - 1, 1), day0(Y, M, 1), `${MONL[(M + 11) % 12]} ${M ? Y : Y - 1}`);
    case "year": return R(day0(Y, 0, 1), null, `${Y}`);
    case "lastyear": return R(day0(Y - 1, 0, 1), day0(Y, 0, 1), `${Y - 1}`);
  }
  if ((m = /^m:(\d{4})-(\d{1,2})$/.exec(spec))) { const y = +m[1], mo = +m[2] - 1; if (mo < 0 || mo > 11) return null; return R(day0(y, mo, 1), day0(y, mo + 1, 1), `${MONL[mo]} ${y}`); }
  if ((m = /^y:(\d{4})$/.exec(spec))) return R(day0(+m[1], 0, 1), day0(+m[1] + 1, 0, 1), m[1]);
  if ((m = /^d:(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(spec))) { const y = +m[1], mo = +m[2] - 1, d = +m[3]; if (mo < 0 || mo > 11 || d < 1 || new Date(y, mo, d).getMonth() !== mo) return null; return R(day0(y, mo, d), day0(y, mo, d + 1), `${d}. ${MONL[mo]} ${y}`); }
  return null;
}
function rangeOpts() {
  const N = new Date(), Y = N.getFullYear(), o = [];
  for (const [v, l] of [["last:24h", "letzte 24 h"], ["last:48h", "letzte 48 h"], ["last:7d", "letzte 7 Tage"], ["last:30d", "letzte 30 Tage"], ["last:90d", "letzte 90 Tage"], ["last:12mo", "letzte 12 Monate"],
    ["today", "heute"], ["yesterday", "gestern"], ["week", "diese Woche"], ["lastweek", "letzte Woche"], ["month", "dieser Monat"], ["lastmonth", "letzter Monat"], ["year", "dieses Jahr"], ["lastyear", "letztes Jahr"]]) o.push([v, l]);
  for (let i = 0; i < 24; i++) { const d = new Date(Y, N.getMonth() - i, 1); o.push([`m:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, `Monat: ${MONL[d.getMonth()]} ${d.getFullYear()}`]); }
  for (let y = Y; y > Y - 6; y--) o.push([`y:${y}`, `Jahr: ${y}`]);
  return o;
}
/* ---------- v1.1.7: gemeinsame Zeitraumauswertung (Graph, Kachel, Matrix, Gauge) ----------
   HA richtet day/month-Abfragen auf Kalendergrenzen aus und liefert bei hour/5minute jede Zeile, deren BEGINN im
   Fenster liegt – auch wenn sie danach weiterlaeuft. Vorher wurde jede gelieferte Zeile voll gezaehlt (15. Juni im
   Monatsraster = ganzer Juni, Messung am 1. Juli zaehlte zum Juni, laufender Monat ohne die letzten Minuten).
   Jetzt zaehlen nur Zeilen, die VOLLSTAENDIG im Zeitraum liegen. Die Raender werden mit dem naechstfeineren Raster
   aufgefuellt (Tag -> Stunde -> 5 min). Wo es keine feinen Daten mehr gibt (5-min-Statistik nur ca. 10 Tage), bleibt
   der Rand eine Luecke – nichts wird hochgerechnet oder anteilig verteilt (Entscheidung 14.12.2026).
   Mittelwerte werden nach Dauer gewichtet (Sommerzeit-Tag 23 h / 25 h). */
const ZR_PER = ["month", "day", "hour", "5minute"];
const ZR_MIN = { month: 28 * 864e5, day: 23 * 3600e3, hour: 3600e3, "5minute": 300e3 };
async function zrZeilen(h, id, t0, t1, ab, types, einheiten) {
  const out = [], luecken = [], innen = [];
  const schritt = async (a, b, li) => {
    if (!(b > a)) return;
    const per = ZR_PER[li];
    if (!per) { luecken.push([a, b]); return; }
    if (b - a < ZR_MIN[per]) return schritt(a, b, li + 1);
    const rows = ((await statistik(h, { ids: [id], von: a, bis: b, raster: per, typen: types, einheiten }))[id] || []).filter((r) => r.start >= a && r.end <= b).sort((x, y) => x.start - y.start);
    if (!rows.length) return schritt(a, b, li + 1);
    /* v1.4.0: ein Monat mit Zaehler-Ruecksprung wird aus seinen Tagen gerechnet, statt ganz wegzufallen (wie in monatswerte) */
    if (per === "month" && types.includes("change") && steigt(h, id)) for (const r of sauber(rows)) if (r.rueck != null) {
      const T = ((await statistik(h, { ids: [id], von: r.start, bis: r.end, raster: "day", typen: types, einheiten }))[id] || []).filter((x) => x.start >= r.start && x.end <= r.end);
      if (T.length) rows.splice(rows.findIndex((x) => x.start === r.start), 1, ...T);
    }
    for (let i = 0; i < rows.length; i++) {
      /* v1.1.8: Luecke ZWISCHEN zwei Zeilen (fehlende Stunde/Tag) erkennen. Nicht feiner nachfragen: Die Zeile danach
         enthaelt als change schon den Verbrauch der Luecke (HA rechnet gegen die letzte Summe) – feinere Werte waeren doppelt.
         Stattdessen sichtbar machen (Hinweis) statt still einer Stunde zuzuschlagen. */
      if (i && rows[i].start > rows[i - 1].end) innen.push([rows[i - 1].end, rows[i].start]);
      out.push(rows[i]);
    }
    await Promise.all([schritt(a, rows[0].start, li + 1), schritt(rows[rows.length - 1].end, b, li + 1)]);   /* v1.4.0: beide Raender zugleich */
  };
  const L0 = Math.max(0, ZR_PER.indexOf(ab)), haupt = schritt(t0, t1, L0);
  /* v1.6.0: Die Raender (heute in Stunden, laufende Stunde in 5 min) gehen gleich mit hinaus. Vorher wartete jedes feinere Raster auf die Antwort des groeberen */
  { const vorab = (a, b, li) => { if (li > L0 && b - a >= ZR_MIN[ZR_PER[li]]) statistik(h, { ids: [id], von: a, bis: b, raster: ZR_PER[li], typen: types, einheiten }).catch(() => 0); };
    const d = new Date(t1), e = new Date(t0), h1 = Math.floor(t1 / 36e5) * 36e5, h0 = Math.ceil(t0 / 36e5) * 36e5, d1 = +new Date(d.getFullYear(), d.getMonth(), d.getDate()), d0 = +new Date(e.getFullYear(), e.getMonth(), e.getDate() + (e.getHours() || e.getMinutes() || e.getSeconds() || e.getMilliseconds() ? 1 : 0));
    if (t1 > Date.now() - 60e3) { if (d1 >= t0) vorab(d1, t1, 2); if (h1 >= t0) vorab(h1, t1, 3); }
    if (d0 < t1) vorab(t0, d0, 2); if (h0 < t1 && Date.now() - t0 < 9 * 864e5) vorab(t0, h0, 3); }
  await haupt;
  out.sort((x, y) => x.start - y.start); innen.sort((x, y) => x[0] - y[0]);
  /* Luecken unter 5 min (laufendes 5-min-Raster, Sekundenrest) sind keine fehlende Genauigkeit */
  return { rows: out, raender: luecken.filter(([a, b]) => b - a >= 3600e3), luecke: luecken.reduce((s, [a, b]) => s + (b - a >= 300e3 ? b - a : 0), 0),
    innen: innen.reduce((s, [a, b]) => s + (b - a), 0), innenAb: innen.length ? innen[0][0] : null };
}
/* Zusammenfassen gelieferter Zeilen: change = Summe, mean = nach Dauer gewichtet, min/max ueber die Zeilen */
function zrWert(rows, kind) {
  if (kind === "change") { const x = rows.filter((r) => r.change != null); return x.length ? x.reduce((s, r) => s + r.change, 0) : null; }
  if (kind === "max" || kind === "min") {
    const x = rows.map((r) => (kind === "max" ? r.max ?? r.mean : r.min ?? r.mean)).filter((y) => y != null);
    return !x.length ? null : kind === "max" ? Math.max(...x) : Math.min(...x);
  }
  let sw = 0, sd = 0;
  for (const r of rows) { const v = r.mean != null ? r.mean : r.state; if (v == null) continue; const d = r.end - r.start; if (d > 0) { sw += v * d; sd += d; } }
  return sd ? sw / sd : null;
}
/* Mittelwert eines Zeitraums, in jedem Modul derselbe: aus Stundenwerten; ueber 3 Tage von HA gerechnet (mittelHA), sonst nach Zeilenlaenge */
const mittelwert = async (h, id, t0, t1) => {
  const ab = zrStart(t1 - t0), v = ab === "hour" ? null : await mittelHA(h, id, t0, t1);
  return v != null ? v : zrWert((await zrZeilen(h, id, t0, t1, ab, ["mean", "min", "max"])).rows, "mean");
};
/* Regel 5: Bei einem Zaehler, der nur steigen kann, ist ein Minus ein Ruecksprung. "total" (z. B. Saldo aus Bezug und Einspeisung) darf fallen. */
const steigt = (h, id) => { const s = st(h, id); return !!s && s.attributes.state_class === "total_increasing"; };
const zrStart = (span) => (span > 400 * 864e5 ? "month" : span > 3 * 864e5 ? "day" : "hour");
/* Statistik-Werte über einen Zeitraum (Verbrauch eines Zählers, Mittel/Min/Max), gecacht für alle Karten */
const STAT = {
  c: {},
  get(h, id, spec, kind, mod) {
    if (!id || !spec) return null;
    const key = `${id}|${spec}|${kind}`, now = Date.now();
    let e = this.c[key];
    if (!e) e = this.c[key] = { v: undefined, subs: new Set() };
    if (mod) e.subs.add(mod);   /* v1.1.7: nach dem Abruf neu zeichnen, auch ohne weiteres HA-Update */
    if (e.at && now - e.at < e.ttl) {
      /* v1.1.7: Fehlerpause gilt immer; sonst nur Kalender-Zeitraeume auf Verschiebung pruefen. 1.1.6 verglich auch bei
         rollenden Fenstern ("letzte 24 h") den Beginn – der aendert sich jede Sekunde: 21 statt 1 Abruf bei 20 Updates */
      if (e.err) return e.v;
      const R0 = resolveRange(spec);
      if (!R0 || R0.rolling || (R0.t0 === e.t0 && !(e.live && !R0.live))) return e.v;   /* live -> abgeschlossen: einmal bis zum echten Ende */
    }
    if (!e.loading) { e.loading = true; this.load(h, id, spec, kind, e); }
    return e.v;
  },
  async load(h, id, spec, kind, e) {
    try {
      const R = resolveRange(spec); if (!R) { e.v = null; e.hin = ""; e.ttl = 3600e3; e.err = false; return; }
      e.t0 = R.t0; e.live = R.live;
      const r = kind === "change" ? await verbrauch(h, id, R.t0, R.t1, { frei: true }) : { v: kind === "mean" ? await mittelwert(h, id, R.t0, R.t1)
        : zrWert((await zrZeilen(h, id, R.t0, R.t1, zrStart(R.t1 - R.t0), ["mean", "min", "max"])).rows, kind) };
      e.v = r.v; e.hin = r.hin || ""; e.err = false;   /* v1.4.0: fehlt dem Verbrauch etwas, sagt die Kachel das dazu */
      /* v1.4.2: gerade erst zu Ende ("gestern" kurz nach Mitternacht): Die letzten Minuten schreibt HA erst danach. 1 min nach dem Ende noch einmal
         laden wie der Graph – vorher fehlten sie eine Stunde lang. */
      const rest = R.t1 + 60e3 - Date.now(); e.ttl = R.live ? 5 * 60e3 : rest > 0 ? rest : 3600e3;
    } catch (err) { e.v = null; e.hin = `Statistik nicht abrufbar: ${err.message || err}`; e.ttl = 60e3; e.err = true; } finally {
      e.at = Date.now(); e.loading = false;
      for (const m of e.subs) { if (m._gone) e.subs.delete(m); else sofort(m); }
    }
  },
  /* Hinweis zu einem Wert (leer = vollstaendig) */
  hin(id, spec, kind) { const e = this.c[`${id}|${spec}|${kind}`]; return (e && e.hin) || ""; },
  /* v1.3.3: Modul austragen, wenn seine Card entfernt wird. Vorher blieb es (und über sein Element die ganze Card) im
     Speicher, bis für denselben Zeitraum wieder geladen wurde – wurde die Ansicht nicht mehr geöffnet, für immer. */
  ab(mod) { for (const k in this.c) this.c[k].subs.delete(mod); },
};

/* --- Verbrauch eines Zaehlers in einem Zeitraum: { v, hin } (hin = Hinweis, wenn etwas fehlt; frei = "total"-Zaehler darf fallen) --- */
const verbrauch = async (h, id, t0, t1, { frei, einheiten } = {}) => {
  const { rows: alle, luecke, raender } = await zrZeilen(h, id, t0, t1, zrStart(t1 - t0), ["change", "sum"], einheiten), rows = frei && !steigt(h, id) ? alle : sauber(alle), r0 = rows[0];
  /* Zaehler, den es noch nicht den ganzen Zeitraum gibt: Summe der Statistik beginnt bei 0 */
  const jung = r0 && r0.start - t0 >= 3600e3 && erste(r0), TAG = 864e5, hin = [];
  hin.push(rueckText(rows, einheiten && einheiten.energy ? einheiten.energy : unit(h, id)), jung ? `Statistik beginnt erst am ${tagKurz(r0.start, true)}` : "");
  /* Regel 6: fehlen am Rand Daten, enthaelt der erste Wert auch Verbrauch von davor bzw. es fehlt der letzte. Nachts abgeschaltete Wechselrichter
     sind kein Fall dafuer: gemeldet wird ab einem Tag oder wenn der erste Wert aus dem Rahmen faellt. */
  if (r0) for (const [a, b] of raender) {
    if (b >= t1 - 6e4) { if (b - a >= TAG) hin.push(`seit ${tagKurz(a)} keine Statistik`); }
    else if (a <= t0 + 6e4 && !jung) {
      const je = (r) => r.change / (r.end - r.start), nah = rows.slice(1, 13).map(je).filter((v) => v > 0).sort((x, y) => x - y);
      if (b - a >= TAG || (nah.length > 2 && je(r0) > 3 * nah[nah.length >> 1])) hin.push(`${bisTag(a, b)} ohne Daten, im Wert danach enthalten`);
    }
  }
  return { v: zrWert(rows, "change"), luecke, hin: hin.filter(Boolean).join(" · ") };
};
/* --- Externer DB-Server (Kartenkopf "Datenquelle"): Die Abfragen stehen im Paket energie-atlas-vorrat --- */
const vomServer = (was) => async (...x) => { const V = await vorrat(); if (!V) throw new Error("Paket energie-atlas-vorrat ist nicht geladen"); return V[was](...x); };
const dbRuf = vomServer("dbRuf"), dbWerte = vomServer("dbWerte"), dbVerbrauch = vomServer("dbVerbrauch");
/* alle Zwischenspeicher leeren: Tests, oder nach einer Korrektur in den Entwicklerwerkzeugen sofort neu fragen */
const vergiss = (nurHier) => { SQ.da.clear(); STAT.c = {}; const V = REG.vorrat; if (!V) return Promise.resolve(); V.vergiss(); return nurHier ? Promise.resolve() : V.leeren(); };
/* v1.6.0: Beim Nachpruefen fand sich eine Korrektur: Cards, die den Sensor zeigen, neu aufbauen – nicht, waehrend jemand darin tippt */
const neuZeichnen = (ids, karten) => { vergiss(true); for (const k of karten) { const x = JSON.stringify([k._config, (k._mods || []).map((y) => y.m._config)]); if (!k.shadowRoot.activeElement && [...ids].some((id) => x.includes(`"${id}"`))) k._build(); } };
const spannen = (ranges) => (Array.isArray(ranges) ? ranges : [ranges]).map((r) => (typeof r === "string" && r ? resolveRange(r) : null));
/* Quellenhinweise zu einem externen Wert (fuer qIcon) */
const dbHinweis = (name, r) => (!r ? [{ k: "load", t: `${name}: lade vom DB-Server…` }] : [r.st === "ok" ? { k: "db", ok: true, t: `${name}: DB-Server` } : r.st === "nozaehler" ? { k: "warn", w: true, t: `${name}: kein Zählerstand eingetragen · intern` }
  : { k: "warn", w: true, t: `${name}: ${r.st === "leer" ? "extern ohne Daten" : `extern nicht erreichbar${r.grund ? ` (${r.grund})` : ""}`} · ${Array.isArray(r.v) ? "HA-Statistik" : "keine Daten"}` }, ...(r.hin ? [{ k: "warn", w: true, t: `${name}: ${r.hin}` }] : [])]);

/* v1.1.3: gedrosselte Module holen das letzte HA-Update nach, und Werte, die noch laden ("…"),
   werden ohne fremdes HA-Update nachgezeichnet. Vorher blieb bei ruhigem HA der alte Wert bzw. "…" stehen. */
function nachholen(m, ms) {
  if (m._nachT || m._gone) return;
  m._nachT = setTimeout(() => { m._nachT = null; const h = m._h || m.h; if (!m._gone && h) m.hass = h; }, Math.max(50, ms) + 20);
}
/* v1.6.0: Ein geladener Zeitraumwert erscheint sofort. Vorher galt auch dafuer die Drosselung des Moduls: Kacheln zeigten bis zu 2 s lang "…", obwohl der Wert schon da war */
const sofort = (m) => { if (m._sofT || m._gone) return; nachholenAus(m); m._sofT = setTimeout(() => { m._sofT = null; m.last = m._lt = 0; const h = m._h || m.h; if (!m._gone && h) m.hass = h; }, 10); };
const nachholenAus = (m) => { clearTimeout(m._nachT); m._nachT = null; };

/* ---------- Kachel-Werte (wie srv-panel) ---------- */
function tileVal(h, t, mod) {
  const fm = t.format || "state";
  if (fm === "updates") {
    const ux = Object.keys(h.states).filter((e) => e.startsWith("update."));
    if (ux.length && ux.every((e) => ["unavailable", "unknown"].includes(h.states[e].state))) return NA;
    const n = ux.filter((e) => h.states[e].state === "on").length;
    return { text: n ? `${n} offen` : "keine", metric: n };
  }
  const s = t.entity ? h.states[t.entity] : null;
  const dec = t.decimals === "" || t.decimals == null ? null : Number(t.decimals);
  if (t.range && t.entity) {
    const r = STAT.get(h, t.entity, t.range, "change", mod);
    if (r === undefined) return { text: "…", metric: null };
    if (r == null) return { ...NA, hin: STAT.hin(t.entity, t.range, "change") };
    const u = t.unit != null && t.unit !== "" ? t.unit : (s && s.attributes.unit_of_measurement) || "";
    return { text: fmt(r, dec ?? 2) + (u ? " " + u : ""), metric: r, hin: STAT.hin(t.entity, t.range, "change") };
  }
  if (fehlt(s)) return NA;
  const a = s.attributes, z = zahl(s.state), v = z == null ? NaN : z;
  switch (fm) {
    case "since": { const ms = Date.parse(s.state); if (isNaN(ms)) return NA; const sec = Math.max(0, (Date.now() - ms) / 1000); return { text: dur(sec), metric: sec / 3600 }; }
    case "secs_ago": if (isNaN(v)) return NA; return { text: v < 60 ? "live" : v < 3600 ? `${Math.round(v / 60)} min` : `${Math.round(v / 3600)} h`, metric: v };
    case "days": return isNaN(v) ? NA : { text: `${fmt(v, dec ?? 1)} T`, metric: v };
    case "mio": return isNaN(v) ? NA : { text: `${fmt(v / 1e6, dec ?? 2)} Mio`, metric: v };
    case "mb_gb": return isNaN(v) ? NA : { text: `${fmt(v / 1000, dec ?? 2)} GB`, metric: v / 1000 };
    case "year_since": return isNaN(v) ? NA : { text: `seit ${new Date(Date.now() - v * 365.25 * 864e5).getFullYear()}`, metric: v };
    case "year_until": return isNaN(v) ? NA : { text: `bis ${new Date().getFullYear() + Math.round(v)}`, metric: v };
    case "onoff": { const on = s.state === "on"; return { text: on ? t.text_on || "an" : t.text_off || "aus", metric: on ? 1 : 0 }; }
    case "version": return { text: a.installed_version || "–", metric: s.state === "on" ? 1 : 0 };
    case "attr": {
      const x = a[t.attribute]; if (x == null) return NA;
      const xv = zahl(x);
      if (typeof x === "boolean") return { text: x ? t.text_on || "ja" : t.text_off || "nein", metric: x ? 1 : 0 };   /* v1.3.5: vorher „true“ */
      return { text: typeof x === "number" ? fmt(x, dec) + (t.unit ? " " + t.unit : "") : t.raw ? String(x) : comma(x), metric: xv };
    }
    case "ago": { const ms = Date.parse(s.state); if (isNaN(ms)) return NA; const hr = (Date.now() - ms) / 3600e3; return { text: relH(hr, "vor"), metric: hr }; }
    case "until": { const ms = Date.parse(s.state); if (isNaN(ms)) return NA; const hr = Math.max(0, (ms - Date.now()) / 3600e3); return { text: ms < Date.now() - 60e3 ? "abgelaufen" : relH(hr, "in"), metric: hr }; }
    case "ampel": { const m = { gruen: 0, gelb: 1, rot: 2 }; if (!Object.prototype.hasOwnProperty.call(m, s.state)) return { text: s.state, metric: null }; return { text: t["text_" + s.state] || ["grün", "gelb", "rot"][m[s.state]], metric: m[s.state] }; }
    case "backup_state": {
      const m = { backed_up: "gesichert", in_progress: "läuft", failed: "Fehler", idle: "bereit" };
      return { text: m[s.state] || s.state, metric: s.state === "failed" ? 2 : s.state === "in_progress" ? 1 : 0 };
    }
    case "backup_latest": {
      const b = (a.backups || []).slice().sort((x, y) => new Date(y.date) - new Date(x.date));
      return { text: b.length && b[0].size ? comma(b[0].size) : "–", metric: null };
    }
    case "backup_all": {
      const n = a.backups_in_google_drive;
      return { text: `${n != null ? n + " · " : ""}${comma(a.size_in_google_drive || "–")}`, metric: null };
    }
    default: {
      if (!ZAHL.test(s.state)) return { text: s.state, metric: null };
      const u = t.unit != null && t.unit !== "" ? t.unit : a.unit_of_measurement || "";
      return { text: fmt(v, dec) + (u ? " " + u : ""), metric: v };
    }
  }
}
function tileCol(t, r) {
  const m = r.metric, mode = t.color || "none";
  if (mode === "none") return COL.base;
  if (m == null) return COL.off;
  const w = nf(t.warn, null), b = nf(t.bad, null);
  switch (mode) {
    case "up": return b != null && m >= b ? COL.bad : w != null && m >= w ? COL.warn : COL.ok;
    case "down": return b != null && m <= b ? COL.bad : w != null && m <= w ? COL.warn : COL.ok;
    case "onoff": return m ? COL.ok : COL.bad;
    case "flag": return m > 0 ? COL.warn : COL.ok;
    case "state3": return m >= 2 ? COL.bad : m >= 1 ? COL.warn : COL.ok;
    default: return COL.base;
  }
}

const CSS = `
  :host { display:block; }
  .glass { background: linear-gradient(rgba(255,255,255,var(--ea-milch,0)),rgba(255,255,255,var(--ea-milch,0))), rgba(var(--ea-rgb,255,255,255),var(--ea-glas,0.01));
    backdrop-filter: blur(var(--ea-blur,10px)) brightness(var(--ea-hell,1)) saturate(var(--ea-sat,1)); -webkit-backdrop-filter: blur(var(--ea-blur,10px)) brightness(var(--ea-hell,1)) saturate(var(--ea-sat,1));
    border: 1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-rand,0.2)); border-radius: 12px; padding: 12px; --ea-schrift:var(--ea-text,var(--primary-text-color,#000)); color:var(--ea-schrift); box-sizing:border-box;
    ${SCHRIFT} }
  .title { font-size:22px; font-weight:700; text-align:center; margin:4px 0 12px; }
  .mods { display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap:10px 14px; }
  .mod { grid-column: 1 / 3; min-width:0; }
  .mod.half { grid-column:auto; }
  /* v1.4.2: ruht auch in Modulen ohne eigenen Schattenbaum (blinkende Kachel) */
  ${STILL_CSS}
  .mod.ea-ruht *, .mod.ea-ruht *::before, .mod.ea-ruht *::after { animation-play-state: paused !important; }
  @media (max-width: 560px) { .mod.half { grid-column: 1 / 3; } }
  .num { font-variant-numeric: tabular-nums; }
  /* Kacheln + Gauges */
  .gauges, .tiles { display:grid; gap:8px; }
  .tile { min-height:70px; box-sizing:border-box; border-radius:12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1));
    backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); -webkit-backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2));
    padding:6px 4px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1px; cursor:pointer; min-width:0; }
  .tile ha-icon { --mdc-icon-size:22px; flex:none; }
  /* v1.3.5: Namen duerfen zwei Zeilen („Bezug dies…“ stand zweimal da), Werte werden erst kleiner statt abgeschnitten („13.617…“) */
  .tn, .ngn, .tv.lg { overflow:hidden; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow-wrap:anywhere; hyphens:auto; text-align:center; }
  .tn { font-size:11px; line-height:1.25; opacity:.75; max-width:100%; }
  .tv { font-size:16px; line-height:20px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
  .tv.lg { white-space:normal; hyphens:none; line-height:1.25; } .ngn { -webkit-line-clamp:3; }
  @supports (width: 1cqi) { .tile { container-type:inline-size; } .tv { font-size:clamp(10px, calc(100cqi / var(--n,1)), 16px); } .tv.lg { font-size:clamp(12px, calc(100cqi / var(--n,1)), 16px); } }
  .tile.blink { border-color:#db4437; animation: sblink 2s ease infinite; }
  .hw { color:#a35200; cursor:help; line-height:0; } .hw ha-icon { --mdc-icon-size:14px; } .tile { position:relative; } .tile > .hw { position:absolute; top:5px; right:6px; } td.v .hw { margin-left:3px; }
  .ng { box-sizing:border-box; border-radius:12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2));
    backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); -webkit-backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); padding:8px 10px; cursor:pointer; min-width:0; text-align:center; display:flex; flex-direction:column; justify-content:center; }
  .ng svg { display:block; width:100%; max-height:130px; }
  .ng .sv1 { font-size:17px; font-weight:700; } .ng .sv2 { font-size:9px; opacity:.6; fill:var(--ea-schrift); }
  .ngn { font-size:12px; opacity:.75; margin-top:2px; }
  /* v1.3.4: Zahl wird nur kleiner, wenn sie sonst aus der Kachel ragt (z. B. 3 Spalten auf dem Handy) */
  @supports (width: 1cqi) {
    .ng { container-type:inline-size; }
    .ng .ngv { font-size:clamp(9px, calc((100cqi - var(--u,0px)) / var(--n,1) / .57), 20px); }
    .ng .ngv.big2 { font-size:clamp(9px, calc((100cqi - var(--u,0px)) / var(--n,1) / .57), 32px); }
    .ng .ngvb .ngv { font-size:clamp(9px, calc((100cqi - 46px - var(--u,0px)) / var(--n,1) / .57), 20px); }
  }
  .ngv { font-size:20px; font-weight:700; white-space:nowrap; } .ngv span { font-size:11px; font-weight:400; opacity:.65; margin-left:3px; color:var(--ea-schrift); }
  .ngv.big2 { font-size:32px; line-height:1.1; }
  .ngm { display:flex; justify-content:space-between; font-size:10px; opacity:.55; margin:0 4px; }
  .ngm.v { flex-direction:column; align-items:flex-start; gap:2px; margin:4px 0 0; }
  .ngh { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:0 8px; } .ngh .ngn { margin:0; text-align:left; flex:1 1 0; min-width:min-content; overflow-wrap:break-word; } .ngh .ngv { margin-left:auto; }
  .ngt { height:10px; border-radius:5px; background:var(--ea-tr,rgba(0,0,0,0.10)); overflow:hidden; margin:6px 0 2px; } .ngt.thin { height:4px; margin:4px 10%; }
  .ngt i { display:block; height:100%; border-radius:5px; }
  .ngvb { display:flex; align-items:center; justify-content:center; gap:10px; } .ngvb svg { width:34px; height:110px; flex:none; } .ngvb .ngv { text-align:left; }
  @keyframes sblink { 0%,100% { opacity:1 } 50% { opacity:.55 } }
  /* Graph */
  .gr { padding:8px 8px 0; cursor:pointer; }
  .gh { font-size:14px; font-weight:600; display:flex; justify-content:space-between; align-items:center; gap:8px; }
  .gh .rp { font:inherit; font-size:12px; font-weight:400; color:inherit; border:1px solid var(--ea-tr2,rgba(0,0,0,.2)); border-radius:8px; background:rgba(var(--ea-krgb,255,255,255),.4); padding:2px 4px; max-width:55%; cursor:pointer; }
  .gh .rl2 { font-size:12px; font-weight:400; opacity:.7; }
  .gv { margin:4px 0 6px; white-space:nowrap; }
  .big { font-size:30px; font-weight:300; }
  .half .big { font-size:24px; }
  .gu { font-size:16px; opacity:.6; margin-left:4px; }
  .mm { display:flex; justify-content:space-between; font-size:13px; gap:8px; }
  .mm div { display:flex; flex-direction:column; }
  .mm .r { text-align:right; }
  .mm b { font-weight:500; }
  .mm span { opacity:.8; }
  .lg { display:flex; justify-content:center; gap:16px; flex-wrap:wrap; font-size:13px; margin:6px 0 2px; }
  .lg i { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; }
  [data-li] { cursor:pointer; user-select:none; -webkit-tap-highlight-color:transparent; } [data-li].off { opacity:.38; text-decoration:line-through; }
  .sv { margin-top:4px; }
  svg.gs { display:block; width:100%; }
  .sc { position:absolute; font-size:10px; opacity:.6; background:rgba(var(--ea-rgb,255,255,255),.55); border-radius:3px; padding:0 2px; pointer-events:none; }
  .sc.l { left:0; } .sc.r { right:0; }
  .ld { font-size:12px; opacity:.6; text-align:center; padding:12px; }
  .err { color:#a11a1a; font-size:12px; padding:8px; }
  .qh { font-size:11px; opacity:.6; margin:2px 0 0; display:flex; justify-content:flex-end; gap:8px; } .qh:empty { display:none; } .qh.w { opacity:.9; }
  .qi { display:inline-flex; align-items:center; gap:3px; cursor:help; } .qi ha-icon { --mdc-icon-size:14px; } .qi i { width:7px; height:7px; border-radius:50%; display:inline-block; } .qi.w { color:#a11a1a; }
  /* Tabelle */
  .mx-t { font-size:15px; font-weight:700; text-align:center; margin:2px 0 6px; }
  table { width:100%; border-collapse:separate; border-spacing:0; table-layout:fixed; }
  th, td { padding:6px 4px; text-align:right; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  th { font-size:12px; font-weight:600; opacity:.8; vertical-align:bottom; }
  th ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); display:block; margin:0 0 2px auto; }
  th.rl, td.rl { text-align:left; width:var(--rlw,16%); }
  td.rl { font-size:13px; font-weight:600; opacity:.75; }
  td.rl ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); margin-right:6px; vertical-align:middle; }
  td.v { font-size:15px; font-weight:700; cursor:pointer; font-variant-numeric: tabular-nums; }
  td.v .u { font-size:11px; font-weight:400; opacity:.6; margin-left:2px; }
  td.v .dot { display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:5px; vertical-align:middle; }
  td.na { opacity:.45; }
  tbody tr:nth-child(odd) td { background: rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) * 1.2)); }
  tbody tr td:first-child { border-radius:8px 0 0 8px; } tbody tr td:last-child { border-radius:0 8px 8px 0; }
  .hl { border-left:1px solid var(--ea-tr2,rgba(0,0,0,0.15)); }
  td.hl.v { font-weight:800; }
  tr.hr td { border-top:1px solid var(--ea-tr2,rgba(0,0,0,0.15)); font-weight:800; }
  tr.hr td.rl { opacity:.9; }
  /* Batterien */
  .bats { display:grid; gap:8px; }
  .bat { height:64px; box-sizing:border-box; padding:6px 12px; border-radius:12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1));
    backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); -webkit-backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); cursor:pointer;
    display:grid; grid-template-areas:"i n s" "i l s" "b b b"; grid-template-columns:36px minmax(0,1fr) auto; grid-template-rows:1fr 1fr 8px; column-gap:10px; }
  .bat ha-icon { grid-area:i; --mdc-icon-size:28px; align-self:center; justify-self:center; }
  .bat .bn { grid-area:n; align-self:end; font-size:14px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bat .bl { grid-area:l; align-self:start; font-size:11px; color:var(--ea-schrift); opacity:.85; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bat .bs { grid-area:s; align-self:center; font-size:16px; font-weight:700; }
  .bat .bb { grid-area:b; align-self:center; height:4px; border-radius:2px; background:var(--ea-tr,rgba(0,0,0,0.12)); overflow:hidden; }
  .bat .bb i { display:block; height:100%; }
  /* v1.5.2: mehrere Spalten auf dem Handy: Der Name bekommt die ganze Breite, das Symbol entfaellt (vorher blieben „Bat…“) */
  .batw { container-type:inline-size; }
  @container (max-width: 440px) { .sp2 .bat { grid-template-areas:"n n" "l s" "b b"; grid-template-columns:minmax(0,1fr) auto; padding:6px 10px; } .sp2 .bat ha-icon { display:none; } .sp2 .bat .bn { font-size:13px; } }
  @container (max-width: 660px) { .sp3 .bat { grid-template-areas:"n n" "l s" "b b"; grid-template-columns:minmax(0,1fr) auto; padding:6px 10px; } .sp3 .bat ha-icon { display:none; } .sp3 .bat .bn { font-size:13px; } }
  .none { font-size:12px; opacity:.6; text-align:center; padding:8px; }
  .mxw { container-type:inline-size; } .mxw.eng { overflow-x:auto; } .eng table { table-layout:auto; } .eng th, .eng td.rl { white-space:normal; }
  .hu { display:none; font-size:10px; font-weight:400; }
  @container (max-width: 440px) { td.v { font-size:13px; } th { font-size:11px; } td.v .u { display:none; } .hu { display:block; } td.v.gem .u { display:block; font-size:10px; line-height:1.1; margin:0; } }
`;

/* ===================== Module ===================== */
/* geschaetzte Textbreite in em (fett) */
const emB = (t) => [...String(t)].reduce((a, c) => a + (/[.,:;'|!ilj ]/.test(c) ? 0.28 : /[MWmw%…]/.test(c) ? 0.9 : /[A-ZÄÖÜ]/.test(c) ? 0.66 : 0.57), 0.2);
class TilesMod {
  constructor(c, el) {
    this.c = c;
    el.innerHTML = `<div class="tiles" style="grid-template-columns:repeat(${nf(c.columns, 3)},minmax(0,1fr))"></div>`;
    this.box = el.firstChild; this.last = 0;
  }
  set hass(h) {
    this._h = h;
    const now = Date.now();
    if (this.last && now - this.last < 2000) { nachholen(this, 2000 - (now - this.last)); return; }
    this.last = now;
    let laedt = false;
    const html = (this.c.tiles || []).map((t) => {
      const r = tileVal(h, t, this), col = tileCol(t, r), blink = t.color === "onoff" && r.metric === 0;
      if (r.text === "…") laedt = true;
      return `<div class="tile${blink ? " blink" : ""}" data-e="${esc(t.entity)}"${t.format === "attr" && t.attribute ? ` data-a="${esc(t.attribute)}"` : ""} title="${esc(t.name)}"${kd(t)}>
        <ha-icon icon="${esc(t.icon || "mdi:information-outline")}" style="color:${col}"></ha-icon>
        <div class="tn">${esc(t.name)}</div><div class="tv num${emB(r.text) > 7 ? " lg" : ""}" style="--n:${emB(r.text).toFixed(1)}">${esc(r.text)}</div>${r.hin ? hinw(r.hin) : ""}</div>`;
    }).join("");
    if (html !== this._sig) { this._sig = html; this.box.innerHTML = html; }
    if (laedt) nachholen(this, 1000);
  }
  onDisconnect() { nachholenAus(this); STAT.ab(this); }
}

const GTYPES = [["dot", "Tempo-Punkte (Halbkreis + Vergleich 1 h)"], ["arc", "Halbkreis"], ["ring", "Ring 270°"], ["needle", "Tacho mit Zeiger"],
  ["bar", "Balken waagerecht"], ["vbar", "Balken senkrecht"], ["value", "Große Zahl"]];
/* segments aus YAML: nach from sortieren, Farbe escapen (leer/ungueltig = null) */
const ySeg = (a) => { const r = (Array.isArray(a) ? a : []).filter((s) => s && s.from !== "" && s.from != null && !isNaN(Number(s.from))).map((s) => ({ from: Number(s.from), color: esc(s.color) })).sort((x, y) => x.from - y.from); return r.length ? r : null; };
const segCol = (segs, v) => { let c = segs[0].color; for (const sg of segs) if (v >= sg.from) c = sg.color; return c; };
const pt = (cx, cy, r, a) => { const t = (a * Math.PI) / 180; return `${(cx + r * Math.cos(t)).toFixed(2)},${(cy + r * Math.sin(t)).toFixed(2)}`; };
const arcP = (cx, cy, r, a0, a1) => (a1 - a0 < 0.01 ? "" : `M${pt(cx, cy, r, a0)}A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(cx, cy, r, a1)}`);
class GaugesMod {
  constructor(c, el) {
    this.c = c; this.els = []; this.h = null; this.nat = [];
    el.innerHTML = `<div class="gauges" style="grid-template-columns:repeat(${nf(c.columns, 2)},minmax(0,1fr))"></div>`;
    const box = el.firstChild;
    for (const g of (c.gauges || []).filter((x) => x && x.entity)) {
      const st = g.style || c.style || "dot";
      const segs = parseSeg(g.segmente) || ySeg(g.segments) || PRESET[g.preset || "load"] || PRESET.load;
      const slot = document.createElement("div"); box.appendChild(slot);
      if (st === "dot") {
        customElements.whenDefined("dot-gauge-card").then(() => {
          const { preset, style, segmente, ...rest } = g;
          const cfg = { ...rest, type: "custom:dot-gauge-card", segments: segs };
          const e = document.createElement("dot-gauge-card");
          try { e.setConfig(cfg); } catch (err) { return; }
          if (this.h) e.hass = this.h;
          slot.appendChild(e); this.els.push(e);
        });
      } else { slot.className = `ng ng-${st}`; slot.dataset.e = g.entity; if (pct(g.deckkraft) != null) { slot.style.setProperty("--ea-kachel", pct(g.deckkraft)); slot.style.setProperty("--ea-kbf", pct(g.deckkraft) === 0 ? "none" : "blur(var(--ea-blur,10px))"); } this.nat.push({ g, st, segs, el: slot, sig: null }); }
    }
  }
  set hass(h) { this.h = h; for (const e of this.els) e.hass = h; for (const n of this.nat) this.drawN(n, h); }
  onDisconnect() { nachholenAus(this); STAT.ab(this); }
  drawN(n, h) {
    const { g, st, segs } = n, s = h.states[g.entity], rv = g.range ? STAT.get(h, g.entity, g.range, g.agg || "mean", this) : null;
    if (g.range && rv === undefined) nachholen(this, 1000);   /* v1.1.3: Statistik laedt noch */
    const w = g.range ? rv : num(h, g.entity), ok = w != null, v = ok ? w : NaN;
    const min = nf(g.min, 0), max = nf(g.max, 100), dec = nf(g.decimals, 1);
    const unit = g.unit != null && g.unit !== "" ? g.unit : (s && s.attributes.unit_of_measurement) || "";
    const p = ok ? Math.min(1, Math.max(0, (v - min) / (max - min || 1))) : 0, col = ok ? segCol(segs, v) : COL.off;
    const RG = g.range ? resolveRange(g.range) : null, hn = g.range && rv === null ? STAT.hin(g.entity, g.range, g.agg || "mean") : "", aggL = { mean: "Ø", max: "max", min: "min" }[g.agg || "mean"];
    /* v1.3.4: Fuellstand, Name und Zeitraum gehoeren dazu – blieb die gerundete Zahl gleich, standen Balken/Zeiger still und "November 2026" blieb im Dezember stehen */
    const txt = ok ? fmt(v, dec) : "–", sig = `${txt}|${unit}|${col}|${p.toFixed(3)}|${g.name ? "" : (s && s.attributes.friendly_name) || ""}|${RG ? RG.label : ""}|${hn}`;
    if (sig === n.sig) return; n.sig = sig;
    const nm = `<div class="ngn">${esc(g.name || (s && s.attributes.friendly_name) || g.entity)}${RG ? ` · ${aggL} ${esc(RG.label)}` : ""}${hn ? hinw(hn) : ""}</div>`;
    const val = `<div class="ngv num" style="color:${ok ? col : COL.off};--n:${txt.length};--u:${unit.length * 7 + 5}px">${txt}<span>${esc(unit)}</span></div>`;
    const mm = `<div class="ngm"><span>${fmt(min, 0)}</span><span>${fmt(max, 0)}</span></div>`;
    const TR = "var(--ea-tr,rgba(0,0,0,0.10))";
    let html = "";
    if (st === "arc" || st === "ring") {
      const ring = st === "ring", a0 = ring ? 135 : 180, span = ring ? 270 : 180, cx = 60, cy = ring ? 58 : 60, r = ring ? 44 : 48, vb = ring ? "0 0 120 104" : "0 0 120 68";
      html = `<svg viewBox="${vb}"><path d="${arcP(cx, cy, r, a0, a0 + span)}" style="stroke:${TR}" stroke-width="10" fill="none" stroke-linecap="round"/>
        ${ok && p > 0 ? `<path d="${arcP(cx, cy, r, a0, a0 + span * p)}" stroke="${col}" stroke-width="10" fill="none" stroke-linecap="round"/>` : ""}
        <text x="${cx}" y="${ring ? cy + 6 : cy - 6}" text-anchor="middle" class="sv1" style="fill:${ok ? "var(--ea-schrift)" : COL.off}">${txt}</text>
        <text x="${cx}" y="${ring ? cy + 20 : cy + 6}" text-anchor="middle" class="sv2">${esc(unit)}</text></svg>${mm}${nm}`;
    } else if (st === "needle") {
      const cx = 60, cy = 60, r = 46, ang = (x) => 180 + 180 * Math.min(1, Math.max(0, (x - min) / (max - min || 1)));
      let bands = "";
      segs.forEach((sg, i) => {
        const lo = Math.max(min, sg.from), hi = Math.min(max, i + 1 < segs.length ? segs[i + 1].from : max);
        if (hi > lo) bands += `<path d="${arcP(cx, cy, r, ang(lo), ang(hi))}" stroke="${sg.color}" stroke-width="9" fill="none" opacity=".8"/>`;
      });
      if (!bands) bands = `<path d="${arcP(cx, cy, r, 180, 360)}" style="stroke:${TR}" stroke-width="9" fill="none"/>`;
      html = `<svg viewBox="0 0 120 70">${bands}
        ${ok ? `<line x1="${cx}" y1="${cy}" x2="${pt(cx, cy, r - 4, 180 + 180 * p).split(",")[0]}" y2="${pt(cx, cy, r - 4, 180 + 180 * p).split(",")[1]}" style="stroke:var(--ea-schrift)" stroke-width="2.5" stroke-linecap="round"/>` : ""}
        <circle cx="${cx}" cy="${cy}" r="4.5" style="fill:var(--ea-schrift)"/></svg>${mm}${val}${nm}`;
    } else if (st === "bar") {
      html = `<div class="ngh">${nm}${val}</div><div class="ngt"><i style="width:${(p * 100).toFixed(1)}%;background:${col}"></i></div>${mm}`;
    } else if (st === "vbar") {
      html = `<div class="ngvb"><svg viewBox="0 0 30 100"><rect x="9" y="4" width="12" height="92" rx="6" style="fill:${TR}"/>
        ${ok ? `<rect x="9" y="${(4 + 92 * (1 - p)).toFixed(1)}" width="12" height="${(92 * p).toFixed(1)}" rx="6" fill="${col}"/>` : ""}</svg>
        <div>${val}<div class="ngm v"><span>max ${fmt(max, 0)}</span><span>min ${fmt(min, 0)}</span></div></div></div>${nm}`;
    } else {
      html = `<div class="ngv big2 num" style="color:${ok ? col : COL.off};--n:${txt.length};--u:${unit.length * 7 + 5}px">${txt}<span>${esc(unit)}</span></div><div class="ngt thin"><i style="width:${(p * 100).toFixed(1)}%;background:${col}"></i></div>${nm}`;
    }
    n.el.innerHTML = html;
  }
}

const GSTYLES = [["line", "Linie"], ["area", "Fläche"], ["step", "Stufen (Linie)"], ["step_area", "Stufen (Fläche)"], ["bar", "Balken (nebeneinander)"],
  ["stack_area", "Fläche gestapelt"], ["stack_bar", "Balken gestapelt"], ["points", "Punkte"], ["band", "Min/Max-Band + Mittelwert"]];
const GRAPH_MAX_PUNKTE = 10000;
/* v1.2.0: klickbare Legende – gemeinsam fuer Verlaufsgraph und alle Themen-Module.
   Klick auf einen Legenden-Eintrag blendet die Linie aus/ein, die Skala rechnet ohne sie neu; gemerkt je Browser.
   Konfig: legende_fest = Legende nicht klickbar (Klick wie bisher); je Linie hidden bzw. legende_aus = "Name1, Name2" = beim Laden ausgeblendet.
   Mindestens eine Linie bleibt immer sichtbar. */
const LEG = {
  css: `.ea-hin { color:#a11a1a; font-weight:600; } .ea-hz { color:#a11a1a; font-size:11px; text-align:center; margin-top:6px; opacity:.9; } [data-li] { cursor:pointer; user-select:none; -webkit-tap-highlight-color:transparent; } [data-li].off { opacity:.38; text-decoration:line-through; }`,
  an: (c) => !(c && c.legende_fest),
  liste: (c) => String((c && c.legende_aus) || "").split(/[,;]/).map((x) => x.trim().toLowerCase()).filter(Boolean),
  init(o, c, names, vorgabe) {
    names = names.map((x) => String(x == null ? "" : x));
    const la = LEG.liste(c), vor = names.map((nm, i) => !!(vorgabe && vorgabe[i]) || la.includes(nm.trim().toLowerCase()));
    /* v1.2.2: Kennung aus der ganzen Modul-Konfiguration (Entitaeten!) – gleiche Titel/Namen in anderen Graphen teilen den Zustand nicht mehr */
    let hs = 5381; const js = JSON.stringify(c || {}); for (let i = 0; i < js.length; i++) hs = ((hs << 5) + hs + js.charCodeAt(i)) | 0;
    const k = `ea-leg|${(c && c.type) || ""}|${(c && (c.name || c.title || c.titel)) || ""}|${names.join(",")}|${vor.map(Number).join("")}|${(hs >>> 0).toString(36)}`;
    if (o._legK !== k) {
      o._legK = k; o._legN = names.length;
      const a = new Set(); vor.forEach((x, i) => { if (x) a.add(i); });
      if (LEG.an(c)) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); if (Array.isArray(v)) { a.clear(); v.forEach((i) => { if (Number.isInteger(i) && i >= 0 && i < names.length) a.add(i); }); } } catch (e) { /* kein Speicher: Vorgabe */ } }
      if (a.size >= names.length) a.clear();
      o._leg = a;
    }
    o._legC = c;
    return o._leg;
  },
  aus: (o, i) => !!(o && o._leg && o._leg.has(i)),
  tog(o, i) {
    const a = o && o._leg; if (!a || !(i >= 0 && i < o._legN)) return false;
    if (a.has(i)) a.delete(i); else { if (o._legN - a.size <= 1) return false; a.add(i); }
    try { localStorage.setItem(o._legK, JSON.stringify([...a])); } catch (e) { /* egal */ }
    return true;
  },
  /* Attribute fuer einen Legenden-Eintrag; alt = bisherige Attribute (z. B. Klick oeffnet Details), wenn nicht klickbar */
  attr: (o, i, alt) => (o && o._legN > 1 && LEG.an(o._legC) ? ` data-li="${i}" tabindex="0" role="button" aria-pressed="${!LEG.aus(o, i)}"${LEG.aus(o, i) ? ' class="off"' : ""}` : alt || ""),
  /* Klick-Delegation: liefert true, wenn der Klick ein Legenden-Eintrag war */
  klick(o, e, neu) {
    const li = e.composedPath().find((x) => x && x.dataset && x.dataset.li != null);
    if (!li) return false;
    e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    if (LEG.tog(o, Number(li.dataset.li))) neu();
    return true;
  },
};

class GraphMod {
  constructor(c, el, ctx) {
    this.c = c; this.ds = (ctx && ctx.ds) || {}; this.at = 0; this.loading = false; this.data = null; this.errMsg = null;
    const ser = this.ser();
    LEG.init(this, c, ser.map((s) => s.name || s.entity), ser.map((s) => s.hidden));
    const lg = ser.length > 1 ? `<div class="lg">${this.legHtml()}</div>` : "";
    this.range = c.range || "";
    const RG = resolveRange(this.range);
    const pick = c.range_picker ? `<select class="rp">${c.range ? "" : `<option value="">letzte ${nf(c.hours, 24)} h</option>`}${(RG && !rangeOpts().some(([v]) => v === this.range) ? [[this.range, RG.label], ...rangeOpts()] : rangeOpts()).map(([v, l]) => `<option value="${esc(v)}"${v === this.range ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`
      : RG && !RG.rolling ? `<span class="rl2">${esc(RG.label)}</span>` : "";
    el.innerHTML = `<div class="gr" data-e="${esc(ser[0] ? ser[0].entity : "")}"><div class="gh"><span>${esc(c.name)}</span>${pick}</div>
      <div class="gv"></div><div class="mm"></div>${lg}<div class="sv"><div class="ld">Lade Verlauf…</div></div><div class="qh"></div></div>`;
    this.gv = el.querySelector(".gv"); this.mm = el.querySelector(".mm"); this.sv = el.querySelector(".sv"); this.qh = el.querySelector(".qh"); this.lgEl = el.querySelector(".lg");
    /* v1.2.0: Legende klickbar – Linie aus/ein, Skala und Kopfwert neu */
    el.addEventListener("click", (e) => LEG.klick(this, e, () => { if (this.lgEl) this.lgEl.innerHTML = this.legHtml(); this._gvs = null; if (this.h) this.hass = this.h; this.draw(); }));
    const sel = el.querySelector(".rp");
    if (sel) {
      sel.addEventListener("click", (e) => e.stopPropagation());
      sel.addEventListener("change", (e) => { e.stopPropagation(); this.range = sel.value; this.data = null; this._live = false; this.sv.innerHTML = `<div class="ld">Lade Verlauf…</div>`; this.mm.innerHTML = ""; this._gvs = null; this.gv.innerHTML = `<span class="big">–</span>`; this.at = 0; if (this.h) { this.hass = this.h; } });
    }
  }
  ser() { return (this.c.series || []).filter((s) => s && s.entity); }
  legHtml() { return this.ser().map((s, i) => `<span${LEG.attr(this, i)}><i style="background:${esc(s.color || DEFC[i % 4])}"></i>${esc(s.name || s.entity)}${s.axis === "right" ? " ▸" : ""}</span>`).join(""); }
  /* v1.4.2: Laeuft der Zeitraum jetzt noch? Nicht aus der letzten Antwort nehmen – er kann seitdem zu Ende gegangen sein */
  istLive() { const R = this.range ? resolveRange(this.range) : null; return !this.range || !!(R && R.live); }
  /* erste sichtbare Linie: Kopfwert, Min/Max und Einheit folgen ihr */
  p0() { const n = this.ser().length; for (let i = 0; i < n; i++) if (!LEG.aus(this, i)) return i; return 0; }
  styleOf(s) { return s.style || this.c.style || (this.c.fill === false ? "line" : "area"); }
  unit() {
    if (this.c.unit) return this.c.unit;
    const s0 = this.ser()[this.p0()];
    return s0 ? unit(this.h, s0.entity) : "";
  }
  set hass(h) {
    this.h = h;
    const s0 = this.ser()[this.p0()], v = s0 ? num(h, s0.entity) : null;
    const fac = nf(s0 && s0.factor, nf(this.c.factor, 1));
    const RG = resolveRange(this.range), live = !RG || RG.live;
    /* v1.4.2: fester Zeitraum (Tag, Monat, Jahr) ist gerade zu Ende gegangen: Kopf gleich auf Ø umstellen, nicht erst mit dem Abschlussladen 1 min spaeter */
    if (this._live && !live && !this.loading) this.draw();
    this._live = live;
    if (live && !(s0 && s0.change)) { const gh = v == null ? `<span class="big">–</span>` : `<span class="big num">${fmt(v * fac, nf(this.c.decimals, 1))}</span><span class="gu">${esc(this.unit())}</span>`; if (gh !== this._gvs) { this._gvs = gh; this.gv.innerHTML = gh; } }
    /* v1.1.6: Kalender-Zeitraum hat sich verschoben (z. B. "gestern" nach Mitternacht) -> neu laden */
    const verschoben = RG && !RG.rolling && this._t0 !== undefined && RG.t0 !== this._t0;
    /* v1.1.7: ein Zeitraum, der beim letzten Abruf noch lief und jetzt abgeschlossen ist (fester Tag nach Mitternacht), einmal bis zum echten Ende laden.
       v1.4.0: erst 1 min danach – vorher hat Home Assistant die letzten 5 Minuten noch nicht geschrieben, sie fehlten sonst dauerhaft */
    const fertig = RG ? RG.t1 + 60e3 : 0, abgeschlossen = this.at && RG && !RG.live && this.at < fertig && Date.now() >= fertig;
    /* v1.3.4: Fehlerpause 60 s gilt immer – ein gerade abgelaufener fester Zeitraum fragte bei dauerhaftem Fehler bei JEDEM HA-Update neu ab */
    if (this.errMsg && Date.now() - this.at < 60e3) return;
    if (!this.loading && (!this.at || verschoben || abgeschlossen || (live && Date.now() - this.at > 5 * 60e3) || this.errMsg)) this.fetch();   /* v1.1.2: nach Fehler auch bei festem Zeitraum neuer Versuch */
  }
  async fetch() {
    this.loading = true;
    const h = this.h, g = this.c, ser = this.ser(), rq = this.range;
    let ids = [];
    try {
      /* v1.1.3: unbekannter oder kuenftiger Zeitraum ist ein sichtbarer Konfigurationsfehler (vorher still: letzte Stunden bzw. Start nach Ende) */
      if (this.range && !resolveRange(this.range)) throw new Error(`Zeitraum „${this.range}“ ist unbekannt oder liegt in der Zukunft`);
      const now = Date.now(), RG = resolveRange(this.range) || { t0: now - nf(g.hours, 24) * 3600e3, t1: now, live: true };
      this._t0 = RG.t0;
      const span = RG.t1 - RG.t0, recent = RG.t0 > now - 9 * 864e5;
      let period = g.period || (span <= 2.05 * 864e5 && recent ? "5minute" : span <= 35 * 864e5 ? "hour" : span <= 800 * 864e5 ? "day" : "month");
      const raster = (per) => {
        const e = [];
        if (per === "5minute" || per === "hour") {
          const bms = (per === "hour" ? 60 : Math.max(5, Math.round(60 / nf(g.points_per_hour, 4)))) * 60e3;
          if (Math.ceil((RG.t1 - Math.floor(RG.t0 / bms) * bms) / bms) > GRAPH_MAX_PUNKTE) return null;   /* tatsaechliche Rasterzahl samt Ausrichtung */
          for (let t = Math.floor(RG.t0 / bms) * bms; t < RG.t1; t += bms) e.push(t);
          if (!e.length) e.push(Math.floor(RG.t0 / bms) * bms);
          e.push(e[e.length - 1] + bms);
        } else {
          const d = new Date(RG.t0); d.setHours(0, 0, 0, 0); if (per === "month") d.setDate(1);
          while (d.getTime() < RG.t1) { e.push(d.getTime()); if (e.length > GRAPH_MAX_PUNKTE) return null; if (per === "day") d.setDate(d.getDate() + 1); else d.setMonth(d.getMonth() + 1); }
          e.push(d.getTime());
        }
        return e;
      };
      /* v1.1.3: hoechstens GRAPH_MAX_PUNKTE Rasterpunkte – sonst naechstgroeberes Raster, mit Hinweis */
      const PERS = ["5minute", "hour", "day", "month"], wunsch = period;
      let edges = raster(period);
      while (!edges && PERS.indexOf(period) < PERS.length - 1) { period = PERS[PERS.indexOf(period) + 1]; edges = raster(period); }
      if (!edges) throw new Error(`Zeitraum zu lang für den Graphen (über ${GRAPH_MAX_PUNKTE} Monate)`);   /* v1.1.3: auch das Monatsraster ist begrenzt */
      const t0 = edges[0], n = edges.length - 1, end = Math.min(edges[n], now);
      const idx = (t) => { if (t < edges[0] || t >= edges[n]) return -1; let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (edges[mid] <= t) lo = mid; else hi = mid - 1; } return lo; };
      /* v1.1.6: abgefragt wird genau der gewaehlte Zeitraum, das (nach aussen gerundete) Raster dient nur dem Zeichnen.
         Vorher: 15. Juni im Monatsraster -> ganzer Juni summiert; letzte 24 h im Tagesraster -> ueber 43 h abgefragt */
      const sIso = new Date(Math.max(t0, RG.t0)).toISOString(), eIso = new Date(Math.min(end, RG.t1)).toISOString();
      /* v0.13: externe Quelle (DB-Server) je Linie; Fehler/Zeitueberschreitung/leer -> intern, mit Hinweis */
      const ext = {}, notes = [], DS = this.ds || {};
      const extIds = [...new Set(ser.filter((s) => s.quelle === "extern" && !s.change).map((s) => s.entity))];
      const bMin = edges.length > 1 ? Math.round((edges[1] - edges[0]) / 60e3) : 60;
      const bucket = period === "5minute" ? `${bMin} minutes` : period === "hour" ? "1 hour" : period === "day" ? "1 day" : "1 month";
      const bLbl = period === "5minute" ? `${bMin} min` : period === "hour" ? "1 h" : period === "day" ? "Tag" : "Monat";
      if (extIds.length) {
        await Promise.all(extIds.map(async (id) => { try { const d = await dbRuf(h, DS, id, sIso, eIso, bucket); ext[id] = d.length ? d : null; } catch (e) { ext[id] = false; } }));
      }
      const useExt = (s) => s.quelle === "extern" && !s.change && Array.isArray(ext[s.entity]);
      ids = [...new Set(ser.filter((s) => !useExt(s)).map((s) => s.entity))];
      const qn = (s) => (ser.length > 1 ? `${s.name || s.entity}: ` : "");
      const anyExt = ser.some((s) => s.quelle === "extern");
      ser.forEach((s, i) => {
        if (!anyExt) return;
        const c = ser.length > 1 ? s.color || DEFC[i % 4] : null;
        if (s.quelle !== "extern") notes.push({ k: "ha", c, t: `${qn(s)}intern (Home Assistant)` });
        else if (s.change) notes.push({ k: "ha", c, t: `${qn(s)}Zähler vorerst intern` });
        else if (ext[s.entity] === false) notes.push({ k: "warn", w: true, c, t: `${qn(s)}extern nicht erreichbar · intern` });
        else if (ext[s.entity] === null) notes.push({ k: "warn", w: true, c, t: `${qn(s)}extern ohne Daten · intern` });
        else notes.push({ k: "db", c, t: `${qn(s)}DB-Server · ${bLbl}` });
      });
      if (period !== wunsch) notes.push({ k: "warn", w: true, c: null, t: `Raster ${{ "5minute": "5 min", hour: "Stunde", day: "Tag", month: "Monat" }[period]} statt ${{ "5minute": "5 min", hour: "Stunde", day: "Tag" }[wunsch] || wunsch} (sonst über ${GRAPH_MAX_PUNKTE} Punkte)` });
      this.qnote = notes;
      let res = {}, hist = {};
      /* v1.1.7: gemeinsame Zeitraumauswertung – nur vollstaendig im Zeitraum liegende Zeilen, Raender feiner, sonst Luecke */
      const qa = Math.max(t0, RG.t0), qb = Math.min(end, RG.t1);
      /* v1.1.8: Linien parallel abfragen (vorher nacheinander) */
      /* v1.4.2: Tages- und Monatszeilen verschweigen fehlende Stunden – den Ø im Kopf rechnet dann HA (nur, wenn der Kopf einen Ø zeigt) */
      const grob = !RG.live && (period === "day" || period === "month"), ganz = {};
      const zs = await Promise.all(ids.map(async (id) => {
        const [z, m] = await Promise.all([zrZeilen(h, id, qa, qb, period, ["mean", "min", "max", "state", "change", "sum"]), grob && ser.some((s) => s.entity === id && !s.change) ? mittelHA(h, id, qa, qb) : null]);
        ganz[id] = m; return z;
      }));
      for (const [zi, id] of ids.entries()) {
        const z = zs[zi];
        if (z.rows.length) res[id] = z.rows;
        if (z.luecke >= 3600e3 && ser.some((s) => s.entity === id && s.change)) notes.push({ k: "warn", w: true, c: null, t: `${ser.length > 1 ? id + ": " : ""}Rand ohne feine Statistik – ${fmt(z.luecke / 3600e3, 0)} h nicht enthalten (keine Hochrechnung)` });
        if (z.innen > 0) notes.push({ k: "warn", w: true, c: null, t: `${ser.length > 1 ? id + ": " : ""}Lücke im Zeitraum (${fmt(z.innen / 3600e3, z.innen < 3600e3 ? 1 : 0)} h ohne Statistik ab ${tagZeit(z.innenAb)})${ser.some((s) => s.entity === id && s.change) ? " – der Wert danach enthält den Verbrauch der Lücke" : ""}` });
      }
      const val = (r) => (r.mean != null ? r.mean : r.state);
      const missing = ids.filter((id) => !(res[id] && res[id].some((r) => val(r) != null || r.change != null)));
      /* 13.12.2026: Zaehler (change) ohne Langzeitstatistik nicht aus Rohstaenden rechnen - History nur fuer Momentanwerte */
      const histIds = missing.filter((id) => ser.some((s) => s.entity === id && !s.change && !useExt(s))), ohne = [];
      hist = await historie(h, histIds, sIso, eIso);
      const series = ser.map((s) => {
        const fac = nf(s.factor, nf(g.factor, 1)), o = new Array(n).fill(null), lo = new Array(n).fill(null), hi = new Array(n).fill(null);
        const w = new Array(n).fill(0);   /* v1.4.2: wie lange der Wert eines Punkts gilt (ms mit Daten) – Gewicht fuer den Ø im Kopf */
        let zusatz = 0, mittel = null;
        const mm = (k, a, b) => { if (a == null) return; lo[k] = lo[k] == null ? a : Math.min(lo[k], a); hi[k] = hi[k] == null ? b : Math.max(hi[k], b); };
        if (useExt(s)) {
          const sum = new Array(n).fill(0), cnt = new Array(n).fill(0);
          for (const [t, v] of ext[s.entity]) {
            const k = idx(t); if (k >= 0) { sum[k] += v; cnt[k]++; mm(k, v * fac, v * fac); }
          }
          /* Der Dienst nennt zu seinen Werten keine Dauer: Jeder zaehlt so lange, wie sein Abschnitt im Zeitraum dauert; ohne Wert zaehlt er nicht */
          for (let k = 0; k < n; k++) if (cnt[k]) { o[k] = (sum[k] / cnt[k]) * fac; w[k] = Math.max(0, Math.min(edges[k + 1], qb) - Math.max(edges[k], qa)); }
        } else if (!missing.includes(s.entity)) {
          const sum = new Array(n).fill(0), cnt = new Array(n).fill(0);
          /* v1.3.5/1.4.0: Ruecksprung eines Zaehlers = Luecke mit Hinweis (Regel 5). Vorher zog ein Sprung von -19.007 kWh die Achse bis -20.729 und
             alles andere wurde flach. Ein Aussetzer, der sich selbst wieder aufhebt, wird nicht gezeichnet, zaehlt in der Summe aber mit. */
          const nurPlus = s.change && steigt(h, s.entity), rows = nurPlus ? sauber(res[s.entity]) : res[s.entity], P = new Map();
          for (const r of rows) {
            const rv = s.change ? r.change : val(r); if (rv == null) continue;
            const k = idx(r.start), d = s.change ? 1 : Math.max(1, r.end - r.start); if (k < 0) continue;   /* v1.1.7: Mittel nach Dauer gewichtet */
            if (nurPlus && r.paar) { const q = P.get(k) || [0, 0]; P.set(k, [q[0] + rv, q[1] + 1]); continue; }
            sum[k] += rv * d; cnt[k] += d; mm(k, (r.min != null ? r.min : rv) * fac, (r.max != null ? r.max : rv) * fac);
          }
          let einzeln = false; for (const [k, [v, z]] of P) if (z > 1) { sum[k] += v; cnt[k] += z; } else { zusatz += v * fac; einzeln = true; }
          for (let k = 0; k < n; k++) if (cnt[k]) { o[k] = (s.change ? sum[k] : sum[k] / cnt[k]) * fac; w[k] = cnt[k]; }
          if (ganz[s.entity] != null) mittel = ganz[s.entity] * fac;
          const c = ser.length > 1 ? s.color || DEFC[ser.indexOf(s) % 4] : null, rt = nurPlus ? rueckText(rows, unit(h, s.entity)) : "";
          if (rt) notes.push({ k: "warn", w: true, c, t: `${qn(s)}${rt}` });
          if (einzeln) notes.push({ k: "warn", w: true, c, t: `${qn(s)}Aussetzer des Zählers (hoch und wieder zurück) nicht gezeichnet` });
        } else if (s.change) {
          /* 13.12.2026: keine Aenderungsstatistik -> kein Verbrauch (Rohstaende waeren Zaehlerstaende, keine Differenzen) */
          ohne.push(s.name || s.entity);
          notes.push({ k: "warn", w: true, c: ser.length > 1 ? s.color || DEFC[ser.indexOf(s) % 4] : null, t: `${qn(s)}keine Verbrauchsstatistik im Zeitraum – Verbrauch nicht berechnet` });
        } else {
          const pts = hist[s.entity] || [];
          /* v1.1.7: Zeitmittel = Wert x Gueltigkeitsdauer (vorher Mittel der Meldungen: 23:59 h 0 W + 1 min 1.440 W ergab 720 W statt 1 W);
             ungueltige Zustaende sind Luecken und zaehlen nicht mit */
          let j = 0, last = null;
          for (let k = 0; k < n; k++) {
            const a = edges[k], b = Math.min(edges[k + 1], now); let iw = 0, dw = 0, cur = a;
            if (a > now) { o[k] = null; continue; }
            if (last != null) mm(k, last * fac, last * fac);
            while (j < pts.length && pts[j].t < edges[k + 1]) {
              const p = pts[j], tp = Math.min(Math.max(p.t, a), b);
              if (last != null && tp > cur) { iw += last * (tp - cur); dw += tp - cur; }
              if (tp > cur) cur = tp;
              if (p.v == null) last = null; else { last = p.v; if (p.t >= a) mm(k, p.v * fac, p.v * fac); }
              j++;
            }
            if (last != null && b > cur) { iw += last * (b - cur); dw += b - cur; }
            o[k] = dw ? (iw / dw) * fac : null; w[k] = dw;
            if (o[k] == null) { lo[k] = null; hi[k] = null; }
          }
        }
        const cap = nf(s.cap, null), ov = nf(s.over, null);
        if (cap != null || ov != null) for (let k = 0; k < n; k++) if (o[k] != null) { if (cap != null) o[k] = Math.min(o[k], cap); if (ov != null) o[k] = Math.max(o[k] - ov, 0); }
        return { v: o, lo, hi, w, mittel: cap == null && ov == null ? mittel : null, zusatz: cap == null && ov == null ? zusatz : 0 };
      });
      this.data = { edges, n, period, span, series, live: RG.live, ohne }; this.errMsg = null; this.qnote = notes;
    } catch (e) {
      this.errMsg = e.message || String(e);
    } finally {
      this.at = Date.now(); this.loading = false;
      if (rq !== this.range) { this.at = 0; if (this.h) this.hass = this.h; } else this.draw();
    }
  }
  draw() {
    const g = this.c, sv = this.sv, mm = this.mm;
    if (this.qh) { const q = this.qnote || [], qs = q.map((x) => x.k + x.t).join("|"); if (qs !== this._qs) { this._qs = qs; this.qh.innerHTML = q.map((x) => qIcon(x.k, x.t, x.c)).join(""); this.qh.className = "qh" + (q.some((x) => x.w) ? " w" : ""); } }
    const live = this.istLive();
    if (this.errMsg) { const c0 = this.ser()[this.p0()];
      /* v1.1.7: Live-Wert haengt am aktuellen Zeitraum, nicht an einer frueheren Antwort (vorher "–" beim ersten Fehler trotz gueltiger 42 W); alte Min/Max weg */
      if (!live || (c0 && c0.change)) { this._gvs = null; this.gv.innerHTML = `<span class="big">–</span>`; }
      mm.innerHTML = "";
      sv.innerHTML = `<div class="err">Fehler: ${esc(this.errMsg)}</div>`; return; }
    const D = this.data; if (!D) return;
    const ser = this.ser(), n = D.n, P0 = this.p0(), vis = (i) => !LEG.aus(this, i);
    if (!D.series.some((d, i) => vis(i) && d.v.some((v) => v != null))) {
      /* 13.12.2026: Zeitraumwert (Σ/Ø) gehoert zu den Daten - leer = "–"; ein Live-Wert bleibt */
      if (!live || (ser[P0] && ser[P0].change)) { this._gvs = null; this.gv.innerHTML = `<span class="big">–</span>`; }
      sv.innerHTML = `<div class="ld">${D.ohne && D.ohne.length ? `kein Verbrauch: keine Verbrauchsstatistik im Zeitraum für ${esc(D.ohne.join(", "))} – Rohstände werden nicht als Verbrauch gerechnet` : "keine Daten im Zeitraum"}</div>`; mm.innerHTML = ""; return;
    }
    const sty = ser.map((s) => this.styleOf(s)), ax = ser.map((s) => (s.axis === "right" ? "r" : "l"));
    /* gestapelte Werte je Achse (Lücke einer Serie = sie traegt nichts bei und wird dort nicht gezeichnet) */
    const base = ser.map(() => new Array(n).fill(null)), top = ser.map(() => new Array(n).fill(null));
    for (const a of ["l", "r"]) for (const kind of ["stack_area", "stack_bar"]) {
      /* v1.5.2: Minuswerte stapeln fuer sich von der Nulllinie nach unten. Vorher zogen sie den Stapel zurueck und verdeckten die Reihe davor */
      const acc = new Array(n).fill(0), neg = new Array(n).fill(0);
      ser.forEach((s, i) => {
        if (ax[i] !== a || sty[i] !== kind || !vis(i)) return;
        D.series[i].v.forEach((v, k) => { if (v == null) return; const S = v < 0 ? neg : acc; base[i][k] = S[k]; S[k] += v; top[i][k] = S[k]; });
      });
    }
    const rng = {};
    for (const a of ["l", "r"]) {
      const vals = [];
      ser.forEach((s, i) => {
        if (ax[i] !== a || !vis(i)) return;
        const d = D.series[i];
        if (sty[i].startsWith("stack")) { top[i].forEach((v) => v != null && vals.push(v)); base[i].forEach((v) => v != null && vals.push(v)); }
        else if (sty[i] === "band") { d.lo.forEach((v) => v != null && vals.push(v)); d.hi.forEach((v) => v != null && vals.push(v)); }
        else d.v.forEach((v) => v != null && vals.push(v));
        if (/bar|area/.test(sty[i])) vals.push(0);
      });
      if (!vals.length) continue;
      let lo = Infinity, hi = -Infinity;   /* v1.1.3: Schleife statt Math.min(...vals) – das bricht bei sehr vielen Werten mit RangeError ab */
      for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
      const pos = lo >= 0;
      if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.08; hi += pad; if (lo < 0 || !vals.includes(0)) lo -= pad;
      if (pos && lo < 0) lo = 0;   /* v1.3.5: lauter positive Werte = keine negative Achse („-199“ bei kWh) */
      rng[a] = [lo, hi];
    }
    const W = 300, H = Math.max(30, nf(g.height, g.half ? 60 : 80)), sw = W / n;
    const X = (k) => (k + 0.5) * sw, XL = (k) => k * sw, XR = (k) => (k + 1) * sw;
    const Yf = (a) => { const [lo, hi] = rng[a]; return (v) => H - ((v - lo) / (hi - lo)) * H; };
    const uid = Math.random().toString(36).slice(2, 7), f1 = (x) => x.toFixed(1);
    const runs = (arr) => { const r = []; let cur = null; arr.forEach((v, k) => { if (v == null) { if (cur) { r.push(cur); cur = null; } return; } if (!cur) cur = []; cur.push(k); }); if (cur) r.push(cur); return r; };
    const nBar = ser.filter((s, i) => sty[i] === "bar" && vis(i)).length; let barI = 0;
    let defs = "", body = "";
    ser.forEach((s, i) => {
      if (!rng[ax[i]] || !vis(i)) return;
      const col = esc(s.color || DEFC[i % 4]), Y = Yf(ax[i]), d = D.series[i], st = sty[i], y0 = Y(Math.min(Math.max(0, rng[ax[i]][0]), rng[ax[i]][1]));
      const gid = `f${uid}_${i}`;
      defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity="${i === 0 ? 0.35 : 0.22}"/><stop offset="1" stop-color="${col}" stop-opacity="0.02"/></linearGradient>`;
      const line = (p) => `<path d="${p}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
      if (st === "line" || st === "area") {
        for (const r of runs(d.v)) {
          const p = r.map((k, j) => `${j ? "L" : "M"}${f1(r.length === 1 ? XL(k) : X(k))},${f1(Y(d.v[k]))}`).join("") + (r.length === 1 ? `L${f1(XR(r[0]))},${f1(Y(d.v[r[0]]))}` : "");
          if (st === "area") { const x0 = r.length === 1 ? XL(r[0]) : X(r[0]), x1 = r.length === 1 ? XR(r[0]) : X(r[r.length - 1]); body += `<path d="${p}L${f1(x1)},${f1(y0)}L${f1(x0)},${f1(y0)}Z" fill="url(#${gid})"/>`; }
          body += line(p);
        }
      } else if (st === "step" || st === "step_area") {
        for (const r of runs(d.v)) {
          const p = r.map((k, j) => `${j ? "L" : "M"}${f1(XL(k))},${f1(Y(d.v[k]))}L${f1(XR(k))},${f1(Y(d.v[k]))}`).join("");
          if (st === "step_area") body += `<path d="${p}L${f1(XR(r[r.length - 1]))},${f1(y0)}L${f1(XL(r[0]))},${f1(y0)}Z" fill="url(#${gid})"/>`;
          body += line(p);
        }
      } else if (st === "stack_area") {
        for (const r of runs(top[i])) {
          let p = r.map((k, j) => `${j ? "L" : "M"}${f1(XL(k))},${f1(Y(top[i][k]))}L${f1(XR(k))},${f1(Y(top[i][k]))}`).join("");
          for (let j = r.length - 1; j >= 0; j--) { const k = r[j]; p += `L${f1(XR(k))},${f1(Y(base[i][k]))}L${f1(XL(k))},${f1(Y(base[i][k]))}`; }
          body += `<path d="${p}Z" fill="${col}" fill-opacity="${i === 0 ? 0.4 : 0.6}" stroke="none"/>`;
        }
      } else if (st === "stack_bar" || st === "bar") {
        const gap = Math.min(sw * 0.2, 2), bw = st === "bar" ? (sw - gap) / Math.max(1, nBar) : sw - gap, off = st === "bar" ? gap / 2 + barI * bw : gap / 2;
        d.v.forEach((v, k) => {
          if (v == null) return;
          const a = st === "bar" ? y0 : Y(base[i][k]), b = st === "bar" ? Y(v) : Y(top[i][k]);
          body += `<rect x="${f1(XL(k) + off)}" y="${f1(Math.min(a, b))}" width="${f1(Math.max(0.3, bw))}" height="${f1(Math.max(0.5, Math.abs(a - b)))}" fill="${col}" fill-opacity="${st === "bar" ? 0.75 : i === 0 ? 0.5 : 0.7}"/>`;
        });
        if (st === "bar") barI++;
      } else if (st === "points") {
        d.v.forEach((v, k) => { if (v != null) body += `<ellipse cx="${f1(X(k))}" cy="${f1(Y(v))}" rx="${f1(Math.min(2.2, sw / 2))}" ry="2.2" fill="${col}"/>`; });
      } else if (st === "band") {
        for (const r of runs(d.v)) {
          const rr = r.filter((k) => d.lo[k] != null && d.hi[k] != null);
          if (rr.length) {
            let p = rr.map((k, j) => `${j ? "L" : "M"}${f1(XL(k))},${f1(Y(d.hi[k]))}L${f1(XR(k))},${f1(Y(d.hi[k]))}`).join("");
            for (let j = rr.length - 1; j >= 0; j--) { const k = rr[j]; p += `L${f1(XR(k))},${f1(Y(d.lo[k]))}L${f1(XL(k))},${f1(Y(d.lo[k]))}`; }
            body += `<path d="${p}Z" fill="${col}" fill-opacity="0.18" stroke="none"/>`;
          }
          body += line(r.map((k, j) => `${j ? "L" : "M"}${f1(r.length === 1 ? XL(k) : X(k))},${f1(Y(d.v[k]))}`).join("") + (r.length === 1 ? `L${f1(XR(r[0]))},${f1(Y(d.v[r[0]]))}` : ""));
        }
      }
    });
    const dec = nf(g.decimals, 1), scale = g.show_scale || !!rng.r;
    const lab = (a, side) => !rng[a] ? "" : `<span class="sc ${side}" style="top:0">${fmt(rng[a][1], dec)}</span><span class="sc ${side}" style="bottom:0">${fmt(rng[a][0], dec)}</span>`;
    sv.innerHTML = `<div style="position:relative"><svg class="gs" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px"><defs>${defs}</defs>${body}</svg>${scale ? lab("l", "l") + lab("r", "r") : ""}</div>`;
    const a0 = D.series[P0].v; let mi = -1, ma = -1;
    a0.forEach((v, k) => { if (v == null) return; if (mi < 0 || v < a0[mi]) mi = k; if (ma < 0 || v > a0[ma]) ma = k; });
    const u = esc(this.unit());
    const tl = (k) => {
      const dt = new Date(D.edges[k]);
      if (D.period === "month") return `${MON[dt.getMonth()]} ${dt.getFullYear()}`;
      const dd = dt.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
      if (D.period === "day") return dd;
      const tm = dt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      return D.span > 26 * 3600e3 ? `${dd} ${tm}` : tm;
    };
    const chg = !!(ser[P0] && ser[P0].change);
    if (!live || chg) {
      /* v1.4.2: Ø nach der Zeit mit Daten, nicht nach der Zahl der Punkte (Februar 28 Tage, Umstellungstag 23 h, halber Tag ohne Daten). Σ bleibt eine Summe. */
      const d0 = D.series[P0]; let sm = chg ? d0.zusatz || 0 : 0, zeit = 0;
      a0.forEach((v, k) => { if (v == null) return; const z = chg ? 1 : d0.w[k]; sm += v * z; zeit += z; });
      const av = mi < 0 ? null : chg ? sm : d0.mittel != null ? d0.mittel : zeit ? sm / zeit : null;
      this._gvs = null; this.gv.innerHTML = av == null ? `<span class="big">–</span>` : `<span class="gu" style="margin:0 4px 0 0">${chg ? "Σ" : "Ø"}</span><span class="big num">${fmt(av, dec)}</span><span class="gu">${u}</span>`; }
    mm.innerHTML = mi < 0 ? "" : `<div><b>Min</b><span class="num">${fmt(a0[mi], dec)} ${u}</span><span>${tl(mi)}</span></div>
      <div class="r"><b>Max</b><span class="num">${fmt(a0[ma], dec)} ${u}</span><span>${tl(ma)}</span></div>`;
  }
}

class MatrixMod {
  constructor(c, el) { this.c = c; this.el = el; this.sig = null; }
  onDisconnect() { nachholenAus(this); STAT.ab(this); if (this._ro) { this._ro.disconnect(); this._ro = null; } }
  cell(row, cell, hl, colCfg) {
    const s = cell && cell.entity ? this.h.states[cell.entity] : null, rg = colCfg && colCfg.range;
    const rv = rg && s ? STAT.get(this.h, cell.entity, rg, "change", this) : null;
    const v = rg ? rv : s ? zahl(s.state) : null, hn = rg && s && rv !== undefined ? STAT.hin(cell.entity, rg, "change") : "";
    const cls = `v${hl ? " hl" : ""}`;
    if (!s || v == null) return { sig: rv === undefined ? "l" : "x" + hn, html: `<td class="${cls} na" data-e="${esc(cell && cell.entity)}">${rv === undefined && rg && s ? "…" : "–"}${hn ? hinw(hn) : ""}</td>` };
    const pick = (k) => [cell, colCfg, row].map((o) => o && o[k]).find((x) => x !== "" && x != null);
    const pu = pick("unit");
    let unit = pu != null ? pu : s.attributes.unit_of_measurement || "", txt;
    if (pu === "auto") {
      const su = s.attributes.unit_of_measurement || "kWh";
      const e = v * (F_KWH[su] || 1);
      if (Math.abs(e) < 1) { unit = "Wh"; txt = fmt(e * 1000, 0); } else { unit = "kWh"; txt = fmt(e, nf(pick("decimals"), 2)); }
    } else txt = fmt(v * nf(pick("factor"), 1), nf(pick("decimals"), 1));
    const w = nf(cell.warn, null), b = nf(cell.bad, null);
    const col = b != null && v >= b ? COL.bad : w != null && v >= w ? COL.warn : w != null || b != null ? COL.ok : null;
    const dot = col ? `<span class="dot" style="background:${col}"></span>` : "";
    /* v1.1.6: Schluessel = komplettes Zell-Markup (vorher txt + Farbe: 2 Wh -> 2 kWh blieb stehen) */
    const html = `<td class="${cls}" data-e="${esc(cell.entity)}" title="${esc(s.attributes.friendly_name || cell.entity)}">${dot}${txt}${unit ? `<span class="u">${esc(unit)}</span>` : ""}${hn ? hinw(hn) : ""}</td>`;
    return { sig: html, html, u: unit };
  }
  /* v1.4.0: Eine abgeschnittene Zahl („1.5…“) ist eine falsche Zahl. Passt eine nicht in ihre Spalte, richten sich die Spalten nach dem
     Inhalt, notfalls rollt die Tabelle seitlich. */
  _passt() {
    const w = this.el.querySelector(".mxw"); if (!w) return;
    w.classList.remove("eng"); if ([...w.querySelectorAll("td.v")].some((d) => d.scrollWidth > d.clientWidth + 1)) w.classList.add("eng");
  }
  set hass(h) {
    this.h = h;
    if (!this._ro && window.ResizeObserver) { let b = 0; this._ro = new ResizeObserver((e) => { const w = Math.round(e[0].contentRect.width); if (w && Math.abs(w - b) > 4) { b = w; this._breit = true; this._passt(); } }); this._ro.observe(this.el); }
    const now = Date.now(); if (this._lt && now - this._lt < 1500) { nachholen(this, 1500 - (now - this._lt)); return; } this._lt = now;
    const c = this.c, cols = c.columns || [], rows = c.rows || [], n = cols.length, nr = rows.length;
    const hlLast = c.highlight_last !== false && n > 1, hlRow = !!c.highlight_last_row && nr > 1;
    /* v1.4.0: schmal steht die Einheit im Spaltenkopf; stehen in einer Spalte verschiedene (automatisch Wh/kWh), an jedem Wert. Vorher fehlte sie
       auf dem Handy ganz: „610“ (Wh) neben „5,22“ (kWh). */
    let sig = ""; const Z = rows.map((r) => Array.from({ length: n }, (_, i) => this.cell(r, (r.cells || [])[i], hlLast && i === n - 1, cols[i])));
    const einh = cols.map((_, i) => [...new Set(Z.map((z) => z[i].u).filter((u) => u != null))]), hatE = einh.some((e) => e[0]);
    const body = rows.map((r, ri) => {
      const cells = Z[ri]; cells.forEach((x, i) => { if (einh[i].length > 1) x.html = x.html.replace('<td class="v', '<td class="v gem'); });
      sig += cells.map((x) => x.sig).join("|") + "#";
      const ic = r.icon ? `<ha-icon icon="${esc(r.icon)}"></ha-icon>` : "";
      return `<tr${hlRow && ri === nr - 1 ? ' class="hr"' : ""}><td class="rl">${ic}${esc(r.label)}</td>${cells.map((x) => x.html).join("")}</tr>`;
    }).join("");
    if (/(^|\||#)l(\||#)/.test(sig)) nachholen(this, 1000);   /* v1.1.3: Statistik-Zelle laedt noch */
    if (sig === this.sig) return;
    this.sig = sig;
    const head = cols.map((col, i) => `<th class="${hlLast && i === n - 1 ? "hl" : ""}">${col.icon ? `<ha-icon icon="${esc(col.icon)}"></ha-icon>` : ""}${esc(col.name)}${hatE ? `<span class="hu">${(einh[i].length === 1 && esc(einh[i][0])) || "&nbsp;"}</span>` : ""}</th>`).join("");
    this.el.innerHTML = `${c.name ? `<div class="mx-t">${esc(c.name)}</div>` : ""}<div class="mxw"><table style="${c.label_width ? `--rlw:${esc(c.label_width)}` : ""}">
      <thead><tr><th class="rl"></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    if (this._breit || !this._ro) this._passt();   /* v1.4.1: beim ersten Mal prueft der ResizeObserver, ohne eigenes Layout */
  }
}

class BatteriesMod {
  constructor(c, el) {
    this.c = c; this.last = 0; this.sig = null;
    const sp = nf(c.columns, 1);
    el.innerHTML = `<div class="batw"><div class="bats${sp > 2 ? " sp3" : sp > 1 ? " sp2" : ""}" style="grid-template-columns:repeat(${sp},minmax(0,1fr))"></div></div>`;
    this.box = el.firstChild.firstChild;
  }
  area(h, id) {
    const e = (h.entities || {})[id] || {};
    let a = e.area_id;
    if (!a && e.device_id && h.devices && h.devices[e.device_id]) a = h.devices[e.device_id].area_id;
    return a || null;
  }
  onDisconnect() { nachholenAus(this); }
  set hass(h) {
    this._h = h;
    const now = Date.now();
    if (this.last && now - this.last < 5000) { nachholen(this, 5000 - (now - this.last)); return; }
    this.last = now;
    const c = this.c, inc = c.areas || [], exA = c.exclude_areas || [], low = nf(c.low, 20), mid = nf(c.mid, 50);
    let ex = null; try { ex = c.exclude ? new RegExp(c.exclude, "i") : null; } catch (e) { ex = null; }
    const list = [];
    for (const [id, s] of Object.entries(h.states)) {
      if (!/^(sensor|binary_sensor)\./.test(id) || s.attributes.device_class !== "battery") continue;
      if (ex && ex.test(id)) continue;
      const a = this.area(h, id);
      if (inc.length && !inc.includes(a)) continue;
      if (exA.length && exA.includes(a)) continue;
      const bin = id.startsWith("binary_sensor."), z = zahl(s.state), v = z == null ? NaN : z;
      const bx = bin && s.state !== "on" && s.state !== "off";
      const key = bin ? (s.state === "on" ? -1 : bx ? 2000 : 1000) : isNaN(v) ? 2000 : v;
      list.push({ id, s, a, bin, v, key });
    }
    list.sort((x, y) => x.key - y.key);
    const rows = list.map(({ id, s, a, bin, v }) => {
      const bx = bin && s.state !== "on" && s.state !== "off";
      const col = bx ? COL.off : bin ? (s.state === "on" ? COL.bad : COL.ok) : isNaN(v) ? COL.off : v <= low ? COL.bad : v <= mid ? COL.warn : COL.ok;
      const pct = bx ? 0 : bin ? (s.state === "on" ? 10 : 100) : isNaN(v) ? 0 : Math.min(100, Math.max(0, v));
      const lvl = Math.round(v / 10) * 10;
      const icon = bx ? "mdi:battery-unknown" : bin ? (s.state === "on" ? "mdi:battery-alert" : "mdi:battery") : isNaN(v) ? "mdi:battery-unknown" : lvl >= 100 ? "mdi:battery" : lvl <= 0 ? "mdi:battery-outline" : `mdi:battery-${lvl}`;
      const txt = bin ? (s.state === "on" ? "Schwach" : s.state === "off" ? "OK" : "–") : isNaN(v) ? "—" : `${Math.round(v)} %`;
      const red = s.state === "on" || (!isNaN(v) && v <= low);
      const name = (s.attributes.friendly_name || id).replace(/\s*(Batterie|Battery level|Battery|battery_soc)\s*$/i, "").replace(/\s+/g, " ").trim();
      const ar = a && h.areas ? h.areas[a] : null, fl = ar && ar.floor_id && h.floors ? h.floors[ar.floor_id] : null;
      const lab = ar ? (fl ? `${fl.name} · ${ar.name}` : ar.name) : "Ohne Raum";
      return `<div class="bat" data-e="${esc(id)}"><ha-icon icon="${icon}" style="color:${col}"></ha-icon><div class="bn">${esc(name)}</div>
        <div class="bl">${esc(lab)}</div><div class="bs num" style="color:${red ? COL.bad : "var(--ea-schrift)"}">${esc(txt)}</div><div class="bb"><i style="width:${pct}%;background:${col}"></i></div></div>`;
    });
    const html = rows.length ? rows.join("") : `<div class="none">keine Akkus in diesem Bereich</div>`;
    if (html === this.sig) return;
    this.sig = html; this.box.innerHTML = html;
  }
}

const REG = (window.energieAtlas = window.energieAtlas || { modules: {}, editors: {} });
/* v0.18/0.19: gemeinsamer Unterbau fuer Modul-Pakete (statt eigener Kopien je Paket) */
/* v1.5.2: Wer mit der Tastatur bedient, behaelt seine Stelle, wenn neue Werte das HTML ersetzen. Gemerkt wird der wievielte Knopf es war; hat sich ihre
   Zahl oder ihr Zweck geaendert, bleibt es beim bisherigen Verhalten. Textfelder behandeln die Module selbst. */
const FOKUS = "button, [tabindex]";
const fokusMerken = (box) => {
  const w = box.getRootNode && box.getRootNode(), a = w && w.activeElement; if (!a || a === box || !box.contains(a) || !a.matches(FOKUS)) return () => {};
  const zweck = (e) => `${e.tagName}|${[...e.attributes].filter((x) => x.name.startsWith("data-") || x.name === "id").map((x) => x.name + "=" + x.value).join("|")}`;
  const L = [...box.querySelectorAll(FOKUS)], i = L.indexOf(a), z = zweck(a);
  return () => { const M = box.querySelectorAll(FOKUS); if (M.length === L.length && M[i] && zweck(M[i]) === z && !M[i].disabled) M[i].focus({ preventScroll: true }); };
};
/* HTML-Schutz: gleiches HTML wird nicht neu gesetzt; el.__same = uebersprungen (dann keine Listener erneut anhaengen) */
const guardHTML = (el, nurFokus) => { if (!el || el.__eaG) return; el.__eaG = true; const d = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML"); if (!d || !d.set) return; let last = null;
  Object.defineProperty(el, "innerHTML", { configurable: true, get() { return d.get.call(this); }, set(v) { v = String(v); this.__same = !nurFokus && v === last && this.childNodes.length > 0; if (this.__same) return; last = v; const fk = fokusMerken(this); d.set.call(this, v); fk(); } }); };
/* Grundklasse: Paket setzt static baseCss (gemeinsames CSS), css (je Modul), defaults, throttle (ms, Standard 2000) und update(force);
   optional _click(ev), _draw() (nach _load), onDisconnect(), onSichtbar() (wieder im Bild). this._ds = Datenquelle aus dem Kartenkopf. */
/* v1.3.4: Form der Felder an die Vorgabe angleichen: leere Liste im YAML ("series:"), leere Eintraege, ein einzelner Eintrag ohne "-",
   Zahl als Text oder leer. Vorher stand statt des Moduls "Cannot read properties of null" da. */
const formen = (c, D) => {
  const isO = (x) => x && typeof x === "object" && !Array.isArray(x);
  for (const [k, d] of Object.entries(D || {})) {
    const v = c[k];
    if (Array.isArray(d)) {
      const ob = isO(d[0]), a = Array.isArray(v) ? v : isO(v) ? (ob && Object.keys(v).length ? [v] : []) : ob || !has(v) ? [] : [v];
      c[k] = ob ? a.filter(isO) : a;
    } else if (isO(d)) { if (!isO(v)) c[k] = JSON.parse(JSON.stringify(d)); }
    else if (typeof d === "number") c[k] = v === "" || v == null || !Number.isFinite(Number(v)) ? d : Number(v);
    else if (typeof d === "boolean") { if (v === "" || v == null) c[k] = d; }
    else if (typeof d === "string" && v != null && typeof v !== "string") c[k] = Array.isArray(v) ? (typeof v[0] === "string" ? v[0] : "") : isO(v) ? "" : String(v);
  }
  return c;
};
/* v1.3.4: Zahlenfelder absichern: { feld: [min, max, vorgabe] }. Leer oder keine Zahl = Vorgabe, sonst auf min…max begrenzt.
   "days: 1000000" (Tippfehler) baute sonst eine Million Balken und fror den Tab ein, "hours: 0" ergab ein leeres Bild mit NaN. */
const grenzen = (c, G) => { for (const [k, [a, b, d]] of Object.entries(G)) { const v = c[k] === "" || c[k] == null || typeof c[k] === "object" ? NaN : Number(c[k]); c[k] = Number.isFinite(v) ? Math.min(b, Math.max(a, /hours|stunden|_h$/.test(k) ? v : Math.round(v))) : d; } return c; };
/* v1.3.4: gleicher Text wird nicht neu gesetzt (Flussbilder schrieben alle 1,5 s jeden Wert neu, auch ohne Aenderung) */
const guardText = (root) => { const d = Object.getOwnPropertyDescriptor(Node.prototype, "textContent"); if (!root || !d || !d.set) return;
  root.querySelectorAll("[id]").forEach((el) => { if (el.__eaT) return; el.__eaT = true;
    Object.defineProperty(el, "textContent", { configurable: true, get() { return d.get.call(this); }, set(v) { v = v == null ? "" : String(v); if (d.get.call(this) !== v) d.set.call(this, v); } }); }); };
/* v1.4.1: Erstes Zeichnen, sobald der ResizeObserver die Breite meldet (noch im selben Bild). Vorher fragte jedes Modul beim Aufbau selbst nach
   seiner Breite – der Browser rechnete das Layout dafuer je Modul einmal durch – und zeichnete kurz darauf ein zweites Mal.
   Meldet er nichts (Ansicht verdeckt, Breite 0), wird nach 150 ms wie frueher gezeichnet. true = noch warten. */
const breiteAbwarten = (m, zeichne) => {
  if (m._w || m._bAlt || !m._ro || !m.el.isConnected) return false;
  if (!m._bT) m._bT = setTimeout(() => { m._bAlt = true; if (!m._w && !m._gone && m.el.isConnected) zeichne(); }, 150);
  return true;
};
/* v1.5.0: Geruest aller Themen-Module. Vorher hatte fast jedes Paket sein eigenes: Schattenbaum mit Stil und Rahmen, Klick (erst die Legende, dann
   _click), Breitenmessung, Klasse "compact". Ein Paket ueberschreibt nur, was bei ihm anders ist. */
class Geruest {
  static get schmal() { return 560; }     /* darunter traegt der Rahmen die Klasse compact */
  static get schwelle() { return 12; }    /* so viele Pixel muss sich die Breite aendern, damit neu gezeichnet wird */
  /* css = Stil des Moduls, innen = Inhalt bis zum ersten Zeichnen; roh = HTML-Schutz nicht einbauen (Module, die ihr HTML selbst vergleichen) */
  _rahmen(el, css, innen = `<div class="load">Lade…</div>`, klasse = "glass", roh) {
    this.el = el;
    this.shadowRoot = el.shadowRoot || el.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>${css}${LEG.css}</style><div class="${klasse}">${innen}</div>`;
    this._kasten = this.shadowRoot.querySelector(`.${klasse}`); guardHTML(this._kasten, roh);
    /* v1.2.0: Legenden-Klick vor dem Modul-Klick (der sonst z. B. Details oeffnet) */
    this.shadowRoot.addEventListener("click", (e) => { if (!LEG.klick(this, e, () => this._legNeu())) this._click(e); });
    if (!this._neueBreite || !window.ResizeObserver) return;
    this._ro = new ResizeObserver((e) => { const w = Math.round(e[0].contentRect.width), alt = this._w; if (w > 0 && Math.abs(w - (alt || 0)) > this.constructor.schwelle) { this._w = w; this._neueBreite(alt); } });
    this._ro.observe(el);
  }
  get box() { return this._kasten; }
  $(id) { return this.shadowRoot.getElementById(id); }
  _breite(min, max, sonst) { return Math.max(min, Math.min(max, this._w || this.el.clientWidth || sonst)); }
  _compact() { return this._breite(0, Infinity, 800) < this.constructor.schmal; }
  /* Klick auf ein Element mit data-entity oeffnet die Entitaet */
  _click(ev) { const n = klickZiel(ev, "entity"); if (n) { ev.stopPropagation(); mehrInfo(this.el, n.dataset.entity); } }
  _legNeu() {}
}
class GlassBase extends Geruest {
  static get baseCss() { return ""; }
  static get css() { return ""; }
  static get throttle() { return 2000; }
  constructor(c, el, ctx) {
    super(); const K = this.constructor;
    this._ds = (ctx && ctx.ds) || {};
    this._config = JSON.parse(JSON.stringify({ ...(K.defaults || {}), ...(c || {}) }));
    formen(this._config, K.defaults); if (K.grenzen) grenzen(this._config, K.grenzen);
    this._dirty = true; this._at = 0;
    this._rahmen(el, `${K.baseCss}${K.css || ""}`);
  }
  _neueBreite() { this._dirty = true; this._resized = true; this._update(true); }
  set hass(h) {
    if (!this.el.isConnected && this._seen) { if (this._ro) this._ro.disconnect(); return; }
    if (this.el.isConnected) this._seen = true;
    this._hass = h; if (breiteAbwarten(this, () => this._update(true))) return;
    const thr = this.constructor.throttle || 2000, age = this._last ? Date.now() - this._last : Infinity;
    if (age > thr) { clearTimeout(this._trail); this._trail = null; this._update(false); }
    else if (!this._trail) this._trail = setTimeout(() => { this._trail = null; if (this.el.isConnected && !this._gone) this._update(false); }, thr - age + 20);
  }
  _draw() {}
  /* v1.6.0: einmal neu zeichnen, auch wenn im selben Moment mehrere Antworten kommen */
  _gleich() { if (!this._glT) this._glT = setTimeout(() => { this._glT = null; if (this._hass && this.el.isConnected) this._update(true); }, 0); }
  /* v1.2.0: nach Legenden-Klick neu zeichnen (Module mit eigenem Zeichenweg ueberschreiben das) */
  _legNeu() { this._dirty = true; this._sig = null; if (this.box) this.box.__same = false; this._update(true); }
  /* v1.3.4: Daten aelter als ms? Nach einem Fehler schon nach 60 s (vorher blieb die Fehlermeldung das ganze Intervall stehen, 5–30 min) */
  _alt(ms) { return !this._at || Date.now() - this._at > (this._err ? Math.min(ms, 60e3) : ms); }
  _update(force) {
    if (this._gone || !this._hass || !this.shadowRoot) return;   /* v1.3.4: Card entfernt – eine spaete Antwort loeste sonst neue Abfragen/Abos aus */
    this._last = Date.now();
    this.box.classList.toggle("compact", this._compact());
    try { this.update(force); } catch (e) { this.box.innerHTML = `<div class="err">Fehler: ${esc(e.message || e)}</div>`; this._dirty = true; }
  }
  /* v1.4.0: Statistik ueber die gemeinsame Abfrage; Verbrauchszeilen (change) ohne Zaehler-Ruecksprünge (Regel 5) */
  async _stats(ids, start, period, types, end, units) {
    const zv = types.includes("change");
    const r = await statistik(this._hass, { ids, von: start, bis: end, raster: period, typen: zv ? [...new Set([...types, "sum"])] : types, einheiten: units });
    if (zv) for (const id of Object.keys(r)) r[id] = sauber(r[id], +new Date(start));
    return r;
  }
  /* v1.5.0: Verlauf nachladen (alle 5 min, nach einem Fehler nach 1 min) oder neu zeichnen. hole(bis) -> Daten in _res; Beginn _t0 = std Stunden zurueck
     auf dem 5-min-Raster, ohne std heute 0 Uhr (dann auch bei Tageswechsel neu) */
  _verlauf(force, hole, std, alle = 5 * 60e3) {
    if (this._alt(alle) || (std == null && midnight().getTime() !== +(this._t0 || 0)))
      this._load(async () => { const bis = new Date(); this._t0 = std == null ? midnight() : new Date(Math.floor((bis - std * 3600e3) / M5) * M5); this._res = await hole(bis); });
    else if (force || this._resized) { this._resized = false; this._draw(); }
  }
  /* Fehler oder noch keine Daten: true = nichts zu zeichnen (ein Fehler steht dann im Kasten) */
  _leer(box = this.box, da = this._res) { if (this._err && box) box.innerHTML = `<div class="err">Fehler: ${esc(this._err)}</div>`; return !box || !!this._err || !da; }
  /* Datenabruf ohne Doppelaufrufe; danach _draw() */
  async _load(fn) {
    if (this._loading) return;
    this._loading = true;
    try { await fn(); this._err = null; } catch (e) { this._err = e.message || String(e); }
    finally { this._at = Date.now(); this._loading = false; if (!this._gone && !breiteAbwarten(this, () => this._update(true))) this._draw(); }   /* v1.6.0: Aus dem Vorrat sind die Daten vor der Breite da – trotzdem nur einmal zeichnen */
  }
}
/* v1.5.0: Module mit einer festen Statistik-Abfrage (Zaehlerstaende je Tag, Leistung, Energie je Tag). Das Modul nennt _frage(frisch) -> Daten und
   draw(compact) -> HTML. Schlaegt das Nachladen fehl, bleibt der alte Stand stehen, der Grund steht darunter, neuer Versuch nach 1 min. */
class DatenMod extends GlassBase {
  static get alle() { return 30 * 60e3; }     /* so oft neu laden */
  static get live() { return 10e3; }          /* so oft mit den aktuellen Werten neu zeichnen */
  static get laden() { return "Lade…"; }
  _faellig() { return false; }                /* frueher neu laden, z. B. neue Ablesung, neuer Tag */
  _hinweise() { return []; }                  /* eigene Zeilen unter dem Inhalt */
  /* die erste Abfrage geht sofort hinaus, nur das Zeichnen wartet auf die Breite */
  set hass(h) { super.hass = h; if (this._hass && !this._at && !this._loading && !this._gone) this._holen(); }
  _holen() {
    const neu = !this._loading && this._faellig();
    if (neu || this._alt(this.constructor.alle)) { const frisch = neu || !!this._err; this._load(async () => { this._raw = await this._frage(frisch); this._fetched = Date.now(); }); }
  }
  update(force) { this._holen(); if (force || !this._bild || Date.now() - this._bild > this.constructor.live) this._draw(); }
  _draw() {
    if (!this._hass) return; this._bild = Date.now(); const box = this.box, err = (t) => { box.innerHTML = `<div class="err">Fehler: ${esc(t)}</div>`; };
    if (!this._raw) { if (this._err) err(this._err); else box.innerHTML = `<div class="load">${this.constructor.laden}</div>`; return; }
    try { box.innerHTML = this.draw(this._compact()); } catch (e) { err(e.message || e); return; }
    box.querySelectorAll(".ea-stale").forEach((x) => x.remove());   /* v1.1.6: nicht anhaeufen (gleiches HTML wird nicht neu gesetzt) */
    for (const t of this._hinweise()) if (t) box.insertAdjacentHTML("beforeend", `<div class="sub bad ea-stale" style="opacity:.9">${t}</div>`);
    if (this._err) box.insertAdjacentHTML("beforeend", `<div class="sub bad ea-stale">Aktualisierung fehlgeschlagen – zeige Stand ${hhmm(this._fetched)}, neuer Versuch in 1 min</div>`);
  }
}
REG.resolveRange = resolveRange; REG.extCall = dbWerte; REG.neuZeichnen = neuZeichnen;
/* v1.6.0: Die Datenbank des Vorrats wird schon hier geoeffnet und gelesen, zuerst die Reihen dieser Ansicht: So ist meist alles da, bevor die Cards stehen */
const lies = (d, nur) => new Promise((ok, nok) => { const R = d.transaction("reihen").objectStore("reihen"), Q = nur ? R.index("p") : R, k = Q.getAllKeys(nur), w = Q.getAll(nur); w.onsuccess = () => ok(k.result.map((x, i) => [x, w.result[i]])); k.onerror = w.onerror = nok; });
REG.ablage = new Promise((ok, nok) => { const r = indexedDB.open("energie-atlas", 1); r.onupgradeneeded = () => r.result.createObjectStore("reihen").createIndex("p", "p", { multiEntry: true }); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = nok; setTimeout(nok, 1500); })
  .then((d) => { const p = location.pathname; return { d, hier: lies(d, IDBKeyRange.bound(p, p + "/\uffff")), alles: lies(d) }; }).catch(() => null); if (REG.ablageDa) REG.ablageDa(REG.ablage);
REG.abfragen = { statistik: statFrage, verlauf: verlaufFrage, raus: () => { for (const g of SQ.warte.values()) g.los(); } }; if (REG.vorrat) REG.vorrat.bereit();

/* v0.20: has(v) = Feld gesetzt (nicht leer) -> Pakete blenden Elemente mit leerem optionalem Feld aus; REG.req[type] = Pflichtfelder fuer den Editor */
const has = (v) => v != null && v !== "" && !(Array.isArray(v) && !v.length);
/* v1.3.3: Achsenraster gegen Ausreisser absichern. Ein einzelner unsinniger Messwert (z. B. 4.294.967.295 W von einem
   Modbus-Geraet oder ein verlesener Zaehlerstand) liess sonst Millionen Rasterlinien entstehen und fror den ganzen Browser-Tab ein.
   stufe(u, spanne): die gewohnte Schrittweite u, solange damit hoechstens 12 Linien entstehen - sonst die naechste runde 1-2-5-Stufe.
   achse(a, b, u):   die Rasterwerte von a bis b im Abstand u; hoechstens 60, bei ungueltigen oder unendlichen Grenzen keine. */
const stufe = (u, spanne, max = 12) => {
  if (!(u > 0) || !isFinite(u)) u = 1;
  if (!isFinite(spanne) || !(spanne / u > max)) return u;
  const roh = spanne / max, p = Math.pow(10, Math.floor(Math.log10(roh))), f = roh / p;
  return Math.max(u, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p);
};
const achse = (a, b, u) => {
  const out = [];
  if (!(u > 0) || !isFinite(u) || !isFinite(a) || !isFinite(b)) return out;
  for (let v = a; v <= b && out.length < 60; v += u) out.push(v);
  return out;
};
/* v1.3.4: Linienfarbe; leer = Farbe aus der Reihe (vorher stroke="" bzw. "undefined": Kurve unsichtbar, Balken schwarz) */
const PALETTE = ["#e0a000", "#000080", "#b22222", "#1e6fd9", "#228b22", "#7b3fb5", "#e07000", "#00897b"];
const farbe = (c, i = 0) => esc(c || PALETTE[i % PALETTE.length]);
/* v1.3.4: Zeitachse fuer Verlaeufe ueber mehrere Stunden bis Tage: volle Stunden in Ortszeit, Abstand mindestens minPx;
   ueber 36 h steht an Mitternacht das Datum. Bis 24 h dieselben Striche wie vorher (grund = 3, 4 oder 6 Stunden). */
const zeitachse = (t0, t1, breite, grund = 3, minPx = 36) => {
  const std = (t1 - t0) / 3600e3, out = []; if (!(std > 0) || !(breite > 0)) return out;
  let s = 336; for (const k of [grund, 6, 12, 24, 48, 72, 168]) if (k >= grund && (k * breite) / std >= minPx) { s = k; break; }
  const d = new Date(t0), tag0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); d.setMinutes(0, 0, 0); if (d.getTime() < t0) d.setTime(d.getTime() + 3600e3);
  for (let t = d.getTime(); t <= t1 && out.length < 200; t += 3600e3) {
    const x = new Date(t), h = x.getHours();
    if (s < 24 ? h % s : h !== 0 || Math.round((t - tag0) / 864e5) % (s / 24)) continue;
    out.push({ t, txt: std > 36 && h === 0 ? `${x.getDate()}.${x.getMonth() + 1}.` : `${String(h).padStart(2, "0")}:00` });
  }
  return out;
};
/* Zeit im Tooltip: ueber 26 h mit Tag */
const zeitTip = (t, spanne) => new Date(t).toLocaleString("de-DE", { ...(spanne > 26 * 3600e3 ? { weekday: "short", day: "2-digit", month: "2-digit" } : {}), hour: "2-digit", minute: "2-digit" });
/* v1.3.4: Tagesraster in 5-min-Feldern ab Mitternacht: n = 288, am Umstellungstag 276 bzw. 300 (vorher fest 288: Achse und Nachtschatten
   lagen 1 h neben den Daten, im Herbst fehlte die letzte Stunde). std(h) = Feld der vollen Stunde h, zeit(iso) = Feld derselben Uhrzeit heute. */
const tagRaster = (t0) => {
  const d = new Date(t0), y = d.getFullYear(), m = d.getMonth(), g = d.getDate(), n = Math.round((new Date(y, m, g + 1) - t0) / 300e3) || 288;
  const std = (h) => Math.min(n - 1, Math.round((new Date(y, m, g, h) - t0) / 300e3));
  const zeit = (iso) => { const x = new Date(iso); return (((new Date(y, m, g, x.getHours(), x.getMinutes()) - t0) / 300e3) * (n - 1)) / n; };
  return { n, std, zeit };
};
const anySet = (a) => (Array.isArray(a) ? a : [a]).some(has);   // irgendein Feld der Liste gesetzt
const socColor = (p) => (p == null ? "#888" : p >= 60 ? "#2e9d3a" : p >= 30 ? "#e0a000" : "#c0392b");   // Ladestand
/* v1.5.0: Farben und Regeln der Energie-Module (standen in fuenf Paketen je einmal). RUHE_W: darunter ruht ein Speicher bzw. eine Leitung */
const FARBE = { solar: "#e0a000", sun: "#f5b400", import: "#b22222", export: "#228b22", batt: "#1e6fd9", dis: "#e07000", home: "#000080", soc: "#7b3fb5", ac: "#0f8b8d" }, RUHE_W = 15;
const speicher = {
  /* + laden, − entladen */
  text: (p, ohne = "–") => (p == null ? ohne : p > RUHE_W ? "lädt" : p < -RUHE_W ? "entlädt" : "Ruhe"),
  klasse: (p) => (p > RUHE_W ? "chg" : p < -RUHE_W ? "dis" : ""),
  farbe: (p) => (p > RUHE_W ? FARBE.batt : p < -RUHE_W ? FARBE.dis : "var(--ea-text,#555)"),
  icon: (soc, p) => (soc == null ? "mdi:home-battery" : p > RUHE_W ? "mdi:battery-charging-high" : soc > 90 ? "mdi:battery" : soc > 60 ? "mdi:battery-70" : soc > 30 ? "mdi:battery-40" : "mdi:battery-10"),
  /* Zeit, bis die Energie (kWh) bei der Leistung (W) geflossen ist -> "3:24 h" */
  rest: (energie, watt) => hm(energie / (Math.abs(watt) / 1000)),
  /* Balken von der Mitte aus: laden nach rechts, entladen nach links */
  balken: (p, max) => { const w = Math.min(50, (Math.abs(p || 0) / max) * 50); return (p || 0) >= 0 ? `<i style="left:50%;width:${w}%;background:${FARBE.batt}"></i>` : `<i style="left:${50 - w}%;width:${w}%;background:${FARBE.dis}"></i>`; },
  /* gezeichnete Akku-Zelle: Fuellstand und Bewegung. v1.3.4: ein Lesefehler (z. B. 65535 %) laeuft nicht ueber die Karte */
  zelle: (el, soc, p) => { const k = `liq ${speicher.klasse(p)}`.trim(), s = Math.min(100, Math.max(0, soc || 0)); if (el.className !== k) el.className = k; el.style.height = `calc(${s}% - 8px * ${s / 100})`; el.style.background = socColor(soc); },
};
/* laufende Punkte auf einer Linie: an ab 15 W, Tempo nach Leistung, rueck = andersherum */
const flussLinie = (p, w, rueck) => { if (!p) return; const an = Math.abs(w || 0) > RUHE_W; p.classList.toggle("on", an); p.classList.toggle("rev", an && !!rueck);
  if (an) { const d = `${Math.max(0.45, Math.min(4, 26 / Math.sqrt(Math.abs(w)))).toFixed(2)}s`; if (p.style.animationDuration !== d) p.style.animationDuration = d; } };
/* Deckkraft der Fluss-Kreise in Prozent, leer = wie im Stil */
const kreisDeckkraft = (el, v) => { const p = pct(v); if (p == null) el.style.removeProperty("--ea-kreis"); else el.style.setProperty("--ea-kreis", p); };
/* v1.4.0: Bausteine der Editor-Felder (vorher je Paket eigene) */
const feld = { ENT: { entity: {} }, ENTS: { entity: { multiple: true } }, TXT: { text: {} }, ICON: { icon: {} }, COLOR: { text: { type: "color" } }, BOOL: { boolean: {} }, OBJ: { object: {} }, ANY: { number: { mode: "box", step: "any" } },
  NUM: (min, max, step = 1) => ({ number: { min, max, step, mode: "box" } }), SEL: (o) => ({ select: { mode: "dropdown", options: o.map(([value, label]) => ({ value, label })) } }), f: (name, label, selector) => ({ name, label, selector }) };
/* ===================== v1.5.0: Bausteine der Themen-Module =====================
   Was mehrere Pakete gleich machen, steht hier einmal: Klick auf eine Entitaet, Diagramm-Teile, Fadenkreuz mit Tooltip. */
const mehrInfo = (el, id) => el.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
/* erstes Element unter dem Klick mit einem der data-Felder (leer zaehlt nicht) */
const klickZiel = (ev, ...felder) => ev.composedPath().find((x) => x && x.dataset && felder.some((f) => x.dataset[f]));
/* Diagramme. Der Rahmen haelt Groesse und Raender; X(i) und Y(v) rechnen Feld bzw. Wert in Bildpunkte um; null = Luecke, sie bleibt leer. */
const dia = {
  rahmen: (W, H, pL, pR, pT, pB) => ({ W, H, pL, pR, pT, pB, pw: W - pL - pR, ph: H - pT - pB }),
  /* Statistikzeilen auf ein festes Raster ab t0 (n Felder zu je schritt ms); um = Umrechnung je Wert */
  reihe(zeilen, t0, schritt, n, feld = "mean", um) {
    const out = new Array(n).fill(null);
    for (const r of zeilen || []) { const i = Math.round((r.start - t0) / schritt), v = r[feld]; if (i >= 0 && i < n && v != null) out[i] = um ? um(v) : v; }
    return out;
  },
  /* zusammenhaengende Abschnitte mit Daten als [erstes, letztes Feld]; da(i) = Feld i hat Daten */
  abschnitte(n, da, von = 0) { const L = []; let a = -1; for (let i = von; i <= n; i++) { const ok = i < n && da(i); if (ok && a < 0) a = i; if (!ok && a >= 0) { L.push([a, i - 1]); a = -1; } } return L; },
  /* runde Achse ab 0: Schritt 1-2-5 fuer etwa teile Linien, luft = Platz ueber dem Hoechstwert; stellen = Nachkommastellen der Beschriftung */
  skala(max, teile, luft) {
    const roh = max / teile, p = Math.pow(10, Math.floor(Math.log10(roh))), n = roh / p, schritt = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
    return { schritt, max: Math.ceil((max * luft) / schritt) * schritt, stellen: schritt < 1 ? Math.min(3, Math.ceil(-Math.log10(schritt) - 1e-9)) : 0 };
  },
  zug: (a, e, X, Y, vor = "M") => { let d = ""; for (let q = a; a <= e ? q <= e : q >= e; q += a <= e ? 1 : -1) d += `${q === a ? vor : "L"}${X(q).toFixed(1)},${Y(q).toFixed(1)} `; return d; },
  linie: (w, X, Y) => dia.abschnitte(w.length, (i) => w[i] != null).map(([a, e]) => dia.zug(a, e, X, (q) => Y(w[q]))).join(""),
  flaeche: (w, X, Y, y0) => dia.abschnitte(w.length, (i) => w[i] != null).map(([a, e]) => `${dia.zug(a, e, X, (q) => Y(w[q]))}L${X(e).toFixed(1)},${y0.toFixed(1)} L${X(a).toFixed(1)},${y0.toFixed(1)} Z `).join(""),
  /* gestapelte Flaeche zwischen unten[] und oben[] je Abschnitt; -> [Flaeche, Oberkante] */
  band(teile, X, Y, unten, oben) { let f = "", l = ""; for (const [a, e] of teile) { const o = dia.zug(a, e, X, (q) => Y(oben[q])); f += `${o}${dia.zug(e, a, X, (q) => Y(unten[q]), "L")}Z `; l += o; } return [f, l]; },
  /* Balken ab der Nulllinie, je Feld einer; unter |ab| keiner */
  balken: (F, w, X, Y, ab, farbe) => { const b = Math.max(1, F.pw / w.length), y0 = Y(0); return w.map((v, i) => { if (v == null || Math.abs(v) < ab) return ""; const y1 = Y(v); return `<rect x="${(X(i) - b / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${b.toFixed(2)}" height="${Math.abs(y1 - y0).toFixed(1)}" fill="${farbe(v)}" fill-opacity=".55"/>`; }).join(""); },
  /* waagerechte Linien mit Beschriftung links; null0 = Deckkraft der Nulllinie */
  gitter: (F, werte, Y, text, null0 = 0.35, sonst = 0.1) => werte.map((v) => `<line x1="${F.pL}" x2="${F.W - F.pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="${v === 0 ? null0 : sonst}"/><text x="${F.pL - 4}" y="${Y(v) + 4}" text-anchor="end">${text(v)}</text>`).join(""),
  /* Beschriftung in Tausend: "1,5k"; fest = immer so viele Nachkommastellen */
  k: (v, fest) => (Math.abs(v) >= 1000 ? fmtN(v / 1000, fest ?? (v % 1000 ? (v % 100 ? 2 : 1) : 0)) + "k" : fmtN(v, 0)),
  /* Ladestand 0–100 % rechts: Hoehe je Prozentwert und die Beschriftung */
  ys: (F) => (p) => F.pT + ((100 - Math.min(100, Math.max(0, p))) / 100) * F.ph,
  prozent: (F, werte, YS, farbe) => werte.map((p) => `<text x="${F.W - F.pR + 4}" y="${YS(p) + 4}" style="fill:${farbe}">${p}%</text>`).join(""),
  senkrecht: (F, x, kraft, stil = "stroke:var(--ea-schrift)", mehr = "") => `<line x1="${x}" x2="${x}" y1="${F.pT}" y2="${F.pT + F.ph}" style="${stil}" stroke-opacity="${kraft}"${mehr}/>`,
  unten: (F, x, text, ab = 6) => `<text x="${x}" y="${F.H - ab}" text-anchor="middle">${text}</text>`,
  /* Zeitachse ueber Stunden bis Tage (zeitachse), auf Wunsch mit senkrechten Linien */
  zeiten: (F, t0, schritt, n, X, grund, linien = true, ab = 6) => zeitachse(t0, t0 + (n - 1) * schritt, F.pw, grund).map((z) => { const x = X((z.t - t0) / schritt); return (linien ? dia.senkrecht(F, x, 0.06) : "") + dia.unten(F, x, z.txt, ab); }).join(""),
  /* volle Stunden eines Tagesrasters: "00", "03" … */
  stunden: (F, TR, X, alle, von = 0, bis = TR.n - 1, letzte = 24) => { let g = ""; for (let h = 0; h <= letzte; h += alle) { const i = TR.std(h); if (i >= von && i <= bis) g += dia.unten(F, X(i), String(h).padStart(2, "0")); } return g; },
  jetzt: (F, X, t0, schritt, n) => { const i = (Date.now() - t0) / schritt; return i < n ? dia.senkrecht(F, X(i), ".5", "stroke:var(--ea-akzent,#000080)") : ""; },
  /* Nacht hinterlegt: vor Sonnenaufgang, nach Sonnenuntergang (Tagesraster TR) */
  nacht(F, X, TR, sonne) {
    const a = (sonne && sonne.attributes) || {}; if (!a.next_rising || !a.next_setting) return "";
    const auf = X(TR.zeit(a.next_rising)), unter = X(TR.zeit(a.next_setting)), r = (x, w) => `<rect x="${x.toFixed(1)}" y="${F.pT}" width="${Math.max(0, w).toFixed(1)}" height="${F.ph}" fill="rgba(0,0,60,0.06)"/>`;
    return r(F.pL, auf - F.pL) + r(unter, F.W - F.pR - unter);
  },
  /* Felder ohne jeden Wert leicht grau: sichtbare Luecke */
  luecke: (F, x0, x1, kraft = 0.05) => `<rect x="${x0.toFixed(1)}" y="${F.pT}" width="${Math.max(0.5, x1 - x0).toFixed(2)}" height="${F.ph}" style="fill:var(--ea-schrift)" fill-opacity="${kraft}"/>`,
  /* fertiges Bild mit Fadenkreuz, Trefferflaeche und Tooltip; danach zeiger() */
  bild: (F, g) => `<div class="chartw"><svg viewBox="0 0 ${F.W} ${F.H}" width="100%">${g}<line class="cx" x1="0" x2="0" y1="${F.pT}" y2="${F.pT + F.ph}" stroke-dasharray="3,3" style="display:none;stroke:var(--ea-akzent,#000080)"/><rect class="hit" x="${F.pL}" y="${F.pT}" width="${F.pw}" height="${F.ph}" fill="transparent"/></svg><div class="tip"></div></div>`,
  /* Zeiger ueber dem Bild: Fadenkreuz auf dem naechsten Feld (von…bis), Tooltip html(i); leer = kein Tooltip. rechts = Tooltip bleibt rechts vom Zeiger */
  zeiger(wurzel, F, n, X, html, { von = 0, bis = n - 1, rechts = false, oben = 8 } = {}) {
    const svg = wurzel.querySelector(".chartw svg"), tip = wurzel.querySelector(".chartw .tip"); if (!svg || !tip) return;
    const cx = svg.querySelector(".cx"), hit = svg.querySelector(".hit");
    const weg = () => { tip.style.display = "none"; cx.style.display = "none"; };
    const zeig = (ev) => {
      const r = svg.getBoundingClientRect(), i = Math.max(von, Math.min(bis, Math.round(von + ((((ev.clientX - r.left) / r.width) * F.W - F.pL) / F.pw) * (bis - von)))), x = X(i);
      cx.setAttribute("x1", x); cx.setAttribute("x2", x); cx.style.display = "";
      const t = html(i); if (!t) { tip.style.display = "none"; return; }
      tip.innerHTML = t; tip.style.display = "block";
      const l = (x / F.W) * r.width, b = tip.offsetWidth;
      tip.style.left = `${rechts ? Math.min(r.width - b - 4, Math.max(4, l + 10)) : l > r.width / 2 ? Math.max(4, l - b - 10) : l + 10}px`; tip.style.top = `${oben}px`;
    };
    hit.addEventListener("pointermove", zeig); hit.addEventListener("pointerdown", zeig); hit.addEventListener("pointerleave", weg); hit.addEventListener("pointercancel", weg);
    svg.style.touchAction = "pan-y";   /* senkrechtes Wischen scrollt weiter die Seite, waagerechtes faehrt die Werte ab */
  },
  /* Legende; L = [{ name, farbe, attr }] */
  legende: (L) => `<div class="legend">${L.map((x) => `<span${x.attr || ""}><i style="background:${x.farbe}"></i>${x.name}</span>`).join("")}</div>`,
};
REG.util = { stil, stillAn, SCHRIFT, GLAS, FARBE, RUHE_W, dia, speicher, flussLinie, kreisDeckkraft, mehrInfo, klickZiel, breiteAbwarten, esc, nf, fmt, pct, rgbOf, resolveRange, rangeOpts, parseSeg, guardHTML, guardText, Geruest, GlassBase, DatenMod, has, leg: LEG, stufe, achse, formen, grenzen, farbe, zeitachse, zeitTip, tagRaster,
  ZAHL, zahl, st, fehlt, num, unit, text, ztext, pw, kwh, m3, kmh, hpa, mbit, gb, fW, fKwh, F_W, F_KWH, F_M3, F_RATE, einheit, umrechnen, fmtN, vz, fmtW, fmtKwh, ts, hhmm, midnight, kalender, tagKurz, tagZeit, zz, schnitt, dauer, hm, uhr, WTAG, eur, decOf, MON, standBei, zuwachs, statistik, historie, sauber, rueckText, lueckText, hinweise, hinwZeile, vergiss, ohne, tage, staende, monatswerte, verbrauch, mittelwert, dbWerte, dbVerbrauch, dbHinweis, spannen, steigt, hinw, qIcon, anySet, isSet: has, socColor, feld };
/* v1.3.4: Felder, die eine Entitaet erwarten, je Modul (REG.ent[type]). Ohne Vorgabewert liess sich das nicht erkennen: Der Editor zeigte ein
   Textfeld statt der Entitaets-Auswahl. "name:4" = Liste Heute / 7 Tage / 14 Tage / Monat. */
for (const k of ["modules", "editors", "req", "ent", "labels", "glas"]) REG[k] = REG[k] || {};
/* v1.5.0: Modul anmelden. ed = Editor-Eintrag { label, group, groupIcon, fields, listen: { feld: Titel }, listenEditor, blank }; ohne fields entstehen die
   Felder aus den Vorgaben. extra = { req: Pflichtfelder, ent: Felder mit Entitaet, labels: Feldnamen in Listen, glas: Auswahl der Glaskacheln }.
   Die einzelnen Verzeichnisse (REG.modules, REG.editors, REG.req …) bleiben fuer eigene Pakete offen. */
REG.melde = (type, K, ed, extra = {}) => {
  for (const k of ["req", "ent", "glas"]) if (extra[k]) REG[k][type] = extra[k];
  if (extra.labels) REG.labels[type] = { ...(REG.labels[type] || {}), ...extra.labels };
  const { listen, ...rest } = ed, { f, ENT, TXT, BOOL, ANY, OBJ } = feld;
  const fields = ed.fields || Object.entries(K.defaults || {}).map(([k, v]) =>
    typeof v === "string" ? f(k, k, entFeld(type, k) || /^[a-z_]+\.[a-z0-9_]+$/.test(v) ? ENT : TXT) : typeof v === "number" ? f(k, k, ANY) : typeof v === "boolean" ? f(k, k, BOOL) : f(k, `${k} (YAML)`, OBJ));
  REG.modules[type] = K; REG.editors[type] = { blank: () => ({ type }), ...rest, fields: [...fields, ...Object.entries(listen || {}).map(([k, t]) => f(k, t, OBJ))] };
  REG.ver = (REG.ver || 0) + 1; if (REG.angemeldet) REG.angemeldet();
};
REG.reg = REG.reg || REG.melde;
const entFeld = (type, k) => { const l = REG.ent[type] || []; return l.includes(k) ? 1 : l.includes(`${k}:4`) ? 4 : 0; };
REG.util.entFeld = entFeld;
Object.assign(REG.util, { GTYPES, GSTYLES, DEFC });   /* v1.4.0: braucht der Editor (eigener Abschnitt) */
/* v1.3.4: Neu- und Vollmond auf wenige Minuten genau (Meeus, Kap. 49). Mit dem mittleren Mondmonat stand jeder dritte Termin
 * einen Tag daneben (Abweichung bis 17 h). mond(d) -> { p: Phase 0..1 (0 Neumond, 0.5 Vollmond), voll, neu: naechste Termine } */
const mondTermin = (k) => {
  const T = k / 1236.85, r = Math.PI / 180, s = Math.sin, E = 1 - 0.002516 * T, voll = Math.abs(k % 1) > 0.25;
  const M = r * (2.5534 + 29.1053567 * k), L = r * (201.5643 + 385.81693528 * k + 0.0107582 * T * T), F = r * (160.7108 + 390.67050284 * k - 0.0016118 * T * T), O = r * (124.7746 - 1.56375588 * k);
  const c = voll
    ? -0.40614 * s(L) + 0.17302 * E * s(M) + 0.01614 * s(2 * L) + 0.01043 * s(2 * F) + 0.00734 * E * s(L - M) - 0.00515 * E * s(L + M) + 0.00209 * E * E * s(2 * M)
    : -0.4072 * s(L) + 0.17241 * E * s(M) + 0.01608 * s(2 * L) + 0.01039 * s(2 * F) + 0.00739 * E * s(L - M) - 0.00514 * E * s(L + M) + 0.00208 * E * E * s(2 * M);
  return (2451550.09766 + 29.530588861 * k + 0.00015437 * T * T + c - 0.00111 * s(L - 2 * F) - 0.00057 * s(L + 2 * F) - 0.00042 * s(3 * L) - 0.00017 * s(O) - 2440587.5) * 864e5 - 70e3;
};
REG.util.mond = (d = Date.now()) => {
  const t = Number(d); let k = Math.floor((t - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588861) + 1;
  while (mondTermin(k) > t) k--;
  while (mondTermin(k + 1) <= t) k++;
  const n0 = mondTermin(k), v = mondTermin(k + 0.5), n1 = mondTermin(k + 1);
  return { p: t < v ? 0.5 * (t - n0) / (v - n0) : 0.5 + 0.5 * (t - v) / (n1 - v), voll: new Date(t < v ? v : mondTermin(k + 1.5)), neu: new Date(n1) };
};
/* v1.3.4: leere Listeneintraege ("- " im YAML) uebergehen statt "Modulfehler"; Spalten behalten ihren Platz */
const leerWeg = (m) => { const o = { ...m }, ob = (x) => x && typeof x === "object"; for (const k of ["tiles", "gauges", "series", "rows"]) if (Array.isArray(o[k])) o[k] = o[k].filter(ob); if (Array.isArray(o.columns)) o.columns = o.columns.map((x) => (ob(x) ? x : {})); return o; };
const MODS = { tiles: TilesMod, gauges: GaugesMod, graph: GraphMod, matrix: MatrixMod, batteries: BatteriesMod };
/* v1.6.0: Beim Laden der Seite baut Home Assistant die Cards, sobald es den Kern gibt – die Pakete melden sich erst danach an. Vorher stand bis zur naechsten
   Zustandsaenderung „Unbekanntes Modul“ da. Jetzt wartet die Card (4 s lang „Lade…“ statt Fehler) und zeichnet, sobald ihr Paket da ist. */
const WARTEN = new Set(), SEIT = Date.now(); let wNeu = false;
REG.angemeldet = () => { if (!WARTEN.size || wNeu) return; wNeu = true; Promise.resolve().then(() => { wNeu = false; for (const k of [...WARTEN]) if (k._gone) WARTEN.delete(k); else if (k._unknown.some((x) => REG.modules[x])) k._build(); }); };

/* ===================== Titel und Fusszeile eines Themen-Moduls ersetzen oder ausblenden =====================
   v1.5.0: war ein eigenes Paket, das sich nachtraeglich in die Karte einhaengte. Ein Beobachter haelt die Aenderung ueber jedes Neuzeichnen. */
const ANZ_KEYS = ["titel", "titel_icon", "titel_aus", "fusszeile", "fusszeile_aus"];
const anzeigeAn = (m) => m && !MODS[m.type] && ANZ_KEYS.some((k) => m[k] != null && m[k] !== "" && m[k] !== false);
function anzeige(root, m) {
  const t = root.querySelector(".title");
  if (t) {
    const hide = m.titel_aus ? "none" : "";
    if (t.style.display !== hide) t.style.display = hide;
    if (m.titel_icon) {
      let ic = t.querySelector(":scope > ha-icon");
      if (!ic) { ic = document.createElement("ha-icon"); t.insertBefore(ic, t.firstChild); }
      if (ic.getAttribute("icon") !== m.titel_icon) ic.setAttribute("icon", m.titel_icon);
    }
    if (m.titel) {
      const txt = [...t.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      const tg = txt || [...t.children].find((n) => n.tagName !== "HA-ICON" && !n.classList.contains("tv"));
      if (tg) { if (tg.textContent !== m.titel) tg.textContent = m.titel; }
      else t.appendChild(document.createTextNode(m.titel));
    }
  }
  /* v1.1.2: Datenstand-/Fehlerhinweise (.ea-stale, .ea-hz) sind keine Fusszeile – nie ausblenden oder ueberschreiben */
  const isStale = (x) => x && x.classList && (x.classList.contains("ea-stale") || x.classList.contains("ea-hz"));
  const subs = [...root.querySelectorAll(".sub")].filter((x) => !isStale(x)), d = m.fusszeile_aus ? "none" : "";
  const lastSub = subs[subs.length - 1];
  let nx = lastSub ? lastSub.nextElementSibling : null; while (isStale(nx)) nx = nx.nextElementSibling;
  const foot = lastSub && !nx ? lastSub : null;   /* nur eine echte Fusszeile (letztes Element, Hinweise dahinter zaehlen nicht) */
  if (foot && foot.style.display !== d) foot.style.display = d;
  if (m.fusszeile && !m.fusszeile_aus && foot) {
    const s = foot;
    if (s.textContent !== m.fusszeile) s.textContent = m.fusszeile;
  }
}
function anzeigeHalten(el, m) {
  const root = el.shadowRoot || el;
  let q = false;
  const run = () => { q = false; try { anzeige(root, m); } catch (e) { /* egal */ } };
  const mo = new MutationObserver(() => { if (!q) { q = true; queueMicrotask(run); } });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  run();
  return mo;
}

class EnergieAtlas extends HTMLElement {
  /* v1.4.0: der Editor ist ein eigener Abschnitt (in Home Assistant ggf. eigene Ressource) – kurz warten, bis er geladen ist */
  static async getConfigElement() {
    let tm;
    try { await Promise.race([customElements.whenDefined("energie-atlas-editor"), new Promise((_, nok) => { tm = setTimeout(() => nok(new Error("Editor des Energie-Atlas ist nicht geladen (Ressource energie-atlas-editor)")), 8000); })]); }
    finally { clearTimeout(tm); }
    return document.createElement("energie-atlas-editor");
  }
  static getStubConfig() { return { title: "Neu", modules: [{ type: "tiles", columns: 3, tiles: [{ name: "Wert", icon: "mdi:information-outline", entity: "", format: "state", color: "none" }] }] }; }
  setConfig(c) {
    if (!c || (c.modules != null && !Array.isArray(c.modules))) throw new Error("modules muss eine Liste sein");
    this._config = JSON.parse(JSON.stringify({ title: "", ...c, modules: c.modules || [] }));   /* v1.1.2: modules: null -> leer statt Absturz */
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      /* v1.2.2: Tastatur – Enter/Leertaste auf role=button (Legende, Heatmap-Monat, Fenster-Knoepfe) wie Klick; Esc schliesst das Attribut-Fenster */
      this.shadowRoot.addEventListener("keydown", (ev) => {
        const t = ev.composedPath()[0];
        if ((ev.key === "Enter" || ev.key === " ") && t && t.getAttribute && t.getAttribute("role") === "button") { ev.preventDefault(); t.click(); }
        else if (ev.key === "Escape") this.shadowRoot.querySelectorAll(".ap").forEach((x) => x.remove());
      });
      this.shadowRoot.addEventListener("click", (ev) => {
        const el = klickZiel(ev, "e");
        if (el && el.dataset.a && REG.util.attrFenster) { REG.util.attrFenster(this, el.dataset.e, el.dataset.a, el.title, (el.querySelector(".tv") || {}).textContent); return; }   /* v1.2.1: Attribut-Kachel zeigt das Attribut (Fenster im Zusatz-Paket) */
        if (el) mehrInfo(this, el.dataset.e);
      });
    }
    this._build();
  }
  /* v1.5.2: Tab oder App wieder vorn: sofort zeichnen, nicht erst mit der naechsten Meldung von Home Assistant */
  _vorn() { if (!document.hidden && this._hass && this.isConnected) this.hass = this._hass; }
  connectedCallback() { if (REG.vorrat) REG.vorrat.karte(this, true); if (!this._vornH) { this._vornH = () => this._vorn(); document.addEventListener("visibilitychange", this._vornH); } if (this._gone && this._config) { this._gone = false; this._build(); return; } if (this._hass && this._pending) { this._pending = false; this.hass = this._hass; } }
  /* v1.1.1: Board verlassen = alle Module aufraeumen (Abos, Timer, Animationen, Observer); beim Zurueckkehren frisch aufbauen */
  disconnectedCallback() { if (REG.vorrat) REG.vorrat.karte(this, false); if (this._vornH) { document.removeEventListener("visibilitychange", this._vornH); this._vornH = null; } this._dispose(); this._gone = true; }
  _dispose() {
    for (const o of [this._io, ...(this._anz || [])]) if (o) o.disconnect();
    this._io = null; this._anz = []; clearTimeout(this._uT); WARTEN.delete(this);
    for (const x of this._mods || []) {
      const m = x.m;
      try { if (m.onDisconnect) m.onDisconnect(); } catch (e) { /* egal */ }
      try { if (m._ro) m._ro.disconnect(); } catch (e) { /* egal */ }
      for (const t of ["_trail", "_nachT", "_bT", "_tm", "_sofT", "_glT"]) clearTimeout(m[t]);   /* v1.5.0: vorher hielt ein wartender Timer die entfernte Card bis zu 60 s im Speicher */
      m._gone = true;
    }
    this._mods = [];
  }
  _build() {
    this._dispose();
    const c = this._config;
    this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="glass">${c.title ? `<div class="title">${esc(c.title)}</div>` : ""}<div class="mods"></div></div>`;
    const box = this.shadowRoot.querySelector(".mods");
    const cardKd = glasVars(this.shadowRoot.querySelector(".glass"), c, GLAS_VARS.map((x) => x[0]));
    const ub = pct(c.unschaerfe != null && c.unschaerfe !== "" ? c.unschaerfe : null); if (ub != null) this.shadowRoot.querySelector(".glass").style.setProperty("--ea-blur", `${Math.round(ub * 100)}px`);
    const farbKd = farbVars(this.shadowRoot.querySelector(".glass"), c);
    this._mods = []; this._unknown = [];
    const ctx = { ds: c.datenquelle || {} };
    for (const m of c.modules) {
      const K = MODS[m && m.type] || REG.modules[m && m.type];
      const el = document.createElement("div");
      el.className = `mod${m && m.half ? " half" : ""}`;
      el._kd = glasVars(el, m, ["kachel_deckkraft", "kachel_rand_deckkraft"]);
      box.appendChild(el);
      if (!K) { this._unknown.push(m && m.type); el.innerHTML = m && m.type && Date.now() - SEIT < 4000 ? `<div class="ld">Lade…</div>` : `<div class="err">Unbekanntes Modul: ${esc(m && m.type)}</div>`; continue; }
      try { this._mods.push({ m: new K(MODS[m && m.type] ? leerWeg(m) : m, el, ctx), el, t: m && m.type, c: m }); } catch (e) { el.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    }
    clearTimeout(this._uT); if (this._unknown.length) { WARTEN.add(this); const rest = SEIT + 4000 - Date.now(); if (rest > 0) this._uT = setTimeout(() => { if (!this._gone && this._unknown.length) this._build(); }, rest + 20); } else WARTEN.delete(this);
    const txKd = !!(rgbOf(c.textfarbe) || rgbOf(c.akzent_farbe));
    for (const x of this._mods) { const me = x.el.classList.contains("mod") ? x.el : x.el.parentElement; if (!x.el.shadowRoot) continue;
      if (cardKd || farbKd || (me && me._kd)) adoptGlas(x.el.shadowRoot, x.t); if (txKd) adoptCss(x.el.shadowRoot, "text", OVR_B_CSS); }
    /* v1.4.1: Was nicht im Bild ist, bewegt sich nicht (Fluss-Punkte, Pumpen, Wellen kosten sonst in jedem Bild Rechenzeit) */
    if (this._io) { this._io.disconnect(); this._io = null; }
    for (const x of this._mods) if (x.el.shadowRoot) adoptCss(x.el.shadowRoot, "still", STILL_CSS);
    if (window.IntersectionObserver && this._mods.length) {
      /* v1.4.2: CSS-Animationen laufen danach von selbst weiter, eine Zeichenschleife in JavaScript nicht: onSichtbar() startet sie wieder */
      this._io = new IntersectionObserver((L) => { for (const e of L) {
        const ruhte = e.target.classList.contains("ea-ruht"); e.target.classList.toggle("ea-ruht", !e.isIntersecting);
        const x = ruhte && e.isIntersecting && (this._mods || []).find((y) => y.el === e.target);
        if (x && x.m.onSichtbar) try { x.m.onSichtbar(); } catch (err) { /* egal */ }
      } }, { rootMargin: "150px" });
      for (const x of this._mods) { if (x.el.shadowRoot) adoptCss(x.el.shadowRoot, "ruht", RUHT_CSS); this._io.observe(x.el); }
    }
    for (const x of this._mods) if (anzeigeAn(x.c)) this._anz.push(anzeigeHalten(x.el, x.c));
    this._regV = REG.ver || 0;
    if (this._hass) this.hass = this._hass;
  }
  set hass(h) {
    this._hass = h;
    if (!this.isConnected) { this._pending = true; return; }
    if (document.hidden) return; /* v0.12b: Browser-Tab im Hintergrund – nichts rechnen/laden; das naechste HA-Update nach der Rueckkehr holt alles nach */
    const v = REG.ver || 0;
    if (v !== this._regV) {
      this._regV = v;
      if (this._unknown && this._unknown.some((t) => REG.modules[t])) { this._build(); return; }
    }
    for (const x of this._mods || []) {
      try { x.m.hass = h; } catch (e) { if (!x.err) { x.err = true; x.el.innerHTML = `<div class="err">Modulfehler: ${esc(e.message || e)}</div>`; } }
    }
  }
  getCardSize() { return 2 + 3 * ((this._config && this._config.modules.length) || 1); }
  getGridOptions() { return { columns: "full", min_rows: 2 }; }
}

/* Nachladen (s. set hass) und Titel/Fusszeile stehen im Kern; aeltere Pakete, die sich dafuer einhaengen, ueberspringen das an diesen Merkern */
EnergieAtlas.prototype.__regHook = EnergieAtlas.prototype.__anzHook = true;
if (!customElements.get("energie-atlas")) {
  customElements.define("energie-atlas", EnergieAtlas);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "energie-atlas", name: "Energie-Atlas", description: "Baukasten im Glas-Design: Kacheln, Gauges, Graphen und Tabellen frei kombinierbar" });
}
})();

/* ===== energie-atlas-vorrat ===== */
/* energie-atlas-vorrat – Teil von Energie-Atlas (v1.6.0): Was schon einmal geladen wurde, muss nicht noch einmal geladen werden
 * Vergangene Stunden, Tage und Monate aendern sich nicht mehr. Jede Reihe (Sensor, Raster, Werte, Einheit) bleibt deshalb im Speicher und in der Datenbank
 * des Browsers (IndexedDB "energie-atlas"), gefragt wird nur noch nach dem Ende. Das beginnt ein Stueck frueher als noetig: Dort muss beides uebereinstimmen
 * (Gegenprobe). Tut es das nicht – Korrektur, Import, andere Datenbank –, wird die Reihe ganz neu geladen. Einmal am Tag und nach dem Neuladen der Seite
 * holt die Card jede angezeigte Reihe im Hintergrund ganz und vergleicht (nachpruefen); weicht etwas ab, zeichnet sie neu.
 * Vorausladen: Beim Oeffnen der Seite geht die Frage nach dem Ende schon hinaus, waehrend Home Assistant die Cards noch baut; danach werden im Leerlauf die
 * Reihen der anderen zuletzt benutzten Ansichten nachgezogen, viele Sensoren je Abfrage.
 * Ohne IndexedDB (privates Fenster) gilt der Vorrat bis zum Neuladen. Der Kern nutzt ihn ueber REG.vorrat; fehlt das Paket, fragt er wie frueher.
 * Hier stehen auch die Abfragen an den externen DB-Server (Kartenkopf "Datenquelle"), bis 1.5.4 im Kern.
 * Eine Reihe: a Beginn, c Ende der Abfrage, g endgueltig bis, f abgefragt um, v zuletzt ganz geladen, m0/m1 aeltester gebrauchter Beginn (Tag davor/heute,
 * mt = dieser Tag), k Spalten, z Werte (NaN = null), t zuletzt gebraucht, p Ansichten, n Bauart */
(() => {
const REG = (window.energieAtlas = window.energieAtlas || { modules: {}, editors: {} });
if (REG.vorrat) return;
const M1 = 6e4, M5 = 5 * M1, STD = 36e5, TAG = 24 * STD, RUHE = 2 * STD, BAU = 1;   /* RUHE: juengere Zeilen kann HA noch nachtragen (Neustart) */
/* ---------- Speicher und Browser-Datenbank ---------- */
const da = new Map(), neu = new Set(), weg = new Set(), GROSS = 16 * 1048576, ABLAGE = REG.ablage || new Promise((ok) => { REG.ablageDa = ok; }); let aus = false, sT = 0;   /* ABLAGE vom Kern (kann auch nach diesem Paket kommen), aus: keine Browser-Datenbank */
const db = () => ABLAGE.then((A) => A && A.d);
const PFAD = () => { try { return location.pathname; } catch (e) { return ""; } };
const gut = (x) => !!x && x.n === BAU && x.z instanceof Float64Array && Array.isArray(x.k) && x.f <= Date.now() + M1;
/* Gelesen hat sie der Kern gleich beim Laden der Seite; zuerst (nach wenigen ms) kommen die Reihen dieser Ansicht */
const rein = (L) => { for (const [k, x] of L) if (!gut(x)) weg.add(k); else if (!da.has(k)) da.set(k, x); };
let erst = ABLAGE.then((A) => { if (!A) { aus = true; return null; } A.d.onversionchange = () => { aus = true; A.d.close(); }; return A.hier.then(rein); }).catch(() => { aus = true; });
let lesen = erst.then(() => ABLAGE).then((A) => A && A.alles.then(rein)).catch(() => { aus = true; }).then(() => { lesen = erst = null; });
/* Reihe oder null; solange noch gelesen wird als Promise, nach 400 ms geht es ohne sie weiter */
const abwarten = (P) => new Promise((ok) => { const tm = setTimeout(ok, 400); P.then(() => { clearTimeout(tm); ok(); }); });
const hole = (k) => da.get(k) || (lesen ? abwarten(erst).then(() => da.get(k) || (lesen ? abwarten(lesen).then(() => da.get(k) || null) : null)) : null);
/* gespeichert wird Neues nach 3 s, Fortgeschriebenes hoechstens stuendlich – und wenn die Seite in den Hintergrund geht. Was 30 Tage niemand brauchte, fliegt raus */
const speichern = () => {
  clearTimeout(sT); sT = 0; const jetzt = Date.now(); for (const [k, x] of da) if (x.t < jetzt - 30 * TAG) { da.delete(k); weg.add(k); }
  const L = [...neu], W = [...weg]; neu.clear(); weg.clear(); if (!(L.length + W.length) || aus) return;
  db().then((d) => { if (!d) return; const tr = d.transaction("reihen", "readwrite"), R = tr.objectStore("reihen"); tr.onabort = () => { aus = true; };   /* kein Platz: ohne weiter */
    for (const k of W) if (!da.has(k)) R.delete(k); for (const k of L) { const x = da.get(k); if (x) { x.s = jetzt; R.put(x, k); } } }).catch(() => {});
};
const lege = (k, x) => { x.n = BAU; x.t = x.t || Date.now(); da.set(k, x); if (aus) return x; neu.add(k); if (!sT && !(x.s && Date.now() - x.s < STD)) sT = setTimeout(speichern, 3000); return x; };
const loesche = (k) => { da.delete(k); neu.delete(k); if (aus) return; weg.add(k); if (!sT) sT = setTimeout(speichern, 3000); };
/* Gegenprobe gescheitert: Dann gilt auch anderes zu diesem Sensor nicht mehr (andere Raster, alte Monate, Mittelwerte); der Verlauf prueft sich selbst */
const verwerfen = (id, k) => { const q = JSON.stringify(id); for (const x of [...da.keys()]) if (x !== k && x.includes(q) && /^\["[SM]"/.test(x)) loesche(x); };
/* von einem Modul gebraucht: Zeit und Ansicht merken */
const gebraucht = (k, x) => { x.t = Date.now(); const p = PFAD(), P0 = x.p || []; if (P0[0] !== p) x.p = [p, ...P0.filter((y) => y !== p)].slice(0, 8); if (!aus && (!P0.includes(p) || !(x.t - x.s < TAG))) neu.add(k); return x; };
if (window.document) { document.addEventListener("visibilitychange", () => { if (document.hidden) speichern(); }); window.addEventListener("pagehide", speichern); }
/* bei jedem neuen 5-min-Wert: zu viel im Speicher? dann das am laengsten nicht Gebrauchte raus */
const aufraeumen = () => { let n = 0; for (const x of da.values()) n += x.z.byteLength; if (n < GROSS) return; speichern(); for (const [k, x] of [...da].sort((p, q) => p[1].t - q[1].t)) { if (n < GROSS * 0.7) break; n -= x.z.byteLength; loesche(k); } };
const leeren = () => { DB_C.clear(); da.clear(); neu.clear(); weg.clear(); P.clear(); if (aus) return Promise.resolve(); return db().then((d) => d && new Promise((ok) => { const tr = d.transaction("reihen", "readwrite"); tr.objectStore("reihen").clear(); tr.oncomplete = tr.onerror = tr.onabort = () => ok(); })); };
/* ---------- Zeilen <-> Zahlenfeld ---------- */
/* HA schickt zu einem Zaehler mal mit, mal ohne mean/min/max: null – je nachdem, welche Sensoren in derselben Abfrage stehen. Leere Spalten bleiben deshalb weg */
const packen = (rows) => { const k = []; for (const r of rows) for (const f in r) if ((r[f] != null || f === "v") && !k.includes(f)) k.push(f); const b = k.length, z = new Float64Array(rows.length * b);
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < b; j++) { const v = rows[i][k[j]]; z[i * b + j] = v == null ? NaN : v; } return { k, z }; };
const zeilen = (B, nimm) => { const { k, z } = B, b = k.length, s = k.indexOf("start"), e = k.indexOf("end"), L = [];
  for (let i = 0; b && i < z.length; i += b) if (!nimm || nimm(z[i + s], z[i + e])) { const r = {}; for (let j = 0; j < b; j++) { const v = z[i + j]; r[k[j]] = v !== v ? null : v; } L.push(r); } return L; };
const fast = (x, y) => x === y || (x != null && y != null && Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x)));
const gleich = (A, B) => A.length === B.length && A.every((r, i) => { const q = B[i]; for (const f in r) if (!fast(r[f] ?? null, q[f] ?? null)) return false; for (const f in q) if (q[f] != null && r[f] == null) return false; return true; });
const bedarf = (B, a, jetzt) => { if (Math.floor(B.mt / TAG) !== Math.floor(jetzt / TAG)) { B.m0 = B.m1 ?? a; B.m1 = a; B.mt = jetzt; } else if (a < B.m1) B.m1 = a; };
const abWann = (B) => Math.min(B.m0 ?? B.m1, B.m1);
/* ---------- Nachpruefen: 15 s nach dem Zeichnen, nur mit sichtbarer Card ---------- */
const P = new Map(), KARTEN = new Set(); let pT = 0;
const SEIT = (() => { try { const n = performance.getEntriesByType("navigation")[0]; return n && n.type === "reload" ? performance.timeOrigin : 0; } catch (e) { return 0; } })();   /* "Neu laden" heisst: bitte alles pruefen */
const pruefen = (k, B, fn) => { if (P.has(k) || (Date.now() - B.v < 20 * STD && B.v >= SEIT)) return; P.set(k, fn); if (!pT) pT = setTimeout(nachpruefen, 15e3); };
const nachpruefen = async () => {
  const L = [...P], falsch = new Set(); P.clear(); clearTimeout(pT); pT = 0;
  for (let i = 0; i < L.length && KARTEN.size && !document.hidden; i += 6) { await Promise.all(L.slice(i, i + 6).map(async ([k, f]) => { const id = await f().catch(() => null); if (id) { falsch.add(id); verwerfen(id, k); } })); if (i + 6 < L.length) await new Promise((ok) => setTimeout(ok, 250)); }
  if (falsch.size && REG.neuZeichnen) REG.neuZeichnen(falsch, KARTEN);
  return falsch;
};
/* ---------- Statistik ---------- */
/* je Raster: so weit greift die Abfrage des Endes vor "endgueltig" zurueck (mindestens eine ganze Zeile zur Gegenprobe), und das Raster ihres Beginns, damit
   gleichzeitig geladene Reihen zusammen abgefragt werden. Den Beginn auf den Tages- bzw. Monatsanfang zieht HA selbst. */
const WEIT = { "5minute": [STD, STD], hour: [STD, STD], day: [25 * STD, 6 * STD], month: [745 * STD, TAG] };
/* Seit f kann nichts dazugekommen sein: 5-min-Werte schreibt HA alle 5 Minuten; Stunden, Tage und Monate aendern sich erst mit der naechsten vollen Stunde */
const nichtsNeues = (per, f, jetzt) => Math.floor((f - 2e4) / M5) === Math.floor((jetzt - 2e4) / M5) || (per !== "5minute" && f % STD > 6 * M1 && Math.floor(f / STD) === Math.floor(jetzt / STD));
/* bis wann eine Reihe endgueltig ist: hoechstens bis zu ihrer letzten Zeile. Was dahinter fehlt, kann noch kommen (Neustart von HA, falsch gehende Uhr am Tablet) */
const sicher = (L, a, ende) => Math.min(ende, Date.now() - RUHE, L.length ? L[L.length - 1].end : a);
const mitternacht = (t, tz) => { try { return /^(00|24):00$/.test(new Intl.DateTimeFormat("en-GB", { timeZone: tz || undefined, hour: "2-digit", minute: "2-digit" }).format(t)); } catch (e) { return false; } };
const schluessel = (h, id, per, typen, einh) => { const s = h.states && h.states[id]; return JSON.stringify(["S", id, per, typen, einh || 0, (s && s.attributes && s.attributes.unit_of_measurement) || "", (h.config && h.config.time_zone) || ""]); };
const unterwegs = new Map();   /* Enden, nach denen gerade gefragt wird */
/* Ende einer Reihe nachladen (bis b): -> { B: Reihe danach, alles: Zeilen } oder null = passt nicht zusammen */
const anhaengen = async (k, B, id, b, ende, abruf) => {
  const W = WEIT[B.per], jetzt = Date.now(), s = Math.floor((B.g - W[0]) / W[1]) * W[1], G = Math.min(B.g, ende), r = await abruf(id, s, b);
  if (!gleich(zeilen(B, (x, e) => e > s && e <= G), r.filter((x) => x.end <= G))) return null;
  const von = Math.max(B.a, abWann(B)), alles = [...zeilen(B, (x, e) => e <= s && e > von), ...r], X = da.get(k) || B;
  return { alles, B: ende < X.c ? X : lege(k, { ...X, a: von, c: ende, g: sicher(alles, von, ende), f: jetzt, ...packen(alles) }) };
};
/* Zeilen einer Reihe von a bis b. lauf = b heisst "bis jetzt", frisch = nichts aus dem Vorrat, still = Vorausladen; abruf(id, a, b) fragt HA. */
const reihe = async (h, { id, a, b, per, typen, einh, lauf, frisch, still }, abruf) => {
  const W = WEIT[per], fein = per === "hour" || per === "5minute"; if (!W) return abruf(id, a, b);
  const k = schluessel(h, id, per, typen, einh), kf = `${k}|${a}|${b}`, tz = (h.config && h.config.time_zone) || "", klein = fein && b - a < 3 * STD;   /* klein: kurze Stuecke lohnen eine eigene Reihe nicht */
  const nimm = fein ? (s) => s >= a && s < b : (s, e) => e > a && s <= b;   /* so waehlt HA die Zeilen: Stunden nach ihrem Beginn, Tage und Monate ganz */
  if (!frisch) {
    let B = await hole(k); if (B && unterwegs.has(k)) { await unterwegs.get(k); B = da.get(k); }
    const jetzt = Date.now(), ende = lauf ? jetzt : b;
    if (B && B.a <= a) {
      const s = Math.floor((B.g - W[0]) / W[1]) * W[1]; if (!still) { bedarf(B, a, jetzt); gebraucht(k, B); pruefen(k, B, () => vergleichen(k, id, abruf)); }
      if (ende <= s || (nichtsNeues(per, B.f, jetzt) && ende <= (B.c === B.f ? jetzt : B.c))) return still ? [] : zeilen(B, nimm);
      if (s > a && !klein) {
        const p = anhaengen(k, B, id, b, ende, abruf); if (lauf) { const w = p.catch(() => {}).then(() => { if (unterwegs.get(k) === w) unterwegs.delete(k); }); unterwegs.set(k, w); }
        const E = await p; if (E) return still ? [] : E.alles.filter((x) => nimm(x.start, x.end)); verwerfen(id, k); if (still) loesche(k);
      }
      if (still) return [];   /* Zeitraum kuerzer als die Pause: Das laedt die Card selbst */
    }
    if (!lauf && !klein) { const F = await hole(kf); if (F) { gebraucht(kf, F); pruefen(kf, F, async () => { const r = await abruf(id, a, b), ok = gleich(zeilen(F), r); lege(kf, { ...F, v: Date.now(), ...packen(r) }); return ok ? null : id; }); return zeilen(F); } }
  }
  const jetzt = Date.now(), ende = lauf ? jetzt : b, r = await abruf(id, a, b), g = sicher(r, a, ende); if (klein) return r;
  const B = da.get(k), N = { per, a, c: ende, g, f: jetzt, v: jetzt, m0: a, m1: a, mt: jetzt, t: jetzt, p: B && B.p, s: B && B.s }, setze = (x, L) => gebraucht(k, lege(k, { ...x, ...packen(L) }));
  if (!B || (lauf && (frisch || a <= B.a))) { if (lauf || b >= jetzt - 2 * TAG) { setze(N, r); return r; } }
  else if (a <= B.c && ende >= B.a) {   /* ueberlappt: verbinden, wenn das gemeinsame Stueck gleich ist */
    const G = Math.min(B.g, g), v0 = Math.max(a, B.a), alt = zeilen(B), teil = (L) => L.filter((x) => x.start >= v0 && x.end <= G);
    if (gleich(teil(alt), teil(r))) { const M = new Map(alt.map((x) => [x.start, x])); for (const x of r) M.set(x.start, x); setze({ ...B, ...(ende >= B.c ? { c: ende, g, f: jetzt } : {}), a: Math.min(a, B.a), m1: Math.min(a, B.m1) }, [...M.values()].sort((x, y) => x.start - y.start)); }
    else { verwerfen(id, k); if (lauf) setze(N, r); else loesche(k); }
    return r;
  } else if (lauf) { setze(N, r); return r; }
  /* alter Zeitraum fuer sich, z. B. ein Monat im Vorjahr */
  if (b + (fein ? 0 : W[0]) <= jetzt - RUHE && mitternacht(a, tz) && mitternacht(b, tz)) gebraucht(kf, lege(kf, { ...N, ...packen(r) }));
  return r;
};
/* Nachpruefen einer laufenden Reihe: ganz laden, vergleichen; der Beginn rueckt dabei auf das nach, was noch gebraucht wird */
const vergleichen = async (k, id, abruf) => {
  const X = da.get(k); if (!X) return null; const von = Math.floor(abWann(X) / (6 * STD)) * 6 * STD, t = Date.now(), r = await abruf(id, von, Math.ceil((t + 1) / M5) * M5);
  const Y = da.get(k) || X, G = Math.min(Y.g, t - RUHE), ab = Math.max(von, Y.a, X.per === "5minute" && r.length ? r[0].start : 0), ok = gleich(zeilen(Y, (s, e) => e > ab && e <= G), r.filter((x) => x.end > ab && x.end <= G));
  if (ok && Y.c > t) { Y.v = t; lege(k, Y); } else lege(k, { ...Y, a: von, c: t, g: sicher(r, von, t), f: t, v: t, ...packen(r) });   /* 5-min-Werte loescht HA nach 10 Tagen: kein Fehler */
  return ok ? null : id;
};
/* ---------- Verlauf (Rohwerte): { id: [{ t, v }] }; abruf(ids, a, b) fragt HA. Die erste Zeile ist der Stand am Beginn. ---------- */
const KV = (id) => JSON.stringify(["V", id]);
const abZeit = (L, t) => { let i = -1; while (i + 1 < L.length && L[i + 1].t <= t) i++; return i < 0 ? L : [{ ...L[i], t }, ...L.slice(i + 1)]; };
/* Enden nachziehen; -> Sensoren, bei denen es nicht zusammenpasst */
const verlaufEnde = async (ids, abruf) => {
  const jetzt = Date.now(), je = new Map(), falsch = [];
  for (const id of ids) { const B = da.get(KV(id)); if (jetzt - B.f < M1) continue; const s = Math.floor((B.g - 10 * M1) / M1) * M1; je.set(s, [...(je.get(s) || []), id]); }
  await Promise.all([...je].map(async ([s, L]) => { const r = await abruf(L, s, jetzt);
    for (const id of L) {
      const B = da.get(KV(id)); if (!B) { falsch.push(id); continue; }   /* inzwischen verworfen: ganz laden */
      const P0 = zeilen(B), vor = P0.filter((p) => p.t <= s), z = r[id] || [], w = vor[vor.length - 1], z0 = z[0] && z[0].t <= s ? z[0] : null, nach = z.filter((p) => p.t > s);
      if (!!w !== !!z0 || (w && !fast(w.v, z0.v)) || !gleich(P0.filter((p) => p.t > s && p.t <= B.g), nach.filter((p) => p.t <= B.g))) { falsch.push(id); continue; }
      const von = Math.max(B.a, abWann(B)); lege(KV(id), { ...B, a: von, c: jetzt, g: jetzt - 2 * M1, f: jetzt, ...packen(abZeit([...vor, ...nach], von)) });
    } }));
  return falsch;
};
const verlaufPruefen = async (k, id, abruf) => {
  const X = da.get(k); if (!X) return null; const t = Date.now(), von = abWann(X), z = (await abruf([id], von, t))[id] || [], Y = da.get(k) || X, bis = (L) => abZeit(L, von).filter((p) => p.t <= Y.g), ab = z.length ? z[0].t : von;
  const ok = gleich(bis(zeilen(Y)).filter((p) => p.t > ab), bis(z).filter((p) => p.t > ab)); lege(k, { ...Y, a: von, c: t, g: t - 2 * M1, f: t, v: t, ...packen(z) }); return ok ? null : id;
};
const verlauf = async (ids, a, b, abruf) => {
  await Promise.all(ids.map((id) => hole(KV(id)))); const jetzt = Date.now(), out = {}, hat = ids.filter((id) => { const B = da.get(KV(id)); return B && B.a <= a && B.g - 10 * M1 > a; }), ganz = ids.filter((id) => !hat.includes(id));
  for (const id of hat) { const k = KV(id), B = da.get(k); bedarf(B, a, jetzt); gebraucht(k, B); pruefen(k, B, () => verlaufPruefen(k, id, abruf)); }
  const voll = async (L) => { if (!L.length) return; const r = await abruf(L, a, b); for (const id of L) { out[id] = r[id] || []; gebraucht(KV(id), lege(KV(id), { a, c: jetzt, g: jetzt - 2 * M1, f: jetzt, v: jetzt, m0: a, m1: a, mt: jetzt, ...packen(out[id]) })); } };
  await Promise.all([voll(ganz), verlaufEnde(hat, abruf).then((F) => { for (const id of hat) if (!F.includes(id)) out[id] = abZeit(zeilen(da.get(KV(id))), a); return voll(F); })]);
  return out;
};
/* ---------- einzelne Zahlen und Listen zu einem abgeschlossenen Zeitraum: holen() -> Zeilen; leere Antworten werden nicht behalten ---------- */
const fest = async (k, id, holen) => {
  const x = await hole(k); if (x) { gebraucht(k, x); pruefen(k, x, async () => { const r = await holen(), ok = gleich(zeilen(x), r); if (r.length) lege(k, { ...x, v: Date.now(), ...packen(r) }); else loesche(k); return ok ? null : id; }); return zeilen(x); }
  const r = await holen(); if (r.length) merke(k, r); return r;
};
const merke = (k, rows) => { const jetzt = Date.now(); gebraucht(k, lege(k, { ...(da.get(k) || {}), a: 0, c: jetzt, g: jetzt, f: jetzt, v: jetzt, ...packen(rows) })); };
const letzte = async (k) => { const x = await hole(k); return x ? { f: x.f, z: zeilen(x) } : null; };   /* nachsehen, ohne zu fragen: { f, z: Zeilen } oder null */
/* ---------- Externer DB-Server (Kartenkopf "Datenquelle"): Werte eines Sensors ueber den eingetragenen Dienst, [[ms, Wert], …] ---------- */
const DB_F = ["host", "port", "db", "tabelle", "profil"], DB_C = new Map(), dbKey = (DS, id) => JSON.stringify([(DS || {}).dienst, DB_F.map((k) => (DS || {})[k]), id]);
const dbRuf = async (h, DS, id, a, b, bucket) => {
  DS = DS || {}; const sv = String(DS.dienst || "").split("."), extra = {}; let tm;
  if (sv.length < 2) throw new Error("im Kartenkopf ist unter „Datenquelle“ kein Dienst eingetragen");
  for (const k of DB_F) if (DS[k] !== "" && DS[k] != null) extra[k] = DS[k];
  try {
    const r = await Promise.race([h.callWS({ type: "call_service", domain: sv[0], service: sv.slice(1).join("."), service_data: { sensor_id: id, start: new Date(a).toISOString(), end: new Date(b).toISOString(), bucket: bucket || "5 minutes", ...extra }, return_response: true }),
      new Promise((_, nok) => { tm = setTimeout(() => nok(new Error("Zeitüberschreitung")), Math.max(1, Number(DS.timeout) || 8) * 1000); })]);
    const d = ((r && r.response) || {}).data;
    return (Array.isArray(d) ? d : []).filter((p) => p && p[1] != null && !isNaN(Number(p[1]))).map((p) => [isNaN(Number(p[0])) ? Date.parse(p[0]) : Number(p[0]), Number(p[1])]);
  } finally { clearTimeout(tm); }
};
/* v1.3.5: gleiche Abfragen teilen sich alle Module; laufende und leere Antworten gelten 5 min, Fehler gar nicht. v1.6.0: Fenster zu vergangenen Tagen (Stand am
   Zeitraumbeginn) liegen auf einem Tagesraster und bleiben im Vorrat (vorher 6 h Raster, 1 h gueltig); die Antwort zu "jetzt" bleibt als letzter bekannter Verlauf */
const fenster = (DS, id, a, b) => { const jetzt = Date.now(), fest = Math.ceil(b / TAG) * TAG < jetzt - M5 ? TAG : b < jetzt - M5 ? 6 * STD : 0, G = fest || M5, A = Math.floor(a / G) * G, B = Math.ceil(b / G) * G; return { fest, A, B, key: JSON.stringify([dbKey(DS, id), A, B]) }; };
const dbWerte = (h, DS, id, a, b) => {
  const jetzt = Date.now(), { fest: F, A, B, key } = fenster(DS, id, a, b); let x = DB_C.get(key);
  if (!x || jetzt - x.at > (F && !x.leer ? 60 : 5) * M1) {
    for (const [k, v] of DB_C) if (jetzt - v.at > STD) DB_C.delete(k);
    const n = { at: jetzt, leer: false }, frag = async () => (await dbRuf(h, DS, id, A, B)).map(([t, w]) => ({ t, w }));
    n.p = (F === TAG ? fest("D" + key, id, frag) : frag().then((z) => { if (!F && z.length) merke("L" + dbKey(DS, id), z); return z; })).then((z) => { n.leer = !z.length; return z.map((q) => [q.t, q.w]); });
    n.p.catch(() => { if (DB_C.get(key) === n) DB_C.delete(key); }); DB_C.set(key, n); x = n;
  }
  return x.p.then((z) => z.filter((p) => p[0] >= a - M5 && p[0] <= b));
};
/* Was ohne den Server zu sagen ist: Stand am Beginn aus dem Vorrat, jetziger Stand aus Home Assistant; null = geht nicht ganz */
const dbVorab = async (h, DS, id, spannen) => {
  const U = REG.util, w = U.num(h, id), fk = U.fKwh(h, id); if (w == null || !spannen.every((sp) => !sp || sp.live)) return null;
  const L = await letzte("L" + dbKey(DS, id)), v = await Promise.all(spannen.map(async (sp) => {
    if (!sp) return null;
    let z = L && L.f > sp.t0 + STD && L.z.length && L.z[0].t <= sp.t0 ? L.z : null;
    if (!z) { const F = fenster(DS, id, sp.t0 - 2 * TAG, sp.t0 + STD), x = F.fest === TAG ? await letzte("D" + F.key) : null; z = x && x.z; }
    const vor = (z || []).filter((p) => p.t <= sp.t0), d = vor.length ? (w - vor[vor.length - 1].w) * fk : -1; return d < 0 ? undefined : d;
  }));
  return v.includes(undefined) || (L && L.z.length && w < L.z[L.z.length - 1].w) ? null : { st: "ok", v, hin: "" };
};
/* Verbrauch je Zeitraum in kWh aus Zaehlerstaenden des DB-Servers; antwortet er nicht oder kennt er den Zaehler nicht, aus der HA-Statistik
   (sid = andere Statistik fuer diesen Fall). spannen = Liste aus resolveRange. -> { st: ok|leer|fehler|nozaehler, v: [kWh|null], hin }
   vorab(r) = Antwort aus dem Vorrat, bevor der Server geantwortet hat */
const dbVerbrauch = async (h, DS, id, spannen, sid, vorab) => {
  if (!id) return { st: "nozaehler", v: null, hin: "" };
  let fertig = false; if (vorab) dbVorab(h, DS, id, spannen).then((r) => { if (r && !fertig) vorab(r); }).catch(() => {});
  const U = REG.util, jetzt = Date.now(), fk = U.fKwh(h, id), hin = new Set();
  const ha = async (sp) => { try { const r = await U.verbrauch(h, sid || id, sp.t0, sp.t1, { einheiten: { energy: "kWh" } }); if (r.hin) hin.add(r.hin); return r.v; } catch (e) { return null; } };
  const alleHa = async () => { const v = await Promise.all(spannen.map((sp) => (sp ? ha(sp) : null))); return v.some((x) => x != null) ? v : null; };
  let st = "ok", v, grund = "";
  try {
    const pe = await dbWerte(h, DS, id, jetzt - 2 * TAG, jetzt);   /* die Datenbank schreibt nur bei Aenderung: letzter bekannter Stand */
    if (!pe.length) { st = "leer"; v = await alleHa(); }
    else v = await Promise.all(spannen.map(async (sp) => {
      if (!sp) return null;
      const bis = sp.live ? pe : (await dbWerte(h, DS, id, sp.t1 - 2 * TAG, sp.t1 + M1)).filter((p) => p[0] <= sp.t1); if (!bis.length) return null;
      let z = pe, vor = z.filter((p) => p[0] <= sp.t0);   /* v1.3.5: "heute" steckt schon in der Abfrage des letzten Stands */
      if (!vor.length) { z = await dbWerte(h, DS, id, sp.t0 - 2 * TAG, sp.t0 + STD); vor = z.filter((p) => p[0] <= sp.t0); }
      const p0 = vor.length ? vor[vor.length - 1] : z[0]; if (!p0) return null;   /* kein Stand um den Zeitraumbeginn: Luecke */
      const d = (Math.max(bis[bis.length - 1][1], (sp.live ? U.num(h, id) : null) ?? -Infinity) - p0[1]) * fk;   /* v1.6.0: bis zum jetzigen Stand; der letzte des Servers ist bis zu 5 min alt */
      return d < 0 ? ha(sp) : d;   /* Zaehler zurueckgesprungen: Verbrauch ohne den Ruecksprung aus der HA-Statistik (Regel 5) */
    }));
  } catch (e) { st = "fehler"; grund = e.message || String(e); v = await alleHa(); }
  fertig = true; return { st, v, grund, hin: [...hin].join(" · ") };
};
/* ---------- Vorausladen ---------- */
const sparsam = () => { const c = navigator.connection; return !!c && (c.saveData || /2g|3g/.test(c.effectiveType || "")); };
let vT = 0, vFach = 0, los = null;   /* die Abfragen des Kerns: { statistik, verlauf, raus } */
const nachziehen = async (nimm) => {
  const e = document.querySelector("home-assistant"), h = e && e.hass; if (!h || !h.callWS || !los || document.hidden) return; const jetzt = Date.now(), b = Math.ceil((jetzt + 1) / M5) * M5, V = [], A = [];
  for (const [k, x] of da) {
    if (!nimm(x) || k[0] !== "[" || k.includes("]|") || x.c !== x.f) continue; const [art, id, per, typen, einh] = JSON.parse(k); if (!h.states[id]) continue;
    if (art === "V") V.push(id); else if (art === "S" && schluessel(h, id, per, typen, einh) === k) A.push(reihe(h, { id, a: x.a, b, per, typen, einh, lauf: true, still: true }, los.statistik(h, per, typen, einh || undefined)));
  }
  if (V.length) A.push(verlaufEnde(V, los.verlauf(h))); for (let i = 0; i < 5; i++) await null; los.raus();   /* nicht erst nach dem Aufbau der Cards absenden */
  await Promise.all(A.map((p) => p.catch(() => {})));
};
/* Seite neu: sofort die Reihen dieser Ansicht, danach im Leerlauf die der letzten drei Tage; beim Blaettern hoechstens einmal je 5 Minuten */
const vorausladen = async () => { vT = 0; const f = Math.floor((Date.now() - 2e4) / M5); if (f === vFach || document.hidden || sparsam()) return; vFach = f; const ab = Date.now() - 3 * TAG; await nachziehen((x) => x.t > ab); };
const bereit = async () => { if (los || !window.document || !REG.abfragen) return; los = REG.abfragen; if (erst) await erst; const p = PFAD(); await nachziehen((x) => (x.p || []).some((y) => y === p || y.startsWith(p + "/"))); };
const karte = (el, an) => { if (!an) { KARTEN.delete(el); return; } KARTEN.add(el); if (!vT) vT = setTimeout(vorausladen, 1500); };
REG.vorrat = { reihe, verlauf, fest, dbRuf, dbWerte, dbVerbrauch, aufraeumen, leeren, vergiss: () => DB_C.clear(), nachpruefen, speichern, bereit, karte, inhalt: () => da };
if (REG.vorratDa) REG.vorratDa(); bereit();
})();

/* ===== energie-atlas-editor ===== */
/* energie-atlas-editor – Teil von Energie-Atlas: visueller Editor (seit 1.4.0 eigener Abschnitt) */
customElements.whenDefined("energie-atlas").then(() => {
if (customElements.get("energie-atlas-editor")) return;   /* ein aelterer Kern bringt seinen Editor noch selbst mit */
const REG = window.energieAtlas;
const { rangeOpts, esc, entFeld, GTYPES, GSTYLES, DEFC, feld } = REG.util;
/* ===================== Editor ===================== */
const { ENT, TXT, ICON, BOOL, COLOR, ANY, NUM, SEL, f: fld } = feld;
const RSEL = (empty) => ({ select: { mode: "dropdown", custom_value: true, options: [{ value: "", label: empty }, ...rangeOpts().map(([value, label]) => ({ value, label }))] } });
const FORMATS = [["state", "Zahl / Zustand"], ["since", "Laufzeit seit Zeitstempel"], ["secs_ago", "Sekunden → live / min / h"],
  ["days", "Tage (z.B. Betriebstage)"], ["mio", "Millionen (Zeilen)"], ["mb_gb", "MB → GB"],
  ["year_since", "Jahre zurück → „seit Jahr“"], ["year_until", "Jahre voraus → „bis Jahr“"], ["onoff", "an / aus (Texte wählbar)"],
  ["version", "Update: installierte Version"], ["updates", "Anzahl offener Updates"], ["attr", "Attribut anzeigen"],
  ["ago", "vor … (Zeitstempel)"], ["until", "in … (Zeitstempel)"], ["backup_state", "Backup-Status"],
  ["backup_latest", "Größe neuestes Backup"], ["backup_all", "Backups Google Drive"], ["ampel", "Ampel gruen/gelb/rot (Farbe: state3)"]];
const COLORS = [["none", "fest (Blau)"], ["up", "Ampel: höher = schlechter"], ["down", "Ampel: niedriger = schlechter"],
  ["onoff", "an = grün, aus = rot + Blinken"], ["flag", "> 0 = gelb, sonst grün"], ["state3", "0 grün · 1 gelb · 2 rot"]];
const TYPES = { tiles: "Kacheln", gauges: "Gauges", graph: "Verlaufsgraph", matrix: "Tabelle", batteries: "Batterien" };
const HALF = fld("half", "Halbe Breite (zwei nebeneinander)", BOOL);
const PCT = { number: { min: 0, max: 100, step: 1, mode: "box", unit_of_measurement: "%" } };
const MOD_GLAS_F = [fld("kachel_deckkraft", "Kacheln: Deckkraft Hintergrund (leer = wie Karte)", PCT), fld("kachel_rand_deckkraft", "Kacheln: Deckkraft Rahmen (leer = wie Karte)", PCT)];
const CARD_GLAS_F = [fld("glas_deckkraft", "Karte: Deckkraft Hintergrund (Standard 1 %)", PCT), fld("rand_deckkraft", "Karte: Deckkraft Rahmen (Standard 20 %)", PCT),
  fld("kachel_deckkraft", "Kacheln: Deckkraft Hintergrund (Standard 10 %)", PCT), fld("kachel_rand_deckkraft", "Kacheln: Deckkraft Rahmen (Standard 20 %)", PCT),
  fld("unschaerfe", "Unschärfe dahinter (px, Standard 10)", { number: { min: 0, max: 40, step: 1, mode: "box", unit_of_measurement: "px" } }),
  fld("milch", "Milchglas-Effekt (%, 0 = klares Glas)", PCT), fld("hintergrund_farbe", "Karte: Hintergrundfarbe (leer = weiß)", COLOR),
  fld("kachel_farbe", "Kacheln: Hintergrundfarbe (leer = weiß)", COLOR), fld("textfarbe", "Textfarbe (leer = schwarz, z. B. hell bei dunklem Hintergrund)", COLOR),
  fld("rand_farbe", "Rahmenfarbe Karte + Kacheln (leer = weiß)", COLOR), fld("akzent_farbe", "Akzentfarbe Icons + Tempo-Punkte (leer = dunkelblau)", COLOR)];
const DS_F = [fld("dienst", "Dienst, der Verlaufsdaten liefert (z. B. pyscript.ltss_series)", TXT), fld("host", "Server / Host (leer = wie im Dienst hinterlegt)", TXT), fld("port", "Port", NUM(1, 65535)),
  fld("db", "Datenbank", TXT), fld("tabelle", "Tabelle / View", TXT), fld("profil", "Zugangsprofil (Name in secrets.yaml, kein Passwort!)", TXT), fld("timeout", "Zeitlimit in s (danach intern, Standard 8)", NUM(1, 60))];
const TILE_F = [fld("name", "Name", TXT), fld("icon", "Icon", ICON), fld("entity", "Entität", ENT), fld("format", "Anzeige", SEL(FORMATS)),
  fld("attribute", "Attribut (nur Format „Attribut“)", TXT), fld("decimals", "Nachkommastellen (leer = automatisch)", NUM(0, 6)),
  fld("range", "Zeitraum → zeigt Verbrauch des Zählers statt aktuellem Wert", RSEL("– aktueller Wert –")),
  fld("unit", "Einheit (leer = von der Entität)", TXT), fld("color", "Icon-Farbe", SEL(COLORS)),
  fld("warn", "Schwelle gelb", ANY), fld("bad", "Schwelle rot", ANY), fld("text_on", "Text bei an", TXT), fld("text_off", "Text bei aus", TXT),
  fld("text_gruen", "Text bei grün (nur Format „Ampel“)", TXT), fld("text_gelb", "Text bei gelb (nur Format „Ampel“)", TXT), fld("text_rot", "Text bei rot (nur Format „Ampel“)", TXT),
  fld("deckkraft", "Deckkraft dieser Kachel (%, leer = wie Modul)", PCT)];
const GAUGE_F = [fld("entity", "Entität", ENT), fld("name", "Titel", TXT), fld("style", "Gauge-Art", SEL([["", "wie Modul"], ...GTYPES])),
  fld("range", "Zeitraum → Wert über den Zeitraum statt aktuell (nicht bei Tempo-Punkten)", RSEL("– aktueller Wert –")),
  fld("agg", "Wert über den Zeitraum", SEL([["mean", "Mittelwert"], ["max", "Maximum"], ["min", "Minimum"]])),
  fld("min", "Minimum", ANY), fld("max", "Maximum", ANY), fld("decimals", "Nachkommastellen", NUM(0, 4)), fld("unit", "Einheit (leer = von der Entität)", TXT),
  fld("preset", "Farbsegmente", SEL([["load", "Last (gelb ab 60, rot ab 85)"], ["ram", "Belegung (gelb ab 75, rot ab 90)"], ["temp", "Temperatur (gelb ab 60, rot ab 75)"], ["temp_hot", "Temperatur (gelb ab 70, rot ab 85)"]])),
  fld("segmente", "Eigene Farbsegmente (überschreibt die Voreinstellung), z. B. 0=#43a047, 60=#ffa600, 85=#db4437", TXT),
  fld("mode", "Vergleich 1h-Punkt (nur Tempo-Punkte)", SEL([["ratio", "Faktor mit Offset k"], ["diff", "Differenz (Temperatur)"]])),
  fld("k", "Offset k (nur Tempo-Punkte, Faktor-Modus)", ANY), fld("diff_scale", "Differenz für doppeltes Tempo (nur Tempo-Punkte)", ANY), fld("deckkraft", "Deckkraft dieses Gauges (%, leer = wie Modul; nicht bei Tempo-Punkten)", PCT)];
const GRAPH_F = [HALF, fld("name", "Titel", TXT), fld("range", "Zeitraum", RSEL("letzte X Stunden (Feld darunter)")), fld("range_picker", "Zeitraum-Auswahl auf der Karte anzeigen", BOOL),
  fld("hours", "Stunden (wenn kein Zeitraum gewählt)", NUM(1, 720)), fld("points_per_hour", "Punkte pro Stunde (bis 48 h)", NUM(1, 12)),
  fld("height", "Höhe (px)", NUM(30, 300)), fld("style", "Darstellung", SEL(GSTYLES)), fld("show_scale", "Skala (Min/Max der Achse) anzeigen", BOOL), fld("decimals", "Nachkommastellen", NUM(0, 4)),
  fld("period", "Raster", SEL([["", "automatisch"], ["hour", "Stunde"], ["day", "Tag"]])),
  fld("unit", "Einheit (leer = von der Entität)", TXT), fld("factor", "Faktor für alle Linien (z.B. 0,001 für MB→GB)", ANY),
  fld("legende_fest", "Legende nicht klickbar (sonst blendet ein Klick die Linie aus/ein)", BOOL)];
const SERIES_F = [fld("entity", "Entität", ENT), fld("name", "Name in der Legende (leer = Entität)", TXT), fld("color", "Farbe", COLOR),
  fld("style", "Darstellung dieser Linie", SEL([["", "wie Graph"], ...GSTYLES])), fld("axis", "Y-Achse", SEL([["left", "links"], ["right", "rechts (eigene Skala)"]])),
  fld("quelle", "Datenquelle", SEL([["intern", "intern (Home Assistant)"], ["extern", "extern (DB-Server, siehe Kopf „Datenquelle“)"]])),
  fld("change", "Verbrauch je Abschnitt (Zähler, statt Stand)", BOOL), fld("cap", "höchstens (z.B. Sockel)", ANY), fld("over", "nur Anteil über (z.B. Rest über Sockel)", ANY),
  fld("factor", "Faktor nur für diese Linie (leer = wie oben)", ANY), fld("hidden", "Beim Laden ausgeblendet (per Legende einblendbar)", BOOL)];
const FMT_F = [fld("unit", "Einheit (leer = von Entität, auto = Wh/kWh automatisch)", TXT), fld("decimals", "Nachkommastellen", NUM(0, 4)), fld("factor", "Faktor (z.B. 1000 für kWh→Wh)", ANY)];
/* v0.20: Pflichtfelder der Kern-Module; Pakete tragen ihre in REG.req[type] ein (Liste von Namen oder { name: true | (daten) => bool }) oder setzen required: true im Feld */
const CORE_REQ = { tiles: { entity: (d) => (d && d.format) !== "updates" }, gauges: { entity: true }, graph: { entity: true } };
const isReq = (t, s, d) => { if (!s || !s.name) return false; if (s.required) return true; const n = String(s.name).split("#")[0];
  const r = (REG.req && REG.req[t]) || CORE_REQ[t]; if (!r) return false; const x = Array.isArray(r) ? r.includes(n) : r[n]; return typeof x === "function" ? !!x(d || {}) : !!x; };
const optLbl = (l) => { l = String(l || ""); if (/\(optional/i.test(l)) return l; const m = /^(.*?)\s*\((leer\b.*)\)\s*$/i.exec(l); return m ? `${m[1]} (optional, ${m[2]})` : `${l} (optional)`; };
const blank = {
  tiles: () => ({ type: "tiles", columns: 3, tiles: [] }),
  gauges: () => ({ type: "gauges", columns: 2, gauges: [] }),
  graph: () => ({ type: "graph", name: "Neu · 24 h", hours: 24, style: "area", decimals: 1, series: [{ entity: "", name: "", color: DEFC[0] }] }),
  matrix: () => ({ type: "matrix", highlight_last: false, columns: [], rows: [] }),
  batteries: () => ({ type: "batteries", areas: [], exclude: "", low: 20, mid: 50 }),
};
let _rdy;
const pickers = () => {
  if (!_rdy) _rdy = (async () => {
    if (customElements.get("ha-form") && customElements.get("ha-entity-picker")) return;
    try { const hp = await window.loadCardHelpers(); const cd = await hp.createCardElement({ type: "entities", entities: [] }); if (cd.constructor.getConfigElement) await cd.constructor.getConfigElement(); } catch (e) { /* egal */ }
    await customElements.whenDefined("ha-form");
  })();
  return _rdy;
};
const ED_CSS = `
  .sec { margin: 16px 0 6px; font-weight: 600; font-size: 15px; }
  .sub { font-size: 13px; font-weight: 600; margin: 12px 0 4px; opacity: .8; }
  .item { border: 1px solid var(--divider-color, #ddd); border-radius: 10px; padding: 8px 10px 10px; margin-bottom: 8px; }
  .item .item { border-style: dashed; }
  .ih { display: flex; align-items: center; gap: 6px; cursor: pointer; }
  .ih .t { flex: 1; font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .item.closed > .body { display: none; } .body { margin-top: 6px; }
  button { cursor: pointer; border: 1px solid var(--divider-color, #ccc); background: var(--card-background-color, #fff); color: var(--primary-text-color);
    border-radius: 8px; padding: 4px 8px; font-size: 13px; display: inline-flex; align-items: center; gap: 4px; }
  button:disabled { opacity: .35; cursor: default; } button ha-icon { --mdc-icon-size: 18px; }
  .add { width: 100%; justify-content: center; padding: 8px; margin-bottom: 6px; }
  .adds { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .hint { font-size: 12px; opacity: .7; margin-top: 8px; }
  .grps { display:flex; flex-direction:column; gap:6px; }
  details.grp details.grp { margin-top:8px; background: rgba(0,0,0,0.02); }
  details.grp { border:1px solid var(--divider-color, #ddd); border-radius:10px; padding:0 10px; }
  details.grp[open] { padding-bottom:8px; }
  details.grp > summary { cursor:pointer; list-style:none; display:flex; align-items:center; gap:8px; padding:8px 0; font-weight:600; font-size:14px; }
  details.grp > summary::-webkit-details-marker { display:none; }
  details.grp > summary ha-icon { --mdc-icon-size:20px; }
  details.grp > summary .n { margin-left:auto; font-size:12px; font-weight:400; opacity:.6; }
  details.grp > summary .ch { --mdc-icon-size:18px; transition: transform .15s; }
  details.grp[open] > summary .ch { transform: rotate(180deg); }
  details.grp .adds { margin-top:2px; }
`;
const label = (o) => (o && (o.name || o.label || o.entity)) || "";
/* v0.15b: ha-form laesst geleerte Felder weg -> nur Zusammenfuehren wuerde den alten Wert behalten; daher je Feld setzen oder loeschen */
const mergeF = (old, v, fields) => { const o = { ...(old || {}) }; for (const f of fields) { const x = v[f.name]; if (x === "" || x == null) delete o[f.name]; else o[f.name] = x; } return o; };
/* ---- Auto-Editor: Listen/Objekte statt YAML-Blob, Entitäten mit Feld-Funktion ---- */
const LBL = { name: "Name", sub: "Untertitel", icon: "Icon", color: "Farbe", entity: "Entität", label: "Beschriftung",
  power: "Leistung (W)", soc: "Ladestand (SoC %)", energy: "Energie", capacity: "Kapazität", capacity_kwh: "Kapazität (kWh, fest)",
  today: "Energie heute", week: "Energie 7 Tage", two_weeks: "Energie 14 Tage", month: "Energie Monat", total: "Zählerstand gesamt",
  voltage: "Spannung (V)", current: "Strom (A)", temp: "Temperatur", output: "Ausgangsleistung (W)", pv: "PV-Eingang",
  kwp: "Anlagengröße (kWp)", compare: "Vergleichs-Leistung (Gerät selbst)", ports: "Module / Ports", energy_factor: "Faktor Energie",
  timer_power: "Timer-Ausgangsleistung", timer_switch: "Timer Ein/Aus", dod: "Entladetiefe (DoD)", today_pv: "PV heute (kWh)",
  today_out: "Ausgang heute (kWh)", today_charge: "Geladen heute (kWh)", today_discharge: "Entladen heute (kWh)",
  abs: "Immer positiv (Betrag)", area: "Fläche füllen", signed: "Vorzeichen zeigen", floors: "Etagen", rooms: "Räume",
  humidity: "Luftfeuchte", co2: "CO₂", window: "Fenster", climate: "Thermostat", devices: "Geräte", tree: "Struktur", rows: "Zeilen", cols: "Spaltenüberschrift", charge: "Geladen", discharge: "Entladen", total_energy: "Energie gesamt (alle WR)", storage_out_extra: "Zusätzlicher Speicher-Ausgang", big: "Große Speicher", small: "Kleine Speicher (B2500)", items: "Erzeuger", sun: "Sonne (sun.sun)", short: "Kurzname", basement: "Keller", outdoor: "Außenbereich", hum: "Luftfeuchte", bat: "Batterie (%)", status: "Status-Entität", port: "Port (Verkehr/Status)", port_label: "Port-Beschriftung", switch: "Ist ein Switch", children: "Untergeräte", max_w: "Skala max. (W)", total_kwh: "Restkapazität gesamt (kWh)", combined_soc: "Gesamt-SoC (%)", hours: "Verlauf (Stunden)", inverters: "Wechselrichter", units: "Speicher", strings: "Strings", series: "Kurven", historie: "Historie" };
const TL = {
  "slc-sun": { solar: "Solarleistung gesamt (W)", sun: "Sonne (sun.sun)", kwp: "Anlagengröße gesamt (kWp)", gauge_max: "Gauge-Maximum (W)", pv_min: "PV gilt als aktiv ab (W)",
    grid: "Netz / Hausanschluss (W)", storage_net: "Speicher netto (W, + laden)", storage_max: "Speicher-Skala (W)", today: "PV heute (kWh)", week: "PV 7 Tage (kWh)",
    export_today: "Einspeisung heute (kWh)", autarky: "Autarkie heute (%)", selfuse: "Eigenverbrauch heute (%)", status: "Energiequelle (Status-Sensor)",
    share_solar: "Anteil Solar (%)", share_batt: "Anteil Akku (%)", share_grid: "Anteil Netz (%)" },
  "slc-storage": { max_w: "Leistungs-Skala (W)", total_kwh: "Restkapazität gesamt (kWh)", combined_soc: "Gesamt-SoC (%)" },
  "slc-generators": { total_today: "PV gesamt heute (kWh)", total_now: "PV gesamt jetzt (W)", sort: "Nach Leistung sortieren" },
  "slc-yield": { power: "PV-Leistung jetzt (W)", today: "PV heute (kWh)", month: "PV Monat (kWh)", days: "Anzahl Tage" },
  "mst-control": { status: "Integrationsstatus", active: "Aktive Batterien", delay: "Ladeverzögerung", window: "Entladefenster", quality: "PD-Regelqualität",
    unresponsive: "Nicht reagierende Batterien", solar_today: "Solar heute (kWh)", home_today: "Haushalt heute (kWh)", import_today: "Netzbezug heute (kWh)", export_today: "Einspeisung heute (kWh)", charge_today: "Geladen heute (kWh)", discharge_today: "Entladen heute (kWh)", home_now: "Haushalt jetzt (W)", solar_now: "Solar jetzt (W)", peak_switch: "Spitzenlastkappung (switch)", peak_active: "Spitzenlastkappung aktiv", peak_limit: "Spitzenlast-Limit (number)", target: "PD-Ziel Netzleistung (number)", deadband: "PD-Totband (number)", rs485: "RS485-Steuermodus (switch)" },
};
const PER = ["heute", "7 Tage", "14 Tage", "Monat"];
const isEnt = (v) => typeof v === "string" && /^[a-z_]+\.[a-z0-9_]*[a-z0-9]$/.test(v);
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const prim = (v) => v == null || ["string", "number", "boolean"].includes(typeof v);
const hintOf = (objs) => { const h = {}; for (const o of objs) for (const [k, x] of Object.entries(o || {})) (h[k] = h[k] || []).push(x); return h; };
const kindOf = (v, hv) => {
  if (prim(v)) return "p";
  if (isObj(v)) return "o";
  if (!Array.isArray(v)) return "x";
  if (!v.length) { const o = (hv || []).find((x) => Array.isArray(x) && x.length); return o ? kindOf(o) : "skip"; }
  if (v.every(prim)) return "a";
  if (v.every((r) => Array.isArray(r) && r.every(prim))) return "aa";
  if (v.every(isObj)) return "lo";
  return "x";
};
const selFor = (k, samples) => {
  const s = samples.filter((x) => x != null && x !== "");
  if (k === "icon" || s.some((x) => typeof x === "string" && x.startsWith("mdi:"))) return ICON;
  if (k === "color" || s.some((x) => typeof x === "string" && /^#[0-9a-f]{3,8}$/i.test(x))) return COLOR;
  if (k === "prefix" || /_prefix$/.test(k)) return TXT;
  if (s.some(isEnt)) return ENT;
  if (s.length && s.every((x) => typeof x === "boolean")) return BOOL;
  if (s.length && s.every((x) => typeof x === "number")) return ANY;
  return TXT;
};

/* Vorgaben eines Themen-Moduls */
const vorgaben = (t) => { try { const K = REG.modules[t]; return (K && K.defaults) || {}; } catch (e) { return {}; } };
/* Felder, die jedes Themen-Modul hat (Titel, Fusszeile, Legende) */
const ANZ_F = [fld("titel", "Titel ersetzen (leer = Standard)", TXT), fld("titel_icon", "Titel-Icon ersetzen", ICON), fld("titel_aus", "Titel ausblenden", BOOL),
  fld("fusszeile", "Fußzeile ersetzen (leer = Standard)", TXT), fld("fusszeile_aus", "Fußzeile ausblenden", BOOL),
  fld("legende_aus", "Diagramm: beim Laden ausgeblendet (Namen aus der Legende, mit Komma)", TXT), fld("legende_fest", "Diagramm: Legende nicht klickbar (Klick wie bisher)", BOOL)];
const mitAnzeige = (F) => [...F.filter((x) => !ANZ_F.some((y) => y.name === x.name)), ...ANZ_F];
/* ---- "Modul hinzufuegen": Knoepfe nach Bereichen (v1.5.0: war ein eigenes Paket) ---- */
const GROUPS = [
  [/^(tiles|gauges|graph|matrix|batteries)$/, "Basis", "mdi:puzzle-outline"],
  [/^energie-/, "Strom live", "mdi:flash"],
  [/^(strom-|vertrag-|eingabe$)/, "Strom Jahr & Vertrag", "mdi:file-document-outline"],
  [/^wx-/, "Wetter", "mdi:weather-partly-cloudy"],
  [/^klima-/, "Temperaturen", "mdi:thermometer"],
  [/^zaehler-/, "Wasser & Gas", "mdi:water"],
  [/^aq-/, "Aquarium", "mdi:fishbowl-outline"],
];
/* Unterbereich -> Oberbereich (nur wenn der Oberbereich vorkommt, sonst bleibt der Bereich eigenstaendig) */
const PARENT = { "Wechselrichter": "Solar", "WR": "Solar", "Sigenergy": "Solar", "Marstek": "Solar",
  "Strom live": "Strom", "Strom Jahr & Vertrag": "Strom" };
/* Oberbereiche ohne eigene Knoepfe (entstehen nur, wenn ein Unterbereich vorkommt): Icon und Platz in der Liste */
const VIRT = { "Strom": ["mdi:lightning-bolt", 1] };
/* Zuordnung einzelner Module in eine andere Gruppe; diese Knoepfe behalten ihren vollen Namen (z.B. "Aquarium: Leistung") */
const MOVE = { "aq-power": ["Basis", "mdi:puzzle-outline"], "aq-week": ["Basis", "mdi:puzzle-outline"], "aq-heat": ["Heizung", "mdi:radiator"],
  "aq-hero": ["Basis", "mdi:puzzle-outline"], "aq-pump": ["Wasser & Gas", "mdi:water"] };
function groupOf(type, label) {
  if (type && MOVE[type]) return MOVE[type];
  const e = type && REG.editors[type];
  if (e && e.group) return [e.group, e.groupIcon || "mdi:folder-outline"];
  for (const [re, name, icon] of GROUPS) if (type && re.test(type)) return [name, icon];
  const m = /^([^:]+):/.exec(label || "");
  return m ? [m[1].trim(), "mdi:folder-outline"] : ["Weitere", "mdi:dots-horizontal"];
}
class EnergieAtlasEditor extends HTMLElement {
  constructor() { super(); this._forms = []; this._open = {}; this.attachShadow({ mode: "open" }); }
  set hass(h) { this._hass = h; for (const f of this._forms) f.hass = h; }
  setConfig(config) {
    const same = this._lastJson && JSON.stringify(config) === this._lastJson;
    if (same && this._built) return; /* v0.12a: eigene Daten behalten – sonst schreiben die offenen Felder in eine veraltete Kopie (2. Aenderung ging verloren) */
    this._c = JSON.parse(JSON.stringify({ title: "", modules: [], ...config }));
    pickers().then(() => this._render());
  }
  _emit() {
    const clean = (o) => { if (o && typeof o === "object" && !Array.isArray(o)) for (const k of Object.keys(o)) { if (o[k] === "" || o[k] == null) delete o[k]; else clean(o[k]); } else if (Array.isArray(o)) o.forEach(clean); return o; };
    for (const m of this._c.modules) if (m.type === "matrix") for (const r of m.rows || []) { r.cells = r.cells || []; while (r.cells.length < (m.columns || []).length) r.cells.push({}); r.cells.length = (m.columns || []).length; }
    /* v0.20: bewusst geleerte Entitaets-Felder mit Vorgabe bleiben als "" stehen (sonst greift wieder die Vorgabe) */
    const cp = JSON.parse(JSON.stringify(this._c)), keep = (cp.modules || []).map((m) => { const D = vorgaben(m && m.type);
      return Object.keys(m || {}).filter((k) => m[k] === "" && isEnt(D[k])); });
    clean(cp); (cp.modules || []).forEach((m, i) => { for (const k of keep[i]) m[k] = ""; });
    const { type, ...rest } = cp;
    const cfg = { type, ...rest };
    this._lastJson = JSON.stringify(cfg);
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true }));
  }
  _rerender() { this._emit(); this._render(); }
  _form(schema, data, on) {
    const f = document.createElement("ha-form");
    const ct = this._curType, raw = (s) => !s.label || s.label === s.name || s.label === s.name.replace(/_/g, " ");
    /* v0.20: Pflichtfelder bekommen required (HA zeigt das Sternchen), alle anderen Eingabefelder "(optional)"; Schalter ohne Zusatz */
    schema = schema.map((s) => (s && s.name && !s.required && isReq(ct, s, data) ? { ...s, required: true } : s));
    const sw = (s) => s && s.selector && s.selector.boolean !== undefined;
    f.hass = this._hass; f.schema = schema; f.data = data;
    f.computeLabel = (s) => { const l = raw(s) ? this._lbl(s.name, ct) : s.label; return s.required || sw(s) ? l : optLbl(l); };
    f.addEventListener("value-changed", (ev) => { ev.stopPropagation(); f.data = ev.detail.value; on(ev.detail.value); });
    this._forms.push(f); return f;
  }
  _btn(icon, title, fn, dis) {
    const b = document.createElement("button"); b.title = title; b.innerHTML = `<ha-icon icon="${icon}"></ha-icon>`; b.disabled = !!dis;
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return b;
  }
  _el(cls, txt) { const d = document.createElement("div"); d.className = cls; if (txt != null) d.textContent = txt; return d; }
  _addBtn(txt, fn) { const b = document.createElement("button"); b.className = "add"; b.innerHTML = `<ha-icon icon="mdi:plus"></ha-icon>${esc(txt)}`; b.addEventListener("click", fn); return b; }
  /* v1.3.5: beim Verschieben/Entfernen wandert auf-/zugeklappt mit (samt Unterlisten) – vorher stand danach ein anderer Eintrag offen */
  _auf(key, i, f) {
    const b = key.slice(0, key.length - String(i).length), o = {};
    for (const [k, v] of Object.entries(this._open)) { const r = k.startsWith(b) && /^(\d+)(.*)$/.exec(k.slice(b.length)), n = r ? f(+r[1]) : 0; if (n != null) o[r ? b + n + r[2] : k] = v; }
    this._open = o;
  }
  _item(key, title, arr, i, fill, onMove) {
    const box = this._el(`item${this._open[key] ? "" : " closed"}`), head = this._el("ih");
    const t = document.createElement("span"); t.className = "t"; t.textContent = `${i + 1}. ${title}`;
    const mv = (d) => { const j = i + d; [arr[i], arr[j]] = [arr[j], arr[i]]; if (onMove) onMove(i, j); this._auf(key, i, (x) => (x === i ? j : x === j ? i : x)); this._rerender(); };
    head.append(t, this._btn("mdi:arrow-up", "nach oben", () => mv(-1), i === 0), this._btn("mdi:arrow-down", "nach unten", () => mv(1), i === arr.length - 1),
      this._btn("mdi:delete-outline", "entfernen", () => { arr.splice(i, 1); if (onMove) onMove(i, null); this._auf(key, i, (x) => (x === i ? null : x > i ? x - 1 : x)); this._rerender(); }));
    head.addEventListener("click", () => { this._open[key] = !this._open[key]; box.classList.toggle("closed", !this._open[key]); });
    const body = this._el("body"); fill(body, t);
    box.append(head, body); return box;
  }
  /* v1.5.0: Liste zum Auf- und Zuklappen – fuer Kacheln, Gauges, Linien, Spalten und die Listen der Pakete (vorher dreimal da).
     L = { key, title, add, fields | fields(m), mk(), label(o), toForm(o), fromForm(v, alt), onMove(a, b), sub: Liste in jedem Eintrag } */
  _liste(parent, owner, L, k0, m = owner, D = []) {
    if (!Array.isArray(owner[L.key])) owner[L.key] = JSON.parse(JSON.stringify(D));
    const arr = owner[L.key], name = (o) => (L.label && L.label(o)) || label(o);
    parent.appendChild(this._el("sub", L.title));
    arr.forEach((it, j) => { if (this._open[`${k0}:${j}`] == null && !name(it)) this._open[`${k0}:${j}`] = true; });
    arr.forEach((it, j) => parent.appendChild(this._item(`${k0}:${j}`, name(it) || "(noch leer)", arr, j, (b, t) => {
      const fs = typeof L.fields === "function" ? L.fields(m) : L.fields;
      b.appendChild(this._form(fs, L.toForm ? L.toForm(it) : { ...it }, (v) => {
        arr[j] = L.fromForm ? L.fromForm(v, arr[j]) : mergeF(arr[j], v, fs); t.textContent = `${j + 1}. ${name(arr[j]) || "(noch leer)"}`; this._emit(); }));
      if (L.sub) this._liste(b, arr[j], L.sub, `${k0}:${j}:${L.sub.key}`, m);
    }, L.onMove)));
    parent.appendChild(this._addBtn(L.add, () => { arr.push(L.mk()); this._open[`${k0}:${arr.length - 1}`] = true; this._rerender(); }));
  }
  /* Formular fuer die festen Felder eines Themen-Moduls; eine geleerte Entitaet mit Vorgabe bleibt als "" stehen (sonst greift wieder die Vorgabe).
     zusatz = weitere Felder, die das Paket selbst umrechnet (werte -> Formular, zurueck(v)) */
  _festeFelder(body, m, plain, D, titel, zusatz = [], werte, zurueck) {
    body.appendChild(this._form([...plain, ...zusatz], { ...Object.fromEntries(plain.map((f) => [f.name, m[f.name] ?? D[f.name] ?? (f.name === "half" ? false : "")])), ...werte }, (v) => {
      for (const f of plain) { const x = v[f.name]; if (x === "" || x == null) { if (isEnt(D[f.name])) m[f.name] = ""; else delete m[f.name]; } else m[f.name] = x; }
      if (zurueck) zurueck(v, m);
      titel(); this._emit();
    }));
  }
  _lbl(k, t = this._curType) { return ((REG.labels || {})[t] || {})[k] || (TL[t] || {})[k] || LBL[k] || k; }
  /* Primitive Felder + Listen aus Primitiven (flach) in EIN Formular, Objekte/Objektlisten rekursiv darunter */
  _auto(parent, obj, k0, proto, hint, only) {
    proto = proto || {}; hint = hint || {};
    const hs = (k) => hint[k] || [];
    const keys = only || [...new Set([...Object.keys(proto), ...Object.keys(obj)])].filter((k) => k !== "type");
    const schema = [], data = {}, flat = [], deep = [];
    const ef = (k) => entFeld(this._curType, k), sf = (k, s) => (ef(k) ? ENT : selFor(k, s));
    for (const k of keys) {
      const v = obj[k] !== undefined ? obj[k] : proto[k], pv = proto[k], kind = kindOf(v, hs(k));
      if (kind === "p") { schema.push(fld(k, this._lbl(k), sf(k, [v, pv, ...hs(k)]))); data[k] = obj[k] ?? ""; continue; }
      if (kind === "a") {
        const vv = Array.isArray(v) ? v : [];
        const sel = sf(k, [...vv, ...(Array.isArray(pv) ? pv : []), ...hs(k).flat()]), per = ef(k) === 4 || (vv.length === 4 && sel === ENT && vv.some((x) => /heute|_7_tage|_14_tage|monat/.test(x || "")));
        const n = per ? Math.max(4, vv.length) : vv.length + (sel === ENT ? 1 : 0);
        for (let i = 0; i < Math.max(n, 1); i++) { schema.push(fld(`${k}#${i}`, `${this._lbl(k)} ${per ? PER[i] || i + 1 : i + 1}`, sel)); data[`${k}#${i}`] = vv[i] ?? ""; }
        flat.push([k, "a"]); continue;
      }
      if (kind === "aa") {
        const vv = v.length ? v : [hs(k).find((x) => Array.isArray(x) && x.length)[0]].map((r) => r.map(() => "")), w = Math.max(...vv.map((r) => r.length));
        for (let i = 0; i <= (v.length ? v.length : 0); i++) for (let j = 0; j < w; j++) {
          const col = [...vv.map((r) => r[j]), ...hs(k).flat().map((r) => Array.isArray(r) ? r[j] : null)], sel = ef(k) ? (j ? ANY : ENT) : selFor(k, col);
          schema.push(fld(`${k}#${i}#${j}`, `${this._lbl(k)} ${i + 1}: ${sel === ENT ? "Entität" : "Faktor"}`, sel)); data[`${k}#${i}#${j}`] = (v[i] || [])[j] ?? "";
        }
        flat.push([k, "aa", w]); continue;
      }
      if (kind === "lo" || kind === "o") deep.push([k, v, kind]);
      else if (kind === "x") parent.appendChild(this._el("hint", `${this._lbl(k)}: Format nicht editierbar – bitte im YAML-Code bearbeiten.`));
    }
    if (schema.length) parent.appendChild(this._form(schema, data, (val) => {
      for (const f of schema) if (!f.name.includes("#")) { const x = val[f.name]; if (x === "" || x == null) delete obj[f.name]; else obj[f.name] = x; }
      for (const [k, kind, w] of flat) {
        if (kind === "a") { const a = []; for (let i = 0; `${k}#${i}` in val; i++) a.push(val[`${k}#${i}`] ?? ""); while (a.length && (a[a.length - 1] === "" || a[a.length - 1] == null)) a.pop(); obj[k] = a; }
        else { const a = []; for (let i = 0; `${k}#${i}#0` in val; i++) { const r = []; for (let j = 0; j < w; j++) r.push(val[`${k}#${i}#${j}`] ?? ""); a.push(r); }
          obj[k] = a.filter((r) => r[0] !== "" && r[0] != null).map((r) => r.map((x) => (x === "" ? null : x))); }
      }
      this._emit();
    }));
    for (const [k, v, kind] of deep) {
      if (obj[k] === undefined) obj[k] = JSON.parse(JSON.stringify(v));
      const sib = hs(k).filter(Boolean), p2 = kind === "lo" ? [...(Array.isArray(proto[k]) ? proto[k] : []), ...sib.flat()] : proto[k];
      this._autoKey(parent, obj, k, this._lbl(k), `${k0}:${k}`, p2);
    }
  }
  _autoKey(parent, owner, key, title, k0, proto) {
    title = String(title || key).replace(/\s*\((?:YAML|Liste)[^)]*\)/g, "");
    let v = owner[key];
    if (v === undefined || v === null) v = owner[key] = Array.isArray(proto) ? JSON.parse(JSON.stringify(proto)) : isObj(proto) ? JSON.parse(JSON.stringify(proto)) : [];
    if (Array.isArray(v) && v.every((x) => isObj(x))) {
      parent.appendChild(this._el("sub", title));
      const shape = Object.assign({}, ...(Array.isArray(proto) ? proto : []), ...v);
      const mk = () => Object.fromEntries(Object.entries(shape).filter(([, x]) => prim(x) || Array.isArray(x)).map(([k, x]) => [k, Array.isArray(x) ? [] : typeof x === "number" ? null : typeof x === "boolean" ? false : ""]));
      v.forEach((it, j) => {
        const key2 = `${k0}:${j}`;
        if (this._open[key2] == null && !label(it)) this._open[key2] = true;
        parent.appendChild(this._item(key2, label(it) || "(noch leer)", v, j, (b) => this._auto(b, it, key2, mk(), hintOf([...v, ...(Array.isArray(proto) ? proto : [])])), null));
      });
      parent.appendChild(this._addBtn(`${title}: Eintrag hinzufügen`, () => { v.push(mk()); this._open[`${k0}:${v.length - 1}`] = true; this._rerender(); }));
      return;
    }
    if (isObj(v) && Object.values(v).length && Object.values(v).every(isObj)) {
      parent.appendChild(this._el("sub", title));
      for (const [sk, sv] of Object.entries(v)) {
        const key2 = `${k0}:${sk}`, box = this._el(`item${this._open[key2] ? "" : " closed"}`), head = this._el("ih"), t = document.createElement("span");
        t.className = "t"; t.textContent = sv.name || this._lbl(sk); head.appendChild(t);
        head.addEventListener("click", () => { this._open[key2] = !this._open[key2]; box.classList.toggle("closed", !this._open[key2]); });
        const body = this._el("body"); this._auto(body, sv, key2, isObj(proto) ? proto[sk] : null, hintOf(Object.values(v))); box.append(head, body); parent.appendChild(box);
      }
      return;
    }
    if (isObj(v)) { parent.appendChild(this._el("sub", title)); const box = this._el("item"); this._auto(box, v, k0, isObj(proto) ? proto : null); parent.appendChild(box); return; }
    if (Array.isArray(v) && ["a", "aa"].includes(kindOf(v, [proto]))) { parent.appendChild(this._el("sub", title)); const box = this._el("item"); this._auto(box, owner, k0, { [key]: proto }, {}, [key]); parent.appendChild(box); return; }
    parent.appendChild(this._el("hint", `${title}: Format nicht editierbar – bitte im YAML-Code bearbeiten.`));
  }
  _modulKnoepfe(dazu) {
    const order = [], map = {};
    for (const [type, label] of Object.entries(TYPES)) {
      const [g, icon] = groupOf(type, label); if (!map[g]) { map[g] = { icon, btns: [] }; order.push(g); }
      /* "Aquarium: Status" -> "Status" im Bereich Aquarium */
      const b = this._addBtn(MOVE[type] ? label : label.replace(/^[^:]+:\s*/, ""), () => dazu(type)); b.title = label; map[g].btns.push(b);
    }
    for (const g of [...order]) { const p = PARENT[g]; if (p && !map[p] && VIRT[p]) { map[p] = { icon: VIRT[p][0], btns: [] }; order.push(p); } }
    const rank = (g) => { if (VIRT[g]) return VIRT[g][1]; const i = GROUPS.findIndex((x) => x[1] === g); return i < 0 ? 100 : i; };
    order.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "de"));
    this._grpOpen = this._grpOpen || {};
    const wrap = this._el("grps");
    const kids = (g) => order.filter((x) => PARENT[x] === g);
    const mk = (g) => {
      const d = document.createElement("details");
      d.className = "grp";
      if (this._grpOpen[g]) d.open = true;
      const n = map[g].btns.length + kids(g).reduce((a, k) => a + map[k].btns.length, 0);
      const s = document.createElement("summary");
      s.innerHTML = `<ha-icon icon="${map[g].icon}"></ha-icon><span></span><span class="n">${n}</span><ha-icon class="ch" icon="mdi:chevron-down"></ha-icon>`;
      s.children[1].textContent = g;
      d.addEventListener("toggle", (ev) => { if (ev.target === d) this._grpOpen[g] = d.open; });
      const inner = document.createElement("div");
      inner.className = "adds";
      map[g].btns.forEach((b) => inner.appendChild(b));
      d.append(s, inner);
      for (const k of kids(g)) d.appendChild(mk(k));
      return d;
    };
    for (const g of order) if (!(PARENT[g] && map[PARENT[g]])) wrap.appendChild(mk(g));   // sonst steht er als Unterbereich in seinem Oberbereich
    return wrap;
  }
  _modBody(body, m, k0, t) {
    this._curType = m.type;
    const e = REG.editors[m.type], titel = () => { t.textContent = t.textContent.replace(/·.*$/, `· ${TYPES[m.type]}${m.name ? " – " + m.name : ""}`); };
    const upd = (v) => { Object.assign(m, v); titel(); this._emit(); };
    if (m.type === "tiles") {
      body.appendChild(this._form([HALF, fld("columns", "Kacheln pro Zeile", NUM(1, 6))], { half: !!m.half, columns: m.columns ?? 3 }, upd));
      this._liste(body, m, { key: "tiles", title: "Kacheln", add: "Kacheln hinzufügen", fields: TILE_F, mk: () => ({ name: "Neu", icon: "mdi:information-outline", entity: "", format: "state", color: "none" }) }, `${k0}:t`);
    } else if (m.type === "gauges") {
      body.appendChild(this._form([HALF, fld("columns", "Gauges pro Zeile", NUM(1, 4)), fld("style", "Gauge-Art (für alle, einzeln überschreibbar)", SEL(GTYPES))], { half: !!m.half, columns: m.columns ?? 2, style: m.style || "dot" }, upd));
      this._liste(body, m, { key: "gauges", title: "Gauges", add: "Gauge hinzufügen", fields: GAUGE_F, mk: () => ({ entity: "", name: "Neu", min: 0, max: 100, preset: "load", mode: "ratio", k: 2, decimals: 1 }) }, `${k0}:g`);
    } else if (m.type === "graph") {
      const { series: _, ...base } = m;
      body.appendChild(this._form(GRAPH_F, { ...base, style: m.style || (m.fill === false ? "line" : "area") }, (v) => { delete v.fill; delete m.fill; upd(v); }));
      this._liste(body, m, { key: "series", title: "Linien", add: "Linie hinzufügen", fields: SERIES_F, mk: () => ({ entity: "", name: "", color: DEFC[(m.series || []).length % DEFC.length] }) }, `${k0}:s`);
    } else if (m.type === "batteries") {
      const AREAS = { area: { multiple: true } };
      body.appendChild(this._form([HALF, fld("areas", "Bereiche (leer = alle)", AREAS), fld("exclude_areas", "Bereiche ausschließen", AREAS),
        fld("exclude", "Entitäten ausschließen (Regex auf entity_id)", TXT), fld("low", "Rot bis (%)", NUM(0, 100)), fld("mid", "Gelb bis (%)", NUM(0, 100)),
        fld("columns", "Spalten", NUM(1, 4))],
        { half: !!m.half, areas: m.areas || [], exclude_areas: m.exclude_areas || [], exclude: m.exclude || "", low: m.low ?? 20, mid: m.mid ?? 50, columns: m.columns ?? 1 }, upd));
    } else if (e && e.listenEditor) {
      /* Paket mit eigenen Listen (Kurven, Kacheln, Knoten …): { base: feste Felder, extra(m), toBase(m), fromBase(v, m), obj: { key, title, fields }, lists: [L] } */
      const S = e.listenEditor, D = vorgaben(m.type);
      this._festeFelder(body, m, [HALF, ...(S.base || mitAnzeige(e.fields))], D, titel, S.extra ? S.extra(m) : [], S.toBase ? S.toBase(m) : {}, S.fromBase);
      if (S.obj) {
        const { key, title, fields } = S.obj, box = this._el("item"); if (!m[key]) m[key] = JSON.parse(JSON.stringify(D[key] || {}));
        body.appendChild(this._el("sub", title)); box.appendChild(this._form(fields, { ...m[key] }, (v) => { m[key] = mergeF(m[key], v, fields); this._emit(); })); body.appendChild(box);
      }
      for (const L of S.lists || []) this._liste(body, m, L, `${k0}:${L.key}`, m, D[L.key] || []);
    } else if (e && e.fields) {
      const isO = (f) => f.selector && f.selector.object !== undefined, fs = mitAnzeige(e.fields), D = vorgaben(m.type);
      this._festeFelder(body, m, [HALF, ...fs.filter((f) => !isO(f))], D, titel);
      for (const f of fs.filter(isO)) this._autoKey(body, m, f.name, f.label && f.label !== f.name ? f.label : this._lbl(f.name), `${k0}:${f.name}`, D[f.name]);
    } else if (m.type === "matrix") {
      body.appendChild(this._form([HALF, fld("name", "Überschrift (optional)", TXT), fld("label_width", "Breite Zeilenbeschriftung (z.B. 28%)", TXT),
        fld("highlight_last", "Letzte Spalte hervorheben", BOOL), fld("highlight_last_row", "Letzte Zeile hervorheben (z.B. Gesamt)", BOOL)],
        { half: !!m.half, name: m.name || "", label_width: m.label_width || "", highlight_last: m.highlight_last !== false, highlight_last_row: !!m.highlight_last_row }, upd));
      const rows = m.rows || (m.rows = []);
      this._liste(body, m, { key: "columns", title: "Spalten", add: "Spalten hinzufügen", fields: [fld("name", "Name", TXT), fld("icon", "Icon", ICON), fld("range", "Zeitraum → Zellen zeigen Verbrauch der Zähler", RSEL("– aktueller Wert –")), ...FMT_F], mk: () => ({ name: "Neu" }),
        onMove: (a, b) => { for (const r of rows) { r.cells = r.cells || []; if (b == null) r.cells.splice(a, 1); else [r.cells[a], r.cells[b]] = [r.cells[b], r.cells[a]]; } } }, `${k0}:c`);
      body.appendChild(this._el("sub", "Zeilen"));
      rows.forEach((r, j) => body.appendChild(this._item(`${k0}:r:${j}`, label(r), rows, j, (b, tt) => {
        b.appendChild(this._form([fld("label", "Beschriftung", TXT), fld("icon", "Icon", ICON), ...FMT_F], { ...r, cells: undefined },
          (v) => { const cells = rows[j].cells; rows[j] = { ...mergeF(rows[j], v, [{ name: "label" }, { name: "icon" }, ...FMT_F]), cells }; tt.textContent = `${j + 1}. ${label(rows[j])}`; this._emit(); }));
        (m.columns || []).forEach((col, ci) => {
          b.appendChild(this._el("sub", `Spalte „${col.name || ci + 1}“`));
          const cs = rows[j].cells || (rows[j].cells = []);
          b.appendChild(this._form([fld("entity", "Entität", ENT), fld("warn", "Ampel gelb ab (Rohwert)", ANY), fld("bad", "Ampel rot ab (Rohwert)", ANY)], { ...(cs[ci] || {}) },
            (v) => { while (cs.length <= ci) cs.push({}); cs[ci] = mergeF(cs[ci], v, [{ name: "entity" }, { name: "warn" }, { name: "bad" }]); this._emit(); }));
        });
      })));
      body.appendChild(this._addBtn("Zeile hinzufügen", () => { rows.push({ label: "Neu", cells: (m.columns || []).map(() => ({})) }); this._open[`${k0}:r:${rows.length - 1}`] = true; this._rerender(); }));
    }
  }
  _render() {
    const c = this._c, root = this.shadowRoot;
    this._forms = []; this._curType = null; root.innerHTML = `<style>${ED_CSS}</style>`;
    root.appendChild(this._form([fld("title", "Titel", TXT)], { title: c.title || "" }, (v) => { c.title = v.title; this._emit(); }));
    { const gb = this._el(`item${this._open.glas ? "" : " closed"}`), gh = this._el("ih"), gt = document.createElement("span"); gt.className = "t"; gt.textContent = "Glas, Farbe & Transparenz";
      gh.appendChild(gt); gh.addEventListener("click", () => { this._open.glas = !this._open.glas; gb.classList.toggle("closed", !this._open.glas); });
      const gbd = this._el("body"); gbd.appendChild(this._form(CARD_GLAS_F, Object.fromEntries(CARD_GLAS_F.map((f) => [f.name, c[f.name] ?? ""])), (v) => {
        for (const f of CARD_GLAS_F) { const x = v[f.name]; if (x === "" || x == null) delete c[f.name]; else c[f.name] = x; } this._emit(); }));
      { const CF = [["hintergrund_farbe", "Karte"], ["kachel_farbe", "Kacheln"], ["textfarbe", "Text"], ["rand_farbe", "Rahmen"], ["akzent_farbe", "Akzent"]].filter(([k]) => c[k]);
        if (CF.length) { const row = this._el("adds"); for (const [k, l] of CF) { const b = document.createElement("button"); b.innerHTML = `<ha-icon icon="mdi:format-color-marker-cancel"></ha-icon>${esc(l)}: Standard`;
          b.title = `${l}-Farbe ${c[k]} entfernen`; b.addEventListener("click", () => { delete c[k]; this._rerender(); }); row.appendChild(b); } gbd.appendChild(row); } }
      gbd.appendChild(this._addBtn("Farben & Milchglas zurücksetzen", () => { for (const k of ["hintergrund_farbe", "kachel_farbe", "textfarbe", "rand_farbe", "akzent_farbe", "milch"]) delete c[k]; this._rerender(); }));
      gbd.appendChild(this._el("hint", "Leer = bisheriger Wert (ein leeres Farbfeld zeigt Schwarz, bedeutet aber Standard; gesetzte Farben einzeln über „…: Standard“ entfernen). Jedes Modul und jede Kachel kann die Kachel-Deckkraft einzeln überschreiben. Die Farbe wirkt zusammen mit der Deckkraft: bei 1 % Deckkraft sieht man auch von einer kräftigen Farbe kaum etwas. Der Knopf oben setzt Farben und Milchglas auf das Standard-Aussehen zurück.")); gb.append(gh, gbd); root.appendChild(gb); }
    { const db = this._el(`item${this._open.ds ? "" : " closed"}`), dh = this._el("ih"), dt = document.createElement("span"); dt.className = "t"; dt.textContent = "Datenquelle extern (DB-Server)";
      dh.appendChild(dt); dh.addEventListener("click", () => { this._open.ds = !this._open.ds; db.classList.toggle("closed", !this._open.ds); });
      const ds = c.datenquelle || {}, dbd = this._el("body");
      dbd.appendChild(this._form(DS_F, Object.fromEntries(DS_F.map((f) => [f.name, ds[f.name] ?? ""])), (v) => {
        const o = {}; for (const f of DS_F) { const x = v[f.name]; if (x !== "" && x != null) o[f.name] = x; }
        if (Object.keys(o).length) c.datenquelle = o; else delete c.datenquelle; this._emit(); }));
      dbd.appendChild(this._el("hint", "Gilt nur, wo als Datenquelle „extern“ gewählt ist (Graph-Linien, Energie in kWh, Wechselrichter) – Standard ist überall intern. Server-Felder werden an den Dienst übergeben: erst ausfüllen, wenn der pyscript-Adapter sie kennt. Passwörter gehören nur in secrets.yaml."));
      db.append(dh, dbd); root.appendChild(db); }
    for (const [k, e] of Object.entries(REG.editors)) if (!TYPES[k] && e.label) { TYPES[k] = e.label; if (e.blank) blank[k] = e.blank; }
    root.appendChild(this._el("sec", "Module"));
    c.modules.forEach((m, i) => root.appendChild(this._item(`m:${i}`, `· ${TYPES[m.type] || m.type}${m.name ? " – " + m.name : ""}`, c.modules, i, (b, t) => { this._modBody(b, m, `m:${i}`, t); if (m.type === "graph") return; b.appendChild(this._el("sub", "Transparenz dieses Moduls"));
      b.appendChild(this._form(MOD_GLAS_F, Object.fromEntries(MOD_GLAS_F.map((f) => [f.name, m[f.name] ?? ""])), (v) => { for (const f of MOD_GLAS_F) { const x = v[f.name]; if (x === "" || x == null) delete m[f.name]; else m[f.name] = x; } this._emit(); })); })));
    root.appendChild(this._modulKnoepfe((k) => { c.modules.push(blank[k]()); this._open[`m:${c.modules.length - 1}`] = true; this._rerender(); }));
    root.appendChild(this._el("hint", "Eintrag anklicken zum Auf-/Zuklappen. Module erscheinen in dieser Reihenfolge; „halbe Breite“ stellt zwei nebeneinander. Eigene Gauge-Farbsegmente: Feld „Eigene Farbsegmente“ je Gauge (oder segments im YAML)."));
    this._built = true;
  }
}

/* aeltere Pakete haengten sich in den Editor ein (Listen, Bereiche) – an diesen Merkern ueberspringen sie das */
for (const k of ["__energieListEd", "__allroundEd", "__grpHook"]) EnergieAtlasEditor.prototype[k] = true;
customElements.define("energie-atlas-editor", EnergieAtlasEditor);
});

/* ===== energie-atlas-kosten ===== */
/* energie-atlas-kosten v1.2 (16.12.2026) – Teil von Energie-Atlas: Verbrauchs-Heatmap (Jahre × Monate), Kostenüberblick je Monat,
 * Fenster für Attribut-Kacheln (Wert + Verlauf 7 Tage).
 * Eigenes Paket, damit die Basis-Ressource in HA unter der Größengrenze für Inline-Ressourcen bleibt. Braucht die Basis ab 1.2.0. */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { esc, nf, fmt, rgbOf, GlassBase, isSet, hinwZeile, statistik, sauber, monatswerte, kalender: zTeile, unit, MON: MONK, eur: zEuro, feld, tagZeit, klickZiel, mehrInfo } = REG.util;
const { TXT, BOOL, COLOR, ANY, NUM, SEL, f: fld } = feld;
/* ===================== v1.2.0: Verbrauchs-Heatmap und Kostenueberblick =====================
   Beide lesen die Aenderungsstatistik (change) eines Zaehlers aus der HA-Langzeitstatistik.
   Grundsatz wie ueberall: fehlende Daten bleiben sichtbar leer, nichts wird hochgerechnet. */
const zEinheit = (h, c) => c.unit || unit(h, c.entity);
const zDez = (c, v) => (c.decimals === "" || c.decimals == null ? (Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0) : nf(c.decimals, 1));
const ZCSS = `
  :host { display:block; }
  .glass { color:var(--ea-schrift); font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); padding:8px 8px 4px; }
  .title { display:flex; align-items:center; gap:8px; font-size:14px; font-weight:600; min-height:34px; }
  .title ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); flex:none; }
  .title .tv { margin-left:auto; font-weight:700; font-size:17px; text-align:right; white-space:nowrap; }
  .title .tv small { display:block; font-size:11px; font-weight:400; opacity:.7; }
  .sub { font-size:11px; opacity:.65; text-align:center; margin-top:8px; }
  .bad { color:#a11a1a; }
  .err { color:#a11a1a; font-size:13px; } .load { opacity:.6; font-size:13px; text-align:center; padding:12px; }
  .num { font-variant-numeric: tabular-nums; }
`;

/* beide Module: neu laden, wenn sich die Anfrage oder der Tag geaendert hat, sonst alle 30 min (nach einem Fehler nach 1 min) */
class ZaehlerMod extends GlassBase {
  static get throttle() { return 5000; }
  update() {
    const c = this._config, j = zTeile(Date.now(), this._hass);
    if (!isSet(c.entity)) { this.box.innerHTML = `<div class="load">Bitte einen Zähler wählen</div>`; return; }
    const [frage, hole] = this._abruf(c, j), sig = `${c.entity}|${frage}|${j.y}-${j.m}-${j.d}`;
    /* v1.3.4: _esig = zuletzt angefragt; schlug schon der erste Abruf fehl, kam er sonst alle 5 s statt nach 1 min */
    if ((sig !== this._qsig && sig !== this._esig) || this._alt(30 * 60e3)) { if (!this._loading) this._esig = sig; this._load(async () => { this._d = await hole(this._hass); this._qsig = sig; }); if (!this._d) return; }
    this._draw();
  }
}
class HeatMod extends ZaehlerMod {
  static get defaults() { return { entity: "", name: "Verbrauchs-Heatmap", jahre: 4, alle_jahre: false, color: "", preis: "", skala: "gesamt", unit: "", decimals: "" }; }
  static get css() {
    return ZCSS + `
    .hm { display:grid; grid-template-columns: auto repeat(12, minmax(0,1fr)); gap:4px; margin-top:8px; align-items:center; }
    .hm .y { font-size:12px; opacity:.8; padding-right:4px; text-align:right; font-variant-numeric: tabular-nums; }
    .hm .c { height:var(--ch,24px); border-radius:6px; cursor:pointer; box-sizing:border-box; }
    .hm .c.na { background: rgba(127,127,127,.14); }
    .hm .c.fut { background:transparent; border:1px dashed rgba(127,127,127,.3); cursor:default; }
    .hm .c.run { background-image: repeating-linear-gradient(135deg, rgba(255,255,255,.6) 0 3px, transparent 3px 7px); }
    .hm .c.lu { outline:1px dashed var(--ea-schrift); outline-offset:-2px; }
    .hm .c.sel, .hm .c:focus-visible { outline:2px solid var(--ea-schrift); outline-offset:1px; }
    .hm .m { font-size:11px; opacity:.7; text-align:center; }
    `;
  }
  _abruf(c, j) {
    const n = c.alle_jahre ? 40 : Math.min(40, Math.max(1, Math.round(nf(c.jahre, 4)))), y0 = j.y - n + 1;
    return [n, async (h) => {
      /* v1.4.0: gemeinsame Monatsrechnung des Kerns. Ein Monat mit Zaehler-Ruecksprung (Wechsel, Import) zeigt den Verbrauch seiner uebrigen Tage
         mit Hinweis (vorher ganz grau). lu: fehlt davor ein Monat, steckt sein Verbrauch in diesem – kennzeichnen, nicht fuer die Farbskala nehmen */
      const r = (await monatswerte(h, [c.entity], y0, 0))[c.entity] || {}, D = { y0, m: {}, lu: {}, rk: {} };
      for (const k in r) { if (r[k].v != null) D.m[k] = Math.max(0, r[k].v); if (r[k].auch != null) D.lu[k] = r[k].auch; if (r[k].rueck) D.rk[k] = r[k].rueck; }
      return D;
    }];
  }
  _click(e) {
    const k = klickZiel(e, "k");
    if (k) { this._sel = k.dataset.k; this._draw(); }
  }
  _draw() {
    if (!this._d) { this._leer(); return; }   /* mit altem Stand weiter zeigen */
    const c = this._config, h = this._hass, jt = zTeile(Date.now(), h), y = jt.y, mo = jt.m, unit = zEinheit(h, c);
    const hat = (yy) => MONK.some((_, mm) => this._d.m[`${yy}-${mm}`] != null);
    const years = []; for (let yy = y; yy >= this._d.y0; yy--) if (yy === y || hat(yy)) years.push(yy);
    /* Farbe: gemeinsame Skala ueber alle gezeigten Monate oder je Jahr */
    const lu = this._d.lu, voll = (yy, mm) => !(yy === y && mm === mo) && lu[`${yy}-${mm}`] == null;
    const luT = (k) => { const a = lu[k]; if (a == null) return ""; const [yy, mm] = k.split("-").map(Number), b = yy * 12 + mm - 1, n = (q) => `${MONK[q % 12]} ${Math.floor(q / 12)}`; return ` · enthält auch ${a === b ? n(a) : `${n(a)}–${n(b)}`}`; };
    const rkT = (k) => (this._d.rk[k] ? ` · ohne Zähler-Rücksprung um ${fmt(Math.abs(this._d.rk[k]), zDez(c, Math.abs(this._d.rk[k])))} ${unit}` : "");
    const maxOf = (ys) => Math.max(1e-9, ...ys.flatMap((yy) => MONK.map((_, mm) => this._d.m[`${yy}-${mm}`]).filter((v, mm) => v != null && voll(yy, mm))));
    const maxAll = maxOf(years), rgb = rgbOf(c.color) || "67,160,71", preis = nf(c.preis, null);
    if (!this._sel || !/^\d+-\d+$/.test(this._sel)) this._sel = `${y}-${mo}`;
    let g = "";
    for (const yy of years) {
      const mx = c.skala === "jahr" ? maxOf([yy]) : maxAll;
      g += `<div class="y">${yy}</div>`;
      MONK.forEach((mn, mm) => {
        const k = `${yy}-${mm}`, v = this._d.m[k], fut = yy > y || (yy === y && mm > mo), run = yy === y && mm === mo, sel = this._sel === k ? " sel" : "";
        if (fut) { g += `<div class="c fut" title="${mn} ${yy}: noch nicht erreicht"></div>`; return; }
        if (v == null) { g += `<div class="c na${run ? " run" : ""}${sel}" data-k="${k}" tabindex="0" role="button" aria-label="${mn} ${yy}: keine Daten" title="${mn} ${yy}: keine Daten"></div>`; return; }
        const a = (0.15 + 0.85 * Math.min(1, v / mx)).toFixed(2);
        g += `<div class="c${run ? " run" : ""}${lu[k] != null ? " lu" : ""}${sel}" data-k="${k}" tabindex="0" role="button" aria-label="${mn} ${yy}" style="background-color:rgba(${rgb},${a})" title="${mn} ${yy}${run ? " (läuft)" : ""}: ${fmt(v, zDez(c, v))} ${esc(unit)}${preis != null ? ` · ${zEuro(v * preis)}` : ""}${esc(luT(k) + rkT(k))}"></div>`;
      });
    }
    const breite = this._w || this.el.clientWidth || 600, schmal = breite < 420, ch = Math.round(Math.max(14, Math.min(30, (breite - 60) / 12 - 4)));
    g += `<div></div>${MONK.map((mn) => `<div class="m">${schmal ? mn.charAt(0) : mn}</div>`).join("")}`;
    const [sy, sm] = this._sel.split("-").map(Number), sv = this._d.m[this._sel], srun = sy === y && sm === mo;
    const kopf = sv == null ? `<span class="num">– ${esc(unit)}</span><small>${MONK[sm]} ${sy}: keine Daten</small>`
      : `<span class="num">${fmt(sv, zDez(c, sv))} ${esc(unit)}</span><small>${MONK[sm]} ${sy}${srun ? " · läuft" : ""}${preis != null ? ` · ${zEuro(sv * preis)}` : ""}</small>`;
    const zus = sv == null ? "" : `${luT(this._sel)}${rkT(this._sel)}`.slice(3);   /* v1.4.0: eigene Zeile – im Titel ragte der Zusatz auf dem Handy hinaus */
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:calendar-month-outline"></ha-icon>${esc(c.name || "")}<div class="tv">${kopf}</div></div>
      <div class="hm" style="--ch:${ch}px">${g}</div>${hinwZeile(zus && `${MONK[sm]} ${sy} ${zus}`)}
      <div class="sub">Dunkler = höherer Wert${c.skala === "jahr" ? " (Skala je Jahr)" : ""} · schraffiert = laufender Monat · grau = keine Daten${years.some((yy) => MONK.some((_, mm) => lu[`${yy}-${mm}`] != null && this._d.m[`${yy}-${mm}`] != null)) ? " · gestrichelt = enthält auch fehlende Monate davor" : ""} · Monat antippen zeigt den Wert${this._err ? ` · <span class="bad">Aktualisierung fehlgeschlagen – letzter Stand</span>` : ""}</div>`;
  }
}

class KostenMod extends ZaehlerMod {
  static get defaults() { return { entity: "", name: "Kostenüberblick", monate: 12, preis: "", grundpreis: "", vergleich: "vorjahr", mehr_ist_gut: false, unit: "", decimals: "" }; }
  static get css() {
    return ZCSS + `
    .kl { display:flex; flex-direction:column; gap:6px; margin-top:6px; container-type:inline-size; }
    .kr { display:grid; grid-template-columns: 76px minmax(0,150px) minmax(40px,1fr) minmax(110px,auto); gap:10px; align-items:center; padding:8px 10px; border-radius:12px;
      background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); }
    .km { font-weight:700; font-size:15px; white-space:nowrap; } .km small, .kp small, .kv small { display:block; font-size:11px; font-weight:400; opacity:.7; }
    .kp { font-size:13px; font-weight:600; white-space:nowrap; } .kp.mehr { color:#c62828; } .kp.weniger { color:#2e7d32; } .kp.gut.mehr { color:#2e7d32; } .kp.gut.weniger { color:#c62828; }
    .kb { height:8px; border-radius:4px; background: var(--ea-tr,rgba(0,0,0,0.10)); overflow:hidden; }
    .kb i { display:block; height:100%; background: var(--ea-akzent,#000080); opacity:.75; }
    .kb i.run { background-image: repeating-linear-gradient(135deg, rgba(255,255,255,.6) 0 3px, transparent 3px 7px); }
    .kv { text-align:right; font-weight:700; white-space:nowrap; }
    /* v1.3.3: nach der Breite der Card statt des Browserfensters (@media) – in einer schmalen Spalte auf einem breiten Bildschirm
       blieb sonst das breite Raster stehen und Verbrauch und Kosten waren rechts abgeschnitten. Die letzte Spalte waechst mit
       ihrem Inhalt („· 3 Tage ohne Daten“ ragte vorher aus der Zeile). */
    @container (max-width: 520px) { .kr { grid-template-columns: 72px minmax(96px,1fr) auto; } .kb { display:none; } .kp small, .kv small { white-space:normal; } }
    @container (max-width: 310px) { .kr { grid-template-columns: minmax(0,1fr) auto; row-gap:2px; } .kp { grid-column: 1 / -1; grid-row: 2; } }
    @supports not (container-type: inline-size) { @media (max-width: 560px) { .kr { grid-template-columns: 72px 1fr auto; } .kb { display:none; } } }
    `;
  }
  _abruf(c, j) {
    const n = Math.min(36, Math.max(1, Math.round(nf(c.monate, 12)))), zur = c.vergleich === "vormonat" ? 1 : 12;
    return [`${n}|${c.vergleich}`, async (h) => {
      const rows = sauber((await statistik(h, { ids: [c.entity], von: new Date(j.y, j.m - (n - 1) - zur, 1).getTime() - 864e5, raster: "day" }))[c.entity]), tage = {};
      for (const r of rows) { if (r.change == null) continue; const x = zTeile(r.start, h); tage[`${x.y}-${x.m}-${x.d}`] = r.change; }
      return { n, tage };
    }];
  }
  /* Summe eines Monats ueber die Tage 1..bis (bis = null: ganzer Monat); fehl = Tage ohne Statistik */
  _monat(yy, mm, bis) {
    const tage = new Date(yy, mm + 1, 0).getDate(), b = bis == null ? tage : Math.min(bis, tage);
    let s = 0, da = 0, fehl = 0;
    for (let t = 1; t <= b; t++) { const v = this._d.tage[`${yy}-${mm}-${t}`]; if (v == null) fehl++; else { s += v; da++; } }
    return { s: da ? s : null, fehl, tage };
  }
  _draw() {
    if (!this._d) { this._leer(); return; }
    const c = this._config, h = this._hass, jt = zTeile(Date.now(), h), y = jt.y, mo = jt.m, heute = jt.d, unit = zEinheit(h, c);
    const preis = nf(c.preis, null), grund = nf(c.grundpreis, null), vj = c.vergleich !== "vormonat";
    const rows = [];
    for (let i = 0; i < this._d.n; i++) {
      const dt = new Date(y, mo - i, 1), yy = dt.getFullYear(), mm = dt.getMonth(), run = i === 0;
      const ges = this._monat(yy, mm, run ? heute : null);
      const vd = vj ? new Date(yy - 1, mm, 1) : new Date(yy, mm - 1, 1);
      /* laufender Monat: nur volle Tage 1..gestern gegen dieselben Tage des Vergleichsmonats – keine Hochrechnung.
         v1.3.2: ist der Vergleichsmonat kuerzer (31.03. gegen Februar), zaehlen auf beiden Seiten nur die Tage, die es in beiden gibt –
         vorher 30 Tage Maerz gegen 28 Tage Februar (bei gleichem Verbrauch "↑ 7 %") */
      const bis = run ? Math.min(heute - 1, new Date(vd.getFullYear(), vd.getMonth() + 1, 0).getDate()) : null, cur = run ? (bis >= 1 ? this._monat(yy, mm, bis) : null) : ges, cmp = run ? (bis >= 1 ? this._monat(vd.getFullYear(), vd.getMonth(), bis) : null) : this._monat(vd.getFullYear(), vd.getMonth(), null);
      let pct = null, warum = "";
      if (!cur || !cmp) warum = run ? "noch kein voller Tag" : "";
      else if (cmp.s == null) warum = "Vergleich ohne Daten";
      else if (cmp.fehl || cur.fehl) warum = "Vergleich unvollständig";
      else if (cmp.s > 0) pct = ((cur.s - cmp.s) / cmp.s) * 100;
      const anteil = run ? (heute - 1 + (jt.h * 60 + jt.mi) / 1440) / ges.tage : 1;
      const kosten = ges.s == null || preis == null ? null : ges.s * preis + (grund != null ? grund * anteil : 0);
      rows.push({ yy, mm, run, bis, gek: run && bis < heute - 1, v: ges.s, fehl: run ? Math.max(0, ges.fehl - (this._d.tage[`${yy}-${mm}-${heute}`] == null ? 1 : 0)) : ges.fehl, pct, warum, kosten, vd });
    }
    const mx = Math.max(1e-9, ...rows.filter((r) => r.v != null).map((r) => r.v));
    const lbl = (yy, mm) => `${MONK[mm]}. ${String(yy).slice(2)}`;
    const html = rows.map((r) => {
      const pc = r.pct == null ? `<div class="kp">–<small>${esc(r.warum || "kein Vergleich")}</small></div>`
        : `<div class="kp ${Math.abs(r.pct) < 0.5 ? "" : r.pct > 0 ? "mehr" : "weniger"}${c.mehr_ist_gut ? " gut" : ""}">${Math.abs(r.pct) < 0.5 ? "±" : r.pct > 0 ? "↑ " : "↓ "}${fmt(Math.abs(r.pct), 0)} %<small>vs. ${lbl(r.vd.getFullYear(), r.vd.getMonth())}${r.run ? (r.gek ? ` (Tag 1–${r.bis})` : " (bis gestern)") : ""}</small></div>`;
      const bar = r.v == null ? `<div class="kb"></div>` : `<div class="kb"><i class="${r.run ? "run" : ""}" style="width:${Math.min(100, (r.v / mx) * 100).toFixed(1)}%"></i></div>`;
      const val = r.v == null ? `<div class="kv">keine Daten</div>` : `<div class="kv num">${fmt(r.v, zDez(c, r.v))} ${esc(unit)}<small>${preis != null ? zEuro(r.kosten) : ""}${r.fehl ? ` <span class="bad">· ${r.fehl} Tag${r.fehl > 1 ? "e" : ""} ohne Daten</span>` : ""}</small></div>`;
      return `<div class="kr"><div class="km">${lbl(r.yy, r.mm)}${r.run ? "<small>läuft</small>" : ""}</div>${pc}${bar}${val}</div>`;
    }).join("");
    const fuss = [preis != null ? `${fmt(preis, 4)} €/${esc(unit || "Einheit")}` : "ohne Preis – Kosten im Editor eintragen", grund != null ? `Grundpreis ${zEuro(grund)}/Monat (laufender Monat anteilig)` : "",
      `Vergleich mit ${vj ? "Vorjahresmonat" : "Vormonat"}`].filter(Boolean).join(" · ");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:cash-multiple"></ha-icon>${esc(c.name || "")}</div><div class="kl">${html}</div>
      <div class="sub">${fuss}${this._err ? ` · <span class="bad">Aktualisierung fehlgeschlagen – letzter Stand</span>` : ""}</div>`;
  }
}
/* v1.2.1 (Paket 1.1): Fenster fuer Attribut-Kacheln des Kerns (REG.util.attrFenster) */
const AP_CSS = `
  .ap { position:fixed; inset:0; z-index:20; background:rgba(0,0,0,.3); display:flex; align-items:center; justify-content:center; }
  .apb { background:var(--card-background-color,#fff); color:var(--primary-text-color,#000); border-radius:14px; padding:14px 16px; width:min(92vw,420px); box-shadow:0 8px 30px rgba(0,0,0,.3); }
  .aph { display:flex; justify-content:space-between; font-size:16px; } .aph span, .apf span { cursor:pointer; } .aps { font-size:12px; opacity:.7; margin:2px 0 8px; }
  .apv { font-size:24px; font-weight:700; word-break:break-word; margin-bottom:8px; } .apl { display:flex; justify-content:space-between; font-size:11px; opacity:.7; }
  .apr { display:flex; justify-content:space-between; gap:12px; font-size:13px; padding:2px 0; } .apf { text-align:right; margin-top:10px; font-size:13px; color:var(--primary-color,#03a9f4); }
`;
/* v1.2.1: Fenster fuer Attribut-Kacheln – das Detailfenster von HA zeigt nur den Zustand der Entitaet, nicht das Attribut.
   Zeigt Wert und Verlauf der letzten 7 Tage (Zahl: Stufenlinie, sonst letzte Aenderungen); Luecken bleiben Luecken. */
async function attrFenster(card, id, a, name, anzeige) {
  const h = card._hass, sr = card.shadowRoot; if (!h || !sr) return;
  sr.querySelectorAll(".ap").forEach((x) => x.remove());
  if (!sr.querySelector("style.apcss")) { const st = document.createElement("style"); st.className = "apcss"; st.textContent = AP_CSS; sr.appendChild(st); }
  const s = h.states[id], txt = (v) => (v == null ? "–" : esc(typeof v === "object" ? JSON.stringify(v) : String(v))), v0 = s ? s.attributes[a] : null;
  const d = document.createElement("div"); d.className = "ap";
  d.innerHTML = `<div class="apb"><div class="aph"><b>${esc(name || a)}</b><span data-x="1" tabindex="0" role="button" aria-label="Schließen">✕</span></div><div class="aps">${esc((s && s.attributes.friendly_name) || id)} · Attribut „${esc(a)}“</div>
    <div class="apv num">${anzeige ? esc(anzeige) : txt(v0)}</div><div class="apg"><div class="ld">Lade Verlauf…</div></div><div class="apf"><span data-m="1" tabindex="0" role="button">Entität öffnen</span></div></div>`;
  d.addEventListener("click", (ev) => { ev.stopPropagation(); const p = ev.composedPath(), hat = (k) => p.some((x) => x && x.dataset && x.dataset[k]);
    if (p[0] === d || hat("x")) d.remove();
    else if (hat("m")) { d.remove(); mehrInfo(card, id); } });
  sr.appendChild(d);
  try { d.querySelector("[data-x]").focus(); } catch (e) { /* egal */ }
  const g = d.querySelector(".apg");
  try {
    const t1 = Date.now(), t0 = t1 - 7 * 864e5;
    const r = await h.callWS({ type: "history/history_during_period", start_time: new Date(t0).toISOString(), end_time: new Date(t1).toISOString(), entity_ids: [id], minimal_response: false, no_attributes: false, significant_changes_only: false });
    const pts = []; let vor;
    for (const p of (r && r[id]) || []) {
      const t = p.lu != null ? p.lu * 1000 : Date.parse(p.last_updated || p.last_changed), at = p.a || p.attributes, x = at ? at[a] : undefined, k = x === undefined ? "\u0000" : JSON.stringify(x);
      if (k === vor) continue; vor = k; pts.push({ t, x, v: x == null ? null : parseFloat(x) });
    }
    /* v1.2.2: Min/Max ohne Spread (130.000 Werte sprengten den Aufrufstapel); zum Zeichnen je Pixelspalte erster, kleinster, groesster, letzter Punkt */
    let nz = 0, nx = 0, lo = Infinity, hi = -Infinity;
    for (const q of pts) { if (q.x != null) nx++; if (q.v != null && !isNaN(q.v)) { nz++; if (q.v < lo) lo = q.v; if (q.v > hi) hi = q.v; } }
    if (nz >= 2 && nz === nx) {
      const W = 300, H = 70, sp = hi - lo || 1;
      if (pts.length > 1200) {
        const red = [], bins = new Map();
        for (const q of pts) { const b = Math.floor(((q.t - t0) / (t1 - t0)) * W); let e = bins.get(b); if (!e) { e = []; bins.set(b, e); } e.push(q); }
        for (const e of bins.values()) {
          if (e.length <= 4 || e.some((q) => q.v == null || isNaN(q.v))) { for (const q of e) red.push(q); continue; }
          let mn = e[0], mx = e[0]; for (const q of e) { if (q.v < mn.v) mn = q; if (q.v > mx.v) mx = q; }
          for (const q of [...new Set([e[0], mn, mx, e[e.length - 1]])].sort((p, q2) => p.t - q2.t)) red.push(q);
        }
        pts.length = 0; for (const q of red) pts.push(q);
      }
      const X = (t) => (((Math.max(t, t0) - t0) / (t1 - t0)) * W).toFixed(1), Y = (v) => (H - 4 - ((v - lo) / sp) * (H - 8)).toFixed(1);
      let path = "", an = false;
      pts.forEach((q, i) => { const tn = i + 1 < pts.length ? pts[i + 1].t : t1; if (q.v == null || isNaN(q.v)) { an = false; return; } path += `${an ? "L" : "M"}${X(q.t)},${Y(q.v)}L${X(tn)},${Y(q.v)}`; an = true; });
      g.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:${H}px"><path d="${path}" fill="none" stroke="var(--ea-akzent,#000080)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
        <div class="apl"><span>7 Tage · min ${fmt(lo)}</span><span>max ${fmt(hi)}</span></div>`;
    } else {
      g.innerHTML = pts.length > 1 ? `<div class="apl" style="display:block">Änderungen in 7 Tagen:</div>${pts.slice(-6).reverse().map((q) => `<div class="apr"><span>${tagZeit(q.t)}</span><b>${q.x === undefined ? "nicht verfügbar" : txt(q.x)}</b></div>`).join("")}`
        : `<div class="apl" style="display:block">${pts.length && nx ? "In den letzten 7 Tagen unverändert." : "Kein Verlauf: Home Assistant hat dieses Attribut in den letzten 7 Tagen nicht aufgezeichnet."}</div>`;   /* v1.5.2: „unverändert“ nur, wenn es aufgezeichnet ist */
    }
  } catch (e) { g.innerHTML = `<div class="err">Verlauf nicht abrufbar: ${esc(e.message || e)}</div>`; }
}

REG.util.attrFenster = attrFenster;
const ZAEHLER_E = { entity: { filter: [{ domain: "sensor", device_class: ["energy", "gas", "water"] }, { domain: "sensor" }] } };
REG.melde("verbrauch-heatmap", HeatMod, { label: "Zähler: Verbrauchs-Heatmap (Jahre × Monate)", group: "Zähler & Kosten", groupIcon: "mdi:counter",
  fields: [fld("name", "Titel", TXT), fld("entity", "Zähler (Zählerstand mit Langzeitstatistik)", ZAEHLER_E), fld("jahre", "Jahre anzeigen", NUM(1, 40)),
    fld("alle_jahre", "Alle verfügbaren Jahre (statt Anzahl oben)", BOOL), fld("color", "Farbe (leer = grün)", COLOR),
    fld("skala", "Farbskala", SEL([["gesamt", "gemeinsam über alle Jahre"], ["jahr", "je Jahr"]])), fld("preis", "Preis je Einheit in € (optional, zeigt Kosten)", ANY),
    fld("unit", "Einheit (leer = vom Zähler)", TXT), fld("decimals", "Nachkommastellen (leer = automatisch)", NUM(0, 4))],
  blank: () => ({ type: "verbrauch-heatmap", entity: "", jahre: 4 }) });
REG.melde("kosten-ueberblick", KostenMod, { label: "Zähler: Kostenüberblick je Monat", group: "Zähler & Kosten", groupIcon: "mdi:counter",
  fields: [fld("name", "Titel", TXT), fld("entity", "Zähler (Zählerstand mit Langzeitstatistik)", ZAEHLER_E), fld("monate", "Monate anzeigen", NUM(1, 36)),
    fld("preis", "Arbeitspreis je Einheit in €", ANY), fld("grundpreis", "Grundpreis je Monat in € (optional)", ANY),
    fld("vergleich", "Vergleich", SEL([["vorjahr", "mit Vorjahresmonat"], ["vormonat", "mit Vormonat"]])), fld("mehr_ist_gut", "Mehr ist gut (z. B. Einspeisung: ↑ grün)", BOOL),
    fld("unit", "Einheit (leer = vom Zähler)", TXT), fld("decimals", "Nachkommastellen (leer = automatisch)", NUM(0, 4))],
  blank: () => ({ type: "kosten-ueberblick", entity: "", monate: 12, vergleich: "vorjahr" }) });
});

/* ===== energie-atlas-energie ===== */
/* energie-atlas-energie – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, num, pw, kwh, fW, ztext, fmtN, fmtW, fmtKwh, qIcon, isSet, anySet, statistik, historie, sauber, monatswerte, kalender, MON, dbVerbrauch, dbHinweis, spannen, hinwZeile, FARBE, kreisDeckkraft, flussLinie, speicher, RUHE_W, schnitt } = REG.util;
const C = FARBE;

const CSS = stil("grund", "werte") + `
  .ent { cursor:pointer; }
`;

class Base extends REG.util.GlassBase {
  static get baseCss() { return CSS; }
  _width() { return Math.max(300, Math.min(1600, this._w || this.el.clientWidth || 600)); }
}

/* ===================== energie-hero: Live-Energiefluss ===================== */
class Hero extends Base {
  static get defaults() {
    return {
      show_rest: true,
      solar: "",
      grid: "",
      battery: "",
      battery_soc: "",
      home: "",
      status: "",
      pv_today: "",
      home_today: "",
      import_today: "",
      export_today: "",
      autarky: "",
      selfuse: "",
    };
  }
  static get throttle() { return 1500; }
  static get css() {
    return stil("fluss", "kennzahl", "kennzahl_eng") + `
    .hero { grid-template-columns: 1.55fr 1fr; }
    .flow { height: 340px; }
    .compact .flow { height: 290px; }
    .node { --s:74px; gap:2px; cursor:pointer; }
    .compact .node { --s:60px; }
    .circ ha-icon { --mdc-icon-size: 30px; }
    .compact .circ ha-icon { --mdc-icon-size: 24px; }
    .node.home { --s:86px; }
    .compact .node.home { --s:68px; }
    .soc { position:absolute; inset:-7px; border-radius:50%;
      background: conic-gradient(var(--c) calc(var(--p) * 1%), var(--ea-tr,rgba(0,0,0,0.08)) 0);
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
              mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); }
    .nv { font-size:16px; }
    .compact .nv { font-size:14px; }
    .nl { font-size:12px; }
    .status { padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .status .st { font-size:18px; font-weight:700; }
    .status .sw { font-size:15px; font-weight:600; opacity:.85; }
    .ring::after { background: rgba(var(--ea-krgb,255,255,255),var(--ea-kreis,0.75)); }
    .kv { font-size:18px; font-weight:700; }
    /* v1.3.5: schmale Kennzahlen (Tablet hochkant): Zahl und Einheit bleiben in einer Zeile */
    @container (max-width: 320px) { .kpi { padding:8px; gap:7px; } .kpi .kv { font-size:15px; } .kpi .ring { width:34px; height:34px; } .kpi .ring::after { width:26px; height:26px; } .kpi .ring ha-icon { --mdc-icon-size:16px; } }
    .kl { font-size:12px; opacity:.75; }
    .netrow { padding:10px 12px; display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
    .netrow > div { display:flex; flex-direction:column; }
    .bal { height:8px; border-radius:4px; overflow:hidden; display:flex; margin-top:6px; background:var(--ea-tr,rgba(0,0,0,0.08)); }
    .bal i { display:block; height:100%; }
    
    `;
  }
  _build() {
    const c = this._config;
    kreisDeckkraft(this.box, c.kreis_deckkraft);
    const P = { solar: [50, 14], grid: [12, 48], batt: [88, 48], home: [50, 74] };
    const path = (a, b, cx, cy) => `M ${a[0]} ${a[1]} Q ${cx} ${cy} ${b[0]} ${b[1]}`;
    const lines = {
      s2h: path(P.solar, P.home, 50, 50), s2g: path(P.solar, P.grid, 12, 14), s2b: path(P.solar, P.batt, 88, 14),
      g2h: path(P.grid, P.home, 12, 74), b2h: path(P.batt, P.home, 88, 74), g2b: path(P.grid, P.batt, 50, 36),
    };
    const lc = { s2h: C.solar, s2g: C.export, s2b: C.batt, g2h: C.import, b2h: C.batt, g2b: C.import };
    const node = (k, ent, icon, label, color, extra = "") => `
      <div class="node ${k}" data-entity="${esc(ent)}" style="left:${P[k][0]}%;top:${P[k][1]}%;--c:${color}">
        <div class="circ">${extra}<ha-icon icon="${icon}" id="i-${k}"></ha-icon></div>
        <div class="nv num" id="v-${k}">–</div>
        <div class="nl" id="l-${k}">${label}</div>
      </div>`;
    const kpi = (ent, ring, icon, id, label) => `<div class="inner kpi ent" data-entity="${esc(ent)}">${ring}<div><div class="kv num" id="${id}">–</div><div class="kl">${label}</div></div></div>`;
    const sOn = isSet(c.solar), bOn = isSet(c.battery), gOn = isSet(c.grid), hOn = isSet(c.home), iOn = isSet(c.import_today), xOn = isSet(c.export_today);
    const show = { s2h: sOn && hOn, s2g: sOn && gOn, s2b: sOn && bOn, g2h: gOn && hOn, b2h: bOn && hOn, g2b: gOn && bOn };
    const kp = [
      isSet(c.autarky) ? kpi(c.autarky, `<div class="ring" id="r-aut" style="--c:${C.export};--p:0"><ha-icon icon="mdi:shield-home"></ha-icon></div>`, "", "k-aut", "Autarkie heute") : "",
      isSet(c.selfuse) ? kpi(c.selfuse, `<div class="ring" id="r-eig" style="--c:${C.solar};--p:0"><ha-icon icon="mdi:recycle"></ha-icon></div>`, "", "k-eig", "Eigenverbrauch") : "",
      isSet(c.pv_today) ? kpi(c.pv_today, `<div class="ring" style="--c:${C.solar};--p:100"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></div>`, "", "k-pv", "PV heute") : "",
      isSet(c.home_today) ? kpi(c.home_today, `<div class="ring" style="--c:${C.home};--p:100"><ha-icon icon="mdi:home-lightning-bolt-outline"></ha-icon></div>`, "", "k-home", "Haus heute") : "",
    ].join("");
    this.box.innerHTML = `
      <div class="hero">
        <div class="flow">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            ${Object.entries(lines).filter(([k]) => show[k]).map(([k, d]) => `<path class="ln" id="p-${k}" d="${d}" stroke="${lc[k]}"/>`).join("")}
          </svg>
          ${sOn ? node("solar", c.solar, "mdi:solar-power-variant", "Solar", C.solar) : ""}
          ${gOn ? node("grid", c.grid, "mdi:transmission-tower", "Netz", C.import) : ""}
          ${bOn ? node("batt", c.battery, "mdi:home-battery", "Speicher", C.batt, isSet(c.battery_soc) ? '<div class="soc" id="soc"></div>' : "") : ""}
          ${hOn ? node("home", c.home, "mdi:home-lightning-bolt", "Haus", "var(--ea-akzent,#000080)") : ""}
        </div>
        <div class="side">
          ${isSet(c.status) ? `<div class="inner status ent" data-entity="${esc(c.status)}"><span class="st" id="st">–</span><span class="sw num" id="sw"></span></div>` : ""}
          ${kp ? `<div class="kpis">${kp}</div>` : ""}
          ${iOn || xOn ? `<div class="inner netrow">
            ${iOn ? `<div class="ent" data-entity="${esc(c.import_today)}"><span class="kl">Bezug heute</span><span class="kv num" id="k-imp" style="color:${C.import}">–</span></div>` : "<div></div>"}
            ${xOn ? `<div class="ent" data-entity="${esc(c.export_today)}" style="text-align:right;align-items:flex-end"><span class="kl">Einspeisung heute</span><span class="kv num" id="k-exp" style="color:${C.export}">–</span></div>` : "<div></div>"}
            ${iOn && xOn ? `<div class="bal" style="grid-column:1/3"><i id="b-imp" style="background:${C.import}"></i><i id="b-exp" style="background:${C.export};margin-left:auto"></i></div>` : ""}
          </div>` : ""}
          ${c.show_rest === false || !gOn || !hOn ? "" : `<div class="inner status" title="Solar + Netz − Speicher − Haus. Positiv = Wandler- und Eigenverluste der Wechselrichter und Speicher."><span class="kl">Rest / Wandlerverluste</span><span class="sw num" id="rest">–</span></div>`}
        </div>
      </div>`;
    this._dirty = false;
  }
  update() {
    if (this._dirty || !this.shadowRoot.querySelector(".hero")) { this._build(); REG.util.guardText(this.box); }
    const h = this._hass, c = this._config, $ = (id) => this.shadowRoot.getElementById(id);
    const pvR = pw(h, c.solar), gridR = pw(h, c.grid), battR = pw(h, c.battery), homeR = pw(h, c.home), soc = num(h, c.battery_soc);
    const pv = pvR == null ? 0 : Math.max(0, Math.abs(pvR)), grid = gridR || 0, batt = battR || 0;
    const exp = Math.max(0, -grid), imp = Math.max(0, grid), chg = Math.max(0, batt), dis = Math.max(0, -batt);
    const s2g = Math.min(pv, exp), s2b = Math.min(pv - s2g, chg), s2h = Math.max(0, pv - s2g - s2b);
    const g2b = Math.min(imp, Math.max(0, chg - s2b));   // Akku laedt mehr, als Solar liefert -> Rest kommt aus dem Netz
    const flows = { s2h, s2g, s2b, g2h: Math.max(0, imp - g2b), g2b, b2h: dis };
    for (const [k, w] of Object.entries(flows)) {
      const p = $(`p-${k}`);
      if (!p) continue;
      const hide = (k === "g2b" && w <= RUHE_W) || (k.startsWith("s2") && pv <= RUHE_W);
      if (p.style.display !== (hide ? "none" : "")) p.style.display = hide ? "none" : "";
      flussLinie(p, w);
    }
    const tx = (id, t) => { const e = $(id); if (e) e.textContent = t; };
    const sp = (id, k, v) => { const e = $(id); if (e) e.style.setProperty(k, v); };
    tx("v-solar", pvR == null ? "–" : fmtW(pv));
    tx("v-home", homeR == null ? "–" : fmtW(Math.max(0, homeR)));
    tx("v-grid", fmtW(gridR));
    tx("l-grid", gridR == null ? "Netz" : grid < -RUHE_W ? "Einspeisung" : grid > RUHE_W ? "Bezug" : "Netz");
    const gN = this.shadowRoot.querySelector(".node.grid");
    if (gN) gN.style.setProperty("--c", grid < -RUHE_W ? C.export : grid > RUHE_W ? C.import : "var(--ea-akzent,#000080)");   // ~0 W: neutral
    tx("v-batt", fmtW(battR));
    tx("l-batt", `${speicher.text(battR, "Speicher").replace("Ruhe", "Speicher")}${isSet(c.battery_soc) ? " · " + fmtN(soc, 0) + " %" : ""}`);
    sp("soc", "--p", soc == null ? 0 : soc);
    const ib = $("i-batt");
    if (ib) ib.setAttribute("icon", speicher.icon(soc));

    const stE = $("st");
    if (stE) {
      const t = ztext(h, c.status), akku = /Batterie|Akku|Speicher/i.test(t);
      stE.textContent = t;
      stE.style.color = akku || /Einspeis|Solar/i.test(t) ? "#1b6b1b" : /Netz/i.test(t) ? "#0077aa" : "var(--ea-text,#555)";
      /* v1.4.0: ohne einen einzigen Messwert "–" statt "0 W" */
      tx("sw", pvR == null && (akku ? battR : gridR) == null ? "–" : fmtW(akku ? dis || pv : pv || imp));
    }

    const aut = num(h, c.autarky), eig = num(h, c.selfuse);
    tx("k-aut", aut == null ? "–" : fmtN(aut, 0) + " %");
    sp("r-aut", "--p", aut || 0);
    tx("k-eig", eig == null ? "–" : fmtN(eig, 0) + " %");
    sp("r-eig", "--p", eig || 0);
    const kWh = (x) => (x == null ? "–" : fmtKwh(x) + " kWh");
    tx("k-pv", kWh(kwh(h, c.pv_today)));
    tx("k-home", kWh(kwh(h, c.home_today)));
    const it = kwh(h, c.import_today), et = kwh(h, c.export_today);
    tx("k-imp", kWh(it));
    tx("k-exp", kWh(et));
    const rEl = $("rest");
    if (rEl) {
      /* Solar/Speicher nicht eingetragen = 0; eingetragen ohne Wert = kein Rest */
      const ok = (!isSet(c.solar) || pvR != null) && gridR != null && (!isSet(c.battery) || battR != null) && homeR != null;
      const rest = ok ? pv + gridR - batt - homeR : null;
      rEl.textContent = rest == null ? "–" : fmtW(rest, true).replace("+", "") + (homeR > 50 && rest != null ? ` · ${fmtN((rest / Math.max(1, pv + imp + dis)) * 100, 0)} %` : "");
    }
    const bi = $("b-imp"), be = $("b-exp");
    if (bi && be) {
      const ok = it != null && et != null, tot = ok ? it + et || 1 : 1;   /* eine Seite fehlt: kein Verhaeltnis zeigen */
      bi.style.width = (ok ? (it / tot) * 100 : 0).toFixed(1) + "%";
      be.style.width = (ok ? (et / tot) * 100 : 0).toFixed(1) + "%";
    }
  }
}

/* ===================== energie-trend: Verlauf ===================== */
class Trend extends Base {
  static get grenzen() { return { hours: [1, 744, 24], bucket_min: [1, 240, 5] }; }
  static get defaults() {
    return {
      hours: 24,
      bucket_min: 5,
      series: [
        { entity: "", name: "Solar", color: C.solar, abs: true },
        { entity: "", name: "Haus", color: C.home },
        { entity: "", name: "Netz", color: C.import, signed: true },
        { entity: "", name: "Speicher", color: C.batt, signed: true },
      ],
    };
  }
  static get throttle() { return 30000; }
  static get css() {
    return stil("diagramm", "legende") + `
    svg { display:block; }
    .tip { background:rgba(var(--ea-krgb,255,255,255),0.85); z-index:auto; } .legend i { height:4px; }
    `;
  }
  async _holen() {
    const c = this._config, ser = (c.series || []).filter((s) => s && isSet(s.entity));
    const hours = Number(c.hours) || 24, bmin = Number(c.bucket_min) || 5;
    const end = new Date(), start = new Date(end.getTime() - hours * 3600e3);
    const ids = [...new Set(ser.map((s) => s.entity))], fk = (id) => fW(this._hass, id);
    /* 5-Min-Statistik (Mittelwert) statt aller Rohwerte; fehlt eine Statistik, greift die Historie wie bisher */
    let st = {};
    try { st = await statistik(this._hass, { ids, von: start, bis: end, raster: "5minute", typen: ["mean"], einheiten: { power: "W" } }); } catch (e) { st = {}; }
    const hasSt = (id) => !!(st[id] && st[id].some((r) => r.mean != null));
    let tail = start.getTime();
    for (const id of ids) if (hasSt(id)) { const r = st[id]; tail = Math.max(tail, r[r.length - 1].end); }
    /* Sensoren ohne Statistik: ganzer Zeitraum; mit Statistik: nur die noch nicht verdichteten letzten Minuten */
    const [rMiss, rTail] = await Promise.all([historie(this._hass, ids.filter((id) => !hasSt(id)), start, end, fk), historie(this._hass, ids.filter(hasSt), Math.min(tail, end.getTime() - 60e3), end, fk)]);
    const res = { ...rTail, ...rMiss };
    const bms = bmin * 60e3, t0 = Math.floor(start.getTime() / bms) * bms, n = Math.ceil((end.getTime() - t0) / bms);
    this._ser = ser;
    this._times = Array.from({ length: n }, (_, i) => t0 + i * bms);
    /* Ausfall = null, bis wieder ein gueltiger Wert kommt (Luecke statt Weiterzeichnen) */
    this._data = ser.map((s) => {
      const raw = res[s.entity] || [];
      const out = new Array(n).fill(null);
      let j = 0, last = null;
      for (let i = 0; i < n; i++) {
        const a = this._times[i], b = a + bms;
        let sum = 0, cnt = 0;
        while (j < raw.length && raw[j].t < b) {
          const v = raw[j].v;
          if (raw[j].t >= a && v != null) { sum += v; cnt++; }
          last = v;
          j++;
        }
        let v = cnt ? sum / cnt : last;
        if (v != null && s.abs) v = Math.abs(v);
        out[i] = v;
      }
      if (hasSt(s.entity)) {
        /* Statistik-Abschnitte ueberschreiben; Abschnitte ohne Statistik vor dem Ende bleiben Luecken */
        const tb = Math.floor(tail / bms), sm = new Array(n).fill(0), ct = new Array(n).fill(0);
        /* v1.3.4: ist das Raster feiner als die 5-min-Statistik, gilt der Mittelwert fuer alle Felder seines Abschnitts (vorher nur fuer eines: lauter Einzelpunkte, keine Linie) */
        for (const r of st[s.entity]) { if (r.mean == null) continue; const k0 = Math.floor((r.start - t0) / bms), k1 = bms < 300e3 ? Math.ceil((r.end - t0) / bms) : k0 + 1; for (let k = Math.max(0, k0); k < Math.min(n, k1); k++) { sm[k] += r.mean; ct[k]++; } }
        for (let i = 0; i < n; i++) {
          if (this._times[i] >= tb * bms && out[i] != null && !ct[i]) continue;
          let v = ct[i] ? sm[i] / ct[i] : null;
          if (v != null && s.abs) v = Math.abs(v);
          out[i] = v;
        }
      }
      return out;
    });
  }
  update(force) { if (this._alt(5 * 60e3)) this._load(() => this._holen()); else if (force) this._draw(); }
  _draw() {
    if (this._leer(this.box, this._data)) return;
    const c = this._config, ser = this._ser, compact = this._compact();
    /* v1.2.0: Legende klickbar – ausgeblendete Linien zaehlen nicht zur Skala */
    const L = REG.util.leg; L.init(this, c, ser.map((s) => s.name || s.entity), ser.map((s) => s.hidden)); const vis = (si) => !L.aus(this, si);
    const F = dia.rahmen(this._width(), compact ? 200 : 230, 40, 6, 8, 22), n = this._times.length;
    let mx = 500, mn = 0; this._data.forEach((a, si) => { if (vis(si)) for (const v of a) if (v != null) { if (v > mx) mx = v; if (v < mn) mn = v; } });
    const unit = REG.util.stufe(mx - mn > 6000 ? 2000 : mx - mn > 2500 ? 1000 : 500, mx - mn);
    mx = Math.ceil(mx / unit) * unit; mn = Math.floor(mn / unit) * unit;
    const X = (i) => F.pL + (i / Math.max(1, n - 1)) * F.pw, Y = (v) => F.pT + ((mx - v) / (mx - mn)) * F.ph;
    const tA = this._times[0], tE = this._times[n - 1], bmsA = n > 1 ? this._times[1] - tA : 1;
    let g = dia.gitter(F, REG.util.achse(mn, mx + 1, unit), Y, (v) => dia.k(v)) + dia.zeiten(F, tA, bmsA, n, X, compact ? 6 : 3);
    /* Zeitpunkte, an denen keine einzige Serie einen Wert hat, leicht grau hinterlegen */
    for (let i = 0; i < n; i++) if (this._data.every((a, si) => !vis(si) || a[i] == null)) g += dia.luecke(F, i ? (X(i - 1) + X(i)) / 2 : X(0), i < n - 1 ? (X(i) + X(i + 1)) / 2 : X(i));
    let gaps = 0;
    this._data.forEach((arr, si) => {
      if (!vis(si)) return;
      const col = REG.util.farbe(ser[si].color, si), line = dia.linie(arr, X, Y); if (!line) return;
      gaps += dia.abschnitte(n, (i) => arr[i] != null).filter(([, e]) => e < n - 1).length;
      g += `<path d="${dia.flaeche(arr, X, Y, Y(0))}" fill="${col}" fill-opacity="${si === 0 ? 0.18 : 0.07}" stroke="none"/><path d="${line}" fill="none" stroke="${col}" stroke-width="${si === 0 ? 2.2 : 1.6}" stroke-linejoin="round"/>`;
    });
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-bell-curve-cumulative"></ha-icon>Verlauf ${fmtN(Number(c.hours) || 24)} h</div>
      ${dia.bild(F, g)}
      ${dia.legende(ser.map((s, si) => ({ name: esc(s.name || s.entity), farbe: REG.util.farbe(s.color, si), attr: L.attr(this, si, ` class="ent" data-entity="${esc(s.entity)}"`) })))}
      <div class="sub">Netz: + Bezug / − Einspeisung · Speicher: + laden / − entladen · ${fmtN(Number(c.bucket_min) || 5)}-Min-Mittel${gaps ? " · Lücken = keine Daten" : ""}</div>`;
    if (this.box.__same) return;   /* unveraendert: Listener haengen schon */
    dia.zeiger(this.box, F, n, X, (i) => `<b>${REG.util.zeitTip(this._times[i], tE - tA)}</b>` +
      ser.map((s, si) => (vis(si) ? `<div><i style="background:${REG.util.farbe(s.color, si)}"></i>${esc(s.name || s.entity)}: ${fmtW((this._data[si] || [])[i], !!s.signed)}</div>` : "")).join(""), { rechts: true });
  }
}

/* ===================== energie-kwh: kWh-Zeitraeume ===================== */
class Kwh extends Base {
  static get defaults() {
    return {
      ranges: ["today", "last:7d", "last:14d", "month"],
      rows: [
        { name: "Solar", icon: "mdi:white-balance-sunny", color: C.solar,
          e: ["", "", "", ""] },
        { name: "Bezug 1.8.0", icon: "mdi:transmission-tower-import", color: C.import,
          e: ["", "", "", ""] },
        { name: "Einspeisung 2.8.0", icon: "mdi:transmission-tower-export", color: C.export,
          e: ["", "", "", ""] },
      ],
      cols: ["Heute", "7 Tage", "14 Tage", "Monat"],
    };
  }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .grid { display:grid; gap:8px; }
    .r { padding:10px 12px; }
    .rh { display:flex; align-items:center; gap:8px; font-size:14px; font-weight:600; margin-bottom:6px; }
    .rh ha-icon { --mdc-icon-size:18px; color: var(--c); }
    .cells { display:grid; grid-template-columns: repeat(4, 1fr); gap:6px; }
    .cell { display:flex; flex-direction:column; gap:3px; min-width:0; }
    .cv { font-size:20px; font-weight:700; }
    .compact .cv { font-size:16px; }
    .cl { font-size:12px; opacity:.7; }
    .mb { height:4px; border-radius:2px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; }
    .mb i { display:block; height:100%; background: var(--c); border-radius:2px; }
    .sub.w { color:#a11a1a; opacity:.9; }
    .rh .qs { margin-left:auto; display:inline-flex; gap:5px; } .rh .qi { display:inline-flex; opacity:.55; cursor:help; } .rh .qi ha-icon { --mdc-icon-size:15px; color:var(--ea-schrift); }
    .rh .qi.w { opacity:.95; } .rh .qi.w ha-icon { color:#a11a1a; }
    `;
  }
  /* Extern: Verbrauch = Zaehlerstand am Ende - Zaehlerstand am Beginn, beides vom DB-Server; sonst HA-Statistik (gemeinsam im Kern) */
  async _fetchExt() {
    this._xLoading = true;
    const c = this._config, sp = spannen(c.ranges || []);
    const erst = !this._ext, vorab = (i) => (x) => { if (erst) { this._ext = this._ext || []; this._ext[i] = x; this._gleich(); } };
    try { this._ext = await Promise.all((c.rows || []).map((r, i) => (r && r.quelle === "extern" ? dbVerbrauch(this._hass, this._ds, r.zaehler, sp, null, vorab(i)) : null))); }
    finally { this._xAt = Date.now(); this._xLoading = false; if (this._hass && this.el.isConnected) this._update(true); }
  }
  update() {
    const h = this._hass, c = this._config, cols = c.cols || [], X = this._ext || [], anyExt = (c.rows || []).some((r) => r && r.quelle === "extern");
    if ((c.rows || []).some((r) => r && r.quelle === "extern") && !this._xLoading && (!this._xAt || Date.now() - this._xAt > 5 * 60e3)) this._fetchExt();
    const rows = (c.rows || []).map((r, ri) => {
      if (!r || (r.quelle !== "extern" && !anySet(r.e || []))) return "";   /* Zeile ohne Entitaeten und nicht extern: ausblenden */
      const eOn = (r.e || []).map(isSet);
      let v = (r.e || []).map((id) => kwh(h, id)), ents = (r.e || []).slice(), nt = anyExt ? [{ k: "ha", t: `${r.name}: intern (Home Assistant)` }] : [];
      if (r.quelle === "extern") {
        const x = X[ri]; nt = dbHinweis(r.name, x);
        if (!x) v = v.map(() => null);
        else if (x.st !== "nozaehler") { v = Array.isArray(x.v) ? x.v : (c.ranges || []).map(() => null); ents = v.map(() => r.zaehler); }
      }
      const mx = Math.max(0.001, ...v.filter((x) => x != null));
      return `<div class="inner r" style="--c:${esc(r.color || "#666")}">
        <div class="rh"><ha-icon icon="${esc(r.icon || "mdi:flash")}"></ha-icon>${esc(r.name)}${nt.length ? `<span class="qs">${nt.map((n) => qIcon(n.k, n.t)).join("")}</span>` : ""}</div>
        <div class="cells">${v.map((x, i) => r.quelle !== "extern" && !eOn[i] ? `<div class="cell"></div>` : `<div class="cell ent" data-entity="${esc(ents[i])}"><span class="cl">${esc(cols[i] ?? "")}</span>
          <span class="cv num">${fmtKwh(x)}</span><div class="mb"><i style="width:${Math.max(0, Math.min(100, ((x || 0) / mx) * 100)).toFixed(0)}%"></i></div></div>`).join("")}</div>
      </div>`;
    }).join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:sigma"></ha-icon>Energie in kWh</div><div class="grid">${rows}</div>`;
  }
}

/* ===================== energie-wr: Wechselrichter + Zaehlerstaende ===================== */
class Wr extends Base {
  static get grenzen() { return { meter_decimals: [0, 6, 2] }; }
  static get defaults() {
    return {
      inverters: [
        { name: "WR Altanlage", entity: "", icon: "mdi:solar-panel" },
        { name: "WR Neuanlage", entity: "", icon: "mdi:solar-panel-large" },
        { name: "WR Venus A", entity: "", icon: "mdi:home-battery-outline" },
      ],
      total: "",
      meter_decimals: 2,
      trend: true,
      trend_pct: true,
      flow: true,
      flow_max_import: 3000,
      flow_max_export: 10000,
      trend_days: 10,
      trend_outlier: 100,
      trend_band: 10,
      meters: [
        { name: "1.8.0 Bezug", entity: "", color: C.import, decimals: 4, power: "", flow_dir: "bezug" },
        { name: "2.8.0 Einspeisung", entity: "", color: C.export, power: "", flow_dir: "einspeisung" },
        { name: "Solar Altanlage", entity: "", color: C.solar, power: "", flow_dir: "beide" },
        { name: "Solar Neuanlage", entity: "", color: C.solar, power: "", flow_dir: "beide" },
      ],
    };
  }
  static get throttle() { return 3000; }
  static get css() {
    return `
    .list { padding: 6px 12px; }
    .it { display:grid; grid-template-columns: 26px 1fr auto; align-items:center; gap:8px; padding:7px 0; }
    .it + .it { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .it ha-icon { --mdc-icon-size:22px; color:var(--ea-akzent,#000080); }
    .nm { font-size:14px; }
    .vv { font-size:15px; font-weight:600; text-align:right; }
    .bar { grid-column: 2 / 4; height:5px; border-radius:3px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; margin-top:-2px; }
    .bar i { display:block; height:100%; background:${C.solar}; border-radius:3px; transition: width .6s; }
    .tot { font-weight:700; }
    .h2 { font-size:12px; font-weight:600; opacity:.7; margin:12px 2px 6px; }
    .meters { display:grid; grid-template-columns: 1fr 1fr; gap:6px; }
    .m { padding:8px 10px; min-width:0; }
    .m .kr { display:flex; align-items:center; justify-content:space-between; gap:6px; min-height:22px; }
    .m .k { font-size:12px; opacity:.7; display:flex; align-items:center; gap:6px; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .m .k i { width:7px; height:7px; border-radius:50%; display:inline-block; flex:none; }
    .m .vr { display:flex; align-items:baseline; justify-content:space-between; gap:6px; }
    .m .v { font-size:18px; font-weight:700; white-space:nowrap; }
    .m .v small { font-size:12px; font-weight:400; opacity:.7; margin-left:2px; }
    .m .pc { font-size:12px; font-weight:600; opacity:.75; white-space:nowrap; flex:none; }
    .m .tr { --mdc-icon-size:22px; color:var(--ea-akzent,#000080); flex:none; }
    .m .tr.q { opacity:.35; }
    .m .fl { position:relative; height:3px; margin-top:1px; border-radius:2px; overflow:hidden; background:var(--ea-tr,rgba(0,0,0,0.07)); }
    .m .fl b { position:absolute; top:0; left:0; height:100%; width:16%; border-radius:2px; will-change:transform; }
    .m .fl.st b { opacity:.35; }
    `;
  }
  /* Trend: Summe der letzten 24 vollen Stunden vs. Ø der letzten x vollen Tage.
   * Ausreisser-Tage (> trend_outlier % ueber Schnitt) fliegen raus; ± trend_band % = unveraendert.
   * Fehlende Stunden/Tage werden nicht aufgefuellt; zu wenig Daten -> Fragezeichen. */
  async _fetchTrend() {
    if (this._tLoading) return;
    this._tLoading = true;
    try {
      const c = this._config;
      const ids = [...new Set((c.meters || []).map((m) => m && m.entity).filter(Boolean))];
      if (ids.length) {
        const days = Math.max(1, Number(c.trend_days) || 10);
        const outl = Number(c.trend_outlier), outF = 1 + (isNaN(outl) ? 100 : outl) / 100;
        const bandP = Number(c.trend_band), bandF = (isNaN(bandP) ? 10 : bandP) / 100;
        const now = new Date();
        const hEnd = new Date(now); hEnd.setMinutes(0, 0, 0);
        const hStart = new Date(hEnd.getTime() - 24 * 3600e3);
        const dEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const dStart = new Date(dEnd); dStart.setDate(dStart.getDate() - days);
        const q = (s, e, raster) => statistik(this._hass, { ids, von: s, bis: e, raster, typen: ["change", "sum"], einheiten: { energy: "kWh" } });
        const [hr, dr] = await Promise.all([q(hStart, hEnd, "hour"), q(dStart, dEnd, "day")]);
        const t = {};
        for (const id of ids) {
          const hrs = sauber(hr[id], hStart.getTime()).filter((x) => x.change != null && x.auch !== hStart.getTime());   /* v1.4.0: ein Tag mit Zaehler-Ruecksprung zaehlt nicht als 0 in den Schnitt */
          const dv = sauber(dr[id], dStart.getTime()).filter((x) => x.change != null && x.auch == null).map((x) => Math.max(0, x.change));   /* auch: enthaelt fehlende Tage mit */
          const v24 = hrs.reduce((a, x) => a + Math.max(0, x.change), 0);
          const raw = schnitt(dv);
          const keep = raw == null ? [] : dv.filter((v) => v <= raw * outF);
          const avg = schnitt(keep);
          const ok = hrs.length >= 20 && keep.length >= Math.max(3, Math.ceil(days / 2));
          let dir = null;
          if (ok) { const band = Math.max(avg * bandF, 0.005); dir = v24 > avg + band ? 1 : v24 < avg - band ? -1 : 0; }
          t[id] = { v24, avg, n: keep.length, out: dv.length - keep.length, hrs: hrs.length, dir, ok, days };
        }
        this._trend = t;
      }
      this._tErr = null;
    } catch (e) {
      this._tErr = e.message || String(e);
    } finally {
      this._tAt = Date.now();
      this._tLoading = false;
      if (this._hass && this.el.isConnected) this._update(true);
    }
  }
  _trendParts(id, dec, m) {
    const c = this._config, E = { ic: "", pc: "" }, mm = m || {};
    const showIc = c.trend !== false && mm.trend !== false, showPc = c.trend_pct !== false && mm.trend_pct !== false;
    if ((!showIc && !showPc) || !id) return E;
    const r = this._trendParts2(id, dec);
    return { ic: showIc ? r.ic : "", pc: showPc ? r.pc : "" };
  }
  _trendParts2(id, dec) {
    const E = { ic: "", pc: "" };
    if (this._tErr) return { ic: `<ha-icon class="tr q" icon="mdi:alert-circle-outline" title="Trend-Fehler: ${esc(this._tErr)}"></ha-icon>`, pc: "" };
    const t = this._trend && this._trend[id];
    if (!t) return E;
    const d = Math.min(4, Math.max(2, dec));
    const info = `24 h: ${fmtN(t.v24, d)} kWh · Ø ${t.days} Tage: ${t.avg == null ? "–" : fmtN(t.avg, d)} kWh (${t.n} Tage gewertet, ${t.out} Ausreißer raus)`;
    if (!t.ok) return { ic: `<ha-icon class="tr q" icon="mdi:help-circle-outline" title="Zu wenig Daten · ${t.hrs}/24 h · ${info}"></ha-icon>`, pc: "" };
    let pc = "";
    if (t.avg != null && t.avg > 0.0005) {
      const p = ((t.v24 - t.avg) / t.avg) * 100, a = Math.abs(p);
      const sg = Math.round(a) === 0 ? "±" : p > 0 ? "+" : "−";
      pc = a > 999 ? `${sg}>999 %` : `${sg}${fmtN(a, 0)} %`;
    }
    const icon = t.dir > 0 ? "mdi:trending-up" : t.dir < 0 ? "mdi:trending-down" : "mdi:trending-neutral";
    const word = t.dir > 0 ? "steigend" : t.dir < 0 ? "fallend" : "unverändert";
    return {
      ic: `<ha-icon class="tr" icon="${icon}" title="${word} · ${info}"></ha-icon>`,
      pc: pc ? `<span class="pc num" title="${word} · ${info}">${pc}</span>` : "",
    };
  }
  update() {
    const h = this._hass, c = this._config;
    const wantTrend = (c.trend !== false || c.trend_pct !== false) && (c.meters || []).some((m) => m && (m.trend !== false || m.trend_pct !== false));
    if (wantTrend && !this._tLoading && (!this._tAt || Date.now() - this._tAt > (this._tErr ? 60e3 : 15 * 60e3))) this._fetchTrend();   /* v1.3.4: nach Fehler nach 1 min neu statt 15 min Fehlersymbol */
    const inv = (c.inverters || []).filter((i) => i && isSet(i.entity)), vals = inv.map((i) => pw(h, i.entity)), tot = pw(h, c.total), totOn = isSet(c.total);
    const ref = Math.max(1, Math.abs(tot || 0), ...vals.map((v) => Math.abs(v || 0)));
    const items = inv.map((x, k) => `<div class="it ent" data-entity="${esc(x.entity)}"><ha-icon icon="${esc(x.icon || "mdi:solar-panel")}"></ha-icon><span class="nm">${esc(x.name)}</span><span class="vv num">${fmtW(vals[k])}</span>
        <div class="bar"><i style="width:${((Math.abs(vals[k] || 0) / ref) * 100).toFixed(1)}%"></i></div></div>`).join("");
    const md = c.meter_decimals != null ? c.meter_decimals : 2;
    const meters = (c.meters || []).map((m, k) => {
      if (!m || !isSet(m.entity)) return "";
      const dec = m.decimals != null && m.decimals !== "" ? Number(m.decimals) : md;
      const tp = this._trendParts(m.entity, dec, m);
      const fl = c.flow !== false && m.flow !== false && isSet(m.power) ? `<div class="fl" data-k="${k}"><b style="background:${esc(m.color || "#666")}"></b></div>` : "";
      return `<div class="inner m ent" data-entity="${esc(m.entity)}"><div class="kr"><span class="k"><i style="background:${esc(m.color || "#666")}"></i>${esc(m.name)}</span>${tp.ic}</div>
      <div class="vr"><span class="v num">${fmtN(kwh(h, m.entity), dec)}<small>kWh</small></span>${tp.pc}</div>${fl}</div>`;
    }).join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:solar-power-variant"></ha-icon>Wechselrichter</div>
      ${items || totOn ? `<div class="inner list">${items}
        ${totOn ? `<div class="it tot ent" data-entity="${esc(c.total)}"><ha-icon icon="mdi:sigma"></ha-icon><span class="nm">WR gesamt</span><span class="vv num">${fmtW(tot)}</span></div>` : ""}
      </div>` : ""}
      ${meters ? `<div class="h2">Zählerstände</div>
      <div class="meters">${meters}</div>` : ""}`;
    this._flowSet();
  }
  /* Laufstrich: Geschwindigkeit je Zaehler aus der Leistung (+ Bezug / - Einspeisung).
   * flow_dir "bezug": nur bei Bezug, nach rechts | "einspeisung": nur bei Einspeisung, nach rechts
   * | "beide": Bezug nach rechts, Einspeisung nach links. Volle Geschwindigkeit bei flow_max_import / flow_max_export. */
  _flowSet() {
    const c = this._config, h = this._hass;
    this._fl = [];
    if (c.flow === false) return;
    const mi0 = Math.max(1, Number(c.flow_max_import) || 3000), mx0 = Math.max(1, Number(c.flow_max_export) || 10000);
    const kw = (x, d) => (x === "" || x == null || isNaN(Number(x)) || Number(x) === 0 ? d : Math.max(1, Math.abs(Number(x)) * 1000));
    this._ph = this._ph || {};
    (c.meters || []).forEach((m, k) => {
      if (!m || !isSet(m.entity) || !isSet(m.power) || m.flow === false) return;
      const node = this.shadowRoot.querySelector(`.fl[data-k="${k}"]`);
      if (!node) return;
      const p = pw(h, m.power), dir = m.flow_dir || "beide";
      const mi = kw(m.flow_max_rechts, mi0), mx = kw(m.flow_max_links, mx0);   // je Zaehler, sonst Modulwert
      let v = 0;
      if (p != null) {
        if (p > 0 && (dir === "bezug" || dir === "beide")) v = Math.min(1, p / mi);
        else if (p < 0 && dir === "einspeisung") v = Math.min(1, -p / mx);
        else if (p < 0 && dir === "beide") v = -Math.min(1, -p / mx);
      }
      if (Math.abs(v) < 0.003) v = 0;
      node.classList.toggle("st", v === 0);
      node.title = p == null ? "Leistung unbekannt" : `${fmtW(p, true).replace("+", "")}${v === 0 ? " · steht" : v > 0 ? " · läuft nach rechts" : " · läuft nach links"}`;
      if (this._ph[k] == null) this._ph[k] = Math.random();
      this._fl.push({ k, b: node.firstElementChild, v });
    });
    this._flowRun();
  }
  /* v1.4.2: wieder im Bild (gescrollt, eingeblendet) – der Laufstrich lief sonst erst mit dem naechsten Messwert weiter */
  onSichtbar() { if (this._fl && !this._gone) this._flowRun(); }
  _flowRun() {
    if (this._raf) return;
    if (REG.util.stillAn()) { for (const f of this._fl || []) if (f.b) f.b.style.transform = "translateX(262%)"; return; }   /* v1.5.2: Laufstrich steht in der Mitte */
    let last = performance.now();
    const tick = (t) => {
      this._raf = null;
      if (!this.el.isConnected || document.hidden || this.el.classList.contains("ea-ruht") || !this._fl || !this._fl.some((f) => f.v)) return;   // ruht (auch wenn alle stehen); weiter mit dem naechsten update() oder onSichtbar()
      const dt = Math.min(0.25, (t - last) / 1000); last = t;
      for (const f of this._fl) {
        // volle Geschwindigkeit: einmal quer in 1,2 s
        this._ph[f.k] = (((this._ph[f.k] + f.v * dt / 1.2) % 1) + 1) % 1;
        if (f.b) f.b.style.transform = `translateX(${(this._ph[f.k] * 1.16 - 0.16) * 625}%)`;
      }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
}

/* ===================== energie-monate: letzte 12 Monate ===================== */
class Monate extends Base {
  static get grenzen() { return { months: [1, 60, 12] }; }
  static get defaults() { return { bezug: "", einspeisung: "", months: 12 }; }
  static get throttle() { return 60000; }
  static get css() {
    return `
    svg { display:block; } svg text { fill:var(--ea-schrift); font-size:11px; }
    .legend { display:flex; justify-content:center; gap:14px; flex-wrap:wrap; font-size:12px; margin-top:6px; }
    .legend span { display:inline-flex; align-items:center; gap:6px; }
    .legend i { width:12px; height:10px; border-radius:2px; display:inline-block; }
    `;
  }
  update(force) {
    if (!this._alt(30 * 60e3)) { if (force) this._draw(); return; }
    this._load(async () => {
      const c = this._config, n = kalender(Date.now(), this._hass), start = new Date(n.y, n.m - (c.months - 1), 1);
      /* v1.4.0: gemeinsame Monatsrechnung (Tageswerte in HA-Zeit; ein Zaehler-Ruecksprung kostet nur den einen Tag) */
      this._res = await monatswerte(this._hass, [c.bezug, c.einspeisung], start.getFullYear(), start.getMonth(), { energy: "kWh" });
      this._start = start;
    });
  }
  _draw() {
    if (this._leer()) return;
    const c = this._config, compact = this._compact(), cnt = c.months;
    const months = Array.from({ length: cnt }, (_, i) => new Date(this._start.getFullYear(), this._start.getMonth() + i, 1));
    const wert = (id, m) => (this._res[id] || {})[`${m.getFullYear()}-${m.getMonth()}`] || {}, pick = (id) => months.map((m) => { const v = wert(id, m).v; return v == null ? null : Math.max(0, v); });
    const rkT = (id, m) => { const r = wert(id, m).rueck; return r ? ` (ohne Zähler-Rücksprung um ${fmtKwh(Math.abs(r))} kWh)` : ""; };
    const SA = [[c.bezug, C.import, "Bezug"], [c.einspeisung, C.export, "Einspeisung"]].filter((s) => isSet(s[0])).map(([id, col, nm]) => ({ id, col, nm, v: pick(id) }));
    if (!SA.length) { this.box.innerHTML = ""; return; }
    /* v1.2.0: Legende klickbar – ausgeblendete Reihe weg, Skala neu */
    const L = REG.util.leg; L.init(this, c, SA.map((s) => s.nm)); const S = SA.filter((s, i) => !L.aus(this, i));
    const mx = Math.max(10, ...S.flatMap((s) => s.v.filter((v) => v != null)));
    const unit = mx > 1500 ? 500 : mx > 400 ? 100 : mx > 100 ? 25 : 5, tmax = Math.ceil(mx / unit) * unit;
    const W = this._width(), H = compact ? 190 : 220;
    const pL = 40, pR = 4, pT = 8, pB = 22, pw = W - pL - pR, ph = H - pT - pB;
    const step = pw / cnt, bw = (step * 0.8) / S.length, Y = (v) => pT + ph - (v / tmax) * ph;
    let g = "", missing = 0;
    for (let i = 0; i <= 4; i++) {
      const v = (tmax / 4) * i;
      g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.1"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end">${fmtN(v, 0)}</text>`;
    }
    months.forEach((m, i) => {
      const x0 = pL + step * i + step * 0.1;
      S.map((s) => [s.v[i], s.col, s.nm, s.id]).forEach(([v, col, nm, id], k) => {
        if (v == null) {
          missing++;
          g += `<text x="${(x0 + k * bw + bw / 2).toFixed(1)}" y="${(Y(0) - 3).toFixed(1)}" text-anchor="middle" style="opacity:.45"><title>${MON[m.getMonth()]} ${m.getFullYear()} ${nm}: keine Daten</title>–</text>`;
          return;
        }
        g += `<rect x="${(x0 + k * bw).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${(pT + ph - Y(v)).toFixed(1)}" rx="2" fill="${col}" fill-opacity="${i === cnt - 1 ? 0.55 : 0.9}"><title>${MON[m.getMonth()]} ${m.getFullYear()} ${nm}: ${fmtN(v, 1)} kWh${rkT(id, m)}</title></rect>`;
      });
      const lbl = compact && step < 30 ? MON[m.getMonth()].charAt(0) : MON[m.getMonth()];
      g += `<text x="${pL + step * i + step / 2}" y="${H - 6}" text-anchor="middle">${lbl}</text>`;
    });
    const sum = (a) => (a.some((v) => v != null) ? a.reduce((x, v) => x + (v || 0), 0) : null);
    const rk = SA.flatMap((s) => months.map((m) => (rkT(s.id, m) ? `${s.nm} ${MON[m.getMonth()]}${rkT(s.id, m)}` : "")).filter(Boolean));
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:calendar-month"></ha-icon>Letzte ${cnt} Monate</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>
      <div class="legend">${SA.map((s, si) => `<span${L.attr(this, si, ` class="ent" data-entity="${esc(s.id)}"`)}><i style="background:${s.col}"></i>${s.nm} ${fmtN(sum(s.v), 0)} kWh${s.v.some((v) => v == null) ? ` <span style="color:#a11a1a" title="Monate ohne Daten zählen in der Summe nicht mit">· ${s.v.filter((v) => v == null).length} Mon. ohne Daten</span>` : ""}</span>`).join("")}</div>
      ${missing ? `<div class="sub">– = Monat ohne Statistik</div>` : ""}${hinwZeile(rk.join(" · "))}`;
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const E = (name, label) => ({ name, label, selector: { entity: {} } });
const N = (name, label, min, max, step) => ({ name, label, selector: { number: { min, max, step, mode: "box" } } });
const B = (name, label) => ({ name, label, selector: { boolean: {} } });
const LIST = [
  ["energie-hero", Hero, "Strom: Live-Fluss", [E("solar", "Solar-Leistung (W)"), E("grid", "Netz-Leistung (W, + Bezug / − Einspeisung)"),
    E("battery", "Speicher-Leistung (W, + laden / − entladen)"), E("battery_soc", "Speicher-Ladestand (%)"), E("home", "Hausverbrauch (W)"),
    E("status", "Status-Text"), E("pv_today", "PV heute (kWh)"), E("home_today", "Haus heute (kWh)"), E("import_today", "Bezug heute (kWh)"),
    E("export_today", "Einspeisung heute (kWh)"), E("autarky", "Autarkie heute (%)"), E("selfuse", "Eigenverbrauchsquote (%)"),
    B("show_rest", "Bilanz-Rest (Wandlerverluste) anzeigen"), N("kreis_deckkraft", "Deckkraft der Fluss-Kreise (%, leer = 82)", 0, 100, 1)]],
  ["energie-trend", Trend, "Strom: Verlauf", [N("hours", "Zeitraum (Stunden)", 1, 168, 1), N("bucket_min", "Mittelwert-Raster (Minuten)", 1, 60, 1),
  ]],
  ["energie-kwh", Kwh, "Strom: kWh-Zeiträume", []],
  ["energie-wr", Wr, "Strom: Wechselrichter + Zähler", [E("total", "WR gesamt (W)"), N("meter_decimals", "Nachkommastellen Zähler", 0, 6, 1),
    N("flow_max_import", "Laufstrich: volle Geschwindigkeit bei Bezug (W)", 100, 50000, 100),
    N("flow_max_export", "Laufstrich: volle Geschwindigkeit bei Einspeisung (W)", 100, 50000, 100),
    N("trend_days", "Trend: Referenz-Tage (Ø)", 3, 60, 1),
    N("trend_outlier", "Trend: Ausreißer-Tag ab % über Ø", 10, 1000, 10), N("trend_band", "Trend: Toleranz „unverändert“ (± %)", 0, 100, 1)]],
  ["energie-monate", Monate, "Strom: 12 Monate", [E("bezug", "Bezug (Zähler mit Langzeitstatistik)"), E("einspeisung", "Einspeisung (Zähler mit Langzeitstatistik)"),
    N("months", "Anzahl Monate", 1, 36, 1)]],
];
/* ======================= Editor: Listen statt Roh-Objekte ======================= */
const { f, TXT, ICON, COLOR } = REG.util.feld, T = (n, l) => f(n, l, TXT), ICN = (n, l) => f(n, l, ICON), COL = (n, l) => f(n, l, COLOR);
const DEF_COLS = ["Heute", "7 Tage", "14 Tage", "Monat"];
const DEF_RG = ["today", "last:7d", "last:14d", "month"];
const ED = {
  "energie-kwh": {
    extra: (m) => [...[0, 1, 2, 3].map((i) => T(`col${i}`, `Spalte ${i + 1}: Überschrift`)),
      ...[0, 1, 2, 3].map((i) => T(`rg${i}`, `Spalte ${i + 1}: Zeitraum für extern (today, yesterday, week, lastweek, month, lastmonth, year, last:7d, m:2025-02, y:2025 …)`))],
    toBase: (m) => Object.fromEntries([...[0, 1, 2, 3].map((i) => [`col${i}`, (m.cols || DEF_COLS)[i] || ""]), ...[0, 1, 2, 3].map((i) => [`rg${i}`, (m.ranges || DEF_RG)[i] || ""])]),
    fromBase: (v, m) => { m.cols = [0, 1, 2, 3].map((i) => v[`col${i}`] || ""); const rg = [0, 1, 2, 3].map((i) => v[`rg${i}`] || ""); if (rg.join("|") === DEF_RG.join("|")) delete m.ranges; else m.ranges = rg; },
    lists: [{
      key: "rows", title: "Zeilen", add: "Zeile hinzufügen",
      fields: (m) => { const c = m.cols || DEF_COLS; return [T("name", "Name"), ICN("icon", "Icon"), COL("color", "Farbe"),
        ...[0, 1, 2, 3].map((i) => E(`e${i}`, `Entität „${c[i] || "Spalte " + (i + 1)}“`)),
        { name: "quelle", label: "Datenquelle", selector: { select: { mode: "dropdown", options: [{ value: "intern", label: "intern (Sensoren oben)" }, { value: "extern", label: "extern (DB-Server rechnet aus dem Zählerstand)" }] } } },
        E("zaehler", "Zählerstand für extern (kWh, muss in ltss gespeichert sein)")]; },
      mk: () => ({ name: "", icon: "mdi:flash", color: "#000080", e: ["", "", "", ""] }),
      toForm: (r) => { const d = { name: r.name || "", icon: r.icon || "", color: r.color || "#000080", quelle: r.quelle || "", zaehler: r.zaehler || "" }; [0, 1, 2, 3].forEach((i) => { d[`e${i}`] = (r.e || [])[i] || ""; }); return d; },
      fromForm: (v) => ({ name: v.name || "", icon: v.icon || "", color: v.color || "", e: [0, 1, 2, 3].map((i) => v[`e${i}`] || ""), quelle: v.quelle || "", zaehler: v.zaehler || "" }),
    }],
  },
  "energie-trend": {
    lists: [{
      key: "series", title: "Kurven", add: "Kurve hinzufügen",
      fields: () => [E("entity", "Entität (W)"), T("name", "Name"), COL("color", "Farbe"),
        B("abs", "Immer positiv darstellen (Betrag)"), B("signed", "Vorzeichen zeigen (+ / −)")],
      mk: () => ({ entity: "", name: "", color: "#000080" }),
    }],
  },
  "energie-wr": {
    lists: [
      { key: "inverters", title: "Wechselrichter", add: "Wechselrichter hinzufügen",
        fields: () => [T("name", "Name"), E("entity", "Leistung (W)"), ICN("icon", "Icon")],
        mk: () => ({ name: "", entity: "", icon: "mdi:solar-panel" }) },
      { key: "meters", title: "Zählerstände", add: "Zählerstand hinzufügen",
        fields: () => [T("name", "Name"), E("entity", "Zähler (kWh)"), COL("color", "Farbe"), N("decimals", "Nachkommastellen (leer = wie oben)", 0, 6, 1),
          B("trend", "Trend-Symbol anzeigen"), B("trend_pct", "Trend-Prozentwert anzeigen"), B("flow", "Laufstrich anzeigen"),
          E("power", "Laufstrich: Leistung (W, + Bezug / − Einspeisung)"),
          { name: "flow_dir", label: "Laufstrich: Richtung", selector: { select: { mode: "dropdown", options: [
            { value: "beide", label: "beide (Bezug → rechts, Einspeisung ← links)" },
            { value: "bezug", label: "nur Bezug (→ rechts)" },
            { value: "einspeisung", label: "nur Einspeisung (→ rechts)" }] } } },
          N("flow_max_links", "Laufstrich: volle Geschwindigkeit bei Einspeisung (kW, negativ, z. B. -10; leer = Wert oben)", -100, 0, 0.1),
          N("flow_max_rechts", "Laufstrich: volle Geschwindigkeit bei Bezug (kW, z. B. 5; leer = Wert oben)", 0, 100, 0.1)],
        toForm: (r) => ({ ...r, trend: r.trend !== false, trend_pct: r.trend_pct !== false, flow: r.flow !== false }),
        mk: () => ({ name: "", entity: "", color: "#000080", flow_dir: "beide" }) },
    ],
  },
};
const PFLICHT = { "energie-hero": ["grid", "home"], "energie-trend": ["series"], "energie-kwh": ["rows"] };
for (const [type, K, label, fields] of LIST) REG.melde(type, K, { label, fields, listenEditor: ED[type] }, { req: PFLICHT[type] });
});

/* ===== energie-atlas-strom ===== */
/* energie-atlas-strom – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, DatenMod, esc, fmtN: fmt, isSet, eur, vz, MON, staende, zuwachs, tagKurz, zahl, num, kwh, statistik, rueckText, hinweise, hinwZeile } = REG.util;
const { NUM, OBJ, SEL, f } = REG.util.feld;
const DAY = 86400000;
const plus = (a, b) => (b == null ? a : (a || 0) + b);   // Summe, die ohne jeden Wert null bleibt
const kwhD = (v) => (v != null && Math.abs(v) < 100 ? 1 : 0);

/* v1.5.3: 31.02. oder Monat 13 ist kein Datum (JavaScript macht daraus still einen Tag im Folgemonat) */
function parseDate(s) {
  if (!s || typeof s !== "string") return null; const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}
const addYears = (d, n) => new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
/* v1.5.3: gleicher Kalendertag und gleiche Uhrzeit im Vorjahr, am 29. Februar der 28. (minus 365 Tage lag im Schaltjahr einen Tag daneben).
   v1.5.4: Ein Tagesbeginn bleibt ein Tagesbeginn. In Chile beginnt der Tag der Zeitumstellung erst um 1 Uhr, dem Vorjahr fehlte dann eine Stunde */
const vorjahrMs = (t) => {
  const d = new Date(t), beginn = +d === +new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (d.getMonth() === 1 && d.getDate() === 29) d.setDate(28);
  d.setFullYear(d.getFullYear() - 1);
  return beginn ? +new Date(d.getFullYear(), d.getMonth(), d.getDate()) : +d;
};
const vortag = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const dtiny = (d) => tagKurz(d), dshort = (d) => tagKurz(d, true);
function abschlaege(start, ziel, intervall, betrag, tag) {
  if (!start || !ziel || ziel < start || !(betrag > 0)) return 0;
  if (!(tag > 0)) return NaN;
  /* v1.5.4: der Zieltag zaehlt mit; am letzten Vertragstag ist es genau der Jahresbetrag, auch im Schaltjahr (vorher 600 € -> 598,36 €) */
  if (intervall === "gesamte Vertragslaufzeit") return (betrag * (Math.round((ziel - start) / DAY) + 1)) / Math.round((addYears(start, 1) - start) / DAY);
  if (intervall !== "monatlich" && !/quartal|viertel/i.test(intervall || "")) return NaN;   /* unbekannt/unavailable: keine geratene Summe */
  let n = 0, y = start.getFullYear(), m = start.getMonth();
  for (let i = 0; i < 240; i++) {
    const f = new Date(y, m, Math.min(tag, new Date(y, m + 1, 0).getDate()));   /* v1.5.3: faellig am 29.–31.: in kuerzeren Monaten am letzten Tag (wie bei den Finanzen) */
    if (f > ziel) break;
    if (f >= start && (intervall === "monatlich" || [2, 5, 8, 11].includes(m))) n++;
    if (++m > 11) { m = 0; y++; }
  }
  return n * betrag;
}

const STYLE = stil("grund", "diagramm", "legende", "tafel", "tabelle") + `
  .title { text-align:center; }
  .title ha-icon { flex:none; }
  .tiles { grid-template-columns: repeat(auto-fit, minmax(var(--tmin,210px), 1fr)); }
  .tile { display:flex; flex-direction:column; }
  .tile h4 { margin:0 0 8px 0; }
  .row { display:flex; justify-content:space-between; align-items:baseline; margin: 4px 0; gap:6px; }
  .lbl { font-size: 12px; opacity: .7; display:flex; align-items:center; gap:6px; white-space:nowrap; }
  .dot { width:8px; height:8px; border-radius:50%; display:inline-block; flex:none; }
  .val { font-size: 20px; }
  .val small { margin-left:2px; }
  .v { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space:nowrap; }
  .cmp { text-align:right; font-variant-numeric: tabular-nums; }
  .hero { margin: 8px 0 2px 0; padding-top: 8px; border-top: 1px solid var(--ea-tr,rgba(0,0,0,0.10)); }
  .hero .lbl { font-size: 12px; opacity: .8; }
  .hero .big { font-size: 24px; font-weight: 700; font-variant-numeric: tabular-nums; white-space:nowrap; }
  .fc { margin-top: auto; padding-top: 6px; }
  .fc .row .v { font-size: 13px; }
  .note { font-size: 10px; opacity: .6; }
  .legend i { height:10px; }
  tr.sum td { border-top: 1px solid var(--ea-tr2,rgba(0,0,0,0.25)); font-weight:700; }
  tr.cur td { background: rgba(0,0,128,0.05); }
  th.grp { text-align:center; border-bottom:none; padding-bottom:0; }
  .yr { font-weight:600; }
  .mini { display:inline-block; height:8px; border-radius:2px; vertical-align:middle; margin-left:6px; }
  .compact .tiles { grid-template-columns: var(--tcomp, 1fr 1fr); }
  .compact .tile h4 ha-icon { --mdc-icon-size: 15px; }
  .compact .ejc .row { flex-direction: column; align-items: flex-start; gap: 0; margin: 4px 0 0 0; }
  .compact .lbl { font-size: 11px; }
  .compact .val { font-size: 17px; }
  .compact .cmp { text-align:left; }
  .compact .hero .big { font-size: 21px; }
`;

/* ---------- gemeinsame Modul-Basis: Zaehlerstaende je Tag, Abfrage und Zeichnen stehen im Kern (DatenMod) ---------- */
class Base extends DatenMod {
  static get baseCss() { return STYLE; }
  _frage() { const c = this._config; return statistik(this._hass, { ids: [c.bezug, c.einspeisung], von: this._start(), raster: "day", typen: ["sum", "state"], einheiten: { energy: "kWh" } }); }
  _staleIds() { const c = this._config; return [[c.bezug, "Bezug"], [c.einspeisung, "Einspeisung"]]; }
  /* Statistik steht (Zaehler unavailable): sichtbar machen statt stumm alten Stand fortschreiben */
  _hinweise() {
    const old = this._staleIds().filter(([id]) => isSet(id)).map(([id, n]) => {
      const r = (this._raw[id] || []).filter((x) => x.sum != null), t = r.length ? Math.max(...r.map((x) => x.end)) : null;
      return t != null && Date.now() - t > 2 * DAY ? `${n} ${dshort(new Date(t))}` : null;
    }).filter(Boolean);
    return old.length ? [`Datenstand ${old.join(" · ")} – seither keine neue Statistik, Werte enden dort`] : [];
  }
  /* v1.4.0: Zaehler-Ruecksprung ab dem ersten gezeigten Tag nennen (Regel 5): L = [[Name, Reihe], …] */
  _rueck(L, ab) { return hinwZeile(hinweise(L.map(([n, p]) => [n, rueckText((p.rueck || []).filter((r) => r.start >= +ab), "kWh")]))); }
}

/* =================== Strom Jahr (energie-jahr-card) =================== */
class JahrBase extends Base {
  static get defaults() { return { metric: "bezug", bezug: "", einspeisung: "" }; }
  _start() { return new Date(new Date().getFullYear() - 3, 0, 1); }
  _series() {
    const c = this._config, r = (id) => staende(this._raw[id], kwh(this._hass, id));
    return { bezug: r(c.bezug), einsp: r(c.einspeisung) };
  }
  draw(compact) { const s = this._series(); return this.part(s, compact) + this._rueck(this._zeigt(s), this._ab()); }
  _zeigt(s) { return [["Bezug", s.bezug], ["Einspeisung", s.einsp]]; }
  _ab() { return new Date(new Date().getFullYear() - 2, 0, 1); }
  _cmp(cur, prev, lowerIsGood, label, compact) {
    if (cur == null || prev == null || prev <= 0) return `<div class="cmp neutral">${compact ? "" : label + ": "}–</div>`;
    const pct = ((cur - prev) / prev) * 100, good = lowerIsGood ? pct < 0 : pct > 0;
    const cls = Math.abs(pct) < 1 ? "neutral" : good ? "good" : "bad";
    const p = vz(pct, 0, "%", ["▲ ", "▼ "]), pv = fmt(prev, prev < 100 ? 1 : 0);
    return compact ? `<div class="cmp ${cls}">${p} (${pv})</div>` : `<div class="cmp ${cls}">${p} ${label} (${pv})</div>`;
  }
  _pair(title, icon, b, bPrev, e, ePrev, cmpLabel, compact, extra = "") {
    const c = this._config;
    return `<div class="tile">
      <h4><ha-icon icon="${icon}"></ha-icon>${title}</h4>
      <div class="row" data-e="${esc(c.bezug)}" style="cursor:pointer"><span class="lbl"><i class="dot" style="background:#b22222"></i>Bezug</span>
        <span class="val">${fmt(b, b != null && b < 100 ? 1 : 0)}<small>kWh</small></span></div>
      ${this._cmp(b, bPrev, true, cmpLabel, compact)}
      <div class="row" data-e="${esc(c.einspeisung)}" style="cursor:pointer"><span class="lbl"><i class="dot" style="background:#228b22"></i>Einspeisung</span>
        <span class="val">${fmt(e, e != null && e < 100 ? 1 : 0)}<small>kWh</small></span></div>
      ${this._cmp(e, ePrev, false, cmpLabel, compact)}
      ${extra}
    </div>`;
  }
}
const unsicher = (o) => !!o && o.ant != null && o.ant < 0.15;   /* v1.3.5: unter 15 % der Vorjahresmenge ist eine Hochrechnung kaum belastbar */
class JahrKpi extends JahrBase {
  _ab() { const n = Date.now(); return Math.min(n - 730 * DAY, new Date(new Date().getFullYear() - 1, 0, 1).getTime()); }
  part(s, compact) {
    const now = new Date(), t = now.getTime(), y = now.getFullYear();
    const jan = (yy) => new Date(yy, 0, 1).getTime(), prevDay = vorjahrMs(now);
    const r365b = zuwachs(s.bezug, t - 365 * DAY, t), r365bP = zuwachs(s.bezug, t - 730 * DAY, t - 365 * DAY);
    const r365e = zuwachs(s.einsp, t - 365 * DAY, t), r365eP = zuwachs(s.einsp, t - 730 * DAY, t - 365 * DAY);
    const ytdB = zuwachs(s.bezug, jan(y), t), ytdBP = zuwachs(s.bezug, jan(y - 1), prevDay);
    const ytdE = zuwachs(s.einsp, jan(y), t), ytdEP = zuwachs(s.einsp, jan(y - 1), prevDay);
    const mStart = new Date(y, now.getMonth(), 1).getTime(), mStartP = new Date(y - 1, now.getMonth(), 1).getTime();
    const monB = zuwachs(s.bezug, mStart, t), monBP = zuwachs(s.bezug, mStartP, prevDay);
    const monE = zuwachs(s.einsp, mStart, t), monEP = zuwachs(s.einsp, mStartP, prevDay);
    const fullBP = zuwachs(s.bezug, jan(y - 1), jan(y)), fullEP = zuwachs(s.einsp, jan(y - 1), jan(y));
    const fc = (ytd, ytdPrev, fullPrev) => (ytd == null || ytdPrev == null || fullPrev == null || ytdPrev <= 0 || ytdPrev < 0.01 * fullPrev ? null : ytd * (fullPrev / ytdPrev));   /* v1.3.5: unter 1 % „–“ statt Fantasiezahl */
    const fcB = fc(ytdB, ytdBP, fullBP), fcE = fc(ytdE, ytdEP, fullEP);
    const uns = [[ytdBP, fullBP, "des Bezugs"], [ytdEP, fullEP, "der Einspeisung"]].filter(([p, f]) => p != null && f > 0 && p < 0.15 * f).map(([p, f, n]) => `${p < 0.01 * f ? "unter 1" : fmt((p / f) * 100, 0)} % ${n}`);
    const fcTxt = uns.length ? `noch unsicher: ${y - 1} fielen bis heute erst ${uns.join(" und ")} an` : compact ? "" : `bisher × Verlauf ${y - 1}`;
    const yearPct = ((t - jan(y)) / (jan(y + 1) - jan(y))) * 100, daysLeft = Math.ceil((jan(y + 1) - t) / DAY);
    const progress = `<div class="bar"><div style="width:${yearPct.toFixed(1)}%"></div></div>
      <div class="sub">${fmt(yearPct, compact ? 0 : 1)} %${compact ? "" : ` von ${y} vorbei`} – noch ${daysLeft} Tage</div>`;
    const mn = MON[now.getMonth()];
    return `<div class="ejc"><div class="title"><ha-icon icon="mdi:calendar-sync"></ha-icon>Jahresrückblick live</div>
      <div class="tiles">
        ${this._pair(compact ? "365 Tage" : "Letzte 365 Tage", "mdi:calendar-refresh", r365b, r365bP, r365e, r365eP, "vs. 365 T. davor", compact)}
        ${this._pair(compact ? "Seit 1.1." : `Seit 1. Januar ${y}`, "mdi:calendar-start", ytdB, ytdBP, ytdE, ytdEP, `vs. ${y - 1}`, compact, progress)}
        ${this._pair(compact ? `${mn} bisher` : `${mn} ${y} bis heute`, "mdi:calendar-today", monB, monBP, monE, monEP, `vs. ${mn} ${y - 1}`, compact)}
        ${this._pair(compact ? `Prognose ${y}` : `Hochrechnung ${y}`, "mdi:crystal-ball", fcB, fullBP, fcE, fullEP, `vs. ${y - 1} gesamt`, compact, fcTxt ? `<div class="sub">${fcTxt}</div>` : "")}
      </div>
      <div class="sub">${compact ? "Klammer = Vergleichswert Vorjahr / Vorzeitraum" : `Live aus ${esc(this._config.bezug)} / ${esc(this._config.einspeisung)} · Vergleiche jeweils zum gleichen Stichtag`}</div></div>`;
  }
}
class JahrMonate extends JahrBase {
  _zeigt(s) { return this._config.metric !== "einspeisung" ? [["Bezug", s.bezug]] : [["Einspeisung", s.einsp]]; }
  _staleIds() { const c = this._config, b = c.metric !== "einspeisung"; return [b ? [c.bezug, "Bezug"] : [c.einspeisung, "Einspeisung"]]; }
  part(s, compact) {
    const isB = this._config.metric !== "einspeisung", pts = isB ? s.bezug : s.einsp;
    if (!isSet(isB ? this._config.bezug : this._config.einspeisung)) return `<div class="err">Kein Zähler für ${isB ? "Bezug" : "Einspeisung"} eingetragen.</div>`;
    const base = (isB ? [178, 34, 34] : [34, 139, 34]).join(",");
    const now = new Date(), y = now.getFullYear(), years = [y - 2, y - 1, y], alphas = [0.3, 0.6, 1];
    const vals = years.map((yy) => MON.map((_, m) => {
      const a = new Date(yy, m, 1).getTime();
      if (a > now.getTime()) return null;
      const b = Math.min(new Date(yy, m + 1, 1).getTime(), now.getTime());
      return zuwachs(pts, a, b);
    }));
    /* v1.2.0: Legende klickbar – ausgeblendete Jahre weg, Skala neu */
    const L = REG.util.leg; L.init(this, this._config, years.map(String)); const vis = years.map((_, i) => !L.aus(this, i)), nVis = vis.filter(Boolean).length || 1;
    const all = vals.filter((_, yi) => vis[yi]).flat().filter((v) => v != null);
    if (!all.length) return `<div class="err">Keine Daten.</div>`;
    const max = Math.max(1, ...all), W = this._breite(300, 1400, 640), H = compact ? 210 : 240;
    const pL = compact ? 34 : 44, pB = 24, pT = 8, pR = 4, plotW = W - pL - pR, plotH = H - pT - pB;
    const step = plotW / 12, gw = step * 0.82, bw = gw / nVis;
    const unit = max >= 1000 ? 500 : max >= 200 ? 100 : max >= 50 ? 25 : 5;
    const tmax = Math.ceil(max / unit) * unit, ys = (v) => pT + plotH - (v / tmax) * plotH, fsz = compact ? 10 : 11;
    let g = "";
    for (let i = 0; i <= 4; i++) {
      const v = (tmax / 4) * i, yy = ys(v);
      g += `<line x1="${pL}" x2="${W - pR}" y1="${yy}" y2="${yy}" style="stroke:var(--ea-schrift)" stroke-opacity="0.10"/><text x="${pL - 4}" y="${yy + 4}" text-anchor="end" style="font-size:${fsz}px">${fmt(v, 0)}</text>`;
    }
    years.forEach((yy, yi) => {
      if (!vis[yi]) return;
      const slot = vis.slice(0, yi).filter(Boolean).length;
      vals[yi].forEach((v, m) => {
        const x = pL + step * m + (step - gw) / 2 + slot * bw;
        if (v == null) {
          if (new Date(yy, m, 1).getTime() <= now.getTime()) g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(pT + plotH - 3).toFixed(1)}" text-anchor="middle" style="font-size:9px;opacity:.45"><title>${MON[m]} ${yy}: keine Daten</title>–</text>`;
          return;
        }
        const top = ys(v), h = pT + plotH - top, partial = yy === y && m === now.getMonth();
        g += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="${compact ? 1 : 2}" fill="rgba(${base},${alphas[yi]})" ${partial ? 'style="stroke:var(--ea-akzent,#000080)" stroke-dasharray="3,2"' : ""}><title>${MON[m]} ${yy}${partial ? " (bis heute)" : ""}: ${fmt(v, 1)} kWh</title></rect>`;
      });
    });
    MON.forEach((mn, m) => {
      const label = compact && step < 30 ? mn.charAt(0) : mn;
      g += `<text x="${pL + step * m + step / 2}" y="${H - 7}" text-anchor="middle" style="font-size:${fsz}px" ${m === now.getMonth() ? 'font-weight="700"' : ""}>${label}</text>`;
    });
    const sums = vals.map((arr) => arr.reduce(plus, null));
    const miss = vals.map((arr, yi) => arr.filter((v, m) => v == null && new Date(years[yi], m, 1).getTime() <= now.getTime()).length);
    const legend = years.map((yy, i) => `<span${L.attr(this, i)}><i style="background:rgba(${base},${alphas[i]})"></i>${yy}: ${fmt(sums[i], 0)} kWh${yy === y && !compact ? " (bis heute)" : ""}${miss[i] ? ` <span class="bad" title="Monate ohne Daten zählen in der Summe nicht mit">· ${miss[i]} Mon. ohne Daten</span>` : ""}</span>`).join("");
    return `<div class="title"><ha-icon icon="${isB ? "mdi:transmission-tower-import" : "mdi:transmission-tower-export"}"></ha-icon>${isB ? "Bezug 1.8.0" : "Einspeisung 2.8.0"} pro Monat</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>
      <div class="legend">${legend}</div>`;
  }
}
class JahrJahre extends JahrBase {
  part(s, compact) {
    const now = new Date(), y = now.getFullYear(), t = now.getTime();
    const jan = (yy) => new Date(yy, 0, 1).getTime(), prevDay = vorjahrMs(now);
    const rows = [y - 2, y - 1, y].map((yy) => { const end = Math.min(jan(yy + 1), t); return { yy, b: zuwachs(s.bezug, jan(yy), end), e: zuwachs(s.einsp, jan(yy), end), partial: yy === y }; });
    const maxB = Math.max(1, ...rows.map((r) => r.b || 0)), maxE = Math.max(1, ...rows.map((r) => r.e || 0));
    const pct = (cur, prev) => (cur == null || prev == null || prev <= 0 ? null : ((cur - prev) / prev) * 100);
    const pctCell = (p, lowerGood) => {
      if (p == null) return `<span class="neutral">–</span>`;
      const good = lowerGood ? p < 0 : p > 0, cls = Math.abs(p) < 1 ? "neutral" : good ? "good" : "bad";
      return `<span class="${cls}">${vz(p, 0, "%")}</span>`;
    };
    const saldoTxt = (r) => vz(r.b != null && r.e != null ? r.e - r.b : null);
    const prevOf = (r, i) => { const prev = rows[i - 1]; if (!prev) return { pB: null, pE: null }; return { pB: r.partial ? zuwachs(s.bezug, jan(prev.yy), prevDay) : prev.b, pE: r.partial ? zuwachs(s.einsp, jan(prev.yy), prevDay) : prev.e }; };
    if (compact) {
      const body = rows.map((r, i) => { const { pB, pE } = prevOf(r, i); return `<tr>
        <td class="yr">${r.yy}${r.partial ? '<span class="d neutral">bis heute</span>' : ""}</td>
        <td>${fmt(r.b, 0)}<span class="d">${pctCell(pct(r.b, pB), true)}</span></td>
        <td>${fmt(r.e, 0)}<span class="d">${pctCell(pct(r.e, pE), false)}</span></td>
        <td><b>${saldoTxt(r)}</b></td></tr>`; }).join("");
      return `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Jahressummen</div>
        <table><tr><th>Jahr</th><th>Bezug</th><th>Einsp.</th><th>Saldo</th></tr>${body}</table>
        <div class="sub">kWh · % = zum Vorjahr (laufendes Jahr: gleicher Stichtag)</div>`;
    }
    const body = rows.map((r, i) => {
      const { pB, pE } = prevOf(r, i), ratio = r.b != null && r.b > 0 && r.e != null ? r.e / r.b : null;
      return `<tr>
        <td class="yr">${r.yy}${r.partial ? ' <span class="neutral" style="font-weight:400;font-size:11px">bis heute</span>' : ""}</td>
        <td>${fmt(r.b, 0)}<span class="mini" style="width:${(((r.b || 0) / maxB) * 40).toFixed(0)}px;background:#b22222"></span></td>
        <td>${pctCell(pct(r.b, pB), true)}</td>
        <td>${fmt(r.e, 0)}<span class="mini" style="width:${(((r.e || 0) / maxE) * 40).toFixed(0)}px;background:#228b22"></span></td>
        <td>${pctCell(pct(r.e, pE), false)}</td>
        <td><b>${saldoTxt(r)}</b></td>
        <td>${ratio == null ? "–" : fmt(ratio, 1) + " : 1"}</td></tr>`;
    }).join("");
    return `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Jahressummen</div>
      <div class="scroll"><table>
        <tr><th>Jahr</th><th>Bezug kWh</th><th>Δ Vorjahr</th><th>Einspeisung kWh</th><th>Δ Vorjahr</th><th>Saldo kWh</th><th>Einsp. : Bezug</th></tr>
        ${body}
      </table></div>
      <div class="sub">Δ im laufenden Jahr gegenüber dem gleichen Stichtag des Vorjahres · Saldo = Einspeisung − Bezug</div>`;
  }
}

/* =================== Vertrag (strom-vertrag-card) =================== */
const H = {
  b_start: "", p_start: "", stichtag: "",
  b_ap: "", b_ap_alt: "",
  b_gp: "", b_gp_alt: "", b_wechsel: "",
  b_ab: "", b_ab_tag: "", b_ab_int: "",
  b_ab_korr: "",
  p_v: "", p_v_alt: "", p_wechsel: "",
  p_ab: "", p_ab_tag: "", p_ab_int: "",
  p_ab_korr: "",
  s_b_kwh: "", s_b_kosten: "", s_b_ab: "", s_b_saldo: "",
  s_p_kwh: "", s_p_verg: "", s_p_ab: "", s_p_saldo: "",
};
class VBase extends Base {
  get H() { return { ...H, ...((this._config && this._config.helfer) || {}) }; }
  static get defaults() { return { bezug: "", einspeisung: "", jahre: 3, historie: [] }; }
  _start() { return new Date(new Date().getFullYear() - (Math.min(30, Math.max(3, Math.round(Number(this._config.jahre)) || 3)) + 2), 0, 1); }
  _st(id) { const s = this._hass && this._hass.states[id]; return s ? s.state : null; }
  _num(id, d = null) { return num(this._hass, id) ?? d; }
  _opt(id, d) { return isSet(id) ? num(this._hass, id) ?? NaN : d; }   // Feld leer = Vorgabe; eingetragen, aber ohne Wert = nicht berechenbar
  _attr(id, a) { const s = this._hass && this._hass.states[id]; return s ? zahl(s.attributes[a]) : null; }
  _series() { const c = this._config, r = (id) => staende(this._raw[id], kwh(this._hass, id)); return { b: r(c.bezug), e: r(c.einspeisung) }; }
  _ctx() {
    const bStart = parseDate(this._st(this.H.b_start)), pStart = isSet(this.H.p_start) ? parseDate(this._st(this.H.p_start)) : bStart;
    if (!bStart || !pStart) return null;
    return {
      /* v1.3.4: alter Preis ohne Wert = "ohne Daten" statt 0 ct (die Monate davor waeren sonst kostenlos) */
      t0: today0(), now: Date.now(), bStart, pStart,
      bEnd: vortag(addYears(bStart, 1)), pEnd: vortag(addYears(pStart, 1)),   /* v1.3.4: Kalendertag statt minus 24 h (Zeitumstellung) */
      stichtag: parseDate(this._st(this.H.stichtag)),
      ap: this._num(this.H.b_ap), apAlt: this._num(this.H.b_ap_alt), gp: this._num(this.H.b_gp), gpAlt: this._num(this.H.b_gp_alt),
      bWechsel: parseDate(this._st(this.H.b_wechsel)), v: this._num(this.H.p_v), vAlt: this._num(this.H.p_v_alt), pWechsel: parseDate(this._st(this.H.p_wechsel)),
    };
  }
  _priceAt(d, start, wechsel, alt, neu) { return wechsel && wechsel > start && d < wechsel ? alt : neu; }
  _factor(pts, start, ziel, now) {
    const tz = new Date(ziel.getFullYear(), ziel.getMonth(), ziel.getDate() + 1).getTime(), tn = now;   /* v1.5.3: bis Mitternacht, nicht plus 24 h (Zeitumstellung) */
    /* v1.5.4: Ziel schon vorbei, der neue Abrechnungsbeginn fehlt noch: Die Helfer zaehlen bis jetzt, minus = was nach dem Ziel dazukam */
    if (tz <= tn) return { f: 1, minus: zuwachs(pts, Math.max(tz, start.getTime()), tn) ?? NaN, how: "ist" };
    const ps = vorjahrMs(start), prevNow = zuwachs(pts, ps, vorjahrMs(tn)), prevZiel = zuwachs(pts, ps, vorjahrMs(tz));
    if (prevNow != null && prevZiel != null && prevNow > 0.5 && prevZiel >= prevNow) return { f: prevZiel / prevNow, how: "vj", ant: prevNow / prevZiel };
    const dn = Math.max(1, (tn - start.getTime()) / DAY);
    return { f: (tz - start.getTime()) / DAY / dn, how: "linear" };
  }
  _forecast(s, c, ziel) {
    if (!ziel) return null;
    const zEnd = new Date(ziel.getTime());
    const bKwh = kwh(this._hass, this.H.s_b_kwh), bKosten = this._num(this.H.s_b_kosten);
    const bAp = this._attr(this.H.s_b_kosten, "arbeitspreis_anteil"), bGp = this._attr(this.H.s_b_kosten, "grundpreis_anteil");
    let bez = null;
    if (bKwh != null && bKosten != null && c.ap != null && c.gp != null && this._num(this.H.b_ab) != null) {
      const fb = this._factor(s.b, c.bStart, zEnd, c.now), kwhZ = bKwh * fb.f - (fb.minus ?? 0);
      const restTage = Math.round((zEnd.getTime() - c.t0.getTime()) / DAY) + 1;   /* nach dem Ziel negativ: Grundpreis der Tage danach geht wieder ab */
      const kosten = (bAp != null && bGp != null ? bAp + bGp : bKosten) + ((kwhZ - bKwh) * c.ap) / 100 + (c.gp * restTage) / 365;
      const ab = abschlaege(c.bStart, zEnd, this._st(this.H.b_ab_int), this._num(this.H.b_ab, 0), this._opt(this.H.b_ab_tag, 1)) + this._opt(this.H.b_ab_korr, 0);
      bez = { kwh: kwhZ, kosten, ab, saldo: ab - kosten, how: fb.how, ant: fb.ant };
    }
    const pKwh = kwh(this._hass, this.H.s_p_kwh), pVerg = this._num(this.H.s_p_verg);
    let pv = null;
    if (pKwh != null && pVerg != null && c.v != null && this._num(this.H.p_ab) != null) {
      const fp = this._factor(s.e, c.pStart, zEnd, c.now), kwhZ = pKwh * fp.f - (fp.minus ?? 0), verg = pVerg + ((kwhZ - pKwh) * c.v) / 100;
      const ab = abschlaege(c.pStart, zEnd, this._st(this.H.p_ab_int), this._num(this.H.p_ab, 0), this._opt(this.H.p_ab_tag, 1)) + this._opt(this.H.p_ab_korr, 0);
      pv = { kwh: kwhZ, verg, ab, saldo: verg - ab, how: fp.how, ant: fp.ant };
    }
    return { bez, pv, ges: bez && pv ? bez.saldo + pv.saldo : null };
  }
  draw(compact) {
    const c = this._ctx();
    if (!c) return `<div class="err">Abrechnungsbeginn (${esc(parseDate(this._st(this.H.b_start)) ? this.H.p_start : this.H.b_start)}) fehlt oder ist kein gültiges Datum.</div>`;
    const s = this._series();
    return this.part(s, c, compact) + this._rueck([["Bezug", s.b], ["Einspeisung", s.e]], this._ab(c));
  }
  _ab(c) { return addYears(c.bStart, -1); }
  /* v1.5.3: Steht bei Preiswechsel oder Stichtag ein unmoegliches Datum, sagt es die Karte, die damit rechnet (sonst gaelte still der neue Preis fuer alle Monate) */
  static get daten() { return []; }
  _hinweise() {
    const h = this.H, L = this.constructor.daten.map(([k, name]) => [name, this._st(h[k])]).filter(([, t]) => /^\d{4}-\d\d-\d\d/.test(t) && !parseDate(t));
    return [...super._hinweise(), ...L.map(([name, t]) => `${name}: „${esc(t)}“ ist kein gültiges Datum und zählt nicht`)];
  }
  _pctCell(cur, prev, lowerGood) {
    if (cur == null || prev == null || prev <= 0.05) return `<span class="neutral">–</span>`;
    const p = ((cur - prev) / prev) * 100, good = lowerGood ? p < 0 : p > 0, cls = Math.abs(p) < 1 ? "neutral" : good ? "good" : "bad";
    return `<span class="${cls}">${vz(p, 0, "%")}</span>`;
  }
  _signed(v, d = 2) { return vz(v, d, "€"); }
  _cls(v) { return v == null || isNaN(v) ? "neutral" : v >= 0 ? "good" : "bad"; }
}
class VSaldo extends VBase {
  static get daten() { return [["stichtag", "Stichtag"]]; }
  part(s, c, compact) {
    const fS = this._forecast(s, c, c.stichtag && c.stichtag > c.t0 ? c.stichtag : null), fE = this._forecast(s, c, c.bEnd);
    /* v1.3.5: wenig vom Vorjahr „verbraucht“ = grosser Hebel (3 % -> Faktor 33): Zahl als unsicher kennzeichnen */
    const howTxt = (o) => { const h = o && o.how; return `${h === "vj" ? "nach Vorjahresverlauf" : h === "linear" ? "linear (kein Vorjahr)" : h === "ist" ? "bis zum Vertragsende" : ""}${unsicher(o) ? ` · <b class="bad">noch unsicher</b> (im Vorjahr fielen bis heute erst ${fmt(o.ant * 100, 0)} % an)` : ""}`; };
    const bKwh = kwh(this._hass, this.H.s_b_kwh), pKwh = kwh(this._hass, this.H.s_p_kwh);
    const bPrev = zuwachs(s.b, vorjahrMs(c.bStart), vorjahrMs(c.now)), pPrev = zuwachs(s.e, vorjahrMs(c.pStart), vorjahrMs(c.now));
    const bSaldo = this._num(this.H.s_b_saldo), pSaldo = this._num(this.H.s_p_saldo), ges = bSaldo != null && pSaldo != null ? bSaldo + pSaldo : null;
    const fcRows = (key, field, lblPos, lblNeg) => {
      const rows = [];
      if (fS && fS[key]) rows.push([`zum ${dtiny(c.stichtag)}`, fS[key][field] ?? fS[key]]);
      if (fE && fE[key]) rows.push([`zum ${dtiny(c.bEnd)} (Jahr)`, fE[key][field] ?? fE[key]]);
      return rows.map(([l, v]) => `<div class="row"><span class="lbl">${l}</span><span class="v ${this._cls(v)}">${this._signed(v, 0)} <span class="note">${v == null || isNaN(v) ? "nicht berechenbar" : v >= 0 ? lblPos : lblNeg}</span></span></div>`).join("");
    };
    const bAp = this._attr(this.H.s_b_kosten, "arbeitspreis_anteil"), bGp = this._attr(this.H.s_b_kosten, "grundpreis_anteil");
    const days = Math.round((c.t0 - c.bStart) / DAY), total = Math.round((c.bEnd - c.bStart) / DAY) + 1, vorbei = days >= total, pct = Math.min(100, Math.max(0, (days / total) * 100));
    const row = (l, v, e) => `<div class="row"${e ? ` data-e="${esc(e)}" style="cursor:pointer"` : ""}><span class="lbl">${l}</span><span class="v">${v}</span></div>`;
    const tB = `<div class="tile">
      <h4><ha-icon icon="mdi:transmission-tower-import"></ha-icon>Bezug 180 · Stromvertrag</h4>
      ${row(`Verbrauch seit ${dtiny(c.bStart)}`, `${fmt(bKwh, kwhD(bKwh))} kWh`, this.H.s_b_kwh)}
      ${row("zum Vorjahr", `${this._pctCell(bKwh, bPrev, true)} <span class="note">(${fmt(bPrev, kwhD(bPrev))})</span>`)}
      ${row(`Arbeitspreis ${fmt(c.ap, 2)} ct`, eur(bAp), this.H.s_b_kosten)}
      ${row(`Grundpreis ${fmt(c.gp, 2)} €/a`, eur(bGp), this.H.s_b_kosten)}
      ${row("Abschläge gezahlt", eur(this._num(this.H.s_b_ab)), this.H.s_b_ab)}
      <div class="hero row" data-e="${esc(this.H.s_b_saldo)}" style="cursor:pointer"><span class="lbl">${bSaldo != null && bSaldo < 0 ? "Nachzahlung heute" : "Guthaben heute"}</span><span class="big ${this._cls(bSaldo)}">${this._signed(bSaldo)}</span></div>
      <div class="fc"><div class="note">Hochrechnung ${howTxt(fE && fE.bez)}</div>${fcRows("bez", "saldo", "Guthaben", "Nachzahlung")}</div>
    </div>`;
    const tP = `<div class="tile">
      <h4><ha-icon icon="mdi:transmission-tower-export"></ha-icon>Einspeisung 280 · PV</h4>
      ${row(`Eingespeist seit ${dtiny(c.pStart)}`, `${fmt(pKwh, kwhD(pKwh))} kWh`, this.H.s_p_kwh)}
      ${row("zum Vorjahr", `${this._pctCell(pKwh, pPrev, false)} <span class="note">(${fmt(pPrev, kwhD(pPrev))})</span>`)}
      ${row(`Vergütung ${fmt(c.v, 2)} ct`, eur(this._num(this.H.s_p_verg)), this.H.s_p_verg)}
      ${row("Abschläge erhalten", eur(this._num(this.H.s_p_ab)), this.H.s_p_ab)}
      ${row("&nbsp;", "&nbsp;")}
      <div class="hero row" data-e="${esc(this.H.s_p_saldo)}" style="cursor:pointer"><span class="lbl">${pSaldo != null && pSaldo < 0 ? "zu viel erhalten" : "Versorger schuldet noch"}</span><span class="big ${this._cls(pSaldo)}">${this._signed(pSaldo)}</span></div>
      <div class="fc"><div class="note">Hochrechnung ${howTxt(fE && fE.pv)}</div>${fcRows("pv", "saldo", "Versorger zahlt", "zurück")}</div>
    </div>`;
    const gRow = (l, f) => (f && f.ges != null ? `<div class="row"><span class="lbl">${l}</span><span class="v ${this._cls(f.ges)}">${this._signed(f.ges, 0)}</span></div>` : "");
    const vgN = this._num(this.H.s_p_verg), koN = this._num(this.H.s_b_kosten), net = vgN == null || koN == null ? null : vgN - koN;   /* fehlt eine Seite: "–" statt halber Rechnung */
    const tG = `<div class="tile">
      <h4><ha-icon icon="mdi:scale-balance"></ha-icon>Gesamt · Bezug + PV</h4>
      <div class="row" style="flex-wrap:wrap"><span class="lbl">Abrechnungsjahr</span><span class="v" style="margin-left:auto">${dshort(c.bStart)} – ${dshort(c.bEnd)}</span></div>
      <div class="bar"><div style="width:${pct.toFixed(1)}%"></div></div>
      <div class="row">${vorbei ? `<span class="note bad">vorbei seit ${dtiny(addYears(c.bStart, 1))}</span><span class="note">neuen Beginn eintragen</span>` : `<span class="note">Tag ${days + 1} von ${total}</span><span class="note">noch ${total - days - 1} Tage</span>`}</div>
      <div class="row"><span class="lbl">Netto (Vergütung − Kosten)</span><span class="v ${this._cls(net)}">${this._signed(net)}</span></div>
      <div class="hero row"><span class="lbl">Saldo heute</span><span class="big ${this._cls(ges)}">${this._signed(ges)}</span></div>
      <div class="fc"><div class="note">bei Zwischenabrechnung${unsicher(fE && fE.pv) || unsicher(fE && fE.bez) ? ` · <b class="bad">noch unsicher</b>` : ""}</div>${gRow(`zum ${dtiny(c.stichtag)}`, fS)}${gRow(`zum ${dtiny(c.bEnd)} (Jahr)`, fE)}</div>
    </div>`;
    return `<div class="title"><ha-icon icon="mdi:file-document-outline"></ha-icon>Vertragsübersicht</div>
      <div class="tiles" style="--tmin:230px;--tcomp:1fr">${tB}${tP}${tG}</div>
      <div class="sub">+ = zu deinen Gunsten · Hochrechnung: bisherige Menge × Verlauf des Vorjahres, Preise aktuell${compact ? "" : " · Stichtag über „Stichtag Zwischenabrechnung“ einstellbar"}</div>`;
  }
}
class VMonate extends VBase {
  static get daten() { return [["b_wechsel", "Preiswechsel Bezug"], ["p_wechsel", "Preiswechsel Einspeisung"]]; }
  part(s, c, compact) {
    const segs = [];
    let a = new Date(c.bStart);
    const ende = addYears(c.bStart, 1);   /* v1.5.3: danach ist Schluss (vorher wiederholte sich die letzte Zeile bis zur vierzehnten) */
    while (a <= c.t0 && a < ende) {
      const next = new Date(a.getFullYear(), a.getMonth() + 1, 1), endExcl = new Date(Math.min(next.getTime(), ende.getTime()));
      segs.push({ a, b: endExcl });
      a = endExcl;
    }
    const nowT = c.now, sum = { b: null, bV: null, bP: null, e: null, eV: null, eP: null, k: null, v: null, n: null, miss: 0 };   /* bV/eV: nur Monate, zu denen es ein Vorjahr gibt; n: nur Monate mit beiden Seiten */
    const rows = segs.map((sg) => {
      const cur = sg.b.getTime() > nowT, t1 = cur ? nowT : sg.b.getTime(), tA = sg.a.getTime();
      const b = zuwachs(s.b, tA, t1), e = zuwachs(s.e, tA, t1);
      const bP = zuwachs(s.b, vorjahrMs(sg.a), vorjahrMs(t1)), eP = zuwachs(s.e, vorjahrMs(sg.a), vorjahrMs(t1));
      /* v1.3.4: Preiswechsel mitten im Monat – Monat am Wechseltag teilen (vorher galt der alte Preis bis zum Monatsende) */
      const teile = (w) => { const x = w ? w.getTime() : 0; return x > tA && x < t1 ? [[tA, x], [x, t1]] : [[tA, t1]]; };
      const summe = (w, f) => teile(w).reduce((a, [x0, x1]) => { const y = a == null ? null : f(new Date(x0), x0, x1); return y == null ? null : a + y; }, 0);
      const k = b == null ? null : summe(c.bWechsel, (d, x0, x1) => { const ap = this._priceAt(d, c.bStart, c.bWechsel, c.apAlt, c.ap), gp = this._priceAt(d, c.bStart, c.bWechsel, c.gpAlt, c.gp), m = zuwachs(s.b, x0, x1); return ap == null || gp == null || m == null ? null : (m * ap) / 100 + (gp * (x1 - x0)) / DAY / 365; });
      const vg = e == null ? null : summe(c.pWechsel, (d, x0, x1) => { const v = this._priceAt(d, c.pStart, c.pWechsel, c.vAlt, c.v), m = zuwachs(s.e, x0, x1); return v == null || m == null ? null : (m * v) / 100; });
      if (k == null || vg == null) sum.miss++; else sum.n = plus(sum.n, vg - k);
      sum.b = plus(sum.b, b); sum.e = plus(sum.e, e); sum.k = plus(sum.k, k); sum.v = plus(sum.v, vg);
      if (b != null && bP != null) { sum.bV = plus(sum.bV, b); sum.bP = plus(sum.bP, bP); }
      if (e != null && eP != null) { sum.eV = plus(sum.eV, e); sum.eP = plus(sum.eP, eP); }
      const partial = sg.a.getDate() !== 1;
      const lbl = `${MON[sg.a.getMonth()]} ${String(sg.a.getFullYear()).slice(2)}${partial ? ` <span class="note">ab ${sg.a.getDate()}.</span>` : ""}${cur ? ` <span class="note">bis heute</span>` : ""}`;
      return { lbl, cur, b, bP, e, eP, k, vg };
    });
    const net = (r) => (r.k == null || r.vg == null ? null : r.vg - r.k);
    if (compact) {
      const body = rows.map((r) => `<tr class="${r.cur ? "cur" : ""}"><td>${r.lbl}</td>
        <td>${fmt(r.b, kwhD(r.b))}<span class="d">${this._pctCell(r.b, r.bP, true)}</span></td>
        <td>${fmt(r.e, kwhD(r.e))}<span class="d">${this._pctCell(r.e, r.eP, false)}</span></td>
        <td><b class="${this._cls(net(r))}">${this._signed(net(r), 0)}</b></td></tr>`).join("");
      return `<div class="title"><ha-icon icon="mdi:calendar-month"></ha-icon>Abrechnungsjahr ${dshort(c.bStart)}</div>
        <table><tr><th>Monat</th><th>Bezug</th><th>Einsp.</th><th>Netto</th></tr>${body}
        <tr class="sum"><td>Summe${sum.miss ? ` <span class="note bad" title="Monate ohne Zählerdaten zählen nicht mit">${sum.miss} Mon. ohne Daten</span>` : ""}</td><td>${fmt(sum.b, kwhD(sum.b))}<span class="d">${this._pctCell(sum.bV, sum.bP, true)}</span></td>
        <td>${fmt(sum.e, 0)}<span class="d">${this._pctCell(sum.eV, sum.eP, false)}</span></td><td>${this._signed(sum.n, 0)}</td></tr></table>
        <div class="sub">kWh · % = gleicher Zeitraum Vorjahr · Netto = Vergütung − Kosten (inkl. Grundpreis)</div>`;
    }
    const body = rows.map((r) => `<tr class="${r.cur ? "cur" : ""}"><td>${r.lbl}</td>
      <td>${fmt(r.b, kwhD(r.b))}</td><td>${this._pctCell(r.b, r.bP, true)}</td><td>${eur(r.k)}</td>
      <td>${fmt(r.e, kwhD(r.e))}</td><td>${this._pctCell(r.e, r.eP, false)}</td><td>${eur(r.vg)}</td>
      <td><b class="${this._cls(net(r))}">${this._signed(net(r))}</b></td></tr>`).join("");
    return `<div class="title"><ha-icon icon="mdi:calendar-month"></ha-icon>Abrechnungsjahr ${dshort(c.bStart)} – ${dshort(c.bEnd)} · Monate</div>
      <div class="scroll"><table>
        <tr><th></th><th class="grp" colspan="3">Bezug 180</th><th class="grp" colspan="3">Einspeisung 280</th><th></th></tr>
        <tr><th>Monat</th><th>kWh</th><th>Δ Vorjahr</th><th>Kosten</th><th>kWh</th><th>Δ Vorjahr</th><th>Vergütung</th><th>Netto</th></tr>
        ${body}
        <tr class="sum"><td>Summe${sum.miss ? ` <span class="note bad" title="Monate ohne Zählerdaten zählen nicht mit">${sum.miss} Mon. ohne Daten</span>` : ""}</td><td>${fmt(sum.b, kwhD(sum.b))}</td><td>${this._pctCell(sum.bV, sum.bP, true)}</td><td>${eur(sum.k)}</td>
          <td>${fmt(sum.e, 0)}</td><td>${this._pctCell(sum.eV, sum.eP, false)}</td><td>${eur(sum.v)}</td><td>${this._signed(sum.n)}</td></tr>
      </table></div>
      <div class="sub">Kosten inkl. anteiligem Grundpreis · Δ = gleicher Zeitraum im Vorjahr (laufender Monat bis zum gleichen Tag) · Netto = Vergütung − Kosten</div>`;
  }
}
class VJahre extends VBase {
  _ab(c) { return addYears(c.bStart, -1 - Math.max(1, Math.min(6, parseInt(this._config.jahre, 10) || 3))); }
  part(s, c, compact) {
    const n = Math.max(1, Math.min(6, parseInt(this._config.jahre, 10) || 3));
    const hist = Array.isArray(this._config.historie) ? this._config.historie : [];
    const histFor = (start) => hist.find((h) => { const v = parseDate(String((h && h.von) || "")); return v && Math.abs(v - start) < 3 * DAY; });
    const fE = this._forecast(s, c, c.bEnd), vorbei = c.now >= addYears(c.bStart, 1).getTime(), stand = (vorbei && fE && fE.bez) || {}, years = [];   /* v1.5.4: vorbei = Abrechnungsjahr zu Ende, seine Zeile endet dort */
    for (let i = n; i >= 0; i--) {
      const a = addYears(c.bStart, -i), bExcl = addYears(c.bStart, -i + 1), cur = i === 0, t1 = Math.min(c.now, bExcl.getTime());
      const b = zuwachs(s.b, a.getTime(), t1), e = zuwachs(s.e, a.getTime(), t1);
      const pa = vorjahrMs(a), pt1 = cur ? vorjahrMs(t1) : a.getTime();
      years.push({ a, cur, b, e, bP: zuwachs(s.b, pa, pt1), eP: zuwachs(s.e, pa, pt1), h: histFor(a) });
    }
    const lbl = (y) => `${String(y.a.getFullYear()).slice(2)}/${String(y.a.getFullYear() + 1).slice(2)}`;
    const kostenCell = (y) => (y.cur ? (vorbei ? eur(stand.kosten, 0) : eur(this._num(this.H.s_b_kosten), 0) + ' <span class="note">bisher</span>') : y.h && y.h.kosten != null ? eur(+y.h.kosten, 0) : "–");
    const abCell = (y) => (y.cur ? (vorbei ? eur(stand.ab, 0) : eur(this._num(this.H.s_b_ab), 0) + ' <span class="note">bisher</span>') : y.h && y.h.abschlaege != null ? eur(+y.h.abschlaege, 0) : "–");
    const ergCell = (y) => {
      if (y.cur) return fE && fE.bez ? `<b class="${this._cls(fE.bez.saldo)}">${this._signed(fE.bez.saldo, 0)}</b> <span class="note">${vorbei ? "vorl." : "Prognose"}</span>` : "–";
      if (!y.h || y.h.saldo == null) return "–";
      return `<b class="${this._cls(+y.h.saldo)}">${this._signed(+y.h.saldo, 0)}</b>${y.h.vorlaeufig ? ' <span class="note">vorl.</span>' : ""}`;
    };
    const apCell = (y) => (y.cur ? `${fmt(c.ap, 2)}` : y.h && y.h.arbeitspreis_ct != null ? fmt(+y.h.arbeitspreis_ct, 2) : "–");
    const pvLine = fE && fE.pv ? `PV ${lbl(years[years.length - 1])}: Versorger zahlt zum ${dtiny(c.bEnd)} voraussichtlich noch ${eur(fE.pv.saldo, 0)}${unsicher(fE.pv) ? " (noch unsicher)" : ""}` : "";
    if (compact) {
      const body = years.map((y) => `<tr class="${y.cur ? "cur" : ""}">
        <td><b>${lbl(y)}</b>${y.cur && !vorbei ? '<span class="d neutral">bis heute</span>' : ""}</td>
        <td>${fmt(y.b, 0)}<span class="d">${this._pctCell(y.b, y.bP, true)}</span></td>
        <td>${fmt(y.e, 0)}<span class="d">${this._pctCell(y.e, y.eP, false)}</span></td>
        <td>${ergCell(y)}</td></tr>`).join("");
      return `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Abrechnungsjahre</div>
        <table><tr><th>Jahr</th><th>Bezug</th><th>Einsp.</th><th>Ergebnis</th></tr>${body}</table>
        <div class="sub">kWh · Ergebnis Bezug laut Rechnung (+ Guthaben / − Nachzahlung)${pvLine ? "<br>" + pvLine : ""}</div>`;
    }
    const body = years.map((y) => `<tr class="${y.cur ? "cur" : ""}">
      <td><b>${lbl(y)}</b> <span class="note">${dtiny(y.a)}</span></td>
      <td>${fmt(y.b, 0)}</td><td>${this._pctCell(y.b, y.bP, true)}</td>
      <td>${fmt(y.e, 0)}</td><td>${this._pctCell(y.e, y.eP, false)}</td>
      <td>${apCell(y)}</td><td>${kostenCell(y)}</td><td>${abCell(y)}</td><td>${ergCell(y)}</td></tr>`).join("");
    return `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Abrechnungsjahre im Vergleich</div>
      <div class="scroll"><table>
        <tr><th></th><th class="grp" colspan="2">Bezug 180</th><th class="grp" colspan="2">Einspeisung 280</th><th class="grp" colspan="4">Stromrechnung</th></tr>
        <tr><th>Jahr</th><th>kWh</th><th>Δ</th><th>kWh</th><th>Δ</th><th>ct/kWh</th><th>Kosten</th><th>Abschläge</th><th>Ergebnis</th></tr>
        ${body}
      </table></div>
      <div class="sub">Abrechnungsjahr ${dtiny(c.bStart)}–${dtiny(c.bEnd)} · Δ laufendes Jahr = gleicher Stichtag Vorjahr · Rechnungswerte aus der Historie, + Guthaben / − Nachzahlung${pvLine ? " · " + pvLine : ""}</div>`;
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const ENT = { entity: { domain: "sensor" } };
const SE = [f("bezug", "Zähler Bezug (180)", ENT), f("einspeisung", "Zähler Einspeisung (280)", ENT)];
const SEV = [...SE, f("helfer", "Vertrags-Helfer (YAML: b_start, p_start, stichtag, b_ap, b_gp, b_ab, b_ab_tag, b_ab_int, p_v, p_ab, …, s_b_kwh, s_b_kosten, s_b_ab, s_b_saldo, s_p_…)", OBJ)];
const LIST = [
  ["strom-jahr-kpi", JahrKpi, "Strom Jahr: Kennzahlen", SE],
  ["strom-jahr-monate", JahrMonate, "Strom Jahr: Monate", [f("metric", "Zähler", SEL([["bezug", "Bezug 1.8.0"], ["einspeisung", "Einspeisung 2.8.0"]])), ...SE]],
  ["strom-jahr-jahre", JahrJahre, "Strom Jahr: Jahressummen", SE],
  ["vertrag-saldo", VSaldo, "Vertrag: Saldo & Hochrechnung", SEV],
  ["vertrag-monate", VMonate, "Vertrag: Monate", SEV],
  ["vertrag-jahre", VJahre, "Vertrag: Abrechnungsjahre", [...SEV, f("jahre", "Vorjahre", NUM(1, 6)),
    f("historie", "Rechnungs-Historie (YAML: zeitraum, von, kwh, arbeitspreis_ct, grundpreis_jahr, kosten, abschlaege, saldo, vorlaeufig)", OBJ)]],
];
for (const [type, K, label, fields] of LIST) REG.melde(type, K, { label, fields }, type === "strom-jahr-monate" ? {} : { req: ["bezug", "einspeisung"] });

});

/* ===== energie-atlas-solar ===== */
/* energie-atlas-solar – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, num, unit, F_W, F_KWH, pw: numP, kwh: numE, ztext, fmtN, fmtW, fmtKwh, hhmm, midnight, socColor, historie, FARBE, dauer, speicher, WTAG, RUHE_W, schnitt } = REG.util;
const C = FARBE;

/* Summe mehrerer Leistungen in W; fehlt eine davon, gibt es keine Summe (PV-Eingaenge minus Ausgang waere sonst falsch): [[Entitaet, Faktor], …]. Faktor = Vorzeichen oder Anteil; ein eingetragener Faktor, der genau die Einheit
   umrechnet (kW: 1000), gilt als erledigt – die Einheit kennt der Atlas selbst */
const KILO = (f) => [1000, 1e6, 0.001, 1e-6].includes(Math.abs(f));
const sumPow = (hass, list) => {
  if (!list) return null;
  let t = 0, ok = false;
  for (const [id, f0] of list) { if (!isSet(id)) continue; const v = num(hass, id), f = f0 == null || f0 === "" ? 1 : Number(f0) || 0, kennt = F_W[unit(hass, id)]; if (v != null) { t += v * (kennt ? (KILO(f) ? Math.sign(f) : f) * kennt : f); ok = true; } else return null; }
  return ok ? t : null;
};
const dur = (ms) => {
  const m = Math.max(0, Math.round(ms / 60e3));
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60);
  if (hh < 24) return `${hh} h ${String(m % 60).padStart(2, "0")} min`;
  return `${Math.floor(hh / 24)} d ${hh % 24} h`;
};
const when = (t) => {
  const d = new Date(t), a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  const dd = Math.round((b - a) / 864e5), hm = hhmm(d);
  return dd === 0 ? hm : dd === 1 ? `morgen ${hm}` : dd === -1 ? `gestern ${hm}` : `${d.getDate()}.${d.getMonth() + 1}. ${hm}`;
};
// Mondhoehe in Grad (vereinfachter SunCalc-Rechenweg, ~1 Grad genau)
const moonAlt = (date, lat, lng) => {
  const r = Math.PI / 180, e = r * 23.4397, d = date.valueOf() / 864e5 - 0.5 + 2440588 - 2451545;
  const L = r * (218.316 + 13.176396 * d), M = r * (134.963 + 13.064993 * d), F = r * (93.272 + 13.22935 * d);
  const l = L + r * 6.289 * Math.sin(M), b = r * 5.128 * Math.sin(F);
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const H = r * (280.16 + 360.9856235 * d) + r * lng - ra, phi = r * lat;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / r;
};

const BASE_CSS = stil("grund", "werte", "diagramm", "legende", "bidi") + `
  .title .tv { margin-left:auto; font-weight:700; }
  .title.split { justify-content:flex-start; }
  .tip { background: rgba(var(--ea-krgb,255,255,255),0.88); }
  .legend i { height:4px; }
`;

class SlcBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
}

/* ---------------- slc-sun: Sonnenbogen + Kennzahlen ---------------- */
class SlcSun extends SlcBase {
  static get defaults() {
    return {
      solar: "",
      sun: "sun.sun",
      kwp: 22,
      gauge_max: 10000,
      pv_min: 20,
      grid: "",
      storage_net: "",
      storage_out_extra: ["", "", ""],
      storage_max: 5000,
      today: "",
      week: "",
      export_today: "",
      autarky: "",
      selfuse: "",
      status: "",
      share_solar: "",
      share_batt: "",
      share_grid: "",
    };
  }
  static get throttle() { return 1500; }
  static get css() {
    return stil("kennzahl") + `
    .hero { display:grid; grid-template-columns: 1fr 1fr; gap:14px; align-items:stretch; }
    .compact .hero { grid-template-columns: 1fr; gap:10px; }
    .arcbox { position:relative; padding:6px 6px 10px; display:flex; flex-direction:column; justify-content:center; }
    .arcbox .arcin { position:relative; width:100%; max-width:440px; margin:0 auto; }
    .arcbox svg { width:100%; height:auto; display:block; overflow:visible; }
    .center { position:absolute; left:0; right:0; bottom:4%; text-align:center; pointer-events:none; }
    .big { font-size:40px; font-weight:800; letter-spacing:-0.5px; line-height:1.05; }
    .compact .big { font-size:32px; }
    .bl { font-size:13px; opacity:.75; margin-top:2px; }
    .util { display:inline-block; margin-top:6px; font-size:12px; padding:2px 10px; border-radius:10px; background: rgba(224,160,0,0.18); }
    .times { display:flex; justify-content:space-between; font-size:12px; padding:0 4px; margin:4px auto 0; width:100%; max-width:470px; box-sizing:border-box; }
    .times span { display:inline-flex; align-items:center; gap:4px; }
    .times ha-icon { --mdc-icon-size:16px; color:${C.solar}; }
    .status { padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .status .st { font-size:17px; font-weight:700; }
    .mix { padding:10px 12px; }
    .mixbar { display:flex; height:12px; border-radius:6px; overflow:hidden; background: var(--ea-tr,rgba(0,0,0,0.08)); margin:6px 0 6px; }
    .mixbar i { display:block; height:100%; transition: width .6s; }
    .mixl { display:flex; justify-content:space-between; font-size:12px; }
    .mixl span { display:inline-flex; align-items:center; gap:5px; }
    .mixl b { width:8px; height:8px; border-radius:50%; display:inline-block; }
    .ring { transition: all .6s; }
    .kpi .kl small { opacity:.8; }
    @keyframes slcpulse { 0%,100% { opacity:.55 } 50% { opacity:.95 } }
    .halo { animation: slcpulse 3.5s ease-in-out infinite; }
    
    `;
  }
  _build() {
    this.box.innerHTML = `
      <div class="hero">
        <div class="inner arcbox"><div class="arcin">
          <svg viewBox="0 0 300 156" id="svg">
            <defs>
              <linearGradient id="g-arc" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stop-color="#f7c948"/><stop offset=".5" stop-color="${C.sun}"/><stop offset="1" stop-color="#e86a1c"/>
              </linearGradient>
              <radialGradient id="g-sun"><stop offset="0" stop-color="#fff6c8"/><stop offset=".45" stop-color="${C.sun}"/><stop offset="1" stop-color="${C.sun}" stop-opacity="0"/></radialGradient>
              <radialGradient id="g-moon"><stop offset="0" stop-color="#eef3ff"/><stop offset=".4" stop-color="#c9d6f5" stop-opacity=".7"/><stop offset="1" stop-color="#9fb3d9" stop-opacity="0"/></radialGradient>
              <linearGradient id="g-night" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stop-color="#5b6d99"/><stop offset=".5" stop-color="#9fb3d9"/><stop offset="1" stop-color="#c9d6f5"/>
              </linearGradient>
              <clipPath id="mclip"><circle r="9"/></clipPath>
              <linearGradient id="g-gauge" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stop-color="#ffe08a"/><stop offset=".6" stop-color="${C.solar}"/><stop offset="1" stop-color="#e86a1c"/>
              </linearGradient>
              <linearGradient id="g-batt" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stop-color="#b7d3ff"/><stop offset=".6" stop-color="#4a8fe6"/><stop offset="1" stop-color="${C.batt}"/>
              </linearGradient>
              <linearGradient id="g-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stop-color="${C.sun}" stop-opacity=".28"/><stop offset="1" stop-color="${C.sun}" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <line x1="6" x2="294" y1="150" y2="150" style="stroke:var(--ea-schrift)" stroke-opacity="0.25" stroke-width="1"/>
            <path d="M20 150 A130 130 0 0 1 280 150" fill="none" style="stroke:var(--ea-schrift)" stroke-opacity="0.15" stroke-width="2" stroke-dasharray="2 5"/>
            <path id="fillarea" d="" fill="url(#g-fill)"/>
            <path d="M44 150 A106 106 0 0 1 256 150" fill="none" style="stroke:var(--ea-schrift)" stroke-opacity="0.08" stroke-width="9" stroke-linecap="round"/>
            <path id="gauge" d="M44 150 A106 106 0 0 1 256 150" pathLength="100" fill="none" stroke="url(#g-gauge)" stroke-width="9" stroke-linecap="round" stroke-dasharray="0 100" style="transition: stroke-dasharray .8s"/>
            <text x="60" y="146" style="font-size:8px;opacity:.55">0</text>
            <text x="240" y="146" text-anchor="end" style="font-size:8px;opacity:.55" id="gmax">10 kW</text>
            <path id="prog" d="M20 150 A130 130 0 0 1 280 150" pathLength="100" fill="none" stroke="url(#g-arc)" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 100"/>
            <g id="moon" style="display:none">
              <circle class="halo" r="22" fill="url(#g-moon)"/>
              <circle r="9" fill="#f6f2dc" stroke="#fff" stroke-width="1.5"/>
              <circle id="mshadow" r="9.6" cx="0" fill="#26304a" fill-opacity=".82" clip-path="url(#mclip)"/>
            </g>
            <g id="sun" style="display:none">
              <circle class="halo" id="sun-h" r="26" fill="url(#g-sun)"/>
              <circle id="sun-c" r="9" fill="${C.sun}" stroke="#fff" stroke-width="2"/>
            </g>
          </svg>
          <div class="center">
            <div class="big num" id="pv">–</div>
            <div class="bl" id="pvl">Solar jetzt</div>
            <div class="util num" id="util">–</div>
          </div></div>
          <div class="times">
            <span><ha-icon id="ic-l" icon="mdi:weather-sunset-up"></ha-icon><b class="num" id="rise">–</b></span>
            <span class="num" id="dayl" style="opacity:.75">–</span>
            <span><b class="num" id="set">–</b><ha-icon id="ic-r" icon="mdi:weather-sunset-down"></ha-icon></span>
          </div>
        </div>
        <div class="side">
          <div class="inner status"><span class="st" id="st">–</span><span class="kl" id="stx"></span></div>
          <div class="inner mix">
            <div class="kl">Deckung Hausverbrauch jetzt</div>
            <div class="mixbar"><i id="m-s" style="background:${C.solar}"></i><i id="m-b" style="background:${C.batt}"></i><i id="m-g" style="background:${C.import}"></i></div>
            <div class="mixl">
              <span><b style="background:${C.solar}"></b>Solar <span class="num" id="t-s">–</span></span>
              <span><b style="background:${C.batt}"></b>Speicher <span class="num" id="t-b">–</span></span>
              <span><b style="background:${C.import}"></b>Netz <span class="num" id="t-g">–</span></span>
            </div>
          </div>
          <div class="kpis">
            <div class="inner kpi"><div class="ring" id="r-aut" style="--c:${C.export};--p:0"><ha-icon icon="mdi:shield-home"></ha-icon></div>
              <div><div class="kv num" id="k-aut">–</div><div class="kl">Autarkie heute</div></div></div>
            <div class="inner kpi"><div class="ring" id="r-eig" style="--c:${C.solar};--p:0"><ha-icon icon="mdi:recycle"></ha-icon></div>
              <div><div class="kv num" id="k-eig">–</div><div class="kl">Eigenverbrauch</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:${C.solar}"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></div>
              <div><div class="kv num" id="k-pv">–</div><div class="kl">PV heute</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:#e86a1c"><ha-icon icon="mdi:summit"></ha-icon></div>
              <div><div class="kv num" id="k-peak">–</div><div class="kl" id="k-peakt">Spitze heute</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:${C.export}"><ha-icon icon="mdi:transmission-tower-export"></ha-icon></div>
              <div><div class="kv num" id="k-exp">–</div><div class="kl">Einspeisung heute</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:${C.solar}"><ha-icon icon="mdi:calendar-week"></ha-icon></div>
              <div><div class="kv num" id="k-week">–</div><div class="kl">PV 7 Tage</div></div></div>
          </div>
        </div>
      </div>`;
    this._dirty = false;
  }
  async _fetchPeak() {
    if (this._pl) return;
    this._pl = true;
    if (this._ptag !== midnight().getTime()) { this._ptag = midnight().getTime(); this._peak = null; }   /* v1.3.4: neuer Tag */
    try {
      const res = await this._stats([this._config.solar], midnight(), "5minute", ["max"], null, { power: "W" });   /* v1.3.4: in W wie der Live-Wert (kW-Sensoren) */
      let mx = null, t = null;
      for (const r of res[this._config.solar] || []) if (r.max != null && (mx == null || r.max > mx)) { mx = r.max; t = new Date(r.start); }
      this._peak = { v: mx, t };
      this._pat = Date.now();
    } catch (e) { this._peak = null; }
    finally { this._pl = false; this._pat = Date.now(); if (!this._gone && this._hass) this._update(true); }   /* v1.4.0: gleich zeigen, nicht erst beim naechsten HA-Update */
  }
  _sunTimes() {
    const s = this._hass.states[this._config.sun];
    if (!s) return null;
    const now = new Date();
    const today = (iso) => {
      if (!iso) return null;
      let d = new Date(iso);
      for (let i = 0; i < 2 && d.toDateString() !== now.toDateString() && d > now; i++) d = new Date(d.getTime() - 864e5);
      return d;
    };
    return { rise: today(s.attributes.next_rising), set: today(s.attributes.next_setting), nextRise: s.attributes.next_rising ? new Date(s.attributes.next_rising) : null, elev: s.attributes.elevation };
  }
  update() {
    if (this._dirty) { this._build(); REG.util.guardText(this.box); }
    const h = this._hass, c = this._config, $ = (id) => this.$(id);
    const vis = (id, sel, on) => { const e = $(id), b = e && e.closest(sel); if (b) b.style.display = on ? "" : "none"; };
    vis("st", ".status", isSet(c.status)); vis("m-s", ".mix", isSet(c.share_solar) || isSet(c.share_batt) || isSet(c.share_grid));
    vis("k-aut", ".kpi", isSet(c.autarky)); vis("k-eig", ".kpi", isSet(c.selfuse)); vis("k-pv", ".kpi", isSet(c.today));
    vis("k-exp", ".kpi", isSet(c.export_today)); vis("k-week", ".kpi", isSet(c.week)); vis("rise", ".times", isSet(c.sun));
    if (!this._pat || Date.now() - this._pat > 5 * 60e3 || this._ptag !== midnight().getTime()) this._fetchPeak();
    const pvRaw = numP(h, c.solar), pv = Math.max(0, Math.abs(pvRaw || 0));
    const gm = c.gauge_max || (c.kwp || 10) * 1000;
    const kw = (w) => fmtN(w / 1000, w % 1000 ? 1 : 0) + " kW";
    // PV aus -> Nachtmodus: gross = Netz, Tacho = Speicherausgabe
    const pvOff = pvRaw != null && pv < (c.pv_min || 20);
    let lbl = "Solar jetzt";
    if (pvOff) {
      const gridV = numP(h, c.grid), grid = gridV || 0;
      const sp0 = numP(h, c.storage_net), sx = (c.storage_out_extra || []).map((id) => numP(h, id)), spNa = sp0 == null && sx.every((v) => v == null);
      const out = Math.max(0, -(sp0 || 0)) + sx.reduce((a, v) => a + Math.max(0, v || 0), 0);
      const sm = c.storage_max || 5000, sp = Math.min(100, (out / sm) * 100);
      $("pv").textContent = gridV == null ? "–" : fmtW(grid);
      lbl = gridV == null ? "Netz" : grid > RUHE_W ? "Netzbezug" : grid < -RUHE_W ? "Einspeisung" : "Netz ausgeglichen";
      $("gauge").setAttribute("stroke", "url(#g-batt)");
      $("gauge").setAttribute("stroke-dasharray", `${sp.toFixed(1)} 100`);
      $("gauge").style.opacity = sp < 0.5 ? "0" : "1";
      $("gmax").textContent = kw(sm);
      $("util").textContent = spNa ? "Speicher –" : `Speicher ${fmtW(out)} · ${fmtN(sp, 0)} %`;
      $("util").style.background = "rgba(30,111,217,0.16)";
    } else {
      const gp = Math.min(100, (pv / gm) * 100);
      $("pv").textContent = pvRaw == null ? "–" : fmtW(pv);
      $("gauge").setAttribute("stroke", "url(#g-gauge)");
      $("gauge").setAttribute("stroke-dasharray", `${gp.toFixed(1)} 100`);
      $("gauge").style.opacity = gp < 0.5 ? "0" : "1";
      $("gmax").textContent = kw(gm);
      $("util").textContent = `${pvRaw == null ? "–" : fmtN(gp, 0)} % von ${kw(gm)}` + (c.kwp ? ` · ${fmtN(c.kwp, 0)} kWp` : "");
      $("util").style.background = "";
    }

    const st = this._sunTimes(), now = new Date();
    const sunG = $("sun"), prog = $("prog");
    if (st && st.rise && st.set) {
      const moonG = $("moon");
      let f = (now - st.rise) / (st.set - st.rise);
      const up = f > 0 && f < 1;
      if (up) {
        const left = Math.round((st.set - now) / 60e3);
        $("rise").textContent = hhmm(st.rise);
        $("set").textContent = hhmm(st.set);
        $("ic-l").setAttribute("icon", "mdi:weather-sunset-up");
        $("ic-r").setAttribute("icon", "mdi:weather-sunset-down");
        $("dayl").textContent = `noch ${dauer(left)} h Sonne`;
        prog.setAttribute("stroke", "url(#g-arc)");
        prog.setAttribute("stroke-dasharray", `${(f * 100).toFixed(2)} 100`);
        const x = 150 - 130 * Math.cos(Math.PI * f), y = 150 - 130 * Math.sin(Math.PI * f);
        moonG.style.display = "none";
        sunG.style.display = "";
        sunG.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        const k = Math.min(1, pv / gm);
        $("sun-h").setAttribute("r", (18 + 16 * k).toFixed(1));
        const steps = 30; let d = "M20 150 ";
        for (let i = 1; i <= steps; i++) { const a = Math.PI * f * (i / steps); d += `L${(150 - 130 * Math.cos(a)).toFixed(1)} ${(150 - 130 * Math.sin(a)).toFixed(1)} `; }
        d += `L${x.toFixed(1)} 150 Z`;
        $("fillarea").setAttribute("d", d);
        $("pvl").textContent = lbl;
      } else {
        // Nacht: Mond läuft vom Sonnenuntergang bis zum nächsten Sonnenaufgang
        const nStart = now >= st.set ? st.set : new Date(st.set.getTime() - 864e5);
        const nEnd = now >= st.set ? (st.nextRise || new Date(st.rise.getTime() + 864e5)) : st.rise;
        const g = Math.max(0, Math.min(1, (now - nStart) / (nEnd - nStart)));
        $("rise").textContent = hhmm(nStart);
        $("set").textContent = hhmm(nEnd);
        $("ic-l").setAttribute("icon", "mdi:weather-sunset-down");
        $("ic-r").setAttribute("icon", "mdi:weather-sunset-up");
        $("dayl").textContent = `noch ${dauer((nEnd - now) / 60e3)} h bis Sonnenaufgang`;
        prog.setAttribute("stroke", "url(#g-night)");
        prog.setAttribute("stroke-dasharray", `${(g * 100).toFixed(2)} 100`);
        const x = 150 - 130 * Math.cos(Math.PI * g), y = 150 - 130 * Math.sin(Math.PI * g);
        sunG.style.display = "none";
        moonG.style.display = "";
        moonG.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        const p = REG.util.mond(now).p;   /* v1.3.4: gemeinsame, genaue Mondphase */
        const off = 18 * (p < 0.5 ? p * 2 : (1 - p) * 2);
        $("mshadow").setAttribute("cx", (p < 0.5 ? -off : off).toFixed(2));
        const ill = Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
        const ph = p < 0.03 || p > 0.97 ? "Neumond" : p < 0.22 ? "Zunehmende Sichel" : p < 0.28 ? "Erstes Viertel"
          : p < 0.47 ? "Zunehmender Mond" : p < 0.53 ? "Vollmond" : p < 0.72 ? "Abnehmender Mond" : p < 0.78 ? "Letztes Viertel" : "Abnehmende Sichel";
        $("fillarea").setAttribute("d", "");
        $("pvl").textContent = `${lbl} · ${ph} ${ill} %`;
      }
    }

    const stt = ztext(h, c.status);
    $("st").textContent = stt;
    $("st").style.color = /Einspeis|Solar/i.test(stt) ? "#1b6b1b" : /Batterie|Akku|Speicher/i.test(stt) ? C.batt : /Netz/i.test(stt) ? "#0077aa" : "var(--ea-text,#555)";
    {
      let tx = "";
      if (st && st.elev != null && st.elev >= 0) tx = `Sonnenhöhe ${fmtN(st.elev, 0)}°`;
      else if (h.config && h.config.latitude != null) {
        const n = new Date(), ma = moonAlt(n, h.config.latitude, h.config.longitude), mb = moonAlt(new Date(n.getTime() + 6e5), h.config.latitude, h.config.longitude);
        const pf = mb > ma ? "↑" : "↓";
        tx = ma > 0 ? `Mondhöhe ${fmtN(ma, 0)}° ${pf}` : `Mond unter Horizont ${pf}`;
      } else if (st && st.elev != null) tx = `Sonnenhöhe ${fmtN(st.elev, 0)}°`;
      $("stx").textContent = tx;
    }

    const ss = Math.max(0, num(h, c.share_solar) || 0), sb = Math.max(0, num(h, c.share_batt) || 0), sg = Math.max(0, num(h, c.share_grid) || 0);
    const pct = (id, v) => (num(h, id) == null ? "–" : fmtN(v, 0) + " %");
    const tot = ss + sb + sg || 1;
    $("m-s").style.width = (ss / tot) * 100 + "%";
    $("m-b").style.width = (sb / tot) * 100 + "%";
    $("m-g").style.width = (sg / tot) * 100 + "%";
    $("t-s").textContent = pct(c.share_solar, ss);
    $("t-b").textContent = pct(c.share_batt, sb);
    $("t-g").textContent = pct(c.share_grid, sg);

    const aut = num(h, c.autarky), eig = num(h, c.selfuse);
    $("k-aut").textContent = aut == null ? "–" : fmtN(aut, 0) + " %";
    $("r-aut").style.setProperty("--p", aut || 0);
    $("k-eig").textContent = eig == null ? "–" : fmtN(eig, 0) + " %";
    $("r-eig").style.setProperty("--p", eig || 0);
    $("k-pv").textContent = fmtKwh(numE(h, c.today)) + " kWh";
    $("k-exp").textContent = fmtKwh(numE(h, c.export_today)) + " kWh";
    $("k-week").textContent = fmtKwh(numE(h, c.week)) + " kWh";
    if (this._peak && this._peak.v != null) {
      const pk = Math.max(this._peak.v, pv);
      $("k-peak").textContent = fmtW(pk);
      $("k-peakt").textContent = `Spitze heute · ${hhmm(pk > this._peak.v ? now : this._peak.t)}`;
    } else { $("k-peak").textContent = "–"; $("k-peakt").textContent = "Spitze heute"; }   /* v1.3.4: nach Mitternacht ohne neue Statistik blieb sonst die Spitze von gestern stehen */
  }
  getCardSize() { return 6; }
}

/* ---------------- slc-storage: Speicherpark ---------------- */
class SlcStorage extends SlcBase {
  static get grenzen() { return { eta_lookback_h: [1, 744, 48] }; }
  static get defaults() {
    return {
      max_w: 3000,
      total_kwh: "",
      combined_soc: "",
      big: [
        { name: "Sigenergy", icon: "mdi:home-battery", soc: "",
          power: [["", 1000]], capacity_kwh: 6.0, soc_min: 10, soc_max: 100 },
        { name: "Venus A", icon: "mdi:home-battery-outline", soc: "",
          power: [["", -1]], energy: "", soc_min: 12, soc_max: 93, eta_tol: 0, eta_min_delta: 1 },
      ],
      small: [
        { name: "SP1", soc: "", energy: "", energy_factor: 0.001,
          power: [["", 1], ["", 1], ["", -1]] },
        { name: "SP2", soc: "", energy: "", energy_factor: 0.001,
          power: [["", 1], ["", 1], ["", -1]] },
        { name: "SP3", soc: "", energy: "", energy_factor: 0.001,
          power: [["", 1], ["", 1], ["", -1]] },
      ],
    };
  }
  static get throttle() { return 2000; }
  static get css() {
    return stil("zelle") + `
    .bigs { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
    .compact .bigs { grid-template-columns: 1fr; }
    .bt { padding:12px; display:grid; grid-template-columns: 54px 1fr; gap:12px; align-items:center; }
    .cell { position:relative; width:46px; height:86px; border:2px solid var(--ea-text,rgba(0,0,0,0.55)); border-radius:9px; padding:3px; box-sizing:border-box; margin-top:6px; background: rgba(var(--ea-krgb,255,255,255),0.35); }
    .cell::before { content:""; position:absolute; top:-7px; left:14px; width:14px; height:5px; border-radius:2px 2px 0 0; background: var(--ea-text,rgba(0,0,0,0.55)); }
    .liq { left:3px; right:3px; bottom:3px; border-radius:5px; }
    .liq.dis::before { background: linear-gradient(0deg, rgba(255,255,255,0), rgba(255,255,255,0.4), rgba(255,255,255,0)) no-repeat top/100% 40%; }
    .pct { font-size:13px; color:#000; text-shadow: 0 0 4px rgba(255,255,255,0.9); }
    .bn { font-size:15px; font-weight:700; display:flex; align-items:center; gap:6px; }
    .bn ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); }
    .bp { font-size:22px; font-weight:800; margin:2px 0; }
    .bs { font-size:12px; opacity:.75; margin-bottom:6px; }
    .eta { display:flex; align-items:center; gap:5px; font-size:12px; font-weight:600; margin-top:7px; line-height:1.25; }
    .eta ha-icon { --mdc-icon-size:16px; flex:none; }
    .eta small { font-weight:400; opacity:.7; color:var(--ea-schrift); }
    .sm .eta { font-size:11px; margin-top:6px; align-items:flex-start; }
    .sm .eta ha-icon { --mdc-icon-size:14px; }
    .sm .eta small { display:block; }
    .smalls { display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; margin-top:8px; }
    .sm { padding:8px 10px; }
    .sm .r1 { display:flex; justify-content:space-between; align-items:baseline; font-size:13px; }
    .sm .r1 b { font-size:15px; }
    .hb { height:8px; border-radius:4px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; margin:5px 0; }
    .hb i { display:block; height:100%; border-radius:4px; transition: width .8s; }
    .sm .r2 { display:flex; justify-content:space-between; font-size:11px; opacity:.8; }
    .sum { margin-top:8px; padding:10px 12px; display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; align-items:end; }
    .compact .sum { grid-template-columns: 1fr 1fr; }
    .sum > div { display:flex; flex-direction:column; gap:2px; }
    .sum .wide { grid-column: 1 / -1; }
    
    `;
  }
  _calc(b) {
    const h = this._hass;
    const soc = num(h, b.soc);
    const p = sumPow(h, b.power);
    const ef = Number(b.energy_factor) || 0, fest = ef && !(KILO(ef) && F_KWH[unit(h, b.energy)]);   /* eigener Faktor = Umrechnung schon eingestellt; reine Tausender macht der Atlas selbst */
    let e = !b.energy ? null : fest ? num(h, b.energy) : numE(h, b.energy);
    if (e != null && fest) e *= ef;
    if (e == null && soc != null && b.capacity_kwh) e = (soc / 100) * b.capacity_kwh;
    return { soc, p, e };
  }
  async _fetchHist() {
    if (this._hl) return;
    const lst = (x) => (Array.isArray(x) ? x : []);   /* v1.3.3: Verzeichnis statt Liste oder leerer Eintrag -> kein ungefangener Fehler */
    const ids = [...lst(this._config.big), ...lst(this._config.small)].filter((b) => b && b.soc && b.soc_max != null && b.soc_min != null).map((b) => b.soc);
    if (!ids.length) return;
    this._hl = true;
    try {
      const hrs = this._config.eta_lookback_h || 48;
      const res = await historie(this._hass, ids, Date.now() - hrs * 3600e3), out = {};
      /* Ausfall = Luecke (null), Ausreisser > 100 / < 0 werden verworfen */
      for (const id of ids) out[id] = res[id].filter((x) => x.v == null || (x.v >= 0 && x.v <= 100));
      this._hist = out; this._hErr = null;
    } catch (e) { this._hErr = e.message || String(e); }
    finally { this._hAt = Date.now(); this._hl = false; this._gleich(); }
  }
  _eta(b, socNow, sm) {
    const mx = b.soc_max, mn = b.soc_min;
    if (mx == null || mn == null || !b.soc) return null;
    const N = { col: "var(--ea-text,#555)", ic: "mdi:battery-clock-outline" };
    if (socNow == null || socNow < 0 || socNow > 100) return { ...N, txt: sm ? "kein gültiger SoC" : "Prognose: kein gültiger SoC" };
    if (!this._hist) return { ...N, txt: this._hErr ? "Prognose: Verlauf nicht lesbar" : "Prognose: lade Verlauf…" };
    const now = Date.now(), tol = b.eta_tol != null ? b.eta_tol : 0.5, hy = b.eta_hyst != null ? b.eta_hyst : 3;
    const lbH = this._config.eta_lookback_h || 48;
    const arr = (this._hist[b.soc] || []).filter((x) => x.t < now).concat([{ t: now, v: socNow }]);
    const full = socNow >= mx - tol, empty = !full && socNow <= mn + tol;
    if (full || empty) {
      const lim = full ? mx - tol : mn + tol;
      let i = arr.length - 1;
      for (; i >= 0; i--) { const v = arr[i].v; if (v != null && (full ? v < mx - hy : v > mn + hy)) break; }
      let since = null;
      if (i >= 0) for (let j = i + 1; j < arr.length; j++) { const v = arr[j].v; if (v != null && (full ? v >= lim : v <= lim)) { since = arr[j].t; break; } }
      const w = full ? "voll" : "leer", col = full ? C.export : C.import;
      const ic = full ? "mdi:battery-check" : "mdi:battery-alert-variant-outline";
      if (since == null) return { col, ic, txt: `${w} seit über ${lbH} h` };
      return { col, ic, txt: `${w} seit ${when(since)}`, sub: `(${dur(now - since)})` };
    }
    const cf = this._config, wE = cf.eta_window_empty_min || 40, wF = cf.eta_window_full_min || 3;
    const fr = Math.max(0, Math.min(1, (socNow - mn) / ((mx - mn) || 1)));
    const wBase = Math.max(1, Math.round(wE - (wE - wF) * fr));
    const vAt = (t0) => { let v = null, has = false; for (const x of arr) { if (x.t <= t0) { v = x.v; has = true; } else break; } return has ? v : null; };
    const md = b.eta_min_delta != null ? b.eta_min_delta : 0.5;
    /* Fenster schrumpft mit dem SoC (gegen Ende drosselt die Ladung); ohne echte SoC-Stufe minutenweise laenger */
    let wmin = null, v0 = null;
    for (let m = wBase; m <= wE; m++) {
      const v = vAt(now - m * 60e3);
      if (v != null && Math.abs(socNow - v) >= md) { wmin = m; v0 = v; break; }
    }
    if (wmin == null) { wmin = wBase; v0 = vAt(now - wBase * 60e3); }
    const win = wmin * 60e3;
    if (v0 == null) return { ...N, txt: sm ? "zu wenig Daten" : "Prognose: zu wenig Daten" };
    const d = socNow - v0;
    const tr = `${d > 0 ? "+" : d < 0 ? "−" : "±"}${fmtN(Math.abs(d), Math.abs(d) < 10 ? 1 : 0)} %/${wmin} min`;
    if (Math.abs(d) < md) {
      /* seit wann liegt der SoC im Band +/- md um den aktuellen Wert */
      let k = arr.length - 1;
      for (; k >= 0; k--) { const v = arr[k].v; if (v != null && Math.abs(v - socNow) >= md) break; }
      let cs = null;
      if (k >= 0) for (let j = k + 1; j < arr.length; j++) if (arr[j].v != null) { cs = arr[j].t; break; }
      if (cs == null) return { ...N, txt: `konstant seit über ${lbH} h` };
      return { ...N, txt: `konstant seit ${when(cs)}`, sub: `(${dur(now - cs)})` };
    }
    const up = d > 0, rem = up ? ((mx - socNow) / d) * win : ((socNow - mn) / -d) * win;
    const w = up ? "voll" : "leer", col = up ? C.batt : C.dis, ic = up ? "mdi:battery-arrow-up" : "mdi:battery-arrow-down";
    if (rem > lbH * 3600e3) return { col, ic, txt: `${w} erst in über ${Math.round(lbH / 24)} Tagen`, sub: tr };
    if (sm) return { col, ic, txt: `${w} ≈ ${when(now + rem)}`, sub: `in ${dur(rem)} · ${tr}` };
    return { col, ic, txt: `${w} ≈ ${when(now + rem)} · in ${dur(rem)}`, sub: tr };
  }
  update() {
    const h = this._hass, c = this._config;
    if (!this._hAt || Date.now() - this._hAt > (this._hErr ? 60e3 : 5 * 60e3)) this._fetchHist();
    let net = 0, netAny = false; const nMiss = [];
    const bigs = c.big.map((b) => {
      const { soc, p, e } = this._calc(b);
      if (b.sum !== false) { if (p != null) { net += p; netAny = true; } else nMiss.push(b.name || "?"); }
      const cls = speicher.klasse(p);
      const col = speicher.farbe(p);
      const eta = this._eta(b, soc);
      const sh = Math.min(100, Math.max(0, soc || 0));   /* v1.3.4: Lesefehler (z. B. 65535 %) laeuft nicht ueber die Karte */
      return `<div class="inner bt">
        <div class="cell"><div class="liq ${cls}" style="height:calc(${sh}% - 6px * ${sh / 100});background:${socColor(soc)}"></div><div class="pct num">${fmtN(soc, 0)}%</div></div>
        <div>
          <div class="bn"><ha-icon icon="${esc(b.icon || "mdi:battery")}"></ha-icon>${esc(b.name)}</div>
          <div class="bp num" style="color:${col}">${fmtW(p, true)}</div>
          <div class="bs">${speicher.text(p)} · ${fmtKwh(e)} kWh gespeichert</div>
          <div class="bidi">${speicher.balken(p, b.max_w || c.max_w)}</div>
          ${eta ? `<div class="eta" style="color:${eta.col}"><ha-icon icon="${eta.ic}"></ha-icon><span>${eta.txt}${eta.sub ? ` <small>${esc(eta.sub)}</small>` : ""}</span></div>` : ""}
        </div></div>`;
    }).join("");
    const smalls = (c.small || []).map((b) => {
      const { soc, p, e } = this._calc(b);
      const col = speicher.farbe(p);
      const eta = this._eta(b, soc, true);
      return `<div class="inner sm">
        <div class="r1"><span>${esc(b.name)}</span><b class="num">${fmtN(soc, 0)} %</b></div>
        <div class="hb"><i style="width:${soc || 0}%;background:${socColor(soc)}"></i></div>
        <div class="r2"><span class="num">${fmtKwh(e)} kWh</span><span class="num" style="color:${col}">${p == null ? "" : "≈ " + fmtW(p, true)}</span></div>
        ${eta ? `<div class="eta" style="color:${eta.col}"><ha-icon icon="${eta.ic}"></ha-icon><span>${eta.txt}${eta.sub ? `<small>${esc(eta.sub)}</small>` : ""}</span></div>` : ""}
      </div>`;
    }).join("");
    const tk = numE(h, c.total_kwh), cs = num(h, c.combined_soc);
    const ncol = speicher.farbe(net);
    const names = esc(c.big.filter((b) => b.sum !== false).map((b) => b.name).join(" + "));   /* v1.3.3: Namen aus der Konfiguration nicht als HTML */
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:battery-charging-high"></ha-icon>Speicherpark</div>
      <div class="bigs">${bigs}</div>
      ${smalls ? `<div class="smalls">${smalls}</div>` : ""}
      <div class="inner sum">
        ${isSet(c.total_kwh) ? `<div><span class="kl">Gespeichert gesamt</span><span class="kv num">${fmtKwh(tk)} kWh</span></div>` : ""}
        ${isSet(c.combined_soc) ? `<div><span class="kl">SoC ${names}</span><span class="kv num" style="color:${socColor(cs)}">${fmtN(cs, 0)} %</span></div>` : ""}
        <div><span class="kl">Netto ${names}</span><span class="kv num" style="color:${ncol}">${netAny ? fmtW(net, true) : "–"}</span>${netAny && nMiss.length ? `<span class="kl" style="color:#a11a1a">ohne ${esc(nMiss.join(", "))}</span>` : ""}</div>
        <div class="wide"><div class="bidi">${speicher.balken(net, c.max_w * Math.max(1, c.big.length))}</div></div>
      </div>
      <div class="sub">+ laden / − entladen · B2500 ≈ PV-Eingang − Ausgang · Prognose: SoC-Trend, Fenster ${c.eta_window_empty_min || 40} min (leer) bis ${c.eta_window_full_min || 3} min (voll)</div>`;
  }
  getCardSize() { return 5; }
}

/* ---------------- slc-day: Tagesverlauf 0–24 h ---------------- */
class SlcDay extends SlcBase {
  static get defaults() {
    return {
      sun: "sun.sun",
      soc: { entity: "", name: "SoC", color: C.soc },
      series: [
        { entity: "", name: "Solar", color: C.solar, abs: true, area: true },
        { entity: "", name: "Haus", color: C.home },
        { entity: "", name: "Speicher", color: C.batt },
      ],
    };
  }
  static get throttle() { return 30000; }
  update(force) {
    const c = this._config, ids = c.series.map((s) => s.entity); if (c.soc && isSet(c.soc.entity)) ids.push(c.soc.entity);
    this._verlauf(force, () => this._stats(ids, this._t0, "5minute", ["mean"], null, { power: "W" }));   /* v1.3.4: kW-Sensoren in W */
  }
  _draw() {
    if (this._leer()) return;
    const c = this._config, compact = this._compact();
    const t0 = this._t0.getTime(), bms = 300e3, TR = REG.util.tagRaster(t0), n = TR.n, farben = c.series.map((s, k) => REG.util.farbe(s.color, k)), sFarbe = esc((c.soc && c.soc.color) || C.soc);
    const data = c.series.map((s) => dia.reihe(this._res[s.entity], t0, bms, n, "mean", s.abs ? Math.abs : null));
    const socAll = c.soc && isSet(c.soc.entity) ? dia.reihe(this._res[c.soc.entity], t0, bms, n) : null;
    /* v1.2.0: Legende klickbar (SoC ist der letzte Eintrag) */
    const L = REG.util.leg, alle = [...c.series.map((s, k) => ({ ...s, farbe: farben[k], werte: data[k] })), ...(socAll ? [{ ...c.soc, farbe: sFarbe, werte: socAll, pct: true }] : [])];
    L.init(this, c, alle.map((s) => (s.pct ? s.name || "SoC" : s.name)), alle.map((s) => s.hidden)); const vis = (k) => !L.aus(this, k);
    const soc = socAll && vis(c.series.length) ? socAll : null;
    const F = dia.rahmen(Math.max(300, (this._w || 600) - (compact ? 20 : 32)), compact ? 210 : 240, 40, soc ? 34 : 6, 10, 22);
    const vals = data.filter((a, k) => vis(k)).flat().filter((v) => v != null);
    let mx = Math.max(500, ...vals), mn = Math.min(0, ...vals);
    const unit = REG.util.stufe(mx - mn > 8000 ? 2000 : mx - mn > 3000 ? 1000 : 500, mx - mn);
    mx = Math.ceil(mx / unit) * unit; mn = Math.floor(mn / unit) * unit;
    const X = (i) => F.pL + (i / (n - 1)) * F.pw, Y = (v) => F.pT + ((mx - v) / (mx - mn)) * F.ph, YS = dia.ys(F);
    let g = dia.nacht(F, X, TR, this._hass.states[c.sun]) + dia.gitter(F, REG.util.achse(mn, mx + 1, unit), Y, (v) => dia.k(v));
    if (soc) g += dia.prozent(F, [0, 50, 100], YS, sFarbe);
    g += dia.stunden(F, TR, X, compact ? 6 : 3) + dia.jetzt(F, X, t0, bms, n);
    data.forEach((a, si) => {
      const sr = c.series[si], d = dia.linie(a, X, Y);
      if (!d || !vis(si)) return;
      if (sr.area) g += `<path d="${dia.flaeche(a, X, Y, Y(0))}" fill="${farben[si]}" fill-opacity=".28"/>`;   /* je Abschnitt - Luecken bleiben leer */
      g += `<path d="${d}" fill="none" stroke="${farben[si]}" stroke-width="${sr.area ? 2.2 : 1.6}" stroke-linejoin="round"/>`;
    });
    if (soc) g += `<path d="${dia.linie(soc, X, YS)}" fill="none" stroke="${sFarbe}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-areaspline"></ha-icon>Tagesverlauf heute</div>
      ${dia.bild(F, g)}
      ${dia.legende(alle.map((s, k) => ({ name: esc(s.name), farbe: s.farbe, attr: L.attr(this, k) })))}
      <div class="sub">Speicher: + laden / − entladen · 5-Min-Mittel · Nacht hinterlegt</div>`;
    if (this.box.__same) return;   /* unveraendert: Listener haengen schon */
    dia.zeiger(this.box, F, n, X, (i) => `<b>${hhmm(t0 + i * bms)}</b>` + alle.map((s, k) => (vis(k) ? `<div><i style="background:${s.farbe}"></i>${esc(s.name)}: ${s.pct ? fmtN(s.werte[i], 0) + " %" : fmtW(s.werte[i], !s.abs)}</div>` : "")).join(""));
  }
  getCardSize() { return 5; }
}

/* ---------------- slc-generators: alle Erzeuger ---------------- */
class SlcGenerators extends SlcBase {
  static get defaults() {
    return {
      total_today: "",
      total_now: "",
      sort: true,
      items: [
        { name: "Sigenergy", sub: "Neuanlage Dach", kwp: 16, power: "", today: "", icon: "mdi:solar-panel-large" },
        { name: "Wechselrichter 1", sub: "Dach 1", kwp: 2.0, power: "", today: "", icon: "mdi:solar-panel" },
        { name: "Wechselrichter 2", sub: "Dach 2", kwp: 1.5, power: "", today: "", icon: "mdi:solar-panel" },
        { name: "Wechselrichter 3", sub: "Nebengebäude", kwp: 1.6, power: "", today: "", icon: "mdi:greenhouse" },
        { name: "Wechselrichter 4", sub: "West", kwp: 0.8, power: "", today: "", icon: "mdi:solar-panel" },
        { name: "Wechselrichter 5", sub: "Süd", kwp: 0.6, power: "", today: "", icon: "mdi:solar-panel" },
        { name: "Wechselrichter 6", sub: "Süd", kwp: 0.3, power: "", today: "", icon: "mdi:solar-panel" },
        { name: "B2500", sub: "DC-Eingang", power: "", icon: "mdi:battery-sync" },
      ],
    };
  }
  static get throttle() { return 3000; }
  static get css() {
    return `
    .list { padding: 4px 12px; }
    .it { display:grid; grid-template-columns: 26px 1fr 84px 70px; align-items:center; gap:4px 10px; padding:8px 0; }
    .compact .it { grid-template-columns: 22px 1fr 70px 58px; gap:4px 6px; }
    .it + .it { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .it ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
    .nm { font-size:14px; font-weight:600; line-height:1.15; }
    .nm small { display:block; font-size:11px; font-weight:400; opacity:.65; }
    .vv { font-size:14px; font-weight:700; text-align:right; }
    .vv small { display:block; font-size:10px; font-weight:400; opacity:.65; }
    .bars { grid-column: 2 / 5; display:grid; grid-template-columns: 1fr 70px; gap:10px; }
    .compact .bars { grid-template-columns: 1fr 58px; gap:6px; }
    .b { height:6px; border-radius:3px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; }
    .b i { display:block; height:100%; border-radius:3px; transition: width .6s; }
    .head { display:grid; grid-template-columns: 26px 1fr 84px 70px; gap:10px; font-size:11px; opacity:.6; padding:0 12px 4px; }
    .compact .head { grid-template-columns: 22px 1fr 70px 58px; gap:6px; }
    .head span { text-align:right; }
    .foot { display:flex; justify-content:space-between; margin-top:8px; padding:10px 12px; }
    .foot > div { display:flex; flex-direction:column; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    let items = c.items.map((it) => { const pv = numP(h, it.power); return { ...it, p: pv == null ? null : Math.abs(pv), t: numE(h, it.today) }; });
    const tt = numE(h, c.total_today);
    const sumT = items.reduce((a, it) => a + (it.t || 0), 0);
    const ref = Math.max(tt || 0, sumT, 0.01);
    if (c.sort) items.sort((a, b) => (b.t || 0) - (a.t || 0) || (b.p || 0) - (a.p || 0));
    const rows = items.map((it) => {
      const util = it.kwp && it.p != null ? Math.min(100, (it.p / (it.kwp * 1000)) * 100) : null;
      const share = it.t != null ? (it.t / ref) * 100 : null;
      return `<div class="it">
        <ha-icon icon="${esc(it.icon || "mdi:solar-panel")}"></ha-icon>
        <span class="nm">${esc(it.name)}<small>${esc(it.sub || "")}${it.kwp ? " · " + fmtN(it.kwp, 1) + " kWp" : ""}</small></span>
        <span class="vv num">${fmtW(it.p)}${util != null ? `<small>${fmtN(util, 0)} % Last</small>` : ""}</span>
        <span class="vv num">${it.t != null ? fmtKwh(it.t) : "–"}<small>${share != null ? fmtN(share, 0) + " %" : isSet(it.today) ? "keine Daten" : ""}</small></span>
        <div class="bars">
          <div class="b"><i style="width:${util != null ? util.toFixed(1) : 0}%;background:${C.solar}"></i></div>
          <div class="b"><i style="width:${share != null ? Math.min(100, share).toFixed(1) : 0}%;background:${C.export}"></i></div>
        </div>
      </div>`;
    }).join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:solar-power-variant"></ha-icon>Erzeuger</div>
      <div class="head"><i></i><i></i><span>jetzt</span><span>heute kWh</span></div>
      <div class="inner list">${rows}</div>
      <div class="inner foot">
        ${isSet(c.total_now) ? `<div><span class="kl">Solar jetzt</span><span class="kv num" style="color:${C.solar}">${fmtW(numP(h, c.total_now))}</span></div>` : "<div></div>"}
        ${isSet(c.total_today) ? `<div style="align-items:flex-end"><span class="kl">PV heute gesamt</span><span class="kv num" style="color:${C.export}">${fmtKwh(tt)} kWh</span></div>` : ""}
      </div>
      <div class="sub">Gelb: Auslastung zur Nennleistung · Grün: Anteil am Tagesertrag</div>`;
  }
  getCardSize() { return 6; }
}

/* ---------------- slc-yield: Tageserträge ---------------- */
class SlcYield extends SlcBase {
  static get grenzen() { return { days: [1, 92, 14] }; }
  static get defaults() {
    return { power: "", today: "", month: "", days: 14 };
  }
  static get throttle() { return 30000; }
  static get css() {
    return stil("tage") + `
    .wrap { position:relative; }
    
    `;
  }
  update() {
    const c = this._config;
    this._verlauf(true, () => { const s = (this._start = new Date(this._t0)); s.setDate(s.getDate() - (c.days - 1)); return this._stats([c.power], s, "hour", ["mean"], this._t0, { power: "W" }); }, null, 30 * 60e3);
  }
  _draw() {
    if (this._leer()) return;
    const c = this._config, compact = this._compact(), h = this._hass;
    const days = Array.from({ length: c.days }, (_, i) => { const d = new Date(this._start); d.setDate(d.getDate() + i); return d; });
    const rows = this._res[c.power] || [], loch = {};   /* loch: Stunden ohne Daten mitten am Tag – der Tagesertrag ist dann zu klein */
    const vals = days.map((d, i) => {
      if (i === c.days - 1) return numE(h, c.today);
      const rs = rows.filter((x) => new Date(x.start).toDateString() === d.toDateString() && x.mean != null);
      for (let k = 1; k < rs.length; k++) if (rs[k].start - rs[k - 1].end >= 3600e3) loch[i] = (loch[i] || 0) + (rs[k].start - rs[k - 1].end) / 3600e3;
      return rs.length ? rs.reduce((a, x) => a + Math.max(0, x.mean), 0) / 1000 : null;
    });
    const past = vals.slice(0, -1).filter((v) => v != null), leer = vals.filter((v, i) => v == null && (i < c.days - 1 || isSet(c.today))).length, luecken = Object.keys(loch).length;
    const avg = schnitt(past);
    const best = Math.max(0, ...vals.filter((v) => v != null));
    const bestI = vals.indexOf(best);
    const da = vals.some((v) => v != null), sum = da ? vals.reduce((a, v) => a + (v || 0), 0) : null;   /* v1.3.4: ohne Daten "–" statt 0 */
    const W = Math.max(300, (this._w || 600) - (compact ? 20 : 32)), H = compact ? 180 : 200;
    const pL = 34, pR = 4, pT = 16, pB = 22, pw = W - pL - pR, ph = H - pT - pB;
    const unit = REG.util.stufe(best > 80 ? 20 : best > 40 ? 10 : 5, best);
    const tmax = Math.max(unit, Math.ceil(best / unit) * unit);
    const Y = (v) => pT + ph - (v / tmax) * ph;
    const step = pw / c.days, bw = step * 0.66, jede = Math.max(compact ? 2 : 1, Math.ceil((compact ? 17 : 32) / step));   /* v1.3.4: bei vielen Tagen Beschriftung ausduennen */
    let g = "";
    for (const v of REG.util.achse(0, tmax, unit)) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.1"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    vals.forEach((v, i) => {
      const x = pL + step * i + (step - bw) / 2, d = days[i], today = i === c.days - 1;
      if (v != null) {
        const op = today ? 0.5 : 0.92;
        g += `<rect x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, pT + ph - Y(v)).toFixed(1)}" rx="3" fill="url(#gy)" fill-opacity="${op}" ${i === bestI ? 'stroke="#e86a1c" stroke-width="1.5"' : ""}><title>${WTAG[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.: ${fmtN(v, 1)} kWh${loch[i] ? ` · ${fmtN(loch[i])} h ohne Daten` : ""}</title></rect>`;
        if ((!compact && step >= 20) || i === bestI || today) g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(Y(v) - 4).toFixed(1)}" text-anchor="middle" style="font-size:10px;font-weight:600">${fmtN(v, 0)}</text>`;
      }
      const lbl = compact ? `${d.getDate()}` : `${WTAG[d.getDay()]} ${d.getDate()}`;
      if ((c.days - 1 - i) % jede === 0) g += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" style="font-size:10px${today ? ";font-weight:700" : ""}">${today ? "Heute" : lbl}</text>`;
    });
    if (avg != null) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(avg)}" y2="${Y(avg)}" style="stroke:var(--ea-akzent,#000080)" stroke-dasharray="5 4" stroke-opacity=".7"/>`;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-bar"></ha-icon>Ertrag letzte ${c.days} Tage</div>
      <div class="stats">
        <div class="inner"><span class="kl">Ø pro Tag</span><span class="kv num">${fmtKwh(avg)} kWh</span></div>
        <div class="inner"><span class="kl">Bester Tag</span><span class="kv num" style="color:#e86a1c">${fmtKwh(da ? best : null)} kWh</span></div>
        <div class="inner"><span class="kl">Summe ${c.days} T${leer || luecken ? ` <span class="ea-hin">· ${[leer ? `${leer} ohne Daten` : "", luecken ? `${luecken} mit Lücke` : ""].filter(Boolean).join(", ")}</span>` : ""}</span><span class="kv num">${fmtN(sum, 0)} kWh</span></div>
        ${isSet(c.month) ? `<div class="inner"><span class="kl">Monat</span><span class="kv num">${fmtKwh(numE(h, c.month))} kWh</span></div>` : ""}
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%"><defs><linearGradient id="gy" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.sun}"/><stop offset="1" stop-color="#e86a1c"/></linearGradient></defs>${g}</svg>
      <div class="sub">Gestrichelt: Ø der Vortage · Vortage aus Langzeitstatistik, heute live</div>`;
  }
  getCardSize() { return 5; }
}

/* v1.3.4: Felder, die eine Entitaet erwarten (Entitaets-Auswahl im Editor, auch in Listen) */
const ENTF = {
  "slc-sun": ["autarky", "export_today", "grid", "selfuse", "share_batt", "share_grid", "share_solar", "solar", "status", "storage_net", "storage_out_extra", "sun", "today", "week"],
  "slc-storage": ["combined_soc", "energy", "power", "soc", "total_kwh"],
  "slc-day": ["entity", "sun"],
  "slc-generators": ["power", "today", "total_now", "total_today"],
  "slc-yield": ["month", "power", "today"] };
const GRP = { group: "Solar", groupIcon: "mdi:solar-power-variant-outline" };
for (const [type, K, label, req] of [["slc-sun", SlcSun, "Sonnenbogen", ["solar"]], ["slc-storage", SlcStorage, "Speicherpark", ["big"]], ["slc-day", SlcDay, "Tagesverlauf", ["series"]],
  ["slc-generators", SlcGenerators, "Erzeuger", ["items"]], ["slc-yield", SlcYield, "Tageserträge", ["power"]]]) REG.melde(type, K, { label: `Solar: ${label}`, ...GRP }, { req, ent: ENTF[type] });

});

/* ===== energie-atlas-wr ===== */
/* energie-atlas-wr – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, anySet, st, fehlt, num, pw, kwh, fmtN, fmtW, fmtKwh, hhmm, qIcon, dbVerbrauch, dbHinweis, spannen, FARBE } = REG.util;
const { ENT, TXT, ICON, COLOR, BOOL, NUM, SEL, OBJ, f } = REG.util.feld;
const C = { ...FARBE, bad: "#c0392b", warn: "#e07000" };
const power = (h, u) => { const v = pw(h, u.power); return v == null ? null : Math.max(0, Math.abs(v)); };
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const E = () => ["", "", "", ""];
const INV = [
  { name: "Wechselrichter 1", sub: "Dach 1", kwp: 2.0, color: "#ff8f00", icon: "mdi:solar-panel", power: "",
    energy: E(), voltage: "", current: "" },
  { name: "Wechselrichter 2", sub: "Dach 2", kwp: 1.5, color: "#ffc107", icon: "mdi:solar-panel", power: "",
    energy: E(), voltage: "", current: "" },
  { name: "Wechselrichter 3", sub: "4 Eingänge", kwp: 1.6, color: "#e91e63", icon: "mdi:greenhouse", power: "",
    compare: "", temp: "", energy: E(),
    ports: [{ name: "Modul 1", power: "" }, { name: "Modul 2", power: "" },
      { name: "Modul 3", power: "" }, { name: "Modul 4", power: "" }] },
  { name: "Wechselrichter 4", sub: "West", kwp: 0.8, color: "#26a69a", icon: "mdi:solar-panel", power: "",
    compare: "", temp: "", energy: E(),
    ports: [{ name: "Modul 1", power: "" }, { name: "Modul 2", power: "" }] },
  { name: "Wechselrichter 5", sub: "Süd · mit Speicher", kwp: 0.6, color: "#2e7d32", icon: "mdi:battery-sync-outline", power: "",
    compare: "", temp: "", energy: E() },
  { name: "Wechselrichter 6", sub: "Süd", kwp: 0.3, color: "#1e88e5", icon: "mdi:solar-panel", power: "", energy: E() },
];
const COLS = ["Heute", "7 Tage", "14 Tage", "Monat"];
const RLBL = { today: "Heute", yesterday: "Gestern", week: "Woche", month: "Monat", year: "Jahr" };
const colL = (rs) => (rs || []).slice(0, 4).map((r) => { const m = /^last:(\d+)(h|d)$/.exec(r || ""); return RLBL[r] || (m ? `${m[1]} ${m[2] === "h" ? "h" : "Tage"}` : esc(r)); });
/* v1.3.4: Zeitraeume fuer extern: nur Text, sonst die vier ueblichen */
const rgs = (v) => { const a = (Array.isArray(v) ? v : [v]).filter((x) => typeof x === "string" && x); return a.length ? a : R4; };

const R4 = ["today", "last:7d", "last:14d", "month"];
/* Werte je Zeitraum: intern = Sensoren, extern = Zaehlerstand (DB-Server -> HA-Statistik -> Luecke); Hinweise landen in notes */
function srcVals(mod, h, obj, ents, qk, zk, ranges, notes, name) {
  const iv = [].concat(ents || []).map((id) => kwh(h, id));   /* v1.3.3: einzelne Entitaet statt Liste = nur "heute" */
  if (!obj || obj[qk] !== "extern") return iv;
  const r = mod._ext(obj[zk], ranges, obj[zk + "_statistik"]);
  notes.push(...dbHinweis(name, r));
  return r && r.st === "nozaehler" ? iv : r && Array.isArray(r.v) ? r.v : ranges.map(() => null);
}
const noteHtml = (notes) => {
  if (!notes.length) return "";
  const ok = notes.filter((n) => n.k === "db"), rest = notes.filter((n) => n.k !== "db");
  const p = [...(ok.length ? [qIcon("db", ok.map((n) => n.t).join("\n"))] : []), ...rest.map((n) => qIcon(n.k, n.t, n.k === "warn" ? n.t.split(":")[0] : ""))];
  return `<div class="sub qs${rest.some((n) => n.w) ? " wq" : ""}">${p.join("")}</div>`;
};

const BASE_CSS = stil("grund", "werte", "diagramm", "legende", "balken", "pillen", "box") + `
  .legend { gap:12px; }   /* v1.3.4: lange Listen brechen um statt ueber die Karte zu ragen */
  .g4 { display:grid; grid-template-columns: repeat(4, 1fr); gap:6px; }
  .qi { display:inline-flex; align-items:center; gap:2px; cursor:help; opacity:.6; flex:none; } .qi ha-icon { --mdc-icon-size:14px; color:var(--ea-schrift); }
  .qi.w, .qi.w ha-icon { color:#a11a1a; opacity:1; }
  .sub.qs { display:flex; justify-content:center; gap:8px; flex-wrap:wrap; opacity:1; }
  .sub.wq { color:#a11a1a; opacity:.9; }
`;

class WrBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
  static get throttle() { return 3000; }
  /* extern-Werte je Zaehler + Zeitraeume, alle 5 min neu; bis zur ersten Antwort undefined */
  _ext(zaehler, ranges, sid) {
    const k = `${zaehler}|${sid || ""}|${(ranges || []).join(",")}`;
    this._xc = this._xc || {};
    const e = this._xc[k] || (this._xc[k] = {});
    if (!e.loading && (!e.at || Date.now() - e.at > 5 * 60e3)) {
      e.loading = true;
      dbVerbrauch(this._hass, this._ds, zaehler, spannen(ranges || []), sid, (r) => { if (!e.r) { e.r = r; this._gleich(); } }).then((r) => { e.r = r; }).catch(() => { e.r = { st: "fehler", v: null }; })
        .finally(() => { e.at = Date.now(); e.loading = false; this._gleich(); });
    }
    return e.r;
  }
  _heute(force, ids) { this._verlauf(force, () => this._stats(ids, this._t0, "5minute", ["mean"], null, { power: "W" })); }
  _series(id) {
    return dia.reihe(this._res && this._res[id], this._t0.getTime(), 300e3, this._n(), "mean", Math.abs);
  }
  _n() { return REG.util.tagRaster(this._t0.getTime()).n; }   /* v1.3.4: Umstellungstag 276/300 Felder */
  _sunRange(n) {
    const s = this._hass.states["sun.sun"]; if (!s || !s.attributes.next_rising || !s.attributes.next_setting) return [0, n - 1];
    const TR = REG.util.tagRaster(this._t0.getTime()), idx = (iso) => Math.round(TR.zeit(iso));
    return [Math.max(0, idx(s.attributes.next_rising) - 12), Math.min(n - 1, idx(s.attributes.next_setting) + 12)];
  }
}

/* ===================================================================== */
/* wr-overview                                                            */
/* ===================================================================== */
class WrOverview extends WrBase {
  static get defaults() {
    return { inverters: INV, total_power: "", total_invert: false,
      total_energy: E(), warn_ratio: 50, min_kwh: 0.3 };
  }
  static get css() {
    return `
    .top { display:grid; grid-template-columns: 1fr 1.3fr; gap:12px; align-items:stretch; }
    .compact .top { grid-template-columns: 1fr; }
    .hero { padding:12px 14px; display:flex; flex-direction:column; justify-content:center; }
    .big { font-size:40px; font-weight:800; line-height:1.05; color:${C.solar}; letter-spacing:-.5px; }
    .compact .big { font-size:32px; }
    .load2 { margin:8px 0 4px; }
    .rank { padding:8px 12px; }
    .rk { display:grid; grid-template-columns: 112px 1fr 92px; align-items:center; gap:8px; padding:4px 0; font-size:13px; }
    .compact .rk { grid-template-columns: clamp(104px, 30%, 118px) 1fr 82px; }   /* v1.3.4: „Hoymiles 1600“ war abgeschnitten */
    .rk .n { font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center; gap:6px; }
    .rk .n i { width:8px; height:8px; border-radius:50%; flex:none; } .rk .n span { overflow:hidden; text-overflow:ellipsis; min-width:0; }
    .rk .bar { height:14px; border-radius:7px; background: var(--ea-tr,rgba(0,0,0,0.07)); overflow:hidden; position:relative; }
    .rk .bar i { position:absolute; left:0; top:0; bottom:0; border-radius:7px; transition: width .8s; }
    .rk .bar .med { position:absolute; top:-2px; bottom:-2px; width:2px; background:var(--ea-akzent,#000080); opacity:.5; }
    .rk .v { text-align:right; font-variant-numeric: tabular-nums; font-weight:700; }
    .rk .v small { font-weight:400; opacity:.65; font-size:11px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, I = c.inverters || [], notes = [];
    const rows = I.map((u) => {
      const p = power(h, u), t = srcVals(this, h, u, [[].concat(u.energy || [])[0]], "quelle", "zaehler", ["today"], notes, u.name)[0];
      return { u, p, t, spec: t != null && u.kwp ? t / u.kwp : null, util: u.kwp && p != null ? (p / (u.kwp * 1000)) * 100 : null };
    });
    let tp = c.total_power ? pw(h, c.total_power) : null;
    const tpOwn = tp != null, pSet = rows.filter((r) => isSet(r.u.power)), pMiss = pSet.filter((r) => r.p == null).length;
    tp = tpOwn ? Math.max(0, tp * (c.total_invert ? -1 : 1)) : pSet.length && pMiss === pSet.length ? null : rows.reduce((a, r) => a + (r.p || 0), 0);
    const kwp = I.reduce((a, u) => a + (u.kwp || 0), 0);
    /* v1.5.2: Auslastung nur aus Anlagen mit Nennleistung (vorher „240 %“, wenn bei einer die Nennleistung fehlte); eine eigene Gesamtleistung laesst sich nicht aufteilen */
    const ohneK = pSet.filter((r) => !r.u.kwp), tK = !ohneK.length ? tp : tpOwn || tp == null ? null : rows.reduce((a, r) => a + (r.u.kwp ? r.p || 0 : 0), 0);
    const te = srcVals(this, h, c, c.total_energy || [], "total_quelle", "total_zaehler", rgs(c.ranges), notes, "Gesamt");
    const teOn = anySet(c.total_energy) || c.total_quelle === "extern";
    const med = median(rows.map((r) => r.spec));
    const sorted = [...rows].sort((a, b) => (b.spec ?? -1) - (a.spec ?? -1));
    const mx = Math.max(0.01, ...rows.map((r) => r.spec || 0));
    // Auffaellig: spezifischer Ertrag deutlich unter Median (nur wenn genug Ertrag am Tag)
    const odd = med != null && med * Math.max(...I.map((u) => u.kwp || 0)) >= c.min_kwh
      ? rows.filter((r) => r.spec != null && r.spec < med * (c.warn_ratio / 100)) : [];
    const offline = rows.filter((r) => isSet(r.u.power) && fehlt(st(h, r.u.power))), alleWeg = pSet.length && pMiss === pSet.length;
    const farb = (r) => REG.util.farbe(r.u.color, I.indexOf(r.u));
    const rk = sorted.map((r) => `<div class="rk">
        <span class="n" title="${esc(r.u.name)}"><i style="background:${farb(r)}"></i><span>${esc(r.u.name)}</span></span>
        <span class="bar"><i style="width:${(((r.spec || 0) / mx) * 100).toFixed(1)}%;background:${odd.includes(r) ? C.bad : farb(r)}"></i>${med ? `<span class="med" style="left:${((med / mx) * 100).toFixed(1)}%"></span>` : ""}</span>
        <span class="v">${fmtN(r.spec, 2)} <small>kWh/kWp</small></span></div>`).join("");
    const pills = [];
    if (odd.length) pills.push(...odd.map((r) => `<span class="pill bad"><ha-icon icon="mdi:alert-outline"></ha-icon>${esc(r.u.name)}: nur ${fmtN((r.spec / med) * 100, 0)} % vom Median</span>`));
    if (offline.length) pills.push(...offline.map((r) => `<span class="pill warn"><ha-icon icon="mdi:lan-disconnect"></ha-icon>${esc(r.u.name)} ohne Messwert</span>`));
    if (!pills.length) pills.push(`<span class="pill ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>Alle Wechselrichter im Rahmen</span>`);
    /* v1.3.5: „aktiv“ ab 1 % der Nennleistung, nach Sonnenuntergang ab 3 % – der Eigenverbrauch (10–20 W) zaehlte bisher als Erzeugung */
    const dunkel = (st(h, "sun.sun") || {}).state === "below_horizon", active = rows.filter((r) => (r.p || 0) > Math.max(5, (r.u.kwp || 0) * (dunkel ? 30 : 10))).length;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:solar-power-variant"></ha-icon>${c.name ? esc(c.name) + " · " : ""}${I.length} Wechselrichter</div>
      <div class="top">
        <div class="inner hero">
          <span class="kl">Leistung jetzt</span>
          <span class="big num">${fmtW(tp)}</span>
          <div class="hb load2"><i style="width:${kwp && tK != null ? Math.min(100, (tK / (kwp * 1000)) * 100).toFixed(1) : 0}%;background:linear-gradient(90deg,#ffe08a,${C.solar},#e86a1c)"></i></div>
          <span class="kl num">${fmtN(kwp && tK != null ? (tK / (kwp * 1000)) * 100 : null, 0)} % von ${fmtN(kwp, 1)} kW Nennleistung${ohneK.length ? ` <span title="${esc(`Nennleistung fehlt: ${ohneK.map((r) => r.u.name).join(", ")}`)}">(${ohneK.length} ohne Angabe)</span>` : ""} · ${alleWeg ? "–" : active} von ${I.length} aktiv${!tpOwn && pMiss && tp != null ? ` · <span style="color:#a11a1a">Teilsumme ohne ${pMiss}</span>` : ""}</span>
          ${teOn ? `<div class="g4" style="margin-top:10px">${(c.total_quelle === "extern" ? colL(rgs(c.ranges)) : COLS).map((l, i) => `<div class="inner box"><span class="kl">${l}</span><span class="kv num">${fmtKwh(te[i])}</span></div>`).join("")}</div>
          <span class="kl" style="margin-top:4px;text-align:center">kWh gesamt</span>` : ""}
        </div>
        <div class="inner rank">
          <div class="kl" style="margin-bottom:4px">Spezifischer Ertrag heute · Strich = Median</div>
          ${rk}
        </div>
      </div>
      <div class="pills" style="margin-top:10px;justify-content:center">${pills.join("")}</div>
      <div class="sub">kWh/kWp macht unterschiedlich große Anlagen vergleichbar · rot = unter ${c.warn_ratio} % des Medians · Ausrichtung (Ost/West/Süd) und Speicher-Kopplung beachten</div>${noteHtml(notes)}`;
  }
}

/* ===================================================================== */
/* wr-day                                                                 */
/* ===================================================================== */
class WrDay extends WrBase {
  static get defaults() { return { inverters: INV.map((u) => ({ name: u.name, color: u.color, power: u.power })) }; }
  static get throttle() { return 30000; }
  update(force) { this._heute(force, (this._config.inverters || []).map((u) => u.power)); }
  _draw() {
    if (this._leer()) return;
    const c = this._config, I = (c.inverters || []).filter((u) => u && isSet(u.power)), compact = this._compact(), n = this._n(), t0 = this._t0.getTime(), farben = I.map((u, k) => REG.util.farbe(u.color, k)), TR = REG.util.tagRaster(t0);
    /* v1.2.0: Legende klickbar – ausgeblendete WR tragen nichts zum Stapel bei */
    const L = REG.util.leg; L.init(this, c, I.map((u) => u.name), I.map((u) => u.hidden)); const vis = (k) => !L.aus(this, k);
    const data = I.map((u, k) => (vis(k) ? this._series(u.power) : new Array(n).fill(null)));
    let acc = new Array(n).fill(0); const stack = [];
    data.forEach((a) => { const top = acc.map((v, i) => v + (a[i] || 0)); stack.push({ lo: acc, hi: top }); acc = top; });
    const has = acc.map((v, i) => data.some((a) => a[i] != null)), last = has.lastIndexOf(true);
    let [a0, a1] = this._sunRange(n); a1 = Math.max(a1, Math.min(n - 1, last));
    const F = dia.rahmen(Math.max(300, (this._w || 600) - (compact ? 20 : 32)), compact ? 200 : 230, 40, 6, 10, 22), span = Math.max(1, a1 - a0), ende = Math.min(last, a1);
    let mx = Math.max(500, ...acc); const u = REG.util.stufe(mx > 4000 ? 1000 : mx > 1500 ? 500 : 250, mx); mx = Math.ceil(mx / u) * u;
    const X = (i) => F.pL + ((i - a0) / span) * F.pw, Y = (v) => F.pT + ((mx - v) / mx) * F.ph;
    let g = dia.gitter(F, REG.util.achse(0, mx, u), Y, (v) => dia.k(v, 1)) + dia.stunden(F, TR, X, compact ? 3 : 2, a0, a1, 23);
    /* Abschnitte mit Daten; wo kein WR einen Wert hat, bleibt eine sichtbare Luecke (grau hinterlegt) */
    const segs = dia.abschnitte(ende + 1, (i) => has[i], a0);
    for (let i = a0; i < ende; i++) if (!has[i]) g += dia.luecke(F, X(i), X(i + 1));
    stack.forEach((sl, k) => { const [area, line] = dia.band(segs, X, Y, sl.lo, sl.hi); if (area && vis(k)) g += `<path d="${area}" fill="${farben[k]}" fill-opacity=".6"/><path d="${line}" fill="none" stroke="${farben[k]}" stroke-width="1.2"/>`; });
    const pk = Math.max(...acc), pki = acc.indexOf(pk);
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-areaspline"></ha-icon>Tagesverlauf Wechselrichter</div>
      ${dia.bild(F, g)}
      ${dia.legende(I.map((u, k) => ({ name: esc(u.name), farbe: farben[k], attr: L.attr(this, k) })))}
      <div class="sub">Gestapelt · 5-Min-Mittel · ${last < 0 ? "heute noch keine Daten" : `Spitze ${fmtW(pk)} um ${hhmm(t0 + pki * 300e3)}`} · Zeitachse Sonnenauf- bis -untergang</div>`;
    if (this.box.__same) return;   /* unveraendert: Listener haengen schon */
    dia.zeiger(this.box, F, n, X, (i) => (i > last ? "" : `<b>${hhmm(t0 + i * 300e3)} · ${fmtW(acc[i])}</b>` + I.map((u, k) => (vis(k) ? `<div><i style="background:${farben[k]}"></i>${esc(u.name)}: ${fmtW(data[k][i])}</div>` : "")).join("")), { von: a0, bis: a1 });
  }
}

/* ===================================================================== */
/* wr-compare                                                             */
/* ===================================================================== */
class WrCompare extends WrBase {
  static get defaults() { return { mode: "spec", ranges: ["today", "last:7d", "last:14d", "month"], inverters: INV.map((u) => ({ name: u.name, color: u.color, kwp: u.kwp, energy: u.energy })) }; }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .tbl { padding:6px 10px; }
    .glass { container-type:inline-size; }
    .tr { display:grid; grid-template-columns: minmax(58px,1.65fr) repeat(4, minmax(0,1fr)); gap:4px; align-items:center; padding:3px 0; font-size:13px; }   /* v1.4.0: Spalten aller Zeilen gleich breit, auch bei fuenfstelligen Werten */
    @container (max-width: 310px) { .tr { font-size:11px; gap:3px; } .cl small { font-size:9px !important; } }
    .tr.h { font-size:11px; opacity:.65; } .tr.h span { text-align:center; }
    .tr .n { font-weight:600; display:flex; align-items:center; gap:6px; white-space:nowrap; overflow:hidden; }
    .tr .n i { width:8px; height:8px; border-radius:50%; flex:none; } .tr .n span { overflow:hidden; text-overflow:ellipsis; min-width:0; }
    /* v1.3.5: auf dem Handy zweizeilig – „Growatt 2,0“ und „Growatt 1,5“ standen beide als „Growat…“ da */
    .compact .tr .n { gap:4px; font-size:12px; line-height:1.15; white-space:normal; } .compact .tr .n .qi ha-icon { --mdc-icon-size:12px; }
    .compact .tr .n > span:last-child { overflow-wrap:anywhere; }
    .cl { text-align:center; border-radius:7px; padding:5px 2px; font-variant-numeric: tabular-nums; font-weight:700; line-height:1.15; }
    .cl small { display:block; font-weight:400; font-size:10px; opacity:.7; }
    .tr.sum .cl.gap small { color:#a35200; opacity:1; }
    .tr.sum { border-top:1px solid var(--ea-tr2,rgba(0,0,0,0.1)); margin-top:4px; padding-top:6px; }
    .seg { display:flex; justify-content:center; gap:6px; margin-bottom:8px; }
    .seg button { cursor:pointer; border:1px solid var(--ea-tr2,rgba(0,0,0,0.15)); background: rgba(var(--ea-krgb,255,255,255),0.4); border-radius:12px; padding:3px 12px; font-size:12px; color:var(--ea-schrift); }
    .seg button.on { background:var(--ea-akzent,#000080); color:#fff; border-color:var(--ea-akzent,#000080); }
    .sub.wq { color:#a11a1a; opacity:.9; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, I = c.inverters || [], mode = this._mode || c.mode;
    const qk = {}, anyX = I.some((u) => u && u.quelle === "extern"), R = rgs(c.ranges);
    const vals = I.map((u, i) => {
      const iv = [].concat(u.energy || []).map((id) => kwh(h, id));
      if (u.quelle !== "extern") { if (anyX) qk[i] = [{ k: "ha", t: `${u.name}: intern (Home Assistant)` }]; return iv; }
      const x = this._ext(u.zaehler, R, u.zaehler_statistik); qk[i] = dbHinweis(u.name, x);
      return x && x.st === "nozaehler" ? iv : x && Array.isArray(x.v) ? x.v : R.map(() => null);
    });
    const show = (v, u) => (v == null ? null : mode !== "spec" ? v : u.kwp ? v / u.kwp : null);   /* v1.3.4: ohne Nennleistung kein kWh/kWp (vorher standen dort die kWh und verdarben die Farbskala) */
    // Heatmap je Spalte: bester Wert gruen, schwaechster rot
    const colScale = COLS.map((_, j) => { const a = I.map((u, i) => show(vals[i][j], u)).filter((x) => x != null); return [Math.min(...a), Math.max(...a)]; });
    const bg = (v, j) => { if (v == null) return "transparent"; const [lo, hi] = colScale[j]; const t = hi > lo ? (v - lo) / (hi - lo) : 1;
      const r = Math.round(220 - 150 * t), g = Math.round(90 + 110 * t); return `rgba(${r},${g},70,0.35)`; };
    const rows = I.map((u, i) => `<div class="tr"><span class="n"><i style="background:${REG.util.farbe(u.color, i)}"></i>${qk[i] ? qk[i].map((n) => qIcon(n.k, n.t)).join("") : ""}<span title="${esc(u.name)}">${esc(u.name)}</span></span>${COLS.map((_, j) => {
      const v = show(vals[i][j], u);
      return `<span class="cl" style="background:${bg(v, j)}">${fmtN(v, mode === "spec" ? 2 : 1)}<small>${mode === "spec" ? fmtKwh(vals[i][j]) + " kWh" : u.kwp ? fmtN(vals[i][j] != null ? vals[i][j] / u.kwp : null, 2) + "/kWp" : ""}</small></span>`;
    }).join("")}</div>`).join("");
    /* Summe je Spalte: nur vorhandene Werte; Abdeckung = Anteil der Nennleistung mit Daten (ohne kWp: Anteil der Zeilen) */
    const sums = COLS.map((_, j) => {
      let s = 0, n = 0, tot = 0, kA = 0, kH = 0, sK = 0; const miss = [];   /* v1.5.2: sK = Ertrag nur der Anlagen mit Nennleistung, sonst war kWh/kWp in der Summe zu hoch */
      I.forEach((u, i) => {
        if (!u || !(u.quelle === "extern" || isSet([].concat(u.energy || [])[j]))) return;
        tot++; kA += u.kwp || 0;
        const v = vals[i][j];
        if (v == null) { miss.push(u.name); return; }
        s += v; n++; if (u.kwp) { kH += u.kwp; sK += v; }
      });
      const cov = !tot ? null : kA ? (kH / kA) * 100 : (n / tot) * 100;
      return { s: n ? s : null, k: kH, sK, cov, gap: miss.length > 0, tip: `ohne Daten: ${miss.join(", ")}` };
    });
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Erträge im Vergleich</div>
      <div class="seg"><button data-m="spec" class="${mode === "spec" ? "on" : ""}">kWh/kWp</button><button data-m="abs" class="${mode === "abs" ? "on" : ""}">kWh</button></div>
      <div class="inner tbl">
        <div class="tr h"><span></span>${(anyX ? colL(rgs(c.ranges)) : COLS).map((l) => `<span>${l}</span>`).join("")}</div>${rows}
        <div class="tr sum"><span class="n">Summe</span>${sums.map((x) => `<span class="cl${x.gap ? " gap" : ""}"${x.gap ? ` title="${esc(x.tip)}"` : ""}>${fmtKwh(x.s)}<small>${x.gap ? fmtN(x.cov, 0) + " % · " : ""}${fmtN(x.s != null && x.k ? x.sK / x.k : null, 2)}/kWp</small></span>`).join("")}</div>
      </div>
      <div class="sub">Farbe je Spalte: grün = bester, rot = schwächster Wert · Summe in kWh${sums.some((x) => x.gap) ? " · % = Anteil der Nennleistung mit Daten, Summe ohne fehlende WR" : ""}</div>`;
    if (!this.box.__same) this.shadowRoot.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => { this._mode = b.dataset.m; this._update(true); }));
  }
}

/* ===================================================================== */
/* wr-unit                                                                */
/* ===================================================================== */
class WrUnit extends WrBase {
  static get defaults() { return { name: "Wechselrichter", kwp: 1, energy: [] }; }
  static getStubConfig() { return JSON.parse(JSON.stringify(INV[0])); }
  static get throttle() { return 3000; }
  static get css() {
    return `
    .hd { display:flex; align-items:center; gap:10px; margin-bottom:8px; }
    .ic { width:42px; height:42px; border-radius:12px; display:flex; align-items:center; justify-content:center; background: var(--c); flex:none; box-shadow: 0 4px 12px -6px var(--c); }
    .ic ha-icon { --mdc-icon-size:24px; color:#fff; }
    .hn { font-size:16px; font-weight:800; line-height:1.15; } .hn small { display:block; font-size:12px; font-weight:400; opacity:.65; }
    .hp { margin-left:auto; text-align:right; } .hp b { display:block; font-size:24px; font-weight:800; line-height:1.1; }
    .spark { margin:6px 0 4px; }
    .ports { display:grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap:6px; margin-top:8px; }
    .ports div { padding:6px 8px; } .ports b { display:block; font-size:14px; }
    `;
  }
  update(force) {
    const h = this._hass, c = this._config;
    const p = power(h, c), util = c.kwp && p != null ? Math.min(100, (p / (c.kwp * 1000)) * 100) : null;
    const notes = [], en = srcVals(this, h, c, c.energy || [], "quelle", "zaehler", rgs(c.ranges), notes, c.name || "WR");
    const cmp = c.compare ? pw(h, c.compare) : null, cmpOk = c.compare && cmp != null;
    let dev = "";
    if (cmpOk && p != null && Math.max(p, Math.abs(cmp)) >= 30) {
      const pct = ((Math.abs(cmp) - (p || 0)) / Math.max(p || 0, Math.abs(cmp))) * 100;
      dev = `<span class="pill ${Math.abs(pct) > 15 ? "bad" : Math.abs(pct) > 6 ? "warn" : "ok"}"><ha-icon icon="mdi:scale-balance"></ha-icon>WR meldet ${fmtW(Math.abs(cmp))} · ${pct > 0 ? "+" : ""}${fmtN(pct, 0)} %</span>`;
    } else if (c.compare) dev = `<span class="pill"><ha-icon icon="mdi:scale-balance"></ha-icon>WR meldet ${cmp == null ? "nichts" : fmtW(Math.abs(cmp))}</span>`;
    const t = num(h, c.temp);
    const tp = c.temp ? `<span class="pill ${t != null && t >= 70 ? "bad" : t != null && t >= 60 ? "warn" : ""}"><ha-icon icon="mdi:thermometer"></ha-icon>${t == null ? "–" : fmtN(t, 0) + " °C"}</span>` : "";
    const vi = isSet(c.voltage) || isSet(c.current) ? `<span class="pill"><ha-icon icon="mdi:sine-wave"></ha-icon>${[isSet(c.voltage) ? fmtN(num(h, c.voltage), 0) + " V" : null, isSet(c.current) ? fmtN(num(h, c.current), 1) + " A" : null].filter(Boolean).join(" · ")}</span>` : "";
    const ports = (c.ports || []).length ? `<div class="ports">${c.ports.map((pt) => { const v = pw(h, pt.power);
      return `<div class="inner"><span class="kl">${esc(pt.name)}</span><b class="num">${fmtW(v)}</b><div class="hb" style="margin-top:4px"><i style="width:${c.kwp ? Math.min(100, ((v || 0) / ((c.kwp * 1000) / c.ports.length)) * 100) : 0}%;background:${esc(c.color || C.solar)}"></i></div></div>`; }).join("")}</div>` : "";
    if (this._dirty || !this._built) {
      this.box.innerHTML = `<div id="top"></div><div class="spark" id="sp"${isSet(c.power) ? "" : ' style="display:none"'}><div class="load">…</div></div><div id="bot"></div>`;
      ["top", "bot"].forEach((x) => REG.util.guardHTML(this.$(x)));   /* v1.3.4: unveraendertes HTML nicht alle 3 s neu aufbauen */
      this._built = true; this._dirty = false; if (this._res) this._draw();
    }
    this.$("top").innerHTML = `
      <div class="hd" style="--c:${esc(c.color || C.solar)}">
        <div class="ic"><ha-icon icon="${esc(c.icon || "mdi:solar-panel")}"></ha-icon></div>
        <div class="hn">${esc(c.name)}<small>${esc(c.sub || "")}${c.kwp ? " · " + fmtN(c.kwp, 1) + " kW" : ""}</small></div>
        <div class="hp"><b class="num" style="color:${(p || 0) > 5 ? C.solar : "#777"}">${fmtW(p)}</b><span class="kl num">${util == null ? "" : fmtN(util, 0) + " % Last"}</span></div>
      </div>
      <div class="hb"><i style="width:${util || 0}%;background:${esc(c.color || C.solar)}"></i></div>
      <div class="pills" style="margin-top:8px">${dev}${tp}${vi}</div>${ports}`;
    const enOn = anySet(c.energy) || c.quelle === "extern";
    this.$("bot").innerHTML = (enOn ? `<div class="g4" style="margin-top:8px">${(c.quelle === "extern" ? colL(rgs(c.ranges)) : COLS).map((l, i) => `<div class="inner box"><span class="kl">${l}</span><span class="kv num">${fmtKwh(en[i])}</span><span class="kl num" style="font-size:10px">${c.kwp && en[i] != null ? fmtN(en[i] / c.kwp, 2) + " /kWp" : "kWh"}</span></div>`).join("")}</div>` : "") + noteHtml(notes);
    if (isSet(c.power)) this._heute(force, [c.power]);
  }
  _draw() {
    const box = this.$("sp"); if (this._leer(box)) return;
    const c = this._config, n = this._n(), d = this._series(c.power), [a0, a1] = this._sunRange(n), span = Math.max(1, a1 - a0);
    const W = Math.max(260, (this._w || 400) - 32), H = 64, mx = Math.max(c.kwp ? c.kwp * 1000 : 100, ...d.filter((v) => v != null));
    const X = (i) => ((i - a0) / span) * W, Y = (v) => H - 2 - (v / mx) * (H - 6);
    /* Linie und Flaeche je Abschnitt - fehlende Werte bleiben Luecke */
    let top = "", area = "", first = -1, sA = -1, prev = false;
    for (let i = a0; i <= a1 + 1; i++) {
      const ok = i <= a1 && d[i] != null;
      if (ok) { if (first < 0) first = i; top += `${prev ? "L" : "M"}${X(i).toFixed(1)},${Y(d[i]).toFixed(1)} `; if (sA < 0) sA = i; }
      else if (sA >= 0) { let seg = ""; for (let q = sA; q < i; q++) seg += `${q === sA ? "M" : "L"}${X(q).toFixed(1)},${Y(d[q]).toFixed(1)} `; area += `${seg}L${X(i - 1).toFixed(1)},${H} L${X(sA).toFixed(1)},${H} Z `; sA = -1; }
      prev = ok;
    }
    const pk = Math.max(0, ...d.filter((v) => v != null));
    box.innerHTML = first < 0 ? `<div class="kl" style="text-align:center">heute noch keine Daten</div>` :
      `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none" style="display:block;height:${H}px">
        <line x1="0" x2="${W}" y1="${Y(c.kwp ? c.kwp * 1000 : mx)}" y2="${Y(c.kwp ? c.kwp * 1000 : mx)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.15" stroke-dasharray="3 3"/>
        <path d="${area}" fill="${esc(c.color || C.solar)}" fill-opacity=".25"/>
        <path d="${top}" fill="none" stroke="${esc(c.color || C.solar)}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
       <div class="kl" style="display:flex;justify-content:space-between"><span>${hhmm(new Date(this._t0.getTime() + a0 * 300e3))}</span><span>Spitze heute ${fmtW(pk)}</span><span>${hhmm(new Date(this._t0.getTime() + a1 * 300e3))}</span></div>`;
  }
  getCardSize() { return 5; }
}

const QUELLE = SEL([["intern", "intern (Sensoren)"], ["extern", "extern (DB-Server, Zählerstand)"]]), VIER = (k) => ({ [k]: `${k} (Liste: Heute, 7 Tage, 14 Tage, Monat)` });
const FELDER = {
  "wr-overview": { fields: [f("total_power", "Gesamtleistung (W)", ENT), f("total_invert", "Vorzeichen umdrehen", BOOL),
      f("warn_ratio", "Warnung unter % vom Median", NUM(10, 100)), f("min_kwh", "Warnung erst ab Tagesertrag (kWh)", NUM(0, 10, 0.1)),
      f("total_quelle", "Gesamt: Datenquelle", QUELLE), f("total_zaehler", "Gesamt: Zählerstand für extern", ENT),
      f("total_zaehler_statistik", "Gesamt: Statistik für Fallback (leer = Zählerstand)", ENT), f("ranges", "Zeiträume für extern", OBJ)], listen: { ...VIER("total_energy"), inverters: "Wechselrichter (YAML-Liste)" } },
  "wr-day": { fields: [], listen: { inverters: "Kurven (YAML-Liste)" } },
  "wr-compare": { fields: [f("mode", "Standardansicht", SEL([["spec", "kWh/kWp"], ["abs", "kWh"]])), f("ranges", "Zeiträume für extern (today, week, month, year, last:7d …)", OBJ)], listen: { inverters: "Wechselrichter (YAML-Liste)" } },
  "wr-unit": { fields: [f("name", "Name", TXT), f("sub", "Untertitel", TXT), f("color", "Farbe", COLOR), f("icon", "Icon", ICON), f("kwp", "Nennleistung (kW)", NUM(0, 100, 0.1)), f("power", "Leistung (W, Shelly)", ENT),
      f("quelle", "Datenquelle", QUELLE), f("zaehler", "Zählerstand für extern", ENT), f("zaehler_statistik", "Statistik für Fallback (leer = Zählerstand)", ENT), f("ranges", "Zeiträume für extern", OBJ),
      f("compare", "WR-eigene Leistung (Vergleich)", ENT), f("temp", "Temperatur", ENT), f("voltage", "String-Spannung", ENT), f("current", "String-Strom", ENT)], listen: { ...VIER("energy"), ports: "Eingänge / Module (YAML-Liste)" } },
};
/* v1.3.4: Felder, die eine Entitaet erwarten (Entitaets-Auswahl im Editor, auch in Listen) */
const ZE = ["zaehler", "zaehler_statistik"], MESS = ["compare", "temp", "voltage", "current"];
const ENTF = { "wr-overview": ["power", "energy:4", "total_energy:4", "total_power", "total_zaehler", "total_zaehler_statistik", ...ZE, ...MESS], "wr-day": ["power"], "wr-compare": ["energy:4", ...ZE], "wr-unit": ["power", "energy:4", ...ZE, ...MESS] };
const LABELS = { quelle: "Datenquelle (intern / extern)", zaehler: "Zählerstand für extern (kWh, in ltss)", zaehler_statistik: "Statistik für Fallback (leer = Zählerstand)", ranges: "Zeitraum für extern" };
for (const [type, K, label] of [["wr-overview", WrOverview, "Übersicht"], ["wr-day", WrDay, "Tagesverlauf"], ["wr-compare", WrCompare, "Ertragsvergleich"], ["wr-unit", WrUnit, "Einzelner WR"]])
  REG.melde(type, K, { label: `Wechselrichter: ${label}`, group: "Wechselrichter", groupIcon: "mdi:solar-power-variant", ...FELDER[type] },
    { req: [type === "wr-unit" ? "power" : "inverters"], ent: ENTF[type], labels: /compare|overview/.test(type) ? LABELS : null });

});

/* ===== energie-atlas-sigenergy ===== */
/* energie-atlas-sigenergy – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, anySet, num, pw, kwh, ztext, fmtN, fmtW, fmtKwh, hhmm, socColor, rueckText, lueckText, hinweise, hinwZeile, ohne, FARBE, kreisDeckkraft, flussLinie, speicher, WTAG, RUHE_W, text, schnitt } = REG.util;
const { ENT, ENTS, TXT, BOOL, NUM, f } = REG.util.feld;
const C = FARBE;

const fmtE = (v) => (v == null ? "–" : Math.abs(v) >= 1000 ? `${fmtN(v / 1000, 2)} MWh` : `${fmtKwh(v)} kWh`);
const TR = {
  Running: "In Betrieb", Standby: "Standby", Shutdown: "Aus", Fault: "Störung", Starting: "Startet", Stopped: "Gestoppt",
  "On Grid": "Netzparallel", "Off Grid": "Inselbetrieb", "Maximum Self Consumption": "Max. Eigenverbrauch",
  "AI Mode": "KI-Modus", TOU: "Zeittarif", "Fully Fed to Grid": "Volleinspeisung", "Remote EMS": "Fern-EMS",
  Custom: "Benutzerdefiniert",
};
/* v1.3.5: neuere Fassungen der Integration melden running / on_grid / max_self_consumption statt „Running“ / „On Grid“ */
const TR2 = { running: "In Betrieb", shutdown: "Aus", fault: "Störung", environmental_abnormality: "Umgebungsfehler", starting: "Startet", stopped: "Gestoppt", standby: "Standby",
  on_grid: "Netzparallel", off_grid: "Inselbetrieb", off_grid_auto: "Inselbetrieb", off_grid_manual: "Inselbetrieb (von Hand)", on_generator: "Generatorbetrieb",
  max_self_consumption: "Max. Eigenverbrauch", maximum_self_consumption: "Max. Eigenverbrauch", ai_mode: "KI-Modus", tou: "Zeittarif", full_feed_in_to_grid: "Volleinspeisung",
  fully_fed_to_grid: "Volleinspeisung", vpp_scheduling: "VPP-Steuerung", remote_ems: "Fern-EMS", custom: "Benutzerdefiniert", unknown_alarm: "unbekannte Meldung" };
const tr = (h, id) => { const s = text(h, id); return s == null ? ztext(h, id) : TR[s] || TR2[s.toLowerCase().replace(/ /g, "_")] || s; };   // Zustand auf Deutsch
const amNetz = (s) => /^on[ _]grid$/i.test(s || "");
/* „Unknown Alarm“: die Integration kann die Meldung des Geraets nicht deuten – gelb statt dauerhaft roter Alarm */
const unklar = (s) => /^unknown[ _]alarm$/i.test(s || "");
const ledColor = (s) => (s == null ? "#9e9e9e" : /Running/i.test(s) ? "#2e9d3a" : /Fault|Alarm/i.test(s) ? "#c0392b" : "#e0a000");

const BASE_CSS = stil("grund", "werte", "diagramm", "legende", "bidi", "pillen", "kennzahl") + `
  /* v1.3.4: lange Listen brechen um statt ueber die Karte zu ragen */
  .ring { transition: all .6s; }
`;

class SigBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
}

/* ===================================================================== */
/* sig-hero: SigenStor live                                               */
/* ===================================================================== */
const ALARMS = [1, 2, 3, 4, 5, 6, 7].map((i) => `sensor.sigen_plant_general_alarm_${i}`)
  .concat([1, 2, 3, 4, 5].map((i) => `sensor.sigen_inverter_alarm_${i}`));

class SigHero extends SigBase {
  static get defaults() {
    return {
      name: "SigenStor EC 15",
      strings: [
        { name: "String 1", sub: "Ost", power: "" },
        { name: "String 2", sub: "Ost", power: "" },
        { name: "String 3", sub: "West", power: "" },
      ],
      pv_power: "",
      battery_power: "",
      soc: "",
      capacity: "",
      ac_power: "",
      shelly: "",
      shelly_invert: true,
      running: "",
      grid_status: "",
      ems_mode: "",
      pcs_temp: "",
      cell_temp: "",
      alarms: ALARMS,
      alarm_ok: "No Problem",
      pv_today: "",
      pv_yesterday: "",
      charge_today: "",
      discharge_today: "",
      pv_max: 16000,
    };
  }
  static get throttle() { return 1500; }
  static get css() {
    return stil("fluss", "kennzahl_eng") + `
    .hero { grid-template-columns: 1.45fr 1fr; }
    .flow { height: 370px; }
    .compact .flow { height: 320px; margin-bottom: 12px; }
    .ln { opacity:.2; }
    .node { --s:62px; gap:1px; }
    .circ {
      background: rgba(var(--ea-krgb,255,255,255),var(--ea-kreis,0.84)); transition: border-color .6s; }
    .compact .node { --s:52px; }
    .circ ha-icon { --mdc-icon-size: 26px; }
    .compact .circ ha-icon { --mdc-icon-size: 22px; }
    .node.big { --s:80px; }
    .compact .node.big { --s:64px; }
    .node.big .circ ha-icon { --mdc-icon-size: 32px; }
    .node.off .circ { opacity:.55; }
    .soc { position:absolute; inset:-8px; border-radius:50%;
      background: conic-gradient(var(--sc) calc(var(--p) * 1%), var(--ea-tr,rgba(0,0,0,0.08)) 0);
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
              mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px)); transition: all .8s; }
    .nv { font-size:15px; margin-top:3px; }
    .compact .nv { font-size:13px; }
    .nl { font-size:11px; }
    .dev { position:absolute; transform: translate(-50%, -50%); }
    .devbox { width:124px; padding:10px 8px 14px; border-radius:16px; text-align:center; position:relative;
      background: linear-gradient(160deg, rgba(255,255,255,0.94), rgba(232,238,248,0.84));
      border:2px solid #2b2f3a; box-shadow: 0 8px 24px -10px rgba(0,0,0,0.5), inset 0 0 0 3px rgba(255,255,255,0.6); }
    .devbox::after { content:""; position:absolute; left:50%; bottom:6px; transform:translateX(-50%); width:36px; height:3px; border-radius:2px;
      background: var(--led, #2e9d3a); box-shadow: 0 0 8px var(--led, #2e9d3a); }
    .compact .devbox { width:100px; padding:8px 6px 12px; }
    .devbox { color:#000; } .dn { font-size:10px; font-weight:800; letter-spacing:1.5px; opacity:.55; }
    .dv { font-size:21px; font-weight:800; margin:2px 0 0; }
    .compact .dv { font-size:16px; }
    .dl { font-size:11px; opacity:.7; }
    .side { display:flex; flex-direction:column; gap:10px; }
    .head { padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .hn { font-size:17px; font-weight:800; }
    .cmp { padding:10px 12px; }
    .cmp .row { display:flex; justify-content:space-between; font-size:13px; padding:2px 0; }
    .cmp .row b { font-variant-numeric: tabular-nums; }
    .cmp .dif { font-size:12px; margin-top:6px; display:flex; justify-content:space-between; }
    .kpi .kl small { opacity:.85; }
    /* v1.3.5: schmale Kennzahlen (Tablet hochkant): Zahl und Einheit bleiben in einer Zeile */
    @container (max-width: 320px) { .kpi { padding:8px; gap:7px; } .kpi .kv { font-size:15px; } .kpi .ring { width:34px; height:34px; } .kpi .ring::after { width:26px; height:26px; } .kpi .ring ha-icon { --mdc-icon-size:16px; } }
    
    `;
  }
  _build() {
    const c = this._config;
    kreisDeckkraft(this.box, c.kreis_deckkraft);
    const n = Math.max(1, (c.strings || []).length);
    const SP = (c.strings || []).map((_, i) => [n === 1 ? 50 : 14 + (72 * i) / (n - 1), 13]);
    const INV = [50, 50], BAT = [20, 84], AC = [80, 84];
    const q = (a, b, cx, cy) => `M ${a[0]} ${a[1]} Q ${cx} ${cy} ${b[0]} ${b[1]}`;
    let paths = SP.map((p, i) => `<path class="ln" id="p-s${i}" d="${q(p, INV, p[0], 40)}" stroke="${C.solar}"/>`).join("");
    paths += `<path class="ln" id="p-bat" d="${q(INV, BAT, 20, 50)}" stroke="${C.batt}"/>`;
    paths += `<path class="ln" id="p-ac" d="${q(INV, AC, 80, 50)}" stroke="${C.ac}"/>`;
    const node = (id, pos, icon, label, color, cls = "", extra = "") => `
      <div class="node ${cls}" id="n-${id}" style="left:${pos[0]}%;top:${pos[1]}%;--c:${color}">
        <div class="circ">${extra}<ha-icon icon="${icon}" id="i-${id}"></ha-icon></div>
        <div class="nv num" id="v-${id}">–</div><div class="nl" id="l-${id}">${label}</div>
      </div>`;
    const strs = (c.strings || []).map((s, i) => node(`s${i}`, SP[i], "mdi:solar-panel", `${esc(s.name)}${s.sub ? " · " + esc(s.sub) : ""}`, C.solar)).join("");
    const short = String(c.name || "").replace(/^SigenStor\s*/i, "") || "WR";
    this.box.innerHTML = `
      <div class="hero">
        <div class="flow">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">${paths}</svg>
          ${strs}
          <div class="dev" style="left:${INV[0]}%;top:${INV[1]}%"><div class="devbox" id="devbox">
            <div class="dn">${esc(short.toUpperCase())}</div><div class="dv num" id="v-inv">–</div><div class="dl" id="l-inv">PV gesamt</div>
          </div></div>
          ${node("bat", BAT, "mdi:home-battery", "Akku", C.batt, "big", '<div class="soc" id="soc"></div>')}
          ${node("ac", AC, "mdi:home-lightning-bolt", "AC-Ausgang", C.ac, "big")}
        </div>
        <div class="side">
          <div class="inner head"><div><div class="hn">${esc(c.name || "Sigenergy")}</div><div class="kl num" id="h-sub">–</div></div>
            <span class="pill" id="p-run">–</span></div>
          <div class="pills">
            <span class="pill" id="p-grid"><ha-icon icon="mdi:transmission-tower"></ha-icon><span>–</span></span>
            <span class="pill" id="p-ems"><ha-icon icon="mdi:cog-transfer-outline"></ha-icon><span>–</span></span>
            <span class="pill" id="p-alarm"><ha-icon icon="mdi:shield-check-outline"></ha-icon><span>–</span></span>
            <span class="pill" id="p-pcs"><ha-icon icon="mdi:thermometer"></ha-icon><span>–</span></span>
            <span class="pill" id="p-cell"><ha-icon icon="mdi:battery-heart-variant"></ha-icon><span>–</span></span>
          </div>
          <div class="inner cmp">
            <div class="kl" style="margin-bottom:4px">Messvergleich AC-Seite</div>
            <div class="row"><span>Wechselrichter meldet</span><b id="c-wr">–</b></div>
            <div class="row"><span>Shelly misst</span><b id="c-sh">–</b></div>
            <div class="bidi" style="margin-top:6px"><i id="c-bar"></i></div>
            <div class="dif"><span class="kl">Abweichung</span><b class="num" id="c-d">–</b></div>
          </div>
          <div class="kpis">
            <div class="inner kpi"><div class="ring" id="r-pv" style="--c:${C.solar};--p:0"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></div>
              <div><div class="kv num" id="k-pv">–</div><div class="kl" id="k-pvl">PV heute</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:#8a6d00"><ha-icon icon="mdi:calendar-arrow-left"></ha-icon></div>
              <div><div class="kv num" id="k-y">–</div><div class="kl">PV gestern</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:${C.batt}"><ha-icon icon="mdi:battery-arrow-up"></ha-icon></div>
              <div><div class="kv num" id="k-c">–</div><div class="kl">Geladen heute</div></div></div>
            <div class="inner kpi"><div class="ico" style="--c:${C.dis}"><ha-icon icon="mdi:battery-arrow-down"></ha-icon></div>
              <div><div class="kv num" id="k-d">–</div><div class="kl">Entladen heute</div></div></div>
          </div>
        </div>
      </div>`;
    this._dirty = false;
  }
  _line(id, w, rev) { flussLinie(this.$(id), w, rev); }
  _pill(id, text, cls, icon) {
    const p = this.$(id);
    if (!p) return;
    if (p.className !== `pill ${cls || ""}`) p.className = `pill ${cls || ""}`;
    const s = p.querySelector("span") || p;
    if (s.textContent !== text) s.textContent = text;
    if (icon) { const i = p.querySelector("ha-icon"); if (i && i.getAttribute("icon") !== icon) i.setAttribute("icon", icon); }
  }
  update() {
    if (this._dirty) { this._build(); REG.util.guardText(this.box); REG.util.guardHTML(this.$("k-pvl")); }
    const h = this._hass, c = this._config, $ = (id) => this.$(id);
    const vis = (id, sel, on) => { const e = $(id), b = sel ? e && e.closest(sel) : e; if (b) b.style.display = on ? "" : "none"; };
    vis("p-run", null, isSet(c.running)); vis("p-grid", null, isSet(c.grid_status)); vis("p-ems", null, isSet(c.ems_mode));
    vis("p-alarm", null, anySet(c.alarms)); vis("p-pcs", null, isSet(c.pcs_temp)); vis("p-cell", null, isSet(c.cell_temp));
    vis("c-wr", ".cmp", isSet(c.shelly)); vis("n-ac", null, isSet(c.ac_power)); vis("p-ac", null, isSet(c.ac_power));
    vis("k-pv", ".kpi", isSet(c.pv_today)); vis("k-y", ".kpi", isSet(c.pv_yesterday)); vis("k-c", ".kpi", isSet(c.charge_today)); vis("k-d", ".kpi", isSet(c.discharge_today));
    let sum = 0, sumOk = false;
    (c.strings || []).forEach((s, i) => {
      const wr = pw(h, s.power), w = Math.max(0, wr || 0);
      sum += w; if (wr != null) sumOk = true;
      this._line(`p-s${i}`, w);
      $(`v-s${i}`).textContent = wr == null ? "–" : fmtW(w);
      $(`n-s${i}`).classList.toggle("off", w <= RUHE_W);
    });
    const pvR = (c.pv_power ? pw(h, c.pv_power) : null) ?? (sumOk ? sum : null), pv = Math.max(0, pvR || 0);   /* v1.3.4: ohne jeden Wert "–" statt "0 W / PV ruht" */
    const batR = pw(h, c.battery_power), bat = batR || 0;
    const acR = pw(h, c.ac_power), ac = acR || 0;
    const soc = num(h, c.soc), cap = kwh(h, c.capacity);
    this._line("p-bat", bat, bat < 0);
    this._line("p-ac", ac, ac < 0);

    $("v-inv").textContent = pvR == null ? "–" : fmtW(pv);
    $("l-inv").textContent = pvR == null ? "PV gesamt" : pv > RUHE_W ? `PV · ${fmtN(Math.min(100, (pv / (c.pv_max || 16000)) * 100), 0)} % Last` : "PV ruht";
    $("v-bat").textContent = fmtW(batR, true);
    $("l-bat").textContent = [speicher.text(batR, ""), soc != null ? fmtN(soc, 0) + " %" : ""].filter(Boolean).join(" · ") || "Akku";
    $("n-bat").style.setProperty("--c", bat < -RUHE_W ? C.dis : C.batt);
    $("soc").style.setProperty("--p", soc == null ? 0 : soc);
    $("soc").style.setProperty("--sc", socColor(soc));
    $("i-bat").setAttribute("icon", speicher.icon(soc, bat));
    $("v-ac").textContent = fmtW(acR);
    $("l-ac").textContent = ac > RUHE_W ? "AC-Ausgang" : ac < -RUHE_W ? (bat > RUHE_W ? "AC-Laden" : "Eigenbedarf") : "AC";   /* v1.3.5: Akku ruht = kein Laden */
    $("n-ac").style.setProperty("--c", ac < -RUHE_W && bat > RUHE_W ? C.export : C.ac);

    const run = text(h, c.running);
    $("devbox").style.setProperty("--led", isSet(c.running) ? ledColor(run) : "#9e9e9e");
    this._pill("p-run", tr(h, c.running), /Running/i.test(run || "") ? "ok" : /Fault/i.test(run || "") ? "bad" : "warn");
    const gs = text(h, c.grid_status);
    this._pill("p-grid", tr(h, c.grid_status), amNetz(gs) ? "ok" : "warn");
    this._pill("p-ems", tr(h, c.ems_mode), "");
    const al0 = [].concat(c.alarms || []).map((id) => text(h, id)), al = al0.filter((v) => v != null), alNa = al0.length - al.length;
    const ab = al.filter((v) => v !== (c.alarm_ok || "No Problem")), bad = ab.filter((v) => !unklar(v)), unk = ab.length - bad.length;
    this._pill("p-alarm", bad.length ? `${bad.length} Alarm${bad.length > 1 ? "e" : ""}` : unk ? `${unk} unbekannte Meldung${unk > 1 ? "en" : ""}` : !al0.length ? "Keine Alarme" : alNa === al0.length ? "Alarme: keine Daten" : alNa ? `Keine Alarme · ${alNa} n. v.` : "Keine Alarme", bad.length ? "bad" : unk || alNa ? "warn" : "ok",
      bad.length ? "mdi:alert-octagon-outline" : unk ? "mdi:alert-circle-outline" : "mdi:shield-check-outline");
    $("p-alarm").title = ab.length ? [].concat(c.alarms || []).filter((id) => ab.includes(text(h, id))).map((id) => `${id}: ${text(h, id)}`).join("\n") : "";
    const pt = num(h, c.pcs_temp), ct = num(h, c.cell_temp);
    this._pill("p-pcs", `WR ${fmtN(pt, 0)} °C`, pt != null && pt >= 70 ? "bad" : pt != null && pt >= 60 ? "warn" : "");
    this._pill("p-cell", `Zellen ${fmtN(ct, 0)} °C`, ct != null && (ct >= 45 || ct <= 3) ? "bad" : ct != null && (ct >= 38 || ct <= 8) ? "warn" : "");
    $("h-sub").textContent = cap != null && soc != null ? `Akku ${fmtKwh((soc / 100) * cap)} von ${fmtKwh(cap)} kWh` : "";

    // Messvergleich Wechselrichter vs. Shelly
    const sh0 = pw(h, c.shelly);
    const sh = sh0 == null ? null : sh0 * (c.shelly_invert ? -1 : 1);
    $("c-wr").textContent = fmtW(acR, true);
    $("c-sh").textContent = fmtW(sh, true);
    if (sh == null || acR == null) { $("c-d").textContent = "–"; $("c-d").style.color = ""; $("c-bar").style.width = "0"; }
    else {
      const d = sh - ac, ref = Math.max(Math.abs(ac), Math.abs(sh));
      if (ref < 30) { $("c-d").textContent = "zu gering für Vergleich"; $("c-d").style.color = ""; $("c-bar").style.width = "0"; }
      else {
        const pct = (Math.abs(d) / ref) * 100;
        $("c-d").textContent = `${fmtW(d, true)} · ${fmtN(pct, pct < 10 ? 1 : 0)} %`;
        $("c-d").style.color = pct > 15 ? "#a11a1a" : pct > 6 ? "#a35200" : "#1b6b1b";
        const w = Math.min(50, (pct / 30) * 50), bar = $("c-bar");
        bar.style.background = pct > 15 ? "#c0392b" : pct > 6 ? C.dis : C.export;
        bar.style.width = w + "%";
        bar.style.left = d >= 0 ? "50%" : 50 - w + "%";
      }
    }

    const pt0 = kwh(h, c.pv_today), py = kwh(h, c.pv_yesterday);   /* v1.3.4: Wh/MWh umrechnen */
    $("k-pv").textContent = fmtKwh(pt0) + " kWh";
    $("r-pv").style.setProperty("--p", pt0 != null && py ? Math.min(100, (pt0 / py) * 100) : 0);
    $("k-pvl").innerHTML = pt0 != null && py ? `PV heute <small>· ${fmtN((pt0 / py) * 100, 0)} % v. gestern</small>` : "PV heute";
    $("k-y").textContent = fmtKwh(py) + " kWh";
    $("k-c").textContent = fmtKwh(kwh(h, c.charge_today)) + " kWh";
    $("k-d").textContent = fmtKwh(kwh(h, c.discharge_today)) + " kWh";
  }
  getCardSize() { return 7; }
}

/* ===================================================================== */
/* sig-strings: MPPT-Strings                                              */
/* ===================================================================== */
const STR = (i, sub, color) => ({
  name: `String ${i}`, sub, color,
  power: `sensor.sigen_inverter_pv${i}_power`, voltage: `sensor.sigen_inverter_pv${i}_voltage`, current: `sensor.sigen_inverter_pv${i}_current`,
  today: `sensor.sigen_inverter_pv${i}_daily_energy`, week: "",
  two_weeks: "", month: "",
});
class SigStrings extends SigBase {
  static get defaults() {
    return {
      kwp: 16, sun: "sun.sun", total_today: "",
      strings: [STR(1, "Ost", "#f5b400"), STR(2, "Ost", "#ff8a00"), STR(3, "West", "#d84315")],
    };
  }
  static get throttle() { return 3000; }
  static get css() {
    return `
    .tiles { display:grid; grid-template-columns: repeat(var(--n,3), 1fr); gap:8px; }
    .compact .tiles { grid-template-columns: 1fr; }
    .tile { padding:10px 12px; border-top:3px solid var(--c); }
    .tn { display:flex; align-items:center; gap:6px; font-size:14px; font-weight:700; }
    .tn i { width:9px; height:9px; border-radius:50%; background:var(--c); display:inline-block; }
    .tn small { font-weight:400; opacity:.65; }
    .tp { font-size:24px; font-weight:800; margin:4px 0 0; }
    .compact .tp { font-size:20px; }
    .tui { font-size:12px; opacity:.78; display:flex; gap:12px; }
    .tiles > .tile { border-top-color: var(--c) !important; }
    .share { height:6px; border-radius:3px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; margin:8px 0 6px; }
    .share i { display:block; height:100%; background: var(--c); border-radius:3px; transition: width .6s; }
    .per { display:grid; grid-template-columns: 1fr 1fr; gap:3px 12px; font-size:12px; }
    .per span { display:flex; justify-content:space-between; gap:4px; }
    .per span em { font-style:normal; opacity:.7; }
    .per b { font-variant-numeric: tabular-nums; }
    .tot { display:grid; grid-template-columns: repeat(4, 1fr); gap:8px; padding:10px 12px; margin:8px 0; }
    .compact .tot { grid-template-columns: 1fr 1fr; }
    .tot > div { display:flex; flex-direction:column; }
    .tot .kv { font-size:16px; }
    `;
  }
  _build() {
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:solar-panel-large"></ha-icon>Strings (MPPT)</div>
      <div class="tiles" id="tiles" style="--n:${Math.max(1, (this._config.strings || []).length)}"></div>
      <div class="inner tot" id="tot"></div>
      <div id="chart"><div class="load">Lade Tagesverlauf…</div></div>`;
    ["tiles", "tot"].forEach((x) => REG.util.guardHTML(this.$(x)));   /* v1.3.4: unveraendertes HTML nicht alle 3 s neu aufbauen */
    this._dirty = false;
    if (this._res) this._draw();
  }
  update(force) {
    if (this._dirty) this._build();
    const h = this._hass, c = this._config, S = c.strings || [];
    const vals = S.map((s) => ({ pr: pw(h, s.power), p: Math.max(0, pw(h, s.power) || 0), u: num(h, s.voltage), i: num(h, s.current),
      t: kwh(h, s.today), w: kwh(h, s.week), w2: kwh(h, s.two_weeks), m: kwh(h, s.month) }));
    const sumT = vals.reduce((a, v) => a + (v.t || 0), 0) || 0;
    const sumP = vals.reduce((a, v) => a + v.p, 0);
    const oP = vals.some((v) => v.pr != null) ? ohne(S.filter((s, k) => isSet(s.power) && vals[k].pr == null).map((s) => s.name)) : "", oT = vals.some((v) => v.t != null) ? ohne(S.filter((s, k) => isSet(s.today) && vals[k].t == null).map((s) => s.name)) : "";
    const per = (lbl, v, id) => (isSet(id) ? `<span><em>${lbl}</em><b>${fmtKwh(v)}</b></span>` : "");
    this.$("tiles").innerHTML = S.map((s, k) => {
      const v = vals[k], share = sumT ? ((v.t || 0) / sumT) * 100 : 0;
      return `<div class="inner tile" style="--c:${esc(s.color || C.solar)}">
        <div class="tn"><i></i>${esc(s.name)}<small>${s.sub ? "· " + esc(s.sub) : ""}</small></div>
        <div class="tp num">${v.pr == null ? "–" : fmtW(v.p)}</div>
        <div class="tui num">${isSet(s.voltage) ? `<span>${fmtN(v.u, 0)} V</span>` : ""}${isSet(s.current) ? `<span>${fmtN(v.i, 2)} A</span>` : ""}<span>${v.t == null ? "–" : fmtN(share, 0)} % v. Tag</span></div>
        <div class="share"><i style="width:${share.toFixed(1)}%"></i></div>
        <div class="per">${per("heute", v.t, s.today)}${per("7 T", v.w, s.week)}${per("14 T", v.w2, s.two_weeks)}${per("Monat", v.m, s.month)}</div>
      </div>`;
    }).join("");
    // Verteilung nach Ausrichtung (Untertitel)
    const dir = {};
    S.forEach((s, k) => { const key = s.sub || s.name || `String ${k + 1}`; dir[key] = (dir[key] || 0) + (vals[k].t || 0); });
    const dirTxt = Object.entries(dir).map(([k, v]) => `${esc(k)} ${fmtN(sumT ? (v / sumT) * 100 : 0, 0)} %`).join(" · ");
    const tt = c.total_today ? kwh(h, c.total_today) : vals.some((v) => v.t != null) ? sumT : null;
    this.$("tot").innerHTML = `
      <div><span class="kl">Strings jetzt${oP}</span><span class="kv num" style="color:${C.solar}">${vals.some((v) => v.pr != null) ? fmtW(sumP) : "–"}</span></div>
      <div><span class="kl">Auslastung</span><span class="kv num">${c.kwp && vals.some((v) => v.pr != null) ? fmtN(Math.min(100, (sumP / (c.kwp * 1000)) * 100), 0) + " %" : "–"}</span></div>
      <div><span class="kl">Heute gesamt${c.total_today ? "" : oT}</span><span class="kv num">${fmtKwh(tt)} kWh</span></div>
      <div><span class="kl">Verteilung heute${oT}</span><span class="kv num" style="font-size:13px">${vals.some((v) => v.t != null) && dirTxt ? dirTxt : "–"}</span></div>`;
    this._verlauf(force, () => this._stats((c.strings || []).map((s) => s.power), this._t0, "5minute", ["mean"], null, { power: "W" }));
  }
  _draw() {
    const box = this.$("chart"); if (this._leer(box)) return;
    const c = this._config, S = c.strings || [], compact = this._compact();
    const t0 = this._t0.getTime(), bms = 300e3, TR = REG.util.tagRaster(t0), n = TR.n;
    /* v1.2.0: Legende klickbar – ausgeblendete Strings tragen nichts zum Stapel bei */
    const L = REG.util.leg; L.init(this, c, S.map((s) => s.name), S.map((s) => s.hidden)); const vis = (k) => !L.aus(this, k);
    const data = S.map((s, k) => (vis(k) ? dia.reihe(this._res[s.power], t0, bms, n, "mean", (v) => Math.max(0, v)) : new Array(n).fill(null)));
    const stack = []; let acc = new Array(n).fill(0);
    const has = acc.map((_, i) => data.some((a) => a[i] != null)), last = has.lastIndexOf(true);
    data.forEach((a) => { const top = acc.map((v, i) => v + (a[i] || 0)); stack.push({ lo: acc, hi: top }); acc = top; });
    const F = dia.rahmen(Math.max(300, (this._w || 600) - (compact ? 20 : 32)), compact ? 190 : 220, 40, 6, 10, 22);
    let mx = Math.max(1000, ...acc);
    const u = REG.util.stufe(mx > 8000 ? 2000 : mx > 3000 ? 1000 : 500, mx);
    mx = Math.ceil(mx / u) * u;
    const X = (i) => F.pL + (i / (n - 1)) * F.pw, Y = (v) => F.pT + ((mx - v) / mx) * F.ph;
    let g = dia.nacht(F, X, TR, this._hass.states[c.sun || "sun.sun"]) + dia.gitter(F, REG.util.achse(0, mx + 1, u), Y, (v) => dia.k(v)) + dia.stunden(F, TR, X, compact ? 6 : 3);
    /* Abschnitte mit Daten; wo kein String einen Wert hat, bleibt eine Luecke */
    const segs = dia.abschnitte(last + 1, (i) => has[i]);
    for (let i = 0; i < last; i++) if (!has[i]) g += dia.luecke(F, X(i), X(i + 1), 0.06);
    stack.forEach((sl, k) => { const [area, line] = dia.band(segs, X, Y, sl.lo, sl.hi), col = esc(S[k].color || C.solar); if (area && vis(k)) g += `<path d="${area}" fill="${col}" fill-opacity=".55"/><path d="${line}" fill="none" stroke="${col}" stroke-width="1.4"/>`; });
    g += dia.jetzt(F, X, t0, bms, n);
    box.innerHTML = `${dia.bild(F, g)}
      ${dia.legende(S.map((s, k) => ({ name: `${esc(s.name)}${s.sub ? " · " + esc(s.sub) : ""}`, farbe: esc(s.color || C.solar), attr: L.attr(this, k) })))}<div class="sub">Tagesverlauf gestapelt · 5-Min-Mittel · Nacht hinterlegt</div>`;
    dia.zeiger(box, F, n, X, (i) => (i > last ? "" : `<b>${hhmm(t0 + i * bms)} · ${fmtW(acc[i])}</b>${S.map((s, k) => (vis(k) ? `<div><i style="background:${esc(s.color || C.solar)}"></i>${esc(s.name)}: ${fmtW(data[k][i])}</div>` : "")).join("")}`));
  }
  getCardSize() { return 7; }
}

/* ===================================================================== */
/* sig-battery: Akku                                                      */
/* ===================================================================== */
class SigBattery extends SigBase {
  static get grenzen() { return { hours: [1, 744, 24] }; }
  static get defaults() {
    return {
      name: "Sigenergy Akku",
      soc: "",
      power: "",
      capacity: "",
      soh: "",
      cell_temp: "",
      rated_charge: "",
      rated_discharge: "",
      min_soc: 0,
      charge: ["", "", "", ""],
      discharge: ["", "", "", ""],
      cols: ["Heute", "7 Tage", "14 Tage", "Monat"],
      total_charge: "",
      total_discharge: "",
      hours: 24,
    };
  }
  static get throttle() { return 2000; }
  static get css() {
    return stil("zelle") + `
    .btop { display:grid; grid-template-columns: 90px 1fr; gap:14px; align-items:center; }
    .bcell { position:relative; width:72px; height:134px; border:3px solid var(--ea-text,rgba(0,0,0,0.6)); border-radius:12px; padding:4px; box-sizing:border-box; margin:10px auto 0; background: rgba(var(--ea-krgb,255,255,255),0.35); }
    .bcell::before { content:""; position:absolute; top:-10px; left:23px; width:20px; height:7px; border-radius:3px 3px 0 0; background: var(--ea-text,rgba(0,0,0,0.6)); }
    .bp { font-size:28px; font-weight:800; line-height:1.1; }
    .bs { font-size:13px; opacity:.8; margin:2px 0 8px; }
    .chips { display:grid; grid-template-columns: repeat(4, 1fr); gap:6px; margin-top:10px; }
    .compact .chips { grid-template-columns: 1fr 1fr; }
    .chip { padding:7px 9px; display:flex; flex-direction:column; }
    .chip .kv { font-size:15px; }
    .tbl { margin-top:8px; padding:6px 12px; }
    .tr { display:grid; grid-template-columns: 88px repeat(4, 1fr); gap:6px; align-items:center; padding:4px 0; font-size:13px; }
    .tr + .tr { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .tr.h { font-size:11px; opacity:.6; }
    .tr.h span, .tr b { text-align:right; }
    .tr b { font-variant-numeric: tabular-nums; }
    .tr .lb { display:flex; align-items:center; gap:6px; font-weight:600; }
    .tr .lb i { width:8px; height:8px; border-radius:50%; display:inline-block; }
    .life { display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; margin-top:8px; }
    .life > div { padding:7px 9px; display:flex; flex-direction:column; }
    .life .kv { font-size:15px; }
    
    `;
  }
  _build() {
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:home-battery"></ha-icon><span id="bt">Akku</span></div>
      <div class="btop"><div class="bcell"><div class="liq" id="liq"></div><div class="pct num" id="pct">–</div></div><div id="binfo"></div></div>
      <div id="rest"></div><div id="chart" style="margin-top:10px"><div class="load">Lade Verlauf…</div></div>`;
    ["binfo", "rest"].forEach((x) => REG.util.guardHTML(this.$(x))); REG.util.guardText(this.box);   /* v1.3.4 */
    this._dirty = false;
    if (this._res) this._draw();
  }
  update(force) {
    if (this._dirty) this._build();
    const h = this._hass, c = this._config;
    this.$("bt").textContent = c.name || "Akku";
    const soc = num(h, c.soc), p = pw(h, c.power), cap = kwh(h, c.capacity);
    const e = soc != null && cap != null ? (soc / 100) * cap : null;
    const rc = pw(h, c.rated_charge), rd = pw(h, c.rated_discharge);
    let rest = "";
    if (soc != null && cap && p != null && Math.abs(p) > 50) {
      if (p > 0) { const mx = c.max_soc || 100; rest = soc < mx ? `${mx < 100 ? mx + " % " : "voll "}in ≈ ${speicher.rest(((mx - soc) / 100) * cap, p)}` : ""; }
      else { const ms = c.min_soc || 0; rest = soc > ms ? `${ms ? ms + " % " : "leer "}in ≈ ${speicher.rest(((soc - ms) / 100) * cap, p)}` : ""; }
    }
    const tc = kwh(h, c.total_charge), td = kwh(h, c.total_discharge);
    const cyc = td != null && cap ? td / cap : null;
    const eff = tc && td != null ? (td / tc) * 100 : null;
    const row = (lbl, color, ids) => `<div class="tr"><span class="lb"><i style="background:${color}"></i>${lbl}</span>${(ids || []).map((id) => `<b>${fmtKwh(kwh(h, id))}</b>`).join("")}</div>`;
    speicher.zelle(this.$("liq"), soc, p);
    this.$("pct").textContent = `${fmtN(soc, 0)}%`;
    this.$("binfo").innerHTML = `
          <div class="bp num" style="color:${speicher.farbe(p)}">${fmtW(p, true)}</div>
          <div class="bs">${speicher.text(p, "keine Daten")}${rest ? " · " + rest : ""}</div>
          <div class="kl num">${fmtKwh(e)} von ${fmtKwh(cap)} kWh gespeichert</div>
          <div class="bidi" style="margin-top:8px">${speicher.balken(p, (p >= 0 ? rc : rd) || 3000)}</div>
          ${anySet([c.rated_charge, c.rated_discharge]) ? `<div class="kl" style="display:flex;justify-content:space-between;margin-top:3px"><span>− ${fmtW(rd)}</span><span>+ ${fmtW(rc)}</span></div>` : ""}`;
    this.$("rest").innerHTML = `
      <div class="chips">
        ${isSet(c.soh) ? `<div class="inner chip"><span class="kl">Gesundheit</span><span class="kv num">${fmtN(num(h, c.soh), 0)} %</span></div>` : ""}
        ${isSet(c.cell_temp) ? `<div class="inner chip"><span class="kl">Zelltemperatur</span><span class="kv num">${fmtN(num(h, c.cell_temp), 1)} °C</span></div>` : ""}
        ${isSet(c.total_discharge) && isSet(c.capacity) ? `<div class="inner chip"><span class="kl">Zyklen (äquiv.)</span><span class="kv num">${fmtN(cyc, 0)}</span></div>` : ""}
        ${isSet(c.total_charge) && isSet(c.total_discharge) ? `<div class="inner chip"><span class="kl">Wirkungsgrad</span><span class="kv num">${fmtN(eff, 1)} %</span></div>` : ""}
      </div>
      ${anySet(c.charge) || anySet(c.discharge) ? `<div class="inner tbl">
        <div class="tr h"><span></span>${(c.cols || []).map((x) => `<span>${esc(x)}</span>`).join("")}</div>
        ${anySet(c.charge) ? row("Geladen", C.batt, c.charge) : ""}${anySet(c.discharge) ? row("Entladen", C.dis, c.discharge) : ""}
      </div>` : ""}
      <div class="sub">Zyklen = Σ entladen ÷ Kapazität · Wirkungsgrad = Σ entladen ÷ Σ geladen (Lebenszeit) · Durchsatz ${fmtE(td)}</div>`;
    this._verlauf(force, (bis) => this._stats([c.soc, c.power], this._t0, "5minute", ["mean"], bis, { power: "W" }), c.hours);
  }
  _draw() {
    const box = this.$("chart"); if (this._leer(box)) return;
    const c = this._config, compact = this._compact();
    const bms = 300e3, t0 = this._t0.getTime(), n = Math.round((c.hours * 3600e3) / bms) + 1;
    /* v1.2.0: Legende klickbar – Laden (+), Entladen (−) und SoC einzeln ausblendbar */
    const L = REG.util.leg; L.init(this, c, ["Laden", "Entladen", "SoC"]); const vL = !L.aus(this, 0), vE = !L.aus(this, 1), vS = !L.aus(this, 2);
    const P = dia.reihe(this._res[c.power], t0, bms, n).map((v) => (v == null || (v > 0 ? vL : vE) ? v : null)), S = vS ? dia.reihe(this._res[c.soc], t0, bms, n) : new Array(n).fill(null);
    const F = dia.rahmen(Math.max(300, (this._w || 600) - (compact ? 20 : 32)), compact ? 170 : 190, 40, 34, 10, 22);
    const vals = P.filter((v) => v != null);
    let mx = Math.max(500, ...vals), mn = Math.min(-500, ...vals);
    const u = REG.util.stufe(mx - mn > 5000 ? 2000 : mx - mn > 2000 ? 1000 : 500, mx - mn);
    mx = Math.ceil(mx / u) * u; mn = Math.floor(mn / u) * u;
    const X = (i) => F.pL + (i / (n - 1)) * F.pw, Y = (v) => F.pT + ((mx - v) / (mx - mn)) * F.ph, YS = dia.ys(F);
    let g = dia.gitter(F, REG.util.achse(mn, mx + 1, u), Y, (v) => dia.k(v)) + dia.prozent(F, [0, 50, 100], YS, C.soc) + dia.zeiten(F, t0, bms, n, X, compact ? 6 : 3);
    // Leistung als Balken (laden blau nach oben, entladen orange nach unten)
    g += dia.balken(F, P, X, Y, 5, (v) => (v > 0 ? C.batt : C.dis)) + `<path d="${dia.linie(S, X, YS)}" fill="none" stroke="${C.soc}" stroke-width="2" stroke-dasharray="4 3"/>`;
    REG.util.guardHTML(box);
    box.innerHTML = `${dia.bild(F, g)}
      ${dia.legende([["Laden", C.batt], ["Entladen", C.dis], ["SoC", C.soc]].map(([name, farbe], k) => ({ name, farbe, attr: L.attr(this, k) })))}
      <div class="sub">Letzte ${c.hours} h · 5-Min-Mittel</div>`;
    dia.zeiger(box, F, n, X, (i) => (P[i] == null && S[i] == null ? "" :
      `<b>${REG.util.zeitTip(t0 + i * bms, (n - 1) * bms)}</b>${P[i] == null ? "" : `<div><i style="background:${(P[i] || 0) >= 0 ? C.batt : C.dis}"></i>${fmtW(P[i], true)}</div>`}${vS ? `<div><i style="background:${C.soc}"></i>SoC ${fmtN(S[i], 0)} %</div>` : ""}`));
  }
  getCardSize() { return 8; }
}

/* ===================================================================== */
/* sig-flow: Tagesbilanz als Energiefluss                                 */
/* ===================================================================== */
class SigFlow extends SigBase {
  static get defaults() {
    return {
      pv: "",
      discharge: "",
      import: "",
      load: "",
      charge: "",
      export: "",
    };
  }
  static get throttle() { return 15000; }
  static get css() {
    return `
    .kp3 { display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; margin-top:8px; }
    .kp3 > div { padding:8px 10px; display:flex; flex-direction:column; }
    .kp3 .kv { font-size:16px; }
    svg text.v { font-weight:700; font-size:12px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, compact = this._compact();
    const v = (id) => Math.max(0, kwh(h, id) || 0);
    const miss = [["Solar", c.pv], ["Akku entladen", c.discharge], ["Netzbezug", c.import], ["Verbrauch", c.load], ["Akku laden", c.charge], ["Einspeisung", c.export]]
      .filter(([, id]) => isSet(id) && kwh(h, id) == null).map(([n]) => n);
    const P = v(c.pv), D = v(c.discharge), G = v(c.import), L = v(c.load), Ch = v(c.charge), E = v(c.export);
    // vereinfachte Zuordnung: Netz + Akku decken zuerst die Last, PV fuellt den Rest
    const g2l = Math.min(G, L), d2l = Math.min(D, L - g2l), p2l = Math.max(0, Math.min(P, L - g2l - d2l)), offen = L - g2l - d2l - p2l;   /* v1.5.2: aus der Sonne nie mehr, als sie geliefert hat */
    const p2c = Math.min(Math.max(0, P - p2l), Ch), g2c = Math.max(0, Math.min(G - g2l, Ch - p2c));
    const p2e = Math.max(0, P - p2l - p2c), d2e = Math.max(0, D - d2l);
    const src = [["Solar", P, C.solar, c.pv], ["Akku entladen", D, C.dis, c.discharge], ["Netzbezug", G, C.import, c.import]];
    const snk = [["Verbrauch", L, C.home, c.load], ["Akku laden", Ch, C.batt, c.charge], ["Einspeisung", E, C.export, c.export]];
    const links = [[0, 0, p2l], [0, 1, p2c], [0, 2, p2e], [1, 0, d2l], [1, 2, d2e], [2, 0, g2l], [2, 1, g2c]].filter((l) => l[2] > 0.005);
    const W = Math.max(300, (this._w || 600) - (compact ? 20 : 32)), H = compact ? 220 : 250;
    const lw = compact ? 92 : 120, nw = 12, gap = 12;
    const x0 = lw, x1 = W - lw - nw;
    const tot = Math.max(0.01, src.reduce((a, s) => a + s[1], 0), snk.reduce((a, s) => a + s[1], 0));
    let k = (H - 20 - gap * 2) / tot, ps, pt;
    /* v1.3.4: Mindestabstand von 29 px zwischen den Mitten – bei kleinen Werten (nachts, Winter) lagen die Beschriftungen uebereinander */
    const place = (arr) => {
      const r = [];
      arr.forEach((s) => {
        const hh = Math.max(s[1] > 0 ? 3 : 1, s[1] * k), p = r[r.length - 1];
        r.push({ y: p ? Math.max(p.y + p.h + gap, p.y + p.h / 2 + 29 - hh / 2) : Math.max(10, 13 - hh / 2), h: hh, off: 0 });
      });
      return r;
    };
    const ende = (r) => Math.max(r[2].y + r[2].h - (H - 10), r[2].y + r[2].h / 2 - (H - 15));
    for (let i = 0; i < 40; i++, k *= 0.98) { ps = place(src); pt = place(snk); if (Math.max(ende(ps), ende(pt)) <= 0.5) break; }
    let g = "";
    links.forEach(([a, b, val]) => {
      const hh = val * k, s = ps[a], t = pt[b];
      const ys = s.y + s.off, yt = t.y + t.off; s.off += hh; t.off += hh;
      const mx = (x0 + nw + x1) / 2;
      g += `<path d="M${x0 + nw},${ys.toFixed(1)} C${mx},${ys.toFixed(1)} ${mx},${yt.toFixed(1)} ${x1},${yt.toFixed(1)} L${x1},${(yt + hh).toFixed(1)} C${mx},${(yt + hh).toFixed(1)} ${mx},${(ys + hh).toFixed(1)} ${x0 + nw},${(ys + hh).toFixed(1)} Z"
        fill="${src[a][2]}" fill-opacity=".32"><title>${src[a][0]} → ${snk[b][0]}: ${fmtKwh(val)} kWh</title></path>`;
    });
    const lbl = (arr, pos, x, anchor, dx) => arr.map((s, i) => {
      const p = pos[i], cy = p.y + p.h / 2;
      return `<rect x="${x}" y="${p.y.toFixed(1)}" width="${nw}" height="${p.h.toFixed(1)}" rx="3" fill="${s[2]}"/>
        <text x="${x + dx}" y="${(cy - 2).toFixed(1)}" text-anchor="${anchor}">${s[0]}</text>
        <text class="v" x="${x + dx}" y="${(cy + 12).toFixed(1)}" text-anchor="${anchor}" style="fill:${s[2]}">${kwh(h, s[3]) == null ? "–" : `${fmtKwh(s[1])} kWh`}</text>`;
    }).join("");
    g += lbl(src, ps, x0, "end", -6) + lbl(snk, pt, x1, "start", nw + 6);
    const selfuse = P && !miss.length ? ((P - p2e) / P) * 100 : null;
    const aut = L && !miss.length ? ((L - g2l) / L) * 100 : null;
    const pvShare = L && !miss.length ? (p2l / L) * 100 : null;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-sankey"></ha-icon>Tagesbilanz Sigenergy</div>${miss.length ? `<div class="sub" style="color:#a11a1a;margin:-6px 0 6px">ohne Daten: ${esc(miss.join(", "))} – Flüsse unvollständig, Quoten ausgeblendet</div>` : ""}
      <svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>
      <div class="kp3">
        <div class="inner"><span class="kl">PV selbst genutzt</span><span class="kv num">${fmtN(selfuse, 0)} %</span></div>
        <div class="inner"><span class="kl">Autarkie (Sigen-Sicht)</span><span class="kv num" style="color:${C.export}">${fmtN(aut, 0)} %</span></div>
        <div class="inner"><span class="kl">Verbrauch aus PV direkt</span><span class="kv num" style="color:${C.solar}">${fmtN(pvShare, 0)} %</span></div>
      </div>
      <div class="sub">Sigenergy-Tageszähler · Zuordnung vereinfacht: Netz und Akku decken zuerst den Verbrauch${!miss.length && offen > Math.max(0.1, L * 0.02) ? ` · ${fmtKwh(offen)} kWh Verbrauch ohne bekannte Quelle` : ""}</div>`;
  }
  getCardSize() { return 6; }
}

/* ===================================================================== */
/* sig-history: letzte Tage aus Langzeitstatistik                         */
/* ===================================================================== */
class SigHistory extends SigBase {
  static get grenzen() { return { days: [1, 92, 14] }; }
  static get defaults() {
    return {
      days: 14,
      series: [
        { name: "PV", color: C.solar, total: "", today: "" },
        { name: "Geladen", color: C.batt, total: "", today: "" },
        { name: "Entladen", color: C.dis, total: "", today: "" },
      ],
    };
  }
  static get throttle() { return 30000; }
  static get css() {
    return stil("tage");
  }
  update() {
    const c = this._config;
    this._verlauf(true, () => { const s = (this._start = new Date(this._t0)); s.setDate(s.getDate() - (c.days - 1)); return this._stats((c.series || []).map((r) => r.total), s, "day", ["change"], this._t0, { energy: "kWh" }); }, null, 30 * 60e3);
  }
  _draw() {
    if (this._leer()) return;
    const c = this._config, S = c.series || [], compact = this._compact(), h = this._hass;
    const days = Array.from({ length: c.days }, (_, i) => { const d = new Date(this._start); d.setDate(d.getDate() + i); return d; });
    const zeile = S.map((s) => days.map((d, i) => (i === c.days - 1 ? null : (this._res[s.total] || []).find((x) => new Date(x.start + 12 * 3600e3).toDateString() === d.toDateString()))));   /* v1.3.4: Tagesmitte – Browser in anderer Zeitzone als HA */
    const data = S.map((s, k) => days.map((d, i) => { if (i === c.days - 1) return kwh(h, s.today); const r = zeile[k][i]; return r && r.change != null ? Math.max(0, r.change) : null; }));
    const pv = data[0] || [];
    const einzeln = pv.filter((v, i) => v != null && !(zeile[0][i] && zeile[0][i].auch != null));   /* v1.4.0: ein Tag, in dem fehlende Tage mit drinstecken, ist weder bester Tag noch Teil des Schnitts */
    const past = pv[c.days - 1] == null ? einzeln : einzeln.slice(0, -1);
    const avg = schnitt(past);
    const best = Math.max(0, ...einzeln);
    const bestI = pv.indexOf(best);
    const summe = (a) => ((a || []).some((v) => v != null) ? a.reduce((x, v) => x + (v || 0), 0) : null), sumPv = summe(pv);   /* v1.3.4: ohne Daten "–" statt 0 */
    const dx = S.findIndex((s) => s.durchsatz), di = dx >= 0 ? dx : S.findIndex((s) => /entlad|discharg/i.test(s.name || ""));
    const sumDis = di >= 0 ? summe(data[di]) : null;
    /* v1.2.0: Legende klickbar – ausgeblendete Reihe weg, Balken ruecken zusammen, Skala neu (Kennzahlen oben bleiben) */
    const L = REG.util.leg; L.init(this, c, S.map((s) => s.name), S.map((s) => s.hidden)); const vis = (k) => !L.aus(this, k), slotOf = (k) => S.slice(0, k).filter((_, j) => vis(j)).length;
    const all = data.filter((_, k) => vis(k)).flat().filter((v) => v != null);
    const W = Math.max(300, (this._w || 600) - (compact ? 20 : 32)), H = compact ? 190 : 210;
    const pL = 34, pR = 4, pT = 16, pB = 22, pwid = W - pL - pR, ph = H - pT - pB;
    const top = Math.max(1, ...all);
    const u = REG.util.stufe(top > 80 ? 20 : top > 40 ? 10 : 5, top), tmax = Math.max(u, Math.ceil(top / u) * u);
    const Y = (v) => pT + ph - (v / tmax) * ph;
    const step = pwid / c.days, jede = Math.max(compact ? 2 : 1, Math.ceil((compact ? 17 : 32) / step)), F = S.map((s, k) => REG.util.farbe(s.color, k));   /* v1.3.4: viele Tage -> Beschriftung ausduennen */
    const gw = step * 0.8, bw = gw / Math.max(1, S.filter((_, k) => vis(k)).length);
    let g = "";
    for (const v of REG.util.achse(0, tmax, u)) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.1"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    days.forEach((d, i) => {
      const x0 = pL + step * i + (step - gw) / 2, today = i === c.days - 1;
      S.forEach((s, k) => {
        const v = data[k][i];
        if (v == null || !vis(k)) return;
        g += `<rect x="${(x0 + slotOf(k) * bw).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(0, pT + ph - Y(v)).toFixed(1)}" rx="2"
          fill="${F[k]}" fill-opacity="${today ? 0.5 : 0.9}" ${k === 0 && i === bestI ? 'stroke="#e86a1c" stroke-width="1.5"' : ""}><title>${WTAG[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}. ${esc(s.name)}: ${fmtN(v, 1)} kWh${zeile[k][i] && zeile[k][i].auch != null ? ` (mit ${REG.util.tage(zeile[k][i].auch, zeile[k][i].start)})` : ""}</title></rect>`;
      });
      if (vis(0) && pv[i] != null && ((!compact && step >= 20) || i === bestI || today)) g += `<text x="${(x0 + bw / 2).toFixed(1)}" y="${(Y(pv[i]) - 4).toFixed(1)}" text-anchor="middle" style="font-size:10px;font-weight:600">${fmtN(pv[i], 0)}</text>`;
      if ((c.days - 1 - i) % jede === 0) g += `<text x="${(x0 + gw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" style="font-size:10px${today ? ";font-weight:700" : ""}">${today ? "Heute" : compact ? d.getDate() : WTAG[d.getDay()] + " " + d.getDate()}</text>`;
    });
    if (avg != null && vis(0)) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(avg)}" y2="${Y(avg)}" style="stroke:var(--ea-akzent,#000080)" stroke-dasharray="5 4" stroke-opacity=".7"/>`;
    const legend = S.map((s, k) => `<span${L.attr(this, k)}><i style="background:${F[k]}"></i>${esc(s.name)}</span>`).join("");
    const hin = hinweise(S.map((s) => [s.name, [rueckText(this._res[s.total], "kWh"), lueckText(this._res[s.total])].filter(Boolean).join(" · ")])), leer = pv.filter((v) => v == null).length;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-bar"></ha-icon>Letzte ${c.days} Tage</div>
      <div class="stats">
        <div class="inner"><span class="kl">Ø PV pro Tag</span><span class="kv num">${fmtKwh(avg)} kWh</span></div>
        <div class="inner"><span class="kl">Bester Tag</span><span class="kv num" style="color:#e86a1c">${fmtKwh(sumPv == null ? null : best)} kWh</span></div>
        <div class="inner"><span class="kl">PV ${c.days} Tage</span><span class="kv num">${fmtN(sumPv, 0)} kWh</span></div>
        ${di >= 0 ? `<div class="inner"><span class="kl">Akku-Durchsatz</span><span class="kv num">${fmtN(sumDis, 0)} kWh</span></div>` : ""}
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>
      <div class="legend">${legend}</div>
      ${hinwZeile(hin || (leer ? `${leer} Tag${leer > 1 ? "e" : ""} ohne Daten` : ""))}
      <div class="sub">Gestrichelt: Ø PV der Vortage · Vortage aus Langzeitstatistik, heute live</div>`;
  }
  getCardSize() { return 6; }
}

/* ===================================================================== */
/* sig-system: Lebenszeit + Systemzustand                                 */
/* ===================================================================== */
class SigSystem extends SigBase {
  static get defaults() {
    return {
      kwp: 16,
      pv_total: "",
      export_total: "",
      import_total: "",
      model: "",
      firmware: "",
      running: "",
      plant_running: "",
      grid_status: "",
      ems_mode: "",
      max_power: "",
      pcs_temp: "",
      cell_temp: "",
      fetch_time: "",
      alarms: ALARMS,
      alarm_ok: "No Problem",
    };
  }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .cols { display:grid; grid-template-columns: 1fr 1fr; gap:12px; }
    .compact .cols { grid-template-columns: 1fr; }
    .h2 { font-size:12px; font-weight:700; opacity:.7; margin:0 2px 6px; display:flex; align-items:center; gap:6px; }
    .h2 ha-icon { --mdc-icon-size:16px; color:var(--ea-akzent,#000080); }
    .lt { display:grid; grid-template-columns: 1fr 1fr; gap:6px; }
    .lt > div { padding:9px 11px; display:flex; flex-direction:column; }
    .lt small { font-size:11px; opacity:.6; }
    .list { padding:4px 12px; }
    .it { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; font-size:13px; }
    .it + .it { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .it span:first-child { opacity:.75; }
    .it b { text-align:right; font-variant-numeric: tabular-nums; }
    .dot { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; vertical-align:middle; }
    .alm { display:grid; grid-template-columns: repeat(auto-fill, minmax(26px, 1fr)); gap:4px; margin-top:8px; }
    .alm i { height:10px; border-radius:3px; display:block; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    const pv = kwh(h, c.pv_total), ex = kwh(h, c.export_total), im = kwh(h, c.import_total);
    const flh = pv != null && c.kwp ? pv / c.kwp : null;
    const al = [].concat(c.alarms || []).map((id) => ({ id, s: text(h, id) }));
    const ab = al.filter((a) => a.s != null && a.s !== (c.alarm_ok || "No Problem")), bad = ab.filter((a) => !unklar(a.s)), unk = ab.length - bad.length;
    const na = al.filter((a) => a.s == null).length;
    const run = text(h, c.running), prun = text(h, c.plant_running), gs = text(h, c.grid_status);
    const pt = num(h, c.pcs_temp), ct = num(h, c.cell_temp);
    const dot = (col) => `<span class="dot" style="background:${col}"></span>`;
    const it = (l, v, on = true) => (on ? `<div class="it"><span>${l}</span><b>${v}</b></div>` : "");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:information-outline"></ha-icon>System &amp; Lebenszeit</div>
      <div class="cols">
        <div>
          <div class="h2"><ha-icon icon="mdi:infinity"></ha-icon>Seit Inbetriebnahme</div>
          <div class="lt">
            ${isSet(c.pv_total) ? `<div class="inner"><span class="kl">PV erzeugt</span><span class="kv num" style="color:${C.solar}">${fmtE(pv)}</span><small>Sigenergy-WR</small></div>` : ""}
            ${isSet(c.pv_total) ? `<div class="inner"><span class="kl">Volllaststunden</span><span class="kv num">${fmtN(flh, 0)} h</span><small>bezogen auf ${fmtN(c.kwp, 1)} kWp</small></div>` : ""}
            ${isSet(c.export_total) ? `<div class="inner"><span class="kl">Einspeisung</span><span class="kv num" style="color:${C.export}">${fmtE(ex)}</span><small>ganzes Haus · Sigen-Netzzähler</small></div>` : ""}
            ${isSet(c.import_total) ? `<div class="inner"><span class="kl">Netzbezug</span><span class="kv num" style="color:${C.import}">${fmtE(im)}</span><small>ganzes Haus · Sigen-Netzzähler</small></div>` : ""}
          </div>
        </div>
        <div>
          <div class="h2"><ha-icon icon="mdi:cog-outline"></ha-icon>Systemzustand</div>
          <div class="inner list">
            ${it("Wechselrichter", dot(ledColor(run)) + esc(tr(h, c.running)), isSet(c.running))}
            ${it("Anlage", dot(ledColor(prun)) + esc(tr(h, c.plant_running)), isSet(c.plant_running))}
            ${it("Netz", dot(gs == null ? "#9e9e9e" : amNetz(gs) ? "#2e9d3a" : "#e0a000") + esc(tr(h, c.grid_status)), isSet(c.grid_status))}
            ${it("EMS-Modus", esc(tr(h, c.ems_mode)), isSet(c.ems_mode))}
            ${it("Temperatur WR / Zellen", `${fmtN(pt, 1)} °C / ${fmtN(ct, 1)} °C`, isSet(c.pcs_temp) || isSet(c.cell_temp))}
            ${it("Max. Wirkleistung", fmtW(pw(h, c.max_power)), isSet(c.max_power))}
            ${it("Modell · Firmware", `${esc(ztext(h, c.model))} · ${esc(ztext(h, c.firmware))}`, isSet(c.model) || isSet(c.firmware))}
            ${it("Modbus max. Abrufzeit", `${fmtN(num(h, c.fetch_time), 1)} s`, isSet(c.fetch_time))}
            ${it("Alarme", bad.length ? `<span style="color:#a11a1a">${esc(bad.map((a) => a.s).join(", "))}</span>` : unk ? `<span style="color:#a35200">${unk} unbekannte Meldung${unk > 1 ? "en" : ""}</span>` : na && na === al.length ? `<span class="kl">– (${na} n. v.)</span>` : `<span style="color:#1b6b1b">keine</span>${na ? ` <span class="kl">(${na} n. v.)</span>` : ""}`, anySet(c.alarms))}
          </div>
          <div class="alm" title="Alarmregister">${al.map((a) => `<i title="${esc(a.id)}: ${esc(a.s ?? ztext(h, a.id))}" style="background:${a.s == null ? "var(--ea-tr2,rgba(0,0,0,0.15))" : a.s === (c.alarm_ok || "No Problem") ? "#2e9d3a" : unklar(a.s) ? "#e0a000" : "#c0392b"}"></i>`).join("")}</div>
        </div>
      </div>`;
  }
  getCardSize() { return 5; }
}

const FELDER = {
  "sig-hero": {
    fields: [
      f("name", "Name", TXT), f("pv_power", "PV-Leistung gesamt", ENT), f("pv_max", "PV-Maximum (W)", NUM(0, 100000, 100)),
      f("battery_power", "Akku-Leistung (+ laden / − entladen)", ENT), f("soc", "Akku-Ladestand (%)", ENT), f("capacity", "Akku-Kapazität", ENT),
      f("ac_power", "AC-Leistung Wechselrichter (+ Ausgang)", ENT), f("shelly", "Unabhängige Messung (Shelly)", ENT), f("shelly_invert", "Shelly-Vorzeichen umdrehen", BOOL),
      f("running", "Betriebszustand", ENT), f("grid_status", "Netzstatus", ENT), f("ems_mode", "EMS-Modus", ENT),
      f("pcs_temp", "Temperatur Wechselrichter", ENT), f("cell_temp", "Temperatur Zellen", ENT),
      f("alarms", "Alarm-Entitäten", ENTS), f("alarm_ok", "Zustand „kein Alarm“", TXT),
      f("pv_today", "PV heute", ENT), f("pv_yesterday", "PV gestern", ENT), f("charge_today", "Geladen heute", ENT), f("discharge_today", "Entladen heute", ENT),
      f("kreis_deckkraft", "Deckkraft der Fluss-Kreise (%, leer = 84)", NUM(0, 100)),
    ],
    listen: { strings: "Strings (YAML-Liste)" },
  },
  "sig-strings": {
    fields: [f("kwp", "Anlagengröße (kWp)", NUM(0, 1000, 0.1)), f("total_today", "PV heute gesamt", ENT), f("sun", "Sonne", { entity: { domain: "sun" } })],
    listen: { strings: "Strings (YAML-Liste)" },
  },
  "sig-battery": {
    fields: [
      f("name", "Name", TXT), f("soc", "Ladestand (%)", ENT), f("power", "Leistung (+ laden / − entladen)", ENT), f("capacity", "Kapazität", ENT),
      f("soh", "Gesundheit (%)", ENT), f("cell_temp", "Zelltemperatur", ENT), f("rated_charge", "Max. Ladeleistung", ENT), f("rated_discharge", "Max. Entladeleistung", ENT),
      f("min_soc", "Entladegrenze für Restzeit (%)", NUM(0, 100)), f("max_soc", "Ladegrenze für Restzeit (%, leer = 100)", NUM(1, 100)), f("hours", "Verlauf (Stunden)", NUM(1, 168)),
      f("total_charge", "Σ geladen (Lebenszeit)", ENT), f("total_discharge", "Σ entladen (Lebenszeit)", ENT),
    ],
    listen: { cols: "cols (Liste)", charge: "charge (Liste)", discharge: "discharge (Liste)" },
  },
  "sig-flow": {
    fields: [f("pv", "PV heute", ENT), f("discharge", "Akku entladen heute", ENT), f("import", "Netzbezug heute", ENT),
      f("load", "Verbrauch heute", ENT), f("charge", "Akku geladen heute", ENT), f("export", "Einspeisung heute", ENT)],
  },
  "sig-history": {
    fields: [f("days", "Anzahl Tage", NUM(3, 60))],
    listen: { series: "Reihen (erste = Hauptreihe) (YAML-Liste)" },
  },
  "sig-system": {
    fields: [
      f("kwp", "Anlagengröße (kWp)", NUM(0, 1000, 0.1)), f("pv_total", "PV gesamt", ENT), f("export_total", "Einspeisung gesamt", ENT), f("import_total", "Bezug gesamt", ENT),
      f("running", "Betriebszustand WR", ENT), f("plant_running", "Betriebszustand Anlage", ENT), f("grid_status", "Netzstatus", ENT), f("ems_mode", "EMS-Modus", ENT),
      f("pcs_temp", "Temperatur WR", ENT), f("cell_temp", "Temperatur Zellen", ENT), f("max_power", "Max. Wirkleistung", ENT),
      f("model", "Modell", ENT), f("firmware", "Firmware", ENT), f("fetch_time", "Modbus-Abrufzeit", ENT),
      f("alarms", "Alarm-Entitäten", ENTS), f("alarm_ok", "Zustand „kein Alarm“", TXT),
    ],
  },
};

/* v1.3.4: Felder, die eine Entitaet erwarten (Entitaets-Auswahl im Editor, auch in Listen) */
const ENTF = {
  "sig-hero": ["ac_power", "alarms", "battery_power", "capacity", "cell_temp", "charge_today", "discharge_today", "ems_mode", "grid_status", "pcs_temp", "power", "pv_power", "pv_today", "pv_yesterday", "running", "shelly", "soc"],
  "sig-strings": ["current", "month", "power", "sun", "today", "total_today", "two_weeks", "voltage", "week"],
  "sig-battery": ["capacity", "cell_temp", "charge:4", "discharge:4", "power", "rated_charge", "rated_discharge", "soc", "soh", "total_charge", "total_discharge"],
  "sig-flow": ["charge", "discharge", "export", "import", "load", "pv"],
  "sig-history": ["today", "total"],
  "sig-system": ["alarms", "cell_temp", "ems_mode", "export_total", "fetch_time", "firmware", "grid_status", "import_total", "max_power", "model", "pcs_temp", "plant_running", "pv_total", "running"] };
for (const [type, K, label, req] of [["sig-hero", SigHero, "Live-Anlage", ["battery_power", "soc"]], ["sig-strings", SigStrings, "Strings", ["strings"]], ["sig-battery", SigBattery, "Akku", ["soc", "power"]],
  ["sig-flow", SigFlow, "Tagesbilanz", ["pv", "load"]], ["sig-history", SigHistory, "Letzte Tage", ["series"]], ["sig-system", SigSystem, "System & Lebenszeit"]])
  REG.melde(type, K, { label: `Sigenergy: ${label}`, group: "Sigenergy", groupIcon: "mdi:home-battery", ...FELDER[type] }, { req, ent: ENTF[type] });

});

/* ===== energie-atlas-marstek ===== */
/* energie-atlas-marstek – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, anySet, st, zahl, num, pw, fW, kwh, ztext, fmtN, fmtW, fmtKwh, socColor, ohne, FARBE, speicher, text } = REG.util;
const { ENT, ENTS, TXT, NUM, f } = REG.util.feld;
const C = { ...FARBE, home: "var(--ea-akzent,#000080)" };
const TR = { manual: "Manuell", auto: "Automatik", Idle: "Ruhe", idle: "Ruhe", Standby: "Standby", no_slots: "kein Fenster", collecting_data: "sammelt Daten",
  None: "keine", green: "gut", yellow: "mittel", red: "schlecht", on: "an", off: "aus", custom: "Benutzerdefiniert" };
const tr = (h, id) => esc(ztext(h, id, TR));
const tiles = (a, sty = "") => { a = a.filter(Boolean); return a.length ? `<div class="g4" style="--n:${a.length};${sty}">${a.join("")}</div>` : ""; };
// Leistung einer Einheit: eigene Entitaet (+ laden) oder PV-Eingaenge minus Ausgang; fehlt einer davon, laesst sich nichts rechnen (null)
const unitPower = (h, u) => {
  if (isSet(u.power)) { const p = pw(h, u.power); return p == null ? null : p * (u.power_invert ? -1 : 1); }
  const pv = (u.pv || []).filter(isSet).map((id) => pw(h, id)), out = pw(h, u.output);
  if ((!pv.length && out == null) || pv.includes(null) || (isSet(u.output) && out == null)) return null;
  return pv.reduce((a, v) => a + v, 0) - (out || 0);
};
const unitEnergy = (h, u) => {
  const soc = num(h, u.soc);
  let e = u.energy ? kwh(h, u.energy) : null;
  const cap = u.capacity ? kwh(h, u.capacity) : zahl(u.capacity_kwh) || null;   // v1.4.2: auch "5" in Anfuehrungszeichen ist eine Zahl
  if (e == null && soc != null && cap) e = (soc / 100) * cap;
  return { soc, e, cap };
};

const BASE_CSS = stil("grund", "werte", "diagramm", "legende", "bidi", "balken", "pillen", "liste", "box") + `
  .hb { height:8px; border-radius:4px; }
  .hb i { border-radius:4px; }   /* v1.3.4: lange Listen brechen um statt ueber die Karte zu ragen */
  .g2 { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
  .g3 { display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; }
  .g4 { display:grid; grid-template-columns: repeat(var(--n,4), 1fr); gap:6px; }
  .compact .g4 { grid-template-columns: 1fr 1fr; }
  .compact .g2.st { grid-template-columns: 1fr; }
`;

class MstBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
  _mittel(ids, start, end) { return this._stats(ids, start, "5minute", ["mean"], end, { power: "W" }); }
  /* v1.2.0: nach Legenden-Klick nur das Diagramm neu */
  _legNeu() { this._draw(); }
  // Liniendiagramm 0..100 % bzw. Leistung; series: [{name,color,data,pct,bars}]
  _chart(box, t0, bms, n, alle, opt = {}) {
    /* v1.2.0: Legende klickbar – ausgeblendete Reihen weg, Achsen/Skala nur aus den sichtbaren */
    const L = REG.util.leg; L.init(this, this._config, alle.map((s) => s.name), alle.map((s) => s.hidden));
    const series = alle.filter((s, k) => !L.aus(this, k)), farb = (s) => REG.util.farbe(s.color, alle.indexOf(s));
    const compact = this._compact();
    const hasP = series.some((s) => !s.pct), hasS = series.some((s) => s.pct);
    const F = dia.rahmen(Math.max(300, (this._w || 600) - (compact ? 20 : 32)), opt.h || (compact ? 180 : 200), hasP ? 40 : 34, hasP && hasS ? 34 : 6, 10, 22);
    const pv = series.filter((s) => !s.pct).flatMap((s) => s.data).filter((v) => v != null);
    let mx = Math.max(200, ...pv), mn = Math.min(hasP ? -200 : 0, ...pv);
    const u = REG.util.stufe(mx - mn > 3000 ? 1000 : mx - mn > 1200 ? 500 : 200, mx - mn);
    mx = Math.ceil(mx / u) * u; mn = Math.floor(mn / u) * u;
    const X = (i) => F.pL + (i / (n - 1)) * F.pw, Y = (v) => F.pT + ((mx - v) / (mx - mn)) * F.ph, YS = dia.ys(F);
    let g = hasP ? dia.gitter(F, REG.util.achse(mn, mx + 1, u), Y, (v) => dia.k(v, 1)) : "";
    if (hasS) g += hasP ? dia.prozent(F, [0, 50, 100], YS, C.soc) : dia.gitter(F, [0, 25, 50, 75, 100], YS, (p) => p + "%", 0.1);
    g += dia.zeiten(F, t0, bms, n, X, compact ? 6 : 3);
    series.forEach((s) => {
      g += s.bars ? dia.balken(F, s.data, X, Y, 3, (v) => (v > 0 ? C.batt : C.dis))
        : `<path d="${dia.linie(s.data, X, s.pct ? YS : Y)}" fill="none" stroke="${farb(s)}" stroke-width="${s.w || 2}" ${s.dash ? 'stroke-dasharray="4 3"' : ""} stroke-linejoin="round"/>`;
    });
    REG.util.guardHTML(box);
    box.innerHTML = `${dia.bild(F, g)}
      ${dia.legende(alle.map((s, k) => ({ name: esc(s.name), farbe: s.bars ? `linear-gradient(90deg,${C.batt} 50%,${C.dis} 50%)` : farb(s), attr: L.attr(this, k) })))}${opt.sub ? `<div class="sub">${esc(opt.sub)}</div>` : ""}`;
    dia.zeiger(box, F, n, X, (i) => (series.every((s) => s.data[i] == null) ? "" : `<b>${REG.util.zeitTip(t0 + i * bms, (n - 1) * bms)}</b>` +
      series.map((s) => `<div><i style="background:${s.bars ? speicher.farbe(s.data[i] || 0) : farb(s)}"></i>${esc(s.name)}: ${s.pct ? fmtN(s.data[i], 0) + " %" : fmtW(s.data[i], true)}</div>`).join("")));
  }
}

/* Einheiten */
const UNITS = [
  { name: "Venus A", color: "#d63384", soc: "", energy: "",
    capacity: "", power: "" },
  { name: "SP1", color: "#1e88e5", soc: "", energy: "", capacity_kwh: 2.24,
    pv: ["", ""], output: "" },
  { name: "SP2", color: "#00a3a3", soc: "", energy: "", capacity_kwh: 2.24,
    pv: ["", ""], output: "" },
  { name: "SP3", color: "#7cb342", soc: "", energy: "", capacity_kwh: 2.24,
    pv: ["", ""], output: "" },
];

/* ===================================================================== */
/* mst-fleet                                                              */
/* ===================================================================== */
class MstFleet extends MstBase {
  static get defaults() { return { units: UNITS, scale_w: 2500 }; }
  static get css() {
    return `
    .top { display:grid; grid-template-columns: 1.1fr 1fr; gap:12px; align-items:center; }
    .compact .top { grid-template-columns: 1fr; }
    .big { font-size:38px; font-weight:800; line-height:1.05; letter-spacing:-.5px; }
    .compact .big { font-size:30px; }
    .stack { display:flex; height:34px; border-radius:10px; overflow:hidden; background: var(--ea-tr,rgba(0,0,0,0.08)); margin:8px 0 4px; box-shadow: inset 0 0 0 1px var(--ea-tr,rgba(0,0,0,0.08)); }
    .stack.unb { background: repeating-linear-gradient(135deg, var(--ea-tr2,rgba(0,0,0,0.16)) 0 2px, transparent 2px 9px); }   /* v1.4.2: unbekannt sieht nicht aus wie leer */
    .stack i { display:block; height:100%; transition: width .8s; position:relative; }
    .stack i + i { box-shadow: inset 1px 0 0 rgba(255,255,255,0.7); }
    .stack i span { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:700; color:#fff; text-shadow:0 0 3px rgba(0,0,0,0.5); white-space:nowrap; overflow:hidden; }
    .units { display:grid; grid-template-columns: repeat(var(--n,4), 1fr); gap:8px; margin-top:10px; }
    .compact .units { grid-template-columns: 1fr 1fr; }
    .u { padding:10px 12px; border-left:4px solid var(--c); }
    .un { display:flex; justify-content:space-between; align-items:baseline; font-size:14px; font-weight:700; }
    .un b { font-size:18px; }
    .up { font-size:15px; font-weight:700; margin:4px 0 2px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, U = (c.units || []).filter(Boolean);
    const rows = U.map((u) => ({ u, ...unitEnergy(h, u), p: unitPower(h, u) }));
    /* v1.4.2: Zaehler und Nenner immer aus denselben Speichern. Fehlt einem die Kapazitaet (nicht eingetragen, nicht erreichbar, 0), ist die Summe
       unbekannt – vorher zaehlte seine Energie mit, seine Kapazitaet nicht: 8 von 5 kWh, "160 %". */
    const summe = (L, k, ok) => (L.length && L.every(ok) ? L.reduce((a, r) => a + r[k], 0) : null), hatE = (r) => r.e != null, hatK = (r) => r.cap > 0;
    const rE = rows.filter(hatE), E = summe(rE, "e", hatE), eMiss = rows.length - rE.length;
    const CAP = summe(rE.length ? rE : rows, "cap", hatK), soc = E != null && CAP ? (E / CAP) * 100 : null, kFehlt = rE.filter((r) => !hatK(r)).map((r) => String(r.u.name || "?"));
    /* Restzeit: nur Speicher mit bekannter Leistung; kennt einer davon seine Energie (oder zum Laden seine Kapazitaet) nicht, keine Prognose */
    const rP = rows.filter((r) => r.p != null), P = summe(rP, "p", () => true), pMiss = rows.length - rP.length, pE = summe(rP, "e", hatE), pK = summe(rP, "cap", hatK);
    let reach = "";
    if (P < -30 && pE) reach = `reicht bei ${fmtW(P)} noch ≈ ${speicher.rest(pE, P)}`;
    else if (P > 30 && pK && pE != null) reach = `voll in ≈ ${speicher.rest(Math.max(0, pK - pE), P)}`;
    const breit = (this._w || 600) * (this._compact() ? 0.88 : 0.46);   /* v1.3.4: Name nur, wenn er in den Abschnitt passt */
    const seg = rows.map((r) => {
      const w = CAP ? ((r.e || 0) / CAP) * 100 : 0;
      return `<i style="width:${w.toFixed(2)}%;background:${esc(r.u.color || C.batt)}" title="${esc(r.u.name)}: ${fmtKwh(r.e)} kWh"><span>${(w / 100) * breit > String(r.u.name ?? "").length * 6.6 + 4 ? esc(r.u.name) : ""}</span></i>`;
    }).join("");
    const units = rows.map((r) => {
      const u = r.u, sOn = isSet(u.soc), pOn = isSet(u.power) || anySet(u.pv) || isSet(u.output), eOn = isSet(u.energy) || isSet(u.capacity) || !!u.capacity_kwh;
      const kl = [pOn ? speicher.text(r.p) : "", eOn ? `${fmtKwh(r.e)} / ${fmtKwh(r.cap)} kWh` : ""].filter(Boolean).join(" · ");
      return `<div class="inner u" style="--c:${esc(u.color || C.batt)}">
        <div class="un"><span>${esc(u.name)}</span>${sOn ? `<b class="num" style="color:${socColor(r.soc)}">${fmtN(r.soc, 0)} %</b>` : ""}</div>
        ${pOn ? `<div class="up num" style="color:${speicher.farbe(r.p)}">${fmtW(r.p, true)}</div>` : ""}
        ${kl ? `<div class="kl num">${kl}</div>` : ""}
        ${sOn ? `<div class="hb" style="margin-top:6px"><i style="width:${r.soc || 0}%;background:${socColor(r.soc)}"></i></div>` : ""}
      </div>`; }).join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:battery-charging-high"></ha-icon>Marstek Speicherpark</div>
      <div class="top">
        <div>
          <div class="kl">Gespeichert gesamt</div>
          <div class="big num">${fmtKwh(E)} <span style="font-size:.5em;font-weight:600;opacity:.7">von ${fmtKwh(CAP)} kWh</span></div>
          <div class="stack${soc == null ? " unb" : ""}"${soc == null ? ' title="Füllstand unbekannt"' : ""}>${seg}</div>
          <div class="kl num">${fmtN(soc, 0)} % Gesamt-SoC${kFehlt.length ? ` · <span style="color:#a11a1a" title="${esc(`Kapazität fehlt: ${kFehlt.join(", ")}`)}">Kapazität fehlt: ${kFehlt.length > 2 ? `${kFehlt.length} Einheiten` : esc(kFehlt.join(", "))}</span>` : ""}${eMiss ? ` · <span style="color:#a11a1a">ohne ${eMiss} Einheit${eMiss > 1 ? "en" : ""}</span>` : ""}</div>
        </div>
        <div class="inner box">
          <span class="kl">Netto-Leistung alle Marstek</span>
          <span class="kv num" style="font-size:26px;color:${speicher.farbe(P)}">${fmtW(P, true)}</span>
          <div class="bidi" style="margin:6px 0 4px">${speicher.balken(P, c.scale_w || 1000)}</div>
          <span class="kl">${speicher.text(P)}${reach ? " · " + reach : ""}${pMiss && P != null ? ` · <span style="color:#a11a1a">ohne ${pMiss}</span>` : ""}</span>
        </div>
      </div>
      <div class="units" style="--n:${Math.max(1, rows.length)}">${units}</div>
      <div class="sub">+ laden / − entladen · B2500 ≈ PV-Eingang − Ausgang · Nennkapazität B2500 je ${fmtN((U[1] || {}).capacity_kwh || 2.24, 2)} kWh</div>`;
  }
  getCardSize() { return 5; }
}

/* ===================================================================== */
/* mst-venus                                                              */
/* ===================================================================== */
const V = (s) => `sensor.marstek_venus_a_${s}`;
class MstVenus extends MstBase {
  static get grenzen() { return { hours: [1, 744, 24] }; }
  static get defaults() {
    return {
      name: "Venus A", soc: V("batterie_soc"), power: V("batterieleistung"), ac_power: V("ac_leistung"),
      stored: V("gespeicherte_energie"), capacity: V("batteriegesamtenergie"), voltage: V("batteriespannung"),
      cell_max: V("maximale_zellenspannung"), cell_min: V("minimale_zellenspannung"), temp: V("innentemperatur"),
      cycles: V("batteriezyklen"), cycles_calc: V("batteriezyklen_berechnet"), efficiency: V("gesamtwirkungsgrad"),
      charge_today: V("tagliche_ladeenergie"), discharge_today: V("tagliche_entladeenergie"),
      total_charge: V("gesamte_ladeenergie"), total_discharge: V("gesamte_entladeenergie"),
      solar: V("solarleistung"), mppt: [V("mppt1_leistung"), V("mppt2_leistung"), V("mppt3_leistung"), V("mppt4_leistung")],
      status: V("wechselrichterstatus"), mode: "", balance: V("balance_status"),
      soc_min: "", soc_max: "",
      max_charge: "", max_discharge: "",
      hours: 24,
    };
  }
  static get css() {
    return stil("zelle") + `
    .vt { display:grid; grid-template-columns: 90px 1fr; gap:14px; align-items:center; }
    .cell { position:relative; width:72px; height:130px; border:3px solid var(--ea-text,rgba(0,0,0,0.6)); border-radius:12px; padding:4px; box-sizing:border-box; margin:10px auto 0; background: rgba(var(--ea-krgb,255,255,255),0.35); }
    .cell::before { content:""; position:absolute; top:-10px; left:23px; width:20px; height:7px; border-radius:3px 3px 0 0; background: var(--ea-text,rgba(0,0,0,0.6)); }
    .lim { position:absolute; left:-6px; right:-6px; height:0; border-top:2px dashed var(--ea-text,rgba(0,0,0,0.55)); }
    .bp { font-size:28px; font-weight:800; line-height:1.1; }
    .bs { font-size:13px; opacity:.8; margin:2px 0 6px; }
    .mp { display:grid; grid-template-columns: repeat(var(--n,4),1fr); gap:6px; }
    .mp div { padding:6px 8px; text-align:center; } .mp b { display:block; font-size:14px; }
    .h2 { font-size:12px; font-weight:700; opacity:.7; margin:10px 2px 6px; }
    
    `;
  }
  _build() {
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:home-battery-outline"></ha-icon><span id="nm"></span></div>
      <div class="vt"><div class="cell"><div class="liq" id="liq"></div><div class="lim" id="lmin"></div><div class="lim" id="lmax"></div><div class="pct num" id="pct">–</div></div><div id="info"></div></div>
      <div id="rest"></div><div id="chart" style="margin-top:10px"><div class="load">Lade Verlauf…</div></div>`;
    REG.util.guardText(this.box); ["info", "rest"].forEach((x) => REG.util.guardHTML(this.$(x)));   /* v1.3.4: unveraendertes HTML nicht staendig neu aufbauen */
    this._dirty = false;
    if (this._res) this._draw();
  }
  update(force) {
    if (this._dirty) this._build();
    const h = this._hass, c = this._config, $ = (id) => this.$(id);
    $("nm").textContent = c.name || "Venus A";
    const soc = num(h, c.soc), p = pw(h, c.power), ac = pw(h, c.ac_power), e = kwh(h, c.stored), cap = kwh(h, c.capacity);
    const smin = num(h, c.soc_min), smax = num(h, c.soc_max), mc = pw(h, c.max_charge), md = pw(h, c.max_discharge);
    speicher.zelle($("liq"), soc, p);
    $("pct").textContent = `${fmtN(soc, 0)}%`;
    const lim = (el, v) => { el.style.display = v == null || v <= 0 || v >= 100 ? "none" : ""; el.style.bottom = `calc(4px + (100% - 8px) * ${(v || 0) / 100})`; };
    lim($("lmin"), smin); lim($("lmax"), smax);
    let rest = "";
    if (soc != null && cap && p != null && Math.abs(p) > 30) {
      if (p > 0) { if (soc < (smax ?? 100)) rest = `bis ${fmtN(smax ?? 100, 0)} % ≈ ${speicher.rest((((smax ?? 100) - soc) / 100) * cap, p)}`; }
      else if (soc > (smin || 0)) rest = `bis ${fmtN(smin || 0, 0)} % ≈ ${speicher.rest(((soc - (smin || 0)) / 100) * cap, p)}`;
    }
    const cmax = num(h, c.cell_max), cmin = num(h, c.cell_min), dmv = cmax != null && cmin != null ? (cmax - cmin) * 1000 : null;
    const pOn = isSet(c.power), eOn = isSet(c.stored) || isSet(c.capacity), limOn = isSet(c.max_charge) || isSet(c.max_discharge);
    const kl = [eOn ? `${fmtKwh(e)} von ${fmtKwh(cap)} kWh` : "", isSet(c.ac_power) ? `AC ${fmtW(ac)}` : ""].filter(Boolean).join(" · ");
    const pl = [isSet(c.status) ? `<span class="pill">${tr(h, c.status)}</span>` : "", isSet(c.mode) ? `<span class="pill">${tr(h, c.mode)}</span>` : "",
      isSet(c.soc_min) || isSet(c.soc_max) ? `<span class="pill">SoC ${fmtN(smin, 0)}–${fmtN(smax, 0)} %</span>` : ""].join("");
    $("info").innerHTML = `
      ${pOn ? `<div class="bp num" style="color:${speicher.farbe(p)}">${fmtW(p, true)}</div>
      <div class="bs">${speicher.text(p)}${rest ? " · " + rest : ""}</div>` : ""}
      ${kl ? `<div class="kl num">${kl}</div>` : ""}
      ${pOn ? `<div class="bidi" style="margin-top:8px">${speicher.balken(p, (p >= 0 ? mc : md) || 1000)}</div>` : ""}
      ${pOn && limOn ? `<div class="kl" style="display:flex;justify-content:space-between;margin-top:3px"><span>${isSet(c.max_discharge) ? "− " + fmtW(md) : ""}</span><span>${isSet(c.max_charge) ? "+ " + fmtW(mc) : ""}</span></div>` : ""}
      ${pl ? `<div class="pills" style="margin-top:8px">${pl}</div>` : ""}`;
    const ms = [].concat(c.mppt || []).map((id, i) => (isSet(id) ? `<div class="inner"><span class="kl">MPPT ${i + 1}</span><b class="num">${fmtW(pw(h, id))}</b></div>` : "")).filter(Boolean);
    const vOn = isSet(c.voltage), tOn = isSet(c.temp), cyD = isSet(c.cycles), cyC = isSet(c.cycles_calc);
    const t1 = tiles([
      isSet(c.cell_min) || isSet(c.cell_max) ? `<div class="inner box"><span class="kl">Zellspannung</span><span class="kv num">${fmtN(cmin, 3)}–${fmtN(cmax, 3)} V</span></div>` : "",
      isSet(c.cell_min) && isSet(c.cell_max) ? `<div class="inner box"><span class="kl">Zelldrift</span><span class="kv num" style="color:${dmv == null ? "" : dmv > 30 ? "#a11a1a" : dmv > 15 ? "#a35200" : "#1b6b1b"}">${fmtN(dmv, 0)} mV</span></div>` : "",
      vOn || tOn ? `<div class="inner box"><span class="kl">${[vOn ? "Spannung" : "", tOn ? "Temp." : ""].filter(Boolean).join(" · ")}</span><span class="kv num">${[vOn ? fmtN(num(h, c.voltage), 1) + " V" : "", tOn ? fmtN(num(h, c.temp), 0) + " °C" : ""].filter(Boolean).join(" · ")}</span></div>` : "",
      isSet(c.balance) ? `<div class="inner box"><span class="kl">Balance</span><span class="kv">${tr(h, c.balance)}</span></div>` : "",
    ], "margin-top:10px");
    const t2 = tiles([
      isSet(c.charge_today) ? `<div class="inner box"><span class="kl">Geladen heute</span><span class="kv num" style="color:${C.batt}">${fmtKwh(kwh(h, c.charge_today))} kWh</span></div>` : "",
      isSet(c.discharge_today) ? `<div class="inner box"><span class="kl">Entladen heute</span><span class="kv num" style="color:${C.dis}">${fmtKwh(kwh(h, c.discharge_today))} kWh</span></div>` : "",
      cyD || cyC ? `<div class="inner box"><span class="kl">Zyklen (${[cyD ? "Gerät" : "", cyC ? "ber." : ""].filter(Boolean).join(" / ")})</span><span class="kv num">${[cyD ? fmtN(num(h, c.cycles), 0) : "", cyC ? fmtN(num(h, c.cycles_calc), 1) : ""].filter(Boolean).join(" / ")}</span></div>` : "",
      isSet(c.efficiency) ? `<div class="inner box"><span class="kl">Wirkungsgrad</span><span class="kv num">${fmtN(num(h, c.efficiency), 1)} %</span></div>` : "",
    ]);
    const sm = [isSet(c.total_charge) ? `Σ geladen ${fmtKwh(kwh(h, c.total_charge))} kWh` : "", isSet(c.total_discharge) ? `Σ entladen ${fmtKwh(kwh(h, c.total_discharge))} kWh` : "",
      isSet(c.soc_min) || isSet(c.soc_max) ? "gestrichelt in der Zelle: SoC-Grenzen" : ""].filter(Boolean).join(" · ");
    $("rest").innerHTML = `${t1}
      ${isSet(c.solar) || ms.length ? `<div class="h2">Solar direkt${isSet(c.solar) ? " · " + fmtW(pw(h, c.solar)) : ""}</div>` : ""}
      ${ms.length ? `<div class="mp" style="--n:${ms.length}">${ms.join("")}</div>` : ""}
      ${t2 ? `<div class="h2">Energie</div>${t2}` : ""}
      ${sm ? `<div class="sub">${sm}</div>` : ""}`;
    this._verlauf(force, (bis) => this._mittel([c.soc, c.power], this._t0, bis), c.hours);
  }
  _draw() {
    const box = this.$("chart"); if (this._leer(box)) return;
    const c = this._config, bms = 300e3, t0 = this._t0.getTime(), n = Math.round((c.hours * 3600e3) / bms) + 1;
    const ser = [
      isSet(c.power) ? { name: "Leistung", bars: true, data: dia.reihe(this._res[c.power], t0, bms, n) } : null,
      isSet(c.soc) ? { name: "SoC", pct: true, color: C.soc, dash: true, data: dia.reihe(this._res[c.soc], t0, bms, n) } : null,
    ].filter(Boolean);
    if (!ser.length) { box.innerHTML = ""; return; }
    this._chart(box, t0, bms, n, ser, { h: this._compact() ? 160 : 180, sub: `Letzte ${c.hours} h · 5-Min-Mittel` });
  }
  getCardSize() { return 9; }
}

/* ===================================================================== */
/* mst-b2500                                                              */
/* ===================================================================== */
const B = (hw, sfx, name, today) => ({
  name, soc: `sensor.b2500_${hw}_b2500_${hw}_soc${sfx}`, energy: `sensor.b2500_${hw}_b2500_${hw}_capacity${sfx}`, capacity_kwh: 2.24,
  pv: [`sensor.b2500_${hw}_b2500_${hw}_pv1_power${sfx}`, `sensor.b2500_${hw}_b2500_${hw}_pv2_power${sfx}`],
  output: `sensor.b2500_${hw}_b2500_${hw}_output_power${sfx}`,
  temp: `sensor.b2500_${hw}_b2500_${hw}_temp_high${sfx}`,
  timer_power: `number.b2500_${hw}_b2500_${hw}_timer_1_output_power${hw === "sp1" ? "_2" : ""}`,
  timer_switch: `switch.b2500_${hw}_b2500_${hw}_timer_1_enabled`,
  dod: `number.b2500_${hw}_b2500_${hw}_depth_of_discharge${hw === "sp1" ? "_2" : ""}`,
  ...today,
});
class MstB2500 extends MstBase {
  static get defaults() {
    return {
      step: 10,
      units: [
        B("sp2", "_2", "SP1", { today_pv: [""], today_out: "", today_charge: "", today_discharge: "" }),
        B("sp1", "", "SP2", { today_pv: [""], today_out: "", today_charge: "", today_discharge: "" }),
        B("sp3", "", "SP3", { today_pv: ["", ""], today_out: "", today_charge: "", today_discharge: "" }),
      ],
    };
  }
  static get css() {
    return `
    .bu { padding:10px 12px; container-type:inline-size; }
    @container (max-width: 290px) { .tm { flex-wrap:wrap; row-gap:6px; } .tm .ctl { margin-left:auto; } }   /* v1.4.0: in schmalen Spalten lag der Plus-Knopf ausserhalb der Karte */
    .bu + .bu { margin-top:8px; }
    .bh { display:grid; grid-template-columns: 1fr auto; align-items:center; gap:8px; }
    .bh .n { font-size:15px; font-weight:800; display:flex; align-items:center; gap:6px; }
    .bh .n ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); }
    .bh .s { font-size:20px; font-weight:800; }
    .flow { display:flex; align-items:center; gap:4px; margin:8px 0 6px; text-align:center; }
    .flow > div { display:flex; flex-direction:column; flex:1; }
    .flow b { font-size:15px; } .flow ha-icon { --mdc-icon-size:18px; opacity:.5; }
    .days { display:grid; grid-template-columns: repeat(var(--n,4),1fr); gap:4px; font-size:12px; margin-top:6px; }
    .days span { display:flex; flex-direction:column; text-align:center; } .days b { font-size:13px; }
    .tm { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:8px; padding-top:8px; border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); font-size:13px; }
    .tm .ctl { display:flex; align-items:center; gap:6px; }
    .tm button { cursor:pointer; width:30px; height:30px; border-radius:50%; border:1px solid var(--ea-tr2,rgba(0,0,0,0.15)); background: rgba(var(--ea-krgb,255,255,255),0.6); display:flex; align-items:center; justify-content:center; padding:0; color:var(--ea-akzent,#000080); }
    .tm button:active { transform: scale(.92); }
    .tm button ha-icon { --mdc-icon-size:18px; }
    .tm .tv { min-width:62px; text-align:center; font-weight:800; font-size:15px; }
    .tm .sw { cursor:pointer; }
    `;
  }
  _click(e) {
    const b = e.target.closest("[data-act]"); if (!b || !this._hass) return;
    const id = b.dataset.id, act = b.dataset.act, dom = (x) => String(x).split(".")[0];   /* v1.3.4: auch input_number / input_boolean */
    if (this._busy && Date.now() - this._busy < 1500) return;
    const fail = (err) => { b.title = `Fehler: ${(err && err.message) || err}`; b.style.outline = "2px solid #c0392b"; setTimeout(() => { b.style.outline = ""; }, 3000); };
    if (act === "toggle") { const ts = st(this._hass, id); if (!ts || !["on", "off"].includes(ts.state)) return fail("Schalter nicht erreichbar"); this._busy = Date.now(); Promise.resolve(this._hass.callService(dom(id), ts.state === "on" ? "turn_off" : "turn_on", { entity_id: id })).catch(fail); return; }
    const s = st(this._hass, id); if (!s) return;
    const ist = zahl(s.state), F = fW(this._hass, id); if (ist == null) return fail("aktueller Wert unbekannt");
    this._busy = Date.now();
    const step = ((this._config.step || 10) * (act === "dec" ? -1 : 1)) / F;   /* Schrittweite in W, geschrieben wird in der Einheit der Entitaet */
    const mn = s.attributes.min ?? 0, mx = s.attributes.max ?? 800 / F;
    const v = Math.max(mn, Math.min(mx, Number((ist + step).toFixed(6))));
    Promise.resolve(this._hass.callService(dom(id), "set_value", { entity_id: id, value: v })).catch(fail);
  }
  update() {
    const h = this._hass, c = this._config, step = Number(c.step) || 10;
    const units = (c.units || []).filter(Boolean).map((u) => {
      const { soc, e, cap } = unitEnergy(h, u);
      const pvA = (u.pv || []).filter(isSet).map((id) => pw(h, id)), pvs = pvA.filter((v) => v != null), pvin = pvs.reduce((a, v) => a + v, 0);
      const teil = (L) => (L.some((v) => v != null) ? ohne(L.map((v, i) => (v == null ? `Eingang ${i + 1}` : "")).filter(Boolean)) : "");
      const out = pw(h, u.output), net = unitPower(h, u);
      const sum = (ids) => { const v = (ids || []).map((id) => kwh(h, id)).filter((x) => x != null); return v.length ? v.reduce((a, x) => a + x, 0) : null; };
      const tp = pw(h, u.timer_power), tsw = text(h, u.timer_switch), dod = num(h, u.dod);
      const sOn = isSet(u.soc), eOn = isSet(u.energy) || isSet(u.capacity) || !!u.capacity_kwh;
      const hd = [eOn ? `${fmtKwh(e)} / ${fmtKwh(cap)} kWh` : "", isSet(u.temp) ? fmtN(num(h, u.temp), 0) + " °C" : ""].filter(Boolean).join(" · ");
      const fl = [anySet(u.pv) ? `<div><span class="kl">PV ein${teil(pvA)}</span><b class="num" style="color:${C.solar}">${fmtW(pvs.length ? pvin : null)}</b></div>` : "",
        isSet(u.power) || anySet(u.pv) || isSet(u.output) ? `<div><span class="kl">Akku</span><b class="num" style="color:${speicher.farbe(net)}">${fmtW(net, true)}</b></div>` : "",
        isSet(u.output) ? `<div><span class="kl">Ausgang</span><b class="num" style="color:${C.home}">${fmtW(out)}</b></div>` : ""].filter(Boolean).join(`<ha-icon icon="mdi:chevron-right"></ha-icon>`);
      const dy = [anySet(u.today_pv) ? `<span><em class="kl">PV heute${teil((u.today_pv || []).filter(isSet).map((id) => kwh(h, id)))}</em><b class="num">${fmtKwh(sum(u.today_pv))}</b></span>` : "",
        isSet(u.today_out) ? `<span><em class="kl">Ausgang</em><b class="num">${fmtKwh(kwh(h, u.today_out))}</b></span>` : "",
        isSet(u.today_charge) ? `<span><em class="kl">Geladen</em><b class="num">${fmtKwh(kwh(h, u.today_charge))}</b></span>` : "",
        isSet(u.today_discharge) ? `<span><em class="kl">Entladen</em><b class="num">${fmtKwh(kwh(h, u.today_discharge))}</b></span>` : ""].filter(Boolean);
      return `<div class="inner bu">
        <div class="bh"><span class="n"><ha-icon icon="mdi:battery-sync-outline"></ha-icon>${esc(u.name)}${hd ? `<span class="kl" style="font-weight:400">${hd}</span>` : ""}</span>
          ${sOn ? `<span class="s num" style="color:${socColor(soc)}">${fmtN(soc, 0)} %</span>` : ""}</div>
        ${sOn ? `<div class="hb"><i style="width:${soc || 0}%;background:${socColor(soc)}"></i></div>` : ""}
        ${fl ? `<div class="flow">${fl}</div>` : ""}
        ${dy.length ? `<div class="days" style="--n:${dy.length}">${dy.join("")}</div>` : ""}
        ${isSet(u.timer_power) ? `<div class="tm">
          ${isSet(u.timer_switch) ? `<span class="sw" data-act="toggle" data-id="${esc(u.timer_switch)}" title="${tsw == null ? "Timer 1 nicht erreichbar" : "Timer 1 ein/aus"}"><span class="pill ${tsw === "on" ? "ok" : "warn"}"><ha-icon icon="mdi:timer-outline"></ha-icon>Timer 1 ${tsw == null ? "–" : tr(h, u.timer_switch)}</span></span>` : "<span></span>"}
          <span class="kl">${isSet(u.dod) ? "Entladetiefe " + fmtN(dod, 0) + " %" : ""}</span>
          <span class="ctl"><button data-act="dec" data-id="${esc(u.timer_power)}" title="− ${step} W"><ha-icon icon="mdi:minus"></ha-icon></button>
            <span class="tv num">${fmtN(tp, 0)} W</span>
            <button data-act="inc" data-id="${esc(u.timer_power)}" title="+ ${step} W"><ha-icon icon="mdi:plus"></ha-icon></button></span>
        </div>` : ""}
      </div>`;
    }).join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:battery-sync-outline"></ha-icon>B2500</div>${units}
      <div class="sub">Tageswerte in kWh · Akku ≈ PV-Eingang − Ausgang · +/− ändert die Timer-1-Ausgabeleistung um ${step} W</div>`;
  }
  getCardSize() { return 9; }
}

/* ===================================================================== */
/* mst-day                                                                */
/* ===================================================================== */
class MstDay extends MstBase {
  static get grenzen() { return { hours: [1, 744, 24] }; }
  static get defaults() { return { hours: 24, units: UNITS.map((u) => ({ name: u.name, color: u.color, soc: u.soc })) }; }
  static get throttle() { return 30000; }
  update(force) {
    const c = this._config;
    this._verlauf(force, (bis) => this._mittel((c.units || []).filter(Boolean).map((u) => u.soc), this._t0, bis), c.hours);
  }
  _draw() {
    if (this._leer()) return;
    const c = this._config, bms = 300e3, t0 = this._t0.getTime(), n = Math.round((c.hours * 3600e3) / bms) + 1;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:chart-line"></ha-icon>Ladestand ${c.hours} h</div><div id="ch"></div>`;
    this._chart(this.$("ch"), t0, bms, n, (c.units || []).filter((u) => u && isSet(u.soc)).map((u) => ({ name: u.name, color: u.color, pct: true, data: dia.reihe(this._res[u.soc], t0, bms, n) })),
      { h: this._compact() ? 200 : 230, sub: "5-Min-Mittel" });
  }
  getCardSize() { return 5; }
}

/* ===================================================================== */
/* mst-control: Omnibattery                                               */
/* ===================================================================== */
const S = (s) => `sensor.marstek_venus_system_${s}`;
class MstControl extends MstBase {
  static get defaults() {
    return {
      solar_today: S("tagliche_solarproduktion"), home_today: S("taglicher_haushaltsverbrauch"),
      import_today: S("taglicher_netzbezug"), export_today: S("tagliche_netzeinspeisung"),
      charge_today: S("tagliche_system_ladeenergie"), discharge_today: S("tagliche_system_entladeenergie"),
      home_now: S("haushaltsverbrauch"), solar_now: S("solar_power"),
      status: S("integrationsstatus"), active: S("aktive_batterien"), delay: S("ladeverzogerung"), window: S("entladefenster"),
      quality: S("pd_regelqualitat"), unresponsive: S("nicht_reagierende_batterien"),
      peak_switch: "", peak_active: "",
      peak_limit: "", target: "",
      deadband: "", rs485: "",
    };
  }
  static get throttle() { return 5000; }
  update() {
    const h = this._hass, c = this._config;
    const it = (l, v) => `<div class="it"><span>${l}</span><b>${v}</b></div>`;
    const kw = (id) => fmtKwh(kwh(h, id)) + " kWh";
    const pk = text(h, c.peak_switch), pka = text(h, c.peak_active), rs = text(h, c.rs485);
    const un = text(h, c.unresponsive);
    const hn = isSet(c.home_now), sn = isSet(c.solar_now), cg = isSet(c.charge_today), dc = isSet(c.discharge_today), tg = isSet(c.target), db = isSet(c.deadband);
    const g = [
      isSet(c.solar_today) ? `<div class="inner box"><span class="kl">Solar heute</span><span class="kv num" style="color:${C.solar}">${kw(c.solar_today)}</span></div>` : "",
      isSet(c.home_today) ? `<div class="inner box"><span class="kl">Haus heute</span><span class="kv num" style="color:${C.home}">${kw(c.home_today)}</span></div>` : "",
      cg || dc ? `<div class="inner box"><span class="kl">Speicher ${cg && dc ? "±" : cg ? "+" : "−"} heute</span><span class="kv num">${[cg ? `<span style="color:${C.batt}">${fmtKwh(kwh(h, c.charge_today))}</span>` : "", dc ? `<span style="color:${C.dis}">${fmtKwh(kwh(h, c.discharge_today))}</span>` : ""].filter(Boolean).join(" / ")}</span></div>` : "",
      isSet(c.import_today) ? `<div class="inner box"><span class="kl">Netzbezug heute</span><span class="kv num" style="color:${C.import}">${kw(c.import_today)}</span></div>` : "",
      isSet(c.export_today) ? `<div class="inner box"><span class="kl">Einspeisung heute</span><span class="kv num" style="color:${C.export}">${kw(c.export_today)}</span></div>` : "",
      hn || sn ? `<div class="inner box"><span class="kl">Jetzt ${[hn ? "Haus" : "", sn ? "Solar" : ""].filter(Boolean).join(" / ")}</span><span class="kv num">${[hn ? fmtW(pw(h, c.home_now)) : "", sn ? fmtW(pw(h, c.solar_now)) : ""].filter(Boolean).join(" / ")}</span></div>` : "",
    ].filter(Boolean);
    const pl = [
      isSet(c.peak_switch) || isSet(c.peak_limit) ? `<span class="pill ${pk === "on" ? "ok" : ""}"><ha-icon icon="mdi:chart-bell-curve"></ha-icon>Spitzenlast${isSet(c.peak_switch) ? " " + tr(h, c.peak_switch) : ""}${pka === "on" ? " · greift" : ""}${isSet(c.peak_limit) ? " · " + fmtW(pw(h, c.peak_limit)) : ""}</span>` : "",
      isSet(c.unresponsive) ? `<span class="pill ${un && un !== "None" ? "bad" : un == null ? "" : "ok"}"><ha-icon icon="mdi:lan-connect"></ha-icon>${un == null ? "Reaktion: –" : un !== "None" ? "reagiert nicht: " + esc(un) : "alle reagieren"}</span>` : "",
      isSet(c.rs485) ? `<span class="pill ${rs === "on" ? "warn" : ""}"><ha-icon icon="mdi:serial-port"></ha-icon>RS485 ${tr(h, c.rs485)}</span>` : "",
    ].join("");
    const li = [
      isSet(c.status) ? it("Integrationsstatus", tr(h, c.status)) : "",
      isSet(c.active) ? it("Aktive Batterien", tr(h, c.active)) : "",
      isSet(c.delay) ? it("Ladeverzögerung", tr(h, c.delay)) : "",
      isSet(c.window) ? it("Entladefenster", tr(h, c.window)) : "",
      tg || db ? it([tg ? "Ziel-Netzleistung" : "", db ? "Totband" : ""].filter(Boolean).join(" · "), [tg ? fmtW(pw(h, c.target)) : "", db ? fmtW(pw(h, c.deadband)) : ""].filter(Boolean).join(" · ")) : "",
      isSet(c.quality) ? it("Regelqualität", tr(h, c.quality)) : "",
    ].join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:tune-variant"></ha-icon>Omnibattery-Steuerung</div>
      ${g.length ? `<div class="g3">${g.join("")}</div>` : ""}
      ${pl ? `<div class="pills" style="margin:10px 0">${pl}</div>` : ""}
      ${li ? `<div class="inner list">${li}</div>` : ""}
      <div class="sub">Werte der Omnibattery-Integration (Venus-System)</div>`;
  }
  getCardSize() { return 6; }
}

const FELDER = {
  "mst-fleet": { fields: [f("scale_w", "Skala Netto-Balken (W)", NUM(100, 20000, 100))], listen: { units: "Speicher (YAML-Liste)" } },
  "mst-venus": { fields: [
    f("name", "Name", TXT), f("soc", "Ladestand", ENT), f("power", "Akku-Leistung (+ laden)", ENT), f("ac_power", "AC-Leistung", ENT),
    f("stored", "Gespeichert", ENT), f("capacity", "Kapazität", ENT), f("voltage", "Spannung", ENT), f("cell_max", "Zellspannung max", ENT), f("cell_min", "Zellspannung min", ENT),
    f("temp", "Temperatur", ENT), f("cycles", "Zyklen Gerät", ENT), f("cycles_calc", "Zyklen berechnet", ENT), f("efficiency", "Wirkungsgrad", ENT),
    f("charge_today", "Geladen heute", ENT), f("discharge_today", "Entladen heute", ENT), f("total_charge", "Σ geladen", ENT), f("total_discharge", "Σ entladen", ENT),
    f("solar", "Solarleistung", ENT), f("mppt", "MPPT-Leistungen", ENTS), f("status", "WR-Status", ENT), f("mode", "Arbeitsmodus", ENT), f("balance", "Balance-Status", ENT),
    f("soc_min", "Entlade-SoC-Grenze", ENT), f("soc_max", "Lade-SoC-Grenze", ENT), f("max_charge", "Max. Ladeleistung", ENT), f("max_discharge", "Max. Entladeleistung", ENT),
    f("hours", "Verlauf (Stunden)", NUM(1, 168))] },
  "mst-b2500": { fields: [f("step", "Schrittweite +/− (W)", NUM(1, 200))], listen: { units: "Einheiten (YAML-Liste)" } },
  "mst-day": { fields: [f("hours", "Zeitraum (Stunden)", NUM(1, 168))], listen: { units: "Kurven (YAML-Liste)" } },
  "mst-control": { fields: Object.keys(MstControl.defaults).map((k) => f(k, k.replace(/_/g, " "), ENT)) },
};
/* v1.3.4: Felder, die eine Entitaet erwarten (Entitaets-Auswahl im Editor, auch in Listen) */
const ENTF = {
  "mst-fleet": ["capacity", "energy", "output", "power", "pv", "soc"],
  "mst-venus": ["mppt"],
  "mst-day": ["soc"],
  "mst-b2500": ["dod", "energy", "output", "pv", "soc", "temp", "timer_power", "timer_switch", "today_charge", "today_discharge", "today_out", "today_pv"] };
for (const [type, K, label, req] of [["mst-fleet", MstFleet, "Speicherpark", ["units"]], ["mst-venus", MstVenus, "Venus A", ["soc"]], ["mst-b2500", MstB2500, "B2500", ["units"]],
  ["mst-day", MstDay, "Ladestand-Verlauf", ["units"]], ["mst-control", MstControl, "Omnibattery-Steuerung"]])
  REG.melde(type, K, { label: `Marstek: ${label}`, group: "Marstek", groupIcon: "mdi:home-battery", ...FELDER[type] }, { req, ent: ENTF[type] });

});

/* ===== energie-atlas-zaehler ===== */
/* energie-atlas-zaehler – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, DatenMod, st, esc, fmtN: fmt, isSet, vz, MON, staende, standBei, zuwachs, m3, statistik, rueckText, dia } = REG.util;
const { NUM, ENT, TXT, ICON, SEL, f } = REG.util.feld;
const DAY = 86400000;
const RAND = 45 * DAY;   /* so weit wird ueber die erste und letzte Ablesung hinaus gerechnet */
const PRESET = {
  wasser: { entity: "", zaehler: "", gueltig: "",
    name: "Wasser", icon: "mdi:water", farben: ["#000080", "#2a6fb5", "#6aa5d8", "#a9c9e6", "#cfdff0"], rate_faktor: 1000, rate_einheit: "L/Tag", rate_dez: 0 },
  gas: { entity: "", zaehler: "", gueltig: "",
    name: "Gas", icon: "mdi:fire", farben: ["#9a2a00", "#cc5a1e", "#e08f55", "#efbb92", "#f6d9c2"], rate_faktor: 1, rate_einheit: "m³/Tag", rate_dez: 2 },
};

const stand = (pts, t) => standBei(pts, t, RAND), diff = (pts, t0, t1) => zuwachs(pts, t0, t1, RAND);
const jan = (y) => new Date(y, 0, 1).getTime();
const frac = (y, t) => (t - jan(y)) / (jan(y + 1) - jan(y));
const atFrac = (y, f) => jan(y) + f * (jan(y + 1) - jan(y));

function model(pts, nPrev) {
  const now = Date.now(), y = new Date().getFullYear(), last = pts.length ? pts[pts.length - 1] : null, years = [];
  for (let yy = y; yy >= y - nPrev; yy--) {
    const base = stand(pts, jan(yy));
    if (base == null) continue;
    const end = Math.min(jan(yy + 1), last ? last.t : now);
    const total = yy < y ? diff(pts, jan(yy), jan(yy + 1)) : null;
    const curve = [{ f: 0, v: 0 }];
    for (const p of pts) if (p.t > jan(yy) && p.t < end) curve.push({ f: frac(yy, p.t), v: p.s - base, real: true });
    if (yy < y && total != null) curve.push({ f: 1, v: total });
    else if (last && last.t >= jan(yy)) curve.push({ f: frac(yy, last.t), v: last.s - base, real: true });
    years.push({ yy, base, total, curve });
  }
  const cur = years.find((r) => r.yy === y);
  const fulls = years.filter((r) => r.yy < y && r.total > 0);
  const share = (f) => { if (!fulls.length) return null; let s = 0; for (const r of fulls) s += (stand(pts, atFrac(r.yy, f)) - r.base) / r.total; return s / fulls.length; };
  let proj = null;
  if (cur && last && last.t > jan(y)) {
    const f0 = frac(y, last.t), ytd = last.s - cur.base, s0 = share(f0), linear = f0 > 0.03 ? ytd / f0 : null;
    let value = null, method = null;
    if (s0 != null && s0 > 0.03) { value = ytd / s0; method = "saison"; } else if (linear != null) { value = linear; method = "linear"; }
    if (value != null) {
      const curve = [];
      for (let f = f0; f < 1; f += 1 / 104) curve.push({ f, v: method === "saison" ? ytd + ((value - ytd) * (share(f) - s0)) / (1 - s0) : (ytd * f) / f0 });
      curve.push({ f: 1, v: value });
      proj = { value, linear, method, f0, ytd, curve, n: fulls.length, lastT: last.t };
    }
  }
  return { y, years, proj, last };
}

const STYLE = stil("grund", "diagramm", "legende", "tafel", "tabelle") + `
  .title ha-icon { color: var(--wjc-c0,#000080); }
  .tiles { grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
  .tile[data-e] { cursor:pointer; }
  .tile h4 { margin:0 0 6px 0; }
  .tile h4 ha-icon { color:var(--wjc-c0,#000080); }
  .cmp { font-variant-numeric: tabular-nums; margin-top:2px; }
  .bar > div { background:var(--wjc-c0,#000080); }
  .legend i { width:14px; height:3px; }
  .legend i.dash { background: repeating-linear-gradient(90deg,var(--wjc-c0,#000080) 0 4px,transparent 4px 7px) !important; }
  th i { display:inline-block; width:10px; height:3px; border-radius:2px; margin-right:5px; vertical-align:middle; }
  tr.sum td { border-top: 2px solid var(--ea-tr2,rgba(0,0,0,0.18)); font-weight:600; }
  td .d { opacity:.65; }
  td.cur { font-weight:600; }
  .compact .val { font-size: 18px; }
`;

/* ---------- Jahres-Module: Zaehlerstaende je Tag, Abfrage und Zeichnen stehen im Kern (DatenMod) ---------- */
class JahrMod extends DatenMod {
  static get baseCss() { return STYLE; }
  static get grenzen() { return { jahre: [1, 30, 3] }; }
  constructor(c, el, ctx) {
    const p = PRESET[c && c.medium === "gas" ? "gas" : "wasser"], o = { jahre: 3, ...p, ...(c || {}), part: new.target.part };   /* part steckt im Merkschluessel der Legende */
    const ft = String(o.farben_text || "").split(/[,;\s]+/).filter((x) => /^#?[0-9a-f]{3,8}$/i.test(x)).map((x) => (x[0] === "#" ? x : "#" + x));
    if (ft.length) o.farben = ft;
    if (!Array.isArray(o.farben) || !o.farben.length) o.farben = p.farben;
    for (const k of ["entity", "name", "icon", "rate_einheit"]) if (!isSet(o[k])) o[k] = p[k];   /* leer = Voreinstellung */
    super(REG.util.formen(o, p), el, ctx);
    const f = (this._config.farben = this._config.farben.map((x) => esc(x)));
    this._col = (y, yy) => f[Math.min(y - yy, f.length - 1)];
    this.box.style.setProperty("--wjc-c0", f[0]);
  }
  /* neue Ablesung: sofort neu laden statt erst nach 30 min */
  _faellig() { const s = st(this._hass, this._config.entity), v = s ? s.state : undefined, neu = v !== undefined && this._zst !== undefined && v !== this._zst; if (v !== undefined) this._zst = v; return neu; }
  _frage(frisch) { const c = this._config; return statistik(this._hass, { ids: [c.entity], von: new Date(new Date().getFullYear() - c.jahre - 1, 9, 1), raster: "day", typen: ["sum", "state"], einheiten: { volume: "m³" }, frisch }); }
  draw(compact) {
    const id = this._config.entity, pts = staende(this._raw[id], m3(this._hass, id)); this._m = null;
    if (pts.length < 2) return isSet(id) ? `<div class="err">Keine Statistik für ${esc(id)}.</div>` : `<div class="load">Bitte einen Zähler wählen</div>`;
    const m = model(pts, this._config.jahre); this._m = m; m.rueck = pts.rueck;
    return this.part(pts, m, compact);
  }
  _hinweise() {
    const m = this._m; if (!m) return [];
    /* v1.1.7: Alter nur aus dem letzten echten Recorder-Datensatz – der Live-Punkt fuer die Hochrechnung hat immer "jetzt" und liess die Warnung verschwinden */
    const echt = (this._raw[this._config.entity] || []).filter((r) => r.sum != null).map((r) => r.end), tEcht = echt.length ? Math.max(...echt) : m.last.t, lag = Date.now() - tEcht;
    return [esc(rueckText(m.rueck.filter((r) => r.start >= jan(m.y - this._config.jahre)), "m³")),   /* Regel 5: Ruecksprung im gezeigten Zeitraum nennen */
      lag > 2 * DAY ? `Datenstand ${new Date(tEcht).toLocaleDateString("de-DE")} – seit ${Math.floor(lag / DAY)} Tagen keine neue Statistik, alle Werte enden dort` : ""];
  }
  _pct(cur, prev) {
    if (cur == null || prev == null || prev <= 0) return `<span class="neutral">–</span>`;
    const p = ((cur - prev) / prev) * 100, cls = Math.abs(p) < 1 ? "neutral" : p < 0 ? "good" : "bad";
    return `<span class="${cls}">${vz(p, 0, "%", ["▲ ", "▼ "])}</span>`;
  }
}
class ZKpi extends JahrMod {
  static get part() { return "kpi"; }
  part(pts, m, compact) {
    const { y, years, proj, last } = m, t = last.t, c = this._config;
    const prevSame = (yy) => new Date(new Date(t).setFullYear(yy)).getTime();
    const cur = years.find((r) => r.yy === y), prevY = years.find((r) => r.yy === y - 1);
    const ytd = cur ? last.s - cur.base : null;
    const ytdP = prevY ? diff(pts, jan(y - 1), prevSame(y - 1)) : null;
    const r90 = diff(pts, t - 90 * DAY, t), r90P = diff(pts, prevSame(y - 1) - 90 * DAY, prevSame(y - 1));
    const lpd = (v) => (v == null ? null : (v * c.rate_faktor) / 90);
    const gs = this._hass.states[c.gueltig];
    let lastRead = null;
    for (let i = pts.length - 1; i > 0; i--) {
      if (pts[i].st != null && pts[i - 1].st != null && pts[i].st !== pts[i - 1].st) {
        lastRead = Date.now() - pts[i].t < 3600000 && gs ? new Date(gs.last_changed) : new Date(pts[i].t - 1);
        break;
      }
    }
    const readTxt = lastRead ? lastRead.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–";
    const age = lastRead ? Math.floor((Date.now() - lastRead.getTime()) / DAY) : null;
    const yearPct = frac(y, Date.now()) * 100;
    const tile = (icon, title, val, unit, cmp, e) => `<div class="tile"${e ? ` data-e="${esc(e)}"` : ""}>
      <h4><ha-icon icon="${icon}"></ha-icon>${title}</h4>
      <div class="val">${val}<small>${unit}</small></div>
      <div class="cmp">${cmp}</div></div>`;
    return `<div class="title"><ha-icon icon="${esc(c.icon)}"></ha-icon>${esc(c.name)} ${y}</div>
      <div class="tiles">
        ${tile("mdi:crystal-ball", compact ? `Prognose ${y}` : `Hochrechnung ${y}`, proj ? "≈ " + fmt(proj.value, 1) : "–", "m³",
          proj ? `${this._pct(proj.value, prevY && prevY.total)} vs. ${y - 1} (${fmt(prevY && prevY.total, 0)})${compact ? "" : ` · linear ${fmt(proj.linear, 1)}`}` : "zu wenig Daten")}
        ${tile("mdi:calendar-start", compact ? "Seit 1.1." : `Seit 1. Januar ${y}`, fmt(ytd, 1), "m³", `${this._pct(ytd, ytdP)} vs. ${y - 1} (${fmt(ytdP, 1)})`, c.entity)}
        ${tile("mdi:speedometer", compact ? "Ø 90 Tage" : "Ø letzte 90 Tage", fmt(lpd(r90), c.rate_dez), esc(c.rate_einheit), `${this._pct(r90, r90P)} vs. Vorjahr (${fmt(lpd(r90P), c.rate_dez)})`)}
        ${!isSet(c.zaehler) ? "" : tile("mdi:counter", "Letzte Ablesung", fmt(m3(this._hass, c.zaehler), 3), "m³", `${readTxt}${age != null ? ` · vor ${age} ${age === 1 ? "Tag" : "Tagen"}` : ""}`, c.zaehler)}
      </div>
      <div class="bar"><div style="width:${yearPct.toFixed(1)}%"></div></div>
      <div class="sub">${compact ? `Hochrechnung aus ${proj ? proj.n : 0} Vorjahresverläufen`
        : `${fmt(yearPct, 1)} % von ${y} vorbei · Hochrechnung = bisher ÷ Ø Anteil der Vorjahre zum gleichen Stichtag (${proj ? proj.n : 0} Jahre)`}</div>`;
  }
}
class ZKurve extends JahrMod {
  static get part() { return "kurve"; }
  part(pts, m, compact) {
    const { y, years: alle } = m;
    /* v1.2.0: Legende klickbar – Jahre und Hochrechnung einzeln ausblendbar, Skala neu */
    const L = REG.util.leg; L.init(this, this._config, [...alle.map((r) => String(r.yy)), ...(m.proj ? ["Hochrechnung"] : [])]);
    const years = alle.filter((r, k) => !L.aus(this, k)), proj = m.proj && !L.aus(this, alle.length) && years.some((r) => r.yy === y) ? m.proj : null;
    let max = 1;
    years.forEach((r) => r.curve.forEach((p) => (max = Math.max(max, p.v))));
    if (proj) max = Math.max(max, proj.value);
    const W = this._breite(300, 1400, 640);
    const H = compact ? 240 : Math.min(380, Math.max(260, W * 0.42));
    let { schritt: step, max: tmax, stellen } = dia.skala(max, 5, 1.04);
    if (proj && (1 - proj.value / tmax) * (H - 40) < (compact ? 14 : 16)) tmax += step;   /* v1.3.4: Prognose-Zahl lag auf „Q4“ */
    /* v1.3.4: Rand waechst mit der Zahl – „12.500“ war links abgeschnitten */
    const pL = Math.max(compact ? 32 : 42, Math.ceil(fmt(tmax, 0).length * (compact ? 5.8 : 6.4)) + 6), pB = 22, pT = 18, pR = compact ? 6 : 10;
    const plotW = W - pL - pR, plotH = H - pT - pB;
    const X = (f) => pL + f * plotW, Y = (v) => pT + plotH - (v / tmax) * plotH;
    const fsz = compact ? 10 : 11;
    let g = "";
    for (let q = 0; q < 4; q++) {
      if (q % 2) g += `<rect x="${X(q / 4)}" y="${pT}" width="${plotW / 4}" height="${plotH}" fill="${this._config.farben[0]}" fill-opacity="0.04"/>`;
      g += `<text x="${X(q / 4 + 0.125)}" y="${pT - 5}" text-anchor="middle" style="font-size:${fsz}px;font-weight:700;opacity:.55">Q${q + 1}</text>`;
    }
    for (let v = 0; v <= tmax + 1e-9; v += step) {
      g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.10"/>`;
      g += `<text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end" style="font-size:${fsz}px">${fmt(v, stellen)}</text>`;
    }
    const mf = (i) => (new Date(2025, i, 1) - new Date(2025, 0, 1)) / (365 * DAY);
    MON.forEach((mn, i) => {
      const a = mf(i), b = mf(i + 1);
      if (i % 3 === 0 && i) g += `<line x1="${X(a)}" x2="${X(a)}" y1="${pT}" y2="${pT + plotH}" style="stroke:var(--ea-schrift)" stroke-opacity="0.18"/>`;
      g += `<text x="${(X(a) + X(b)) / 2}" y="${H - 6}" text-anchor="middle" style="font-size:${fsz}px">${compact ? mn.charAt(0) : mn}</text>`;
    });
    const path = (c) => c.map((p, i) => `${i ? "L" : "M"}${X(p.f).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
    const col = (yy) => this._col(y, yy);
    [...years].reverse().forEach((r) => {
      const isCur = r.yy === y;
      if (isCur && proj) g += `<path d="${path(proj.curve)}" fill="none" stroke="${col(r.yy)}" stroke-width="2" stroke-dasharray="6 5" opacity=".8"/>`;
      if (isCur) { const lp = r.curve[r.curve.length - 1]; g += `<path d="${path(r.curve)}L${X(lp.f)},${Y(0)}L${X(0)},${Y(0)}Z" fill="${col(r.yy)}" fill-opacity="0.08"/>`; }
      g += `<path d="${path(r.curve)}" fill="none" stroke="${col(r.yy)}" stroke-width="${isCur ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (isCur) {
        r.curve.filter((p) => p.real).forEach((p) => (g += `<circle cx="${X(p.f)}" cy="${Y(p.v)}" r="2.2" fill="${col(r.yy)}"/>`));
        const lp = r.curve[r.curve.length - 1];
        g += `<circle cx="${X(lp.f)}" cy="${Y(lp.v)}" r="5" fill="#fff" stroke="${col(r.yy)}" stroke-width="2.5"/>`;
        if (proj) {
          g += `<circle cx="${X(1)}" cy="${Y(proj.value)}" r="3.5" fill="${col(r.yy)}"/>`;
          g += `<text x="${X(1) - 6}" y="${Y(proj.value) - 8}" text-anchor="end" style="font-size:${fsz + 1}px;font-weight:700;fill:${col(r.yy)}">≈ ${fmt(proj.value, 0)} m³</text>`;
        }
      }
    });
    const valAt = (r, f) => {
      const c = r.curve;
      if (f > c[c.length - 1].f) {
        if (r.yy === y && proj) { const p = proj.curve.find((q) => q.f >= f) || proj.curve[proj.curve.length - 1]; return { v: p.v, p: true }; }
        return null;
      }
      for (let i = 1; i < c.length; i++) if (c[i].f >= f) { const a = c[i - 1], b = c[i]; return { v: b.f === a.f ? b.v : a.v + ((b.v - a.v) * (f - a.f)) / (b.f - a.f) }; }
      return null;
    };
    MON.forEach((mn, i) => {
      const a = mf(i), b = mf(i + 1);
      const lines = years.map((r) => { const v = valAt(r, frac(r.yy, new Date(r.yy, i + 1, 1).getTime())); return v ? `${r.yy}${v.p ? " (Prognose)" : ""}: ${fmt(v.v, 1)} m³` : null; }).filter(Boolean).join("\n");
      g += `<rect x="${X(a)}" y="${pT}" width="${X(b) - X(a)}" height="${plotH}" fill="transparent"><title>Ende ${mn}\n${lines}</title></rect>`;
    });
    const legend = alle.map((r, k) => `<span${L.attr(this, k)}><i style="background:${col(r.yy)}"></i>${r.yy}${r.total != null ? `: ${fmt(r.total, 0)} m³` : r.yy === y ? " bisher" : ""}</span>`).join("")
      + (m.proj ? `<span${L.attr(this, alle.length)}><i class="dash"></i>Hochrechnung</span>` : "");
    return `<div class="title"><ha-icon icon="mdi:chart-bell-curve-cumulative"></ha-icon>Kumulierter Verbrauch je Jahr</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>
      <div class="legend">${legend}</div>
      <div class="sub">m³ seit 1. Januar${compact ? "" : " · Maus über einen Monat zeigt die Stände am Monatsende"}</div>`;
  }
}
class ZQuartale extends JahrMod {
  static get part() { return "quartale"; }
  part(pts, m, compact) {
    const { y, proj, last, years } = m, cols = [];
    for (let yy = y - (this._config.jahre); yy <= y; yy++) cols.push(yy);
    const col = (yy) => this._col(y, yy);
    const q = (yy, i) => {
      const s = new Date(yy, i * 3, 1).getTime(), e = new Date(yy, i * 3 + 3, 1).getTime();
      if (s > last.t) return null;
      if (e > last.t) { const v = diff(pts, s, last.t); return v == null ? null : { v, run: true }; }
      const v = diff(pts, s, e);
      return v == null ? null : { v };
    };
    const shiftY = (t, n) => new Date(new Date(t).setFullYear(new Date(t).getFullYear() - n)).getTime();
    let body = "";
    for (let i = 0; i < 4; i++) {
      let cur = null;
      const cells = cols.map((yy) => {
        const d = q(yy, i);
        if (yy === y) cur = d;
        if (!d) return `<td class="neutral">–</td>`;
        return `<td class="${yy === y ? "cur" : ""}">${fmt(d.v, 1)}${d.run ? `<span class="d">läuft</span>` : ""}</td>`;
      }).join("");
      let ref = null;
      if (cur) { const s = new Date(y - 1, i * 3, 1).getTime(); ref = cur.run ? diff(pts, s, shiftY(last.t, 1)) : (q(y - 1, i) || {}).v; }
      body += `<tr><td>Q${i + 1}${compact ? "" : ` <span class="neutral" style="font-size:11px">${MON[i * 3]}–${MON[i * 3 + 2]}</span>`}</td>${cells}<td>${cur ? this._pct(cur.v, ref) : "–"}</td></tr>`;
    }
    const sumCells = cols.map((yy) => {
      if (yy === y) return `<td class="cur">${proj ? "≈ " + fmt(proj.value, 1) + `<span class="d">Prognose</span>` : "–"}</td>`;
      const r = years.find((x) => x.yy === yy);
      return `<td>${r && r.total != null ? fmt(r.total, 1) : "–"}</td>`;
    }).join("");
    const prevT = (years.find((x) => x.yy === y - 1) || {}).total;
    const head = cols.map((yy) => `<th><i style="background:${col(yy)}"></i>${compact ? "’" + String(yy).slice(2) : yy}</th>`).join("");
    return `<div class="title"><ha-icon icon="mdi:table-large"></ha-icon>Quartalsvergleich</div>
      <div class="scroll"><table>
        <tr><th>Quartal</th>${head}<th>Δ Vorj.</th></tr>
        ${body}
        <tr class="sum"><td>Jahr</td>${sumCells}<td>${proj ? this._pct(proj.value, prevT) : "–"}</td></tr>
      </table></div>
      <div class="sub">m³ · Δ laufendes Quartal gegen den gleichen Zeitraum im Vorjahr · Werte zwischen Ablesungen interpoliert</div>`;
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const MEDIUM = f("medium", "Medium (Voreinstellung)", SEL([["wasser", "Wasser"], ["gas", "Gas"]]));
const JF = [MEDIUM, f("entity", "Kumulierter Sensor (leer = Voreinstellung)", ENT), f("zaehler", "Zählerstand Original", ENT), f("gueltig", "Letzter gültiger Stand", ENT),
  f("jahre", "Vorjahre", NUM(1, 5)), f("name", "Name", TXT), f("icon", "Icon", ICON), f("rate_einheit", "Einheit Tagesverbrauch", TXT),
  f("farben_text", "Jahresfarben, neuestes Jahr zuerst (z. B. #000080, #2a6fb5, #6aa5d8; leer = Voreinstellung)", TXT)];
for (const [type, K, label] of [["zaehler-kpi", ZKpi, "Kennzahlen"], ["zaehler-kurve", ZKurve, "Jahreskurven"], ["zaehler-quartale", ZQuartale, "Quartale"]])
  REG.melde(type, K, { label: `Zähler: ${label}`, fields: JF, blank: () => ({ type, medium: "wasser" }) });

});

/* ===== energie-atlas-eingabe ===== */
/* energie-atlas-eingabe – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { Geruest, stil, esc, isSet, zahl, ZAHL, fehlt, fmtN, decOf, formen, guardHTML } = REG.util;
const { f, TXT, ICON, OBJ } = REG.util.feld;
/* v1.5.0: Eingabeliste fuer Helfer. Stand zweimal da ("eingabe" bei Strom, "zaehler-eingabe"). Ein Fehler steht sichtbar in der Zeile, der getippte Wert
   bleibt kurz stehen. stand = Zaehlerstand: nur Zahlenfelder, ein kleinerer Wert als bisher muss mit einem zweiten Enter bestaetigt werden. */
const DOMICON = { input_number: "mdi:ray-vertex", input_datetime: "mdi:calendar-clock", input_select: "mdi:format-list-bulleted", input_boolean: "mdi:toggle-switch-outline", input_text: "mdi:form-textbox", counter: "mdi:counter", sensor: "mdi:gauge" };
class Eingabe extends Geruest {
  static get schwelle() { return 0; }
  static get stand() { return false; }
  static get vorgabe() { return { name: "", icon: "mdi:form-select" }; }
  static get css() { return ""; }
  constructor(c, el) {
    super(); const K = this.constructor;
    this._config = formen({ ...K.vorgabe, rows: [], ...(c || {}) }, { rows: [{}] });
    this._rahmen(el, `${stil("grund")}
  .title { text-align:center; } .title ha-icon { flex:none; } .compact .title { font-size:14px; margin-bottom:8px; }
  .rows { display:flex; flex-direction:column; gap:2px; }
  .er { display:grid; grid-template-columns:28px minmax(0,1fr) auto; align-items:center; gap:10px; padding:6px; border-radius:10px; }
  .er:nth-child(odd) { background:rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.10)); }
  .er > ha-icon { --mdc-icon-size:22px; color:var(--ea-akzent,#000080); justify-self:center; }
  .en { font-size:14px; line-height:1.2; overflow-wrap:anywhere; cursor:pointer; }
  .ev { display:flex; align-items:center; gap:6px; font-size:14px; font-weight:600; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .ev small { font-size:12px; font-weight:400; opacity:.7; }
  .ev input, .ev select { box-sizing:border-box; padding:6px 8px; border-radius:8px; border:1px solid var(--ea-tr2,rgba(0,0,0,0.25)); background:rgba(var(--ea-krgb,255,255,255),0.55); font:inherit; font-weight:600; color:var(--ea-schrift); max-width:190px; }
  .ev input[type=number] { width:110px; text-align:right; }
  .ev input[type=checkbox] { width:20px; height:20px; accent-color:var(--ea-akzent,#000080); }
  .ev input:focus, .ev select:focus { outline:2px solid var(--ea-akzent,#000080); outline-offset:0; }
  .ev .bad { border-color:#a11a1a; outline-color:#a11a1a; } .ev .ok { border-color:#1b7a1b; }
  .hw { grid-column:2 / 4; font-size:12px; font-weight:600; text-align:right; color:#a11a1a; } .hw[hidden] { display:none; }
  .sec { font-size:12px; font-weight:600; opacity:.65; margin:10px 6px 2px; }
  .compact .ev input[type=number] { width:90px; } .compact .ev input, .compact .ev select { max-width:150px; }${K.css}`, "", "glass", true);
  }
  _neueBreite() { this.box.classList.toggle("compact", this._compact()); }
  /* Eingabefeld zur Art des Helfers; alles andere wird nur angezeigt */
  _feld(r, i, s) {
    const dom = String(r.entity).split(".")[0], a = (s && s.attributes) || {}, stand = this.constructor.stand;
    if (r.readonly || (stand ? dom !== "input_number" : !s)) return `<span data-v="${i}"></span>`;
    if (dom === "input_number") return `<input type="number" inputmode="decimal" data-i="${i}"${s ? ` min="${esc(a.min)}" max="${esc(a.max)}" step="${esc(a.step)}"` : ""}><small>${esc(a.unit_of_measurement || "")}</small>`;
    if (dom === "input_datetime") return `<input type="${a.has_date && a.has_time ? "datetime-local" : a.has_time ? "time" : "date"}" data-i="${i}">`;
    if (dom === "input_select") return `<select data-i="${i}">${(a.options || []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select>`;
    if (dom === "input_boolean") return `<input type="checkbox" data-i="${i}">`;
    if (dom === "input_text") return `<input type="text" data-i="${i}" maxlength="${esc(a.max || 255)}">`;
    return `<span data-v="${i}"></span>`;
  }
  /* Zustand -> Inhalt des Feldes */
  _inhalt(dom, s) {
    const a = s.attributes, t = String(s.state);
    if (dom === "input_number") { const v = zahl(s.state); return v == null ? "" : v.toFixed(decOf(a.step)); }
    if (dom === "input_datetime") return a.has_date && a.has_time ? t.replace(" ", "T").slice(0, 16) : t.slice(0, a.has_time ? 5 : 10);
    return s.state;
  }
  /* Hinweis in der Zeile, so lange bleibt der getippte Wert stehen; ohne Text: alles in Ordnung */
  _hinweis(el, text, ms) {
    const z = el.closest(".er"); let e = z.querySelector(".hw");
    if (!e && text) { e = document.createElement("span"); e.className = "hw"; e.dataset.h = el.dataset.i; z.appendChild(e); }
    if (e) { e.textContent = text || ""; e.hidden = !text; }
    el.classList.toggle("bad", !!text); el.title = text || "";
    if (text) el.dataset.halt = String(Date.now() + ms); else { delete el.dataset.halt; delete el.dataset.ok; }
  }
  _sende(r, el) {
    const s = this._hass.states[r.entity], dom = String(r.entity).split(".")[0], a = (s && s.attributes) || {}; let dienst = "set_value", d;
    if (dom === "input_number") {
      const v = zahl(String(el.value).replace(",", ".")), alt = s ? zahl(s.state) : null;
      if (v == null) { this._hinweis(el, "keine Zahl", 8e3); return; }
      if (v === alt) { this._hinweis(el); return; }
      if (this.constructor.stand && alt != null && v < alt && el.dataset.ok !== String(v)) { el.dataset.ok = String(v); this._hinweis(el, `kleiner als bisher (${fmtN(alt, decOf(a.step))}) – Zählertausch? Zum Übernehmen nochmal Enter`, 30e3); return; }
      d = { value: v };
    } else if (dom === "input_datetime") {
      const w = el.value; if (!w) { this._hinweis(el, "leer", 8e3); return; }
      dienst = "set_datetime"; d = a.has_date && a.has_time ? { datetime: w.replace("T", " ") + (w.length === 16 ? ":00" : "") } : a.has_time ? { time: w.length === 5 ? `${w}:00` : w } : { date: w };
    } else if (dom === "input_select") { dienst = "select_option"; d = { option: el.value }; }
    else if (dom === "input_boolean") { dienst = el.checked ? "turn_on" : "turn_off"; d = {}; }
    else if (dom === "input_text") d = { value: el.value };
    else return;
    this._hinweis(el); el.classList.remove("ok");
    this._hass.callService(dom, dienst, { entity_id: r.entity, ...d })
      .then(() => { el.classList.add("ok"); el.title = "übernommen"; setTimeout(() => el.classList.remove("ok"), 2000); })
      .catch((e) => this._hinweis(el, `nicht übernommen: ${(e && e.message) || e}`, 15e3));
  }
  _aufbau(h, rows) {
    const c = this._config, box = this.box;
    box.innerHTML = `${c.name || this.constructor.stand ? `<div class="title"><ha-icon icon="${esc(c.icon)}"></ha-icon>${esc(c.name)}</div>` : ""}<div class="rows">${rows.map((r, i) => {
      if (!r || !isSet(r.entity)) return r && r.label ? `<div class="sec">${esc(r.label)}</div>` : "";
      const s = h.states[r.entity], a = (s && s.attributes) || {}, icon = r.icon || a.icon || DOMICON[String(r.entity).split(".")[0]] || "mdi:information-outline";
      return `<div class="er"><ha-icon icon="${esc(icon)}"></ha-icon><span class="en" data-e="${esc(r.entity)}" title="${esc(r.entity)}">${esc(r.name || a.friendly_name || r.entity)}</span><span class="ev">${this._feld(r, i, s)}</span></div>`;
    }).join("")}</div>`;
    box.querySelectorAll("[data-i]").forEach((el) => {
      const r = rows[Number(el.dataset.i)];
      el.addEventListener("change", () => this._sende(r, el));
      el.addEventListener("click", (e) => e.stopPropagation());
      /* zweites Enter bestaetigt; sonst uebernimmt das Verlassen des Feldes */
      if (el.tagName === "INPUT" && el.type !== "checkbox") el.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const nochmal = !!el.dataset.ok; if (nochmal) this._sende(r, el); el.blur(); if (!nochmal && el.dataset.ok) setTimeout(() => el.focus(), 0); });
    });
  }
  set hass(h) {
    this._hass = h;
    const box = this.box, rows = this._config.rows || [], jetzt = Date.now();
    /* v1.3.4: Felder neu aufbauen, wenn eine Entitaet erst spaeter erscheint oder sich Auswahl/Grenzen aendern (Dashboard geladen, waehrend HA startete) –
       nicht, solange jemand tippt oder ein Hinweis steht */
    const sig = JSON.stringify(rows.map((r) => { const s = r && r.entity && h.states[r.entity], a = (s && s.attributes) || {}; return s ? [a.min, a.max, a.step, a.options, a.has_date, a.has_time, a.unit_of_measurement, a.friendly_name, a.icon] : 0; }));
    if (this._fsig === undefined || (sig !== this._fsig && !this.shadowRoot.activeElement && !box.querySelector("[data-halt]"))) { this._fsig = sig; this._aufbau(h, rows); }
    const aktiv = this.shadowRoot.activeElement;
    rows.forEach((r, i) => {
      if (!r || !r.entity) return;
      const s = h.states[r.entity], el = box.querySelector(`[data-i="${i}"]`);
      if (el) {
        if (el === aktiv) return;
        if (el.dataset.halt) { if (jetzt < Number(el.dataset.halt)) return; this._hinweis(el); }
        if (el.type === "checkbox") el.checked = !!s && s.state === "on"; else el.value = s ? this._inhalt(String(r.entity).split(".")[0], s) : "";
        return;
      }
      const v = box.querySelector(`[data-v="${i}"]`); if (!v) return; guardHTML(v);
      if (fehlt(s)) { v.innerHTML = "–"; return; }
      if (!ZAHL.test(s.state)) { v.innerHTML = esc(s.state); return; }
      const u = s.attributes.unit_of_measurement || "", d = r.decimals != null ? Number(r.decimals) : s.attributes.step != null ? decOf(s.attributes.step) : Math.min(3, (String(s.state).split(".")[1] || "").length);
      v.innerHTML = `${fmtN(Number(s.state), d)}${u ? ` <small>${esc(u)}</small>` : ""}`;
    });
  }
}
/* zaehler-eingabe: Ablesung eintragen */
class ZEingabe extends Eingabe {
  static get stand() { return true; }
  static get schmal() { return 0; }
  static get vorgabe() { return { name: "Ablesung eintragen", icon: "mdi:counter" }; }
  static get css() { return `
  .title { text-align:start; } .er { padding:7px 6px; } .en { line-height:normal; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .ev input[type=number] { width:120px; }`; }
}
const FELDER = [f("name", "Titel", TXT), f("icon", "Icon", ICON), f("rows", "Zeilen (YAML: - entity, name, icon, decimals, readonly  |  - label: Abschnitt)", OBJ)];
for (const [type, K, label, vor] of [["eingabe", Eingabe, "Eingabeliste (Helfer)", { name: "Eingaben" }], ["zaehler-eingabe", ZEingabe, "Zähler: Ablesung eintragen", { name: "Ablesung eintragen", icon: "mdi:counter" }]])
  REG.melde(type, K, { label, fields: FELDER, blank: () => ({ type, ...vor, rows: [] }) }, { ent: ["entity"], req: ["rows"] });

});

/* ===== energie-atlas-heizung ===== */
/* energie-atlas-heizung – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const fmt = (v, d = 1) => REG.util.fmtN(v, d);
const DEF = { soll: "", aussen: "", roh: "",
  tage: 14, fenster_min: 30, norm_aussen: -10, wp_gut: 55, wp_grenz: 65 };
const { esc, has, st, fehlt, num, historie, Geruest, hhmm, uhr } = REG.util;
const poly = (d) => 1.4347 + 0.021 * d + 247.9e-6 * d * d;
const kurve = (at, n, niv, rs) => { const d = at - rs; return rs + niv - n * d * poly(d); };
const neigungFuer = (ziel, at, niv, rs) => { const d = at - rs; return (ziel - rs - niv) / (-d * poly(d)); };
const X0 = -15, X1 = 20, Y0 = 15, Y1 = 80;
let W = 640;   /* v1.3.5: folgt der Kartenbreite (_html) – auf dem Handy war die Schrift nur 5 px hoch */
const H = 300, ML = 36, MR = 10, MT = 10, MB = 30;
const cx = (x) => Math.min(X1, Math.max(X0, x));
const sx = (x) => ML + ((cx(x) - X0) / (X1 - X0)) * (W - ML - MR);
const sy = (y) => MT + (1 - (Math.min(Y1, Math.max(Y0, y)) - Y0) / (Y1 - Y0)) * (H - MT - MB);

const STYLE = `
  :host { display:block; }
  .box { color:var(--ea-schrift); font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); }
  svg { width:100%; height:auto; display:block; }
  .gl { stroke:var(--ea-schrift); stroke-opacity:.08; stroke-width:1; }
  .ax { font-size:11px; fill:var(--ea-schrift); fill-opacity:.6; }
  .zl { font-size:10px; font-weight:700; }
  .zl.good { fill:#1b7a1b; } .zl.warn { fill:#a35200; } .zl.bad { fill:#a11a1a; }
  .kn { fill:none; stroke:var(--ea-akzent,#000080); stroke-width:1.8; }
  .kr { fill:none; stroke:var(--ea-akzent,#000080); stroke-width:1.4; stroke-dasharray:5 4; opacity:.45; }
  .fit { stroke:#d84315; stroke-width:1.8; stroke-dasharray:6 4; }
  .pn { fill:#ff7043; } .pr { fill:#616161; } .px { fill:none; stroke:#9e9e9e; stroke-width:1; }
  .nm { stroke:var(--ea-schrift); stroke-opacity:.45; stroke-width:1; stroke-dasharray:2 3; }
  .jetzt { stroke:#42a5f5; stroke-width:1.5; }
  .facts { display:grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap:8px; margin-top:10px; }
  .f { background:rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.08)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.18)); border-radius:10px; padding:8px 10px; text-align:center; }
  .f .k { display:block; font-size:11px; opacity:.75; }
  .f b { font-size:18px; font-variant-numeric: tabular-nums; }
  .verdict { display:flex; align-items:flex-start; gap:8px; border-radius:10px; padding:8px 12px; margin-top:10px; font-size:13px; font-weight:600; }
  .verdict ha-icon { --mdc-icon-size:20px; flex:none; }
  .verdict.good { background:rgba(27,122,27,0.10); } .verdict.warn { background:rgba(255,166,0,0.16); } .verdict.bad { background:rgba(198,40,40,0.14); }
  .good { color:#1b7a1b; } .warn { color:#a35200; } .bad { color:#a11a1a; }
  .legend { display:flex; flex-wrap:wrap; justify-content:center; gap:4px 14px; font-size:11px; margin-top:8px; }
  .legend span { display:inline-flex; align-items:center; gap:5px; }
  .sub { font-size:11px; opacity:.6; text-align:center; margin-top:8px; }
  .err { color:#a11a1a; font-size:13px; }
`;

class HeizKurve extends Geruest {
  static get schwelle() { return 0; }
  constructor(c, el) {
    super();
    this._c = REG.util.grenzen({ ...DEF, ...(c || {}) }, { tage: [1, 120, 14], fenster_min: [5, 1440, 30], norm_aussen: [-40, 5, -10], wp_gut: [30, 80, 55], wp_grenz: [30, 90, 65] });
    this._pts = null;
    this._rahmen(el, STYLE, `<div class="sub">Lade Historie…</div>`, "box");
  }
  _bildBreite() { const b = this.el.clientWidth; return b ? Math.min(640, Math.max(360, Math.round(b / 20) * 20 + 40)) : 640; }
  _neueBreite() { if (this._pts && this._b !== this._bildBreite()) this._render(); }
  set hass(h) {
    this._hass = h;
    /* v1.5.0: alle 15 min mit den HA-Updates neu laden, nach einem Fehler nach 1 min (vorher eigener Zeitgeber, der auch im verdeckten Tab weiter abfragte) */
    if (!this._busy && (!this._at || Date.now() - this._at > (this._err ? 60e3 : 15 * 60e3))) this._load();
    const r = h.states[this._c.roh], a = r ? r.attributes : {}, au = h.states[this._c.aussen];
    const sig = [a.neigung, a.niveau, a.raum_soll, a.raum_red, au && au.state].join("|");
    if (sig !== this._sig) { this._sig = sig; this._render(); }
  }
  _par() {
    const c = this._c, r = this._hass && this._hass.states[c.roh], a = (r && r.attributes) || {};
    let def = false;   /* Standardwert benutzt = Einstellung unbekannt, sichtbar machen */
    const pick = (k, ak, d) => (c[k] != null && c[k] !== "" && isFinite(+c[k]) ? +c[k] : a[ak] != null && isFinite(+a[ak]) ? +a[ak] : (d != null && (def = true), d));
    const P = { n: pick("neigung", "neigung", 1.4), niv: pick("niveau", "niveau", 0), rs: pick("raum_soll", "raum_soll", 21), rr: pick("raum_red", "raum_red", null) };
    P.def = def; return P;
  }
  async _load() {
    this._busy = true;
    const c = this._c, end = Date.now(), start = end - Math.max(1, +c.tage || 14) * 864e5;
    try {
      const r = await historie(this._hass, [c.soll, c.aussen], start, end);
      this._pts = this._fenster(r[c.soll] || [], r[c.aussen] || [], start, end);
      this._err = null; this._stand = end;
    } catch (e) { this._err = e.message || String(e); }
    this._at = Date.now(); this._busy = false;
    if (!this._gone) this._render();
  }
  _fenster(soll, aus, start, end) {
    const Wm = Math.max(5, +this._c.fenster_min || 30) * 60e3;
    const seg = (arr) => arr.map((p, i) => ({ t: Math.max(start, p.t), v: p.v, e: i + 1 < arr.length ? Math.max(start, arr[i + 1].t) : end }));
    const B = new Map();
    for (const p of seg(soll)) {
      if (p.v == null || p.v < 15 || p.v > 95 || p.e <= p.t) continue;
      for (let k = Math.floor(p.t / Wm); k * Wm < p.e; k++) {
        const b = B.get(k) || { k, max: -Infinity };
        if (p.v > b.max) b.max = p.v;
        B.set(k, b);
      }
    }
    const A = seg(aus), out = [];
    let j = 0;
    for (const b of [...B.values()].sort((x, y) => x.k - y.k)) {
      const tm = (b.k + 0.5) * Wm;
      while (j + 1 < A.length && A[j + 1].t <= tm) j++;
      const a = A[j];
      if (!a || a.t > tm || a.v == null) continue;
      out.push({ t: tm, at: a.v, v: b.max });
    }
    return out;
  }
  _render() {
    if (!this._hass) return;
    const box = this.box;
    try { box.innerHTML = this._html(); } catch (e) { box.innerHTML = `<div class="err">Fehler: ${esc(e.message || e)}</div>`; }
  }
  _html() {
    W = this._b = this._bildBreite();
    const c = this._c, P = this._par();
    if (this._err && !this._pts) return `<div class="err">Historie nicht lesbar: ${esc(this._err)}</div>`;
    if (!this._pts) return `<div class="sub">Lade Historie…</div>`;
    const gut = +c.wp_gut, grenz = +c.wp_grenz, NA = +c.norm_aussen;
    const norm = [], red = [], sonst = [];
    for (const p of this._pts) {
      const tn = kurve(p.at, P.n, P.niv, P.rs), tr = P.rr != null ? kurve(p.at, P.n, P.niv, P.rr) : null;
      if (p.v > tn + 8 || p.v < (tr != null ? tr : tn) - 8) sonst.push(p);
      else if (tr == null || Math.abs(p.v - tn) <= Math.abs(p.v - tr)) norm.push(p);
      else red.push(p);
    }
    let fit = null;
    if (norm.length >= 12) {
      const xs = norm.map((p) => p.at), ys = norm.map((p) => p.v);
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
      let sxx = 0, sxy = 0;
      xs.forEach((x, i) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (ys[i] - my); });
      const xmin = Math.min(...xs), xmax = Math.max(...xs);
      if (xmax - xmin >= 3 && sxx > 0) { const b = sxy / sxx, a = my - b * mx; fit = { xmin, xmax, f: (x) => a + b * x }; }
    }
    const vForm = kurve(NA, P.n, P.niv, P.rs), vFit = fit ? fit.f(NA) : null;
    const nZiel = neigungFuer(gut, NA, P.niv, P.rs);
    const vRef = vFit != null ? vFit : vForm;
    const zone = vRef <= gut ? ["good", "mdi:check-circle", `Bei ${NA} °C reicht voraussichtlich ein Vorlauf um ${fmt(vRef, 0)} °C – für eine Wärmepumpe gut geeignet.`]
      : vRef <= grenz ? ["warn", "mdi:alert-circle-outline", `Bei ${NA} °C braucht das Haus voraussichtlich ~${fmt(vRef, 0)} °C Vorlauf – mit Wärmepumpe machbar, an Frosttagen weniger sparsam.`]
      : ["bad", "mdi:alert", `Bei ${NA} °C braucht das Haus voraussichtlich ~${fmt(vRef, 0)} °C Vorlauf – für eine Wärmepumpe kritisch (Heizkörper/Dämmung prüfen).`];

    const now = Date.now(), span = Math.max(1, +c.tage) * 864e5;
    const op = (p) => (0.25 + 0.7 * Math.max(0, 1 - (now - p.t) / span)).toFixed(2);
    const band = (y0, y1, col) => `<rect x="${ML}" y="${sy(y1)}" width="${W - ML - MR}" height="${sy(y0) - sy(y1)}" fill="${col}"/>`;
    let g = band(Y0, gut, "rgba(27,122,27,0.10)") + band(gut, grenz, "rgba(255,166,0,0.15)") + band(grenz, Y1, "rgba(198,40,40,0.10)");
    g += `<text x="${W - MR - 4}" y="${sy(gut) + 12}" text-anchor="end" class="zl good">WP gut ≤ ${gut} °C</text>`;
    g += `<text x="${W - MR - 4}" y="${sy(grenz) + 12}" text-anchor="end" class="zl warn">WP machbar ≤ ${grenz} °C</text>`;
    g += `<text x="${W - MR - 4}" y="${sy(Y1) + 12}" text-anchor="end" class="zl bad">WP kritisch</text>`;
    for (let x = X0; x <= X1; x += 5) g += `<line x1="${sx(x)}" y1="${MT}" x2="${sx(x)}" y2="${H - MB}" class="gl"/><text x="${sx(x)}" y="${H - MB + 14}" class="ax" text-anchor="middle">${x}</text>`;
    for (let y = 20; y <= Y1; y += 10) g += `<line x1="${ML}" y1="${sy(y)}" x2="${W - MR}" y2="${sy(y)}" class="gl"/><text x="${ML - 5}" y="${sy(y) + 4}" class="ax" text-anchor="end">${y}</text>`;
    g += `<text x="${(ML + W - MR) / 2}" y="${H - 3}" class="ax" text-anchor="middle">Außentemperatur °C</text>`;
    g += `<text x="${ML + 4}" y="${MT + 11}" class="ax">Kessel-Soll / Vorlauf °C</text>`;
    const path = (f) => { let d = ""; for (let x = X0; x <= X1 + 0.01; x += 0.5) d += (d ? "L" : "M") + sx(x).toFixed(1) + "," + sy(f(x)).toFixed(1); return d; };
    if (P.rr != null) g += `<path d="${path((x) => kurve(x, P.n, P.niv, P.rr))}" class="kr"/>`;
    g += `<path d="${path((x) => kurve(x, P.n, P.niv, P.rs))}" class="kn"/>`;
    const dot = (p, cls) => `<circle cx="${sx(p.at).toFixed(1)}" cy="${sy(p.v).toFixed(1)}" r="2.6" class="${cls}"${cls === "px" ? "" : ` fill-opacity="${op(p)}"`}/>`;
    g += red.map((p) => dot(p, "pr")).join("") + sonst.map((p) => dot(p, "px")).join("") + norm.map((p) => dot(p, "pn")).join("");
    if (fit) g += `<line x1="${sx(NA)}" y1="${sy(fit.f(NA))}" x2="${sx(fit.xmax)}" y2="${sy(fit.f(fit.xmax))}" class="fit"/>`;
    g += `<line x1="${sx(NA)}" y1="${MT}" x2="${sx(NA)}" y2="${H - MB}" class="nm"/>`;
    g += `<circle cx="${sx(NA)}" cy="${sy(vForm)}" r="4.5" fill="none" style="stroke:var(--ea-akzent,#000080)" stroke-width="2"/>`;
    if (vFit != null) g += `<circle cx="${sx(NA)}" cy="${sy(vFit)}" r="4.5" fill="#d84315"/>`;
    g += `<text x="${sx(NA) + 7}" y="${sy(vRef) - 7}" class="ax" style="font-weight:700;fill:var(--ea-schrift)">${fmt(vRef, 0)} °C</text>`;
    const atNow = num(this._hass, c.aussen);
    if (atNow != null) g += `<line x1="${sx(atNow)}" y1="${H - MB - 6}" x2="${sx(atNow)}" y2="${H - MB}" class="jetzt"/><text x="${sx(atNow)}" y="${H - MB - 9}" class="ax" text-anchor="middle" style="fill:#1e88e5">jetzt</text>`;

    const allX = this._pts.map((p) => p.at);
    const rng = allX.length ? `${fmt(Math.min(...allX), 1)} … ${fmt(Math.max(...allX), 1)} °C` : "–";
    const sw = (svg) => `<svg width="22" height="10" viewBox="0 0 22 10" style="width:22px;height:10px;display:inline">${svg}</svg>`;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}</svg>
      <div class="facts">
        <div class="f"><span class="k">bei ${NA} °C laut Einstellung</span><b>${fmt(vForm, 0)} °C</b></div>
        <div class="f"><span class="k">bei ${NA} °C aus Messpunkten</span><b>${vFit != null ? fmt(vFit, 0) + " °C" : "noch zu wenig"}</b></div>
        <div class="f"><span class="k">für ≤ ${gut} °C bei ${NA} °C nötig</span><b>Neigung ≈ ${fmt(nZiel, 1)}</b></div>
      </div>
      <div class="verdict ${zone[0]}"><ha-icon icon="${zone[1]}"></ha-icon><div>${zone[2]}${vFit == null ? " (Hochrechnung aus der Einstellung – Messpunkte reichen noch nicht)" : ""}${vFit == null && P.def ? " Einstellung der Therme gerade nicht lesbar – Standardwerte angenommen." : ""}</div></div>
      <div class="legend">
        <span>${sw('<circle cx="11" cy="5" r="3.5" fill="#ff7043"/>')}Normalbetrieb (${norm.length})</span>
        <span>${sw('<circle cx="11" cy="5" r="3.5" fill="#616161"/>')}Absenkung (${red.length})</span>
        <span>${sw('<circle cx="11" cy="5" r="3.2" fill="none" stroke="#9e9e9e"/>')}Sonderfälle (${sonst.length})</span>
        <span>${sw('<line x1="0" y1="5" x2="22" y2="5" style="stroke:var(--ea-akzent,#000080)" stroke-width="2"/>')}Kurve Neigung ${fmt(P.n, 1)} · Niveau ${fmt(P.niv, 0)} · ${fmt(P.rs, 0)} °C${P.def ? ' <b class="warn">(Standardwerte – Rohdaten fehlen)</b>' : ""}</span>
        ${P.rr != null ? `<span>${sw('<line x1="0" y1="5" x2="22" y2="5" style="stroke:var(--ea-akzent,#000080)" stroke-width="2" stroke-dasharray="5 3" opacity=".5"/>')}Absenkung ${fmt(P.rr, 0)} °C</span>` : ""}
        ${fit ? `<span>${sw('<line x1="0" y1="5" x2="22" y2="5" stroke="#d84315" stroke-width="2" stroke-dasharray="5 3"/>')}Trend aus Messpunkten</span>` : ""}
      </div>
      <div class="sub">Letzte ${fmt(+c.tage, 0)} Tage · Außen gemessen ${rng} · je ${fmt(+c.fenster_min, 0)} min zählt der höchste Kessel-Soll (Takten, Warmwasser, Anfahren gefiltert) · Punkte verblassen mit dem Alter${this._err ? " · letzte Aktualisierung fehlgeschlagen" : ""} · Stand ${hhmm(this._stand)}</div>`;
  }
}

const { f, NUM, TXT, ENT } = REG.util.feld, N = (n, l, min, max, step) => f(n, l, NUM(min, max, step)), E = (n, l) => f(n, l, { entity: { domain: "sensor" } }), EA = (n, l) => f(n, l, ENT);
REG.melde("heiz-kurve", HeizKurve, {
  label: "Heizung: Heizkurve & WP-Check", group: "Heizung", groupIcon: "mdi:radiator",
  fields: [E("soll", "Kessel-Soll (Vorlauf-Soll)"), E("aussen", "Außentemperatur"), E("roh", "Rohdaten (Attribute neigung, niveau, raum_soll, raum_red)"),
    N("tage", "Zeitraum in Tagen", 1, 120, 1), N("fenster_min", "Zeitfenster je Punkt (min)", 10, 120, 5),
    N("norm_aussen", "Norm-Außentemperatur °C", -20, 0, 1), N("wp_gut", "WP gut bis … °C Vorlauf", 40, 65, 1), N("wp_grenz", "WP machbar bis … °C Vorlauf", 50, 75, 1),
    N("neigung", "Neigung überschreiben (leer = aus Rohdaten)", 0.2, 3.5, 0.1), N("niveau", "Niveau überschreiben (leer = aus Rohdaten)", -13, 40, 1)],
}, { req: ["soll", "aussen"] });
/* ---------- heiz-schema ---------- */
const SDEF = { vorlauf: "", ruecklauf: "", spreizung: "",
  warmwasser: "", zirkulation: "", kaltwasser: "",
  speicher: "", speicher_soll: "", kessel: "",
  leistung: "", aussen: "", brenner: "",
  pumpe: "", ventil: "", zirk_pumpe: "", zapfung: "", gas: "", innen: "",
  roh: "", verbindung: "" };
const tcol = (t) => { if (t == null || !isFinite(t)) return "#9e9e9e"; const x = Math.min(1, Math.max(0, (t - 10) / 55));
  return `hsl(${(210 - 210 * x).toFixed(0)},78%,${(50 - 6 * x).toFixed(0)}%)`; };
const SSTYLE = `
  :host { display:block; }
  .box { color:var(--ea-schrift); font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); }
  svg { width:100%; height:auto; display:block; }
  text { font-variant-numeric: tabular-nums; }
  .dev { fill:rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) + 0.18)); stroke:var(--ea-schrift); stroke-opacity:.25; stroke-width:1.5; }
  .tank, .rad { stroke:rgba(0,0,0,0.35); stroke-width:1.5; }
  .fin { stroke:rgba(0,0,0,0.16); stroke-width:7; stroke-linecap:round; }
  .badge { fill:rgba(var(--ea-krgb,255,255,255),0.55); stroke:var(--ea-schrift); stroke-opacity:.15; }
  .pipe { fill:none; stroke:#9e9e9e; stroke-width:9; stroke-linecap:round; stroke-linejoin:round; transition: stroke 1.5s; }
  .pipe.thin { stroke-width:6; }
  .pipe.na { stroke:#bdbdbd !important; stroke-dasharray:6 7; }
  .fl { fill:none; stroke:rgba(255,255,255,0.9); stroke-width:3; stroke-linecap:round; stroke-dasharray:2 16; opacity:0; }
  .fl.on { opacity:1; animation: mv 1.1s linear infinite; }
  @keyframes mv { to { stroke-dashoffset:-18; } }
  .flame { fill:#bdbdbd; }
  .flame.on { fill:#ff7043; animation: fz 0.9s ease-in-out infinite alternate; transform-origin: 12.6px 34px; }
  @keyframes fz { to { transform: scale(1.08, 0.9); } }
  .pmp circle { fill:#fff; stroke:rgba(0,0,0,0.5); stroke-width:1.5; }
  .pmp path { fill:#9e9e9e; } .pmp.on path { fill:#1b7a1b; }
  #pmpZ circle, #pmpH circle { stroke-width:3; transition: stroke 1s; }
  #pmpZ.st-on circle, #pmpH.st-on circle { stroke:#1b7a1b; } #pmpZ.st-off circle, #pmpH.st-off circle { stroke:#c62828; }
  .head { fill:#607d8b; }
  .drop { stroke:#42a5f5; stroke-width:2.5; stroke-linecap:round; opacity:0; }
  .drop.on { animation: dr 0.8s linear infinite; }
  .drop.d2 { animation-delay:.27s; } .drop.d3 { animation-delay:.54s; }
  @keyframes dr { 0% { transform:translateY(-6px); opacity:0; } 30% { opacity:1; } 100% { transform:translateY(12px); opacity:0; } }
  .smc { fill:#bdbdbd; stroke:rgba(0,0,0,0.4); stroke-width:1; transition: fill 1s; } .sme { fill:#000; }
  .smm { fill:none; stroke:#000; stroke-width:2; stroke-linecap:round; }
  .gasbox { fill:rgba(255,213,79,0.30); stroke:rgba(0,0,0,0.3); stroke-width:1.5; }
  .disp { fill:#263238; }
  .dtxt { font-size:16px; font-weight:700; fill:#fff; font-family: monospace; letter-spacing:1px; }
  .wh { fill:#fff; stroke:rgba(0,0,0,0.45); stroke-width:1.5; } .sp { stroke:rgba(0,0,0,0.55); stroke-width:3; stroke-linecap:round; } .hub { fill:#616161; }
  .wheel { transform-origin: 0 0; }
  .wheel.on { animation: rot 2s linear infinite; }
  @keyframes rot { to { transform: rotate(360deg); } }
  .gp { fill:none; stroke:#bdbdbd; stroke-width:6; stroke-linecap:round; stroke-linejoin:round; transition: stroke 1s; } .gp.on { stroke:#fbc02d; }
  .pc { fill:#e0e0e0; stroke:rgba(0,0,0,0.3); stroke-width:1; transition: fill 1s; }
  .pi { stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; }
  .dvl { stroke:rgba(0,0,0,0.15); stroke-width:1; }
  .pl { font-size:11px; fill:var(--ea-schrift); fill-opacity:.7; }
  @media (prefers-reduced-motion: reduce) { .fl.on, .flame.on, .drop.on, .wheel.on { animation:none; } .drop.on { opacity:1; } }
  .t { font-size:17px; fill:var(--ea-schrift); } .tb { font-weight:700; } .ts { font-size:14px; fill:var(--ea-schrift); fill-opacity:.65; } .big { font-size:26px; font-weight:700; fill:var(--ea-schrift); }
  .sub { font-size:12px; opacity:.65; text-align:center; margin-top:6px; }
  .chips { display:flex; flex-wrap:wrap; justify-content:center; gap:4px 14px; font-size:13px; margin-top:8px; font-variant-numeric: tabular-nums; }
`;
const FIN = [490, 510, 530, 550, 570, 590].map((x) => `<line x1="${x}" y1="54" x2="${x}" y2="151" class="fin"/>`).join("");
const SSVG = `<svg viewBox="-122 0 762 360" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="gT" x1="0" y1="0" x2="0" y2="1"><stop id="gT1" offset="0" stop-color="#9e9e9e"/><stop id="gT2" offset="1" stop-color="#9e9e9e"/></linearGradient>
    <linearGradient id="gR" x1="0" y1="0" x2="0" y2="1"><stop id="gR1" offset="0" stop-color="#9e9e9e"/><stop id="gR2" offset="1" stop-color="#9e9e9e"/></linearGradient>
  </defs>
  <g id="links"><g id="gasG"><rect x="-112" y="22" width="116" height="148" rx="10" class="gasbox"/>
  <text x="-54" y="42" text-anchor="middle" class="ts">Gasuhr m³</text>
  <rect x="-106" y="50" width="104" height="28" rx="4" class="disp"/>
  <text id="gzT" x="-54" y="70" text-anchor="middle" class="dtxt">–</text>
  <g transform="translate(-54,111)"><g id="gw" class="wheel"><circle r="17" class="wh"/><path d="M-13,0 H13 M0,-13 V13" class="sp"/><circle r="3" class="hub"/></g></g>
  <text id="ghT" x="-54" y="156" text-anchor="middle" class="ts tb" style="fill:var(--ea-schrift);fill-opacity:1">–</text></g>
  <g id="iaG"><rect x="-112" y="184" width="116" height="122" rx="10" class="dev"/>
  <text x="-54" y="204" text-anchor="middle" class="ts">Innen / Außen</text>
  <text id="inT" x="-54" y="242" text-anchor="middle" class="ts tb" style="fill:var(--ea-schrift);fill-opacity:1">–</text>
  <text id="auT" x="-54" y="276" text-anchor="middle" class="ts tb" style="fill:var(--ea-schrift);fill-opacity:1">–</text></g>
  <g id="prG"><rect x="-112" y="314" width="116" height="40" rx="10" class="dev"/>
  <line x1="-54" y1="320" x2="-54" y2="348" class="dvl"/>
  <g id="hzG"><g transform="translate(-83,328)"><title id="hzTi">–</title><circle r="9" id="hzC" class="pc"/><path id="hzI" class="pi" d=""/></g>
  <text x="-83" y="349" text-anchor="middle" class="pl">Heizung</text></g>
  <g id="wwG"><g transform="translate(-25,328)"><title id="wwTi">–</title><circle r="9" id="wwC" class="pc"/><path id="wwI" class="pi" d=""/></g>
  <text x="-25" y="349" text-anchor="middle" class="pl">Wasser</text></g></g></g>
  <rect x="20" y="16" width="170" height="290" rx="14" class="dev"/>
  <text x="105" y="40" text-anchor="middle" class="t tb">Therme</text>
  <g id="smG" transform="translate(168,34)"><title id="smTi">–</title><circle r="11" id="smC" class="smc"/><circle cx="-4" cy="-3" r="1.6" class="sme"/><circle cx="4" cy="-3" r="1.6" class="sme"/><path id="smM" class="smm" d="M-6,5 H6"/></g>
  <path id="gpB" class="gp" d="M4,111 H46 V90"/><path id="gpF" class="fl" d="M4,111 H46 V90"/>
  <g transform="translate(34,52)"><path id="flame" class="flame" d="M14 0 C18 8 26 12 24 22 C23 30 16 34 12 34 C5 34 0 28 1 21 C2 15 7 12 8 6 C11 10 12 14 11 18 C15 14 15 6 14 0 Z"/></g>
  <text id="brT" x="66" y="68" class="ts">–</text>
  <text id="keT" x="66" y="88" class="ts">–</text>
  <text id="veT" x="105" y="120" text-anchor="middle" class="ts">–</text>
  <path id="ldB" class="pipe thin" d="M105,130 V158"/><path id="ldF" class="fl" d="M105,130 V158"/>
  <rect x="45" y="160" width="120" height="128" rx="18" fill="url(#gT)" fill-opacity="0.55" class="tank"/>
  <text x="105" y="186" text-anchor="middle" class="ts">Speicher</text>
  <text id="spT" x="105" y="224" text-anchor="middle" class="big">–</text>
  <text id="ssT" x="105" y="250" text-anchor="middle" class="ts"></text>
  <path id="vlB" class="pipe" d="M190,60 H470"/><path id="vlF" class="fl" d="M190,60 H470"/>
  <path id="rlB" class="pipe" d="M470,150 H190"/><path id="rlF" class="fl" d="M470,150 H190"/>
  <g id="pmpH" class="pmp" transform="translate(236,150)"><circle r="12"/><path d="M-5,0 L4,-6 L4,6 Z"/></g>
  <rect x="470" y="40" width="140" height="125" rx="10" fill="url(#gR)" fill-opacity="0.5" class="rad"/>${FIN}
  <text x="540" y="186" text-anchor="middle" class="ts">Heizkörper</text>
  <text id="vlT" x="330" y="46" text-anchor="middle" class="t tb">–</text>
  <text id="rlT" x="330" y="178" text-anchor="middle" class="t tb">–</text>
  <rect id="spzR" x="275" y="84" width="110" height="38" rx="19" class="badge"/>
  <text id="spzT" x="330" y="109" text-anchor="middle" class="t tb">–</text>
  <text id="spzL" x="330" y="138" text-anchor="middle" class="ts">Spreizung</text>
  <path id="wwB" class="pipe" d="M165,212 H520"/><path id="wwF" class="fl" d="M165,212 H520"/>
  <path id="shB" class="pipe thin" d="M520,212 H566 V218"/><path id="shF" class="fl" d="M520,212 H566 V218"/>
  <path class="head" d="M548,218 h36 l-6,10 h-24 z"/>
  <line class="drop" x1="557" y1="236" x2="555" y2="244"/><line class="drop d2" x1="566" y1="236" x2="566" y2="244"/><line class="drop d3" x1="575" y1="236" x2="577" y2="244"/>
  <text x="566" y="282" text-anchor="middle" class="ts">Dusche / Bad</text>
  <path id="zkB" class="pipe thin" d="M520,218 V268 H165"/><path id="zkF" class="fl" d="M520,218 V268 H165"/>
  <g id="pmpZ" class="pmp" transform="translate(345,268)"><circle r="11"/><path d="M-5,0 L4,-6 L4,6 Z"/></g>
  <text id="wwT" x="340" y="244" text-anchor="middle" class="t tb">–</text>
  <text id="zkT" x="345" y="298" text-anchor="middle" class="t">–</text>
  <path id="kwB" class="pipe" d="M612,324 H105 V288"/><path id="kwF" class="fl" d="M612,324 H105 V288"/>
  <text id="kwT" x="360" y="346" text-anchor="middle" class="t tb">–</text>
  <text x="612" y="314" text-anchor="end" class="ts">Hausanschluss</text>
</svg>`;

const progAn = (txt, d) => {
  const m = [...String(txt || "").matchAll(/(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/g)];
  if (!m.length) return null;
  const now = d.getHours() * 60 + d.getMinutes();
  const w = m.map((x) => [+x[1] * 60 + +x[2], +x[3] * 60 + +x[4]]);
  const inW = ([a, b]) => (a <= b ? now >= a && now < b : now >= a || now < b);
  const cur = w.find(inW);
  if (cur) return { on: true, next: uhr(cur[1]) };
  const st = w.map((x) => x[0]), later = st.filter((a) => a > now);
  return { on: false, next: uhr(later.length ? Math.min(...later) : Math.min(...st)) };
};
class HeizSchema extends Geruest {
  static get schwelle() { return 0; }
  constructor(c, el) {
    super();
    this._c = { ...SDEF, ...(c || {}) };
    this._rahmen(el, SSTYLE, `${SSVG}<div class="chips" id="chips" style="display:none"></div><div class="sub" id="sub"></div>`, "box");
    this._kw = [];
    this._hide();
  }
  /* v1.14: leeres optionales Feld -> Element ausblenden; gesetzt, aber ohne Daten -> bleibt mit "–" */
  _hide() {
    const c = this._c, h = (k) => has(c[k]), off = (ids, on) => { for (const id of ids) { const e = this.$(id); if (e) e.style.display = on ? "" : "none"; } };
    off(["vlT"], h("vorlauf")); off(["rlT"], h("ruecklauf"));
    off(["spzR", "spzT", "spzL"], h("spreizung") || (h("vorlauf") && h("ruecklauf")));
    off(["wwT"], h("warmwasser")); off(["zkT"], h("zirkulation")); off(["zkB", "zkF", "pmpZ"], h("zirkulation") || h("zirk_pumpe"));
    off(["kwT"], h("kaltwasser")); off(["spT"], h("speicher")); off(["ssT"], h("speicher_soll")); off(["keT"], h("kessel"));
    off(["flame", "brT"], h("brenner")); off(["pmpH"], h("pumpe")); off(["veT"], h("ventil")); off(["gasG"], h("gas"));
    off(["inT"], h("innen")); off(["auT"], h("aussen")); off(["iaG"], h("innen") || h("aussen")); off(["smG"], h("roh"));
    const ph = h("roh") || has(c.prog_heiz), pw = h("roh") || has(c.prog_ww);
    off(["hzG"], ph); off(["wwG"], pw); off(["prG"], ph || pw);
  }
  /* v1.3.5: schmale Karte – linke Spalte (Gasuhr, Innen/Aussen, Zeitprogramme) als Text unter dem Bild, das Schema wird um ein Viertel groesser */
  _neueBreite() {
    const b = this.el.clientWidth, n = b > 0 && b < 480; if (n === this._n) return;
    this._n = n; this.shadowRoot.querySelector("svg").setAttribute("viewBox", n ? "14 8 610 348" : "-122 0 762 360");
    this.$("links").style.display = n ? "none" : ""; this.$("chips").style.display = n ? "" : "none";
  }
  _num(id) { return num(this._hass, id); }
  _on(id) { const s = id && this._hass.states[id]; return !!s && s.state === "on"; }
  set hass(h) {
    this._hass = h;
    this._gasStart();
    const c = this._c, keys = Object.keys(SDEF).map((k) => c[k]).filter(Boolean);
    const now = Date.now(), kw = this._num(c.kaltwasser);
    if (kw != null && (!this._kw.length || this._kw[this._kw.length - 1].v !== kw)) this._kw.push({ t: now, v: kw });
    this._kw = this._kw.filter((p) => now - p.t < 300e3);
    const sig = keys.map((i) => (h.states[i] ? h.states[i].state : "x")).join("|") + "|" + Math.floor(now / 60e3);
    if (sig === this._sig) return;
    this._sig = sig;
    try { this._upd(); } catch (e) { const s = this.$("sub"); if (s) s.textContent = "Fehler: " + (e.message || e); }
  }
  async _gasStart() {
    const c = this._c;
    if (!c.gas || this._gBusy || !this._hass) return;
    const d = new Date(); d.setHours(0, 0, 0, 0); const day = d.getTime();
    if (this._g0 && this._g0.day === day) return;
    if (this._gErrAt && Date.now() - this._gErrAt < 60e3) return;   /* nach Fehler kurz warten statt Tagessperre */
    this._gBusy = true;
    let v = null;
    try {
      const p = (await historie(this._hass, [c.gas], day, day + 60e3))[c.gas].find((x) => x.v != null); if (p) v = p.v;
    } catch (e) { this._gErrAt = Date.now(); this._gBusy = false; return; }
    this._gErrAt = 0;
    this._g0 = { day, v };
    this._gBusy = false;
    try { this._upd(); } catch (e) { /* naechstes Update */ }
  }
  _set(id, txt) { const e = this.$(id); if (e && e.textContent !== txt) e.textContent = txt; }
  _pipe(k, t, flow, key) {
    const b = this.$(k + "B"), f = this.$(k + "F"), hv = !key || has(this._c[key]);
    if (b) { b.style.stroke = hv ? tcol(t) : "#9e9e9e"; b.classList.toggle("na", hv && t == null); }
    if (f) f.classList.toggle("on", !!flow && (t != null || !hv));
  }
  _sym(k, p, tOn, tOff, prog) {
    const cc = this.$(k + "C"), ic = this.$(k + "I");
    if (!cc || !ic) return;
    if (!p) { cc.style.fill = "#e0e0e0"; ic.setAttribute("d", "M-4,0 H4"); ic.style.fill = "none"; ic.style.stroke = "#757575"; this._set(k + "Ti", "Zeitprogramm nicht lesbar"); return; }
    if (p.on) { cc.style.fill = "#66bb6a"; ic.setAttribute("d", "M-3,-5 L5,0 L-3,5 Z"); ic.style.fill = "#fff"; ic.style.stroke = "none"; }
    else { cc.style.fill = "rgba(255,255,255,0.75)"; ic.setAttribute("d", "M-3.5,-3.5 L3.5,3.5 M3.5,-3.5 L-3.5,3.5"); ic.style.fill = "none"; ic.style.stroke = "#c62828"; }
    this._set(k + "Ti", `${p.on ? tOn : tOff} bis ${p.next} (Programm: ${prog})`);
  }
  _upd() {
    const c = this._c, n = (k) => this._num(c[k]);
    const vl = n("vorlauf"), rl = n("ruecklauf"), ww = n("warmwasser"), zk = n("zirkulation"), kw = n("kaltwasser");
    const sp = n("speicher"), ss = n("speicher_soll"), ke = n("kessel"), le = n("leistung"), au = n("aussen");
    let spz = n("spreizung"); if (spz == null && vl != null && rl != null) spz = vl - rl;
    const vs = st(this._hass, c.ventil), vtxt = fehlt(vs) ? null : vs.state;
    const wwMode = !!vtxt && /warm/i.test(vtxt);
    const brenner = this._on(c.brenner), pumpe = this._on(c.pumpe);
    const brS = c.brenner && this._hass.states[c.brenner], brOk = !!brS && ["on", "off"].includes(brS.state);
    const vUnk = has(c.ventil) && !vtxt;   /* Ventil gesetzt, aber ohne Zustand: Richtung nicht raten */
    const heizFlow = pumpe && !wwMode && !vUnk, ladung = wwMode && pumpe;
    const phS = c.pumpe && this._hass.states[c.pumpe], phOk = !!phS && ["on", "off"].includes(phS.state);
    const zpS = c.zirk_pumpe && this._hass.states[c.zirk_pumpe], zpOk = !!zpS && ["on", "off"].includes(zpS.state);
    const zirkEst = !c.zirk_pumpe, zirkFlow = c.zirk_pumpe ? zpOk && zpS.state === "on" : zk != null && zk >= 30;
    const rec = this._kw.filter((p) => Date.now() - p.t < 180e3);
    const zsS = c.zapfung && this._hass.states[c.zapfung], zsOk = !!zsS && ["on", "off"].includes(zsS.state);
    const zapfen = zsOk ? zsS.state === "on" : kw != null && rec.length > 1 && Math.max(...rec.map((p) => p.v)) - kw >= 0.4;
    const T = (v) => (v == null ? "– °C" : fmt(v, 1) + " °C");
    this._pipe("vl", vl, heizFlow, "vorlauf"); this._pipe("rl", rl, heizFlow, "ruecklauf");
    this._pipe("ww", ww, zapfen || zirkFlow, "warmwasser"); this._pipe("sh", ww, zapfen, "warmwasser");
    this._pipe("zk", zk, zirkFlow, "zirkulation"); this._pipe("kw", kw, zapfen, "kaltwasser");
    const ld = this.$("ldB"); if (ld) ld.style.stroke = tcol(ke);
    this.$("ldF").classList.toggle("on", ladung);
    this.$("gT1").setAttribute("stop-color", tcol(sp)); this.$("gT2").setAttribute("stop-color", tcol(kw != null ? kw : sp));
    this.$("gR1").setAttribute("stop-color", tcol(vl)); this.$("gR2").setAttribute("stop-color", tcol(rl));
    this.$("flame").classList.toggle("on", brenner);
    const ph = this.$("pmpH"); ph.classList.toggle("on", heizFlow);
    ph.classList.toggle("st-on", phOk && pumpe); ph.classList.toggle("st-off", phOk && !pumpe);
    const pz = this.$("pmpZ"); pz.classList.toggle("on", zirkFlow);
    pz.classList.toggle("st-on", zpOk && zirkFlow); pz.classList.toggle("st-off", zpOk && !zirkFlow);
    this.shadowRoot.querySelectorAll(".drop").forEach((d) => d.classList.toggle("on", zapfen));
    this._set("brT", brenner ? `Brenner ${le != null ? fmt(le, 0) + " %" : "an"}` : brOk ? "Brenner aus" : "Brenner –");
    this._set("keT", `Kessel ${T(ke)}`);
    this._set("veT", vtxt ? (wwMode ? "Ventil → Speicher" : "Ventil → Heizkreis") : "Ventil –");
    this._set("spT", T(sp)); this._set("ssT", ss != null ? `Soll ${fmt(ss, 0)} °C` : "Soll – °C");
    this._set("vlT", `Vorlauf ${T(vl)}`); this._set("rlT", `Rücklauf ${T(rl)}`);
    this._set("spzT", spz != null ? `Δ ${fmt(spz, 1)} K` : "Δ –");
    this._set("wwT", `Warmwasser ${T(ww)}`); this._set("zkT", `Zirkulation ${T(zk)}`); this._set("kwT", `Kaltwasser ${T(kw)}`);
    const gz = n("gas"), g0 = this._g0 ? this._g0.v : null, gh = gz != null && g0 != null && gz - g0 > -0.05 ? Math.max(0, gz - g0) : null;   /* v1.4.0: Zaehler zurueckgesprungen: "–" statt 0 */
    this._set("gzT", gz != null ? fmt(gz, 2) : "–");
    this._set("ghT", gh != null ? `heute ${fmt(gh, 2)} m³` : "heute –");
    const rs = c.roh && this._hass.states[c.roh], stc = rs && rs.attributes ? rs.attributes.stoerung : undefined;
    const vb = c.verbindung && this._hass.states[c.verbindung];
    const offl = (vb && vb.state === "off") || fehlt(rs);
    if (stc != null && stc !== "") { this._lastMood = Number(stc) === 0 ? "h" : "s"; this._lastStc = stc; }
    const mood = this._lastMood || "n";
    this.$("smC").style.fill = { h: "#66bb6a", s: "#ef5350", n: "#bdbdbd" }[mood];
    this.$("smM").setAttribute("d", { h: "M-6,3 Q0,9 6,3", s: "M-6,7 Q0,1 6,7", n: "M-6,5 H6" }[mood]);
    this._set("smTi", (mood === "h" ? "Therme: keine Störung" : mood === "s" ? `Therme: Störung ${this._lastStc}` : "Therme: noch keine Daten (Optolink?)")
      + (offl && mood !== "n" ? " · letzter Stand, Optolink gerade getrennt" : ""));
    const ti = n("innen");
    this._set("inT", `Innen ${T(ti)}`); this._set("auT", `Außen ${T(au)}`);
    const pa = (rs && rs.attributes) || {}, jetzt = new Date();
    const phz = c.prog_heiz || pa.prog_hz, pww = c.prog_ww || pa.prog_ww;
    { const pr = (n, p, aus) => (p ? `${n} <b>${p.on ? "an" : aus}</b> bis ${p.next}` : `${n} –`);
      const t = [has(c.gas) ? `Gas <b>${gz != null ? fmt(gz, 2) : "–"} m³</b>` : "", has(c.gas) ? `heute <b>${gh != null ? fmt(gh, 2) : "–"} m³</b>` : "", has(c.innen) ? `Innen <b>${T(ti)}</b>` : "", has(c.aussen) ? `Außen <b>${T(au)}</b>` : "",
        has(c.roh) || has(c.prog_heiz) ? pr("Heizung", progAn(phz, jetzt), "abgesenkt") : "", has(c.roh) || has(c.prog_ww) ? pr("Warmwasser", progAn(pww, jetzt), "aus") : ""].filter(Boolean).map((x) => `<span>${x}</span>`).join("");
      if (t !== this._ct) { this._ct = t; this.$("chips").innerHTML = t; } }
    this._sym("hz", progAn(phz, jetzt), "Heizung: Normalbetrieb", `Heizung: Absenkung${pa.raum_red != null ? " (" + pa.raum_red + " °C)" : ""}`, phz);
    this._sym("ww", progAn(pww, jetzt), "Warmwasser: freigegeben", "Warmwasser: aus", pww);
    this.$("gpB").classList.toggle("on", brenner);
    this.$("gpF").classList.toggle("on", brenner);
    const gw = this.$("gw"); gw.classList.toggle("on", brenner);
    if (brenner) gw.style.animationDuration = (3.2 - 2.4 * Math.min(1, Math.max(0, (le != null ? le : 30) / 100))).toFixed(2) + "s";
    const lage = heizFlow ? "Heizkreis läuft" : ladung ? "Speicher wird geladen" : pumpe && vUnk ? "Pumpe läuft · Ventilstellung unbekannt" : brenner ? "Brenner an" : !phOk && has(c.pumpe) ? "Pumpenstatus unbekannt" : "Heizkreis steht";
    this._set("sub", [mood === "s" ? `Störung ${this._lastStc}` : null, lage, zapfen ? "Zapfung erkannt (Kaltwasser fällt)" : null,
      zirkEst && has(c.zirkulation) ? "Zirkulation aus Temperatur geschätzt" : null].filter(Boolean).join(" · "));
  }
}
REG.melde("heiz-schema", HeizSchema, {
  label: "Heizung: Anlagen-Schema (Heizkreis & Trinkwasser)", group: "Heizung", groupIcon: "mdi:radiator",
  fields: [E("vorlauf", "Vorlauf"), E("ruecklauf", "Rücklauf"), E("spreizung", "Spreizung (leer = Vorlauf − Rücklauf)"),
    E("warmwasser", "Warmwasser-Rohr"), E("zirkulation", "Zirkulation"), E("kaltwasser", "Kaltwasser"),
    E("speicher", "Speichertemperatur"), E("speicher_soll", "Speicher-Soll"), E("kessel", "Kesseltemperatur"),
    E("leistung", "Brennerleistung %"), E("aussen", "Außentemperatur"), EA("brenner", "Brenner (an/aus)"),
    EA("pumpe", "Heizkreispumpe (an/aus)"), EA("ventil", "Umschaltventil (Text)"),
    EA("zirk_pumpe", "Zirkulationspumpe (optional – leer = aus Temperatur geschätzt)"), EA("zapfung", "Warmwasser-Zapfung (an/aus, optional – leer = aus Kaltwasser-Abfall im Browser)"), E("gas", "Gaszähler (kumuliert, m³)"), E("innen", "Innentemperatur (Ø beheizte Räume)"),
    E("roh", "Rohdaten (Attribut stoerung, 0 = keine)"), EA("verbindung", "Optolink-Verbindung (an/aus)"),
    f("prog_heiz", "Heiz-Zeitprogramm überschreiben (leer = aus Rohdaten, z. B. 08:00-22:00)", TXT),
    f("prog_ww", "WW-Zeitprogramm überschreiben (leer = aus Rohdaten, z. B. 07:00-21:00)", TXT)],
}, { req: ["vorlauf", "ruecklauf"] });

});

/* ===== energie-atlas-klima ===== */
/* energie-atlas-klima – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, esc, isSet, st, num, historie, schnitt } = REG.util;
const { f } = REG.util.feld;
const fmtN = (v, d = 1) => REG.util.fmtN(v, d);
const ago = (ms) => { const m = Math.floor(ms / 60000); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 48 ? `${h} h` : `${Math.floor(h / 24)} T`; };
const psat = (t) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
const dewp = (t, rh) => { if (t == null || rh == null || rh <= 0) return null; const g = Math.log(rh / 100) + (17.62 * t) / (243.12 + t); return (243.12 * g) / (17.62 - g); };
const absH = (t, rh) => (t == null || rh == null ? null : (psat(t) * rh * 2.1674) / (273.15 + t));
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const ramp = (stops, v) => {
  if (v == null) return "#9e9e9e";
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (v - a) / (b - a), A = hex(ca), B = hex(cb);
    return "#" + A.map((x, j) => Math.round(x + (B[j] - x) * k).toString(16).padStart(2, "0")).join("");
  }
  return stops[stops.length - 1][1];
};
const IN = [[14, "#2f5fd0"], [17, "#4aa3e0"], [19, "#46b8b0"], [20.5, "#3fae5a"], [22.5, "#3fae5a"], [24, "#e3b02f"], [26, "#e0702a"], [28, "#c0392b"]];
const OUT = [[-10, "#5a3fd8"], [0, "#2f5fd0"], [8, "#4aa3e0"], [15, "#46b8b0"], [20, "#3fae5a"], [25, "#e3b02f"], [30, "#e0702a"], [35, "#c0392b"]];
const tCol = (v, out) => ramp(out ? OUT : IN, v);

const roomInfo = (h, r, fl, c) => {
  const sT = st(h, r.temp), t = num(h, r.temp), rh = num(h, r.hum), bat = r.bat ? num(h, r.bat) : null;
  const out = !!fl.outdoor;
  const tsOf = (o) => (o ? Date.parse(o.last_reported || o.last_updated) : NaN);
  const ref = Math.max(...[tsOf(sT), tsOf(st(h, r.hum))].filter((x) => !isNaN(x)), -1);
  const age = ref < 0 ? null : Date.now() - ref;
  const na = !sT || t == null;
  const stale = !na && age != null && age > (c.stale_h || 12) * 3600e3;
  const batLow = bat != null && bat < (c.bat_warn || 30);
  let hum = "ok";
  if (rh == null) hum = "na";
  else if (!out) hum = rh >= (c.hum_bad || 70) ? "bad" : rh >= (c.hum_warn || 60) ? "warn" : rh < (c.hum_dry || 35) ? "dry" : "ok";
  return { r, t, rh, bat, out, na, stale, batLow, age, hum, dp: dewp(t, rh), ah: absH(t, rh), col: tCol(t, out) };
};
const HUMTXT = { ok: "ok", warn: "erhöht", bad: "Schimmel!", dry: "trocken", na: "–" };
const HC = { ok: "#2e9d3a", warn: "#e0a000", bad: "#c0392b", dry: "#e07000", na: "#9e9e9e" };

const R = (name, icon) => ({ name, icon, temp: "", hum: "", bat: "" });
const FLOORS = [
  { name: "Obergeschoss", short: "OG", icon: "mdi:home-floor-1", rooms: [
    R("Kinderzimmer", "mdi:bed-single"), R("Arbeitszimmer", "mdi:desktop-tower-monitor"), R("Umkleide", "mdi:hanger"),
    R("Schlafzimmer", "mdi:bed-king"), R("Flur Oben", "mdi:stairs")] },
  { name: "Erdgeschoss", short: "EG", icon: "mdi:home-floor-0", rooms: [
    R("Küche", "mdi:silverware-fork-knife"), R("Wohnzimmer", "mdi:sofa"), R("HWR", "mdi:washing-machine"),
    R("Flur", "mdi:door-open"), R("Aquarium", "mdi:fishbowl")] },
  { name: "Keller", short: "KG", icon: "mdi:home-floor-negative-1", basement: true, rooms: [
    R("Flur Keller", "mdi:stairs-down"), R("Heizung", "mdi:radiator"), R("Party Keller", "mdi:party-popper"),
    R("Werkstatt", "mdi:hammer-wrench"), R("Technik", "mdi:server")] },
  { name: "Draußen", short: "AUSSEN", icon: "mdi:tree", outdoor: true, rooms: [
    R("Pavillon", "mdi:umbrella-outline"), R("Schuppen", "mdi:warehouse"), R("Nebengebäude", "mdi:greenhouse"),
    R("Garage", "mdi:garage"), R("Carport", "mdi:car")] },
];
const OUTREF = { outdoor_temp: "", outdoor_hum: "", outdoor_dew: "" };
const LIMITS = { hum_warn: 60, hum_bad: 70, hum_dry: 35, bat_warn: 30, stale_h: 12 };

const BASE_CSS = stil("grund", "werte", "pillen", "box") + `
  .glass { height:100%; }
  .pills { justify-content:center; }   /* v1.3.4: lange Listen brechen um statt ueber die Karte zu ragen */ .pill.dry { color:#a35200; }
  .box { min-width:0; }
  .kpis { display:grid; grid-template-columns: repeat(var(--k,6), 1fr); gap:8px; margin-bottom:12px; }
  .compact .kpis { grid-template-columns: repeat(2, 1fr); }
`;

/* ---------- Modul-Basis (Atlas-Schnittstelle) ---------- */
class KlBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
  static get throttle() { return 5000; }
  /* Stundenwerte (Statistik, Fallback: Verlauf). Punkte aus der Statistik tragen s:true (fuer Lueckenerkennung) */
  async _history(ids, hours = 24) {
    const von = Date.now() - hours * 3600e3, out = {}, miss = [];
    if (!ids.length) return out;
    const stats = await this._stats(ids, von, "hour", ["mean", "min", "max"]).catch(() => ({}));
    for (const id of ids) {
      const rows = (stats[id] || []).filter((r) => r.mean != null);
      if (rows.length >= 2) out[id] = rows.map((r) => ({ t: r.start, v: r.mean, lo: r.min ?? r.mean, hi: r.max ?? r.mean, s: true }));
      else miss.push(id);
    }
    const hs = miss.length ? await historie(this._hass, miss, von).catch(() => ({})) : {};
    for (const id of miss) {
      /* Ausfall nicht ueberbruecken: der naechste echte Punkt beginnt ein neues Segment (b:true) */
      const pts = []; let br = false;
      for (const p of hs[id] || []) { if (p.v == null) { br = true; continue; } pts.push({ t: p.t, v: p.v, lo: p.v, hi: p.v, b: br }); br = false; }
      if (pts.length) out[id] = pts;
    }
    return out;
  }
}

/* ===================================================================== */
/* klima-house                                                            */
/* ===================================================================== */
class KlHouse extends KlBase {
  static get defaults() { return { name: "Klima im Haus", floors: FLOORS, ...OUTREF, ...LIMITS }; }
  static get css() {
    return `
    .wrap { display:grid; grid-template-columns: 1fr minmax(220px, 0.42fr); gap:14px; align-items:end; }
    .compact .wrap { grid-template-columns: 1fr; }
    .house { position:relative; }
    .roof { height:56px; margin:0 6%; clip-path: polygon(50% 0, 100% 100%, 0 100%);
      background: linear-gradient(180deg, rgba(120,40,30,.55), rgba(160,70,50,.35)); position:relative; }
    .chimney { position:absolute; right:22%; top:4px; width:16px; height:30px; background: rgba(120,40,30,.55); border-radius:2px 2px 0 0; }
    .roof .lbl { position:absolute; left:0; right:0; bottom:8px; text-align:center; font-size:12px; font-weight:600; color:#fff; text-shadow:0 1px 2px rgba(0,0,0,.4); }
    .walls { border:2px solid rgba(255,255,255,.55); border-top:none; border-bottom:none; margin:0 9%; background: rgba(255,255,255,.12); }
    .compact .walls { margin:0 3%; } .compact .roof { margin:0; }
    .fl { display:grid; grid-template-columns: 54px 1fr; border-top:2px solid rgba(255,255,255,.55); }
    .compact .fl { grid-template-columns: 1fr; }
    .fl .fh { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; padding:4px; border-right:1px dashed rgba(255,255,255,.5);
      font-size:11px; text-align:center; }
    .compact .fl .fh { flex-direction:row; justify-content:flex-start; gap:8px; border-right:none; border-bottom:1px dashed rgba(255,255,255,.5); padding:4px 8px; }
    .fl .fh b { font-size:13px; } .fl .fh .num { font-weight:700; font-size:13px; }
    .rooms { display:grid; grid-template-columns: repeat(var(--n,5), 1fr); gap:6px; padding:6px; }
    .compact .rooms { grid-template-columns: repeat(3, 1fr); }
    .ground { height:10px; margin:0 2%; border-radius:3px; background: linear-gradient(180deg, rgba(76,140,60,.75), rgba(110,80,50,.6)); }
    .bsmt { margin:0 9%; background: linear-gradient(180deg, rgba(110,80,50,.28), rgba(80,60,40,.22)); border:2px solid rgba(110,80,50,.45); border-top:none; border-radius:0 0 10px 10px; }
    .compact .bsmt { margin:0 3%; }
    .bsmt .fl { border-top:none; }
    .tile { position:relative; border-radius:10px; padding:6px 6px 5px; min-width:0; overflow:hidden; cursor:pointer;
      background: linear-gradient(160deg, color-mix(in srgb, var(--c) 42%, rgba(255,255,255,.55)), color-mix(in srgb, var(--c) 22%, rgba(255,255,255,.25)));
      border:1px solid rgba(255,255,255,.55); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 30%, transparent); transition: transform .15s; }
    .tile:hover { transform: translateY(-2px); }
    .rooms > .tile { background: linear-gradient(160deg, color-mix(in srgb, var(--c) 42%, rgba(255,255,255,.55)), color-mix(in srgb, var(--c) 22%, rgba(255,255,255,.25))) !important;
      border-color: rgba(255,255,255,.55) !important; backdrop-filter:none !important; -webkit-backdrop-filter:none !important; }
    .tile .nm { display:flex; align-items:center; gap:4px; font-size:11px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .tile .nm ha-icon { --mdc-icon-size:14px; flex:none; color:var(--ea-akzent,#000080); } .tile .nm span { overflow:hidden; text-overflow:ellipsis; min-width:0; }
    .tile .t { font-size:20px; font-weight:800; line-height:1.15; } .tile .t small { font-size:11px; font-weight:600; opacity:.7; }
    .tile .h { font-size:11px; display:flex; align-items:center; gap:4px; }
    .tile .h i { width:7px; height:7px; border-radius:50%; display:inline-block; }
    .tile .fl2 { position:absolute; top:4px; right:4px; display:flex; gap:2px; }
    .tile .fl2 ha-icon { --mdc-icon-size:14px; }
    .tile.na { filter: grayscale(1); opacity:.6; }
    .tile.bad { box-shadow: inset 0 0 0 1px rgba(192,57,43,.5), 0 0 8px rgba(192,57,43,.2); }   /* v1.4.1: Puls ueber Deckkraft statt box-shadow */
    .tile.bad::after { content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none; box-shadow: inset 0 0 0 2px rgba(192,57,43,.95); animation: tpulse 2.4s infinite; }
    @keyframes tpulse { 0%,100% { opacity:0 } 50% { opacity:1 } }
    .yard { border-radius:12px; overflow:hidden; border:1px solid rgba(255,255,255,.35);
      background: linear-gradient(180deg, rgba(120,180,240,.30), rgba(160,210,250,.14) 60%, rgba(76,140,60,.25)); }
    .yard .yh { display:flex; align-items:center; gap:10px; padding:10px 12px 4px; }
    .yard .yh ha-icon { --mdc-icon-size:30px; color:var(--ea-akzent,#000080); }
    .yard .yh .big { font-size:26px; font-weight:800; line-height:1; } .yard .yh .big small { font-size:13px; opacity:.7; }
    .yard .ys { font-size:12px; padding:0 12px 6px; opacity:.85; }
    .yard .rooms { grid-template-columns: repeat(2, 1fr); }
    .compact .yard .rooms { grid-template-columns: repeat(3, 1fr); }
    .wrap.eng .yard .rooms { grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); }
    .tile { container-type:inline-size; } .tile .t { white-space:nowrap; }
    @container (max-width: 92px) { .nm ha-icon { display:none; } }
    .scale { display:flex; align-items:center; gap:6px; justify-content:center; font-size:11px; margin-top:10px; flex-wrap:wrap; }
    .scale .bar { width:160px; height:8px; border-radius:4px; }
    .issues { margin-top:10px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    if (this._dirty) {
      this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:home-thermometer"></ha-icon>${esc(c.name)}</div>
        <div class="kpis" id="kpi"></div><div class="wrap"><div class="house" id="house"></div><div id="yard"></div></div>
        <div class="issues pills" id="iss"></div>
        <div class="scale"><span>innen</span><span class="bar" style="background:linear-gradient(90deg,${IN.map((s) => s[1]).join(",")})"></span><span>14 – 28 °C</span>
        <span style="width:10px"></span><span>außen</span><span class="bar" style="background:linear-gradient(90deg,${OUT.map((s) => s[1]).join(",")})"></span><span>−10 – 35 °C</span></div>`;
      ["house", "yard", "kpi", "iss"].forEach((x) => REG.util.guardHTML(this.$(x)));   /* v1.3.4: unveraendertes HTML nicht alle 5 s neu aufbauen */
      this._dirty = false;
    }
    const floors = (c.floors || []).map((fl) => ({ fl, rs: (fl.rooms || []).map((r) => roomInfo(h, r, fl, c)) }));
    const tile = (x) => {
      const flags = [];
      if (x.na) flags.push(`<ha-icon icon="mdi:lan-disconnect" title="keine Daten" style="color:#a11a1a"></ha-icon>`);
      else if (x.stale) flags.push(`<ha-icon icon="mdi:clock-alert-outline" title="seit ${ago(x.age)} kein Wert" style="color:#a35200"></ha-icon>`);
      if (x.batLow) flags.push(`<ha-icon icon="mdi:battery-alert-variant-outline" title="Batterie ${fmtN(x.bat, 0)} %" style="color:#a11a1a"></ha-icon>`);
      const cls = x.na ? "na" : x.hum === "bad" || x.batLow ? "bad" : "";
      return `<div class="tile ${cls}" style="--c:${x.col}" data-e="${esc(x.r.temp)}" title="${esc(x.r.name)}: ${fmtN(x.t)} °C, ${fmtN(x.rh, 0)} % rF, Taupunkt ${fmtN(x.dp)} °C${x.bat != null ? `, Batterie ${fmtN(x.bat, 0)} %` : ""}">
        <div class="fl2">${flags.join("")}</div>
        <div class="nm"><ha-icon icon="${esc(x.r.icon || "mdi:thermometer")}"></ha-icon><span>${esc(x.r.name)}</span></div>
        <div class="t num">${fmtN(x.t)}<small> °C</small></div>
        ${isSet(x.r.hum) ? `<div class="h num">${x.out ? "" : `<i style="background:${HC[x.hum]}"></i>`}${fmtN(x.rh, 0)} %${x.dp != null ? ` · Tp ${fmtN(x.dp, 0)}°` : ""}</div>` : ""}</div>`;
    };
    const floorHtml = (f) => `<div class="fl"><div class="fh"><ha-icon icon="${esc(f.fl.icon || "mdi:home")}"></ha-icon><b>${esc(f.fl.short || f.fl.name)}</b>
      <span class="num" style="color:${tCol(schnitt(f.rs.map((x) => x.t)))}">Ø ${fmtN(schnitt(f.rs.map((x) => x.t)))}°</span>${f.rs.some((x) => x.t == null) ? `<span class="kl num" title="${esc("ohne Daten: " + f.rs.filter((x) => x.t == null).map((x) => x.r.name).join(", "))}">${f.rs.filter((x) => x.t != null).length}/${f.rs.length}</span>` : ""}${f.rs.some((x) => isSet(x.r.hum)) ? `<span class="num">${fmtN(schnitt(f.rs.map((x) => x.rh)), 0)} %</span>` : ""}</div>
      <div class="rooms" style="--n:${Math.max(1, f.rs.length)}">${f.rs.map(tile).join("")}</div></div>`;
    const up = floors.filter((f) => !f.fl.outdoor && !f.fl.basement), down = floors.filter((f) => f.fl.basement), yard = floors.filter((f) => f.fl.outdoor);
    this.$("house").innerHTML = `<div class="roof"><div class="chimney"></div><div class="lbl">${esc(c.name)}</div></div>
      <div class="walls">${up.map(floorHtml).join("")}</div><div class="ground"></div>${down.length ? `<div class="bsmt">${down.map(floorHtml).join("")}</div>` : ""}`;
    const oT = isSet(c.outdoor_temp), oH = isSet(c.outdoor_hum), oD = isSet(c.outdoor_dew);
    const ot = num(h, c.outdoor_temp), oh = num(h, c.outdoor_hum), od = oD ? num(h, c.outdoor_dew) : dewp(ot, oh);
    const ysTxt = [oH ? `${fmtN(oh, 0)} % rF` : null, oD || (oT && oH) ? `Taupunkt ${fmtN(od)} °C` : null, oT && oH ? `${fmtN(absH(ot, oh))} g/m³` : null].filter(Boolean).join(" · ");
    const yOn = oT || oH || yard.length > 0;
    /* v1.3.5: Tablet hochkant – Haus und Garten untereinander, sonst blieben fuer Raumnamen 20 px („Kin…“ zweimal) */
    const eng = !this._compact() && (this._w || 1200) < 320 + 118 * Math.max(3, ...up.concat(down).map((f) => f.rs.length));
    const wrp = this.shadowRoot.querySelector(".wrap"); if (wrp) { wrp.style.gridTemplateColumns = yOn && !eng ? "" : "1fr"; wrp.classList.toggle("eng", eng); }
    this.$("yard").innerHTML = !yOn ? "" : `<div class="yard">${oT ? `<div class="yh" data-e="${esc(c.outdoor_temp)}"><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon>
      <div><div class="big num" style="color:${tCol(ot, true)}">${fmtN(ot)}<small> °C</small></div><div class="kl">Wetterstation</div></div></div>` : ""}
      ${ysTxt ? `<div class="ys num">${ysTxt}</div>` : ""}
      ${yard.map((f) => `<div class="rooms">${f.rs.map(tile).join("")}</div>`).join("")}</div>`;
    const ins = floors.filter((f) => !f.fl.outdoor).flatMap((f) => f.rs).filter((x) => x.t != null);
    const all = floors.flatMap((f) => f.rs);
    const hot = ins.reduce((a, x) => (!a || x.t > a.t ? x : a), null), cold = ins.reduce((a, x) => (!a || x.t < a.t ? x : a), null);
    const wet = ins.filter((x) => x.hum === "bad" || x.hum === "warn");
    const bats = all.filter((x) => x.bat != null), bmin = bats.reduce((a, x) => (!a || x.bat < a.bat ? x : a), null);
    const k = (l, v, s, col, e) => `<div class="inner box"${e ? ` data-e="${esc(e)}" style="cursor:pointer"` : ""}><span class="kl">${l}</span><span class="kv num" ${col ? `style="color:${col}"` : ""}>${v}</span><span class="kl num" style="font-size:11px">${s}</span></div>`;
    const ai = schnitt(ins.map((x) => x.t)), insAll = floors.filter((f) => !f.fl.outdoor).flatMap((f) => f.rs).length;
    const anyH = all.some((x) => isSet(x.r.hum)), anyB = all.some((x) => isSet(x.r.bat));
    this.$("kpi").style.setProperty("--k", String(3 + (anyH ? 1 : 0) + (anyB ? 1 : 0) + (oT ? 1 : 0)));
    this.$("kpi").innerHTML =
      k("Ø innen", `${fmtN(ai)} °C`, `${anyH ? fmtN(schnitt(ins.map((x) => x.rh)), 0) + " % rF · " : ""}${ins.length}${insAll > ins.length ? " von " + insAll : ""} Räume`, tCol(ai)) +
      k("Wärmster Raum", hot ? `${fmtN(hot.t)} °C` : "–", hot ? esc(hot.r.name) : "", hot && hot.col, hot && hot.r.temp) +
      k("Kältester Raum", cold ? `${fmtN(cold.t)} °C` : "–", cold ? esc(cold.r.name) : "", cold && cold.col, cold && cold.r.temp) +
      (anyH ? k("Feuchte ≥ " + (c.hum_warn || 60) + " %", ins.some((x) => x.rh != null) ? `${wet.length}` : "–", ins.some((x) => x.rh != null) ? wet.filter((x) => x.hum === "bad").length + ` davon ≥ ${c.hum_bad || 70} %` : "", wet.some((x) => x.hum === "bad") ? "#c0392b" : wet.length ? "#a35200" : ins.some((x) => x.rh != null) ? "#1b6b1b" : "") : "") +
      (anyB ? k("Batterie min.", bmin ? `${fmtN(bmin.bat, 0)} %` : "–", bmin ? esc(bmin.r.name) : "", bmin && bmin.batLow ? "#c0392b" : "#1b6b1b", bmin && bmin.r.bat) : "") +
      (oT ? k("Innen − Außen", ai != null && ot != null ? `${ai - ot >= 0 ? "+" : ""}${fmtN(ai - ot)} K` : "–", `Außen ${fmtN(ot)} °C`, "var(--ea-akzent,#000080)") : "");
    const iss = [];
    for (const x of all) {
      if (x.na) iss.push(`<span class="pill bad" data-e="${esc(x.r.temp)}"><ha-icon icon="mdi:lan-disconnect"></ha-icon>${esc(x.r.name)}: keine Daten</span>`);
      else if (x.stale) iss.push(`<span class="pill warn" data-e="${esc(x.r.temp)}"><ha-icon icon="mdi:clock-alert-outline"></ha-icon>${esc(x.r.name)}: seit ${ago(x.age)} still</span>`);
      if (!x.na && isSet(x.r.hum) && x.rh == null) iss.push(`<span class="pill warn" data-e="${esc(x.r.hum)}"><ha-icon icon="mdi:water-off"></ha-icon>${esc(x.r.name)}: Feuchte ohne Daten</span>`);
      if (isSet(x.r.bat) && x.bat == null) iss.push(`<span class="pill warn" data-e="${esc(x.r.bat)}"><ha-icon icon="mdi:battery-unknown"></ha-icon>${esc(x.r.name)}: Batterie ohne Daten</span>`);
      if (x.batLow) iss.push(`<span class="pill bad" data-e="${esc(x.r.bat)}"><ha-icon icon="mdi:battery-alert-variant-outline"></ha-icon>${esc(x.r.name)}: Batterie ${fmtN(x.bat, 0)} %</span>`);
      if (!x.out && x.hum === "bad") iss.push(`<span class="pill bad" data-e="${esc(x.r.hum)}"><ha-icon icon="mdi:water-alert"></ha-icon>${esc(x.r.name)}: ${fmtN(x.rh, 0)} % rF</span>`);
      if (!x.out && x.hum === "dry") iss.push(`<span class="pill dry" data-e="${esc(x.r.hum)}"><ha-icon icon="mdi:water-off-outline"></ha-icon>${esc(x.r.name)}: trocken ${fmtN(x.rh, 0)} %</span>`);
    }
    this.$("iss").innerHTML = iss.length ? iss.join("") : `<span class="pill ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>Alle Sensoren melden, keine Auffälligkeiten</span>`;
  }
}

/* ===================================================================== */
/* klima-floors  (eine oder mehrere Etagen, auto-fit nebeneinander)       */
/* ===================================================================== */
const stdn = (fl, c) => Math.min(744, Math.max(1, Number(fl.hours || c.hours) || 24));
class KlFloors extends KlBase {
  static get defaults() { return { min_width: 440, hours: 24, floors: FLOORS.map((fl) => ({ ...fl })), ...LIMITS }; }
  static get css() {
    return `
    .g { display:grid; gap:8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--mw, 440px)), 1fr)); align-items:stretch; }
    .fbox { container-type: inline-size; padding:10px 12px; min-width:0; }
    .hd { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:8px; }
    .hd .title { margin:0; justify-content:flex-start; }
    .hd .avg { display:flex; gap:12px; font-size:12px; } .hd .avg b { font-size:15px; }
    .row { display:grid; grid-template-columns: 34px minmax(80px,1fr) 104px 74px 92px 46px; align-items:center; gap:8px;
      padding:7px 8px; border-radius:10px; margin-top:6px; cursor:pointer;
      background: linear-gradient(90deg, color-mix(in srgb, var(--c) 30%, rgba(255,255,255,.35)), rgba(255,255,255,.06) 55%);
      border:1px solid rgba(255,255,255,.28); }
    .row:hover { border-color: rgba(255,255,255,.6); }
    .row.na { filter: grayscale(1); opacity:.6; }
    .ic { width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center;
      background: radial-gradient(circle at 35% 30%, #fff, var(--c) 130%); }
    .ic ha-icon { --mdc-icon-size:18px; color:var(--ea-akzent,#000080); }
    .nm { min-width:0; } .nm b { display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .nm span { font-size:11px; opacity:.72; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block; }
    .sp { display:flex; flex-direction:column; align-items:stretch; }
    .sp svg { width:100%; height:26px; display:block; overflow:visible; }
    .sp .mm { font-size:10px; opacity:.7; display:flex; justify-content:space-between; }
    .tv { text-align:right; font-size:20px; font-weight:800; line-height:1; white-space:nowrap; }
    .tv small { font-size:11px; font-weight:600; opacity:.7; } .tv .tr { font-size:14px; margin-left:2px; }
    .hv { display:flex; flex-direction:column; gap:3px; }
    .hv .hb { height:6px; border-radius:3px; background: var(--ea-tr,rgba(0,0,0,.08)); position:relative; overflow:hidden; }
    .hv .hb i { position:absolute; left:0; top:0; bottom:0; border-radius:3px; }
    .hv .hl { display:flex; justify-content:space-between; gap:4px; font-size:11px; white-space:nowrap; } .hv .hl b { font-size:13px; }
    .bt { text-align:center; font-size:11px; line-height:1.1; } .bt ha-icon { --mdc-icon-size:18px; display:block; margin:0 auto; }
    @container (max-width: 520px) {
      .row { grid-template-columns: 30px minmax(70px,1fr) 66px 86px 34px; } .sp { display:none; } .ic { width:28px; height:28px; }
    }
    @container (max-width: 360px) { .row { grid-template-columns: minmax(70px,1fr) 62px 70px 30px; gap:6px; } .ic { display:none; } .hv .hl { flex-wrap:wrap; gap:0 4px; } }   /* v1.4.0: „Schimmel!“ lag auf dem Batteriewert */
    @container (max-width: 295px) { .nm span { font-size:10px; } }
    `;
  }
  update() {
    const h = this._hass, c = this._config, fls = c.floors || [];
    if (this._dirty) {
      this.box.innerHTML = `<div class="g" style="--mw:${Number(c.min_width) || 440}px">${fls.map((fl, i) => `<div class="inner fbox">
        <div class="hd"><div class="title"><ha-icon icon="${esc(fl.icon || "mdi:home-floor-0")}"></ha-icon>${esc(fl.name)}</div><div class="avg num" data-a="${i}"></div></div>
        <div data-r="${i}"></div></div>`).join("")}</div>`;
      this._dirty = false;
    }
    const byH = {};
    for (const fl of fls) { const hrs = stdn(fl, c); for (const r of fl.rooms || []) if (st(h, r.temp)) (byH[hrs] = byH[hrs] || new Set()).add(r.temp); }
    if (Object.keys(byH).length && (!this._hist || Date.now() - (this._hAt || 0) > (Object.keys(this._hist).length ? 15 * 60e3 : 60e3))) {   /* v1.3.4: leere Antwort (HA startet) nach 1 min statt 15 min wiederholen */
      this._hAt = Date.now(); if (!this._hist) this._hist = {};
      this._load(async () => { const o = {}; for (const [hrs, ids] of Object.entries(byH)) Object.assign(o, await this._history([...ids], Number(hrs))); this._hist = o; });
    }
    this._render();
  }
  _draw() { if (this._hass && !this._dirty) this._render(); }
  _render() {
    const h = this._hass, c = this._config, hist = this._hist || {};
    (c.floors || []).forEach((fl, i) => {
      const cfg = { ...c, ...fl }, hrs = stdn(fl, c);
      const avgEl = this.shadowRoot.querySelector(`[data-a="${i}"]`), rowsEl = this.shadowRoot.querySelector(`[data-r="${i}"]`);
      if (!avgEl || !rowsEl) return;
      REG.util.guardHTML(avgEl);
      const rs = (fl.rooms || []).map((r) => roomInfo(h, r, fl, cfg));
      const at = schnitt(rs.map((x) => x.t)), ar = schnitt(rs.map((x) => x.rh));
      const nT = rs.filter((x) => x.t != null).length;
      avgEl.innerHTML = `<span>Ø <b style="color:${tCol(at, fl.outdoor)}">${fmtN(at)} °C</b>${nT < rs.length ? ` <span class="kl" title="${esc("ohne Daten: " + rs.filter((x) => x.t == null).map((x) => x.r.name).join(", "))}">${nT}/${rs.length}</span>` : ""}</span>${rs.some((x) => isSet(x.r.hum)) ? `<span>Ø <b>${fmtN(ar, 0)} %</b></span>` : ""}`;
      const spark = (x) => {
        const p = hist[x.r.temp];
        if (!p || p.length < 2) return { svg: `<svg viewBox="0 0 100 26"></svg>`, lo: null, hi: null, tr: null };
        const lo = Math.min(...p.map((q) => q.lo)), hi = Math.max(...p.map((q) => q.hi)), rg = Math.max(0.6, hi - lo);
        const t1 = Math.floor(Date.now() / 300e3) * 300e3, t0 = t1 - hrs * 3600e3;   /* v1.3.4: auf 5 min gerundet, sonst alle 5 s alle Zeilen neu */
        const pts = p.map((q) => [Math.max(0, ((q.t - t0) / (t1 - t0)) * 100), 24 - ((q.v - lo) / rg) * 22, q.t, q.s, q.b]);
        /* Luecken (nur Statistik-Stundenwerte): Abstand > 90 min trennt die Linie */
        const segs = []; let cur = [];
        for (const q of pts) { if (cur.length && (q[4] || (q[3] && q[2] - cur[cur.length - 1][2] > 90 * 60e3))) { segs.push(cur); cur = []; } cur.push(q); }
        if (cur.length) segs.push(cur);
        const ln = (s) => s.map((q, j) => `${j ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("") + (s.length === 1 ? "h0.1" : "");
        const id = "g" + i + "_" + String(x.r.temp || "").replace(/[^a-z0-9]/gi, "");
        const fill = segs.filter((s) => s.length > 1).map((s) => `${ln(s)}L${s[s.length - 1][0].toFixed(1)},26L${s[0][0].toFixed(1)},26Z`).join("");
        const ref = p.filter((q) => q.t <= Date.now() - 3 * 3600e3 + 1800e3).pop();
        const tr = ref && ref.t > Date.now() - 4.5 * 3600e3 && x.t != null ? x.t - ref.v : null;   /* v1.3.4: nach einer Luecke kein "in 3 h" gegen einen viel aelteren Wert */
        return { lo, hi, tr, svg: `<svg viewBox="0 0 100 26" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="${x.col}" stop-opacity=".45"/><stop offset="1" stop-color="${x.col}" stop-opacity="0"/></linearGradient></defs>
          <path d="${fill}" fill="url(#${id})"/><path d="${segs.map(ln).join("")}" fill="none" stroke="${x.col}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>` };
      };
      const rowsHtml = rs.map((x) => {
        const s = spark(x);
        const arrow = s.tr == null ? "" : s.tr > 0.3 ? `<span class="tr" style="color:#c0392b" title="+${fmtN(s.tr)} K in 3 h">↗</span>` : s.tr < -0.3 ? `<span class="tr" style="color:#1d4fb0" title="${fmtN(s.tr)} K in 3 h">↘</span>` : `<span class="tr" style="opacity:.5" title="stabil">→</span>`;
        const sub = x.na ? `<span style="color:#a11a1a">keine Daten</span>` : x.stale ? `<span style="color:#a35200">seit ${ago(x.age)} kein Wert</span>`
          : !isSet(x.r.hum) ? "" : `<span class="num">${this._compact() ? "Tp" : "Taupunkt"} ${fmtN(x.dp)}° · ${fmtN(x.ah)} g/m³</span>`;
        const bcol = x.bat == null ? "#9e9e9e" : x.batLow ? "#c0392b" : x.bat < 60 ? "#a35200" : "#1b6b1b";
        const bicon = x.bat == null ? "mdi:battery-unknown" : x.batLow ? "mdi:battery-alert-variant-outline" : `mdi:battery${x.bat >= 95 ? "" : "-" + Math.max(10, Math.round(x.bat / 10) * 10)}`;
        const hcol = x.out ? "#4aa3e0" : HC[x.hum];
        return `<div class="row ${x.na ? "na" : ""}" style="--c:${x.col}" data-e="${esc(x.r.temp)}">
          <div class="ic"><ha-icon icon="${esc(x.r.icon || "mdi:thermometer")}"></ha-icon></div>
          <div class="nm"><b>${esc(x.r.name)}</b>${sub}</div>
          <div class="sp">${s.svg}<div class="mm num"><span>↓${fmtN(s.lo)}</span><span>${hrs} h</span><span>↑${fmtN(s.hi)}</span></div></div>
          <div class="tv num" style="color:${x.col}">${fmtN(x.t)}<small>°</small>${arrow}</div>
          ${isSet(x.r.hum) ? `<div class="hv" title="${x.out ? "" : HUMTXT[x.hum]}"${x.r.hum ? ` data-e="${esc(x.r.hum)}"` : ""}><div class="hl num"><b>${fmtN(x.rh, 0)} %</b><span style="color:${hcol}">${x.out ? "rF" : HUMTXT[x.hum]}</span></div>
            <div class="hb"><i style="width:${Math.min(100, x.rh || 0)}%;background:${hcol}"></i></div></div>` : "<div></div>"}
          ${isSet(x.r.bat) ? `<div class="bt" style="color:${bcol}"${x.r.bat ? ` data-e="${esc(x.r.bat)}"` : ""}><ha-icon icon="${bicon}"></ha-icon><span class="num">${x.bat == null ? "–" : fmtN(x.bat, 0) + "%"}</span></div>` : "<div></div>"}</div>`;
      }).join("");
      if (rowsEl.__h !== rowsHtml) { rowsEl.__h = rowsHtml; rowsEl.innerHTML = rowsHtml; }
    });
  }
}

/* ===================================================================== */
/* klima-air  Lueftungsberater                                            */
/* ===================================================================== */
class KlAir extends KlBase {
  static get defaults() { return { name: "Lüftungsberater", floors: FLOORS, outdoor_temp: OUTREF.outdoor_temp, outdoor_hum: OUTREF.outdoor_hum, min_rh: 55, delta: 1 }; }
  static get css() {
    return `
    .top { display:grid; grid-template-columns: 1.1fr 1fr; gap:12px; margin-bottom:10px; }
    .compact .top { grid-template-columns: 1fr; }
    .verdict { padding:12px 14px; display:flex; align-items:center; gap:12px; }
    .verdict .orb { width:54px; height:54px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center;
      background: radial-gradient(circle at 35% 30%, #fff, var(--c) 125%); box-shadow: 0 0 0 4px rgba(255,255,255,.3), 0 0 22px -4px var(--c); }
    .verdict .orb ha-icon { --mdc-icon-size:28px; color:#fff; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
    .verdict .vt { font-size:18px; font-weight:800; line-height:1.15; } .verdict .vs { font-size:12px; opacity:.8; margin-top:3px; }
    .bars { padding:4px 0; }
    .br { display:grid; grid-template-columns: 112px 1fr 92px; align-items:center; gap:8px; padding:3px 4px; font-size:12px; cursor:pointer; }
    .compact .br { grid-template-columns: 90px 1fr 80px; }
    .br .n { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .br .trk { position:relative; height:12px; border-radius:6px; background: var(--ea-tr,rgba(0,0,0,.07)); }
    .br .trk i { position:absolute; left:0; top:0; bottom:0; border-radius:6px; }
    .br .trk .ol { position:absolute; top:-3px; bottom:-3px; width:2px; background:var(--ea-akzent,#000080); border-radius:1px; }
    .br .v { text-align:right; white-space:nowrap; }
    .fh { font-size:11px; font-weight:700; opacity:.7; text-transform:uppercase; letter-spacing:.04em; margin:8px 4px 2px; }
    .legend { display:flex; justify-content:center; gap:14px; flex-wrap:wrap; font-size:11px; margin-top:8px; }
    .legend span { display:inline-flex; align-items:center; gap:5px; } .legend i { width:12px; height:8px; border-radius:2px; display:inline-block; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    if (this._dirty) { this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:window-open-variant"></ha-icon>${esc(c.name)}</div><div id="b"></div>`; REG.util.guardHTML(this.$("b")); this._dirty = false; }
    const ot = num(h, c.outdoor_temp), oh = num(h, c.outdoor_hum), oa = absH(ot, oh);
    const miss = [];
    const floors = (c.floors || []).filter((f) => !f.outdoor).map((fl) => ({ fl, rs: (fl.rooms || []).map((r) => roomInfo(h, r, fl, {})).filter((x) => { if (x.ah != null) return true; if (isSet(x.r.hum)) miss.push(x.r.name); return false; }) }));
    const all = floors.flatMap((f) => f.rs);
    const rate = (x) => (oa == null ? "na" : oa < x.ah - (c.delta || 1) ? (x.rh >= (c.min_rh || 55) ? "go" : "may") : oa > x.ah + 0.3 ? "no" : "eq");
    const COL = { go: "#2e9d3a", may: "#7fbf6a", eq: "#9e9e9e", no: "#c0392b", na: "#9e9e9e" };
    const go = all.filter((x) => rate(x) === "go"), no = all.filter((x) => rate(x) === "no");
    let vt, vs, vc, vi;
    if (oa == null) { vt = "Keine Außenwerte"; vs = "Wetterstation prüfen"; vc = "#9e9e9e"; vi = "mdi:help"; }
    else if (!all.length) { vt = "Keine Innenwerte"; vs = "Raumsensoren prüfen"; vc = "#9e9e9e"; vi = "mdi:help"; }
    else if (go.length) { vt = `Lüften lohnt sich in ${go.length} ${go.length === 1 ? "Raum" : "Räumen"}`; vs = go.map((x) => x.r.name).join(", "); vc = "#2e9d3a"; vi = "mdi:window-open-variant"; }
    else if (no.length > all.length / 2) { vt = "Fenster besser zu"; vs = `Außenluft ist feuchter als in ${no.length} Räumen – Lüften bringt Feuchte ins Haus`; vc = "#c0392b"; vi = "mdi:window-closed-variant"; }
    else { vt = "Kein Lüftungsbedarf"; vs = "Feuchte innen unauffällig oder kein Trocknungseffekt"; vc = "var(--ea-akzent,#000080)"; vi = "mdi:check"; }
    const mx = Math.max(12, oa || 0, ...all.map((x) => x.ah)) * 1.08;
    const bar = (x) => {
      const k = rate(x), d = oa == null ? null : x.ah - oa;
      return `<div class="br" data-e="${esc(x.r.hum || x.r.temp)}" title="${esc(x.r.name)}: ${fmtN(x.t)} °C / ${fmtN(x.rh, 0)} % → ${fmtN(x.ah)} g/m³"><span class="n">${esc(x.r.name)}</span>
        <div class="trk"><i style="width:${(x.ah / mx) * 100}%;background:${COL[k]}"></i>${oa != null ? `<span class="ol" style="left:${(oa / mx) * 100}%"></span>` : ""}</div>
        <span class="v num"><b>${fmtN(x.ah)}</b> ${d == null ? "" : `<span style="color:${COL[k]}">${Math.abs(d) < 0.05 ? "±" : d > 0 ? "+" : ""}${fmtN(Math.abs(d) < 0.05 ? 0 : d)}</span>`}</span></div>`;
    };
    this.$("b").innerHTML = `<div class="top"><div class="inner verdict"><div class="orb" style="--c:${vc}"><ha-icon icon="${vi}"></ha-icon></div>
      <div><div class="vt">${esc(vt)}</div><div class="vs">${esc(vs)}</div></div></div>
      <div class="kpis" style="grid-template-columns:repeat(3,1fr);margin:0">
        <div class="inner box"><span class="kl">Außenluft</span><span class="kv num">${fmtN(oa)} <small style="font-size:11px">g/m³</small></span><span class="kl num" style="font-size:11px">${fmtN(ot)} °C · ${fmtN(oh, 0)} %</span></div>
        <div class="inner box"><span class="kl">Ø innen</span><span class="kv num">${fmtN(all.length ? all.reduce((s, x) => s + x.ah, 0) / all.length : null)} <small style="font-size:11px">g/m³</small></span><span class="kl num" style="font-size:11px">${all.length} Räume</span></div>
        <div class="inner box"><span class="kl">Feuchtester</span><span class="kv num">${all.length ? fmtN(Math.max(...all.map((x) => x.rh)), 0) + " %" : "–"}</span><span class="kl" style="font-size:11px">${all.length ? esc(all.reduce((a, x) => (x.rh > a.rh ? x : a)).r.name) : ""}</span></div>
      </div></div>
      <div class="inner bars">${floors.map((f) => `<div class="fh">${esc(f.fl.name)}</div>${f.rs.map(bar).join("")}`).join("")}</div>
      <div class="legend"><span><i style="background:${COL.go}"></i>lüften trocknet (rF ≥ ${c.min_rh || 55} %)</span><span><i style="background:${COL.may}"></i>würde trocknen</span>
      <span><i style="background:${COL.eq}"></i>kein Effekt</span><span><i style="background:${COL.no}"></i>außen feuchter</span><span><i style="background:var(--ea-akzent,#000080);width:3px"></i>Außenluft</span></div>
      <div class="sub">Vergleich der absoluten Feuchte (g Wasser pro m³ Luft). Grün: Außenluft mind. ${fmtN(c.delta || 1)} g/m³ trockener.${miss.length ? ` · ohne Daten: ${esc(miss.join(", "))}` : ""}</div>`;
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const { TXT, OBJ, NUM } = REG.util.feld, ENT = { entity: { domain: "sensor" } };
const LIM = [f("hum_warn", "Feuchte erhöht ab (%)", NUM(30, 100)), f("hum_bad", "Schimmelgefahr ab (%)", NUM(30, 100)), f("hum_dry", "Trocken unter (%)", NUM(0, 60)),
  f("bat_warn", "Batterie-Warnung unter (%)", NUM(0, 100)), f("stale_h", "Funkausfall nach (Stunden)", NUM(1, 72))];
const LIST = [
  ["klima-house", KlHouse, "Klima: Haus", [f("name", "Titel", TXT), f("outdoor_temp", "Außentemperatur (Wetterstation)", ENT), f("outdoor_hum", "Außenfeuchte", ENT),
    f("outdoor_dew", "Außen-Taupunkt", ENT), ...LIM, f("floors", "Etagen (YAML: name, short, icon, basement, outdoor, rooms[name, icon, temp, hum, bat])", OBJ)]],
  ["klima-floors", KlFloors, "Klima: Etagen", [f("min_width", "Mindestbreite je Etage (px)", NUM(280, 1200, 10)), f("hours", "Verlauf (Stunden)", NUM(3, 168)), ...LIM,
    f("floors", "Etagen (YAML: name, icon, outdoor, hours, rooms[name, icon, temp, hum, bat])", OBJ)]],
  ["klima-air", KlAir, "Klima: Lüftungsberater", [f("name", "Titel", TXT), f("outdoor_temp", "Außentemperatur", ENT), f("outdoor_hum", "Außenfeuchte", ENT),
    f("min_rh", "Lüften empfehlen ab rF innen (%)", NUM(30, 100)), f("delta", "Mindest-Unterschied (g/m³)", NUM(0, 5, 0.1)),
    f("floors", "Etagen (YAML wie Haus, Außenbereiche werden ignoriert)", OBJ)]],
];
const RAUM = ["bat", "hum", "temp"], AUSSEN = ["outdoor_hum", "outdoor_temp"];   /* Felder, die eine Entitaet erwarten */
const EXTRA = { "klima-house": { ent: [...RAUM, ...AUSSEN, "outdoor_dew"], req: ["floors"] }, "klima-floors": { ent: RAUM, req: ["floors"] }, "klima-air": { ent: [...RAUM, ...AUSSEN], req: ["floors", ...AUSSEN] } };
for (const [type, K, label, fields] of LIST) REG.melde(type, K, { label, fields, blank: () => ({ type, ...JSON.parse(JSON.stringify(K.defaults)) }) }, EXTRA[type]);

});

/* ===== energie-atlas-wetter ===== */
/* energie-atlas-wetter – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, num, ztext, fmtN, hhmm, midnight, historie, rueckText, lueckText, hinwZeile, text, kmh, hpa, WTAG, dauer, tagZeit } = REG.util;
const C = { warm: "#d35400", cold: "#2980b9", rain: "#1e6fd9", navy: "#000080", press: "#104E8B", sun: "#f5b400", gust: "#8e44ad", tide: "#1f7fbf", ok: "#228b22", bad: "#b22222" };
const tempColor = (t) => (t == null ? "#888" : t < 0 ? "#5b6dd9" : t < 8 ? C.cold : t < 16 ? "#16a085" : t < 24 ? "#e0a000" : C.warm);
const DIRS16 = ["N", "NNO", "NO", "ONO", "O", "OSO", "SO", "SSO", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const dirName = (d) => (d == null ? "–" : DIRS16[Math.round(((d % 360) + 360) % 360 / 22.5) % 16]);
const absHum = (t, rh) => (t == null || rh == null ? null : (6.112 * Math.exp((17.67 * t) / (t + 243.5)) * rh * 2.1674) / (273.15 + t));
const beaufort = (k) => {
  const b = [[1, 0, "Windstille"], [6, 1, "leiser Zug"], [12, 2, "leichte Brise"], [20, 3, "schwache Brise"], [29, 4, "mäßige Brise"], [39, 5, "frische Brise"],
    [50, 6, "starker Wind"], [62, 7, "steifer Wind"], [75, 8, "stürmischer Wind"], [89, 9, "Sturm"], [103, 10, "schwerer Sturm"], [118, 11, "orkanartiger Sturm"]];
  for (const [lim, n, t] of b) if ((k || 0) < lim) return [n, t];
  return [12, "Orkan"];
};
const COND = { sunny: "Sonnig", "clear-night": "Klar", partlycloudy: "Teils bewölkt", cloudy: "Bewölkt", rainy: "Regen", pouring: "Starkregen",
  snowy: "Schnee", "snowy-rainy": "Schneeregen", fog: "Nebel", hail: "Hagel", lightning: "Gewitter", "lightning-rainy": "Gewitter", windy: "Windig", "windy-variant": "Windig", exceptional: "Unwetter" };

/* Catmull-Rom -> Bezier (glatte Kurven) */
const smooth = (pts) => {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
};
/* Luecken: Punkte [x, y, t] an Zeitspruengen > gap ms trennen */
const split = (pts, gap) => {
  const out = []; let cur = [];
  for (const p of pts) { if (cur.length && p[2] - cur[cur.length - 1][2] > gap) { out.push(cur); cur = []; } cur.push(p); }
  if (cur.length) out.push(cur);
  return out;
};
const lineD = (segs) => segs.map((s) => (s.length > 1 ? smooth(s) : `M${s[0][0].toFixed(1)},${s[0][1].toFixed(1)} h0.1`)).join(" ");
const areaD = (segs, H) => segs.filter((s) => s.length > 1).map((s) => `${smooth(s)} L${s[s.length - 1][0].toFixed(1)},${H} L${s[0][0].toFixed(1)},${H} Z`).join(" ");

/* Mondphase 0..1 (0 Neumond, 0.5 Vollmond) */
const moonName = (p) => p < 0.03 || p > 0.97 ? "Neumond" : p < 0.22 ? "Zunehmende Sichel" : p < 0.28 ? "Erstes Viertel"
  : p < 0.47 ? "Zunehmender Mond" : p < 0.53 ? "Vollmond" : p < 0.72 ? "Abnehmender Mond" : p < 0.78 ? "Letztes Viertel" : "Abnehmende Sichel";
const moonSVG = (p, r) => {
  const k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * r, wax = p < 0.5;
  const s1 = wax ? 1 : 0, s2 = wax ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0);
  return `<circle r="${r}" fill="#26304a" fill-opacity=".85"/>` +
    `<path d="M0,${-r} A${r},${r} 0 0 ${s1} 0,${r} A${rx.toFixed(2)},${r} 0 0 ${s2} 0,${-r} Z" fill="#f6f2dc"/>` +
    `<circle r="${r}" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="${(r / 14).toFixed(2)}"/>`;
};

/* animierte Wetter-Icons (SVG 64x64) */
const CLOUD = "M17 47h30a10 10 0 0 0 1-20a14 14 0 0 0-27-4a10 10 0 0 0-4 24z";
const wIcon = (cond, size = 64, anim = true) => {
  const a = anim ? "" : " st";
  const sun = (x, y, r) => `<g class="wi-rays${a}"><g stroke="${C.sun}" stroke-width="3" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => {
    const an = (i * Math.PI) / 4; return `<line x1="${(x + Math.cos(an) * (r + 4)).toFixed(1)}" y1="${(y + Math.sin(an) * (r + 4)).toFixed(1)}" x2="${(x + Math.cos(an) * (r + 9)).toFixed(1)}" y2="${(y + Math.sin(an) * (r + 9)).toFixed(1)}"/>`; }).join("")}</g></g>
    <circle cx="${x}" cy="${y}" r="${r}" fill="${C.sun}"/>`;
  const moon = (x, y, r) => `<path d="M${x + r * 0.3},${y - r} a${r},${r} 0 1 0 ${r * 0.7},${r * 1.6} a${r * 0.85},${r * 0.85} 0 1 1 ${-r * 0.7},${-r * 1.6}z" fill="#f2e6a6" stroke="#d9c870" stroke-width="1"/>`;
  const cloud = (dx, dy, s, col, op = 1) => `<g class="wi-cloud${a}"><path d="${CLOUD}" transform="translate(${dx} ${dy}) scale(${s})" fill="${col}" fill-opacity="${op}" stroke="rgba(0,0,0,.12)" stroke-width="1"/></g>`;
  const drops = (n, col = C.rain) => Array.from({ length: n }, (_, i) => `<line class="wi-drop${a}" style="animation-delay:${(i * 0.27).toFixed(2)}s" x1="${22 + i * 8}" y1="50" x2="${19 + i * 8}" y2="57" stroke="${col}" stroke-width="2.6" stroke-linecap="round"/>`).join("");
  const flakes = (n) => Array.from({ length: n }, (_, i) => `<circle class="wi-drop${a}" style="animation-delay:${(i * 0.35).toFixed(2)}s" cx="${22 + i * 9}" cy="53" r="2.3" fill="#9fc3ff"/>`).join("");
  const bolt = `<path class="wi-flash${a}" d="M33 44l-6 10h5l-3 8 9-12h-5l3-6z" fill="#f5c400" stroke="#c99a00" stroke-width=".8"/>`;
  let g;
  switch (cond) {
    case "sunny": g = sun(32, 32, 11); break;
    case "clear-night": g = moon(30, 30, 13); break;
    case "partlycloudy": g = sun(24, 24, 9) + cloud(4, 8, 0.85, "#fff"); break;
    case "partlycloudy-night": g = moon(22, 22, 10) + cloud(4, 8, 0.85, "#eef1f6"); break;
    case "cloudy": g = cloud(-6, -2, 0.8, "#d5dbe4") + cloud(4, 6, 0.9, "#fff"); break;
    case "rainy": g = cloud(2, -4, 0.95, "#e8edf3") + drops(3); break;
    case "pouring": g = cloud(2, -4, 0.95, "#cfd6e0") + drops(4, "#1559c0"); break;
    case "snowy": case "snowy-rainy": g = cloud(2, -4, 0.95, "#eef2f7") + flakes(3); break;
    case "hail": g = cloud(2, -4, 0.95, "#d5dbe4") + flakes(3); break;
    case "lightning": case "lightning-rainy": g = cloud(2, -6, 0.95, "#aeb7c4") + bolt + (cond === "lightning-rainy" ? drops(2) : ""); break;
    case "fog": g = cloud(2, -6, 0.9, "#e8edf3") + `<g stroke="#9aa5b1" stroke-width="3" stroke-linecap="round"><line class="wi-cloud${a}" x1="12" y1="50" x2="52" y2="50"/><line x1="16" y1="57" x2="48" y2="57"/></g>`; break;
    case "windy": case "windy-variant": g = `<g class="wi-cloud${a}" fill="none" stroke="#5d6d7e" stroke-width="3.2" stroke-linecap="round"><path d="M8 26h30a7 7 0 1 0-7-7"/><path d="M8 36h40a7 7 0 1 1-7 7"/><path d="M8 46h22"/></g>`; break;
    default: g = cloud(4, 2, 0.9, "#fff");
  }
  return `<svg class="wi" viewBox="0 0 64 64" width="${size}" height="${size}">${g}</svg>`;
};

const BASE_CSS = stil("grund", "werte", "diagramm", "legende") + `
  .glass { height:100%; }
  .legend i { height:4px; }
  .tiles { display:grid; gap:8px; }
  .tile { padding:9px 11px; display:flex; flex-direction:column; gap:2px; }
  .tile .kv small { font-size:12px; font-weight:400; opacity:.7; margin-left:2px; }
  .wi { overflow:visible; display:block; }
  .wi-rays { transform-box: fill-box; transform-origin: center; animation: wspin 30s linear infinite; }
  .wi-cloud { animation: wdrift 7s ease-in-out infinite; }
  .wi-drop { animation: wdrop 1.1s linear infinite; }
  .wi-flash { animation: wflash 3.2s linear infinite; }
  .st { animation: none !important; }
  @keyframes wspin { to { transform: rotate(360deg); } }
  @keyframes wdrift { 0%,100% { transform: translateX(0); } 50% { transform: translateX(2.5px); } }
  @keyframes wdrop { 0% { transform: translateY(-5px); opacity:0; } 30% { opacity:1; } 100% { transform: translateY(8px); opacity:0; } }
  @keyframes wflash { 0%,86%,100% { opacity:1; } 88%,93% { opacity:.15; } }
  @keyframes wpulse { 0%,100% { opacity:.35; } 50% { opacity:.9; } }
`;

/* ---------- Modul-Basis: Schnittstelle des Atlas (constructor(config, el) + set hass) ---------- */
class WxBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
  _width() { return Math.max(260, this._w || this.el.clientWidth || 600); }
  /* periodisches Nachladen: key, maxAge ms, async loader -> setzt this[key] */
  _poll(key, maxAge, loader) {
    const st = (this._pl = this._pl || {});
    const s = st[key] || (st[key] = {});
    if (this._gone || s.loading || (s.at && Date.now() - s.at < (s.err ? Math.min(maxAge, 60e3) : maxAge))) return;   /* v1.3.4: nach einem Fehler schon nach 60 s neu versuchen */
    s.loading = true;
    loader().then((v) => { this[key] = v; s.err = null; }).catch((e) => { s.err = e.message || String(e); })
      .finally(() => { s.loading = false; s.at = Date.now(); this._update(true); });
  }
  /* v1.4.0: Abfrage gescheitert und noch nie Daten bekommen: sagen statt das Bild wegzulassen */
  _fehl(key) { const s = (this._pl || {})[key]; return s && s.err && !this[key] ? `<div class="err" style="text-align:center;margin-top:8px">Verlauf nicht geladen: ${esc(s.err)}</div>` : ""; }
}

/* v1.3.4: Datenquelle aus der Wetter-Entitaet (vorher stand fest "met.no" da) */
const quelle = (h, id) => { const a = (h.states[id] || {}).attributes || {}; return /met\.no/i.test(a.attribution || "") ? "met.no" : a.friendly_name || "Wetterdienst"; };
/* Verlauf der letzten Stunden: Beginn auf 5 min gerundet, sonst waere das Bild bei jedem Durchlauf ein anderes (Animation springt, Tooltip weg) */
const seit = (std) => Math.floor(Date.now() / 300e3) * 300e3 - std * 3600e3;

/* ======================= wx-now: Aktuelles Wetter ======================= */
class WxNow extends WxBase {
  static get defaults() {
    return {
      temp: "", feels: "",
      humidity: "", dewpoint: "", pressure: "",
      press_trend: "", wind: "", gust: "", wind_dir: "",
      rain_today: "", rain_rate: "", uv: "",
      rain_24h: "", max_gust: "", vpd: "",
      light_text: "", trend_text: "", weather: "", sun: "sun.sun",
    };
  }
  static get throttle() { return 15000; }
  static get css() {
    return `
    .hero { display:grid; grid-template-columns: 1.15fr 1fr; gap:14px; }
    .compact .hero { grid-template-columns: 1fr; gap:10px; }
    .main { padding:14px 16px; display:flex; flex-direction:column; gap:8px; position:relative; overflow:hidden; }
    .top { display:flex; align-items:center; gap:14px; }
    .tbig { font-size:64px; font-weight:800; line-height:1; letter-spacing:-2px; }
    .compact .tbig { font-size:52px; }
    .tbig sup { font-size:26px; font-weight:600; letter-spacing:0; vertical-align: top; position:relative; top:6px; }
    .cond { font-size:19px; font-weight:700; }
    .cond2 { font-size:13px; opacity:.75; }
    .trend { display:inline-flex; align-items:center; gap:3px; font-size:13px; font-weight:600; padding:2px 8px; border-radius:10px; background: rgba(var(--ea-krgb,255,255,255),.35); }
    .range { display:flex; align-items:center; gap:8px; font-size:13px; }
    .rbar { position:relative; flex:1; height:8px; border-radius:4px; background: linear-gradient(90deg, ${C.cold}, #16a085, #e0a000, ${C.warm}); opacity:.85; }
    .rbar i { position:absolute; top:-4px; width:4px; height:16px; margin-left:-2px; border-radius:2px; background:var(--ea-schrift); box-shadow: 0 0 0 2px rgba(255,255,255,.8); transition:left .6s; }
    .spark { width:100%; height:64px; display:block; }
    .tiles { grid-template-columns: repeat(3, 1fr); }
    .compact .tiles { grid-template-columns: repeat(2, 1fr); }
    .tile .kl { display:flex; align-items:center; gap:5px; }
    .tile ha-icon { --mdc-icon-size:16px; color:var(--ea-akzent,#000080); }
    .tile .k2 { font-size:11px; opacity:.65; }
    .side { display:flex; flex-direction:column; gap:8px; }
    .side .tiles { flex:1; grid-auto-rows: 1fr; }
    `;
  }
  _cond() {
    const h = this._hass, c = this._config;
    let cond = text(h, c.weather);   /* Ausfall: kein Wetterbild raten */
    const night = text(h, c.sun) === "below_horizon";
    const rr = num(h, c.rain_rate) || 0;
    if (rr > 0) cond = rr > 7.5 ? "pouring" : "rainy";
    if (night && cond === "sunny") cond = "clear-night";
    if (night && cond === "partlycloudy") cond = "partlycloudy-night";
    return cond;
  }
  update() {
    const h = this._hass, c = this._config;
    this._poll("_hist", 5 * 60e3, async () => {
      const r = await this._stats([c.temp], new Date(Date.now() - 24 * 3600e3), "5minute", ["mean", "min", "max"]);
      return r[c.temp] || [];
    });
    const t = num(h, c.temp), hist = this._hist || [];
    const m0 = midnight().getTime();
    const today = hist.filter((r) => r.start >= m0);
    /* Tief/Hoch nur aus echten Werten - ohne Daten "–" statt Platzhalter 99/-99 */
    const mins = today.map((r) => r.min).filter((v) => v != null), maxs = today.map((r) => r.max).filter((v) => v != null);
    if (t != null) { mins.push(t); maxs.push(t); }
    const tmin = mins.length ? Math.min(...mins) : null, tmax = maxs.length ? Math.max(...maxs) : null;
    const hAgo = hist.filter((r) => r.start <= Date.now() - 3600e3).pop();
    const dT = hAgo && hAgo.start > Date.now() - 1.5 * 3600e3 && t != null && hAgo.mean != null ? t - hAgo.mean : null;
    const cond = this._cond();
    const condTxt = cond ? COND[cond] || COND[cond.replace("-night", "")] || cond : "–";   /* v1.3.5: klare Nacht hiess „clear-night“ statt „Klar“ */
    const compact = this._compact();

    const good = hist.filter((r) => r.mean != null);
    let spark = "";
    if (good.length > 2) {
      const W = 300, H = 64, t0 = seit(24), vals = good.map((r) => r.mean), mn = Math.min(...vals) - 0.5, mx = Math.max(...vals) + 0.5;
      const pts = good.map((r) => [((r.start - t0) / (24 * 3600e3)) * W, H - 4 - ((r.mean - mn) / (mx - mn)) * (H - 14), r.start]);
      const segs = split(pts, 11 * 60e3);
      spark = `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="gsp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${tempColor(t)}" stop-opacity=".35"/><stop offset="1" stop-color="${tempColor(t)}" stop-opacity="0"/></linearGradient></defs>
        <path d="${areaD(segs, H)}" fill="url(#gsp)"/>
        <path d="${lineD(segs)}" fill="none" stroke="${tempColor(t)}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </svg><div class="kl" style="display:flex;justify-content:space-between;margin-top:-2px"><span>vor 24 h</span><span>jetzt</span></div>`;
    }
    const pos = tmin != null && tmax != null && tmax > tmin ? ((t - tmin) / (tmax - tmin)) * 100 : 50;
    const arrow = dT == null ? "" : Math.abs(dT) < 0.2 ? "→" : dT > 0 ? "↗" : "↘";
    const pt = num(h, c.press_trend);
    const wdir = num(h, c.wind_dir);
    const tile = (icon, label, val, unit, sub = "") => `<div class="inner tile"><span class="kl"><ha-icon icon="${icon}"></ha-icon>${label}</span>
      <span class="kv num">${val}<small>${unit}</small></span>${sub ? `<span class="k2">${sub}</span>` : ""}</div>`;
    const wOn = isSet(c.weather) || isSet(c.rain_rate);
    const cTop = (isSet(c.light_text) ? ztext(h, c.light_text) : "") || (wOn ? condTxt : "");
    const cSub = [wOn ? condTxt : "", isSet(c.trend_text) ? ztext(h, c.trend_text) : ""].filter(Boolean).join(" · ");
    const UVT = ["niedrig", "niedrig", "niedrig", "mäßig", "mäßig", "mäßig", "hoch", "hoch", "sehr hoch", "sehr hoch", "sehr hoch", "extrem"];
    const ws = [isSet(c.wind_dir) ? `aus ${dirName(wdir)}` : "", isSet(c.gust) ? `Böe ${fmtN(kmh(h, c.gust), 0)}` : ""].filter(Boolean).join(" · ");
    const uvN = num(h, c.uv);
    const tl = [
      isSet(c.humidity) ? tile("mdi:water-percent", "Feuchte", fmtN(num(h, c.humidity), 0), "%") : "",
      isSet(c.dewpoint) ? tile("mdi:water-thermometer", "Taupunkt", fmtN(num(h, c.dewpoint), 1), "°C") : "",
      isSet(c.pressure) ? tile("mdi:gauge", "Luftdruck", fmtN(hpa(h, c.pressure), 0), "hPa", !isSet(c.press_trend) ? "" : pt == null ? "– hPa / 3 h" : `${pt > 0.3 ? "↗" : pt < -0.3 ? "↘" : "→"} ${pt > 0 ? "+" : ""}${fmtN(pt, 1)} hPa / 3 h`) : "",
      isSet(c.wind) ? tile("mdi:weather-windy", "Wind", fmtN(kmh(h, c.wind), 0), "km/h", ws) : "",
      isSet(c.rain_today) ? tile("mdi:weather-rainy", "Regen heute", fmtN(num(h, c.rain_today), 1), "mm", !isSet(c.rain_rate) ? "" : num(h, c.rain_rate) == null ? "aktuell –" : num(h, c.rain_rate) > 0 ? `aktuell ${fmtN(num(h, c.rain_rate), 1)} mm/h` : "trocken") : "",
      isSet(c.weather) ? tile("mdi:weather-cloudy", "Bewölkung", fmtN((h.states[c.weather] || { attributes: {} }).attributes.cloud_coverage, 0), "%", esc("laut " + quelle(h, c.weather))) : "",
      isSet(c.max_gust) ? tile("mdi:weather-windy-variant", "Max. Böe heute", fmtN(kmh(h, c.max_gust), 0), "km/h") : "",
      isSet(c.rain_24h) ? tile("mdi:water-outline", "Regen 24 h", fmtN(num(h, c.rain_24h), 1), "mm", isSet(c.vpd) ? `Dampfdruckdefizit ${fmtN(num(h, c.vpd), 1)} hPa` : "") : "",
      isSet(c.uv) ? tile("mdi:weather-sunny-alert", "UV-Index", fmtN(uvN, 0), "", uvN == null ? "" : UVT[Math.min(11, Math.round(uvN))]) : "",
    ].join("");
    this.box.innerHTML = `
      <div class="hero">
        <div class="inner main">
          <div class="top">
            ${wOn && cond ? wIcon(cond, compact ? 76 : 96) : ""}
            <div>
              <div class="tbig num" style="color:${tempColor(t)}">${fmtN(t, 1)}<sup>°C</sup></div>
              <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap">
                ${isSet(c.feels) ? `<span class="cond2">Gefühlt ${fmtN(num(h, c.feels), 1)}°</span>` : ""}
                ${dT != null ? `<span class="trend num">${arrow} ${dT > 0 ? "+" : ""}${fmtN(dT, 1)}° / h</span>` : ""}
              </div>
            </div>
          </div>
          ${cTop || cSub ? `<div>${cTop ? `<div class="cond">${esc(cTop)}</div>` : ""}${cSub ? `<div class="cond2">${esc(cSub)}</div>` : ""}</div>` : ""}
          <div class="range num"><span>${fmtN(tmin, 1)}°</span><div class="rbar">${t == null ? "" : `<i style="left:${Math.max(0, Math.min(100, pos)).toFixed(1)}%"></i>`}</div><span>${fmtN(tmax, 1)}°</span></div>
          <div class="kl" style="text-align:center;margin-top:-4px">Tief / Hoch heute</div>
          ${spark || this._fehl("_hist")}
        </div>
        ${tl ? `<div class="side">
          <div class="tiles">${tl}</div>
        </div>` : ""}
      </div>`;
  }
}

/* ======================= wx-forecast: Vorhersage ======================= */
class WxForecast extends WxBase {
  static get grenzen() { return { hours: [1, 240, 24], days: [0, 16, 0] }; }
  static get defaults() { return { weather: "", hours: 24, days: 0, sun: "sun.sun" }; }
  static get throttle() { return 60000; }
  static get css() {
    return `
    .wrap { position:relative; }
    .days { display:flex; flex-direction:column; margin-top:8px; padding:4px 12px; }
    .day { display:grid; grid-template-columns: 62px 34px 58px 40px 1fr 40px; align-items:center; gap:8px; padding:5px 0; font-size:14px; }
    .compact .day { grid-template-columns: 46px 30px 48px 34px 1fr 34px; gap:5px; font-size:13px; }
    .day + .day { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .day .pp { font-size:12px; color:${C.rain}; font-weight:600; }
    .day .tl { text-align:right; opacity:.7; }
    .day .th { font-weight:700; }
    .tr { position:relative; height:7px; border-radius:4px; background: var(--ea-tr,rgba(0,0,0,0.08)); }
    .tr i { position:absolute; top:0; bottom:0; border-radius:4px; }
    `;
  }
  onDisconnect() { for (const k of ["_unH", "_unD"]) { if (this[k]) { this[k].then((u) => u && u()).catch(() => {}); this[k] = null; } } }
  _sub() {
    if (this._gone) return;
    const c = this._config, conn = this._hass.connection;
    if (!c.weather) { this._err = "keine Wetter-Entität eingestellt"; return; }
    if (this._retryAt && Date.now() < this._retryAt) return;   /* nach Fehler 60 s Pause, dann neuer Versuch */
    if (!this._unH) this._unH = conn.subscribeMessage((m) => { this._fh = m.forecast || []; this._err = null; this._update(true); }, { type: "weather/subscribe_forecast", forecast_type: "hourly", entity_id: c.weather }).catch((e) => { this._err = (e && e.message) || String(e); this._unH = null; this._retryAt = Date.now() + 60e3; });
    if (!this._unD && c.days > 0) this._unD = conn.subscribeMessage((m) => { this._fd = m.forecast || []; this._update(true); }, { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: c.weather }).catch(() => { this._unD = null; this._retryAt = Date.now() + 60e3; });
  }
  update() {
    this._sub();
    if (!this._fh) { if (this._err) this.box.innerHTML = `<div class="err">Vorhersage: ${esc(this._err)}</div>`; return; }
    if (!this._fh.length) { this.box.innerHTML = `<div class="err">Vorhersage: keine Daten</div>`; return; }
    const c = this._config, compact = this._compact();
    const sun = this._hass.states[c.sun];
    const isNight = (d) => {
      if (!sun || !sun.attributes.next_rising || !sun.attributes.next_setting) return false;
      const r = new Date(sun.attributes.next_rising), s = new Date(sun.attributes.next_setting);
      const mins = d.getHours() * 60 + d.getMinutes(), rm = r.getHours() * 60 + r.getMinutes(), sm = s.getHours() * 60 + s.getMinutes();
      return mins < rm || mins >= sm;
    };
    /* Eintraege ohne Temperatur nicht zeichnen. v1.5.2: vergangene auch nicht – liefert der Wetterdienst nichts Neues, stand sonst die Vorhersage von gestern
       da wie eine frische. Ein Eintrag gilt bis zum naechsten (1, 3 oder 6 h) */
    const FA = this._fh.filter((f) => f && f.temperature != null && isFinite(f.temperature)), jetzt = Date.now(), zt = (f) => Date.parse(f.datetime);
    const FH = FA.filter((f, i) => { const z = zt(f), w = i + 1 < FA.length ? zt(FA[i + 1]) - z : i ? z - zt(FA[i - 1]) : 3600e3; return !(z + (w > 0 && w <= 864e5 ? w : 3600e3) <= jetzt); });
    if (FA.length && !FH.length) { this.box.innerHTML = `<div class="err">Vorhersage veraltet: Der letzte Eintrag ist vom ${esc(new Date(zt(FA[FA.length - 1])).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))} Uhr. ${esc(quelle(this._hass, c.weather))} liefert gerade nichts Neues.</div>`; return; }
    const nH = Math.max(0, Math.min(FH.length, compact ? Math.min(12, c.hours) : c.hours));
    if (!nH) { this.box.innerHTML = `<div class="err">Vorhersage: keine Daten</div>`; return; }
    const H = FH.slice(0, nH);
    const W = this._width(), HH = 168, pL = 14, pR = 14, pw = W - pL - pR;
    const temps = H.map((f) => f.temperature);
    const tmn = Math.min(...temps), tmx = Math.max(...temps);
    const X = (i) => pL + (i + 0.5) * (pw / nH);
    const Y = (t) => 50 + (1 - (t - tmn) / Math.max(1, tmx - tmn)) * 52;
    const pts = H.map((f, i) => [X(i), Y(f.temperature)]);
    const d = smooth(pts);
    const ohnePp = !H.some((f) => f.precipitation_probability != null), mmx = Math.max(2, ...H.map((f) => f.precipitation || 0));   /* v1.3.5: Wetterdienst ohne Regenwahrscheinlichkeit -> Balken = Menge (vorher keine Balken trotz Regen) */
    const step = Math.max(compact ? 2 : nH > 16 ? 3 : 2, Math.ceil((30 * nH) / pw));   /* v1.3.4: bei vielen Stunden ueberlappten Symbole und Zeiten */
    let g = `<defs><linearGradient id="gft" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.warm}" stop-opacity=".28"/><stop offset="1" stop-color="${C.warm}" stop-opacity="0"/></linearGradient></defs>`;
    g += `<path d="${d} L${pts[pts.length - 1][0]},118 L${pts[0][0]},118 Z" fill="url(#gft)"/><path d="${d}" fill="none" stroke="${C.warm}" stroke-width="2.2"/>`;
    H.forEach((f, i) => {
      const dt = new Date(f.datetime), x = X(i);
      const mm = f.precipitation || 0, pp = ohnePp ? Math.min(100, (mm / mmx) * 100) : f.precipitation_probability || 0;
      const bh = Math.max(pp > 0 ? 2 : 0, (pp / 100) * 24);
      g += `<rect x="${(x - (pw / nH) * 0.32).toFixed(1)}" y="${(146 - bh).toFixed(1)}" width="${((pw / nH) * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${C.rain}" fill-opacity="${0.25 + 0.6 * (pp / 100)}"><title>${hhmm(dt)}: ${ohnePp ? "" : `${fmtN(pp, 0)} % · `}${fmtN(mm, 1)} mm</title></rect>`;
      if (i % step === 0) {
        let cd = f.condition; if (isNight(dt)) cd = cd === "sunny" ? "clear-night" : cd === "partlycloudy" ? "partlycloudy-night" : cd;
        g += `<g transform="translate(${(x - 15).toFixed(1)} 0)">${wIcon(cd, 30, false).replace('<svg class="wi"', '<svg class="wi" x="0" y="0"')}</g>`;
        g += `<circle cx="${x.toFixed(1)}" cy="${Y(f.temperature).toFixed(1)}" r="2.6" fill="#fff" stroke="${C.warm}" stroke-width="1.5"/>`;
        g += `<text x="${x.toFixed(1)}" y="${(Y(f.temperature) - 7).toFixed(1)}" text-anchor="middle" style="font-size:11px;font-weight:700">${fmtN(f.temperature, 0)}°</text>`;
        g += `<text x="${x.toFixed(1)}" y="162" text-anchor="middle" style="font-size:10px;opacity:.75">${String(dt.getHours()).padStart(2, "0")}h</text>`;
        if (pp >= 10) g += `<text x="${x.toFixed(1)}" y="${(142 - bh).toFixed(1)}" text-anchor="middle" style="font-size:9px;fill:${C.rain}">${ohnePp ? fmtN(mm, 1) : `${fmtN(pp, 0)}%`}</text>`;
      }
    });
    g += `<line x1="${pL}" x2="${W - pR}" y1="146" y2="146" style="stroke:var(--ea-schrift)" stroke-opacity=".15"/>`;

    let days = "";
    if (c.days > 0 && this._fd && this._fd.length) {
      const D = this._fd.filter((f) => f && f.temperature != null && isFinite(f.temperature) && !(new Date(f.datetime).setHours(23, 59, 59, 999) < jetzt)).slice(0, c.days);
      const lo = Math.min(...D.map((f) => f.templow ?? f.temperature)), hi = Math.max(...D.map((f) => f.temperature));
      const today = new Date().toDateString(), tm = new Date(); tm.setDate(tm.getDate() + 1); const tom = tm.toDateString();
      if (D.length) days = `<div class="inner days">` + D.map((f) => {
        const dt = new Date(f.datetime), tl = f.templow ?? null, th = f.temperature;
        const a = (((tl ?? th) - lo) / Math.max(1, hi - lo)) * 100, b = ((th - lo) / Math.max(1, hi - lo)) * 100;
        const nm = dt.toDateString() === today ? "Heute" : dt.toDateString() === tom ? "Morgen" : WTAG[dt.getDay()];
        const pp = f.precipitation_probability, mm = f.precipitation;
        return `<div class="day"><b>${nm}</b>${wIcon(f.condition, 28, false)}
          <span class="pp num">${pp != null && pp >= 5 ? fmtN(pp, 0) + " %" : mm ? fmtN(mm, 1) + " mm" : ""}</span>
          <span class="tl num">${fmtN(tl, 0)}°</span>
          <div class="tr"><i style="left:${a.toFixed(1)}%;width:${Math.max(3, b - a).toFixed(1)}%;background:linear-gradient(90deg, ${tempColor(tl ?? th)}, ${tempColor(th)})"></i></div>
          <span class="th num">${fmtN(th, 0)}°</span></div>`;
      }).join("") + `</div>`;
    }
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:calendar-clock"></ha-icon>Vorhersage</div>
      <div class="wrap"><svg viewBox="0 0 ${W} ${HH}" width="100%">${g}</svg></div>
      ${days}
      <div class="sub">Balken: ${ohnePp ? "Regenmenge (mm)" : "Regenwahrscheinlichkeit"} · Quelle ${esc(quelle(this._hass, c.weather))}</div>`;
  }
}

/* ======================= wx-wind: Kompass + Windrose ======================= */
class WxWind extends WxBase {
  static get defaults() {
    return { speed: "", gust: "", dir: "",
      dir_avg: "", max_gust: "", speed_avg: "" };
  }
  static get throttle() { return 2000; }
  static get css() {
    return `
    .cw { position:relative; max-width:280px; margin:0 auto; }
    .cw svg { width:100%; height:auto; display:block; }
    .needle { transition: transform 1.2s cubic-bezier(.4,1.6,.5,1); transform-origin: 100px 100px; }
    .tiles { grid-template-columns: repeat(2, 1fr); margin-top:10px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    this._poll("_rose", 15 * 60e3, async () => {
      const start = Date.now() - 24 * 3600e3;
      const [hist, st] = await Promise.all([historie(this._hass, [c.dir], start), this._stats([c.speed], start, "5minute", ["mean"], null, { speed: "km/h" })]);
      const dirs = hist[c.dir] || [];   /* Ausfall = null: Richtung gilt nicht ueber die Luecke */
      const sec = new Array(16).fill(0);
      let j = 0, cur = dirs.length ? dirs[0].v : null;
      for (const r of st[c.speed] || []) {
        const t = r.start + 150e3;
        while (j < dirs.length && dirs[j].t <= t) { cur = dirs[j].v; j++; }
        if (cur == null || r.mean == null || r.mean < 0.5) continue;   /* unter 0,5 km/h: windstill */
        sec[((Math.round(cur / 22.5) % 16) + 16) % 16] += r.mean;
      }
      return sec;
    });
    const sp = kmh(h, c.speed), gu = kmh(h, c.gust), di = num(h, c.dir), da = num(h, c.dir_avg);
    const [bf, bt] = sp == null ? [null, "–"] : beaufort(sp);   /* Ausfall nicht als Windstille */
    const cx = 100, cy = 100, R = 84;
    let g = `<circle cx="${cx}" cy="${cy}" r="${R}" style="fill:rgb(var(--ea-krgb,255,255,255));stroke:var(--ea-akzent,#000080)" fill-opacity=".18" stroke-opacity=".35" stroke-width="1.5"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="${R - 26}" fill="none" style="stroke:var(--ea-akzent,#000080)" stroke-opacity=".12" stroke-dasharray="2 4"/>`;
    const rose = this._rose;
    if (rose) {
      const mx = Math.max(...rose, 0.001);
      rose.forEach((v, i) => {
        if (!v) return;
        const len = 14 + (v / mx) * (R - 30), a0 = ((i * 22.5 - 9 - 90) * Math.PI) / 180, a1 = ((i * 22.5 + 9 - 90) * Math.PI) / 180, r0 = 12;
        g += `<path d="M${cx + r0 * Math.cos(a0)},${cy + r0 * Math.sin(a0)} L${cx + len * Math.cos(a0)},${cy + len * Math.sin(a0)} A${len},${len} 0 0 1 ${cx + len * Math.cos(a1)},${cy + len * Math.sin(a1)} L${cx + r0 * Math.cos(a1)},${cy + r0 * Math.sin(a1)} Z" fill="${C.navy}" fill-opacity="${(0.1 + 0.32 * (v / mx)).toFixed(2)}"/>`;
      });
    }
    for (let a = 0; a < 360; a += 10) {
      const rad = ((a - 90) * Math.PI) / 180, big = a % 90 === 0, r1 = R - (big ? 9 : a % 30 === 0 ? 6 : 3);
      g += `<line x1="${cx + R * Math.cos(rad)}" y1="${cy + R * Math.sin(rad)}" x2="${cx + r1 * Math.cos(rad)}" y2="${cy + r1 * Math.sin(rad)}" style="stroke:var(--ea-akzent,#000080)" stroke-opacity="${big ? 0.8 : 0.4}" stroke-width="${big ? 2 : 1}"/>`;
    }
    [["N", 0], ["O", 90], ["S", 180], ["W", 270]].forEach(([t, a]) => {
      const rad = ((a - 90) * Math.PI) / 180;
      g += `<text x="${cx + (R + 9) * Math.cos(rad)}" y="${cy + (R + 9) * Math.sin(rad) + 5}" text-anchor="middle" style="font-size:14px;font-weight:800;fill:${a === 0 ? C.bad : "var(--ea-schrift)"}">${t}</text>`;
    });
    if (da != null) g += `<g class="needle" style="transform: rotate(${da}deg)"><path d="M${cx},${cy - R + 4} l-4,10 h8 z" fill="${C.gust}" fill-opacity=".7"/></g>`;
    if (di != null) g += `<g class="needle" style="transform: rotate(${di}deg)"><path d="M${cx},${cy - 33} L${cx - 9},${cy - R + 6} L${cx},${cy - R + 15} L${cx + 9},${cy - R + 6} Z" fill="${C.navy}" stroke="#fff" stroke-width="1.2"/></g>`;
    g += `<circle cx="${cx}" cy="${cy}" r="30" style="fill:rgb(var(--ea-krgb,255,255,255));stroke:var(--ea-akzent,#000080)" fill-opacity=".75" stroke-opacity=".25"/>`;
    g += `<text x="${cx}" y="${cy + 3}" text-anchor="middle" style="font-size:22px;font-weight:800">${fmtN(sp, 0)}</text>`;
    g += `<text x="${cx}" y="${cy + 17}" text-anchor="middle" style="font-size:10px;opacity:.7">km/h</text>`;
    const tile = (l, v, u, s = "") => `<div class="inner tile"><span class="kl">${l}</span><span class="kv num">${v}<small>${u}</small></span>${s ? `<span class="kl">${s}</span>` : ""}</div>`;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:compass-rose"></ha-icon>Wind</div>
      <div class="cw"><svg viewBox="-12 -12 224 224">${g}</svg></div>${this._fehl("_rose")}
      <div style="text-align:center;margin-top:4px"><b style="font-size:15px">${bt}</b> <span class="kl">· ${fmtN(bf, 0)} Bft · aus ${dirName(di)} (${fmtN(di, 0)}°)</span></div>
      ${isSet(c.gust) || isSet(c.max_gust) ? `<div class="tiles">
        ${isSet(c.gust) ? tile("Böe jetzt", fmtN(gu, 0), "km/h") : ""}
        ${isSet(c.max_gust) ? tile("Max. Böe heute", fmtN(kmh(h, c.max_gust), 0), "km/h") : ""}
      </div>` : ""}
      <div class="sub">Pfeil: Wind kommt aus${isSet(c.dir_avg) ? " · lila: 15-min-Mittel" : ""} · Fläche: Windrose 24 h</div>`;
  }
}

/* ======================= wx-baro: Barometer ======================= */
class WxBaro extends WxBase {
  static get defaults() { return { pressure: "", t3: "", t24: "", text3: "", text24: "", min: 960, max: 1060 }; }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .bw { max-width:280px; margin:0 auto; }
    .bw svg { width:100%; height:auto; display:block; }
    .needle { transition: transform 1.4s cubic-bezier(.4,1.5,.5,1); transform-origin: 100px 100px; }
    .tiles { grid-template-columns: repeat(2, 1fr); margin-top:8px; }
    .spark { width:100%; height:44px; display:block; margin-top:8px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config; let vmin = Number(c.min), vmax = Number(c.max);
    /* v1.3.3: Skala unbrauchbar (min = max, min > max, keine Zahl) -> Standard 960–1060 statt NaN im Bild (Zeiger und Striche fehlten) */
    if (!(Number.isFinite(vmin) && Number.isFinite(vmax) && vmax > vmin)) { vmin = 960; vmax = 1060; }
    this._poll("_h48", 30 * 60e3, async () => (await this._stats([c.pressure], new Date(Date.now() - 48 * 3600e3), "hour", ["mean"], null, { pressure: "hPa" }))[c.pressure] || []);
    const p = hpa(h, c.pressure), t3 = num(h, c.t3), t24 = num(h, c.t24);
    const cx = 100, cy = 100, R = 80, A0 = 150, SW = 240;
    const ang = (v) => A0 + ((Math.max(vmin, Math.min(vmax, v)) - vmin) / (vmax - vmin)) * SW;
    const pt = (a, r) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
    const arc = (v1, v2, r) => { const a1 = ang(v1), a2 = ang(v2), p1 = pt(a1, r), p2 = pt(a2, r); return `M${p1[0].toFixed(1)},${p1[1].toFixed(1)} A${r},${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`; };
    const zones = [[960, 975, "#8e44ad", "Sturm"], [975, 995, "#2980b9", "Regen"], [995, 1015, "#7f8c8d", "Veränderl."], [1015, 1035, "#e0a000", "Schön"], [1035, 1060, "#d35400", "Trocken"]];
    let g = `<circle cx="${cx}" cy="${cy}" r="${R + 10}" style="fill:rgb(var(--ea-krgb,255,255,255));stroke:var(--ea-akzent,#000080)" fill-opacity=".18" stroke-opacity=".25"/>`;
    zones.forEach(([a, b, col, nm]) => {
      g += `<path d="${arc(a, b, R)}" fill="none" stroke="${col}" stroke-width="9" stroke-opacity=".85"/>`;
      const m = pt(ang((a + b) / 2), R - 20);
      g += `<text x="${m[0].toFixed(1)}" y="${(m[1] + 3).toFixed(1)}" text-anchor="middle" style="font-size:8.5px;font-weight:700;fill:${col}">${nm}</text>`;
    });
    for (let v = vmin, n = 0; v <= vmax && n < 400; v += 5, n++) {   /* v1.3.3: höchstens 400 Striche (Skala versehentlich riesig) */
      const big = v % 20 === 0, p1 = pt(ang(v), R + 5), p2 = pt(ang(v), R + (big ? 11 : 8));
      g += `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" style="stroke:var(--ea-schrift)" stroke-opacity="${big ? 0.7 : 0.35}"/>`;
      if (big) { const q = pt(ang(v), R + 20); g += `<text x="${q[0].toFixed(1)}" y="${(q[1] + 3).toFixed(1)}" text-anchor="middle" style="font-size:8.5px">${v}</text>`; }
    }
    if (p != null && t3 != null) g += `<g class="needle" style="transform: rotate(${ang(p - t3) - 270}deg)"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - R + 6}" stroke="${C.warm}" stroke-width="2" stroke-dasharray="3 3" stroke-opacity=".8"/></g>`;
    if (p != null) g += `<g class="needle" style="transform: rotate(${ang(p) - 270}deg)"><path d="M${cx - 3},${cy + 14} L${cx},${cy - R + 4} L${cx + 3},${cy + 14} Z" fill="${C.press}"/></g>`;
    g += `<circle cx="${cx}" cy="${cy}" r="7" fill="${C.press}" stroke="#fff" stroke-width="2"/>`;
    g += `<text x="${cx}" y="${cy + 40}" text-anchor="middle" style="font-size:22px;font-weight:800">${fmtN(p, 1)}</text>`;
    g += `<text x="${cx}" y="${cy + 53}" text-anchor="middle" style="font-size:10px;opacity:.7">hPa</text>`;
    const good = (this._h48 || []).filter((r) => r.mean != null);
    let spark = "";
    if (good.length > 2) {
      const W = 300, H = 44, t0 = seit(48), vals = good.map((r) => r.mean), mn = Math.min(...vals) - 0.5, mx = Math.max(...vals) + 0.5;
      const pts = good.map((r) => [((r.start - t0) / (48 * 3600e3)) * W, H - 4 - ((r.mean - mn) / (mx - mn)) * (H - 8), r.start]);
      spark = `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${lineD(split(pts, 90 * 60e3))}" fill="none" stroke="${C.press}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
        <div class="kl" style="display:flex;justify-content:space-between"><span>vor 48 h · ${fmtN(mn + 0.5, 0)}–${fmtN(mx - 0.5, 0)} hPa</span><span>jetzt</span></div>`;
    }
    const tr = (v) => (v == null ? "–" : `${v > 0.3 ? "↗" : v < -0.3 ? "↘" : "→"} ${v > 0 ? "+" : ""}${fmtN(v, 1)}`);
    const bx = (l, vh, s, sty = "") => `<div class="inner tile"><span class="kl">${l}</span>${vh ? `<span class="kv num"${sty}>${vh}<small>hPa</small></span>` : ""}${s ? `<span class="kl">${esc(s)}</span>` : ""}</div>`;
    const bt = [
      isSet(c.t3) || isSet(c.text3) ? bx("3 h", isSet(c.t3) ? tr(t3) : "", isSet(c.text3) ? ztext(h, c.text3) : "", ` style="color:${(t3 || 0) < -1 ? C.cold : (t3 || 0) > 1 ? C.warm : "var(--ea-schrift)"}"`) : "",
      isSet(c.t24) || isSet(c.text24) ? bx("24 h", isSet(c.t24) ? tr(t24) : "", isSet(c.text24) ? ztext(h, c.text24) : "") : "",
    ].join("");
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:gauge"></ha-icon>Barometer</div>
      <div class="bw"><svg viewBox="-16 -4 232 179">${g}</svg></div>
      ${bt ? `<div class="tiles">${bt}</div>` : ""}
      ${spark || this._fehl("_h48")}
      ${isSet(c.t3) ? `<div class="sub">gestrichelt: Stand vor 3 h</div>` : ""}`;
  }
}

/* ======================= wx-rain: Niederschlag ======================= */
class WxRain extends WxBase {
  static get grenzen() { return { days: [2, 92, 14] }; }
  static get defaults() {
    return { rate: "", hourly: "", daily: "", event: "",
      weekly: "", monthly: "", yearly: "", days: 14 };
  }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .now { padding:10px 12px; display:flex; align-items:center; gap:12px; }
    .now .kv { font-size:22px; }
    .tiles { grid-template-columns: repeat(3, 1fr); margin-top:8px; }
    .tile .kv { font-size:16px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, nd = Math.max(2, Number(c.days) || 14);
    if (this._days && this._days.t0 !== midnight().getTime() && this._pl && this._pl._days) this._pl._days.at = 0;
    this._poll("_days", 30 * 60e3, async () => {
      const t0 = midnight(); const start = new Date(t0); start.setDate(start.getDate() - (nd - 1));
      return { start, t0: t0.getTime(), rows: (await this._stats([c.daily], start, "day", ["change"], t0))[c.daily] || [] };
    });
    const rate = num(h, c.rate) || 0, raining = rate > 0;
    let bars = "", last = "";
    if (this._days) {
      const { start, rows } = this._days;
      const vals = Array.from({ length: nd }, (_, i) => {
        const d = new Date(start); d.setDate(d.getDate() + i);
        if (i === nd - 1) return [d, num(h, c.daily)];
        const r = rows.find((x) => new Date(x.start + 12 * 3600e3).toDateString() === d.toDateString());   /* v1.3.4: Tagesmitte – Browser in anderer Zeitzone als HA */
        return [d, r && r.change != null ? Math.max(0, r.change) : null];
      });
      const W = this._width(), H = 92, pB = 16, mx = Math.max(2, ...vals.map((v) => v[1] || 0)), step = W / nd, bw = step * 0.62, jede = Math.max(2, Math.ceil(28 / step));
      let g = "";
      vals.forEach(([d, v], i) => {
        const x = i * step + (step - bw) / 2, lab = `${WTAG[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
        if (v == null) {
          g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(H - pB - 3).toFixed(1)}" text-anchor="middle" style="font-size:10px;opacity:.45"><title>${lab}: keine Daten</title>–</text>`;
        } else {
          const bh = (v / mx) * (H - pB - 14);
          g += `<rect x="${x.toFixed(1)}" y="${(H - pB - Math.max(bh, v > 0 ? 2 : 1)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(bh, v > 0 ? 2 : 1).toFixed(1)}" rx="2" fill="${v > 0 ? C.rain : "rgba(0,0,0,.12)"}" fill-opacity="${i === nd - 1 ? 0.55 : 0.85}"><title>${lab}: ${fmtN(v, 1)} mm</title></rect>`;
          if (v >= 0.5 && step >= 15) g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(H - pB - bh - 3).toFixed(1)}" text-anchor="middle" style="font-size:9px">${fmtN(v, v < 10 ? 1 : 0)}</text>`;
        }
        const rand = i === nd - 1 && step < 28;   /* v1.3.4: „Heute“ stand halb ausserhalb */
        if ((nd - 1 - i) % jede === 0) g += `<text x="${rand ? W : (x + bw / 2).toFixed(1)}" y="${H - 3}" text-anchor="${rand ? "end" : "middle"}" style="font-size:9.5px;opacity:.75">${i === nd - 1 ? "Heute" : d.getDate() + "."}</text>`;
      });
      const hin = [rueckText(rows, "mm"), lueckText(rows)].filter(Boolean).join(" · ");
      bars = `<div class="kl" style="margin-top:10px">Letzte ${nd} Tage (mm)</div><svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>${hinwZeile(hin.replace("als Verbrauch", "als Regen"))}`;
      let k = vals.length - 1; while (k >= 0 && vals[k][1] != null && vals[k][1] < 0.2) k--;
      if (vals[vals.length - 1][1] == null) last = "heute ohne Daten";
      else if (k >= 0 && vals[k][1] == null) last = `${vals.length - 1 - k} Tag${vals.length - 1 - k === 1 ? "" : "e"} trocken, davor Datenlücke`;
      else last = k === vals.length - 1 ? "heute geregnet" : k < 0 ? `seit über ${nd} Tagen trocken` : `${vals.length - 1 - k} Tag${vals.length - 1 - k > 1 ? "e" : ""} trocken`;
    }
    const tile = (l, id) => (isSet(id) ? `<div class="inner tile"><span class="kl">${l}</span><span class="kv num">${fmtN(num(h, id), 1)}<small>mm</small></span></div>` : "");
    const rt = [tile("Heute", c.daily), tile("Stunde", c.hourly), tile("Ereignis", c.event), tile("Woche", c.weekly), tile("Monat", c.monthly), tile("Jahr", c.yearly)].join("");
    const rOn = isSet(c.rate), rN = num(h, c.rate);
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:weather-pouring"></ha-icon>Niederschlag</div>
      ${rOn || last ? `<div class="inner now">${rOn ? wIcon(raining ? (rate > 7.5 ? "pouring" : "rainy") : "cloudy", 48, raining) : ""}
        <div>${rOn ? `<div class="kv num">${rN == null ? "–" : raining ? fmtN(rate, 1) + " mm/h" : "Kein Regen"}</div>` : ""}${last ? `<div class="kl">${last}</div>` : ""}</div></div>` : ""}
      ${rt ? `<div class="tiles">${rt}</div>` : ""}
      ${bars || this._fehl("_days")}`;
  }
}

/* ======================= wx-light: Licht, UV, Sonne & Mond ======================= */
class WxLight extends WxBase {
  static get defaults() { return { uv: "", lux: "", rad: "", text: "", sun: "sun.sun" }; }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .uvs { position:relative; display:flex; height:10px; border-radius:5px; overflow:hidden; margin:6px 0 2px; }
    .uvs i { display:block; height:100%; }
    .uvm { position:relative; height:12px; }
    .uvm b { position:absolute; top:-2px; width:0; height:0; border-left:6px solid transparent; border-right:6px solid transparent; border-bottom:8px solid var(--ea-schrift); margin-left:-6px; transition:left .6s; }
    .row { display:flex; justify-content:space-between; align-items:baseline; }
    .box { padding:10px 12px; margin-top:8px; }
    .lbar { height:6px; border-radius:3px; background: var(--ea-tr,rgba(0,0,0,.08)); overflow:hidden; margin-top:4px; }
    .lbar i { display:block; height:100%; background: linear-gradient(90deg, #f7e08a, ${C.sun}); border-radius:3px; transition: width .6s; }
    .moon { display:grid; grid-template-columns: 70px 1fr; gap:12px; align-items:center; }
    .spark { width:100%; height:46px; display:block; margin-top:6px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    this._poll("_rad", 10 * 60e3, async () => (isSet(c.rad) ? (await this._stats([c.rad], midnight(), "5minute", ["mean"]))[c.rad] || [] : []));
    const uvR = num(h, c.uv), uv = uvR || 0, lux = num(h, c.lux), rad = num(h, c.rad);
    const segs = [[3, "#3aa655"], [3, "#f1c40f"], [2, "#e67e22"], [3, "#e74c3c"], [1, "#8e44ad"]];
    const risk = uv < 3 ? "niedrig" : uv < 6 ? "mäßig" : uv < 8 ? "hoch" : uv < 11 ? "sehr hoch" : "extrem";
    const luxPct = lux ? Math.min(100, (Math.log10(Math.max(1, lux)) / Math.log10(120000)) * 100) : 0;
    const s = h.states[c.sun];
    let sunTxt = "";
    if (s && s.attributes.next_rising && s.attributes.next_setting) {
      const r = new Date(s.attributes.next_rising), st = new Date(s.attributes.next_setting);
      sunTxt = `<div class="row"><span class="kl">☀ Aufgang</span><b class="num">${hhmm(r)}</b></div><div class="row"><span class="kl">☀ Untergang</span><b class="num">${hhmm(st)}</b></div>
        <div class="row"><span class="kl">Sonnenhöhe</span><b class="num">${fmtN(s.attributes.elevation, 0)}°</b></div>`;
    }
    const mo = REG.util.mond(), p = mo.p, ill = Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
    const fmtD = (d) => d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
    const vals = (this._rad || []).filter((r) => r.mean != null && r.start >= midnight().getTime());
    let spark = "";
    if (vals.length > 2) {
      const W = 300, H = 46, m0 = midnight().getTime(), mx = Math.max(100, ...vals.map((r) => r.mean));
      const pts = vals.map((r) => [((r.start - m0) / 864e5) * W, H - 2 - (r.mean / mx) * (H - 6), r.start]);
      const sg = split(pts, 11 * 60e3);
      spark = `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${areaD(sg, H)}" fill="${C.sun}" fill-opacity=".3"/><path d="${lineD(sg)}" fill="none" stroke="${C.sun}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
        <div class="kl" style="display:flex;justify-content:space-between"><span>00</span><span>Strahlung heute · max ${fmtN(Math.max(...vals.map((r) => r.mean)), 0)} W/m²</span><span>24</span></div>`;
    }
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:white-balance-sunny"></ha-icon>Licht &amp; Himmel</div>
      ${isSet(c.uv) ? `<div class="inner box">
        <div class="row"><span class="kl">UV-Index</span><span><b class="num" style="font-size:20px">${fmtN(uvR, 0)}</b> <span class="kl">${uvR == null ? "" : risk}</span></span></div>
        <div class="uvs">${segs.map(([w, col]) => `<i style="width:${(w / 12) * 100}%;background:${col}"></i>`).join("")}</div>
        <div class="uvm">${uvR == null ? "" : `<b style="left:${Math.min(100, (uv / 12) * 100).toFixed(1)}%"></b>`}</div>
      </div>` : ""}
      ${isSet(c.lux) || isSet(c.rad) ? `<div class="inner box">
        ${isSet(c.lux) ? `<div class="row"><span class="kl">${esc(text(h, c.text) || "Helligkeit")}</span><b class="num">${fmtN(lux, 0)} lx</b></div>
        <div class="lbar"><i style="width:${luxPct.toFixed(1)}%"></i></div>` : ""}
        ${isSet(c.rad) ? `<div class="row" style="margin-top:${isSet(c.lux) ? 6 : 0}px"><span class="kl">Globalstrahlung</span><b class="num">${fmtN(rad, 0)} W/m²</b></div>
        ${spark || this._fehl("_rad")}` : ""}
      </div>` : ""}
      ${isSet(c.sun) ? `<div class="inner box">${sunTxt || `<div class="row"><span class="kl">Sonne</span><b>–</b></div>`}</div>` : ""}
      <div class="inner box moon">
        <svg viewBox="-36 -36 72 72" width="70" height="70"><circle r="34" fill="#c9d6f5" fill-opacity=".25"/>${moonSVG(p, 26)}</svg>
        <div><b>${moonName(p)}</b><div class="kl">${ill} % beleuchtet</div>
          <div class="kl" style="margin-top:4px">Vollmond ${fmtD(mo.voll)} · Neumond ${fmtD(mo.neu)}</div></div>
      </div>`;
  }
}

/* ======================= wx-tide: Gezeiten ======================= */
class WxTide extends WxBase {
  static get grenzen() { return { back_h: [0, 72, 6], fwd_h: [1, 72, 18] }; }
  static get defaults() {
    return { name: "Pegelstation", hw_t: "", hw_v: "", nw_t: "", nw_v: "", mhw: "", mnw: "", hw_dev: "", nw_dev: "", from: "", back_h: 6, fwd_h: 18 };
  }
  static get throttle() { return 30000; }
  static get css() {
    return `
    .wrap { position:relative; }
    .tiles { grid-template-columns: repeat(4, 1fr); margin-top:8px; }
    .compact .tiles { grid-template-columns: repeat(2, 1fr); }
    .tile .kv { font-size:16px; }
    .state { display:flex; justify-content:center; gap:10px; align-items:baseline; margin-bottom:4px; flex-wrap:wrap; }
    .state b { font-size:18px; }
    .dot { animation: wpulse 2.4s ease-in-out infinite; }
    @keyframes wwave { from { transform: translateX(0); } to { transform: translateX(-40px); } }
    .wave { animation: wwave 6s linear infinite; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    const hwT = Date.parse(text(h, c.hw_t)), nwT = Date.parse(text(h, c.nw_t));
    const hwV = num(h, c.hw_v), nwV = num(h, c.nw_v), mhw = num(h, c.mhw) ?? hwV, mnw = num(h, c.mnw) ?? nwV;
    if (isNaN(hwT) || isNaN(nwT) || hwV == null || nwV == null) { this.box.innerHTML = `<div class="err">Keine Gezeitendaten</div>`; return; }
    const half = 6.21 * 3600e3;
    let ev = [{ t: hwT, v: hwV, hi: true, real: true }, { t: nwT, v: nwV, hi: false, real: true }].sort((a, b) => a.t - b.t);
    for (let i = 0; i < 4; i++) { const e = ev[0]; ev.unshift({ t: e.t - half, v: e.hi ? mnw : mhw, hi: !e.hi }); }
    for (let i = 0; i < 4; i++) { const e = ev[ev.length - 1]; ev.push({ t: e.t + half, v: e.hi ? mnw : mhw, hi: !e.hi }); }
    const level = (t) => {
      for (let i = 0; i < ev.length - 1; i++) if (t >= ev[i].t && t <= ev[i + 1].t) {
        const f = (t - ev[i].t) / (ev[i + 1].t - ev[i].t); return ev[i].v + (ev[i + 1].v - ev[i].v) * (1 - Math.cos(Math.PI * f)) / 2;
      }
      return null;
    };
    const now = Date.now(), t0 = now - c.back_h * 3600e3, t1 = now + c.fwd_h * 3600e3;
    const W = this._width(), H = this._compact() ? 150 : 170, pT = 26, pB = 20;
    const lo = Math.min(mnw, nwV, mhw, hwV) - 40, hi = Math.max(mhw, hwV, mnw, nwV) + 40, cm = (v) => fmtN(v, v % 1 ? 1 : 0);   /* v1.3.4: Komma statt Punkt */
    const X = (t) => ((t - t0) / (t1 - t0)) * W, Y = (v) => pT + (1 - (v - lo) / (hi - lo)) * (H - pT - pB);
    const pts = []; for (let t = t0; t <= t1; t += 15 * 60e3) { const lv = level(t); if (lv != null) pts.push([X(t), Y(lv)]); }
    const cur = level(now);
    if (pts.length < 2 || cur == null) { this.box.innerHTML = `<div class="err">Gezeitendaten passen nicht zum Zeitraum (veraltet?)</div>`; return; }
    const d = "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
    const rising = level(now + 10 * 60e3) > cur;
    let g = `<defs><linearGradient id="gtd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.tide}" stop-opacity=".55"/><stop offset="1" stop-color="${C.tide}" stop-opacity=".08"/></linearGradient>
      <clipPath id="ctd"><path d="${d} L${W},${H} L0,${H} Z"/></clipPath></defs>`;
    [[mhw, isSet(c.mhw) && num(h, c.mhw) != null], [mnw, isSet(c.mnw) && num(h, c.mnw) != null]].forEach(([v, on], i) => { if (!on) return; g += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity=".15" stroke-dasharray="4 4"/><text x="${W - 2}" y="${Y(v) - 3}" text-anchor="end" style="font-size:9px;opacity:.55">Ø ${i ? "NW" : "HW"} ${cm(v)}</text>`; });
    g += `<path d="${d} L${W},${H - pB} L0,${H - pB} Z" fill="url(#gtd)"/>`;
    g += `<g clip-path="url(#ctd)"><path class="wave" d="${Array.from({ length: Math.ceil(W / 40) + 3 }, (_, i) => `M${i * 40 - 40},${Y(cur) + 2} q10,-4 20,0 t20,0`).join(" ")}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/></g>`;
    g += `<path d="${d}" fill="none" stroke="${C.tide}" stroke-width="2.4"/>`;
    for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t <= t1; t += 3600e3) {
      const dt = new Date(t); if (dt.getHours() % (this._compact() ? 6 : 3) || X(t) < 12 || X(t) > W - 12) continue;
      g += `<text x="${X(t).toFixed(1)}" y="${H - 5}" text-anchor="middle" style="font-size:10px;opacity:.7">${String(dt.getHours()).padStart(2, "0")}</text>`;
    }
    ev.filter((e) => e.t > t0 + 20 * 60e3 && e.t < t1 - 20 * 60e3).forEach((e) => {
      const x = X(e.t), y = Y(e.v);
      g += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${e.hi ? C.tide : "#fff"}" stroke="${C.tide}" stroke-width="1.5"/>`;
      const lw = e.real ? 46 : 26;   /* v1.3.4: Beschriftung am Rand nicht abschneiden */
      g += `<text x="${Math.max(lw, Math.min(W - lw, x)).toFixed(1)}" y="${(e.hi ? y - 8 : y + 15).toFixed(1)}" text-anchor="middle" style="font-size:10px;font-weight:${e.real ? 700 : 400};opacity:${e.real ? 1 : 0.6}">${e.hi ? "HW" : "NW"} ${hhmm(new Date(e.t))}${e.real ? " · " + cm(e.v) : ""}</text>`;
    });
    g += `<line x1="${X(now)}" x2="${X(now)}" y1="${pT - 6}" y2="${H - pB}" style="stroke:var(--ea-akzent,#000080)" stroke-opacity=".5" stroke-dasharray="3 3"/>`;
    g += `<circle class="dot" cx="${X(now)}" cy="${Y(cur)}" r="9" fill="${C.tide}" fill-opacity=".35"/><circle cx="${X(now)}" cy="${Y(cur)}" r="4.5" fill="#fff" style="stroke:var(--ea-akzent,#000080)" stroke-width="2"/>`;
    const nxt = ev.find((e) => e.t > now);
    const tile = (l, v, s) => `<div class="inner tile"><span class="kl">${l}</span><span class="kv num">${v}</span><span class="kl">${s}</span></div>`;
    const dev = (v) => (v == null ? "" : `${v > 0 ? "+" : ""}${cm(v)} cm zum Ø`);
    const from = Date.parse(text(h, c.from));
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:waves"></ha-icon>Gezeiten${c.name ? " · " + esc(c.name) : ""}</div>
      <div class="state"><b style="color:${C.tide}">${rising ? "↗ Flut – steigend" : "↘ Ebbe – fallend"}</b><span class="kl num">ca. ${fmtN(cur, 0)} cm · ${nxt ? (nxt.hi ? "Hochwasser" : "Niedrigwasser") + " in " + dauer((nxt.t - now) / 60e3) + " h" : ""}</span></div>
      <div class="wrap"><svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg></div>
      <div class="tiles">
        ${tile("Hochwasser", hhmm(new Date(hwT)), [`${cm(hwV)} cm`, isSet(c.hw_dev) ? dev(num(h, c.hw_dev)) || "– zum Ø" : ""].filter(Boolean).join(" · "))}
        ${tile("Niedrigwasser", hhmm(new Date(nwT)), [`${cm(nwV)} cm`, isSet(c.nw_dev) ? dev(num(h, c.nw_dev)) || "– zum Ø" : ""].filter(Boolean).join(" · "))}
        ${isSet(c.mhw) ? tile("Ø Hochwasser", num(h, c.mhw) == null ? "–" : cm(mhw) + " cm", "mittel") : ""}
        ${isSet(c.mnw) ? tile("Ø Niedrigwasser", num(h, c.mnw) == null ? "–" : cm(mnw) + " cm", "mittel") : ""}
      </div>
      <div class="sub">Fett: BSH-Prognose${isNaN(from) ? "" : " vom " + tagZeit(from)} · übrige Punkte aus Mittelwerten (12,42-h-Zyklus) geschätzt</div>`;
  }
}

/* ======================= wx-climate: Innen / Aussen ======================= */
class WxClimate extends WxBase {
  static get defaults() {
    return { out_t: "", out_h: "", out_d: "",
      in_t: "", in_h: "", in_d: "" };
  }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .cols { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
    .col { padding:10px 12px; }
    .col .big { font-size:30px; font-weight:800; line-height:1.1; }
    .col .r { display:flex; justify-content:space-between; font-size:13px; margin-top:4px; }
    .vent { margin-top:8px; padding:10px 12px; display:flex; gap:10px; align-items:center; }
    .vent ha-icon { --mdc-icon-size:26px; }
    .chartw { margin-top:8px; }
    `;
  }
  update() {
    const h = this._hass, c = this._config;
    this._poll("_hist", 10 * 60e3, async () => this._stats([c.out_t, c.in_t], new Date(Date.now() - 24 * 3600e3), "5minute", ["mean"]));
    const ot = num(h, c.out_t), oh = num(h, c.out_h), it = num(h, c.in_t), ih = num(h, c.in_h);
    const oa = absHum(ot, oh), ia = absHum(it, ih);
    let vent = "";
    if (oa != null && ia != null) {
      const diff = ia - oa, good = diff > 1;
      const icon = good ? "mdi:window-open-variant" : diff < -0.5 ? "mdi:window-closed-variant" : "mdi:window-shutter-alert";
      const col = good ? C.ok : diff < -0.5 ? C.bad : "#7f8c8d";
      const txt = good ? `Lüften senkt die Feuchte (außen ${fmtN(diff, 1)} g/m³ trockener)` : diff < -0.5 ? `Lüften bringt Feuchte rein (außen ${fmtN(-diff, 1)} g/m³ feuchter)` : "Lüften ändert die Feuchte kaum";
      vent = `<div class="inner vent"><ha-icon icon="${icon}" style="color:${col}"></ha-icon><div><b style="color:${col}">${good ? "Lüften lohnt" : diff < -0.5 ? "Besser nicht lüften" : "Neutral"}</b><div class="kl">${txt}</div></div></div>`;
    }
    const col = (title, icon, t, rh, dp, ah, on = {}) => `<div class="inner col"><div class="kl" style="display:flex;gap:5px;align-items:center"><ha-icon icon="${icon}" style="--mdc-icon-size:16px;color:var(--ea-akzent,#000080)"></ha-icon>${title}</div>
      <div class="big num" style="color:${tempColor(t)}">${fmtN(t, 1)}°</div>
      ${on.rh ? `<div class="r"><span class="kl">Feuchte</span><b class="num">${fmtN(rh, 0)} %</b></div>` : ""}
      ${on.dp ? `<div class="r"><span class="kl">Taupunkt</span><b class="num">${fmtN(dp, 1)}°</b></div>` : ""}
      ${on.rh ? `<div class="r"><span class="kl">abs. Feuchte</span><b class="num">${fmtN(ah, 1)} g/m³</b></div>` : ""}</div>`;
    let chart = "", zeiger = null;
    if (this._hist) {
      const n = 288, t0 = seit(24), bms = 300e3;
      const arr = (id) => dia.reihe(this._hist[id], t0, bms, n);
      /* v1.2.0: Legende klickbar – Außen/Innen einzeln ausblendbar, Skala neu */
      const L = REG.util.leg; L.init(this, c, ["Außen", "Innen"]); const vA = !L.aus(this, 0), vB = !L.aus(this, 1);
      const A = vA ? arr(c.out_t) : new Array(n).fill(null), B = vB ? arr(c.in_t) : new Array(n).fill(null);
      const all = [...A, ...B].filter((v) => v != null);
      if (all.length) {
        const F = dia.rahmen(this._width(), 130, 30, 6, 8, 18), { W, H, pL, pR, pT, pw, ph } = F;
        let mn = Math.floor(Math.min(...all) - 1), mx = Math.ceil(Math.max(...all) + 1);
        const X = (i) => pL + (i / (n - 1)) * pw, Y = (v) => pT + ((mx - v) / (mx - mn)) * ph;
        let g = "";
        const stp = REG.util.stufe(mx - mn > 16 ? 5 : mx - mn > 8 ? 2 : 1, mx - mn);
        for (const v of REG.util.achse(Math.ceil(mn / stp) * stp, mx, stp)) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity=".08"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end" style="font-size:10px">${v}°</text>`;
        for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t < t0 + 24 * 3600e3; t += 3600e3) { const d = new Date(t); if (d.getHours() % (this._compact() ? 6 : 3)) continue; const i = (t - t0) / bms; g += `<text x="${X(i).toFixed(1)}" y="${H - 4}" text-anchor="middle" style="font-size:10px;opacity:.7">${String(d.getHours()).padStart(2, "0")}:00</text>`; }
        /* Luecken: aufeinanderfolgende Indizes bilden ein Segment, null trennt */
        const line = (a) => lineD(split(a.map((v, i) => (v == null ? null : [X(i), Y(v), i])).filter(Boolean), 2));
        g += `<path d="${line(A)}" fill="none" stroke="${C.warm}" stroke-width="2" stroke-linecap="round"/><path d="${line(B)}" fill="none" stroke="${C.bad}" stroke-width="2" stroke-dasharray="5 3" stroke-linecap="round"/>`;
        chart = `${dia.bild(F, g)}
          ${dia.legende([["Außen", C.warm], ["Innen", C.bad]].map(([name, farbe], k) => ({ name, farbe, attr: L.attr(this, k) })))}`;
        zeiger = () => dia.zeiger(this.box, F, n, X, (i) => `<b>${hhmm(t0 + i * bms)}</b>${vA ? `<div><i style="background:${C.warm}"></i>Außen ${fmtN(A[i], 1)}°</div>` : ""}${vB ? `<div><i style="background:${C.bad}"></i>Innen ${fmtN(B[i], 1)}°</div>` : ""}`, { oben: 6 });
      }
    }
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:home-thermometer"></ha-icon>Innen &amp; Außen</div>
      <div class="cols">${col("Außen", "mdi:tree", ot, oh, num(h, c.out_d), oa, { rh: isSet(c.out_h), dp: isSet(c.out_d) })}${col("Innen", "mdi:sofa", it, ih, num(h, c.in_d), ia, { rh: isSet(c.in_h), dp: isSet(c.in_d) })}</div>
      ${vent}${chart || this._fehl("_hist")}`;
    if (zeiger && !this.box.__same) zeiger();
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const LBL = {
  temp: "Außentemperatur", feels: "Gefühlte Temperatur", humidity: "Luftfeuchte", dewpoint: "Taupunkt", pressure: "Luftdruck", press_trend: "Drucktendenz 3 h",
  wind: "Windgeschwindigkeit", gust: "Böe", wind_dir: "Windrichtung", rain_today: "Regen heute", rain_rate: "Regenrate", uv: "UV-Index", rain_24h: "Regen 24 h",
  max_gust: "Max. Böe heute", vpd: "Dampfdruckdefizit", light_text: "Lichtzustand (Text)", trend_text: "Wettertrend (Text)", weather: "Wetter-Entität", sun: "Sonne",
  hours: "Stunden im Verlauf", days: "Tage", speed: "Windgeschwindigkeit", dir: "Windrichtung", dir_avg: "Windrichtung 15-min-Mittel", speed_avg: "Wind 5-min-Mittel",
  t3: "Tendenz 3 h", t24: "Tendenz 24 h", text3: "Trendtext 3 h", text24: "Trendtext 24 h", min: "Skala min (hPa)", max: "Skala max (hPa)",
  rate: "Regenrate", hourly: "Regen Stunde", daily: "Regen Tag", event: "Regen Ereignis", weekly: "Regen Woche", monthly: "Regen Monat", yearly: "Regen Jahr",
  lux: "Helligkeit", rad: "Globalstrahlung", text: "Lichtzustand (Text)", name: "Ortsname",
  hw_t: "Nächstes Hochwasser (Zeit)", hw_v: "Nächstes Hochwasser (Pegel)", nw_t: "Nächstes Niedrigwasser (Zeit)", nw_v: "Nächstes Niedrigwasser (Pegel)",
  mhw: "Mittleres Hochwasser", mnw: "Mittleres Niedrigwasser", hw_dev: "Abweichung Hochwasser", nw_dev: "Abweichung Niedrigwasser", from: "Prognose von",
  back_h: "Stunden zurück", fwd_h: "Stunden voraus", out_t: "Außen: Temperatur", out_h: "Außen: Feuchte", out_d: "Außen: Taupunkt",
  in_t: "Innen: Temperatur", in_h: "Innen: Feuchte", in_d: "Innen: Taupunkt",
};
/* v1.3.4: alle Textfelder ausser dem Namen erwarten eine Entitaet (leere Vorgabe ergab ein Textfeld) */
const fieldsOf = (K) => Object.entries(K.defaults).map(([k, v]) => ({
  name: k, label: LBL[k] || k,
  selector: typeof v === "number" ? { number: { mode: "box", step: "any" } } : k !== "name" || /^[a-z_]+\.[a-z0-9_]+$/.test(v) ? { entity: {} } : { text: {} },
}));
const LIST = [
  ["wx-now", WxNow, "Wetter: Jetzt"], ["wx-forecast", WxForecast, "Wetter: Vorhersage"], ["wx-wind", WxWind, "Wetter: Wind"],
  ["wx-baro", WxBaro, "Wetter: Barometer"], ["wx-rain", WxRain, "Wetter: Niederschlag"], ["wx-light", WxLight, "Wetter: Licht & Himmel"],
  ["wx-tide", WxTide, "Wetter: Gezeiten"], ["wx-climate", WxClimate, "Wetter: Innen & Außen"],
];
const PFLICHT = { "wx-now": ["temp"], "wx-forecast": ["weather"], "wx-wind": ["speed", "dir"], "wx-baro": ["pressure"], "wx-rain": ["daily"], "wx-tide": ["hw_t", "hw_v", "nw_t", "nw_v"], "wx-climate": ["out_t", "in_t"] };
for (const [type, K, label] of LIST) REG.melde(type, K, { label, fields: fieldsOf(K), blank: () => ({ type, ...JSON.parse(JSON.stringify(K.defaults)) }) }, { req: PFLICHT[type] });

/* bereits gebaute Atlas-Cards einmal neu aufbauen, wenn ein Modul-Paket nach ihnen geladen wurde */
});

/* ===== energie-atlas-aquarium ===== */
/* energie-atlas-aquarium – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, esc, fmtN: fmt, isSet, fehlt, num, pw, kwh, fW, ztext, statistik, sauber, rueckText, lueckText, hinweise, hinwZeile, historie, ohne, uhr, dia, WTAG, schnitt } = REG.util;
const DEF = {
  temp: "", feuchte: "", sensor_batt: "",
  leck: "", leck_batt: "",
  pumpe: "", pumpe_modus: "", pumpe_plan: "",
  pumpe_drehzahl: "", pumpe_timer: "", pumpe_fuetter: "",
  pumpe_prefix: "",
  filter: "", filter_w: "", filter_e: "",
  akku: "", akku_an: 17, akku_aus: 15, fenster_von: 10, fenster_bis: 20,
};
const HEAT = [
  { key: "stab1", name: "Heizstab 1", icon: "mdi:heating-coil", sw: "", w: "",
    heute: "", e: "", prefix: "", color: "#e65100" },
  { key: "stab2", name: "Heizstab 2", icon: "mdi:heating-coil", sw: "", w: "",
    heute: "", e: "", prefix: "", color: "#f9a825" },
  { key: "dle", name: "Durchlauferhitzer", icon: "mdi:water-boiler", sw: "", w: "",
    heute: "", e: "", prefix: "", color: "#c62828" },
  { key: "not", name: "Notstab (Port 3)", icon: "mdi:lifebuoy", sw: "",
    w: "", heute: "",
    e: "", prefix: "", color: "#ad1457" },
];
const HEIZER_DEF = Object.fromEntries(HEAT.map(({ key, ...r }) => [key, r]));
const FILTER_COLOR = "#000080";
const HEAT_FLAGS = [["uberlast", "Überlast"], ["uberspannung", "Überspannung"], ["uberstrom", "Überstrom"], ["uberhitzung", "Überhitzung"]];
const PUMP_FLAGS = [["keine_last", "Keine Last"], ["rotor_blockiert", "Rotor blockiert"], ["uart_kommunikationsfehler", "Kommunikation"],
  ["uberspannungs_fehler", "Überspannung"], ["unterspannungs_fehler", "Unterspannung"], ["uberstrom_fehler", "Überstrom"], ["ubertemperatur_fehler", "Übertemperatur"]];
const st = (h, id) => { const s = REG.util.st(h, id); return s ? s.state : null; };
const na = (h, id) => isSet(id) && fehlt(REG.util.st(h, id));   /* eingetragen, aber nicht erreichbar */
const on = (h, id) => st(h, id) === "on";
const W_ = (v) => (v == null ? "–" : Math.abs(v) >= 1200 ? fmt(v / 1000, 2) + " kW" : fmt(v, v < 10 ? 1 : 0) + " W");
const heaters = (cfg) => HEAT.map((h) => ({ ...h, ...((cfg.heizer || {})[h.key] || {}) })).filter((x) => isSet(x.sw) || isSet(x.w));
const dleOf = (heat) => heat.find((x) => x.key === "dle") || heat[0] || {};
function slotNow(plan) {
  if (!plan || !Array.isArray(plan)) return null;
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  for (const s of plan) { const a = s.start, b = s.end; if (a <= b ? m >= a && m < b : m >= a || m < b) return s; }
  return null;
}
/* v1.3.5: naechste Aenderung statt naechster Abschnitt – „jetzt 100 %, ab 19:38 100 %“ half nicht weiter */
const planW = (s) => (s.mode === "stop" ? 0 : s.value);
const planAn = (h, c) => { const p = h.states[c.pumpe_plan]; return !(p && p.attributes.timer_on === false); };   /* v1.3.5: Timer der Pumpe aus -> es gilt die eingestellte Drehzahl, nicht der Plan */
const slotNext = (plan, slot) => { let s = slot; for (let i = 0; s && i < plan.length; i++) { const z = s.end % 1440; s = plan.find((x) => x.start % 1440 === z); if (s && planW(s) !== planW(slot)) return s; } return null; };
const series = (c, field) => [{ name: "Filter", id: field === "w" ? c.filter_w : c.filter_e, color: FILTER_COLOR },
  ...heaters(c).map((x, i) => ({ name: x.name, id: x[field], color: REG.util.farbe(x.color, i + 1) }))].filter((s) => s.id);

const STYLE = stil("grund", "legende", "tafel") + `
  .sub { margin-top:8px; }
  .tiles { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  .tile { cursor:pointer; transition: background .15s; }
  .tile:hover { background: rgba(var(--ea-krgb,255,255,255),0.16); }
  .tile h4 { margin:0 0 6px 0; }
  .cmp { margin-top:2px; } .warm { color:#c45a00; }
  .banner { display:flex; align-items:center; gap:8px; border-radius:10px; padding:8px 12px; margin-bottom:10px; font-size:13px; font-weight:600; }
  .banner.ok { background: rgba(27,122,27,0.10); color:#1b7a1b; }
  .banner.alarm { background: rgba(198,40,40,0.16); color:#a11a1a; }
  .banner ha-icon { --mdc-icon-size:20px; }
  .rows { display:flex; flex-direction:column; gap:6px; }
  .row { display:grid; grid-template-columns: 26px 1fr auto auto; align-items:center; gap:10px;
    background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.05)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.10)); border-radius:12px; padding:8px 12px; cursor:pointer; }
  .row:hover { background: rgba(var(--ea-krgb,255,255,255),0.16); }
  .row ha-icon { --mdc-icon-size:22px; }
  .row .nm { font-size:13px; font-weight:600; }
  .row .ds { font-size:11px; opacity:.7; }
  .row .pw { font-size:16px; font-weight:600; font-variant-numeric:tabular-nums; text-align:right; white-space:nowrap; }
  .row .kwh { font-size:11px; opacity:.75; text-align:right; white-space:nowrap; min-width:64px; }
  .pill { display:inline-block; font-size:10px; font-weight:700; border-radius:8px; padding:1px 7px; margin-left:6px; vertical-align:middle; }
  .pill.on { background:rgba(198,40,40,0.15); color:#a11a1a; }
  .pill.idle { background:rgba(0,0,128,0.10); color:var(--ea-akzent,#000080); }
  .pill.off { background:var(--ea-tr,rgba(0,0,0,0.08)); color:var(--ea-text,#555); }
  .chips { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; justify-content:center; }
  .chip { font-size:11px; border-radius:10px; padding:2px 8px; display:inline-flex; align-items:center; gap:4px; cursor:pointer; }
  .chip ha-icon { --mdc-icon-size:13px; }
  .chip.ok { background:rgba(27,122,27,0.10); color:#1b7a1b; }
  .chip.err { background:rgba(198,40,40,0.18); color:#a11a1a; font-weight:700; }
  .rule { font-size:11px; opacity:.8; margin-top:10px; line-height:1.45; text-align:center; }
  .gauge { height:8px; border-radius:4px; background:rgba(0,0,0,0.08); position:relative; margin:6px 0 2px; overflow:visible; background:var(--ea-tr,rgba(0,0,0,0.08)) !important; }
  .gauge > div { height:100%; border-radius:4px; background:var(--ea-akzent,#000080); }
  .gauge i { position:absolute; top:-3px; width:2px; height:14px; background:#a11a1a; }
  .legend { gap:12px; }
  .legend i { height:12px; border-radius:3px; } svg text { fill:var(--ea-schrift); }
  .big { display:flex; align-items:baseline; justify-content:center; gap:10px; margin:2px 0 10px; }
  .big .v { font-size:30px; font-weight:700; font-variant-numeric:tabular-nums; }
  .big .l { font-size:12px; opacity:.7; }
  .compact .val { font-size:18px; }
  .compact .row { grid-template-columns: 22px 1fr auto; gap:8px; padding:7px 9px; }
  .compact .row .kwh { display:none; }
  .compact .big .v { font-size:24px; }
`;

/* Geruest, Abfrage und Zeichnen stehen im Kern: Base = nur aktuelle Zustaende, Daten = mit Statistik */
const AQ = (Grund) => class extends Grund { static get baseCss() { return STYLE; } static get defaults() { return { ...DEF, heizer: HEIZER_DEF }; } };
class Base extends AQ(REG.util.GlassBase) {
  update() { this.box.innerHTML = this._html(this._hass, this._compact()); }
}
class Daten extends AQ(REG.util.DatenMod) {
  static get live() { return 60e3; }
  draw(compact) { return this._html(this._hass, compact); }
}

/* ---------- aq-hero ---------- */
class Hero extends Base {
  _html(h, compact) {
    const c = this._config, heat = heaters(c), fW0 = pw(h, c.filter_w), wMiss = [];
    if (isSet(c.filter_w) && fW0 == null) wMiss.push("Filter");
    let tot = fW0 || 0, totOk = fW0 != null, heating = 0, armed = 0, heute = 0, heuteOk = false; const hMiss = [];
    heat.forEach((x) => { const w0 = pw(h, x.w), w = w0 || 0; if (isSet(x.w) && w0 == null) wMiss.push(x.name); if (w0 != null) totOk = true; tot += w; if (on(h, x.sw)) armed++; if (w > 1) heating++; const k = kwh(h, x.heute); if (k != null) { heute += k; heuteOk = true; } else if (isSet(x.heute)) hMiss.push(x.name); });
    const errs = [];
    if (on(h, c.leck)) errs.push("Wasser erkannt!");
    /* nicht erreichbar ist kein "alles ok" */
    if (na(h, c.leck)) errs.push("Lecksensor nicht erreichbar");
    if (na(h, c.pumpe)) errs.push("Pumpe nicht erreichbar");
    if (na(h, c.filter)) errs.push("Filter-Steckdose nicht erreichbar");
    heat.forEach((x) => { if (na(h, x.sw)) errs.push(`${esc(x.name)} nicht erreichbar`); });   /* v1.3.4: war "Alles in Ordnung" */
    PUMP_FLAGS.forEach(([s, l]) => { if (isSet(c.pumpe_prefix) && on(h, c.pumpe_prefix + s)) errs.push(`Pumpe: ${l}`); });
    heat.forEach((x) => HEAT_FLAGS.forEach(([s, l]) => { if (isSet(x.prefix) && on(h, x.prefix + s)) errs.push(`${esc(x.name)}: ${l}`); }));
    if (st(h, c.pumpe) === "off") errs.push("Pumpe aus");
    if (st(h, c.filter) === "off") errs.push("Filter-Steckdose aus");
    /* v1.3.4: nur nennen, was auch eingetragen ist */
    const gut = [isSet(c.pumpe) || isSet(c.pumpe_prefix) ? "Pumpe" : "", isSet(c.filter) ? "Filter" : "", heat.some((x) => isSet(x.sw) || isSet(x.prefix)) ? "Heizung" : ""].filter(Boolean);
    const gutTxt = [gut.length ? `${gut.length > 1 ? `${gut.slice(0, -1).join(", ")} und ${gut[gut.length - 1]}` : gut[0]} ohne Störung` : "", isSet(c.leck) ? "kein Wasser am Boden" : ""].filter(Boolean).join(", ");
    const banner = !errs.length && !gutTxt ? "" : errs.length ? `<div class="banner alarm"><ha-icon icon="mdi:alert"></ha-icon>${errs.join(" · ")}</div>`
      : `<div class="banner ok"><ha-icon icon="mdi:check-circle"></ha-icon>Alles in Ordnung${compact ? "" : ` – ${gutTxt}`}</div>`;
    const plan = h.states[c.pumpe_plan] ? h.states[c.pumpe_plan].attributes.schedule : null;
    const slot = planAn(h, c) ? slotNow(plan) : null, modus = st(h, c.pumpe_modus), off = st(h, c.pumpe) === "off";
    const pumpVal = na(h, c.pumpe) ? "–" : off ? "aus" : slot ? fmt(planW(slot)) : fmt(num(h, c.pumpe_drehzahl));
    const nextSlot = slot && Array.isArray(plan) ? slotNext(plan, slot) : null;
    const pumpCmp = on(h, c.pumpe_fuetter) ? `<span class="warm">Fütterungsmodus aktiv</span>`
      : `${!planAn(h, c) ? "Zeitplan aus" : modus === "auto" ? "Zeitplan" : esc(ztext(h, c.pumpe_modus))}${nextSlot ? ` · ab ${uhr(nextSlot.start)} ${fmt(planW(nextSlot))} %` : ""}`;
    const t = num(h, c.temp), f = num(h, c.feuchte), leckBatt = num(h, c.leck_batt), sBatt = num(h, c.sensor_batt);
    const hNa = heat.every((x) => num(h, x.w) == null && (na(h, x.sw) || !isSet(x.sw)));   /* kein Heizer meldet sich: keine "0 von 0" */
    const tile = (ent, icon, title, val, unit, cmp) => `<div class="tile" data-entity="${esc(ent)}">
      <h4><ha-icon icon="${icon}"></ha-icon>${title}</h4><div class="val">${val}<small>${unit}</small></div><div class="cmp">${cmp}</div></div>`;
    return `<div class="title"><ha-icon icon="mdi:fishbowl-outline"></ha-icon>Aquarium</div>${banner}
      <div class="big"><span class="v">${W_(totOk ? tot : null)}</span><span class="l">Gesamtleistung jetzt${ohne(wMiss)}</span></div>
      <div class="tiles">
        ${isSet(c.pumpe) || isSet(c.pumpe_plan) || isSet(c.pumpe_drehzahl) ? tile(c.pumpe, "mdi:pump", compact ? "Pumpe" : "Strömungspumpe", pumpVal, off ? "" : "%", pumpCmp) : ""}
        ${isSet(c.filter) || isSet(c.filter_w) ? tile(isSet(c.filter_w) ? c.filter_w : c.filter, "mdi:air-filter", "Filter", isSet(c.filter_w) ? fmt(fW0, 1) : st(h, c.filter) === "on" ? "an" : st(h, c.filter) === "off" ? "aus" : "–", isSet(c.filter_w) ? "W" : "",
          !isSet(c.filter) || !isSet(c.filter_w) ? "" : st(h, c.filter) === "on" ? `<span class="good">Steckdose an</span>` : na(h, c.filter) ? "Steckdose –" : `<span class="bad">Steckdose aus</span>`) : ""}
        ${heat.length ? tile(dleOf(heat).sw, "mdi:thermometer-water", "Heizung", hNa ? "–" : `${heating}`, hNa ? "" : ` von ${armed} heizt`, heuteOk ? `heute ${fmt(heute, 2)} kWh${ohne(hMiss)}` : "–") : ""}
        ${isSet(c.temp) || isSet(c.feuchte) ? tile(isSet(c.temp) ? c.temp : c.feuchte, "mdi:thermometer", compact ? "Klima" : "Sensor am Becken", isSet(c.temp) ? fmt(t, 1) : fmt(f, 0), isSet(c.temp) ? "°C" : "%",
          [isSet(c.temp) && isSet(c.feuchte) ? `${fmt(f, 0)} % rel. Feuchte` : "", isSet(c.sensor_batt) && sBatt != null && sBatt < 25 ? `<span class="bad">Batterie ${fmt(sBatt)} %</span>` : ""].filter(Boolean).join(" · ")) : ""}
        ${isSet(c.leck) ? tile(c.leck, "mdi:water-alert", "Leckage", na(h, c.leck) ? "–" : on(h, c.leck) ? "Wasser!" : "trocken", "",
          isSet(c.leck_batt) ? `Batterie ${fmt(leckBatt)} %${leckBatt != null && leckBatt < 25 ? ` <span class="bad">· wechseln</span>` : ""}` : "") : ""}
      </div>
      <div class="sub">Kachel antippen öffnet die Details</div>`;
  }
}

/* ---------- aq-heat ---------- */
class Heat extends Base {
  _html(h, compact) {
    const c = this._config, heat = heaters(c), an = Number(c.akku_an), aus = Number(c.akku_aus);
    let sumW = 0, sumK = 0, wNa = 0;
    const rows = heat.map((x) => {
      const o = on(h, x.sw), w = pw(h, x.w), k = kwh(h, x.heute);
      sumW += w || 0; if (isSet(x.w) && w == null) wNa++; if (k != null) sumK += k;
      const heats = o && w != null && w > 1;
      const swNa = na(h, x.sw);
      const pill = swNa ? `<span class="pill off">nicht erreichbar</span>` : !o ? `<span class="pill off">aus</span>` : heats ? `<span class="pill on">heizt</span>` : `<span class="pill idle">bereit</span>`;
      const flags = HEAT_FLAGS.filter(([s]) => isSet(x.prefix) && on(h, x.prefix + s)).map(([, l]) => l);
      const desc = flags.length ? `<span class="bad">⚠ ${flags.join(", ")}</span>` : x.key === "not" ? "springt ein, wenn alle anderen aus sind"
        : x.key === "dle" ? "Zeitfenster + Akku-Überschuss" : swNa ? "keine Rückmeldung" : o ? "Thermostat regelt selbst" : "abgeschaltet";
      return `<div class="row" data-entity="${esc(x.sw)}"><ha-icon icon="${esc(x.icon)}" style="color:${heats ? esc(x.color) : o ? "var(--ea-akzent,#000080)" : "#888"}"></ha-icon>
        <div><div class="nm">${esc(x.name)}${pill}</div><div class="ds">${desc}</div></div>
        <div class="pw">${W_(w)}</div><div class="kwh">${k != null ? fmt(k, 2) + " kWh heute" : isSet(x.heute) ? "– kWh heute" : ""}</div></div>`;
    }).join("");
    const wOk = heat.some((x) => num(h, x.w) != null), kOk = heat.some((x) => num(h, x.heute) != null), dle = heat.find((x) => x.key === "dle" && isSet(x.sw)), not = heat.find((x) => x.key === "not");
    const dNa = dle && na(h, dle.sw), akOn = isSet(c.akku);
    const ak = kwh(h, c.akku), max = Math.max(an * 1.6, ak || 0, 1), hr = new Date().getHours(), fv = Number(c.fenster_von ?? 10), fb = Number(c.fenster_bis ?? 20), inWin = fv < fb ? hr >= fv && hr < fb : hr >= fv || hr < fb, fz = `${fv}–${fb} Uhr`, dleOn = on(h, dleOf(heat).sw);
    const grund = inWin ? `festes Zeitfenster ${fz}` : ak != null && ak >= an ? `Akku ≥ ${fmt(an)} kWh`
      : !akOn ? `außerhalb ${fz}` : dleOn ? "Akku-Überschuss (Hysterese)" : ak == null ? `außerhalb ${fz}, Akku ohne Daten` : `außerhalb ${fz}, Akku unter ${fmt(an)} kWh`;
    return `<div class="title"><ha-icon icon="mdi:thermometer-water"></ha-icon>Heizung</div>
      <div class="rows">${rows}</div>
      <div class="big" style="margin-top:10px"><span class="v" style="font-size:22px">${W_(wOk ? sumW : null)}</span><span class="l">jetzt · ${fmt(kOk ? sumK : null, 2)} kWh heute${wNa ? ` <span class="bad">· ${wNa} ohne Leistungswert</span>` : ""}</span></div>
      ${isSet(c.akku) ? `<div data-entity="${esc(c.akku)}" style="cursor:pointer">
        <div style="display:flex;justify-content:space-between;font-size:12px"><span>Akku-Restkapazität</span><b>${fmt(ak, 1)} kWh</b></div>
        <div class="gauge"><div style="width:${Math.min(100, ((ak || 0) / max) * 100).toFixed(1)}%"></div>
          <i style="left:${((an / max) * 100).toFixed(1)}%" title="an ab ${an} kWh"></i>
          <i style="left:${((aus / max) * 100).toFixed(1)}%;background:#888" title="aus unter ${aus} kWh"></i></div>
      </div>` : ""}
      ${dle || not ? `<div class="rule">${!dle ? "" : dNa ? "Durchlauferhitzer nicht erreichbar.<br>" : `Durchlauferhitzer ist <b>${dleOn ? "freigegeben" : "gesperrt"}</b> – ${grund}.<br>`}
        ${compact || !dle ? "" : akOn ? `Regel: ${fz} immer an, sonst an ab ${fmt(an)} kWh, aus unter ${fmt(aus)} kWh Akku. ` : `Regel: ${fz} an, sonst aus. `}${not ? `Notstab übernimmt, wenn ${heat.length === 4 ? "alle drei" : "alle anderen"} aus sind.` : ""}</div>` : ""}`;
  }
}

/* ---------- aq-pump ---------- */
class Pump extends Base {
  _html(h, compact) {
    const c = this._config, ps = h.states[c.pumpe_plan];
    const plan = ps && Array.isArray(ps.attributes.schedule) ? ps.attributes.schedule : [];
    const slot = planAn(h, c) ? slotNow(plan) : null, off = st(h, c.pumpe) === "off", pNa = fehlt(REG.util.st(h, c.pumpe));
    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    const W = this._breite(280, 900, 500), H = 92, pT = 8, pB = 18, plotH = H - pT - pB;
    const X = (m) => (m / 1440) * W, Y = (v) => pT + plotH - (v / 100) * plotH;
    let g = "";
    [25, 50, 75, 100].forEach((v) => (g += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.08"/>`));
    const segs = [];
    plan.forEach((s) => { if (s.start <= s.end) segs.push([s.start, s.end, s]); else { segs.push([s.start, 1440, s]); segs.push([0, s.end, s]); } });
    segs.forEach(([a, b, s]) => {
      const v = s.mode === "stop" ? 0 : s.value, col = s.mode === "feeding" ? "#c45a00" : "#000080";
      g += `<rect x="${X(a)}" y="${Y(v)}" width="${Math.max(1, X(b) - X(a))}" height="${Y(0) - Y(v)}" fill="${col}" fill-opacity="${slot === s ? 0.55 : 0.28}" rx="2"><title>${uhr(s.start)}–${uhr(s.end)}: ${s.mode === "stop" ? "Stopp" : v + " %"}</title></rect>`;
    });
    if (!plan.length) g += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" style="font-size:12px;opacity:.6">kein Zeitplan verfügbar</text>`;
    for (let hh = 0; hh <= 24; hh += compact ? 6 : 3) g += `<text x="${Math.min(W - 12, Math.max(10, X(hh * 60)))}" y="${H - 4}" text-anchor="middle" style="font-size:10px;opacity:.7">${hh}</text>`;
    g += `<line x1="${X(nowM)}" x2="${X(nowM)}" y1="${pT - 4}" y2="${Y(0)}" stroke="#a11a1a" stroke-width="2"/><circle cx="${X(nowM)}" cy="${pT - 4}" r="3.5" fill="#a11a1a"/>`;
    const flags = PUMP_FLAGS.map(([s, l]) => { const fs = st(h, c.pumpe_prefix + s), bad = fs === "on", unk = !bad && fs !== "off";
      return `<span class="chip ${bad ? "err" : unk ? "" : "ok"}"${unk ? ' style="opacity:.6" title="keine Daten"' : ""} data-entity="${esc(c.pumpe_prefix + s)}"><ha-icon icon="${bad ? "mdi:alert" : unk ? "mdi:help" : "mdi:check"}"></ha-icon>${l}</span>`; }).join("");
    const nextSlot = slot ? slotNext(plan, slot) : null;
    return `<div class="title"><ha-icon icon="mdi:pump"></ha-icon>Strömungspumpe</div>
      <div class="tiles">
        <div class="tile" data-entity="${esc(c.pumpe)}"><h4><ha-icon icon="mdi:power"></ha-icon>Status</h4>
          <div class="val ${pNa ? "neutral" : off ? "bad" : "good"}">${pNa ? "–" : off ? "aus" : "läuft"}</div>
          <div class="cmp">${on(h, c.pumpe_fuetter) ? `<span class="warm">Fütterungsmodus</span>` : "Modus: " + esc(ztext(h, c.pumpe_modus))}</div></div>
        <div class="tile" data-entity="${esc(c.pumpe_plan)}"><h4><ha-icon icon="mdi:speedometer"></ha-icon>Drehzahl jetzt</h4>
          <div class="val">${off || pNa ? "–" : slot ? fmt(planW(slot)) : fmt(num(h, c.pumpe_drehzahl))}<small>%</small></div>
          <div class="cmp">${nextSlot ? `ab ${uhr(nextSlot.start)} → ${fmt(planW(nextSlot))} %` : planAn(h, c) ? "laut Zeitplan" : "Zeitplan aus – feste Drehzahl"}</div></div>
        ${isSet(c.filter_w) ? `<div class="tile" data-entity="${esc(c.filter_w)}"><h4><ha-icon icon="mdi:flash"></ha-icon>Filter-Steckdose</h4>
          <div class="val">${fmt(pw(h, c.filter_w), 1)}<small>W</small></div><div class="cmp">Leistung jetzt</div></div>` : ""}
      </div>
      <div style="margin-top:12px;font-size:12px;font-weight:600;text-align:center">Tagesprofil</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>
      ${isSet(c.pumpe_prefix) ? `<div class="chips">${flags}</div>` : ""}
      <div class="sub">Profil läuft in der Pumpe selbst – fällt HA oder die Cloud aus, pumpt sie unverändert weiter</div>`;
  }
}

/* ---------- aq-power: Leistung gestapelt (History) ---------- */
class Power extends Daten {
  static get grenzen() { return { stunden: [1, 744, 24] }; }
  static get defaults() { return { ...super.defaults, stunden: 24 }; }
  static get alle() { return 5 * 60e3; }
  static get laden() { return "Lade Verlauf…"; }
  async _frage() {
    const ids = series(this._config, "w").map((s) => s.id), end = new Date(), start = new Date(end.getTime() - this._config.stunden * 3600e3);
    const st = await statistik(this._hass, { ids, von: start, bis: end, raster: "5minute", typen: ["mean"], einheiten: { power: "W" } });
    let tail = start.getTime();
    for (const id of ids) { const r = (st[id] || []).filter((x) => x.mean != null); if (r.length) tail = Math.max(tail, r[r.length - 1].end); }
    const noSt = ids.filter((id) => !(st[id] || []).some((x) => x.mean != null)), withSt = ids.filter((id) => !noSt.includes(id));
    const hq = (from, list) => historie(this._hass, list, from, end, (id) => fW(this._hass, id));
    const [hAll, hTail] = await Promise.all([hq(start.getTime(), noSt), hq(Math.min(tail, end.getTime() - 60e3), withSt)]);
    return { roh: { ...hTail, ...hAll }, st, tail, span: [start.getTime(), end.getTime()] };
  }
  _html(h, compact) {
    const D = this._raw, ser = series(this._config, "w"), [t0, t1] = D.span, N = Math.max(1, Math.min(compact ? 144 : 288, Math.round((t1 - t0) / 300e3))), step = (t1 - t0) / N;
    /* v1.2.0: Legende klickbar – ausgeblendete Geraete tragen nichts zum Stapel bei */
    const L = REG.util.leg; L.init(this, this._config, ser.map((s) => s.name)); const vis = (k) => !L.aus(this, k);
    /* Stufenfunktion; unavailable/unknown oder kein Wert = null (Luecke) */
    const valsAll = ser.map((s) => {
      const pts = D.roh[s.id] || [];
      const out = new Array(N).fill(null);
      let j = 0, cur = null;
      for (let i = 0; i < N; i++) {
        const t = t0 + (i + 0.5) * step;
        while (j < pts.length && pts[j].t <= t) { cur = pts[j].v == null ? null : Math.max(0, pts[j].v); j++; }
        out[i] = cur;
      }
      /* Statistik-Abschnitte (5-Min-Mittel); Abschnitte nach dem Statistik-Ende bleiben aus der Historie */
      const sr = (D.st[s.id] || []).filter((r) => r.mean != null);
      if (sr.length) {
        const sm = new Array(N).fill(0), ct = new Array(N).fill(0), tail = D.tail || t0;
        for (const r of sr) { const k = Math.floor((r.start - t0) / step); if (k >= 0 && k < N) { sm[k] += Math.max(0, r.mean); ct[k]++; } }
        for (let i = 0; i < N; i++) { if (t0 + (i + 0.5) * step >= tail && out[i] != null) continue; out[i] = ct[i] ? sm[i] / ct[i] : null; }
      }
      return out;
    });
    const vals = valsAll.map((v, k) => (vis(k) ? v : v.map(() => null)));
    const stack = []; let max = 1;
    for (let i = 0; i < N; i++) { let acc = 0; stack[i] = vals.map((v) => (acc += v[i] || 0)); max = Math.max(max, acc); }
    const W = this._breite(300, 1400, 640), H = compact ? 200 : Math.min(300, Math.max(220, W * 0.3));
    const pL = compact ? 34 : 42, pR = 8, pT = 10, pB = 22, pw = W - pL - pR, ph = H - pT - pB;
    const { schritt: stp, max: tmax, stellen } = dia.skala(max, 4, 1.05);
    const X = (i) => pL + (i / N) * pw, Y = (v) => pT + ph - (v / tmax) * ph;
    let g = "";
    for (let v = 0; v <= tmax + 1e-9; v += stp) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.10"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end" style="font-size:10px">${fmt(v, stellen)}</text>`;
    /* je Serie ein Band zwischen Unter- und Oberkante; Luecken der Serie unterbrechen das Band */
    for (let k = ser.length - 1; k >= 0; k--) {
      let d = "", i = 0;
      while (i < N) {
        if (vals[k][i] == null) { i++; continue; }
        let e = i; while (e < N && vals[k][e] != null) e++;
        const lo = (q) => (k ? stack[q][k - 1] : 0);
        let top = "", bot = "";
        for (let q = i; q < e; q++) top += `${q === i ? "M" : "L"}${X(q).toFixed(1)},${Y(stack[q][k]).toFixed(1)}L${X(q + 1).toFixed(1)},${Y(stack[q][k]).toFixed(1)}`;
        for (let q = e - 1; q >= i; q--) bot += `L${X(q + 1).toFixed(1)},${Y(lo(q)).toFixed(1)}L${X(q).toFixed(1)},${Y(lo(q)).toFixed(1)}`;
        d += top + bot + "Z";
        i = e;
      }
      if (d) g += `<path d="${d}" fill="${ser[k].color}" fill-opacity="${k === 0 ? 0.35 : 0.55}" stroke="none"/>`;
    }
    /* Spalten ohne irgendeinen Wert markieren */
    for (let i = 0; i < N; i++) if (vals.every((v) => v[i] == null)) g += `<rect x="${X(i).toFixed(1)}" y="${pT}" width="${(X(i + 1) - X(i)).toFixed(2)}" height="${ph}" style="fill:var(--ea-schrift)" fill-opacity="0.05"/>`;
    const hrs = (t1 - t0) / 3600e3, every = hrs <= 24 ? (compact ? 6 : 3) : compact ? 12 : 6;
    const first = new Date(t0); first.setMinutes(0, 0, 0); first.setHours(first.getHours() + 1);
    for (let t = first.getTime(); t < t1; t += 3600e3) {
      const d = new Date(t); if (d.getHours() % every) continue;
      const x = pL + ((t - t0) / (t1 - t0)) * pw;
      g += `<line x1="${x}" x2="${x}" y1="${pT}" y2="${pT + ph}" style="stroke:var(--ea-schrift)" stroke-opacity="0.06"/><text x="${x}" y="${H - 6}" text-anchor="middle" style="font-size:10px">${String(d.getHours()).padStart(2, "0")}:00</text>`;
    }
    const per = Math.max(1, Math.round(1800e3 / step));
    for (let i = 0; i < N; i += per) {
      const tt = new Date(t0 + i * step), lines = ser.map((s, k) => (vis(k) ? `${esc(s.name)}: ${W_(vals[k][i])}` : "")).filter(Boolean).join("\n");
      g += `<rect x="${X(i)}" y="${pT}" width="${X(Math.min(N, i + per)) - X(i)}" height="${ph}" fill="transparent"><title>${uhr(tt.getHours() * 60 + tt.getMinutes())}\n${lines}\nSumme: ${W_(vals.some((v) => v[i] != null) ? stack[i][ser.length - 1] : null)}</title></rect>`;
    }
    const avg = valsAll.map(schnitt);
    const legend = ser.map((s, k) => `<span${L.attr(this, k)}><i style="background:${esc(s.color)};opacity:${k === 0 ? 0.6 : 0.8}"></i>${esc(s.name)} Ø ${W_(avg[k])}</span>`).join("");
    return `<div class="title"><ha-icon icon="mdi:chart-areaspline"></ha-icon>Leistung letzte ${fmt(hrs)} h</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>
      <div class="legend">${legend}</div>
      <div class="sub">gestapelt · Lücken = Gerät nicht erreichbar${compact ? "" : " · Maus über den Graphen zeigt die Werte je halbe Stunde"} · aktualisiert alle 5 Minuten</div>`;
  }
}

/* ---------- aq-week: Energie je Tag (Statistik) ---------- */
class Week extends Daten {
  static get grenzen() { return { tage: [1, 92, 7] }; }
  static get defaults() { return { ...super.defaults, stunden: 24, tage: 7 }; }   /* stunden steckt im Merkschluessel der Legende */
  static get alle() { return 15 * 60e3; }
  static get laden() { return "Lade Statistik…"; }
  _faellig() { return !!this._raw && this._raw.tag !== new Date().toDateString() && this._alt(60e3); }   /* v1.3.4: neuer Tag -> neu laden */
  async _frage() {
    const s = new Date(), tag = s.toDateString(); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - (this._config.tage - 1));
    const data = await statistik(this._hass, { ids: series(this._config, "e").map((x) => x.id), von: s, raster: "day", typen: ["change", "sum"], einheiten: { energy: "kWh" } });
    for (const id of Object.keys(data)) data[id] = sauber(data[id], s.getTime());   /* v1.4.0: Ruecksprung eines Zaehlers = Luecke, nicht 0 */
    return { data, start: s.getTime(), tag };   /* v1.3.4: Beginn erst mit den neuen Daten umstellen */
  }
  _html(h, compact) {
    const D = this._raw.data, tage = this._config.tage, ser = series(this._config, "e"), days = [];
    for (let i = 0; i < tage; i++) { const d = new Date(this._raw.start); d.setDate(d.getDate() + i); days.push(d); }
    const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    /* v1.2.0: Legende klickbar */
    const L = REG.util.leg; L.init(this, this._config, ser.map((s) => s.name)); const vis = (k) => !L.aus(this, k);
    const mehr = new Set();   /* v1.4.0: Tage, in denen auch der Verbrauch fehlender Tage steckt – zaehlen in der Summe, nicht im Schnitt */
    const valsAll = ser.map((s) => {
      const m = {};
      (D[s.id] || []).forEach((r) => { if (r.change == null) return; const d = new Date(r.start + 12 * 3600e3); if (r.auch != null) mehr.add(key(d)); m[key(d)] = (m[key(d)] || 0) + Math.max(0, r.change); });
      return days.map((d) => (key(d) in m ? m[key(d)] : null));
    });
    const vals = valsAll.map((v, k) => (vis(k) ? v : v.map(() => null)));
    const tot = days.map((_, i) => { const ok = vals.filter((v) => v[i] != null); return ok.length ? ok.reduce((a, v) => a + v[i], 0) : null; });
    const max = Math.max(0.1, ...tot.map((x) => x || 0));
    const W = this._breite(300, 1400, 640), H = compact ? 200 : 240, pL = compact ? 30 : 38, pR = 8, pT = 18, pB = 34, pw = W - pL - pR, ph = H - pT - pB;
    const { schritt: stp, max: tmax, stellen } = dia.skala(max, 4, 1.08);
    const Y = (v) => pT + ph - (v / tmax) * ph, bw = pw / tage, gap = Math.min(14, bw * 0.25), jede = Math.ceil(26 / bw);   /* v1.3.4: viele Tage -> Beschriftung ausduennen */
    let g = "";
    for (let v = 0; v <= tmax + 1e-9; v += stp) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="0.10"/><text x="${pL - 4}" y="${Y(v) + 4}" text-anchor="end" style="font-size:10px">${fmt(v, stellen)}</text>`;
    const dec = max < 2 ? 2 : 1;
    days.forEach((d, i) => {
      const x = pL + i * bw + gap / 2, w = bw - gap, today = i === tage - 1;
      let acc = 0;
      ser.forEach((s, k) => {
        const v = vals[k][i];
        if (v == null || v <= 0) return;
        g += `<rect x="${x}" y="${Y(acc + v)}" width="${w}" height="${Y(acc) - Y(acc + v)}" fill="${esc(s.color)}" fill-opacity="${today ? 0.45 : 0.75}" rx="2"/>`;
        acc += v;
      });
      const lines = ser.map((s, k) => (vis(k) ? `${esc(s.name)}: ${vals[k][i] == null ? "keine Daten" : fmt(vals[k][i], 2) + " kWh"}` : "")).filter(Boolean).join("\n");
      g += `<rect x="${x}" y="${pT}" width="${w}" height="${ph}" fill="transparent"><title>${d.toLocaleDateString("de-DE")}${today ? " (läuft)" : ""}\n${lines}\nSumme: ${tot[i] == null ? "–" : fmt(tot[i], 2) + " kWh"}</title></rect>`;
      if ((tage - 1 - i) % jede) return;
      g += `<text x="${x + w / 2}" y="${(tot[i] == null ? Y(0) : Y(tot[i])) - 4}" text-anchor="middle" style="font-size:${compact ? 9 : 10}px;font-weight:700;opacity:${tot[i] == null ? 0.45 : 1}">${tot[i] == null ? "–" : fmt(tot[i], dec)}</text>`;
      g += `<text x="${x + w / 2}" y="${H - 18}" text-anchor="middle" style="font-size:10px;font-weight:${today ? 700 : 400}">${today ? "heute" : WTAG[d.getDay()]}</text>`;
      g += `<text x="${x + w / 2}" y="${H - 5}" text-anchor="middle" style="font-size:9px;opacity:.6">${d.getDate()}.${d.getMonth() + 1}.</text>`;
    });
    const full = tot.slice(0, -1).filter((x, i) => x != null && !mehr.has(key(days[i]))), avg = schnitt(full);
    const sums = valsAll.map((v) => (v.some((x) => x != null) ? v.reduce((a, b) => a + (b || 0), 0) : null)), all = sums.some((x) => x != null) ? sums.reduce((a, b) => a + (b || 0), 0) : null;
    const missing = tot.filter((x) => x == null).length, rk = hinweise(ser.map((s) => [s.name, [rueckText(D[s.id], "kWh"), lueckText(D[s.id])].filter(Boolean).join(" · ")]));
    const legend = ser.map((s, k) => `<span${L.attr(this, k)}><i style="background:${esc(s.color)};opacity:.8"></i>${esc(s.name)} ${fmt(sums[k], 1)} kWh${all > 0 && !compact ? ` (${fmt((sums[k] / all) * 100)} %)` : ""}</span>`).join("");
    return `<div class="title"><ha-icon icon="mdi:chart-bar-stacked"></ha-icon>Energie je Tag</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${g}</svg>
      <div class="legend">${legend}</div>
      <div class="sub">${tage} Tage gesamt ${fmt(all, 1)} kWh · Ø ${fmt(avg, 2)} kWh je vollem Tag${avg != null && !compact ? ` ≈ ${fmt(avg * 365)} kWh/Jahr` : ""}${missing ? ` · ${missing} Tag${missing > 1 ? "e" : ""} ohne Daten` : ""}</div>${hinwZeile(rk)}`;
  }
}

/* ======================= Anmeldung beim Atlas ======================= */
const { f, NUM, TXT, OBJ } = REG.util.feld, E = (n, l, domain) => f(n, l, { entity: { domain } }), N = (n, l, min, max, step) => f(n, l, NUM(min, max, step)), T_ = (n, l) => f(n, l, TXT);
const HEIZER = f("heizer", "Heizer (je Gerät: Schalter, Leistung, Energie …)", OBJ);
const LIST = [
  ["aq-hero", Hero, "Aquarium: Status", [E("temp", "Temperatur", "sensor"), E("feuchte", "Luftfeuchte", "sensor"), E("sensor_batt", "Batterie Temperatursensor", "sensor"),
    E("leck", "Lecksensor", "binary_sensor"), E("leck_batt", "Batterie Lecksensor", "sensor"),
    E("pumpe", "Pumpe Ein/Aus", "switch"), E("pumpe_plan", "Pumpen-Zeitplan", "sensor"), E("pumpe_modus", "Pumpen-Modus", "select"),
    E("pumpe_drehzahl", "Pumpen-Drehzahl", "number"), E("pumpe_fuetter", "Fütterungsmodus", "switch"), T_("pumpe_prefix", "Präfix der Pumpen-Fehler-Sensoren"),
    E("filter", "Filter-Steckdose", "switch"), E("filter_w", "Filter-Leistung", "sensor"), HEIZER]],
  ["aq-heat", Heat, "Aquarium: Heizung", [E("akku", "Akku-Restkapazität", "sensor"), N("akku_an", "Akku-Schwelle an (kWh)", 0, 60, 0.5), N("akku_aus", "Akku-Schwelle aus (kWh)", 0, 60, 0.5),
    N("fenster_von", "Zeitfenster Durchlauferhitzer: von (Uhr)", 0, 24, 1), N("fenster_bis", "Zeitfenster Durchlauferhitzer: bis (Uhr)", 0, 24, 1), HEIZER]],
  ["aq-pump", Pump, "Aquarium: Pumpe", [E("pumpe", "Pumpe Ein/Aus", "switch"), E("pumpe_plan", "Zeitplan-Sensor", "sensor"), E("pumpe_modus", "Modus", "select"),
    E("pumpe_drehzahl", "Drehzahl", "number"), E("pumpe_fuetter", "Fütterungsmodus", "switch"), E("filter_w", "Filter-Leistung", "sensor"),
    T_("pumpe_prefix", "Präfix der Fehler-Sensoren")]],
  ["aq-power", Power, "Aquarium: Leistung", [E("filter_w", "Filter-Leistung", "sensor"), N("stunden", "Zeitraum (Stunden)", 6, 72, 6), HEIZER]],
  ["aq-week", Week, "Aquarium: Energie je Tag", [E("filter_e", "Filter-Energie", "sensor"), N("tage", "Anzahl Tage", 3, 31, 1), HEIZER]],
];
const HL = { sw: "Schalter (Ein/Aus)", w: "Leistung (W)", heute: "Energie heute (kWh-Sensor)", e: "Energiezähler gesamt (kWh)",
  prefix: "Präfix der Fehler-Sensoren", stab1: "Heizstab 1", stab2: "Heizstab 2", dle: "Durchlauferhitzer", not: "Notstab"  };
/* v1.3.4: Heizer-Felder mit Entitaets-Auswahl */
for (const [type, K, label, fields] of LIST) REG.melde(type, K, { label, fields }, type === "aq-pump" ? { req: ["pumpe"] } : { labels: HL, ent: ["sw", "w", "heute", "e"] });

});

/* ===== energie-atlas-netzwerk ===== */
/* energie-atlas-netzwerk – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, dia, esc, isSet, anySet, st, fehlt, num, unit, ztext, fmtN, hhmm, ohne, F_RATE, mbit, gb, schnitt } = REG.util;
const { ENT, ENTS, TXT, BOOL, NUM, OBJ, SEL, f } = REG.util.feld;
const C = { down: "#000080", up: "#e07000", ok: "#2e9d3a", warn: "#e0a000", bad: "#c0392b", off: "#9e9e9e", g1: "#2e9d3a", m100: "#e0a000" };
const toMbit = (v, u) => (v == null ? null : v * (F_RATE[u] || 1));
const fmtR = (v) => (v == null ? "–" : v >= 1000 ? `${fmtN(v / 1000, 2)} Gbit/s` : v >= 10 ? `${fmtN(v, 0)} Mbit/s` : v >= 1 ? `${fmtN(v, 1)} Mbit/s` : `${fmtN(v * 1000, 0)} kbit/s`);
const fmtRs = (v) => (v == null ? "–" : v >= 100 ? fmtN(v, 0) : v >= 10 ? fmtN(v, 1) : fmtN(v, 2));
const since = (iso) => {
  const t = Date.parse(iso); if (isNaN(t)) return "–";
  const s = (Date.now() - t) / 1000; if (s < 0) return "–";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} T ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
};
// Port-Info aus TP-Link-Bandbreitensensor
const port = (h, id) => {   /* null = kein Sensor eingetragen; na = Sensor ohne Daten (Link unbekannt, nicht "down") */
  if (!isSet(id)) return null;
  const s = st(h, id), a = (s && s.attributes) || {}, ls = String(a.link_status || ""), na = fehlt(s) || !ls;
  const speed = /1000M|1G/i.test(ls) ? 1000 : /100M/i.test(ls) ? 100 : /10M/i.test(ls) ? 10 : 0;
  const up = speed > 0 && !/down/i.test(ls) && !na;
  /* v1.3.5: viel = ab 1000 fehlerhaften Paketen oder ueber 0,01 % (oder keine Gesamtzahl bekannt) – vorher leuchtete schon 1 Fehler unter Milliarden rot */
  const err = (Number(a.rx_bad) || 0) + (Number(a.tx_bad) || 0), good = (Number(a.rx_good) || 0) + (Number(a.tx_good) || 0), ant = good ? err / (good + err) : null;
  return { up, speed, link: esc(ls), total: num(h, id), rx: a.rx_mbps ?? null, tx: a.tx_mbps ?? null,
    err, viel: err > 0 && (ant == null || ant > 1e-4 || err >= 1000), errTip: `${fmtN(err)} fehlerhafte Pakete${ant == null ? "" : ` von ${fmtN(good + err)} (${fmtN(ant * 100, 4)} %)`}`, enabled: a.state !== "Disabled", na };
};
const loadCol = (p) => (p == null ? C.off : p > 70 ? C.bad : p > 40 ? C.warn : C.ok);

const BASE_CSS = stil("grund", "werte", "diagramm", "legende", "balken", "pillen", "box") + `
  .tip { background: rgba(var(--ea-krgb,255,255,255),0.92); z-index:3; }
  .pills .pill, .sum .pill { white-space:normal; max-width:100%; box-sizing:border-box; overflow-wrap:anywhere; }   /* v1.3.4: lange Listen brechen um statt ueber die Karte zu ragen */
  .dot { display:inline-block; width:9px; height:9px; border-radius:50%; flex:none; }
  .dot.live { position:relative; } .dot.live::after { content:""; position:absolute; inset:0; border-radius:50%; background:rgba(46,157,58,.6); animation: npulse 2s infinite; }   /* v1.4.1: Ring ueber transform statt box-shadow */
  @keyframes npulse { 0% { transform:scale(1); opacity:1 } 70%,100% { transform:scale(2.55); opacity:0 } }
`;

class NetBase extends REG.util.GlassBase {
  static get baseCss() { return BASE_CSS; }
  static get throttle() { return 3000; }
}

/* ===================================================================== */
/* net-wan                                                                */
/* ===================================================================== */
class NetWan extends NetBase {
  static get grenzen() { return { hours: [1, 744, 24] }; }
  static get defaults() {
    return {
      name: "FRITZ!Box 5530 Fiber", wan: "", ip: "",
      download: "", upload: "",
      line_down: 1000, line_up: 500,
      today_down: "", today_up: "",
      lan_total: [""], devices: true, hours: 24,
    };
  }
  static get throttle() { return 2000; }
  static get css() {
    return `
    .top { display:grid; grid-template-columns: 1fr 1.6fr; gap:12px; align-items:stretch; }
    .compact .top { grid-template-columns: 1fr; }
    .st { padding:12px 14px; display:flex; flex-direction:column; gap:8px; }
    .net { display:flex; align-items:center; gap:10px; }
    .globe { width:52px; height:52px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex:none;
      background: radial-gradient(circle at 35% 30%, #fff, var(--c) 120%); box-shadow: 0 0 0 4px rgba(255,255,255,.3), 0 0 22px -4px var(--c); }
    .globe ha-icon { --mdc-icon-size:28px; color:#fff; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
    .nt { font-size:20px; font-weight:800; line-height:1.1; } .nt small { display:block; font-size:12px; font-weight:400; opacity:.7; }
    .rates { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
    .rate { padding:8px 10px; }
    .rate .v { font-size:22px; font-weight:800; line-height:1.1; } .rate .v small { font-size:12px; font-weight:600; opacity:.7; }
    .g3 { display:grid; grid-template-columns: repeat(3,1fr); gap:6px; }
    .ch { padding:10px 12px; }
    `;
  }
  update(force) {
    const h = this._hass, c = this._config;
    const chOn = isSet(c.download) || isSet(c.upload);
    if (this._dirty) {
      this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:web"></ha-icon>Internet</div>
        <div class="top"${chOn ? "" : ' style="grid-template-columns:1fr"'}><div class="inner st" id="st"></div>${chOn ? `<div class="inner ch"><div id="chart"><div class="load">Lade Verlauf…</div></div></div>` : ""}</div>`;
      REG.util.guardHTML(this.$("st"));   /* v1.3.4: unveraendertes HTML nicht alle 2 s neu aufbauen */
      this._dirty = false; if (this._res) this._draw();
    }
    const w0 = st(h, c.wan), w = fehlt(w0) ? null : w0, on = w && w.state === "on";
    const d = mbit(h, c.download), u = mbit(h, c.upload);
    const td = gb(h, c.today_down), tu = gb(h, c.today_up), lanI = [].concat(c.lan_total || []).filter(isSet);
    const lanV = lanI.map((id) => mbit(h, id)).filter((v) => v != null), lan = lanV.length ? lanV.reduce((a, v) => a + v, 0) : null;
    let dev = "";
    if (c.devices) {
      const tr0 = Object.keys(h.states).filter((k) => k.startsWith("device_tracker.") && st(h, k).attributes.source_type === "router"), tr = tr0.filter((k) => !fehlt(h.states[k])), weg = tr0.length - tr.length;
      const home = tr.filter((k) => h.states[k].state === "home").length, away = tr.filter((k) => h.states[k].state === "not_home").length;
      const wlan = tr.filter((k) => h.states[k].state === "home" && /WLAN/i.test(h.states[k].attributes.connection_type || "")).length;
      dev = `<div class="inner box"><span class="kl">Geräte online</span><span class="kv num">${tr.length ? home : "–"}</span><span class="kl num" style="font-size:10px">${!tr.length ? "keine Daten" : `${wlan ? wlan + " WLAN · " : ""}${away} abwesend${weg ? ` · ${weg} ohne Daten` : ""}`}</span></div>`;
    }
    const g3n = Math.max(1, [isSet(c.today_down), isSet(c.today_up), !!dev || anySet(c.lan_total)].filter(Boolean).length);
    this.$("st").innerHTML = `
      <div class="net"><div class="globe" style="--c:${on ? C.ok : w ? C.bad : C.off}"><ha-icon icon="${on ? "mdi:web-check" : "mdi:web-off"}"></ha-icon></div>
        <div class="nt" style="color:${on ? "#1b6b1b" : w ? "#a11a1a" : "var(--ea-text,#555)"}">${on ? "Online" : w ? "Offline" : "–"}<small style="color:var(--ea-schrift)">${c.name ? esc(c.name) + " · " : ""}seit ${w ? since(w.last_changed) : "–"}</small></div></div>
      ${isSet(c.ip) ? `<div class="kl num">Externe IP <b>${esc(ztext(h, c.ip))}</b></div>` : ""}
      <div class="rates">
        ${isSet(c.download) ? `<div class="inner rate"><span class="kl">⬇ Download</span><div class="v num" style="color:${C.down}">${fmtRs(d)} <small>Mbit/s</small></div>
          <div class="hb" style="margin-top:5px"><i style="width:${c.line_down ? Math.min(100, ((d || 0) / c.line_down) * 100) : 0}%;background:${C.down}"></i></div></div>` : ""}
        ${isSet(c.upload) ? `<div class="inner rate"><span class="kl">⬆ Upload</span><div class="v num" style="color:${C.up}">${fmtRs(u)} <small>Mbit/s</small></div>
          <div class="hb" style="margin-top:5px"><i style="width:${c.line_up ? Math.min(100, ((u || 0) / c.line_up) * 100) : 0}%;background:${C.up}"></i></div></div>` : ""}
      </div>
      <div class="g3" style="grid-template-columns:repeat(${g3n},1fr)">
        ${isSet(c.today_down) ? `<div class="inner box"><span class="kl">Heute ⬇</span><span class="kv num">${fmtN(td, 1)}</span><span class="kl" style="font-size:10px">GB</span></div>` : ""}
        ${isSet(c.today_up) ? `<div class="inner box"><span class="kl">Heute ⬆</span><span class="kv num">${fmtN(tu, 1)}</span><span class="kl" style="font-size:10px">GB</span></div>` : ""}
        ${dev || (anySet(c.lan_total) ? `<div class="inner box"><span class="kl">LAN-Last</span><span class="kv num">${fmtRs(lan)}</span><span class="kl" style="font-size:10px">Mbit/s${lan == null ? "" : ohne(lanI.filter((id) => num(h, id) == null).map((id) => (st(h, id) && st(h, id).attributes.friendly_name) || id))}</span></div>` : "")}
      </div>`;
    if (chOn) this._verlauf(force, (bis) => {   /* ohne eingetragene Raten kein Verlauf */
      this._units = { d: unit(h, c.download), u: unit(h, c.upload) };
      return this._stats([c.download, c.upload], this._t0, "5minute", ["mean", "max"], bis);
    }, c.hours);
  }
  _draw() {
    const box = this.$("chart"); if (this._leer(box)) return;
    const c = this._config, compact = this._compact(), bms = 300e3, t0 = this._t0.getTime(), n = Math.round((c.hours * 3600e3) / bms) + 1;
    const ser = (id, u, k) => dia.reihe(this._res[id], t0, bms, n, k, (v) => toMbit(v, u));
    const D0 = ser(c.download, this._units.d, "mean"), U0 = ser(c.upload, this._units.u, "mean"), Dm0 = ser(c.download, this._units.d, "max");
    /* v1.2.0: Legende klickbar – Download/Upload einzeln ausblendbar, Skala neu */
    const L = REG.util.leg, LN = [...(isSet(c.download) ? ["Download"] : []), ...(isSet(c.upload) ? ["Upload"] : [])]; L.init(this, c, LN);
    const li = (nm) => LN.indexOf(nm), vD = !L.aus(this, li("Download")), vU = !L.aus(this, li("Upload")), leer = new Array(n).fill(null);
    const D = vD ? D0 : leer, Dm = vD ? Dm0 : leer, U = vU ? U0 : leer;
    const F = dia.rahmen(Math.max(300, (this._w ? this._w * (compact ? 1 : 0.6) : 420) - 40), compact ? 170 : 200, 38, 4, 8, 20);
    const all = [...D, ...U, ...Dm].filter((v) => v != null);
    const raw = Math.max(1, ...all), stp = REG.util.stufe([1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => raw / s <= 5) || 2000, raw), mx = Math.ceil(raw / stp) * stp;
    const X = (i) => F.pL + (i / (n - 1)) * F.pw, Y = (v) => F.pT + F.ph - (v / mx) * F.ph;
    let g = dia.gitter(F, REG.util.achse(0, mx, stp), Y, String, 0.3) + dia.zeiten(F, t0, bms, n, X, compact ? 6 : 4, false, 5);
    const area = (a, col, op) => { const d = dia.flaeche(a, X, Y, Y(0)); return d ? `<path d="${d}" fill="${col}" fill-opacity="${op}"/>` : ""; };
    g += area(Dm, C.down, 0.08) + area(D, C.down, 0.22) + `<path d="${dia.linie(D, X, Y)}" fill="none" stroke="${C.down}" stroke-width="1.8"/>`;
    g += area(U, C.up, 0.18) + `<path d="${dia.linie(U, X, Y)}" fill="none" stroke="${C.up}" stroke-width="1.6"/>`;
    REG.util.guardHTML(box);
    box.innerHTML = `<div class="kl" style="text-align:center;margin-bottom:4px">Durchsatz ${c.hours} h · Mbit/s</div>
      ${dia.bild(F, g)}
      ${dia.legende([...(isSet(c.download) ? [{ name: `Download Ø ${fmtRs(schnitt(D0))} · Spitze ${fmtRs(Dm0.some((v) => v != null) ? Math.max(...Dm0.filter((v) => v != null)) : null)}`, farbe: C.down, attr: L.attr(this, li("Download")) }] : []), ...(isSet(c.upload) ? [{ name: `Upload Ø ${fmtRs(schnitt(U0))}`, farbe: C.up, attr: L.attr(this, li("Upload")) }] : [])])}`;
    dia.zeiger(box, F, n, X, (i) => (D[i] == null && U[i] == null ? "" :
      `<b>${REG.util.zeitTip(t0 + i * bms, (n - 1) * bms)}</b>${vD ? `<div><i style="background:${C.down}"></i>⬇ ${fmtR(D[i])} (Spitze ${fmtR(Dm[i])})</div>` : ""}${vU ? `<div><i style="background:${C.up}"></i>⬆ ${fmtR(U[i])}</div>` : ""}`));
  }
  getCardSize() { return 5; }
}

/* ===================================================================== */
/* net-topology                                                           */
/* ===================================================================== */
const P = () => "";
const TOPO = {
  name: "Internet", icon: "mdi:web", status: "",
  children: [{ name: "FRITZ!Box 5530", icon: "mdi:router-network", port: P(1), port_label: "P01",
    children: [{ name: "Hauptswitch", sub: "16-Port-Switch", icon: "mdi:switch", switch: true,
      children: [
        { name: "Home Assistant", icon: "mdi:home-assistant", port: P(2), port_label: "P02" },
        { name: "DB-Server", icon: "mdi:database", port: P(5), port_label: "P05" },
        { name: "NVR", icon: "mdi:cctv", port: P(3), port_label: "P03" },
        { name: "Sigenergy", icon: "mdi:home-battery", port: P(15), port_label: "P15" },
        { name: "Speicher 2", icon: "mdi:home-battery-outline", port: P(10), port_label: "P10" },
        { name: "Stromzähler", icon: "mdi:meter-electric", port: P(11), port_label: "P11" },
        { name: "PV-Zähler", icon: "mdi:solar-power", port: P(13), port_label: "P13" },
        { name: "Repeater", icon: "mdi:wifi", port: P(14), port_label: "P14" },
        { name: "Glasfaser 2", icon: "mdi:wan", port: P(16), port_label: "P16" },
        { name: "Glasfaser 3", sub: "5-Port-Switch", icon: "mdi:switch", switch: true, port: P(4), port_label: "P04",
          children: [
            { name: "Repeater", icon: "mdi:wifi", port: P(2, "_3"), port_label: "P02" },
            { name: "Switch 3", sub: "5-Port-Switch", icon: "mdi:switch", switch: true, port: P(5, "_3"), port_label: "P05",
              children: [
                { name: "Ecowitt", icon: "mdi:weather-partly-rainy", port: P(1, "_2"), port_label: "P01" },
                { name: "Repeater", icon: "mdi:wifi", port: P(3, "_2"), port_label: "P03" },
                { name: "Fire TV", icon: "mdi:television", port: P(4, "_2"), port_label: "P04" },
              ] },
          ] },
      ] }] }],
};
class NetTopology extends NetBase {
  static get defaults() { return { tree: TOPO, scale: 100, hide_idle: false }; }
  static get throttle() { return 2500; }
  static get css() {
    return `
    ul { list-style:none; margin:0; padding-left:20px; position:relative; }
    ul.root { padding-left:0; }
    li { position:relative; padding-left:16px; margin:2px 0; }
    ul.root > li { padding-left:0; }
    li::before { content:""; position:absolute; left:0; top:-2px; height:calc(1.05em + 12px); width:14px;
      border-left:2px solid var(--lc, rgba(0,0,0,.2)); border-bottom:2px solid var(--lc, rgba(0,0,0,.2)); border-bottom-left-radius:8px; }
    li::after { content:""; position:absolute; left:0; top:0; bottom:-4px; border-left:2px solid var(--ea-tr2,rgba(0,0,0,.2)); }
    li:last-child::after { display:none; }
    ul.root > li::before, ul.root > li::after { display:none; }
    .topo { container-type:inline-size; }
    @container (max-width: 400px) {   /* v1.3.4: tiefe Baeume ragten auf dem Handy rechts hinaus */
      ul { padding-left:8px; } li { padding-left:12px; } li::before { width:10px; }
      .nd { grid-template-columns: 20px minmax(52px,1fr) auto; gap:6px; } .nd ha-icon { --mdc-icon-size:17px; }
    }
    .nd { display:grid; grid-template-columns: 26px minmax(64px,1fr) auto; align-items:center; gap:8px; padding:5px 8px; border-radius:10px;
      background: rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) + 0.08)); border:1px solid rgba(var(--ea-rrgb,255,255,255),0.25); }
    .nd.sw { background: rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) + 0.22)); }
    .nd.dn { background: rgba(255,205,205,0.55); }
    .nd.idle, .nd.na { opacity:.62; }
    .nd ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
    .nd .nm { font-size:13px; font-weight:600; line-height:1.15; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .nd .nm small { font-weight:400; opacity:.65; font-size:11px; margin-left:4px; }
    @container (max-width: 400px) { .nd .nm { white-space:normal; overflow-wrap:anywhere; } }   /* v1.3.5: lange Namen waren abgeschnitten */
    .nd .r { text-align:right; font-size:12px; }   /* v1.3.4: bricht auf schmalen Karten um statt hinauszuragen */
    .nd .r b { font-size:13px; font-variant-numeric: tabular-nums; }
    .chip { display:inline-block; font-size:10px; font-weight:700; padding:1px 6px; border-radius:8px; margin-left:4px; color:#fff; vertical-align:1px; }
    .flow { position:absolute; left:0; top:-2px; width:2px; height:calc(1.05em + 12px); overflow:hidden; }
    .flow::before { content:""; position:absolute; inset:0; background: linear-gradient(var(--lc),var(--lc)) no-repeat top/2px 8px; animation: nflow var(--sp,2s) linear infinite; }
    @keyframes nflow { from { transform:translateY(-8px) } to { transform:translateY(100%) } }
    .bar { grid-column: 2 / 4; height:3px; border-radius:2px; background: var(--ea-tr,rgba(0,0,0,0.08)); overflow:hidden; margin-top:-2px; }
    .bar i { display:block; height:100%; border-radius:2px; }
    .sum { display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-top:10px; }
    `;
  }
  _node(n, h, c, stat) {
    const p = n.port ? port(h, n.port) : null;
    let cls = "", lc = "rgba(0,0,0,.25)", right = "", flow = "", bar = "";
    if (n.status) {   /* v1.3.4: unavailable/unknown/fehlt = grau "keine Daten" statt rot */
      const s0 = st(h, n.status), na = fehlt(s0), on = !na && s0.state === "on";
      right = `<span class="dot ${on ? "live" : ""}" style="background:${on ? C.ok : na ? C.off : C.bad}"${na ? ' title="keine Daten"' : ""}></span>`;
      if (!on && !na) cls = "dn";
    }
    if (n.port) {
      stat.n++;
      if (!p || p.na) { cls = "na"; right = `<span class="kl">kein Wert</span>`; stat.na.push(esc(n.name)); }   /* v1.3.4: ohne Daten ist nicht "down" */
      else if (!p.up) { cls = "dn"; lc = C.bad; right = `<b style="color:#a11a1a">Link down</b>`; stat.bad.push(esc(n.name)); }
      else {
        const t = p.total || 0, pct = (t / (c.scale || 100)) * 100;
        lc = p.speed >= 1000 ? C.g1 : C.m100;
        if (t < 0.05) cls = "idle";
        if (p.viel) stat.err.push(`${esc(n.name)} (${p.err})`);
        stat.sum += t; stat.up++;
        right = `<b>${fmtRs(t)}</b> <span class="kl">Mbit/s</span><span class="chip" style="background:${lc}">${p.speed >= 1000 ? "1G" : p.speed + "M"}</span>${p.err ? `<span class="chip" style="background:${p.viel ? C.bad : C.off}" title="${p.errTip}">${p.err}</span>` : ""}`;
        if (t >= 0.05) flow = `<span class="flow" style="--lc:${lc};--sp:${Math.max(0.5, Math.min(3, 2.5 / Math.sqrt(t + 0.1))).toFixed(2)}s"></span>`;
        bar = `<div class="bar"><i style="width:${Math.min(100, Math.max(t > 0.05 ? 2 : 0, pct)).toFixed(1)}%;background:${loadCol(pct)}"></i></div>`;
        if (p.speed < 1000 && n.switch) stat.slow.push(esc(n.name));
      }
    }
    if (c.hide_idle && cls === "idle" && !(n.children || []).length) return "";
    const kids = (n.children || []).map((k) => this._node(k, h, c, stat)).join("");
    const title = p && p.up ? `title="${esc(n.port_label || "")} · ${p.link} · ⬇ ${fmtRs(p.rx)} / ⬆ ${fmtRs(p.tx)} Mbit/s"` : "";
    return `<li style="--lc:${lc}">${flow}<div class="nd ${n.switch ? "sw" : ""} ${cls}" ${title}><ha-icon icon="${esc(n.icon || "mdi:lan")}"></ha-icon>
      <span class="nm">${esc(n.name)}${n.port_label ? `<small>${esc(n.port_label)}</small>` : ""}${n.sub ? `<small>${esc(n.sub)}</small>` : ""}</span><span class="r">${right}</span>${bar}</div>
      ${kids ? `<ul>${kids}</ul>` : ""}</li>`;
  }
  update() {
    const h = this._hass, c = this._config, stat = { n: 0, up: 0, sum: 0, bad: [], na: [], err: [], slow: [] };
    const tree = this._node(c.tree, h, c, stat);
    const pills = [];
    pills.push(`<span class="pill ${stat.bad.length ? "bad" : stat.na.length ? "warn" : "ok"}"><ha-icon icon="mdi:lan-${stat.bad.length ? "disconnect" : "connect"}"></ha-icon>${stat.n && stat.na.length === stat.n ? "–" : stat.up} von ${stat.n} Links aktiv</span>`);
    if (stat.bad.length) pills.push(`<span class="pill bad"><ha-icon icon="mdi:alert-outline"></ha-icon>down: ${stat.bad.join(", ")}</span>`);
    if (stat.na.length) pills.push(`<span class="pill warn"><ha-icon icon="mdi:help-network-outline"></ha-icon>keine Daten: ${stat.na.join(", ")}</span>`);
    if (stat.err.length) pills.push(`<span class="pill warn"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>Paketfehler: ${stat.err.join(", ")}</span>`);
    if (stat.slow.length) pills.push(`<span class="pill warn"><ha-icon icon="mdi:speedometer-slow"></ha-icon>nur 100M: ${stat.slow.join(", ")}</span>`);
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:lan"></ha-icon>Netzwerk-Topologie</div>
      <div class="topo"><ul class="root">${tree}</ul></div>
      <div class="sum">${pills.join("")}</div>
      <div class="sub">Linienfarbe: grün 1 Gbit · gelb 100 Mbit · rot down · Lauflicht = Verkehr · Wert = rx+tx am Switch-Port</div>`;
  }
  getCardSize() { return 9; }
}

/* ===================================================================== */
/* net-switch                                                             */
/* ===================================================================== */
const SW16 = { name: "Hauptswitch", model: "16-Port Gigabit", internet: "",
  ports: ["Router", "Home Assistant", "NVR", "Glasfaser 3", "DB-Server", "", "", "", "", "Speicher 2", "Stromzähler", "", "PV-Zähler", "Repeater", "Sigenergy", "Glasfaser 2"]
    .map((name, i) => ({ name, entity: P(i + 1) })) };
class NetSwitch extends NetBase {
  static get defaults() { return JSON.parse(JSON.stringify(SW16)); }
  static get throttle() { return 2500; }
  static get css() {
    return `
    .panel { background: linear-gradient(180deg, #3a3f4b, #23262e); border-radius:12px; padding:10px 12px 8px; box-shadow: inset 0 1px 0 rgba(255,255,255,.15), 0 6px 18px -8px rgba(0,0,0,.6); color:#fff; }
    .ph { display:flex; justify-content:space-between; align-items:center; font-size:11px; letter-spacing:1px; opacity:.85; margin-bottom:8px; }
    .ph b { letter-spacing:0; font-size:12px; }
    .rows { display:grid; grid-template-columns: repeat(var(--cols), 1fr); gap:6px; }
    .pt { position:relative; display:flex; flex-direction:column; align-items:center; gap:3px; cursor:default; }
    .rows.zz { grid-template-columns: repeat(var(--half), 1fr) 8px repeat(var(--half), 1fr); grid-auto-flow: dense; row-gap:2px; }
    .rows.zz .pt.bot { flex-direction:column-reverse; }
    .jack { width:100%; max-width:38px; aspect-ratio: 1 / 0.82; border-radius:4px; background:#0d0f13; position:relative; box-shadow: inset 0 2px 4px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.08); }
    .jack::after { content:""; position:absolute; left:30%; right:30%; bottom:0; height:22%; background:#23262e; border-radius:2px 2px 0 0; }
    .led { position:absolute; top:3px; width:6px; height:4px; border-radius:1px; background:#333; }
    .led.l { left:4px; } .led.r { right:4px; }
    .led.on { box-shadow: 0 0 6px var(--lc); background: var(--lc); }
    .led.act { animation: nblink var(--sp, 1s) steps(2, start) infinite; }
    @keyframes nblink { to { opacity:.25 } }
    .pn { font-size:10px; opacity:.8; font-variant-numeric: tabular-nums; }
    .pv { font-size:10px; font-weight:700; font-variant-numeric: tabular-nums; min-height:12px; }
    .list { margin-top:10px; padding:4px 10px; }
    .it { display:grid; grid-template-columns: 30px 1fr 74px 74px; gap:8px; align-items:center; padding:5px 0; font-size:12px; }
    .compact .it { grid-template-columns: 26px 1fr 64px 64px; gap:6px; }
    .it + .it { border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
    .it .no { font-weight:700; opacity:.6; font-variant-numeric: tabular-nums; }
    .it .nm { font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .it .nm small { font-weight:400; opacity:.6; margin-left:4px; }
    .it .v { text-align:right; font-variant-numeric: tabular-nums; }
    .it .v b { display:block; font-size:13px; }
    .it.h { font-size:10px; opacity:.6; padding:2px 0; } .it.h span { text-align:right; }
    .kp { display:grid; grid-template-columns: repeat(4,1fr); gap:6px; margin-top:8px; }
    .compact .kp { grid-template-columns: 1fr 1fr; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, ports = c.ports || [];
    const info = ports.map((p) => ({ ...p, s: port(h, p.entity) }));
    /* v1.3.4: Portnummer aus "Nr." oder dem Sensornamen (…port_14…) – fehlten Ports in der Liste, stimmten alle Nummern dahinter nicht */
    const nrs = (() => {
      const a = ports.map((p, i) => { const v = Number(p.nr) || Number((/port_?(\d{1,2})(?!\d)/i.exec(String(p.entity || "")) || [])[1]) || i + 1; return v > 0 && v <= 64 ? Math.round(v) : i + 1; });
      return new Set(a).size === a.length && Math.max(0, ...a) <= Math.max(16, a.length * 2) ? a : ports.map((_, i) => i + 1);
    })();
    const N = Math.max(info.length, ...nrs), pnr = (i) => `P${String(nrs[i]).padStart(2, "0")}`;
    const n = info.length, cols = this._compact() ? Math.min(n, 8) : Math.min(n, n > 8 ? Math.ceil(n / 2) : n);
    // Zickzack wie am Geraet: oben ungerade, unten gerade Ports, Bloecke zu je 4 Spalten
    const zz = c.layout === "zigzag" || ((c.layout || "auto") === "auto" && N > 8 && N % 2 === 0);
    const colsZ = Math.ceil(N / 2), half = Math.ceil(colsZ / 2);
    const place = (i) => { if (!zz) return ""; const k = nrs[i] - 1, col = Math.floor(k / 2) + 1; return `grid-column:${col + (col > half ? 1 : 0)};grid-row:${(k % 2) + 1}`; };
    const jack = (p, i) => {
      const s = p.s, up = s && s.up, lc = !s || s.na ? C.off : !up ? "#333" : s.speed >= 1000 ? "#39d353" : "#ffb300";
      const t = s ? s.total || 0 : 0, act = up && t > 0.05;
      const tip = `${pnr(i)} ${esc(p.name || "frei")} · ${!s ? "kein Sensor" : s.na ? "keine Daten" : s.link}${up ? ` · ⬇ ${fmtRs(s.rx)} ⬆ ${fmtRs(s.tx)} Mbit/s` : ""}${s && s.err ? ` · ${s.err} Fehler` : ""}`;
      return `<div class="pt${zz && nrs[i] % 2 === 0 ? " bot" : ""}" style="${place(i)}" title="${tip}"><span class="pn">${nrs[i]}</span><div class="jack"><span class="led l ${up ? "on" : ""}" style="--lc:${lc}"></span>
        <span class="led r ${act ? "on act" : ""}" style="--lc:#39d353;--sp:${Math.max(0.15, Math.min(1.2, 1 / Math.sqrt(Math.max(0, t) + 0.01))).toFixed(2)}s"></span></div>
        <span class="pv" style="color:${s && s.viel ? "#ff8a80" : "#fff"}">${up ? (t >= 0.05 ? fmtRs(t) : "·") : s && s.na ? "–" : ""}</span></div>`;
    };
    const used = info.map((p, i) => ({ ...p, i })).filter((p) => p.name || (p.s && p.s.up));
    const rows = used.map((p) => {
      const s = p.s, up = s && s.up;
      return `<div class="it"><span class="no">${pnr(p.i)}</span>
        <span class="nm">${esc(p.name || "unbenannt")}<small>${!s ? "–" : up ? (s.speed >= 1000 ? "1G" : s.speed + "M") : s.na ? "keine Daten" : "down"}</small></span>
        <span class="v" style="color:${C.down}"><b>${up ? fmtRs(s.rx) : "–"}</b></span><span class="v" style="color:${C.up}"><b>${up ? fmtRs(s.tx) : "–"}</b></span></div>`;
    }).join("");
    const upN = info.filter((p) => p.s && p.s.up).length, sum = info.reduce((a, p) => a + ((p.s && p.s.up && p.s.total) || 0), 0);
    const errs = info.reduce((a, p) => a + ((p.s && p.s.err) || 0), 0);
    const downNamed = info.filter((p) => p.name && p.s && !p.s.na && !p.s.up).map((p) => esc(p.name));
    const noData = info.filter((p) => p.name && (!p.s || p.s.na)).map((p) => p.name), anyS = info.some((p) => p.s && !p.s.na);
    const top = [...info].filter((p) => p.s && p.s.up).sort((a, b) => (b.s.total || 0) - (a.s.total || 0))[0];
    const inet = c.internet ? st(h, c.internet) : null;
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:switch"></ha-icon>${esc(c.name)}</div>
      <div class="panel"><div class="ph"><span>${esc(String(c.model || "").toUpperCase())}</span><b>${anyS ? upN : "–"}/${n} Link</b></div>
        <div class="rows${zz ? " zz" : ""}" style="--cols:${cols};--half:${half}">${info.map(jack).join("")}</div></div>
      <div class="kp">
        <div class="inner box"><span class="kl">Last gesamt</span><span class="kv num">${fmtRs(anyS ? sum : null)}</span><span class="kl" style="font-size:10px">Mbit/s rx+tx${anyS ? ohne(info.filter((p) => p.s && p.s.na).map((p) => p.name || "Port")) : ""}</span></div>
        <div class="inner box"><span class="kl">Top-Port</span><span class="kv" style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${top ? esc(top.name || pnr(info.indexOf(top))) : "–"}</span><span class="kl num" style="font-size:10px">${top ? fmtRs(top.s.total) + " Mbit/s" : ""}</span></div>
        <div class="inner box"><span class="kl">Paketfehler</span><span class="kv num" style="color:${info.some((p) => p.s && p.s.viel) ? "#a11a1a" : errs || !anyS ? "var(--ea-schrift)" : "#1b6b1b"}">${fmtN(anyS ? errs : null)}</span><span class="kl" style="font-size:10px">Zähler seit Switch-Start</span></div>
        <div class="inner box"><span class="kl">Status</span><span class="kv" style="font-size:14px;color:${downNamed.length ? "#a11a1a" : !anyS || noData.length ? "#a35200" : "#1b6b1b"}">${downNamed.length ? downNamed.length + " belegt, aber down" : !anyS ? "keine Daten" : noData.length ? noData.length + " ohne Daten" : "alles verbunden"}</span><span class="kl" style="font-size:10px">${inet ? "Internetzugang " + (inet.state === "on" ? "erlaubt" : inet.state === "off" ? "gesperrt" : "–") : ""}</span></div>
      </div>
      ${rows ? `<div class="inner list"><div class="it h"><span></span><span style="text-align:left">Belegung</span><span>⬇ rx</span><span>⬆ tx</span></div>${rows}</div>` : ""}
      ${downNamed.length ? `<div class="pills" style="margin-top:8px;justify-content:center"><span class="pill bad"><ha-icon icon="mdi:lan-disconnect"></ha-icon>${downNamed.join(", ")}</span></div>` : ""}
      <div class="sub">LED links: Link (grün 1G · gelb 100M) · LED rechts blinkt bei Verkehr · Mbit/s aus Switch-Sicht</div>`;
  }
  getCardSize() { return 7; }
}

/* ===================================================================== */
/* net-fritz                                                              */
/* ===================================================================== */
const FRITZ = [
  { name: "FRITZ!Box 5530", sub: "Gateway", icon: "mdi:router-network", status: "" },
  { name: "FRITZ!Box 7590", sub: "Mesh", icon: "mdi:router-wireless", uptime: "",
    temp: "", restart: "" },
  { name: "FRITZ!Box 7490", sub: "Mesh", icon: "mdi:router-wireless", tracker: "" },
  { name: "Repeater 1", sub: "Mesh", icon: "mdi:wifi", uptime: "", restart: "", rotation: true },
  { name: "Repeater 2", sub: "Mesh", icon: "mdi:wifi", uptime: "", restart: "", rotation: true },
  { name: "Repeater 3", sub: "Mesh", icon: "mdi:wifi", uptime: "", restart: "",
    tracker: "", rotation: true },
];
class NetFritz extends NetBase {
  static get defaults() { return { devices: FRITZ, rotation_time: "02:00" }; }
  static get throttle() { return 10000; }
  static get css() {
    return `
    .dv { display:grid; grid-template-columns: 30px 1fr auto; gap:4px 10px; align-items:center; padding:9px 12px; }
    .dv + .dv { margin-top:6px; }
    .dv > ha-icon { --mdc-icon-size:24px; color:var(--ea-akzent,#000080); grid-row: span 2; }
    .dn { font-size:14px; font-weight:700; } .dn small { font-weight:400; opacity:.65; margin-left:6px; font-size:12px; }
    .ds { font-size:12px; opacity:.8; grid-column: 2 / 4; display:flex; flex-wrap:wrap; gap:4px 12px; }
    .dr { text-align:right; font-size:12px; display:flex; align-items:center; gap:6px; justify-content:flex-end; }
    .rot { margin-top:10px; padding:10px 12px; display:flex; align-items:center; gap:10px; }
    .rot ha-icon { --mdc-icon-size:24px; color:var(--ea-akzent,#000080); }
    .seq { display:flex; gap:4px; margin-top:4px; }
    .seq span { font-size:11px; padding:2px 8px; border-radius:8px; background: var(--ea-tr,rgba(0,0,0,0.06)); }
    .seq span.nx { background:var(--ea-akzent,#000080); color:#fff; font-weight:700; }
    `;
  }
  update() {
    const h = this._hass, c = this._config, D = c.devices || [];
    const rows = D.map((d) => {
      let ok = null, info = [];
      const naS = fehlt, weg = [d.status, d.uptime, d.tracker].some((id) => (st(h, id) || {}).state === "unavailable");   /* v1.3.4: ohne Daten grau statt "Störung" */
      if (d.status) { const s0 = st(h, d.status); if (!naS(s0)) ok = s0.state === "on"; info.push(naS(s0) ? "Status: keine Daten" : ok ? `online seit ${since(s0.last_changed)}` : "WAN getrennt"); }
      if (d.uptime) { const u = st(h, d.uptime), valid = !naS(u); if (ok == null && valid) ok = true;   /* v1.4.0: Sensor ohne Daten ist "nicht erreichbar", keine gemessene Stoerung */ info.push(valid ? `läuft seit ${since(u.state)}` : "keine Betriebszeit"); }
      if (d.tracker) { const t = st(h, d.tracker); const home = t && t.state === "home"; if (naS(t)) info.push("Tracker: keine Daten"); else if (ok == null || !d.uptime) ok = home && (ok !== false);
        if (!naS(t)) { const a = t.attributes; info.push(home ? `${a.connection_type || "verbunden"}${a.connected_to ? " → " + a.connected_to : ""}${a.ssid ? " · " + a.ssid : ""}` : "nicht erreichbar"); if (a.ip) info.push(a.ip); } }
      const tmp = d.temp ? num(h, d.temp) : null;
      if (tmp != null) info.push(`CPU ${fmtN(tmp, 0)} °C`);
      if (d.restart) { const r = st(h, d.restart); if (r && !isNaN(Date.parse(r.state))) info.push(`letzter Neustart ${new Date(r.state).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" })} ${hhmm(new Date(r.state))}`); }
      const col = ok == null ? (weg ? C.warn : C.off) : ok ? C.ok : C.bad;
      return `<div class="inner dv"><ha-icon icon="${esc(d.icon || "mdi:router-wireless")}"></ha-icon>
        <span class="dn">${esc(d.name)}<small>${esc(d.sub || "")}</small></span>
        <span class="dr"><span class="dot ${ok ? "live" : ""}" style="background:${col}"></span>${ok == null ? (weg ? "nicht erreichbar" : "–") : ok ? "ok" : "Störung"}</span>
        <span class="ds">${info.map((x) => `<span>${esc(x)}</span>`).join("")}</span></div>`;
    }).join("");
    // Rotation: der Repeater mit dem aeltesten Neustart ist als naechstes dran
    const rotA = D.filter((d) => d.rotation && d.restart).map((d) => ({ d, t: Date.parse((st(h, d.restart) || {}).state) })), rot = rotA.filter((x) => !isNaN(x.t)), rotW = rotA.filter((x) => isNaN(x.t)).map((x) => x.d.name);
    let rotHtml = "";
    if (rot.length) {
      const order = [...rot].sort((a, b) => a.t - b.t), next = order[0];
      const [hh, mm] = String(c.rotation_time || "02:00").split(":").map(Number), nt = new Date(); nt.setHours(isNaN(hh) ? 2 : hh, mm || 0, 0, 0); if (nt <= new Date()) nt.setDate(nt.getDate() + 1);
      const day = nt.toDateString() === new Date().toDateString() ? "heute" : "morgen";
      rotHtml = `<div class="inner rot"><ha-icon icon="mdi:restart"></ha-icon><div><div class="kl">Nächster Rotations-Neustart · ${day} ${hhmm(nt)}${ohne(rotW)}</div>
        <div class="kv" style="font-size:16px">${esc(next.d.name)} <span class="kl">${esc(next.d.sub || "")}</span></div>
        <div class="seq">${order.map((x, i) => `<span class="${i === 0 ? "nx" : ""}">${esc(String(x.d.name || "").replace(/^Repeater\s*/, ""))}</span>`).join("")}</div></div></div>`;
    }
    this.box.innerHTML = `<div class="title"><ha-icon icon="mdi:router-wireless"></ha-icon>FRITZ! Geräte & Mesh</div>${rows}${rotHtml}
      <div class="sub">Rotation: der Repeater mit dem ältesten Neustart ist als Nächster dran</div>`;
  }
  getCardSize() { return 7; }
}

const SCHEMA = {
  "net-wan": { fields: [f("name", "Name Gateway", TXT), f("wan", "WAN-Status", ENT), f("ip", "Externe IP", ENT), f("download", "Download-Rate", ENT), f("upload", "Upload-Rate", ENT),
    f("line_down", "Leitung Download (Mbit/s)", NUM(1, 10000)), f("line_up", "Leitung Upload (Mbit/s)", NUM(1, 10000)),
    f("today_down", "Volumen heute ⬇", ENT), f("today_up", "Volumen heute ⬆", ENT), f("lan_total", "LAN-Last (Ports)", ENTS),
    f("devices", "Geräte im Netz zählen (Router-Tracker)", BOOL), f("hours", "Verlauf (Stunden)", NUM(1, 168))] },
  "net-topology": { fields: [f("scale", "Lastbalken voll bei (Mbit/s)", NUM(1, 10000)), f("hide_idle", "Endgeräte ohne Verkehr ausblenden", BOOL),
    f("tree", "Baum (YAML: name, icon, port, port_label, sub, switch, status, children)", OBJ)] },
  "net-switch": { fields: [f("name", "Name", TXT), f("model", "Modell", TXT),
    f("layout", "Port-Anordnung", SEL([["auto", "Automatisch"], ["zigzag", "Wie am Gerät (oben ungerade, unten gerade)"], ["linear", "Fortlaufend"]])), f("internet", "Internetzugang-Schalter (optional)", ENT)],
    liste: { key: "ports", title: "Ports", namen: { name: "Belegung (leer = frei)", entity: "Bandbreiten-Sensor", nr: "Portnummer (leer = aus dem Sensornamen, sonst Reihenfolge)" } } },
  "net-fritz": { fields: [f("rotation_time", "Uhrzeit Rotations-Neustart (HH:MM)", TXT)],
    liste: { key: "devices", title: "Geräte", namen: { name: "Name", sub: "Ort", icon: "Icon", status: "Online-Status (binary_sensor)", uptime: "Betriebszeit", tracker: "Device-Tracker", temp: "Temperatur", restart: "Neustart-Button", rotation: "Teil der Neustart-Rotation" } } },
};

const LBL = { "net-wan": "Netzwerk: Internet", "net-topology": "Netzwerk: Topologie", "net-switch": "Netzwerk: Switch", "net-fritz": "Netzwerk: FRITZ! Geräte" };
const KL = { "net-wan": NetWan, "net-topology": NetTopology, "net-switch": NetSwitch, "net-fritz": NetFritz };
/* Felder, die eine Entitaet erwarten, und Pflichtfelder */
const ENTF = { "net-wan": ["lan_total"], "net-topology": ["port", "status"], "net-switch": ["entity", "internet"], "net-fritz": ["restart", "status", "temp", "tracker", "uptime"] };
const PFLICHT = { "net-wan": ["wan"], "net-topology": ["tree"], "net-switch": ["ports"], "net-fritz": ["devices"] };
for (const [type, K] of Object.entries(KL)) { const S = SCHEMA[type], L = S.liste;
  REG.melde(type, K, { label: LBL[type], group: "Netzwerk", groupIcon: "mdi:lan", fields: S.fields, listen: L ? { [L.key]: `${L.title} (YAML-Liste)` } : null }, { ent: ENTF[type], req: PFLICHT[type], labels: L ? L.namen : null }); }

});

/* ===== energie-atlas-backup ===== */
/* energie-atlas-backup – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { stil, esc, fmtN: fmt, ztext, mehrInfo, hhmm } = REG.util;
const BC = { db: "var(--ea-akzent,#000080)", ha: "#ffa600", rest: "#9e9e9e" };
const DEF = { entity: "", warn_free_gb: 50, max_alter_db_h: 26, max_alter_ha_h: 50, max_alter_spiegel_h: 40, max_alter_smart_h: 168, warn_temp_c: 55, warn_wear: 20 };
const size = (b) => { if (b == null || isNaN(b)) return "–"; const g = b / 1e9; return g >= 100 ? fmt(g, 0) + " GB" : g >= 1 ? fmt(g, 1) + " GB" : fmt(b / 1e6, 0) + " MB"; };
const age = (ms) => { if (ms == null) return "–"; const h = (Date.now() - ms) / 3600e3; return h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `vor ${Math.round(h)} h` : `vor ${Math.round(h / 24)} Tagen`; };
const day = (ms) => { const d = new Date(ms); return `${d.getDate()}.${d.getMonth() + 1}.`; };
const key = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
function dbSets(files) {
  const m = {};
  files.forEach((f) => {
    const mt = String(f.f || "").match(/(\d{4})-(\d{2})-(\d{2})/);
    const k = mt ? `${mt[1]}-${+mt[2] - 1}-${+mt[3]}` : key(f.t * 1000);
    const s = (m[k] = m[k] || { t: 0, size: 0, dump: false, glob: false, conf: false });
    s.t = Math.max(s.t, f.t * 1000); s.size += f.s;
    if (f.f.endsWith(".dump")) s.dump = true; else if (f.f.endsWith(".sql")) s.glob = true; else if (f.f.endsWith(".tar.gz")) s.conf = true;
  });
  return Object.values(m).sort((a, b) => b.t - a.t);
}
function haDaysOf(files) {
  const m = {};
  files.forEach((f) => { const k = key(f.t * 1000); const s = (m[k] = m[k] || { t: 0, n: 0, size: 0 }); s.t = Math.max(s.t, f.t * 1000); s.n++; s.size += f.s; });
  return Object.values(m).sort((a, b) => b.t - a.t);
}
function smartRow(s, name, c, errs, stale) {
  if (!s) return `<div class="smart neutral"><span><ha-icon icon="mdi:heart-pulse"></ha-icon>SMART: noch keine Daten</span></div>`;
  const bad = s.ok === false, sec = (s.realloc || 0) + (s.pending || 0);
  const hot = s.temp != null && s.temp >= c.warn_temp_c, worn = s.wear != null && s.wear <= c.warn_wear;
  if (bad) errs.push(`${name}: SMART meldet FEHLER`);
  if (sec) errs.push(`${name}: ${s.realloc || 0} umverteilte / ${s.pending || 0} schwebende Sektoren`);
  if (hot) errs.push(`${name}: ${s.temp} °C`);
  if (worn) errs.push(`${name}: SSD-Lebensdauer nur noch ${s.wear} %`);
  const old = s.t ? (Date.now() / 1000 - s.t) / 3600 : null;
  /* v1.3.4: alte SMART-Werte nicht mehr gruen als "gesund" zeigen */
  const alt = old != null && old > (Number(c.max_alter_smart_h) || 168), good = alt ? "neutral" : "good", tage = old != null && old >= 48, dauer = old == null ? "" : tage ? `${fmt(old / 24, 0)} Tage` : `${fmt(old, 0)} h`;
  if (alt && stale) stale.push(`${name} (${dauer})`);
  const it = (icon, txt, cls, tip) => `<span class="${cls || ""}" title="${esc(tip || "")}"><ha-icon icon="${icon}"></ha-icon>${txt}</span>`;
  return `<div class="smart">${it(bad ? "mdi:heart-broken" : "mdi:heart-pulse", bad ? "SMART FEHLER" : "SMART gesund", bad ? "bad" : good, "SMART-Gesamtstatus" + (s.model ? " · " + s.model : ""))}
    ${it("mdi:timer-outline", `${fmt(s.h)} h`, "", `Betriebsstunden · ${fmt((s.h || 0) / 24, 0)} Tage`)}
    ${s.temp != null ? it("mdi:thermometer", `${s.temp} °C`, hot ? "bad" : "", "Temperatur") : ""}
    ${it("mdi:grid", sec ? `${s.realloc || 0} / ${s.pending || 0} Sektoren` : "0 defekte Sektoren", sec ? "bad" : good, "Sektoren umverteilt / schwebend")}
    ${s.wear != null ? it("mdi:battery-heart-variant", `Lebensdauer ${s.wear} %`, worn ? "bad" : s.wear <= 50 ? "warnc" : good, "SSD-Restlebensdauer laut Controller (100 % = neu)") : ""}
    ${old != null && old > 3 ? it("mdi:clock-alert-outline", `SMART vor ${dauer}${tage ? "n" : ""}`, alt ? "warnc" : "neutral", alt ? "Seit der letzten SMART-Abfrage ist zu viel Zeit vergangen – Werte veraltet" : "Letzte SMART-Abfrage (HDD schlief)") : ""}</div>`;
}
const STYLE = stil("grund") + `
  .glass { cursor:pointer; }
  .banner { display:flex; align-items:flex-start; gap:8px; border-radius:10px; padding:8px 12px; margin-bottom:12px; font-size:13px; font-weight:600; }
  .banner.ok { background: rgba(27,122,27,0.10); color:#1b7a1b; }
  .banner.alt { background: rgba(255,166,0,0.18); color:#8a5a00; }
  .banner.alarm { background: rgba(198,40,40,0.16); color:#a11a1a; }
  .banner ha-icon { --mdc-icon-size:20px; flex:none; } .banner > div { min-width:0; overflow-wrap:anywhere; }
  .drives { display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap:10px; }
  .drive { background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.05)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.10)); border-radius:12px; padding:12px; min-width:0; }
  .dhead { display:flex; align-items:center; gap:8px; }
  .dhead ha-icon { --mdc-icon-size:26px; color:var(--ea-akzent,#000080); }
  .dname { font-size:15px; font-weight:700; }
  .dmnt { font-size:11px; opacity:.6; }
  .pill { margin-left:auto; font-size:11px; font-weight:700; border-radius:9px; padding:2px 9px; white-space:nowrap; }
  .pill.on { background:rgba(27,122,27,0.12); color:#1b7a1b; }
  .pill.off { background:rgba(198,40,40,0.16); color:#a11a1a; }
  .cap { display:flex; height:12px; border-radius:6px; overflow:hidden; background:var(--ea-tr,rgba(0,0,0,0.08)); margin:10px 0 4px; }
  .cap > div { height:100%; }
  .legend { display:flex; flex-wrap:wrap; gap:4px 12px; font-size:11px; }
  .legend span { display:inline-flex; align-items:center; gap:5px; }
  .legend i { width:10px; height:10px; border-radius:2px; display:inline-block; }
  .legend b { font-variant-numeric: tabular-nums; }
  .cat { margin-top:12px; }
  .cat h4 { margin:0 0 4px 0; font-size:13px; font-weight:600; display:flex; align-items:center; gap:6px; }
  .cat h4 ha-icon { --mdc-icon-size:17px; }
  .cat h4 .r { margin-left:auto; font-weight:400; font-size:11px; opacity:.8; white-space:nowrap; }
  .meta { font-size:11px; opacity:.85; margin-bottom:6px; }
  .chips { display:flex; flex-wrap:wrap; gap:4px; }
  .chip { font-size:11px; border-radius:8px; padding:2px 7px; font-variant-numeric: tabular-nums; white-space:nowrap; }
  .chip.ok { background:rgba(0,0,128,0.10); color:var(--ea-akzent,#000080); }
  .chip.ha { background:rgba(255,166,0,0.18); color:#8a5a00; }
  .chip.warn { background:rgba(198,40,40,0.16); color:#a11a1a; font-weight:700; }
  .chip.newest { font-weight:700; outline:1.5px solid currentColor; }
  .good { color:#1b7a1b; } .bad { color:#a11a1a; } .neutral { opacity:.6; }
  .smart { display:flex; flex-wrap:wrap; gap:4px 12px; align-items:center; font-size:11px; margin-top:10px; padding-top:8px; border-top:1px solid var(--ea-tr,rgba(0,0,0,0.07)); }
  .smart span { display:inline-flex; align-items:center; gap:4px; font-variant-numeric: tabular-nums; white-space:nowrap; }
  .smart ha-icon { --mdc-icon-size:14px; }
  .warnc { color:#a35200; }
  .off-msg { font-size:13px; padding:16px 0 6px; text-align:center; color:#a11a1a; }
  .sub { margin-top:10px; }
  .compact .drives { grid-template-columns: 1fr; }
  .compact .drive { padding:10px; }
`;

class Drives extends REG.util.GlassBase {
  static get baseCss() { return STYLE; }
  static get defaults() { return DEF; }
  _click(ev) { ev.stopPropagation(); mehrInfo(this.el, this._config.entity); }
  update(force) {
    const st = this._hass.states[this._config.entity], sig = st ? st.last_updated : "none";
    if (force || sig !== this._sig || Date.now() - this._bild > 60e3) { this._sig = sig; this._bild = Date.now(); this.box.innerHTML = this._html(this._compact()); }
  }
  _html(compact) {
    const c = this._config, st = this._hass.states[c.entity];
    if (!st) return `<div class="err">Sensor ${esc(c.entity)} nicht gefunden.</div>`;
    const drives = st.attributes.laufwerke;
    if (!Array.isArray(drives)) return `<div class="err">Keine Daten vom db-server (Sensor: ${esc(ztext(this._hass, c.entity))}).</div>`;
    const errs = [], smartAlt = [];
    if (!drives.length) errs.push("Der db-server meldet kein Laufwerk");   /* v1.3.4: war "Alle Backups aktuell" */
    const dataAge = st.attributes.ts ? (Date.now() / 1000 - st.attributes.ts) / 3600 : null;
    if (dataAge != null && dataAge > 1) errs.push(`Daten vom db-server ${fmt(dataAge, 0)} h alt`);
    if (dataAge == null || isNaN(dataAge)) errs.push("Datenstand vom db-server unbekannt");
    const panels = drives.map((d, idx) => {
      if (!d.online) {
        errs.push(`${d.name} nicht eingehängt`);
        return `<div class="drive"><div class="dhead"><ha-icon icon="mdi:harddisk-remove"></ha-icon>
          <div><div class="dname">${esc(d.name)}</div><div class="dmnt">${esc(d.mount)}</div></div>
          <span class="pill off">offline</span></div><div class="off-msg">Laufwerk nicht eingehängt – keine Backups erreichbar</div></div>`;
      }
      const files = d.dateien || [], dbF = files.filter((f) => f.o === "db-server"), haF = files.filter((f) => f.o === "ha");
      const dbB = dbF.reduce((a, f) => a + f.s, 0), haB = haF.reduce((a, f) => a + f.s, 0), rest = Math.max(0, d.used - dbB - haB);
      const pct = (v) => (d.total > 0 ? (v / d.total) * 100 : 0).toFixed(2);
      const freeGb = d.free / 1e9;
      if (d.free == null || isNaN(freeGb)) errs.push(`${d.name}: freier Platz unbekannt`);
      else if (freeGb < c.warn_free_gb) errs.push(`${d.name}: nur noch ${fmt(freeGb, 0)} GB frei`);
      const sets = dbSets(dbF), dbNew = sets.length ? sets[0].t : null;
      const maxDb = idx === 0 ? c.max_alter_db_h : c.max_alter_spiegel_h;
      const dbOld = dbNew == null || (Date.now() - dbNew) / 3600e3 > maxDb;
      if (dbOld) errs.push(`${d.name}: kein aktueller DB-Dump`);
      const incomplete = sets.filter((s) => !(s.dump && s.glob && s.conf)).length;
      const dbChips = sets.map((s, i) => {
        const full = s.dump && s.glob && s.conf, n = [s.dump, s.glob, s.conf].filter(Boolean).length;
        return `<span class="chip ${full ? "ok" : "warn"}${i === 0 ? " newest" : ""}" title="${new Date(s.t).toLocaleString("de-DE")} · ${size(s.size)}${full ? "" : ` · nur ${n} von 3 Dateien`}">${day(s.t)}${full ? "" : ` ${n}/3`}</span>`;
      }).join("");
      const haDays = haDaysOf(haF), haNew = haF.length ? Math.max(...haF.map((f) => f.t * 1000)) : null;
      const haOld = haNew == null || (Date.now() - haNew) / 3600e3 > c.max_alter_ha_h;
      if (haOld) errs.push(`${d.name}: kein aktuelles HA-Backup`);
      const haChips = haDays.map((s, i) => `<span class="chip ha${i === 0 ? " newest" : ""}" title="${new Date(s.t).toLocaleString("de-DE")} · ${size(s.size)}">${day(s.t)}${s.n > 1 ? ` ×${s.n}` : ""}</span>`).join("");
      const span = (arr) => (arr.length > 1 ? `${day(arr[arr.length - 1].t)} – ${day(arr[0].t)}` : arr.length ? day(arr[0].t) : "–");
      return `<div class="drive">
        <div class="dhead"><ha-icon icon="mdi:harddisk"></ha-icon>
          <div><div class="dname">${esc(d.name)}</div><div class="dmnt">${esc(d.mount)}${idx === 1 ? " · Spiegel" : ""}</div></div>
          <span class="pill on">${size(d.free)} frei</span></div>
        <div class="cap">
          <div style="width:${pct(dbB)}%;background:${BC.db}" title="DB-Server ${size(dbB)}"></div>
          <div style="width:${pct(haB)}%;background:${BC.ha}" title="HA-Backups ${size(haB)}"></div>
          <div style="width:${pct(rest)}%;background:${BC.rest}" title="Sonstiges ${size(rest)}"></div>
        </div>
        <div class="legend">
          <span><i style="background:${BC.db}"></i>DB <b>${size(dbB)}</b></span>
          <span><i style="background:${BC.ha}"></i>HA <b>${size(haB)}</b></span>
          ${rest > 1e8 ? `<span><i style="background:${BC.rest}"></i>Sonstiges <b>${size(rest)}</b></span>` : ""}
          <span><i style="background:var(--ea-tr,rgba(0,0,0,0.08))"></i>von <b>${size(d.total)}</b> · ${fmt((d.used / d.total) * 100, 0)} % belegt</span>
        </div>
        <div class="cat">
          <h4><ha-icon icon="mdi:database" style="color:${BC.db}"></ha-icon>DB-Server
            <span class="r">${sets.length} ${sets.length === 1 ? "Satz" : "Sätze"} · ${span(sets)}</span></h4>
          <div class="meta">Neuester: <span class="${dbOld ? "bad" : "good"}">${age(dbNew)}</span>${incomplete ? ` · <span class="bad">${incomplete} unvollständig</span>` : compact ? "" : " · Dump + Rollen + Config"}</div>
          <div class="chips">${dbChips || '<span class="neutral" style="font-size:11px">keine</span>'}</div>
        </div>
        <div class="cat">
          <h4><ha-icon icon="mdi:home-assistant" style="color:${BC.ha}"></ha-icon>Home Assistant
            <span class="r">${haF.length} ${haF.length === 1 ? "Backup" : "Backups"} · ${span(haDays)}</span></h4>
          <div class="meta">Neuestes: <span class="${haOld ? "bad" : "good"}">${age(haNew)}</span>${haF.length ? ` · Ø ${size(haB / haF.length)}` : ""}</div>
          <div class="chips">${haChips || '<span class="neutral" style="font-size:11px">keine</span>'}</div>
        </div>
        ${smartRow(d.smart, d.name, c, errs, smartAlt)}
      </div>`;
    }).join("");
    const sy = st.attributes.system;
    const sysPanel = sy && sy.total ? `<div class="drive"><div class="dhead"><ha-icon icon="mdi:database-cog"></ha-icon>
        <div><div class="dname">${esc(sy.name || "System")}</div><div class="dmnt">${esc(sy.mount || "/")} · Datenbank + System</div></div>
        <span class="pill on">${size(sy.free)} frei</span></div>
      <div class="cap"><div style="width:${((sy.used / sy.total) * 100).toFixed(2)}%;background:${BC.db}" title="belegt ${size(sy.used)}"></div></div>
      <div class="legend"><span><i style="background:${BC.db}"></i>belegt <b>${size(sy.used)}</b></span>
        <span><i style="background:var(--ea-tr,rgba(0,0,0,0.08))"></i>von <b>${size(sy.total)}</b> · ${fmt((sy.used / sy.total) * 100, 0)} % belegt</span></div>
      ${smartRow(sy.smart, sy.name || "System", c, errs, smartAlt)}</div>` : "";
    const sp = st.attributes.log_spiegel || "";
    if (drives.length > 1 && drives[1].online && sp && !sp.startsWith("Spiegel OK")) errs.push(`Spiegel: ${sp}`);
    const banner = errs.length
      ? `<div class="banner alarm"><ha-icon icon="mdi:alert"></ha-icon><div>${errs.map(esc).join("<br>")}</div></div>`
      : `<div class="banner ok"><ha-icon icon="mdi:shield-check"></ha-icon><div>Alle Backups aktuell${compact ? "" : ` – ${drives.length === 2 ? "beide" : drives.length === 1 ? "das" : `alle ${drives.length}`} Laufwerk${drives.length === 1 ? "" : "e"} eingehängt, DB-Dump und HA-Backup frisch`}</div></div>`;
    return `<div class="title"><ha-icon icon="mdi:harddisk"></ha-icon>Backup-Laufwerke</div>${banner}${smartAlt.length ? `<div class="banner alt"><ha-icon icon="mdi:clock-alert-outline"></ha-icon><div>SMART-Werte veraltet: ${esc(smartAlt.join(", "))}</div></div>` : ""}
      <div class="drives">${panels}${sysPanel}</div>
      <div class="sub">${sp && !compact ? esc(sp) + " · " : ""}Stand ${hhmm(st.attributes.ts ? st.attributes.ts * 1000 : null)} · Chip = Backup-Tag, Maus drüber zeigt Uhrzeit und Größe</div>`;
  }
}

const { f, NUM } = REG.util.feld, N = (n, l, min, max, step) => f(n, l, NUM(min, max, step));
REG.melde("backup-drives", Drives, {
  label: "Server: Backup-Laufwerke", group: "Server", groupIcon: "mdi:server",
  fields: [f("entity", "Status-Sensor (JSON vom db-server)", { entity: { domain: "sensor" } }),
    N("warn_free_gb", "Warnen unter … GB frei", 5, 500, 5), N("max_alter_db_h", "DB-Dump höchstens … h alt", 6, 168, 1),
    N("max_alter_ha_h", "HA-Backup höchstens … h alt", 6, 336, 1), N("max_alter_spiegel_h", "Spiegel (HDD 2) höchstens … h alt", 6, 168, 1), N("max_alter_smart_h", "SMART-Werte höchstens … h alt", 24, 2160, 1),
    N("warn_temp_c", "SMART: warnen ab … °C", 30, 80, 1), N("warn_wear", "SMART: SSD-Lebensdauer warnen unter … %", 1, 100, 1)],
}, { req: ["entity"] });

});

/* ===== energie-atlas-finanzen ===== */
/* energie-atlas-finanzen – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { esc, fehlt, ztext, vz, MON, hhmm, Geruest, klickZiel, mehrInfo, zz } = REG.util;
const fmt = (v, d = 2) => REG.util.fmtN(v || 0, d);
const COL = { out: "#b22222", inc: "#228b22", acc: "#000080", warn: "#b86e00" };
const TYP = {
  rechnung: { l: "Rechnung", p: "RE", s: -1, act: "Bezahlt" },
  abo: { l: "Dauerzahlung", p: "DA", s: -1, act: "Bezahlt" },
  einnahme: { l: "Einnahme", p: "EI", s: 1, act: "Erhalten" },
};
const IV = {
  einmalig: ["einmalig", 0], woche: ["wöchentlich", 52 / 12], monat: ["monatlich", 1],
  quartal: ["vierteljährlich", 1 / 3], halbjahr: ["halbjährlich", 1 / 6], jahr: ["jährlich", 1 / 12],
};

const iso = (d) => `${d.getFullYear()}-${zz(d.getMonth() + 1)}-${zz(d.getDate())}`;
const pd = (s) => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };
const today = () => iso(new Date());
const de = (s) => { const d = pd(s); return d ? `${zz(d.getDate())}.${zz(d.getMonth() + 1)}.${d.getFullYear()}` : "–"; };
const eur = (v, signed) => (v == null || isNaN(v) ? "–" : signed && v ? vz(v, 2, "€") : `${fmt(Math.abs(v))} €`);
const mitVz = (e) => (e.betrag == null ? null : TYP[e.typ].s * e.betrag);   // Betrag mit Vorzeichen, null = kein Betrag hinterlegt
const days = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const addIv = (s, iv, tag) => {
  const d = pd(s); if (!d) return null;
  if (iv === "woche") { d.setDate(d.getDate() + 7); return iso(d); }
  const m = { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[iv]; if (!m) return null;
  const t = new Date(d.getFullYear(), d.getMonth() + m, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(Number(tag) || d.getDate(), last));
  return iso(t);
};
const monthly = (e) => (e.done ? 0 : (IV[e.iv] ? IV[e.iv][1] : 0) * e.betrag);
function* occ(e, to) {
  if (e.done || !e.due) return;
  let d = e.due, n = 0;
  while (d && d <= to && n < 500) {
    if (e.ende && d > e.ende) break;
    yield d;
    if (e.iv === "einmalig") break;
    d = addIv(d, e.iv, e.tag); n++;
  }
}

/* ---------- Speicher (eine Instanz je To-do-Liste, von allen Modulen geteilt) ---------- */
const STORES = {};
const parse = (it) => {
  let m = {};
  try { m = JSON.parse(it.description || "{}") || {}; } catch (e) { m = { notiz: it.description || "" }; }
  return {
    uid: it.uid, name: it.summary || "", done: it.status === "completed", due: it.due ? String(it.due).slice(0, 10) : null,
    typ: TYP[m.typ] ? m.typ : "rechnung", betrag: m.betrag == null || m.betrag === "" || !Number.isFinite(Number(m.betrag)) ? null : Math.abs(Number(m.betrag)), iv: IV[m.iv] ? m.iv : "einmalig",
    tag: m.tag || null, ende: m.ende || null, kat: m.kat || "", partner: m.partner || "", ref: m.ref || "",
    notiz: m.notiz || "", ls: !!m.ls, az: m.az || "", hist: Array.isArray(m.hist) ? m.hist : [],
  };
};
const meta = (e) => JSON.stringify({ v: 1, typ: e.typ, betrag: e.betrag == null ? undefined : Math.round(e.betrag * 100) / 100, iv: e.iv, tag: e.tag || null,
  ende: e.ende || null, kat: e.kat, partner: e.partner, ref: e.ref, notiz: e.notiz, ls: !!e.ls, az: e.az, hist: (e.hist || []).slice(0, 24) });
const getStore = (ent) => (STORES[ent] = STORES[ent] || { ent, items: null, err: null, ver: 0, subs: new Set(), at: 0, loading: null, stamp: null });
async function load(s, hass, force) {
  if (s.loading) return s.loading;
  const st = hass.states[s.ent], stamp = st ? st.last_updated : null;
  if (!force && (s.items || s.err) && stamp === s.stamp && Date.now() - s.at < 60e3) return;   /* v1.3.4: auch nach einem Fehler 1 min Pause (vorher alle 5 s) */
  s.loading = (async () => {
    try {
      if (!st) throw new Error(`${s.ent} nicht gefunden`);
      if (fehlt(st)) throw new Error(`${s.ent} ${ztext(hass, s.ent)}`);   /* v1.4.0: eine Liste ohne Daten ist nicht „alles bezahlt“ */
      const r = await hass.callWS({ type: "todo/item/list", entity_id: s.ent });
      s.items = (r.items || []).map(parse); s.err = null; s.okAt = Date.now();
    } catch (e) { s.err = e.message || String(e); }
    s.at = Date.now(); s.stamp = stamp; s.ver++; s.loading = null;
    s.subs.forEach((f) => { try { f(); } catch (e) { /* Modul weg */ } });
  })();
  return s.loading;
}
const nextAz = (s, typ) => {
  const y = new Date().getFullYear(), p = TYP[typ].p;
  let mx = 0;
  for (const e of s.items || []) { const m = /-(\d{4})-(\d+)$/.exec(e.az || ""); if (m && Number(m[1]) === y) mx = Math.max(mx, Number(m[2])); }
  return `${p}-${y}-${String(mx + 1).padStart(4, "0")}`;
};
async function save(hass, s, e, isNew) {
  const data = { description: meta(e) };
  if (e.due) data.due_date = e.due;
  if (isNew) { data.item = e.name; await hass.callService("todo", "add_item", data, { entity_id: s.ent }); }
  else {
    data.item = e.uid; data.rename = e.name; data.status = e.done ? "completed" : "needs_action";
    await hass.callService("todo", "update_item", data, { entity_id: s.ent });
  }
  await load(s, hass, true);
}
async function remove(hass, s, e) {
  await hass.callService("todo", "remove_item", { item: e.uid }, { entity_id: s.ent });
  await load(s, hass, true);
}
async function book(hass, s, e0) {
  const e = { ...e0, hist: [...e0.hist] };
  e.hist.unshift({ d: today(), f: e.due, b: e.betrag });
  if (e.iv === "einmalig") e.done = true;
  else { const n = addIv(e.due || today(), e.iv, e.tag); if (!n || (e.ende && n > e.ende)) e.done = true; else e.due = n; }
  await save(hass, s, e, false);
}
async function unbook(hass, s, e0) {
  const e = { ...e0, hist: [...e0.hist] }, h = e.hist.shift();
  if (!h) return;
  if (h.f) e.due = h.f;
  e.done = false;
  await save(hass, s, e, false);
}

/* ---------- gemeinsames Aussehen ---------- */
const CSS = `
  :host { display:block; }
  .glass { color:var(--ea-schrift); box-sizing:border-box; font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); }
  .title { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:2px 8px; margin-bottom:10px; padding-bottom:6px; border-bottom:2px solid var(--ea-akzent,rgba(0,0,128,0.55)); }
  .title .t { display:flex; align-items:center; gap:8px; font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; }
  .title ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
  .title .meta { font-size:11px; opacity:.6; font-family: ui-monospace, "SF Mono", Consolas, monospace; }
  .inner { background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.05)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.10)); border-radius:12px; }
  .mono, .num { font-family: ui-monospace, "SF Mono", Consolas, "Roboto Mono", monospace; font-variant-numeric: tabular-nums; }
  .num { text-align:right; white-space:nowrap; }
  .out { color:${COL.out}; } .inc { color:${COL.inc}; } .warn { color:${COL.warn}; }
  .sub { font-size:11px; opacity:.6; margin-top:8px; }
  .err { color:#a11a1a; font-size:13px; padding:6px 0; }
  .load, .empty { opacity:.6; font-size:13px; text-align:center; padding:14px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th { font-size:10.5px; font-weight:600; text-transform:uppercase; letter-spacing:.07em; opacity:.6; text-align:left; padding:4px 6px; border-bottom:1px solid var(--ea-tr2,rgba(0,0,0,0.25)); white-space:nowrap; }
  th.num { text-align:right; }
  td { padding:7px 6px; border-bottom:1px solid var(--ea-tr,rgba(0,0,0,0.08)); vertical-align:middle; }
  tr.off td { opacity:.5; }
  .az { font-size:11.5px; opacity:.75; white-space:nowrap; }
  .nm { font-weight:600; }
  .pt { font-size:11.5px; opacity:.65; }
  .stamp { display:inline-block; border:1.5px solid currentColor; border-radius:3px; padding:0 5px; font-size:9.5px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; transform: rotate(-3deg); white-space:nowrap; }
  .chip { display:inline-block; font-size:10.5px; padding:1px 7px; border-radius:10px; background:rgba(0,0,128,0.08); white-space:nowrap; }
  .btn { border:1px solid rgba(0,0,128,0.35); background:rgba(var(--ea-krgb,255,255,255),0.6); color:var(--ea-akzent,#000080); border-radius:8px; padding:5px 10px; font:inherit; font-size:12px; font-weight:600; cursor:pointer; white-space:nowrap; }
  .btn:hover { background:rgba(var(--ea-krgb,255,255,255),0.9); }
  .btn.pri { background:var(--ea-akzent,#000080); color:#fff; border-color:var(--ea-akzent,#000080); }
  .btn.del { color:${COL.out}; border-color:rgba(178,34,34,0.45); }
  .btn.del.arm { background:${COL.out}; color:#fff; }
  .btn[disabled] { opacity:.5; cursor:default; }
  .seg { display:inline-flex; flex-wrap:wrap; border:1px solid rgba(0,0,128,0.3); border-radius:8px; overflow:hidden; }
  .seg button { border:0; background:rgba(var(--ea-krgb,255,255,255),0.5); padding:5px 10px; font:inherit; font-size:12px; cursor:pointer; color:var(--ea-schrift); }
  .seg button + button { border-left:1px solid rgba(0,0,128,0.2); }
  .seg button.on { background:var(--ea-akzent,#000080); color:#fff; }
  input, select, textarea { font:inherit; font-size:13px; padding:6px 8px; border-radius:8px; border:1px solid var(--ea-tr2,rgba(0,0,0,0.2)); background:rgba(var(--ea-krgb,255,255,255),0.75); color:var(--ea-schrift); box-sizing:border-box; width:100%; }
  textarea { min-height:54px; resize:vertical; }
  input:focus, select:focus, textarea:focus { outline:2px solid rgba(0,0,128,0.35); outline-offset:0; }
  .form { display:grid; grid-template-columns: repeat(4, 1fr); gap:10px 12px; }
  .compact .form { grid-template-columns: 1fr 1fr; }
  .f { display:flex; flex-direction:column; gap:3px; min-width:0; }
  .f.w2 { grid-column: span 2; } .f.w4 { grid-column: 1 / -1; }
  .f > label { font-size:10.5px; text-transform:uppercase; letter-spacing:.07em; opacity:.65; }
  .f.chk { flex-direction:row; align-items:center; gap:8px; } .f.chk input { width:auto; }
  .bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:flex-end; margin-top:10px; }
  .msg { font-size:12px; margin-right:auto; }
`;

class Base extends Geruest {
  static get schmal() { return 620; }
  static get defaults() { return { entity: "" }; }
  static get css() { return ""; }
  static get throttle() { return 5000; }
  constructor(c, el) {
    super(); const K = this.constructor;
    this._config = REG.util.grenzen(REG.util.formen({ ...JSON.parse(JSON.stringify(K.defaults)), ...(c || {}) }, K.defaults), K.grenzen || {});
    this._rv = -1;
    this._rahmen(el, `${CSS}${K.css}`, `<div class="load">Lade Akten…</div>`, "glass", true);
    const stop = (ev) => { const p = ev.composedPath()[0]; if (p && /^(INPUT|TEXTAREA|SELECT)$/.test(p.tagName)) ev.stopPropagation(); };
    this.shadowRoot.addEventListener("keydown", stop);
    this.shadowRoot.addEventListener("keyup", stop);
  }
  _click(ev) {
    const n = klickZiel(ev, "act", "entity");
    if (!n) return;
    ev.stopPropagation();
    if (n.dataset.act) this.act(n.dataset.act, n.dataset.uid, n, ev); else mehrInfo(this.el, n.dataset.entity);
  }
  /* nur neu zeichnen, wenn zwischen schmal und breit gewechselt wird (Eingaben bleiben sonst stehen) */
  _neueBreite(alt) { if ((alt || this._w) < this.constructor.schmal !== this._compact()) this._paint(true); }
  _width() { return this._breite(300, 1600, 600); }
  get store() { return getStore(this._config.entity || ""); }
  set hass(h) {
    if (this.el.isConnected) this._seen = true; else if (this._seen) { if (this._ro) this._ro.disconnect(); this.store.subs.delete(this._sub); return; }
    this._hass = h;
    const s = this.store;
    if (!this._sub) { this._sub = () => this._paint(false); s.subs.add(this._sub); }
    if (!this._last || Date.now() - this._last > this.constructor.throttle) { this._last = Date.now(); load(s, h, false); }
    if (this._rv !== s.ver) this._paint(false);
  }
  /* Board-Wechsel: Abo am globalen Speicher loesen, sonst bleibt das alte Modul darin haengen */
  onDisconnect() {
    if (this._sub) { this.store.subs.delete(this._sub); this._sub = null; }
    if (this._ro) this._ro.disconnect();
  }
  _paint(force) {
    const s = this.store;
    if (!this._hass) return;
    if (!force && this._rv === s.ver) return;
    this._rv = s.ver;
    this.box.classList.toggle("compact", this._compact());
    if (s.err && !s.items) { this.box.innerHTML = `<div class="err">Speicher nicht lesbar: ${esc(s.err)}</div>`; return; }
    if (!s.items) return;
    try {
      this.render(s.items);
      this.box.querySelectorAll(".stale").forEach((n) => n.remove());
      if (s.err) this.box.insertAdjacentHTML("beforeend", `<div class="err stale">Speicher gerade nicht lesbar (${esc(s.err)}) – angezeigt wird der Stand von ${hhmm(s.okAt)}</div>`);
    } catch (e) { this.box.innerHTML = `<div class="err">Fehler: ${esc(e.message || e)}</div>`; }
  }
  async run(fn, btn) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { this.toast(`Fehler: ${e.message || e}`, true); } finally { if (btn && btn.isConnected) btn.disabled = false; }
  }
  toast(t, bad) { const m = this.shadowRoot.querySelector(".msg"); if (m) { m.textContent = t; m.style.color = bad ? COL.out : COL.inc; } }
  head(icon, text, metaTxt) {
    return `<div class="title"><span class="t"><ha-icon icon="${icon}"></ha-icon>${esc(text)}</span><span class="meta">${esc(metaTxt || `Stand ${de(today())}`)}</span></div>`;
  }
  find(uid) { return (this.store.items || []).find((e) => e.uid === uid); }
  act() {}
  render() {}
}

/* ---------- Formular (Neuer Vorgang + Bearbeiten im Journal) ---------- */
const formHTML = (e, cats, isNew) => {
  const o = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(Array.isArray(v) ? v[0] : v.l)}</option>`).join("");
  return `<div class="form">
    <div class="f w2"><label>Bezeichnung *</label><input name="name" value="${esc(e.name)}" placeholder="z. B. Kfz-Versicherung"></div>
    <div class="f"><label>Vorgangsart</label><select name="typ">${o(TYP, e.typ)}</select></div>
    <div class="f"><label>Betrag in € *</label><input name="betrag" class="mono" inputmode="decimal" value="${e.betrag ? fmt(e.betrag) : ""}" placeholder="0,00"></div>
    <div class="f"><label>Turnus</label><select name="iv">${o(IV, e.iv)}</select></div>
    <div class="f"><label>${isNew ? "Erstfälligkeit *" : "Nächste Fälligkeit *"}</label><input name="due" type="date" value="${esc(e.due || today())}"></div>
    <div class="f"><label>Laufzeit bis</label><input name="ende" type="date" value="${esc(e.ende || "")}"></div>
    <div class="f"><label>Kategorie</label><input name="kat" list="fin-kats" value="${esc(e.kat)}" placeholder="z. B. Versicherung"><datalist id="fin-kats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>
    <div class="f w2"><label>Zahlungspartner</label><input name="partner" value="${esc(e.partner)}" placeholder="Firma / Person"></div>
    <div class="f w2"><label>Referenz / Vertrags- / Rechnungsnr.</label><input name="ref" class="mono" value="${esc(e.ref)}"></div>
    <div class="f w4"><label>Vermerk</label><textarea name="notiz">${esc(e.notiz)}</textarea></div>
    <div class="f chk w2"><input type="checkbox" name="ls"${e.ls ? " checked" : ""} id="ls"><label for="ls">Lastschrift / Dauerauftrag (läuft automatisch)</label></div>
    ${isNew ? "" : `<div class="f chk w2"><input type="checkbox" name="done"${e.done ? " checked" : ""} id="dn"><label for="dn">Erledigt / archiviert</label></div>`}
  </div>`;
};
const readForm = (root, base) => {
  const v = (n) => { const x = root.querySelector(`[name="${n}"]`); return x ? (x.type === "checkbox" ? x.checked : x.value.trim()) : undefined; };
  const bs = String(v("betrag") || "").replace(/[\s€]/g, "");
  const betrag = /,/.test(bs) ? Number(bs.replace(/\./g, "").replace(",", ".")) : /^\d{1,3}(\.\d{3})+$/.test(bs) ? Number(bs.replace(/\./g, "")) : Number(bs);
  const e = { ...base, name: v("name"), typ: v("typ"), betrag: Math.abs(betrag), iv: v("iv"), due: v("due"), ende: v("ende") || null,
    kat: v("kat"), partner: v("partner"), ref: v("ref"), notiz: v("notiz"), ls: v("ls") };
  const dn = v("done"); if (dn !== undefined) e.done = dn;
  if (!e.name) return [null, "Bezeichnung fehlt."];
  if (!betrag || isNaN(betrag)) return [null, "Betrag fehlt oder ist ungültig."];
  if (!e.due) return [null, "Fälligkeit fehlt."];
  if (e.ende && e.ende < e.due) return [null, "Laufzeitende liegt vor der Fälligkeit."];
  e.tag = e.iv === "einmalig" ? null : (base.tag && base.due === e.due ? base.tag : pd(e.due).getDate());
  return [e, null];
};
const catsOf = (items) => [...new Set(items.map((e) => e.kat).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));

/* ---------- fin-kpi ---------- */
class Kpi extends Base {
  static get css() {
    return `.k { display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; }
    .compact .k { grid-template-columns: 1fr 1fr; }
    .c { padding:10px 12px; } .c .l { font-size:10.5px; text-transform:uppercase; letter-spacing:.07em; opacity:.65; }
    .c .v { font-size:22px; font-weight:700; margin-top:2px; } .compact .c .v { font-size:18px; }
    .c .s { font-size:11.5px; opacity:.7; margin-top:2px; }`;
  }
  render(items) {
    const t = today(), d30 = iso(new Date(Date.now() + 30 * 864e5)), d365 = iso(new Date(Date.now() + 365 * 864e5));
    const act = items.filter((e) => !e.done);
    let fixOut = 0, fixIn = 0, odN = 0, odS = 0, o30 = 0, i30 = 0, y12 = 0, nOpen = 0, sOpen = 0;
    for (const e of act) {
      const sg = TYP[e.typ].s, m = monthly(e);
      if (sg < 0) fixOut += m; else fixIn += m;
      if (e.due && e.due < t) { odN++; odS += sg * e.betrag; }
      if (e.iv === "einmalig" && sg < 0) { nOpen++; sOpen += e.betrag; }
      for (const d of occ(e, d30)) { if (d < t) continue; if (sg < 0) o30 += e.betrag; else i30 += e.betrag; }
      if (sg < 0) for (const d of occ(e, d365)) { if (d >= t) y12 += e.betrag; }
    }
    const sal = fixIn - fixOut;
    const tile = (l, v, cls, s) => `<div class="inner c"><div class="l">${l}</div><div class="v num ${cls}" style="text-align:left">${v}</div><div class="s">${s}</div></div>`;
    this.box.innerHTML = this.head("mdi:scale-balance", this._config.title || "Finanzübersicht", `${act.length} aktive Vorgänge${act.some((e) => e.betrag == null) ? ` · ${act.filter((e) => e.betrag == null).length} ohne Betrag` : ""} · Stand ${de(t)}`) + `<div class="k">
      ${tile("Fixkosten je Monat", eur(fixOut), "out", "Dauerzahlungen + wiederkehrende Rechnungen")}
      ${tile("Regelm. Einnahmen je Monat", eur(fixIn), "inc", "auf den Monat umgerechnet")}
      ${tile("Saldo je Monat", eur(sal, true), sal >= 0 ? "inc" : "out", "Einnahmen − Fixkosten")}
      ${tile("Fällig nächste 30 Tage", eur(o30), "out", `Eingänge erwartet: ${eur(i30)}`)}
      ${tile("Überfällig", odN ? `${odN} · ${eur(Math.abs(odS))}` : "keine", odN ? "warn" : "inc", odN ? "Fälligkeit überschritten, nicht gebucht" : "alles fristgerecht")}
      ${tile("Belastung 12 Monate", eur(y12), "out", `offene Einzelrechnungen: ${nOpen} · ${eur(sOpen)}`)}
    </div>`;
  }
}

/* ---------- fin-due ---------- */
class Due extends Base {
  static get defaults() { return { entity: "", days: 30 }; }
  render(items) {
    const t = today(), n = Number(this._config.days) || 30, to = iso(new Date(Date.now() + n * 864e5)), cp = this._compact();
    const rows = items.filter((e) => !e.done && e.due && e.due <= to).sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));
    let sOut = 0, sIn = 0;
    const tr = rows.map((e) => {
      const T = TYP[e.typ], dd = days(t, e.due), sg = T.s;
      if (sg < 0) sOut += e.betrag; else sIn += e.betrag;
      const st = dd < 0 ? `<span class="stamp warn">überfällig ${-dd} T</span>` : dd === 0 ? `<span class="stamp out">heute</span>` : `<span class="pt">in ${dd} T</span>`;
      return `<tr><td class="mono" style="white-space:nowrap">${de(e.due)}<br>${st}</td>
        ${cp ? "" : `<td class="mono az">${esc(e.az)}</td>`}
        <td><div class="nm">${esc(e.name)}</div><div class="pt">${esc([e.partner, IV[e.iv][0], e.ls ? "Lastschrift" : ""].filter(Boolean).join(" · "))}</div></td>
        <td class="num ${sg < 0 ? "out" : "inc"}">${eur(mitVz(e), true)}</td>
        <td style="text-align:right"><button class="btn${e.ls ? "" : " pri"}" data-act="book" data-uid="${esc(e.uid)}" title="Buchen: ${e.iv === "einmalig" ? "Vorgang wird erledigt" : "Fälligkeit rückt " + IV[e.iv][0] + " weiter"}">${T.act}</button></td></tr>`;
    }).join("");
    this.box.innerHTML = this.head("mdi:calendar-clock", this._config.title || `Fälligkeiten · ${n} Tage`, `${rows.length} Posten`) +
      (rows.length ? `<table><thead><tr><th>Fällig</th>${cp ? "" : "<th>Az.</th>"}<th>Vorgang</th><th class="num">Betrag</th><th></th></tr></thead><tbody>${tr}</tbody>
      <tfoot><tr><td colspan="${cp ? 2 : 3}" style="font-weight:600;border:0">Summe Zeitraum</td><td class="num" style="border:0"><span class="out">${eur(-sOut, true)}</span><br><span class="inc">${eur(sIn, true)}</span></td><td style="border:0"></td></tr></tfoot></table>`
      : `<div class="empty">Keine Fälligkeiten in den nächsten ${n} Tagen.</div>`) + `<div class="bar"><span class="msg"></span></div>`;
  }
  act(a, uid, btn) {
    const e = this.find(uid); if (!e || a !== "book") return;
    this.run(async () => { await book(this._hass, this.store, e); this.toast(`${e.az || e.name} gebucht.`); }, btn);
  }
}

/* ---------- fin-plan ---------- */
class Plan extends Base {
  static get grenzen() { return { months: [1, 60, 12] }; }
  static get defaults() { return { entity: "", months: 12 }; }
  static get css() { return `svg { display:block; } svg text { fill:var(--ea-schrift); font-size:11px; } .lg { display:flex; justify-content:center; gap:14px; font-size:12px; margin-top:6px; } .lg i { display:inline-block; width:11px; height:9px; border-radius:2px; margin-right:5px; }`; }
  render(items) {
    const cnt = Number(this._config.months) || 12, now = new Date(), t = today();
    const ms = Array.from({ length: cnt }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 1));
    const end = iso(new Date(now.getFullYear(), now.getMonth() + cnt, 0));
    const O = new Array(cnt).fill(0), I = new Array(cnt).fill(0);
    for (const e of items) for (const d of occ(e, end)) {
      const dd = pd(d < t ? t : d); const k = (dd.getFullYear() - now.getFullYear()) * 12 + dd.getMonth() - now.getMonth();
      if (k < 0 || k >= cnt) continue;
      if (TYP[e.typ].s < 0) O[k] += e.betrag; else I[k] += e.betrag;
    }
    const W = this._width(), cp = this._compact(), H = cp ? 200 : 230, pL = 52, pR = 6, pT = 10, pB = 34, pw = W - pL - pR, ph = H - pT - pB;
    const mx = Math.max(50, ...O, ...I), unit = REG.util.stufe(mx > 5000 ? 1000 : mx > 2000 ? 500 : mx > 800 ? 200 : mx > 300 ? 100 : 50, mx), top = Math.ceil(mx / unit) * unit;
    const Y = (v) => pT + ph - (v / top) * ph, step = pw / cnt, bw = step * 0.36;
    let g = "";
    for (const v of REG.util.achse(0, top + 0.1, unit)) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--ea-schrift)" stroke-opacity="${v ? 0.08 : 0.3}"/><text x="${pL - 5}" y="${Y(v) + 4}" text-anchor="end">${fmt(v, 0)}</text>`;
    ms.forEach((m, i) => {
      const x = pL + step * i + step * 0.12, sal = I[i] - O[i];
      g += `<rect x="${x.toFixed(1)}" y="${Y(O[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(O[i])).toFixed(1)}" rx="2" fill="${COL.out}" fill-opacity=".85"><title>${MON[m.getMonth()]} ${m.getFullYear()} Ausgaben: ${eur(O[i])}</title></rect>`;
      g += `<rect x="${(x + bw + 2).toFixed(1)}" y="${Y(I[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(I[i])).toFixed(1)}" rx="2" fill="${COL.inc}" fill-opacity=".85"><title>${MON[m.getMonth()]} ${m.getFullYear()} Einnahmen: ${eur(I[i])}</title></rect>`;
      g += `<text x="${pL + step * i + step / 2}" y="${H - 18}" text-anchor="middle">${(cp && step < 34) || step < 26 ? MON[m.getMonth()].charAt(0) : MON[m.getMonth()]}</text>`;
      if (step > (cp ? 40 : 38)) g += `<text x="${pL + step * i + step / 2}" y="${H - 4}" text-anchor="middle" style="font-size:10px;fill:${sal >= 0 ? COL.inc : COL.out}">${vz(sal)}</text>`;
    });
    const so = O.reduce((a, b) => a + b, 0), si = I.reduce((a, b) => a + b, 0);
    this.box.innerHTML = this.head("mdi:chart-bar", this._config.title || `Zahlungsplan · ${cnt} Monate`, `Saldo ${eur(si - so, true)}`) +
      `<svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg><div class="lg"><span><i style="background:${COL.out}"></i>Ausgaben ${eur(so)}</span><span><i style="background:${COL.inc}"></i>Einnahmen ${eur(si)}</span></div>
      <div class="sub">Vorausschau aus Turnus und Fälligkeit aktiver Vorgänge; Überfälliges zählt im laufenden Monat. Untere Zahl = Monatssaldo in €.</div>`;
  }
}

/* ---------- fin-cats ---------- */
class Cats extends Base {
  static get css() { return `.r { display:grid; grid-template-columns: minmax(90px, 30%) 1fr auto; gap:8px; align-items:center; padding:5px 0; border-bottom:1px solid var(--ea-tr,rgba(0,0,0,0.07)); font-size:13px; }
    .bw { height:9px; border-radius:5px; background:var(--ea-tr,rgba(0,0,0,0.07)); overflow:hidden; } .bw i { display:block; height:100%; background:${COL.out}; border-radius:5px; }`; }
  render(items) {
    const m = {};
    for (const e of items) if (!e.done && TYP[e.typ].s < 0) { const k = e.kat || "ohne Kategorie"; m[k] = (m[k] || 0) + monthly(e); }
    const rows = Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), tot = rows.reduce((a, [, v]) => a + v, 0), mx = rows.length ? rows[0][1] : 1;
    this.box.innerHTML = this.head("mdi:folder-table-outline", this._config.title || "Fixkosten nach Kategorie", `je Monat ${eur(tot)}`) +
      (rows.length ? rows.map(([k, v]) => `<div class="r"><span>${esc(k)}</span><span class="bw"><i style="width:${((v / mx) * 100).toFixed(1)}%"></i></span><span class="num">${eur(v)} <span class="pt">${fmt((v / tot) * 100, 0)} %</span></span></div>`).join("")
        : `<div class="empty">Noch keine wiederkehrenden Ausgaben erfasst.</div>`) + `<div class="sub">Nur wiederkehrende Ausgaben, auf den Monat umgerechnet.</div>`;
  }
}

/* ---------- fin-form ---------- */
class Form extends Base {
  static get throttle() { return 15000; }
  render(items) {
    if (this.box.querySelector(".form")) { const dl = this.box.querySelector("#fin-kats"); if (dl) dl.innerHTML = catsOf(items).map((c) => `<option value="${esc(c)}">`).join(""); return; }
    this.box.innerHTML = this.head("mdi:file-document-edit-outline", this._config.title || "Neuer Vorgang", "Erfassung") +
      formHTML({ typ: "rechnung", iv: "einmalig", name: "", betrag: 0, due: today(), kat: "", partner: "", ref: "", notiz: "", ls: false }, catsOf(items), true) +
      `<div class="bar"><span class="msg"></span><button class="btn" data-act="reset">Leeren</button><button class="btn pri" data-act="save">Vorgang anlegen</button></div>`;
  }
  act(a, uid, btn) {
    if (a === "reset") { this.box.innerHTML = ""; this._paint(true); return; }
    if (a !== "save") return;
    const [e, err] = readForm(this.box, { hist: [], done: false });
    if (err) { this.toast(err, true); return; }
    e.az = nextAz(this.store, e.typ);
    this.run(async () => { await save(this._hass, this.store, e, true); this.box.innerHTML = ""; this._paint(true); this.toast(`Erfasst unter Az. ${e.az}.`); }, btn);
  }
}

/* ---------- fin-journal ---------- */
class Journal extends Base {
  static get css() { return `.tools { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px; } .tools input { max-width:240px; }
    tr.ed > td { background:rgba(0,0,128,0.04); } .acts { display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap; }
    .hist { font-size:11.5px; opacity:.75; margin-top:8px; }`; }
  constructor(c, el) { super(c, el); this._f = { typ: "alle", st: "aktiv", q: "" }; this._ed = null; }
  render(items) {
    if (!this.box.querySelector(".tools")) {
      const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, l]) => `<button data-act="f:${k}:${v}" class="${this._f[k] === v ? "on" : ""}">${l}</button>`).join("")}</div>`;
      this.box.innerHTML = this.head("mdi:book-open-variant", this._config.title || "Journal", "") +
        `<div class="tools">${seg("typ", [["alle", "Alle"], ["rechnung", "Rechnungen"], ["abo", "Dauerzahlungen"], ["einnahme", "Einnahmen"]])}
        ${seg("st", [["aktiv", "Aktiv"], ["erledigt", "Erledigt"], ["alle", "Alle"]])}<input type="search" placeholder="Suchen: Name, Partner, Az., Kategorie" value="${esc(this._f.q)}"></div>
        <div class="tb"></div><div class="bar"><span class="msg"></span></div>`;
      this.box.querySelector('input[type="search"]').addEventListener("input", (ev) => { this._f.q = ev.target.value; this._editLock = false; this._table(true); });
    }
    this._table();
  }
  /* merken: Eingaben eines offenen Formulars nach dem Neuaufbau wieder einsetzen (v1.3.4: Suche, Filter und Aktionen an anderen Zeilen verwarfen sie) */
  _table(merken) {
    const alt = merken && this._ed ? this.box.querySelector(`.edit[data-uid="${CSS_ESC(this._ed)}"]`) : null;
    const werte = alt ? [...alt.querySelectorAll("[name]")].map((x) => [x.name, x.type === "checkbox" ? x.checked : x.value]) : [];
    const items = this.store.items || [], f = this._f, q = f.q.toLowerCase(), cp = this._compact();
    const list = items.filter((e) => (f.typ === "alle" || e.typ === f.typ) && (f.st === "alle" || (f.st === "aktiv") === !e.done) &&
      (!q || [e.name, e.partner, e.az, e.kat, e.ref, e.notiz].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => (a.done - b.done) || String(a.due || "9").localeCompare(String(b.due || "9")) || a.name.localeCompare(b.name));
    const cols = cp ? 4 : 7;
    const rows = list.map((e) => {
      const T = TYP[e.typ], sg = T.s;
      let r = `<tr class="${e.done ? "off" : ""}${this._ed === e.uid ? " ed" : ""}">
        ${cp ? "" : `<td class="mono az">${esc(e.az || "—")}</td>`}
        <td><div class="nm">${esc(e.name)}</div><div class="pt">${esc([e.partner, e.kat].filter(Boolean).join(" · "))}</div></td>
        ${cp ? "" : `<td><span class="chip">${T.l}</span></td><td class="pt">${IV[e.iv][0]}${e.ende ? `<br>bis ${de(e.ende)}` : ""}</td>`}
        <td class="num ${sg < 0 ? "out" : "inc"}">${eur(mitVz(e), true)}</td>
        <td class="mono" style="white-space:nowrap">${e.done ? '<span class="stamp inc">erledigt</span>' : de(e.due)}</td>
        <td><div class="acts"><button class="btn" data-act="edit" data-uid="${esc(e.uid)}">${this._ed === e.uid ? "Schließen" : "Bearbeiten"}</button>
          <button class="btn del" data-act="del" data-uid="${esc(e.uid)}">Löschen</button></div></td></tr>`;
      if (this._ed === e.uid) {
        r += `<tr class="ed"><td colspan="${cols}"><div class="edit" data-uid="${esc(e.uid)}">${formHTML(e, catsOf(items), false)}
          ${e.hist.length ? `<div class="hist">Buchungen: ${e.hist.slice(0, 6).map((h) => `${de(h.d)} (${eur(h.b)}${h.f ? ", fällig " + de(h.f) : ""})`).join(" · ")}${e.hist.length > 6 ? " …" : ""}</div>` : ""}
          <div class="bar">${e.hist.length ? `<button class="btn" data-act="unbook" data-uid="${esc(e.uid)}">Letzte Buchung zurücknehmen</button>` : ""}
          ${!e.done ? `<button class="btn" data-act="book" data-uid="${esc(e.uid)}">${T.act} buchen</button>` : ""}
          <button class="btn" data-act="edit" data-uid="${esc(e.uid)}">Abbrechen</button><button class="btn pri" data-act="save" data-uid="${esc(e.uid)}">Änderungen speichern</button></div></div></td></tr>`;
      }
      return r;
    }).join("");
    const tb = this.box.querySelector(".tb");
    const keepEd = this._ed && tb.querySelector(`.edit[data-uid="${CSS_ESC(this._ed)}"]`) && this._editLock;
    if (keepEd) return; /* offenes Formular nicht durch Neuladen ueberschreiben */
    tb.innerHTML = list.length ? `<table><thead><tr>${cp ? "" : "<th>Az.</th>"}<th>Vorgang</th>${cp ? "" : "<th>Art</th><th>Turnus</th>"}<th class="num">Betrag</th><th>Fällig</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : `<div class="empty">Keine Vorgänge für diese Auswahl.</div>`;
    const neu = werte.length ? tb.querySelector(`.edit[data-uid="${CSS_ESC(this._ed)}"]`) : null;
    if (neu) for (const [n, v] of werte) { const x = neu.querySelector(`[name="${n}"]`); if (x) { if (x.type === "checkbox") x.checked = v; else x.value = v; } }
    this.box.querySelector(".title .meta").textContent = `${list.length} von ${items.length} Vorgängen`;
    this._editLock = !!this._ed;
  }
  act(a, uid, btn) {
    if (a.startsWith("f:")) {
      const [, k, v] = a.split(":"); this._f[k] = v;
      this.box.querySelectorAll(`.seg[data-k="${k}"] button`).forEach((b) => b.classList.toggle("on", b.dataset.act === a));
      this._editLock = false; this._table(true); return;
    }
    const e = this.find(uid); if (!e) return;
    if (a === "edit") { this._ed = this._ed === uid ? null : uid; this._editLock = false; this._table(); return; }
    if (a === "del") {
      if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Wirklich löschen?"; setTimeout(() => { if (btn.isConnected) { btn.classList.remove("arm"); btn.textContent = "Löschen"; } }, 4000); return; }
      /* v1.3.4: Formular erst nach dem Erfolg schliessen – schlug der Aufruf fehl, waren die Eingaben weg */
      this.run(async () => { await remove(this._hass, this.store, e); if (this._ed === uid) this._ed = null; this._editLock = false; this._table(true); this.toast(`${e.az || e.name} gelöscht.`); }, btn);
      return;
    }
    if (a === "book" || a === "unbook") {
      this.run(async () => { await (a === "book" ? book : unbook)(this._hass, this.store, e); this._editLock = false; this._table(this._ed !== uid); this.toast(`${e.az || e.name}: ${a === "book" ? "gebucht" : "letzte Buchung zurückgenommen"}.`); }, btn);
      return;
    }
    if (a === "save") {
      const root = this.box.querySelector(`.edit[data-uid="${CSS_ESC(uid)}"]`);
      const [n, err] = readForm(root, e);
      if (err) { this.toast(err, true); return; }
      if (n.typ !== e.typ && e.az && e.az.slice(0, 2) !== TYP[n.typ].p) n.az = nextAz(this.store, n.typ);
      this.run(async () => { await save(this._hass, this.store, n, false); if (this._ed === uid) this._ed = null; this._editLock = false; this._table(true); this.toast(`${n.az || n.name} gespeichert.`); }, btn);
    }
  }
}
const CSS_ESC = (s) => (window.CSS && window.CSS.escape ? window.CSS.escape(s) : String(s).replace(/"/g, '\\"'));

/* ======================= Anmeldung beim Atlas ======================= */
const { f, NUM, TXT } = REG.util.feld, ENT = f("entity", "Speicher (To-do-Liste)", { entity: { domain: "todo" } }), T = (n, l) => f(n, l, TXT), N = (n, l, min, max) => f(n, l, NUM(min, max));
const LIST = [
  ["fin-kpi", Kpi, "Finanzen: Kennzahlen", [ENT, T("title", "Titel")]],
  ["fin-due", Due, "Finanzen: Fälligkeiten", [ENT, T("title", "Titel"), N("days", "Vorschau (Tage)", 1, 365)]],
  ["fin-plan", Plan, "Finanzen: Zahlungsplan", [ENT, T("title", "Titel"), N("months", "Monate", 3, 36)]],
  ["fin-cats", Cats, "Finanzen: Kategorien", [ENT, T("title", "Titel")]],
  ["fin-journal", Journal, "Finanzen: Journal (bearbeiten/löschen)", [ENT, T("title", "Titel")]],
  ["fin-form", Form, "Finanzen: Neuer Vorgang", [ENT, T("title", "Titel")]],
];
for (const [type, K, label, fields] of LIST) REG.melde(type, K, { label, fields, blank: () => ({ type, entity: "" }) });

});

/* ===== energie-atlas-allround ===== */
/* energie-atlas-allround – Teil von Energie-Atlas */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;

/* ---------------- Helfer ---------------- */
const { esc, isSet, nf, fmt, zahl, ZAHL, statistik, sauber, klickZiel, mehrInfo, umrechnen, einheit, hhmm } = REG.util;
const clone = (o) => JSON.parse(JSON.stringify(o));
const S = (h, id) => (h && id ? h.states[id] : null);
/* freie Kacheln: nur reine Zahlen zaehlen, jeder andere Text („0.1.22“, „12:30“, „12 W“) bleibt, wie er ist */
const num = (h, id) => { const s = S(h, id); return s && ZAHL.test(s.state) ? zahl(s.state) : null; };
const unitOf = (h, id, u) => (u != null && u !== "" ? u : (S(h, id) && S(h, id).attributes.unit_of_measurement) || "");
/* W -> kW ab 1200, sonst Zahl mit Einheit */
const fmtU = (v, u, d) => {
  if (v == null || isNaN(v)) return { t: "–", u: u || "" };
  if (u === "W" && Math.abs(v) >= 1200) return { t: fmt(v / 1000, 2), u: "kW" };
  return { t: fmt(v, d == null ? (Math.abs(v) >= 100 ? 0 : 1) : d), u: u || "" };
};
const BAD = ["unavailable", "unknown", "none", ""];
const stTxt = (h, id) => { const s = S(h, id); if (!s) return null; return BAD.includes(String(s.state).toLowerCase()) ? null : s.state; };
/* Wert einer Entitaet fertig formatiert: Zahl mit Einheit, sonst Zustandstext, sonst "–" */
const fmtEnt = (h, id, unit, dec) => { const v = num(h, id); return v != null ? fmtU(v, unitOf(h, id, unit), dec) : { t: stTxt(h, id) ?? "–", u: "" }; };
/* wie fmtEnt, aber Zahl mit umgedrehtem Vorzeichen, wenn inv gesetzt (Zustandstexte bleiben) */
const fmtEntI = (h, id, unit, dec, inv) => { const v = inv ? num(h, id) : null; return v != null ? fmtU(-v, unitOf(h, id, unit), dec) : fmtEnt(h, id, unit, dec); };
const cut = (s, n) => { s = String(s ?? ""); return s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s; };
/* alle Entitaets-IDs aus einer Modul-Konfiguration (fuer den Aenderungs-Filter) */
const entIds = (o, out = new Set()) => { if (typeof o === "string") { if (/^[a-z_]+\.[a-z0-9_]+$/.test(o)) out.add(o); } else if (o && typeof o === "object") for (const k in o) entIds(o[k], out); return out; };
const pt = (cx, cy, r, a) => { const t = (a * Math.PI) / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; };
const P2 = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const arc = (cx, cy, r, a0, a1) => {
  if (Math.abs(a1 - a0) < 0.05) return "";
  const sw = a1 > a0 ? 1 : 0, big = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${P2(pt(cx, cy, r, a0))}A${r},${r} 0 ${big} ${sw} ${P2(pt(cx, cy, r, a1))}`;
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/* v1.13: Spur-, Akzent- und Textfarbe kommen beim Zeichnen aus den Atlas-Variablen (SVG-Attribute koennen keine var() lesen) */
let TR = "rgba(0,0,0,0.10)", AK = "#000080", TX = "#000";
const DEF = ["#000080", "#ffa600", "#6a1b9a", "#43a047", "#1e6fd9", "#b22222", "#00897b", "#8d6e63"];
const ACTIVE = ["on", "true", "home", "open", "heat", "heating", "läuft", "an", "ein", "ok", "running", "online", "connected"];
const isOn = (s) => { if (s == null) return false; const v = zahl(s); if (v != null) return v > 0; return ACTIVE.includes(String(s).toLowerCase()); };
/* Pumpe: enger als isOn - "online"/"connected" heisst nicht, dass sie laeuft */
const PUMP_ON = ["on", "true", "running", "läuft", "an", "ein", "heat", "heating"];
const pumpOn = (s) => { if (s == null) return false; const v = zahl(s); if (v != null) return v > 0; return PUMP_ON.includes(String(s).toLowerCase()); };
/* Einheiten umrechnen (W/kW/MW, Wh/kWh/MWh); null = nicht umrechenbar, wird dann gemeldet statt falsch addiert */
/* "on=#22c55e, off=#64748b" -> Map (Kleinbuchstaben) */
const parseColors = (txt) => {
  const m = {};
  if (Array.isArray(txt)) { for (const x of txt) if (x && x.state != null) m[String(x.state).toLowerCase()] = x.color; return m; }
  String(txt || "").split(/[,;\n]/).forEach((p) => { const i = p.indexOf("="); if (i > 0) m[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim(); });
  return m;
};
/* "> 0", "!= off", "== on", "on" ... -> true/false; leer = immer zeigen */
const showIf = (expr, state) => {
  if (expr == null || String(expr).trim() === "") return true;
  const m = /^\s*(==|!=|>=|<=|>|<|=)?\s*([\s\S]*?)\s*$/.exec(String(expr));
  if (!m) return true;
  const op = m[1] || "==", rhs = m[2];
  const st = state == null ? "unavailable" : String(state).toLowerCase(), rl = rhs.toLowerCase();
  /* nicht verfuegbar: nur zeigen, wenn genau danach gefragt wird (z.B. "== unavailable"), sonst ausblenden */
  if (BAD.includes(st)) return BAD.includes(rl) ? (op === "!=" ? st !== rl : st === rl) : false;
  /* Zahl rechts: hoechstens ein Dezimaltrenner, Einheit dahinter erlaubt ("10 W"); "10.0.1" bleibt Text */
  const rn = /^-?\d+([.,]\d+)?(\s*[^\d\s.,].*)?$/.test(rhs), a = zahl(state) ?? NaN, b = parseFloat(rhs.replace(",", "."));
  if (rn && isNaN(a) && op !== "==" && op !== "=" && op !== "!=") return false;
  const nb = rn && !isNaN(a) && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(String(state).trim());
  const L = nb ? a : st, R = nb ? b : rl;
  switch (op) { case ">": return L > R; case "<": return L < R; case ">=": return L >= R; case "<=": return L <= R; case "!=": return L != R; default: return L == R; } // eslint-disable-line eqeqeq
};
/* Tempo-Stufen fuer Fluss-Animation: 0 = steht, sonst Sekunden je Durchlauf (quantisiert, damit nicht staendig neu gezeichnet wird) */
const speed = (ratio) => { const r = clamp(Math.abs(ratio), 0, 1); if (r < 0.01) return 0; const lv = Math.ceil(r * 8); return +(3.6 / lv).toFixed(2); };

const CSS = `
  :host { display:block; }
  .w { color:var(--ea-schrift); box-sizing:border-box; font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); position:relative; }
  .title { display:flex; align-items:center; justify-content:center; gap:8px; font-size:15px; font-weight:600; margin-bottom:10px; }
  .title ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
  .inner, .tile { background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); border-radius:12px; box-sizing:border-box; }
  .num { font-variant-numeric: tabular-nums; }
  .err { color:#a11a1a; font-size:13px; } .ld { opacity:.6; font-size:13px; text-align:center; padding:12px; }
  .ent { cursor:pointer; }
  svg text { font-family:inherit; } svg text:not([fill]) { fill:var(--ea-schrift); }
  @keyframes dash { to { stroke-dashoffset: -24; } }
  @keyframes shim { to { stroke-dashoffset: -48; } }
  @keyframes dashr { to { stroke-dashoffset: 24; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  .fl { animation: dash var(--d,2s) linear infinite; } .fl.r { animation-name: dashr; }
  .shim { animation: shim var(--d,3s) linear infinite; }
  @media (prefers-reduced-motion: reduce) { .fl, .shim, .imp { animation: none !important; } }
`;

/* ---------------- Basis ---------------- */
class Base extends REG.util.Geruest {
  static get schwelle() { return 8; }
  static get defaults() { return {}; }
  static get css() { return ""; }
  static get throttle() { return 1500; }
  constructor(c, el) {
    super();
    this.c = REG.util.formen({ ...clone(this.constructor.defaults), ...clone(c || {}) }, this.constructor.defaults);
    /* v1.3.4: Farben landen unveraendert im SVG -> Sonderzeichen maskieren; leere Listeneintraege weg */
    const sauber = (o) => { for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === "string") { if (/color$/.test(k)) o[k] = esc(v); } else if (Array.isArray(v)) { o[k] = v.filter((x) => x != null); o[k].forEach((x) => x && typeof x === "object" && sauber(x)); } else if (v && typeof v === "object") sauber(v); } };
    sauber(this.c);
    this._sig = null;
    this._ids = [...entIds(this.c)];
    this._gid = `ea${Math.random().toString(36).slice(2, 8)}`;
    this._rahmen(el, `${CSS}${this.constructor.css}`, `<div class="ld">Lade…</div>`, "w", true); this.sr = this.shadowRoot;
  }
  _legNeu() { this._sig = null; if (this.h) this._draw(); }
  _neueBreite() { this._legNeu(); }
  _click(ev) {
    const n = klickZiel(ev, "ent", "tog");
    if (!n) return;
    ev.stopPropagation();
    if (!n.dataset.tog) { mehrInfo(this.el, n.dataset.ent); return; }
    if (!this.h || (this._togAt && Date.now() - this._togAt < 1200)) return;
    this._togAt = Date.now();
    Promise.resolve(this.h.callService("homeassistant", "toggle", { entity_id: n.dataset.tog })).catch((e) => { n.title = `Fehler: ${(e && e.message) || e}`; n.style.outline = "2px solid #c0392b"; setTimeout(() => { n.style.outline = ""; }, 3000); });
  }
  /* echte Breite (keine Obergrenze): Fluss-Raster und Baum setzen HTML-Knoten in px auf ein SVG - beide muessen dieselbe Breite haben */
  get W() { return this._breite(260, 6000, 600); }
  set hass(h) {
    if (this._gone) return;
    const now = Date.now();
    /* nur neu rechnen, wenn sich eine eigene Entitaet geaendert hat (HA tauscht das State-Objekt bei jeder Aenderung) - spaetestens jede Minute trotzdem */
    if (this.h && this._last && now - this._last < 60e3 && this._ids.every((id) => !h.states || h.states[id] === this.h.states[id])) { this.h = h; return; }
    this.h = h; if (REG.util.breiteAbwarten(this, () => this._draw())) return;
    const T = this.constructor.throttle;
    if (this._last && now - this._last < T) {
      if (!this._tm) this._tm = setTimeout(() => { this._tm = null; if (!this._gone && !document.hidden) { this._last = Date.now(); this._draw(); } }, T - (now - this._last) + 20);
      return;
    }
    this._last = now;
    this._draw();
  }
  _draw() {
    try {
      const cs = getComputedStyle(this.el), gv = (k, d) => (cs.getPropertyValue(k) || "").trim() || d;
      TR = gv("--ea-tr", "rgba(0,0,0,0.10)"); AK = gv("--ea-akzent", "#000080"); TX = gv("--ea-text", gv("--primary-text-color", "#000"));   /* v1.3.4: im dunklen Design sonst schwarz auf dunkel */
      const html = this.render(this.h);
      if (html != null && html !== this._sig) { this._sig = html; this.box.innerHTML = html; if (this.after) this.after(); }
    } catch (e) { this._sig = null; this.box.innerHTML = `<div class="err">Fehler: ${esc(e.message || e)}</div>`; }
  }
  onDisconnect() { this._gone = true; if (this._tm) clearTimeout(this._tm); if (this._ro) this._ro.disconnect(); }
  /* Klickziel: tap_action */
  tap(entity, action) {
    if (!entity || action === "none") return "";
    return action === "toggle" ? ` data-tog="${esc(entity)}"` : ` data-ent="${esc(entity)}"`;
  }
}

/* ===================== allround-kacheln ===================== */
const GAUGES = [["none", "keine (Icon + Wert)"], ["center-arc", "Nullpunkt-Bogen (−/+)"], ["center-bar", "Nullpunkt-Balken (−/+)"],
  ["dual-arc", "Doppel-Ring (2 Werte)"], ["led-arc", "LED-Bogen (Segmente)"], ["led-bar", "LED-Balken (Segmente)"],
  ["compass", "Kompass 360°"], ["needle", "Tachonadel mit Skala"]];
class Tiles extends Base {
  static get defaults() { return { columns: 3, tiles: [{ name: "Wert", icon: "mdi:information-outline", entity: "", gauge: "none" }] }; }
  static get css() {
    return `
    .grid { display:grid; gap:8px; }
    .tile { min-height:70px; padding:6px 6px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1px; min-width:0; text-align:center;
      backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); -webkit-backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); }
    .tile[data-ent], .tile[data-tog] { cursor:pointer; }
    .tile ha-icon { --mdc-icon-size:22px; }
    .tn { font-size:11px; line-height:1.25; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
    .tv { font-size:16px; line-height:1.25; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
    .tv small, .sub small { font-size:11px; font-weight:400; opacity:.65; margin-left:2px; }
    .sub { font-size:11px; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
    .tile svg { display:block; width:100%; max-height:120px; }
    .bar { width:100%; padding:2px 2px 0; box-sizing:border-box; }
    .mm { display:flex; justify-content:space-between; width:100%; font-size:10px; opacity:.55; padding:0 4px; box-sizing:border-box; }
    `;
  }
  render(h) {
    const c = this.c, cols = clamp(Math.round(nf(c.columns, 3)), 1, 8);
    const parts = (c.tiles || []).filter((t) => t && isSet(t.entity)).map((t) => this.tile(h, t)).filter((x) => x);
    if (!parts.length) return `<div class="ld">Keine Kachel sichtbar</div>`;
    return `<div class="grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${parts.join("")}</div>`;
  }
  tile(h, t) {
    const s = S(h, t.entity), raw = s ? s.state : null, v0 = num(h, t.entity), v = v0 != null && t.invert ? -v0 : v0;
    /* "Nur zeigen wenn" prueft den angezeigten (ggf. umgedrehten) Wert */
    if (!showIf(t.show_if, v0 != null && t.invert ? String(v) : raw)) return "";
    const dec = t.decimals === "" || t.decimals == null ? null : Number(t.decimals);
    const unit = unitOf(h, t.entity, t.unit), sc = parseColors(t.state_colors);
    const stCol = raw != null ? sc[String(raw).toLowerCase()] : null;
    const base = t.color || AK, col = stCol || base;
    const valTxt = v != null ? fmtU(v, unit, dec) : { t: stTxt(h, t.entity) == null ? "–" : String(raw), u: "" };
    let sub = "";
    if (t.sub_entity) { const f = fmtEntI(h, t.sub_entity, t.sub_unit, t.sub_decimals === "" || t.sub_decimals == null ? null : Number(t.sub_decimals), t.sub_invert);
      sub = `<div class="sub num">${esc(f.t)}<small>${esc(f.u)}</small></div>`; }
    const kdv = t.deckkraft === "" || t.deckkraft == null ? null : clamp(Number(t.deckkraft), 0, 100) / 100;
    const kd = kdv == null ? "" : ` style="--ea-kachel:${kdv};--ea-kbf:${kdv === 0 ? "none" : "blur(var(--ea-blur,10px))"}"`;
    const nm = `<div class="tn">${esc(t.name || (s && s.attributes.friendly_name) || t.entity || "")}</div>`;
    const val = `<div class="tv num" style="color:${v == null && !stCol ? TX : col}">${esc(valTxt.t)}<small>${esc(valTxt.u)}</small></div>`;
    const g = t.gauge || "none";
    let body;
    if (g === "none") body = `<ha-icon icon="${esc(t.icon || (s && s.attributes.icon) || "mdi:information-outline")}" style="color:${col}"></ha-icon>${nm}${val}${sub}`;
    else body = this.gauge(h, t, g, v, col, valTxt, nm, sub);
    return `<div class="tile"${this.tap(t.entity, t.tap_action || "more-info")} title="${esc(t.name || t.entity || "")}"${kd}>${body}</div>`;
  }
  gauge(h, t, g, v, col, vt, nm, sub) {
    const ok = v != null, neg = t.neg_color || "#22c55e";
    const vtxt = (fill) => `<text x="60" text-anchor="middle" class="num" style="font-size:17px;font-weight:700;fill:${fill}"`;
    const ut = (y) => `<text x="60" y="${y}" text-anchor="middle" style="font-size:9px;opacity:.6">${esc(vt.u)}</text>`;
    if (g === "center-arc" || g === "center-bar") {
      const mn = nf(t.min, -5000), mx = nf(t.max, 5000);
      const r = !ok ? 0 : v >= 0 ? clamp(v / (mx > 0 ? mx : 1), 0, 1) : -clamp(v / (mn < 0 ? mn : -1), 0, 1);
      const fc = r < 0 ? neg : col;
      if (g === "center-arc") {
        const cx = 60, cy = 62, R = 48;
        const fill = r === 0 ? "" : `<path d="${arc(cx, cy, R, 270, 270 + 90 * r)}" stroke="${fc}" stroke-width="10" fill="none" stroke-linecap="round"/>`;
        return `<svg viewBox="0 0 120 70"><path d="${arc(cx, cy, R, 180, 360)}" stroke="${TR}" stroke-width="10" fill="none" stroke-linecap="round"/>${fill}
          <line x1="${cx}" y1="${cy - R - 8}" x2="${cx}" y2="${cy - R + 8}" stroke="${TX}" stroke-opacity=".35" stroke-width="1.5"/>
          ${vtxt(ok ? fc : "#9e9e9e")} y="${cy - 8}">${esc(vt.t)}</text>${ut(cy + 4)}</svg>
          <div class="mm num"><span>${fmt(mn, 0)}</span><span>0</span><span>${fmt(mx, 0)}</span></div>${nm}${sub}`;
      }
      const w = Math.abs(r) * 50;
      return `<div class="tv num" style="color:${ok ? fc : "#9e9e9e"}">${esc(vt.t)}<small>${esc(vt.u)}</small></div>
        <svg class="bar" viewBox="0 0 100 12" preserveAspectRatio="none"><rect x="0" y="3" width="100" height="6" rx="3" fill="${TR}"/>
        ${w > 0 ? `<rect x="${r < 0 ? 50 - w : 50}" y="3" width="${w}" height="6" rx="2" fill="${fc}"/>` : ""}
        <rect x="49.6" y="0" width="0.8" height="12" fill="${TX}" fill-opacity=".45"/></svg>
        <div class="mm num"><span>${fmt(mn, 0)}</span><span>0</span><span>${fmt(mx, 0)}</span></div>${nm}${sub}`;
    }
    if (g === "dual-arc") {
      const mn = nf(t.min, 0), mx = nf(t.max, 100), p = ok ? clamp((v - mn) / (mx - mn || 1), 0, 1) : 0;
      const v2r = num(h, t.entity2), v2 = v2r != null && t.invert2 ? -v2r : v2r, mn2 = nf(t.min2, 0), mx2 = nf(t.max2, 100), p2 = v2 != null ? clamp((v2 - mn2) / (mx2 - mn2 || 1), 0, 1) : 0, c2 = t.color2 || "#a855f7";
      const f2 = fmtEntI(h, t.entity2, t.unit2, null, t.invert2);
      const cx = 60, cy = 56, a0 = 135;
      return `<svg viewBox="0 0 120 102">
        <path d="${arc(cx, cy, 46, a0, a0 + 270)}" stroke="${TR}" stroke-width="8" fill="none" stroke-linecap="round"/>
        ${p > 0 ? `<path d="${arc(cx, cy, 46, a0, a0 + 270 * p)}" stroke="${col}" stroke-width="8" fill="none" stroke-linecap="round"/>` : ""}
        <path d="${arc(cx, cy, 34, a0, a0 + 270)}" stroke="${TR}" stroke-width="6" fill="none" stroke-linecap="round"/>
        ${p2 > 0 ? `<path d="${arc(cx, cy, 34, a0, a0 + 270 * p2)}" stroke="${c2}" stroke-width="6" fill="none" stroke-linecap="round"/>` : ""}
        ${vtxt(ok ? TX : "#9e9e9e")} y="${cy + 2}">${esc(vt.t)}</text>${ut(cy + 13)}
        ${isSet(t.entity2) ? `<text x="${cx}" y="${cy + 30}" text-anchor="middle" class="num" style="font-size:10px;font-weight:600;fill:${c2}">${esc(f2.t)} ${esc(f2.u)}</text>` : ""}</svg>${nm}${sub}`;
    }
    if (g === "led-arc" || g === "led-bar") {
      const mn = nf(t.min, 0), mx = nf(t.max, 100), N = clamp(Math.round(nf(t.steps, 12)), 2, 60);
      const p = ok ? clamp((v - mn) / (mx - mn || 1), 0, 1) : 0, lit = Math.round(p * N);
      if (g === "led-arc") {
        const cx = 60, cy = 58, R = 44, a0 = 135, span = 270, L = (Math.PI * R * span) / 180, seg = L / N;
        const da = `${(seg * 0.72).toFixed(2)} ${(seg * 0.28).toFixed(2)}`;
        return `<svg viewBox="0 0 120 104"><path d="${arc(cx, cy, R, a0, a0 + span)}" stroke="${TR}" stroke-width="10" fill="none" stroke-dasharray="${da}"/>
          ${lit > 0 ? `<path d="${arc(cx, cy, R, a0, a0 + (span * lit) / N)}" stroke="${col}" stroke-width="10" fill="none" stroke-dasharray="${da}"/>` : ""}
          ${vtxt(ok ? TX : "#9e9e9e")} y="${cy + 6}">${esc(vt.t)}</text>${ut(cy + 19)}</svg>
          <div class="mm num"><span>${fmt(mn, 0)}</span><span>${fmt(mx, 0)}</span></div>${nm}${sub}`;
      }
      const seg = 100 / N, da = `${(seg * 0.75).toFixed(3)} ${(seg * 0.25).toFixed(3)}`;
      return `<div class="tv num" style="color:${ok ? col : "#9e9e9e"}">${esc(vt.t)}<small>${esc(vt.u)}</small></div>
        <svg class="bar" viewBox="0 0 100 10" preserveAspectRatio="none"><line x1="0" y1="5" x2="100" y2="5" stroke="${TR}" stroke-width="8" stroke-dasharray="${da}"/>
        ${lit > 0 ? `<line x1="0" y1="5" x2="${((100 * lit) / N).toFixed(3)}" y2="5" stroke="${col}" stroke-width="8" stroke-dasharray="${da}"/>` : ""}</svg>
        <div class="mm num"><span>${fmt(mn, 0)}</span><span>${fmt(mx, 0)}</span></div>${nm}${sub}`;
    }
    if (g === "compass") {
      const cx = 60, cy = 56, R = 42, a = ok ? ((v % 360) + 360) % 360 : null;
      const lab = [["N", 0], ["O", 90], ["S", 180], ["W", 270]].map(([l, d]) => { const p = pt(cx, cy, R - 12, d - 90); return `<text x="${p[0].toFixed(1)}" y="${(p[1] + 3.5).toFixed(1)}" text-anchor="middle" style="font-size:10px;font-weight:${l === "N" ? 700 : 400};opacity:.7">${l}</text>`; }).join("");
      const ticks = Array.from({ length: 36 }, (_, i) => { const a0 = i * 10 - 90, p1 = pt(cx, cy, R, a0), p2 = pt(cx, cy, R - (i % 9 === 0 ? 6 : 3), a0); return `<line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}" stroke="${TX}" stroke-opacity=".3" stroke-width="1"/>`; }).join("");
      let mk = "";
      if (a != null) { const tip = pt(cx, cy, R + 2, a - 90), l = pt(cx, cy, R - 9, a - 90 - 7), r = pt(cx, cy, R - 9, a - 90 + 7), tail = pt(cx, cy, 10, a + 90);
        mk = `<polygon points="${P2(tip)} ${P2(l)} ${P2(r)}" fill="${col}"/><line x1="${tail[0].toFixed(1)}" y1="${tail[1].toFixed(1)}" x2="${pt(cx, cy, R - 10, a - 90).map((x) => x.toFixed(1)).join('" y2="')}" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity=".55"/>`; }
      return `<svg viewBox="0 0 120 104"><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${TR}" stroke-width="6"/>${ticks}${lab}${mk}
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" class="num" style="font-size:12px;font-weight:700">${a == null ? "–" : fmt(a, 0) + "°"}</text></svg>${nm}${sub}`;
    }
    if (g === "needle") {
      const mn = nf(t.min, 0), mx = nf(t.max, 100), p = ok ? clamp((v - mn) / (mx - mn || 1), 0, 1) : 0, cx = 60, cy = 58, R = 44, a0 = 135;
      const ticks = Array.from({ length: 11 }, (_, i) => { const a = a0 + i * 27, big = i % 5 === 0, p1 = pt(cx, cy, R, a), p2 = pt(cx, cy, R - (big ? 9 : 5), a);
        return `<line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}" stroke="${TX}" stroke-opacity="${big ? 0.6 : 0.35}" stroke-width="${big ? 1.6 : 1}"/>`; }).join("");
      const pl = pt(cx, cy, R + 8, a0), pr = pt(cx, cy, R + 8, a0 + 270), tip = pt(cx, cy, R - 6, a0 + 270 * p), back = pt(cx, cy, 8, a0 + 270 * p + 180);
      return `<svg viewBox="0 0 120 104"><path d="${arc(cx, cy, R + 3, a0, a0 + 270)}" stroke="${TR}" stroke-width="3" fill="none"/>
        ${ok && p > 0 ? `<path d="${arc(cx, cy, R + 3, a0, a0 + 270 * p)}" stroke="${col}" stroke-width="3" fill="none"/>` : ""}${ticks}
        <text x="${pl[0].toFixed(1)}" y="${(pl[1] + 6).toFixed(1)}" text-anchor="middle" style="font-size:8px;opacity:.6">${fmt(mn, 0)}</text>
        <text x="${pr[0].toFixed(1)}" y="${(pr[1] + 6).toFixed(1)}" text-anchor="middle" style="font-size:8px;opacity:.6">${fmt(mx, 0)}</text>
        ${ok ? `<line x1="${back[0].toFixed(1)}" y1="${back[1].toFixed(1)}" x2="${tip[0].toFixed(1)}" y2="${tip[1].toFixed(1)}" stroke="${TX}" stroke-width="2.4" stroke-linecap="round"/>` : ""}
        <circle cx="${cx}" cy="${cy}" r="4" fill="${TX}"/>${vtxt(ok ? col : "#9e9e9e")} y="${cy + 30}">${esc(vt.t)}</text>${ut(cy + 41)}</svg>${nm}${sub}`;
    }
    return `<div class="err">Unbekannte Gauge: ${esc(g)}</div>`;
  }
}

/* ===================== sankey ===================== */
class Sankey extends Base {
  static get defaults() {
    return { name: "", hub_name: "", unit: "", decimals: "", height: 220, show_balance: true, balance_tolerance: 3,
      sources: [{ name: "Solar", entity: "", color: "#e0a000" }, { name: "Netz", entity: "", color: "#b22222" }],
      targets: [{ name: "Haus", entity: "", color: "#000080" }, { name: "Speicher", entity: "", color: "#1e6fd9" }] };
  }
  static get css() { return `.sk { padding:6px; } .sk svg { display:block; width:100%; } .sk .bal { text-align:center; font-size:11px; opacity:.7; margin-top:2px; } .sk .bal.warn { color:#b26a00; opacity:1; font-weight:600; }`; }
  render(h) {
    const c = this.c, W = this.W - 14, nMax = Math.max((c.sources || []).length, (c.targets || []).length), H = Math.max(clamp(nf(c.height, 220), 100, 800), nMax * 30 + 24);
    const src = (c.sources || []).filter((x) => x && x.entity), tgt = (c.targets || []).filter((x) => x && x.entity);
    if (!src.length || !tgt.length) return `<div class="inner sk"><div class="ld">Quellen und Verbraucher eintragen</div></div>`;
    const u = unitOf(h, src[0].entity, c.unit), dec = c.decimals === "" || c.decimals == null ? null : Number(c.decimals);
    const bad = [];
    const miss = [];
    const val = (e) => { const v = num(h, e.entity); if (v == null) { miss.push(e.name || e.entity); return null; } const x = umrechnen(v, unitOf(h, e.entity), u); if (x == null) { bad.push(e.name || e.entity); return null; } return Math.max(0, x); };
    const sv = src.map(val), tv = tgt.map(val);
    const sumS = sv.reduce((a, b) => a + (b || 0), 0), sumT = tv.reduce((a, b) => a + (b || 0), 0), tot = Math.max(sumS, sumT, 1e-9);
    const txtW = (arr, vals) => Math.max(...arr.map((e, i) => { const f = fmtU(vals[i], u, dec); return Math.max(String(e.name || e.entity).length * 7, (f.t.length + f.u.length + 9) * 6); })) + 10;
    const nodeW = 10, gap = 8, wl = clamp(txtW(src, sv), 50, W * 0.3), wr = clamp(txtW(tgt, tv), 50, W * 0.3), x0 = wl, x1 = W - wr - nodeW, xm = (x0 + x1) / 2;
    const hub = !!(c.hub_name && String(c.hub_name).trim());
    const avail = (n) => H - 24 - gap * (n - 1);
    const scale = Math.max(0, Math.min(avail(src.length), avail(tgt.length))) / tot;
    const col = (e, i) => e.color || DEF[i % DEF.length];
    /* jeder Knoten bekommt mindestens Platz fuer seine zwei Textzeilen; reicht die Hoehe nicht, waechst das Bild */
    let yEnd = 0;
    const stack = (vals) => { let y = 12; let pc = -1e9; const out = vals.map((v) => { const hh = Math.max(2, (v || 0) * scale); y = Math.max(y, pc + 28 - hh / 2); const r = { y, h: hh }; pc = y + hh / 2; y += hh + gap; return r; }); yEnd = Math.max(yEnd, y); return out; };
    const Ls = stack(sv), Lt = stack(tv), HV = Math.max(H, yEnd + 4);
    const band = (xa, ya, xb, yb, w, color, k) => {
      if (w < 0.6) return "";
      const mx = (xa + xb) / 2, d = `M${xa.toFixed(1)},${ya.toFixed(1)} C${mx.toFixed(1)},${ya.toFixed(1)} ${mx.toFixed(1)},${yb.toFixed(1)} ${xb.toFixed(1)},${yb.toFixed(1)}`;
      return `<path d="${d}" stroke="${color}" stroke-opacity=".38" stroke-width="${w.toFixed(1)}" fill="none"/>
        <path class="shim" d="${d}" stroke="#fff" stroke-opacity=".45" stroke-width="${clamp(w * 0.25, 1, 4).toFixed(1)}" fill="none" stroke-linecap="round" stroke-dasharray="14 34" style="--d:${(1.6 + (k % 4) * 0.25).toFixed(2)}s"/>`;
    };
    let bands = "";
    if (hub) {
      const hubH = tot * scale, hubY = Math.max(16, (HV - hubH) / 2);   // Platz fuer die Beschriftung darueber
      let ys = hubY;
      src.forEach((e, i) => { const w = (sv[i] || 0) * scale; bands += band(x0 + nodeW, Ls[i].y + w / 2, xm, ys + w / 2, w, col(e, i), i); ys += w; });
      let yt = hubY;
      tgt.forEach((e, i) => { const w = (tv[i] || 0) * scale; bands += band(xm + nodeW, yt + w / 2, x1, Lt[i].y + w / 2, w, col(e, i), i + 3); yt += w; });
      bands += `<rect x="${xm}" y="${hubY.toFixed(1)}" width="${nodeW}" height="${Math.max(2, hubH).toFixed(1)}" rx="3" fill="${AK}" fill-opacity=".7"/>
        <text x="${(xm + nodeW / 2).toFixed(1)}" y="${(hubY - 4).toFixed(1)}" text-anchor="middle" style="font-size:11px;font-weight:600">${esc(c.hub_name)}</text>`;
    } else {
      /* ohne Knoten: jede Quelle anteilig auf alle Verbraucher */
      const off = tgt.map(() => 0), so = src.map(() => 0);
      src.forEach((e, i) => tgt.forEach((t, j) => {
        const f = ((sv[i] || 0) * (tv[j] || 0)) / tot, w = f * scale;
        bands += band(x0 + nodeW, Ls[i].y + so[i] + w / 2, x1, Lt[j].y + off[j] + w / 2, w, col(e, i), i + j);
        so[i] += w; off[j] += w;
      }));
    }
    const node = (x, L, e, i, v, right) => {
      const f = fmtU(v, u, dec), pc = v == null ? "" : ` · ${fmt((v / tot) * 100, 0)} %`;
      const tx = right ? x + nodeW + 6 : x - 6, an = right ? "start" : "end", cy = L.y + L.h / 2, nm = cut(e.name || e.entity, Math.floor(((right ? wr : wl) - 10) / 7));
      return `<g data-ent="${esc(e.entity)}" class="ent"><rect x="${x}" y="${L.y.toFixed(1)}" width="${nodeW}" height="${L.h.toFixed(1)}" rx="3" fill="${col(e, i)}"/>
        <text x="${tx}" y="${(cy - 2).toFixed(1)}" text-anchor="${an}" style="font-size:12px;font-weight:600"><title>${esc(e.name || e.entity)}</title>${esc(nm)}</text>
        <text x="${tx}" y="${(cy + 11).toFixed(1)}" text-anchor="${an}" class="num" style="font-size:11px;opacity:.75">${esc(f.t)} ${esc(f.u)}${pc}</text></g>`;
    };
    /* Bilanz: Summen beider Seiten, Differenz ab balance_tolerance % hervorgehoben */
    const fs = fmtU(sv.some((v) => v != null) ? sumS : null, u, dec), ft = fmtU(tv.some((v) => v != null) ? sumT : null, u, dec), fd = fmtU(Math.abs(sumS - sumT), u, dec), diff = Math.abs(sumS - sumT) > (tot * nf(c.balance_tolerance, 3)) / 100;
    const bal = `<div class="bal${diff || bad.length || miss.length ? " warn" : ""}">${miss.length ? `unvollständig, fehlt: ${esc(miss.join(", "))} · ` : ""}Quellen ${esc(fs.t)} ${esc(fs.u)} · Verbraucher ${esc(ft.t)} ${esc(ft.u)}${diff ? ` · ${sumS > sumT ? "nicht zugeordnet" : "Quelle fehlt"} ${esc(fd.t)} ${esc(fd.u)}` : ""}${bad.length ? ` · Einheit passt nicht: ${esc(bad.join(", "))}` : ""}</div>`;
    const nodes = src.map((e, i) => node(x0, Ls[i], e, i, sv[i], false)).join("") + tgt.map((e, i) => node(x1, Lt[i], e, i, tv[i], true)).join("");
    return `<div class="inner sk">${c.name ? `<div class="title">${esc(c.name)}</div>` : ""}<svg viewBox="0 0 ${W} ${HV}" height="${HV}">${bands}${nodes}</svg>${c.show_balance === false && !bad.length && !miss.length ? "" : bal}</div>`;
  }
}

/* ===================== flow-grid ===================== */
const POS = [["tl", "oben links"], ["tc", "oben Mitte"], ["tr", "oben rechts"], ["ml", "Mitte links"], ["c", "Mitte"], ["mr", "Mitte rechts"],
  ["bl", "unten links"], ["bc", "unten Mitte"], ["br", "unten rechts"]];
const PXY = { tl: [0, 0], tc: [1, 0], tr: [2, 0], ml: [0, 1], c: [1, 1], mr: [2, 1], bl: [0, 2], bc: [1, 2], br: [2, 2] };
class FlowGrid extends Base {
  static get defaults() {
    return { name: "", height: 300, max: 5000, invert_all: false, link_values: true,
      nodes: [{ id: "pv", name: "Solar", icon: "mdi:solar-power", entity: "", pos: "tl", color: "#e0a000" },
        { id: "haus", name: "Haus", icon: "mdi:home", entity: "", pos: "c", color: "#000080" },
        { id: "netz", name: "Netz", icon: "mdi:transmission-tower", entity: "", pos: "tr", color: "#b22222" }],
      links: [{ from: "pv", to: "haus", entity: "", color: "#e0a000", invert: false }, { from: "netz", to: "haus", entity: "", color: "#b22222", invert: false }] };
  }
  static get css() {
    return `
    .fg { position:relative; padding:0; }
    .fg svg { position:absolute; inset:0; width:100%; height:100%; }
    .nd { position:absolute; transform:translate(-50%,-50%); width:var(--nd,84px); min-height:0; padding:6px 4px; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;
      background: rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) + 0.25)); border:2px solid var(--nc,#000080); border-radius:50%; box-sizing:border-box; aspect-ratio:1; }
    .nd ha-icon { --mdc-icon-size:22px; color:var(--nc,#000080); }
    .nd .n { font-size:10px; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:calc(var(--nd,84px) - 8px); }
    .nd .v { font-size:12px; font-weight:700; white-space:nowrap; }
    `;
  }
  render(h) {
    const c = this.c, W = this.W, H = clamp(nf(c.height, 300), 160, 900), mx = Math.max(1, nf(c.max, 5000));
    const nodes = (c.nodes || []).filter((n) => n && n.id), byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    /* Knotengroesse folgt der Kartengroesse; Mittelpunkte mit festem Randabstand, damit kein Kreis abgeschnitten wird */
    const R = clamp(Math.min(W / 8, (H - 20) / 6), 20, 42), pad = R + 6; /* 3 Reihen passen ohne Ueberlappung uebereinander */
    const xy = (n) => { const p = PXY[n.pos] || PXY.c; return [pad + ((W - 2 * pad) * p[0]) / 2, pad + ((H - 2 * pad) * p[1]) / 2]; };
    let svg = "";
    (c.links || []).forEach((l, i) => {
      const a = byId[l.from], b = byId[l.to];
      if (!a || !b) return;
      let v = num(h, l.entity);
      const roh = v;   // Beschriftung zeigt den echten Sensorwert, invert dreht nur die Laufrichtung
      /* invert_all dreht alle Verbindungen; invert je Verbindung dreht sie (nochmals) - beides gesetzt = wieder normal */
      if (v != null && !!l.invert !== !!c.invert_all) v = -v;
      const [ax, ay] = xy(a), [bx, by] = xy(b), dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
      const sx = ax + (dx / d) * R, sy = ay + (dy / d) * R, ex = bx - (dx / d) * R, ey = by - (dy / d) * R;
      const color = l.color || DEF[i % DEF.length], lmax = nf(l.max, mx);
      const sp = v == null ? 0 : speed(v / lmax), path = `M${sx.toFixed(1)},${sy.toFixed(1)} L${ex.toFixed(1)},${ey.toFixed(1)}`;
      svg += `<path d="${path}" stroke="${color}" stroke-opacity=".22" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      if (sp) svg += `<path class="fl${v < 0 ? " r" : ""}" d="${path}" stroke="${color}" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="0.1 11.9" style="--d:${sp}s"/>`;
      if (l.entity && c.link_values !== false && !l.hide_value) { const f = fmtU(roh, unitOf(h, l.entity, l.unit), null), mxp = (sx + ex) / 2, myp = (sy + ey) / 2;
        svg += `<g data-ent="${esc(l.entity)}" class="ent"><rect x="${(mxp - 30).toFixed(1)}" y="${(myp - 9).toFixed(1)}" width="60" height="16" rx="8" style="fill:rgb(var(--ea-krgb,255,255,255))" fill-opacity=".7"/>
          <text x="${mxp.toFixed(1)}" y="${(myp + 3).toFixed(1)}" text-anchor="middle" class="num" style="font-size:10px;font-weight:600;fill:${v == null ? "#9e9e9e" : color}">${esc(f.t)} ${esc(f.u)}</text></g>`; }
    });
    const nd = nodes.map((n, i) => {
      const nv = n.invert ? num(h, n.entity) : null;   // Vorzeichen umdrehen: nur bei Zahlen, Zustandstexte bleiben
      const [x, y] = xy(n), f = !n.entity ? null : nv != null ? fmtU(-nv, unitOf(h, n.entity, n.unit), null) : fmtEnt(h, n.entity, n.unit, null);
      return `<div class="nd"${n.entity ? ` data-ent="${esc(n.entity)}"` : ""} style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--nd:${Math.round(2 * R)}px;--nc:${n.color || DEF[i % DEF.length]};cursor:${n.entity ? "pointer" : "default"}">
        <ha-icon icon="${esc(n.icon || "mdi:circle-outline")}"></ha-icon><div class="n">${esc(n.name || n.id)}</div>${f ? `<div class="v num">${esc(f.t)} ${esc(f.u)}</div>` : ""}</div>`;
    }).join("");
    return `${c.name ? `<div class="title">${esc(c.name)}</div>` : ""}<div class="inner fg" style="height:${H}px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${svg}</svg>${nd}</div>`;
  }
}

/* ===================== stacked-area ===================== */
class Stacked extends Base {
  static get defaults() {
    return { name: "", hours: 24, height: 160, unit: "", decimals: "",
      series: [{ name: "A", entity: "", color: "#e0a000" }, { name: "B", entity: "", color: "#1e6fd9" }] };
  }
  static get throttle() { return 5000; }
  static get css() {
    return `
    .sa { padding:8px 8px 6px; position:relative; }
    .sa .hd { display:flex; justify-content:space-between; align-items:baseline; font-size:14px; font-weight:600; margin-bottom:4px; }
    .sa .hd span { font-size:12px; font-weight:400; opacity:.7; }
    .sa svg { display:block; width:100%; }
    .lg { display:flex; justify-content:center; gap:14px; flex-wrap:wrap; font-size:12px; margin-top:6px; }
    .lg i { display:inline-block; width:9px; height:9px; border-radius:2px; margin-right:5px; }
    .tt { position:absolute; pointer-events:none; background:rgba(var(--ea-krgb,255,255,255),.92); border:1px solid var(--ea-tr2,rgba(0,0,0,.15)); border-radius:8px; padding:5px 8px; font-size:11px;
      white-space:nowrap; box-shadow:0 2px 6px rgba(0,0,0,.15); display:none; z-index:2; }
    .tt b { display:block; margin-bottom:2px; } .tt i { display:inline-block; width:8px; height:8px; border-radius:2px; margin-right:4px; }
    .sx { position:absolute; top:28px; bottom:30px; width:1px; background:rgba(0,0,0,.4); pointer-events:none; display:none; }
    `;
  }
  async fetch() {
    if (this._loading || !this.h) return;
    this._loading = true;
    try {
      const c = this.c, ser = (c.series || []).filter((s) => s && s.entity), ids = [...new Set(ser.map((s) => s.entity))];
      const hrs = clamp(nf(c.hours, 24), 1, 24 * 14), t1 = Date.now(), t0 = t1 - hrs * 3600e3, step = 5 * 60e3;
      /* HA rechnet die Statistik gleich in die Einheit der ersten Reihe um (W/kW bzw. Wh/kWh) */
      const u0 = unitOf(this.h, ser[0] && ser[0].entity, c.unit), fam = einheit(u0), units = fam ? { [fam[0]]: fam[1] } : undefined;
      const n = Math.floor((t1 - t0) / step), t0r = Math.floor(t0 / step) * step;
      const res = await statistik(this.h, { ids, von: t0r, bis: t1, raster: "5minute", typen: ["mean", "change", "sum"], einheiten: units });
      const grid = ser.map((s) => { const arr = new Array(n).fill(null), zr = res[s.entity] || [];
        for (const r of zr.some((x) => x.mean != null) ? zr : sauber(zr)) { const k = Math.floor((r.start - t0r) / step); const v = r.mean != null ? r.mean : r.change; /* Leistung: Mittelwert; Zaehler: Verbrauch je 5 Min - nie der Zaehlerstand */ if (k >= 0 && k < n && v != null) arr[k] = v; }
        return arr; });
      this.data = { t0: t0r, step, n, grid, at: Date.now() };
      this.err = null;
    } catch (e) { this.err = e.message || String(e); this._errAt = Date.now(); }
    this._loading = false;
    if (this._gone) return;   // Board inzwischen verlassen: nicht mehr zeichnen
    this._sig = null; this._draw();
  }
  render(h) {
    const c = this.c;
    if ((!this._errAt || Date.now() - this._errAt > 60e3) && (!this.data || Date.now() - this.data.at > 5 * 60e3)) this.fetch();   /* v1.1.2: Fehlerpause auch mit altem Stand */
    if (this.err && !this.data) return `<div class="inner sa"><div class="err">${esc(this.err)}</div></div>`;
    if (!this.data) return `<div class="inner sa"><div class="ld">Lade Verlauf…</div></div>`;
    const serAll = (c.series || []).filter((s) => s && s.entity), d0 = this.data, W = this.W - 16, H = clamp(nf(c.height, 160), 60, 600);
    /* v1.2.0: Legende klickbar – ausgeblendete Reihen fallen aus Stapel und Summe */
    const L = REG.util.leg; L.init(this, c, serAll.map((s) => s.name || s.entity), serAll.map((s) => s.hidden));
    const gi = serAll.map((_, i) => i).filter((i) => !L.aus(this, i)), ser = gi.map((i) => serAll[i]), d = { ...d0, grid: gi.map((i) => d0.grid[i]) };
    const u = unitOf(h, ser[0] && ser[0].entity, c.unit), dec = c.decimals === "" || c.decimals == null ? null : Number(c.decimals);
    /* kumulieren; fehlt eine Reihe in einem Abschnitt, bleibt der ganze Abschnitt eine Luecke */
    const cum = [], tot = new Array(d.n).fill(null), us = ser.map((s) => unitOf(h, s.entity)), bi = us.map((x) => umrechnen(1, x, u) == null), badU = ser.filter((s, i) => bi[i]).map((s) => s.name || s.entity);
    for (let k = 0; k < d.n; k++) {
      let ok = true, acc = 0; const col = [];
      for (let i = 0; i < ser.length; i++) { const v = bi[i] ? null : d.grid[i][k]; if (v == null) { ok = false; break; } acc += Math.max(0, v); col.push(acc); }
      cum.push(ok ? col : null); if (ok) tot[k] = acc;
    }
    const maxV = Math.max(1e-9, ...tot.filter((x) => x != null));
    const X = (k) => (k / Math.max(1, d.n - 1)) * W, Y = (v) => H - (v / maxV) * (H - 6);
    let areas = "";
    for (let i = ser.length - 1; i >= 0; i--) {
      let path = "", seg = [];
      const flush = () => { if (seg.length > 1) { const top = seg.map(([k]) => `${X(k).toFixed(1)},${Y(cum[k][i]).toFixed(1)}`), bot = seg.slice().reverse().map(([k]) => `${X(k).toFixed(1)},${Y(i ? cum[k][i - 1] : 0).toFixed(1)}`);
        path += `M${top.join("L")}L${bot.join("L")}Z`; } seg = []; };
      for (let k = 0; k < d.n; k++) { if (cum[k]) seg.push([k]); else flush(); }
      flush();
      areas += `<path d="${path}" fill="${ser[i].color || DEF[gi[i] % DEF.length]}" fill-opacity=".55" stroke="${ser[i].color || DEF[gi[i] % DEF.length]}" stroke-width="1"/>`;
    }
    let line = "", run = [];
    const fl = () => { if (run.length > 1) line += `M${run.join("L")}`; run = []; };
    for (let k = 0; k < d.n; k++) { if (tot[k] != null) run.push(`${X(k).toFixed(1)},${Y(tot[k]).toFixed(1)}`); else fl(); }
    fl();
    let lk = -1; for (let k = d.n - 1; k >= 0; k--) if (tot[k] != null) { lk = k; break; }
    const last = lk < 0 ? null : tot[lk], lf = fmtU(last, u, dec), mf = fmtU(lk < 0 ? null : maxV, u, dec);
    /* Statistik hinkt ~5-10 min nach; aelter als 20 min = nicht mehr "jetzt" */
    const nowTxt = lk < 0 || lk >= d.n - 4 ? "jetzt" : `<b style="color:#a11a1a">zuletzt ${hhmm(d.t0 + lk * d.step)}</b>`;
    const hrs = nf(c.hours, 24);
    this._view = { ser, d, cum, tot, W, u, dec, X, us, gi };
    return `<div class="inner sa"><div class="hd">${esc(c.name || "")}<span>${this.err ? `<b style="color:#a11a1a">Aktualisierung fehlgeschlagen – letzter Stand · </b>` : ""}${badU.length ? `<b style="color:#b26a00">Einheit passt nicht: ${esc(badU.join(", "))}</b> · ` : ""}${lk < 0 ? "keine Daten" : `${nowTxt} ${esc(lf.t)} ${esc(lf.u)} · max ${esc(mf.t)} ${esc(mf.u)}`} · ${hrs} h</span></div>
      <svg viewBox="0 0 ${W} ${H}" height="${H}">${areas}<path d="${line}" stroke="${TX}" stroke-width="1.6" fill="none"/></svg>
      <div class="lg">${serAll.map((s, i) => `<span${L.attr(this, i, ` class="ent" data-ent="${esc(s.entity)}"`)}><i style="background:${s.color || DEF[i % DEF.length]}"></i>${esc(s.name || s.entity)}</span>`).join("")}<span><i style="background:${TX}"></i>Summe</span></div>
      <div class="sx"></div><div class="tt"></div></div>`;
  }
  after() {
    const svg = this.sr.querySelector(".sa svg"), tt = this.sr.querySelector(".tt"), sx = this.sr.querySelector(".sx"), wrap = this.sr.querySelector(".sa");
    if (!svg || !this._view) return;
    const hide = () => { tt.style.display = "none"; sx.style.display = "none"; lastK = -1; };
    svg.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") hide(); });
    /* Handy: kein mouseleave - Tooltip nach dem Tippen von selbst wieder ausblenden */
    let tHide = null;
    svg.addEventListener("pointerup", (ev) => { if (ev.pointerType !== "mouse") { clearTimeout(tHide); tHide = setTimeout(hide, 3000); } });
    let lastK = -1;
    const mv = (ev) => {
      const v = this._view, r = svg.getBoundingClientRect(), fx = (ev.clientX - r.left) / r.width, k = clamp(Math.round(fx * (v.d.n - 1)), 0, v.d.n - 1);
      const wr = wrap.getBoundingClientRect(), x = ev.clientX - wr.left;
      sx.style.display = "block"; sx.style.left = `${x}px`;
      if (k === lastK) return;
      lastK = k;
      const t = new Date(v.d.t0 + k * v.d.step);
      const rows = v.ser.map((s, i) => { const g = v.d.grid[i][k], f = fmtU(g == null ? null : Math.max(0, g), v.u, v.dec); return `<div><i style="background:${s.color || DEF[(v.gi ? v.gi[i] : i) % DEF.length]}"></i>${esc(s.name || s.entity)}: ${esc(f.t)} ${esc(f.u)}</div>`; }).join("");
      const tf = fmtU(v.tot[k], v.u, v.dec);
      tt.innerHTML = `<b>${t.toLocaleString("de-DE", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</b>${rows}<div style="margin-top:2px;font-weight:700">Summe: ${v.tot[k] == null ? "Lücke" : `${esc(tf.t)} ${esc(tf.u)}`}</div>`;
      tt.style.display = "block";
      const tw = tt.offsetWidth, L = x > wr.width / 2 ? x - tw - 10 : x + 10;
      tt.style.left = `${clamp(L, 4, Math.max(4, wr.width - tw - 4))}px`; tt.style.top = `${((wrap.querySelector(".hd") || {}).offsetHeight || 22) + 10}px`;
    };
    /* Pointer-Events: Maus, Stift und Finger gleich behandeln */
    svg.style.touchAction = "pan-y";   // senkrechtes Wischen scrollt die Seite weiter, waagerecht zeigt den Tooltip
    svg.addEventListener("pointermove", mv);
    svg.addEventListener("pointerdown", mv);
  }
}

/* ===================== hydronic-flow ===================== */
class Hydronic extends Base {
  static get defaults() {
    return { name: "", generator_name: "Therme", generator_icon: "mdi:water-boiler", generator_entity: "",
      consumer_name: "Heizkörper", consumer_icon: "mdi:radiator", consumer_entity: "",
      supply_temp: "", return_temp: "", supply_entity: "", return_entity: "", buffer_name: "Puffer", buffer_entity: "", pump_entity: "",
      supply_color: "#e53935", return_color: "#1e88e5", height: 200 };
  }
  static get css() {
    return `
    .hy { padding:6px; position:relative; }
    .hy svg { display:block; width:100%; }
    .imp { animation: spin 1.1s linear infinite; }
    `;
  }
  render(h) {
    const c = this.c, W = this.W - 14, H = clamp(nf(c.height, 200), 140, 500);
    const pumpS = c.pump_entity ? (S(h, c.pump_entity) || {}).state : null, pumpBad = !!c.pump_entity && (pumpS == null || BAD.includes(String(pumpS).toLowerCase())), run = c.pump_entity ? !pumpBad && pumpOn(pumpS) : true;
    const tS = num(h, c.supply_temp), tR = num(h, c.return_temp), sC = c.supply_color || "#e53935", rC = c.return_color || "#1e88e5";
    const bx = 14, bw = clamp(W * 0.2, 56, 140), bh = H * 0.62, by = (H - bh) / 2, cx2 = W - 14 - bw;
    const ySup = by + bh * 0.22, yRet = by + bh * 0.78, x0 = bx + bw, x1 = cx2;
    const box = (x, nm, icon, ent, col) => {
      const v = ent ? fmtEnt(h, ent, "", null) : null;
      return `<g${ent ? ` data-ent="${esc(ent)}" class="ent"` : ""}><rect x="${x}" y="${by}" width="${bw}" height="${bh}" rx="12" style="fill:rgb(var(--ea-krgb,255,255,255))" fill-opacity=".35" stroke="${col}" stroke-opacity=".5"/>
        <foreignObject x="${x}" y="${by + bh * 0.18}" width="${bw}" height="34"><div xmlns="http://www.w3.org/1999/xhtml" style="text-align:center"><ha-icon icon="${esc(icon)}" style="--mdc-icon-size:28px;color:${col}"></ha-icon></div></foreignObject>
        <text x="${x + bw / 2}" y="${by + bh * 0.62}" text-anchor="middle" style="font-size:12px;font-weight:600">${esc(nm)}</text>
        ${v ? `<text x="${x + bw / 2}" y="${by + bh * 0.62 + 15}" text-anchor="middle" class="num" style="font-size:11px;opacity:.75">${esc(v.t)} ${esc(v.u)}</text>` : ""}</g>`;
    };
    const pipe = (xa, xb, y, col, dirRight) => `<path d="M${xa},${y} L${xb},${y}" stroke="${col}" stroke-width="8" stroke-opacity=".3" stroke-linecap="round" fill="none"/>
      ${run ? `<path class="fl" d="M${xa},${y} L${xb},${y}" stroke="${col}" stroke-width="4" stroke-linecap="round" fill="none" stroke-dasharray="6 6" style="--d:1.6s"/>` : ""}`;
    const badge = (x, y, t, col, extraEnt, ent) => {
      const f = fmtU(t, "°C", 1), ex = extraEnt ? fmtEnt(h, extraEnt, "", null) : null;
      const txt = `${f.t} °C${ex ? ` · ${ex.t} ${ex.u}` : ""}`, w = 10 + txt.length * 6.2;
      return `<g${ent ? ` data-ent="${esc(ent)}" class="ent"` : ""}><rect x="${(x - w / 2).toFixed(1)}" y="${y - 22}" width="${w.toFixed(1)}" height="17" rx="8.5" fill="${col}"/>
        <text x="${x}" y="${y - 10}" text-anchor="middle" class="num" style="font-size:11px;font-weight:700;fill:#fff">${esc(txt)}</text></g>`;
    };
    let mid = "", xa = x0, xb = x1;
    const hasBuf = !!c.buffer_entity;
    if (hasBuf) {
      const pw = clamp(W * 0.1, 30, 80), px = (x0 + x1) / 2 - pw / 2, py = ySup - 14, ph = yRet - ySup + 28, bt = num(h, c.buffer_entity);
      mid += `<g data-ent="${esc(c.buffer_entity)}" class="ent"><defs><linearGradient id="${this._gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sC}" stop-opacity=".55"/><stop offset="1" stop-color="${rC}" stop-opacity=".55"/></linearGradient></defs>
        <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="${pw / 2}" fill="url(#${this._gid})" stroke="${TX}" stroke-opacity=".25"/>
        <text x="${px + pw / 2}" y="${py + ph / 2 - 2}" text-anchor="middle" style="font-size:10px;font-weight:600">${esc(c.buffer_name || "Puffer")}</text>
        <text x="${px + pw / 2}" y="${py + ph / 2 + 11}" text-anchor="middle" class="num" style="font-size:11px;font-weight:700">${bt == null ? "–" : fmt(bt, 1) + " °C"}</text></g>`;
      mid = pipe(x0, px, ySup, sC, true) + pipe(px + pw, x1, ySup, sC, true) + pipe(x1, px + pw, yRet, rC, false) + pipe(px, x0, yRet, rC, false) + mid;
      xa = px; xb = px + pw;
    } else mid = pipe(x0, x1, ySup, sC, true) + pipe(x1, x0, yRet, rC, false);
    const pr = clamp(W / 30, 9, 13), pX = hasBuf ? (x1 + xb) / 2 : (x0 + x1) / 2 + (x1 - x0) * 0.22;
    const pump = `<g${c.pump_entity ? ` data-ent="${esc(c.pump_entity)}" class="ent"` : ""}><circle cx="${pX}" cy="${yRet}" r="${pr}" style="fill:rgb(var(--ea-krgb,255,255,255))" stroke="${rC}" stroke-width="2"/>
      <g class="${run ? "imp" : ""}" style="transform-origin:${P2([pX, yRet]).replace(",", "px ")}px">${[0, 120, 240].map((a) => { const p = pt(pX, yRet, pr - 3, a); return `<path d="M${pX},${yRet} Q${P2(pt(pX, yRet, pr - 4, a - 35))} ${P2(p)}" stroke="${rC}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`; }).join("")}</g>
      <text x="${pX}" y="${yRet + pr + 13}" text-anchor="middle" style="font-size:10px;opacity:.7">Pumpe ${c.pump_entity ? (pumpBad ? "?" : run ? "läuft" : "aus") : ""}</text></g>`;
    const sX = hasBuf ? (x0 + xa) / 2 : (x0 + x1) / 2, rX = hasBuf ? (x0 + xa) / 2 : (x0 + x1) / 2 - (x1 - x0) * 0.18;
    const spread = !hasBuf && (c.supply_temp || c.return_temp) ? `<text x="${(x0 + x1) / 2}" y="${(ySup + yRet) / 2 + 4}" text-anchor="middle" class="num" style="font-size:11px;opacity:.65">Spreizung ${tS != null && tR != null ? fmt(tS - tR, 1) : "–"} K</text>` : "";
    return `<div class="inner hy">${c.name ? `<div class="title">${esc(c.name)}</div>` : ""}<svg viewBox="0 0 ${W} ${H}" height="${H}">
      ${mid}${box(bx, c.generator_name, c.generator_icon || "mdi:water-boiler", c.generator_entity, sC)}${box(cx2, c.consumer_name, c.consumer_icon || "mdi:radiator", c.consumer_entity, rC)}
      ${isSet(c.supply_temp) || isSet(c.supply_entity) ? badge(sX, ySup, tS, sC, c.supply_entity, c.supply_temp) : ""}${isSet(c.return_temp) || isSet(c.return_entity) ? badge(rX, yRet + 30, tR, rC, c.return_entity, c.return_temp) : ""}${pump}${spread}</svg></div>`;
  }
}

/* ===================== tree-flow ===================== */
class Tree extends Base {
  static get defaults() {
    return { name: "", max: 3000, warn_above: "", unit: "",
      root: { name: "Hausanschluss", icon: "mdi:home-lightning-bolt", entity: "", status: "" },
      branches: [{ name: "Zweig 1", icon: "mdi:power-socket-de", entity: "", status: "", warn_above: "", leaves: [] }] };
  }
  static get css() {
    return `
    .tr { position:relative; }
    .tr svg { position:absolute; inset:0; width:100%; height:100%; }
    .tn2 { position:absolute; transform:translateY(-50%); display:flex; align-items:center; gap:6px; padding:5px 8px; min-width:0; box-sizing:border-box;
      background: rgba(var(--ea-krgb,255,255,255),calc(var(--ea-kachel,0.1) + 0.25)); border:1px solid var(--ea-tr2,rgba(0,0,0,.12)); border-radius:10px; }
    .tn2 ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); flex:none; }
    .tn2 .t { min-width:0; } .tn2 .n { font-size:11px; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .tn2 .v { font-size:12px; font-weight:700; white-space:nowrap; }
    .tn2 .d { width:8px; height:8px; border-radius:50%; flex:none; margin-left:auto; }
    `;
  }
  render(h) {
    const c = this.c, W = this.W, mx = Math.max(1, nf(c.max, 3000)), rt = c.root || {};
    const br = (c.branches || []).filter((b) => b), leafCount = br.reduce((a, b) => a + Math.max(1, (b.leaves || []).length), 0);
    const three = br.some((b) => (b.leaves || []).length), rowH = 46, H = Math.max(rowH * 2, (three ? leafCount : br.length) * rowH + 12);
    const cols = three ? 3 : 2, cw = W / cols, nw = Math.min(170, cw - 26);
    const xs = [8, cw + 8, 2 * cw + 8];
    const val = (n) => num(h, n.entity);
    const stCol = (n) => { if (!n.status) return null; const s = S(h, n.status); if (!s || BAD.includes(String(s.state).toLowerCase())) return "#9e9e9e"; return isOn(s.state) ? "#43a047" : "#db4437"; };
    const nodeHtml = (n, x, y) => {
      const f = n.entity ? fmtEnt(h, n.entity, c.unit, null) : { t: "", u: "" }, sc = stCol(n);
      return `<div class="tn2"${n.entity ? ` data-ent="${esc(n.entity)}"` : ""} style="cursor:${n.entity ? "pointer" : "default"};left:${x}px;top:${y}px;width:${nw}px">
        <ha-icon icon="${esc(n.icon || "mdi:circle-medium")}"></ha-icon><div class="t"><div class="n">${esc(n.name || n.entity || "")}</div>${f.t ? `<div class="v num">${esc(f.t)} ${esc(f.u)}</div>` : ""}</div>
        ${sc ? `<i class="d" style="background:${sc}" title="${esc(n.status)}"></i>` : ""}</div>`;
    };
    const link = (x1, y1, x2, y2, n) => {
      const v = val(n), warn = nf(n.warn_above, nf(c.warn_above, null)), w = v == null ? 1.5 : 1.5 + clamp(Math.abs(v) / mx, 0, 1) * 9;
      const col = v == null ? "#9e9e9e" : warn != null && Math.abs(v) > warn ? "#db4437" : warn != null && Math.abs(v) > warn * 0.8 ? "#ffa600" : AK;
      const mxp = (x1 + x2) / 2;
      return `<path d="M${x1},${y1} C${mxp},${y1} ${mxp},${y2} ${x2},${y2}" stroke="${col}" stroke-opacity=".55" stroke-width="${w.toFixed(1)}" fill="none" stroke-linecap="round"/>`;
    };
    let y = 6, nodes = "", lines = "";
    const by = [];
    br.forEach((b) => {
      const n = three ? Math.max(1, (b.leaves || []).length) : 1, top = y; y += n * rowH;
      const cy = (top + y) / 2; by.push(cy);
      nodes += nodeHtml(b, xs[1], cy);
      (b.leaves || []).forEach((l, j) => { const ly = top + rowH * (j + 0.5); nodes += nodeHtml(l, xs[2], ly); lines += link(xs[1] + nw, cy, xs[2], ly, l); });
    });
    const ry = H / 2;
    nodes = nodeHtml(rt, xs[0], ry) + nodes;
    br.forEach((b, i) => { lines += link(xs[0] + nw, ry, xs[1], by[i], b); });
    return `${c.name ? `<div class="title">${esc(c.name)}</div>` : ""}<div class="inner tr" style="height:${H}px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${lines}</svg>${nodes}</div>`;
  }
}

/* ======================= Editor ======================= */
const { ENT, TXT, ICON, BOOL, COLOR, ANY, NUM, SEL, f } = REG.util.feld;
const TAP = SEL([["more-info", "Details öffnen"], ["toggle", "Umschalten"], ["none", "nichts"]]);
const TILE_F = [f("name", "Name", TXT), f("icon", "Icon", ICON), f("entity", "Entität", ENT), f("invert", "Vorzeichen umdrehen", BOOL), f("gauge", "Gauge-Art", SEL(GAUGES)),
  f("min", "Minimum (Nullpunkt-Gauges: negativ, z.B. -5000)", ANY), f("max", "Maximum", ANY), f("decimals", "Nachkommastellen (leer = automatisch)", NUM(0, 6)),
  f("unit", "Einheit (leer = von der Entität)", TXT), f("color", "Farbe", COLOR), f("neg_color", "Farbe negativ (Nullpunkt-Gauges)", COLOR),
  f("steps", "LED-Segmente (Standard 12)", NUM(2, 60)),
  f("entity2", "Doppel-Ring: zweite Entität (innen)", ENT), f("min2", "Doppel-Ring: Minimum innen", ANY), f("max2", "Doppel-Ring: Maximum innen", ANY), f("color2", "Doppel-Ring: Farbe innen", COLOR), f("unit2", "Doppel-Ring: Einheit innen (leer = von der Entität)", TXT), f("invert2", "Doppel-Ring: Vorzeichen innen umdrehen", BOOL),
  f("sub_entity", "Zweitwert klein darunter", ENT), f("sub_unit", "Zweitwert: Einheit (leer = von der Entität)", TXT), f("sub_decimals", "Zweitwert: Nachkommastellen", NUM(0, 6)), f("sub_invert", "Zweitwert: Vorzeichen umdrehen", BOOL), f("tap_action", "Klick auf die Kachel", TAP),
  f("state_colors", "Zustandsfarben (z.B. on=#22c55e, off=#64748b, läuft=#22c55e)", TXT),
  f("show_if", "Nur zeigen wenn (z.B. > 0, != off, == on; leer = immer)", TXT), f("deckkraft", "Deckkraft dieser Kachel (%)", NUM(0, 100))];
const NODE_F = [f("name", "Name", TXT), f("entity", "Entität (Wert)", ENT), f("color", "Farbe", COLOR)];
const ED = {
  "allround-kacheln": { label: "Allrounder: Kacheln mit Gauges", base: [f("columns", "Kacheln pro Zeile", NUM(1, 8))],
    blank: () => ({ type: "allround-kacheln", columns: 3, tiles: [] }),
    lists: [{ key: "tiles", title: "Kacheln", add: "Kachel hinzufügen", fields: TILE_F,
      toForm: (r) => ({ gauge: "none", tap_action: "more-info", ...r }),
      mk: () => ({ name: "Neu", icon: "mdi:information-outline", entity: "", gauge: "none", tap_action: "more-info" }) }] },
  sankey: { label: "Allrounder: Sankey-Fluss", base: [f("name", "Titel", TXT), f("hub_name", "Zwischenknoten (leer = direkt Quelle → Verbraucher)", TXT),
    f("height", "Höhe (px)", NUM(100, 800)), f("unit", "Einheit (leer = von der Entität)", TXT), f("decimals", "Nachkommastellen", NUM(0, 4)),
    f("show_balance", "Bilanzzeile anzeigen (Summen + Differenz)", BOOL), f("balance_tolerance", "Differenz hervorheben ab (%)", NUM(0, 50))],
    blank: () => ({ type: "sankey", ...clone(Sankey.defaults), name: "Energiefluss", hub_name: "Hausnetz" }),
    lists: [{ key: "sources", title: "Quellen (links)", add: "Quelle hinzufügen", fields: NODE_F, mk: () => ({ name: "", entity: "", color: "#e0a000" }) },
      { key: "targets", title: "Verbraucher (rechts)", add: "Verbraucher hinzufügen", fields: NODE_F, mk: () => ({ name: "", entity: "", color: "#000080" }) }] },
  "flow-grid": { label: "Allrounder: Fluss-Raster", base: [f("name", "Titel", TXT), f("height", "Höhe (px)", NUM(160, 900)), f("max", "Volle Geschwindigkeit ab (Wert, Standard 5000)", ANY),
    f("invert_all", "Alle Laufrichtungen umdrehen (Sensoren mit umgekehrtem Vorzeichen)", BOOL),
    f("link_values", "Werte auf den Linien anzeigen", BOOL)],
    blank: () => ({ type: "flow-grid", ...clone(FlowGrid.defaults) }),
    lists: [{ key: "nodes", title: "Knoten", add: "Knoten hinzufügen",
      fields: [f("id", "Kürzel (für Verbindungen, z.B. pv)", TXT), f("name", "Name", TXT), f("icon", "Icon", ICON), f("entity", "Entität (Wert, optional)", ENT),
        f("pos", "Position", SEL(POS)), f("color", "Farbe", COLOR), f("unit", "Einheit (leer = von der Entität)", TXT),
        f("invert", "Vorzeichen umdrehen (angezeigter Wert)", BOOL)],
      mk: () => ({ id: "", name: "", icon: "mdi:circle-outline", entity: "", pos: "c", color: "#000080" }) },
    { key: "links", title: "Verbindungen", add: "Verbindung hinzufügen",
      fields: (m) => { const ids = (m.nodes || []).filter((n) => n && n.id).map((n) => [n.id, `${n.name || n.id} (${n.id})`]);
        return [f("from", "Von Knoten", ids.length ? SEL(ids) : TXT), f("to", "Zu Knoten", ids.length ? SEL(ids) : TXT), f("entity", "Entität (+ = von→zu, − = zurück)", ENT),
          f("color", "Farbe", COLOR), f("invert", "Laufrichtung umdrehen", BOOL), f("hide_value", "Wert auf dieser Linie ausblenden", BOOL), f("unit", "Einheit (leer = von der Entität)", TXT), f("max", "Volle Geschwindigkeit ab (leer = wie oben)", ANY)]; },
      label: (l) => (l.from && l.to ? `${l.from} → ${l.to}` : ""),
      mk: () => ({ from: "", to: "", entity: "", color: "#000080", invert: false }) }] },
  "stacked-area": { label: "Allrounder: Fläche gestapelt", base: [f("name", "Titel", TXT), f("hours", "Zeitraum (Stunden, 5-Min-Raster; HA hält diese Daten meist 10 Tage = 240 h)", NUM(1, 336)),
    f("height", "Höhe (px)", NUM(60, 600)), f("unit", "Einheit (leer = von der Entität)", TXT), f("decimals", "Nachkommastellen", NUM(0, 4))],
    blank: () => ({ type: "stacked-area", ...clone(Stacked.defaults), name: "Verlauf gestapelt" }),
    lists: [{ key: "series", title: "Reihen (unten → oben)", add: "Reihe hinzufügen", fields: NODE_F, mk: () => ({ name: "", entity: "", color: "#1e6fd9" }) }] },
  "hydronic-flow": { label: "Allrounder: Heiz-/Kühlkreis", blank: () => ({ type: "hydronic-flow", ...clone(Hydronic.defaults), name: "Heizkreis" }),
    base: [f("name", "Titel", TXT), f("generator_name", "Erzeuger: Name", TXT), f("generator_icon", "Erzeuger: Icon", ICON), f("generator_entity", "Erzeuger: Wert/Status", ENT),
      f("consumer_name", "Verbraucher: Name", TXT), f("consumer_icon", "Verbraucher: Icon", ICON), f("consumer_entity", "Verbraucher: Wert/Status", ENT),
      f("supply_temp", "Vorlauf: Temperatur", ENT), f("supply_entity", "Vorlauf: Zusatzwert (z.B. Durchfluss)", ENT),
      f("return_temp", "Rücklauf: Temperatur", ENT), f("return_entity", "Rücklauf: Zusatzwert", ENT),
      f("buffer_name", "Puffer: Name", TXT), f("buffer_entity", "Puffer: Temperatur (leer = kein Puffer)", ENT),
      f("pump_entity", "Pumpe (an / > 0 = läuft; leer = Fluss immer)", ENT),
      f("supply_color", "Farbe Vorlauf", COLOR), f("return_color", "Farbe Rücklauf", COLOR), f("height", "Höhe (px)", NUM(140, 500))], lists: [] },
  "tree-flow": { label: "Allrounder: Baum / Verteilung", blank: () => ({ type: "tree-flow", ...clone(Tree.defaults), name: "Verteilung" }),
    base: [f("name", "Titel", TXT), f("max", "Volle Linienstärke bei (Wert)", ANY), f("warn_above", "Warnfarbe ab (Wert, je Knoten überschreibbar)", ANY), f("unit", "Einheit (leer = von der Entität)", TXT)],
    obj: { key: "root", title: "Wurzel", fields: [f("name", "Name", TXT), f("icon", "Icon", ICON), f("entity", "Wert", ENT), f("status", "Status-Entität", ENT)] },
    lists: [{ key: "branches", title: "Zweige", add: "Zweig hinzufügen",
      fields: [f("name", "Name", TXT), f("icon", "Icon", ICON), f("entity", "Wert", ENT), f("status", "Status-Entität", ENT), f("warn_above", "Warnfarbe ab", ANY)],
      mk: () => ({ name: "", icon: "mdi:power-socket-de", entity: "", leaves: [] }),
      sub: { key: "leaves", title: "Blätter", add: "Blatt hinzufügen",
        fields: [f("name", "Name", TXT), f("icon", "Icon", ICON), f("entity", "Wert", ENT), f("status", "Status-Entität", ENT), f("warn_above", "Warnfarbe ab", ANY)],
        mk: () => ({ name: "", icon: "mdi:circle-medium", entity: "" }) } }] },
};
const GRUPPE = { "allround-kacheln": ["Basis", "mdi:puzzle-outline"], "stacked-area": ["Basis", "mdi:puzzle-outline"],
  sankey: ["Strom live", "mdi:flash"], "flow-grid": ["Strom live", "mdi:flash"], "tree-flow": ["Strom live", "mdi:flash"],
  "hydronic-flow": ["Heizung", "mdi:radiator"] };
const KLASSEN = { "allround-kacheln": Tiles, sankey: Sankey, "flow-grid": FlowGrid, "stacked-area": Stacked, "hydronic-flow": Hydronic, "tree-flow": Tree };
const PFLICHT = { "allround-kacheln": ["tiles"], sankey: ["sources", "targets"], "flow-grid": ["nodes"], "stacked-area": ["series"], "tree-flow": ["root"] };
/* Einordnung im Editor bei den passenden Bereichen statt eigener Gruppe */
for (const [type, K] of Object.entries(KLASSEN)) { const { label, blank, ...listenEditor } = ED[type], [group, groupIcon] = GRUPPE[type];
  REG.melde(type, K, { label, fields: listenEditor.base, blank, group, groupIcon, listenEditor }, { req: PFLICHT[type] }); }
});

/* ===== energie-atlas-lzs ===== */
/* energie-atlas-lzs v1.3b – Teil von Energie-Atlas
 * v1.3b: Ausfälle: „Keine Ausfälle“ nur noch, wenn es stimmt, Fehlendes ist „–“ statt 0; umbenannte Sensoren gleich unter dem neuen
 *        Namen (auch im Index-Gedächtnis); ungültige Profile aus dem Altbestand lassen sich richtigstellen
 * v1.3a: Regeländerung während des Tippens wird beim nächsten HA-Update nachgezeichnet; Abbrechen während
 *        des Profil-Speicherns ohne internen Fehler
 * Module für die Integration Langzeitspeicher (https://github.com/lop888/langzeitspeicher):
 *   lzs-filter     Was wird gespeichert: Einschließen / Ausschließen, Standard, Anzahl gespeichert
 *   lzs-luecken    Ungültige Werte: Standard-Modus, Listen markieren / NULL / verwerfen
 *   lzs-attribute  Attribute nur für Ausgewählte
 *   lzs-pruefen    Warum wird eine Entität (nicht) gespeichert? (Dienst regel_erklaeren, zeigt Profile)
 *   lzs-logbuch    Index-Gedächtnis: letzte Änderungen an Einheit/Klasse/Art/IDs (ab Integration 0.1.23)
 *   lzs-ausfaelle  Ausfälle der Sensoren 24 h / 7 / 30 Tage, Rangliste, ausgeblendete (Fehler-Entitäten, SQL 013/842)
 *   lzs-ausnahmen  Ausfall-Liste: Muster ausblenden (ab Integration 0.1.26)
 *   lzs-profile    Profile mit Priorität, Zeitfenster, Mindestdauer (ab Integration 0.1.29)
 * Quelle: Sensor "Regeln" der Integration (leer = automatisch gefunden). Ändern über die Dienste
 * der Integration, nur für Administratoren. Abschnitte lassen sich zuklappen (Zustand je Browser).
 */
customElements.whenDefined("energie-atlas").then(() => {
const REG = window.energieAtlas;
const { esc, fmt, zahl, fehlt, ztext, Geruest, mehrInfo, klickZiel } = REG.util;
const VER = "1.3";

/* ---------- gemeinsamer Zugriff ---------- */
/* Sensor der Integration: eingetragen oder an seinen Attributen erkannt. Ist die Integration ausgefallen, fehlen die Attribute – dann am Namen (von, bis).
   v1.5.0: der gefundene wird gemerkt, vorher ging jedes Modul bei jedem HA-Update alle Entitaeten durch */
const GEFUNDEN = {};
const findeSensor = (h, wunsch, art, passt, von, bis) => {
  if (wunsch) return h.states[wunsch] || null;
  const ok = (s) => !!s && s.entity_id.startsWith("sensor.") && !!s.attributes && passt(s.attributes), da = h.states[GEFUNDEN[art]]; if (ok(da)) return da;
  const alle = Object.values(h.states), s = alle.find(ok); if (s) { GEFUNDEN[art] = s.entity_id; return s; }
  return (von && alle.find((x) => x.entity_id.startsWith(von) && x.entity_id.endsWith(bis))) || null;
};
const regelSensor = (h, wunsch) => findeSensor(h, wunsch, "regeln", (a) => a.dienst_domain && a.entry_id && Array.isArray(a.inc_entities));
const logbuchSensor = (h, wunsch) => findeSensor(h, wunsch, "logbuch", (a) => "eintraege_gesamt" in a && "datenbank" in a && Array.isArray(a.eintraege), "sensor.langzeitspeicher", "_letzte_index_anderung");
const ausfallSensor = (h, wunsch) => findeSensor(h, wunsch, "ausfaelle", (a) => "rangliste" in a && "fehler_entitaeten" in a, "sensor.lzs", "_ausfalle");
let LABELS = null, LABELS_T = 0;
function labelsLaden(h) {
  if (LABELS && Date.now() - LABELS_T < 300000) return Promise.resolve(LABELS);
  if (!h || !h.connection) return Promise.resolve(LABELS || {});
  LABELS_T = Date.now();
  return h.connection.sendMessagePromise({ type: "config/label_registry/list" })
    .then((l) => { LABELS = {}; for (const x of l || []) LABELS[x.label_id] = x; return LABELS; })
    .catch(() => (LABELS = LABELS || {}));
}
const ART = {
  entities: { ein: "Entität", icon: "mdi:shape-outline", name: "Entitäten", ph: "Entität suchen …" },
  labels: { ein: "Label", icon: "mdi:label-outline", name: "Labels", ph: "Label …" },
  devices: { ein: "Gerät", icon: "mdi:devices", name: "Geräte", ph: "Gerät …" },
  areas: { ein: "Bereich", icon: "mdi:sofa-outline", name: "Bereiche", ph: "Bereich …" },
  domains: { ein: "Domain", icon: "mdi:format-list-bulleted-type", name: "Domains", ph: "z. B. sensor" },
  globs: { ein: "Muster", icon: "mdi:asterisk", name: "Muster", ph: "z. B. sensor.tp_link_*" },
  werte: { ein: "Wert", icon: "mdi:alert-circle-outline", name: "Gilt als ungültig", ph: "z. B. unavailable" },
  ausnahmen: { ein: "Muster", icon: "mdi:eye-off-outline", name: "Ausgeblendet", ph: "z. B. sensor.wetterstation_*" },
  ziele: { ein: "Ziel", icon: "mdi:target", name: "Entitäten und Muster", ph: "Entität oder Muster, z. B. sensor.wechselrichter_*" },
};
/* Liste -> Art der Werte (fuer Namen, Auswahlliste, Pruefung) */
const LISTENART = (liste) => {
  if (liste === "ungueltige_werte") return "werte";
  if (liste === "attribute_muster") return "globs";
  if (liste === "fehler_ausnahmen") return "ausnahmen";
  if (liste === "immer_senden" || liste === "nie_senden") return "ziele";
  const m = /_(entities|labels|devices|areas|domains|globs|entitaeten)$/.exec(liste);
  if (!m) return "werte";
  return m[1] === "entitaeten" ? "entities" : m[1];
};
function anzeigeName(h, art, v) {
  if (art === "entities") { const st = h.states[v]; return (st && st.attributes && st.attributes.friendly_name) || v; }
  if (art === "labels") { const l = LABELS && LABELS[v]; return l ? l.name : v; }
  if (art === "devices") { const d = h.devices && h.devices[v]; return d ? d.name_by_user || d.name || v : v; }
  if (art === "areas") { const a = h.areas && h.areas[v]; return a ? a.name : v; }
  return v;
}
function auswahl(h, art) {
  if (art === "entities") return Object.keys(h.states).sort().map((e) => [e, h.states[e].attributes.friendly_name || ""]);
  if (art === "labels") return Object.values(LABELS || {}).map((l) => [l.label_id, l.name]).sort((a, b) => a[1].localeCompare(b[1], "de"));
  if (art === "devices") return Object.values(h.devices || {}).map((d) => [d.id, d.name_by_user || d.name || d.id]).sort((a, b) => a[1].localeCompare(b[1], "de"));
  if (art === "areas") return Object.values(h.areas || {}).map((a) => [a.area_id, a.name]).sort((a, b) => a[1].localeCompare(b[1], "de"));
  if (art === "domains") return [...new Set(Object.keys(h.states).map((e) => e.split(".")[0]))].sort().map((d) => [d, ""]);
  if (art === "werte") return [["unknown", ""], ["unavailable", ""], ["", "(leer)"], ["None", ""], ["nan", ""]];
  if (art === "ziele") return auswahl(h, "entities");
  return [];
}
/* Eingabe -> gespeicherter Wert (ID). Name oder ID wird akzeptiert. Fehlertext bei Unbekanntem. */
function aufloesen(h, art, text) {
  const t = String(text ?? "").trim();
  if (art === "werte") return { wert: t };
  if (!t) return { fehler: "Bitte etwas eingeben." };
  if (art === "globs") return t.includes("*") || t.includes("?") ? { wert: t } : { fehler: "Ein Muster braucht * oder ? (z. B. sensor.tp_*)." };
  if (art === "ziele") {
    if (t.includes("*")) return /^[a-z_]+\.[a-z0-9_*]+$/.test(t) ? { wert: t } : { fehler: "Muster: domain.objekt, nur Kleinbuchstaben, Ziffern, _ und * (z. B. sensor.wechselrichter_*)." };
    const e = auswahl(h, "entities"), id = e.find((x) => x[0] === t) || e.find((x) => x[1] && x[1].toLowerCase() === t.toLowerCase());
    if (id) return { wert: id[0] };
    return /^[a-z_]+\.[a-z0-9_]+$/.test(t) ? { wert: t } : { fehler: `Entität „${t}“ nicht gefunden.` };
  }
  if (art === "ausnahmen") return /^[a-z_]+\.[a-z0-9_*]+$/.test(t) ? { wert: t } : { fehler: "Form domain.objekt, nur Kleinbuchstaben, Ziffern, _ und * (z. B. sensor.wetterstation_*)." };
  if (art === "domains") return /^[a-z_]+$/.test(t) ? { wert: t } : { fehler: "Domain nur aus Kleinbuchstaben und _ (z. B. sensor)." };
  const liste = auswahl(h, art);
  const id = liste.find((x) => x[0] === t) || liste.find((x) => x[1] && x[1].toLowerCase() === t.toLowerCase());
  if (id) return { wert: id[0] };
  return { fehler: `${ART[art].ein} „${t}“ nicht gefunden.` };
}

const STYLE = `
  :host { display:block; }
  .wrap { color:var(--ea-schrift); font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif)); }
  .head { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:10px; }
  .head h3 { margin:0; font-size:15px; font-weight:700; display:flex; align-items:center; gap:8px; }
  .head h3 ha-icon { --mdc-icon-size:20px; color:var(--ea-akzent,#000080); }
  .head .r { margin-left:auto; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .kpi { display:flex; align-items:baseline; gap:6px; font-variant-numeric:tabular-nums; }
  .kpi b { font-size:24px; font-weight:700; } .kpi span { font-size:12px; opacity:.7; }
  .seg { display:inline-flex; border-radius:10px; overflow:hidden; border:1px solid var(--ea-tr,rgba(0,0,0,.12)); background:rgba(var(--ea-krgb,255,255,255),.25); }
  .seg button { font:inherit; font-size:12px; border:0; background:transparent; padding:5px 10px; cursor:pointer; color:inherit; }
  .seg button.on { background:var(--ea-akzent,#000080); color:#fff; font-weight:600; }
  .seg button:disabled { cursor:default; }
  .hint { font-size:11px; opacity:.65; margin:-4px 0 10px; line-height:1.4; }
  .banner { display:flex; align-items:flex-start; gap:8px; border-radius:10px; padding:8px 12px; margin-bottom:10px; font-size:12px; font-weight:600; }
  .banner ha-icon { --mdc-icon-size:18px; flex:none; } .banner > div { min-width:0; overflow-wrap:anywhere; }
  .banner.info { background:rgba(0,0,128,0.08); color:#000080; }
  .banner.warn { background:rgba(255,166,0,0.16); color:#8a5a00; }
  .banner.bad { background:rgba(198,40,40,0.14); color:#a11a1a; }
  .banner.ok { background:rgba(27,122,27,0.10); color:#1b7a1b; }
  .cols { display:grid; gap:10px; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); }
  .col { border-radius:12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2));
    backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); -webkit-backdrop-filter: var(--ea-kbf,blur(var(--ea-blur,10px))); padding:10px 12px; min-width:0; }
  .col h4 { margin:0 0 6px; font-size:14px; font-weight:700; display:flex; align-items:center; gap:6px; }
  .col h4 ha-icon { --mdc-icon-size:18px; }
  .col h4 .n { margin-left:auto; font-size:11px; font-weight:400; opacity:.6; }
  .col.inc h4 { color:#1b7a1b; } .col.exc h4 { color:#a11a1a; } .col.mark h4 { color:#000080; } .col.null h4 { color:#6a1b9a; } .col.drop h4 { color:#8a5a00; }
  .col .sub { font-size:11px; opacity:.65; margin:-2px 0 6px; line-height:1.35; }
  .row { padding:6px 0; border-top:1px solid var(--ea-tr,rgba(0,0,0,0.06)); }
  .row:first-of-type { border-top:0; }
  .rl { display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; opacity:.8; margin-bottom:4px; }
  .rl ha-icon { --mdc-icon-size:15px; }
  .rl .add { margin-left:auto; }
  .chips { display:flex; flex-wrap:wrap; gap:4px; min-height:20px; align-items:center; }
  .chip { display:inline-flex; align-items:center; gap:4px; font-size:12px; border-radius:9px; padding:2px 4px 2px 8px; max-width:100%;
    background:rgba(0,0,128,0.09); color:#000080; }
  .chip span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .chip.inc { background:rgba(27,122,27,0.12); color:#1b6a1b; } .chip.exc { background:rgba(198,40,40,0.12); color:#a11a1a; }
  .chip.mark { background:rgba(0,0,128,0.10); color:#000080; } .chip.null { background:rgba(106,27,154,0.10); color:#6a1b9a; }
  .chip.drop { background:rgba(255,166,0,0.18); color:#8a5a00; }
  .chip.ro { padding-right:8px; }
  .chip button { border:0; background:transparent; color:inherit; cursor:pointer; padding:0 2px; font-size:13px; line-height:1; opacity:.7; }
  .chip button:hover { opacity:1; }
  .chip.sure { background:#db4437; color:#fff; }
  .none { font-size:11px; opacity:.45; }
  .add { font:inherit; font-size:11px; border:1px solid var(--ea-tr2,rgba(0,0,0,.15)); border-radius:8px; background:rgba(var(--ea-krgb,255,255,255),.35); padding:1px 7px; cursor:pointer; color:inherit; }
  .addrow { display:flex; gap:6px; margin-top:6px; }
  .addrow input { flex:1; min-width:0; font:inherit; font-size:12px; border:1px solid var(--ea-tr2,rgba(0,0,0,.2)); border-radius:8px; padding:4px 8px; background:rgba(var(--ea-krgb,255,255,255),.7); color:var(--ea-text,#000); }
  .addrow button { font:inherit; font-size:12px; border:0; border-radius:8px; padding:4px 10px; background:var(--ea-akzent,#000080); color:#fff; cursor:pointer; }
  .addrow button.x { background:var(--ea-tr,rgba(0,0,0,.12)); color:inherit; }
  .msg { font-size:11px; margin-top:4px; } .msg.err { color:#a11a1a; font-weight:600; } .msg.ok { color:#1b7a1b; }
  .foot { font-size:11px; opacity:.55; margin-top:8px; text-align:right; }
  .modes { display:grid; gap:8px; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); margin-bottom:10px; }
  .mode { border-radius:12px; padding:8px 10px; cursor:pointer; border:1px solid var(--ea-tr,rgba(0,0,0,.10)); background:rgba(var(--ea-krgb,255,255,255),.18); }
  .mode b { font-size:13px; display:flex; align-items:center; gap:6px; } .mode b ha-icon { --mdc-icon-size:16px; }
  .mode div { font-size:11px; opacity:.7; margin-top:2px; line-height:1.35; }
  .mode.on { border-color:var(--ea-akzent,#000080); background:rgba(0,0,128,0.10); box-shadow: inset 0 0 0 1px var(--ea-akzent,#000080); }
  .mode.ro { cursor:default; }
  .switch { display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer; user-select:none; }
  .switch .t { width:38px; height:22px; border-radius:11px; background:var(--ea-tr2,rgba(0,0,0,.25)); position:relative; transition:background .15s; flex:none; }
  .switch .t::after { content:""; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:#fff; transition:left .15s; }
  .switch.on .t { background:#43a047; } .switch.on .t::after { left:19px; }
  .switch.ro { cursor:default; }
  .ask { display:flex; gap:6px; flex-wrap:wrap; }
  .ask input { flex:1; min-width:180px; font:inherit; font-size:13px; border:1px solid var(--ea-tr2,rgba(0,0,0,.2)); border-radius:8px; padding:6px 10px; background:rgba(var(--ea-krgb,255,255,255),.7); color:var(--ea-text,#000); }
  .ask button { font:inherit; font-size:13px; border:0; border-radius:8px; padding:6px 14px; background:var(--ea-akzent,#000080); color:#fff; cursor:pointer; }
  .res { margin-top:10px; display:grid; gap:8px; }
  .card { border-radius:12px; padding:10px 12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); }
  .card .t1 { display:flex; align-items:center; gap:8px; font-size:14px; font-weight:700; }
  .card .t1 ha-icon { --mdc-icon-size:20px; }
  .card .t1 .id { font-size:11px; font-weight:400; opacity:.6; margin-left:auto; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .card table { width:100%; border-collapse:collapse; margin-top:6px; font-size:12px; }
  .card td { padding:3px 4px; vertical-align:top; } .card td:first-child { opacity:.65; width:38%; }
  .yes { color:#1b7a1b; font-weight:700; } .no { color:#a11a1a; font-weight:700; }
  @media (max-width: 480px) { .kpi b { font-size:20px; } }
  .head.klapp { cursor:pointer; user-select:none; }
  .head .pf { --mdc-icon-size:22px; opacity:.6; }
  .head .kw { --mdc-icon-size:18px; color:#e08a00; }
  .koerper.zu { display:none; }
`;
/* ---------- Klappen (v1.2): Zustand je Browser in localStorage, ohne Speicher einfach zugeklappt ---------- */
const klappKey = (typ, c) => `ea-lzs-zu-${typ}-${(c && c.name) || ""}`;
function klappZu(typ, c) {
  try { const v = window.localStorage.getItem(klappKey(typ, c)); if (v !== null) return v === "1"; } catch (e) { /* kein Speicher */ }
  return !(c && c.offen === true);
}
function klappSetzen(typ, c, zu) { try { window.localStorage.setItem(klappKey(typ, c), zu ? "1" : "0"); } catch (e) { /* egal */ } }
const klappPfeil = (zu) => `<ha-icon class="pf" icon="${zu ? "mdi:chevron-down" : "mdi:chevron-up"}"></ha-icon>`;
/* Kopf angeklickt: Koerper und Pfeil umschalten, ohne neu zu zeichnen */
function klappUmschalten(root, typ, c) {
  const k = root.querySelector(".koerper"), pf = root.querySelector(".head .pf");
  if (!k) return null;
  const zu = !k.classList.contains("zu");
  k.classList.toggle("zu", zu);
  if (pf) pf.setAttribute("icon", zu ? "mdi:chevron-down" : "mdi:chevron-up");
  klappSetzen(typ, c, zu);
  return zu;
}

/* ---------- Grundklasse: eigener Shadow-Root, Rendern nur bei Aenderung, Dienstaufrufe ---------- */
const LADE = `<div class="none">Lade …</div>`;
class LzsBasis extends Geruest {
  constructor(c, el) {
    super(); this.c = c || {};
    this._rahmen(el, STYLE + PROFIL_STYLE, LADE, "wrap", true); this.root = this.shadowRoot;
    this.offen = null;          // welche Liste hat gerade ein Eingabefeld
    this.sicher = null;         // Chip, der auf die zweite Bestaetigung wartet
    this.meldung = null;        // { liste, text, art: ok|err }
    this.root.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("input[data-liste]")) { ev.preventDefault(); this._hinzu(ev.target.dataset.liste); } if (ev.key === "Escape") { this.offen = null; this._render(true); } });
  }
  set hass(h) {
    this.h = h;
    if (!this._labelsAngefragt) { this._labelsAngefragt = true; labelsLaden(h).then(() => this._render(true)); }
    const st = regelSensor(h, this.c.regeln);
    const sig = st ? `${st.last_updated}|${h.user && h.user.is_admin}` : "x";
    /* v1.3a: Signatur erst merken, wenn wirklich gezeichnet wurde – sonst blieb eine Regeländerung
       während des Tippens dauerhaft unsichtbar (das nächste HA-Update holt es jetzt nach) */
    if (sig !== this.sig && this._render() !== false) this.sig = sig;
  }
  get st() { return this.h && regelSensor(this.h, this.c.regeln); }
  get admin() { return !!(this.h && this.h.user && this.h.user.is_admin); }
  _render(zwingend) {
    if (!this.h) return;
    /* nicht neu zeichnen, waehrend jemand tippt (ausser nach eigener Aktion) */
    if (!zwingend && this.root.activeElement && this.root.activeElement.tagName === "INPUT") return false;
    const st = this.st;
    if (!st) { this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:database-alert"></ha-icon><div>Regel-Sensor ${esc(this.c.regeln || "")} nicht gefunden – Langzeitspeicher ab 0.1.12 nötig.</div></div>`; return; }
    if (fehlt(st) || !Array.isArray(st.attributes.inc_entities)) {
      this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:database-alert"></ha-icon><div>Regel-Sensor ${esc(st.entity_id)} ist gerade nicht verfügbar (${esc(ztext(this.h, st.entity_id))}) – die Regeln können nicht gelesen werden. Integration Langzeitspeicher prüfen.</div></div>`;
      return;
    }
    const offenWert = this.offen && this.root.querySelector(`input[data-liste="${this.offen}"]`);
    const merk = offenWert ? offenWert.value : "";
    try { this.box.innerHTML = this._html(st.attributes, st); } catch (e) { this.box.innerHTML = `<div class="banner bad">${esc(e.message || e)}</div>`; return; }
    if (this.offen) { const i = this.root.querySelector(`input[data-liste="${this.offen}"]`); if (i) { i.value = merk; i.focus(); } }
  }
  /* Chips + Hinzufuegen fuer eine Liste */
  _liste(a, liste, art, klasse, titel) {
    const werte = a[liste] || [], ed = this.admin;
    const chips = werte.length ? werte.map((v) => {
      const sure = this.sicher === `${liste}|${v}`;
      const name = art === "werte" && v === "" ? "(leer)" : anzeigeName(this.h, art, v);
      const tip = name !== v ? `${name} · ${v}` : v;
      return `<span class="chip ${klasse}${sure ? " sure" : ""}${ed ? "" : " ro"}" title="${esc(tip)}"><span>${esc(sure ? "entfernen?" : name)}</span>${ed ? `<button data-weg="${esc(liste)}" data-wert="${esc(v)}" title="${sure ? "Ja, entfernen" : "Entfernen"}">${sure ? "✓" : "×"}</button>` : ""}</span>`;
    }).join("") : `<span class="none">–</span>`;
    const offen = this.offen === liste;
    const dl = offen ? `<datalist id="dl-${esc(liste)}">${auswahl(this.h, art).slice(0, 3000).map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join("")}</datalist>` : "";
    const add = offen ? `<div class="addrow"><input data-liste="${esc(liste)}" list="dl-${esc(liste)}" placeholder="${esc(ART[art].ph)}" autocomplete="off">
        <button data-hinzu="${esc(liste)}">Hinzufügen</button><button class="x" data-zu="1">Abbrechen</button></div>${dl}` : "";
    const msg = this.meldung && this.meldung.liste === liste ? `<div class="msg ${this.meldung.art}">${esc(this.meldung.text)}</div>` : "";
    return `<div class="row"><div class="rl"><ha-icon icon="${ART[art].icon}"></ha-icon>${esc(titel || ART[art].name)}
      ${ed && !offen ? `<button class="add" data-auf="${esc(liste)}">+ hinzufügen</button>` : ""}</div>
      <div class="chips">${chips}</div>${add}${msg}</div>`;
  }
  _click(ev) {
    const t = ev.composedPath().find((x) => x && x.dataset && (x.dataset.weg != null || x.dataset.auf || x.dataset.hinzu || x.dataset.zu || x.dataset.setze || x.dataset.e || x.dataset.pruefe || x.dataset.klapp));
    if (!t) { if (this.sicher) { this.sicher = null; this._render(true); } return; }
    ev.stopPropagation();
    const d = t.dataset;
    if (d.klapp && this.klappTyp) { this.zu = !this.zu; klappSetzen(this.klappTyp, this.c, this.zu); this._render(true); return; }
    if (d.e) { mehrInfo(this.el, d.e); return; }
    if (d.auf) { this.offen = d.auf; this.meldung = null; this.sicher = null; this._render(true); return; }
    if (d.zu) { this.offen = null; this._render(true); return; }
    if (d.hinzu) { this._hinzu(d.hinzu); return; }
    if (d.weg != null) {
      if (!this._bestaetigt(`${d.weg}|${d.wert}`)) return;
      this._dienst("regel_aendern", { liste: d.weg, aktion: "entfernen", werte: [d.wert] }, d.weg, "Entfernt.");
      return;
    }
    if (d.setze) { this._dienst("regel_setzen", { feld: d.setze, wert: d.wert === "true" ? true : d.wert === "false" ? false : d.wert }, null, null); return; }
    if (d.pruefe && this._pruefen) this._pruefen();
  }
  /* Entfernen braucht zwei Klicks: Der erste fragt nach (4 s lang) */
  _bestaetigt(k) {
    if (this.sicher === k) { this.sicher = null; return true; }
    this.sicher = k; this._render(true); clearTimeout(this._sicherT); this._sicherT = setTimeout(() => { if (this.sicher === k) { this.sicher = null; this._render(true); } }, 4000);
    return false;
  }
  _hinzu(liste) {
    const i = this.root.querySelector(`input[data-liste="${liste}"]`);
    const art = LISTENART(liste), r = aufloesen(this.h, art, i ? i.value : "");
    if (r.fehler) { this.meldung = { liste, text: r.fehler, art: "err" }; this._render(true); return; }
    if ((this.st.attributes[liste] || []).includes(r.wert)) { this.meldung = { liste, text: "Steht schon in der Liste.", art: "err" }; this._render(true); return; }
    this.offen = null;
    this._dienst("regel_aendern", { liste, aktion: "hinzufuegen", werte: [r.wert] }, liste, `Hinzugefügt: ${anzeigeName(this.h, art, r.wert)}`);
  }
  async _dienst(dienst, daten, liste, okText) {
    if (this._busy) return;
    if (!this.st || !this.st.attributes) { this.meldung = { liste: liste || "_", text: "Regel-Sensor nicht verfügbar.", art: "err" }; this._render(true); return; }
    const a = this.st.attributes;
    this._busy = true;
    try {
      await this.h.callService(a.dienst_domain, dienst, { entry_id: a.entry_id, ...daten });
      this.meldung = liste && okText ? { liste, text: okText, art: "ok" } : null;
    } catch (e) {
      const t = /unauthorized/i.test(String(e && (e.code || e.message))) ? "Nur Administratoren können Regeln ändern." : `Fehler: ${(e && e.message) || e}`;
      this.meldung = { liste: liste || "_", text: t, art: "err" };
    } finally { this._busy = false; }
    this._render(true);
    clearTimeout(this._msgT);
    this._msgT = setTimeout(() => { this.meldung = null; this._render(); }, 5000);
  }
  _seg(feld, wert, opts) {
    return `<div class="seg">${opts.map(([v, n]) => `<button ${this.admin ? `data-setze="${feld}" data-wert="${esc(v)}"` : "disabled"} class="${String(wert) === String(v) ? "on" : ""}">${esc(n)}</button>`).join("")}</div>`;
  }
  _fehlerZeile() { return this.meldung && this.meldung.liste === "_" ? `<div class="msg err">${esc(this.meldung.text)}</div>` : ""; }
  _fuss() { return `<div class="foot">${this.admin ? "Änderungen wirken sofort · Entfernen: × und dann ✓" : "Nur Anzeige – ändern können Administratoren"}</div>`; }
}

/* ---------- lzs-filter ---------- */
const ZEILEN = [["entities"], ["labels"], ["devices"], ["areas"], ["domains"], ["globs"]];
class LzsFilter extends LzsBasis {
  constructor(c, el) { super(c, el); this.klappTyp = "lzs-filter"; this.zu = klappZu(this.klappTyp, this.c); }
  _html(a) {
    const beta = a.beta && a.beta_modus && a.beta_modus !== "durchgehend"
      ? `<div class="banner warn"><ha-icon icon="mdi:test-tube"></ha-icon><div>Beta-Modus „${esc(a.beta_modus)}“${a.beta_modus === "nur_label" ? ` – geschrieben wird nur, was das Label „${esc(anzeigeName(this.h, "labels", a.beta_label))}“ hat` : " – die Regeln gelten nur im Zeitfenster"}. Die Regeln unten sind trotzdem eingestellt und greifen im Produktivbetrieb.</div></div>` : "";
    const spalte = (pre, cls, icon, titel, sub) => `<div class="col ${cls}"><h4><ha-icon icon="${icon}"></ha-icon>${titel}<span class="n">${ZEILEN.reduce((n, [k]) => n + (a[`${pre}_${k}`] || []).length, 0)} Regeln</span></h4>
      <div class="sub">${sub}</div>${ZEILEN.map(([k]) => this._liste(a, `${pre}_${k}`, k, cls)).join("")}</div>`;
    return `<div class="head klapp" data-klapp="1"><h3><ha-icon icon="mdi:filter-cog-outline"></ha-icon>Was wird gespeichert</h3>
        <div class="r"><div class="kpi"><b>${fmt(a.nach_filterregeln)}</b><span>von ${fmt(a.entitaeten_gesamt)} Entitäten${a.beta ? ` · Beta schreibt ${fmt(a.gespeichert)}` : ""}</span></div>
        ${this.zu ? "" : this._seg("standard", a.standard, [["alles", "Rest speichern"], ["nichts", "Rest nicht speichern"]])}${klappPfeil(this.zu)}</div></div>
      <div class="koerper${this.zu ? " zu" : ""}">
      <div class="hint">Rangfolge: einzelne Entität vor Label/Gerät/Bereich vor Domain/Muster vor Standard. Auf gleicher Ebene gewinnt Ausschließen. Was in eine Spalte kommt, verschwindet aus der anderen.</div>
      ${beta}${this._fehlerZeile()}
      <div class="cols">${spalte("inc", "inc", "mdi:database-plus-outline", "Einschließen", "Wird gespeichert, auch wenn der Standard „nicht speichern“ ist.")}
        ${spalte("exc", "exc", "mdi:database-remove-outline", "Ausschließen", "Wird nie gespeichert – z. B. Sammel-Sensoren, deren Werte schon einzeln vorliegen.")}</div>${this._fuss()}</div>`;
  }
}

/* ---------- lzs-luecken ---------- */
const MODI = [
  ["uebergang", "mdi:minus-circle-outline", "Lücke markieren", "Erster ungültiger Wert nach einem gültigen wird als Lücke gespeichert, Wiederholungen nicht. Lücken bleiben im Graphen sichtbar."],
  ["null", "mdi:null", "Jedes Mal NULL", "Jeder ungültige Wert wird als NULL gespeichert (mehr Zeilen, gleiche Lücke)."],
  ["verwerfen", "mdi:delete-outline", "Verwerfen", "Ungültige Werte werden nicht gespeichert – die Linie läuft durch, Ausfälle sind unsichtbar."],
];
class LzsLuecken extends LzsBasis {
  constructor(c, el) { super(c, el); this.klappTyp = "lzs-luecken"; this.zu = klappZu(this.klappTyp, this.c); }
  _html(a) {
    const std = a.ungueltig_modus;
    const karten = MODI.map(([m, icon, n, t]) => `<div class="mode${std === m ? " on" : ""}${this.admin ? "" : " ro"}" ${this.admin && std !== m ? `data-setze="ungueltig_modus" data-wert="${m}"` : ""}>
        <b><ha-icon icon="${icon}"></ha-icon>${n}${std === m ? " · Standard" : ""}</b><div>${t}</div></div>`).join("");
    const warn = std === "verwerfen" ? `<div class="banner warn"><ha-icon icon="mdi:eye-off-outline"></ha-icon><div>Standard „Verwerfen“: Bei allen Entitäten ohne eigene Regel bleiben Ausfälle unsichtbar. Für sichtbare Lücken den Standard auf „Lücke markieren“ stellen.</div></div>` : "";
    const sp = (pre, cls, icon, titel) => `<div class="col ${cls}"><h4><ha-icon icon="${icon}"></ha-icon>${titel}<span class="n">${(a[`${pre}_entitaeten`] || []).length + (a[`${pre}_labels`] || []).length}</span></h4>
      ${this._liste(a, `${pre}_entitaeten`, "entities", cls)}${this._liste(a, `${pre}_labels`, "labels", cls)}</div>`;
    return `<div class="head klapp" data-klapp="1"><h3><ha-icon icon="mdi:chart-timeline-variant-shimmer"></ha-icon>Lücken bei ungültigen Werten</h3>
        <div class="r"><div class="kpi"><span>Standard: ${esc(MODUS_TXT[std] || std)}</span></div>${klappPfeil(this.zu)}</div></div>
      <div class="koerper${this.zu ? " zu" : ""}">
      <div class="hint">Gilt für Werte wie unavailable/unknown. Entität vor Label vor Standard; bei mehreren Labels gewinnt „markieren“.</div>
      <div class="modes">${karten}</div>${warn}${this._fehlerZeile()}
      <div class="cols">${sp("markieren", "mark", "mdi:minus-circle-outline", "Lücke markieren")}${sp("null", "null", "mdi:null", "Jedes Mal NULL")}${sp("verwerfen", "drop", "mdi:delete-outline", "Verwerfen")}</div>
      <div class="cols" style="margin-top:10px"><div class="col">${this._liste(a, "ungueltige_werte", "werte", "")}</div></div>${this._fuss()}</div>`;
  }
}

/* ---------- lzs-attribute ---------- */
class LzsAttribute extends LzsBasis {
  _html(a) {
    const an = a.attribute_speichern !== false;
    const n = ["attribute_entitaeten", "attribute_labels", "attribute_muster"].reduce((x, k) => x + (a[k] || []).length, 0);
    const sw = `<div class="switch${an ? " on" : ""}${this.admin ? "" : " ro"}" ${this.admin ? `data-setze="attribute_speichern" data-wert="${an ? "false" : "true"}"` : ""}><div class="t"></div>${an ? "Attribute für die Auswahl speichern" : "Attribute aus (für alle)"}</div>`;
    const info = !an ? `<div class="banner info"><ha-icon icon="mdi:information-outline"></ha-icon><div>Hauptschalter aus: Es werden keine Attribute gespeichert, auch nicht für die Auswahl.</div></div>`
      : n === 0 ? `<div class="banner ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon><div>Nichts ausgewählt – es werden nur Werte gespeichert, keine Attribute.</div></div>` : "";
    return `<div class="head"><h3><ha-icon icon="mdi:tag-text-outline"></ha-icon>Attribute</h3><div class="r">${sw}</div></div>
      <div class="hint">Standard: keine Attribute. Sinnvoll für Einstellungen ohne eigenen Sensor (Thermostat-Sollwert, Rollladenposition). Attribute gibt es nur an den Rohdaten, also etwa 10 Tage.</div>
      ${info}${this._fehlerZeile()}
      <div class="cols"><div class="col mark"><h4><ha-icon icon="mdi:tag-check-outline"></ha-icon>Attribute speichern für<span class="n">${n}</span></h4>
        ${this._liste(a, "attribute_entitaeten", "entities", "mark")}${this._liste(a, "attribute_labels", "labels", "mark")}${this._liste(a, "attribute_muster", "globs", "mark", "Muster (z. B. climate.*)")}</div></div>${this._fuss()}`;
  }
}

/* ---------- lzs-pruefen ---------- */
const MODUS_TXT = { uebergang: "Lücke markieren", null: "jedes Mal NULL", verwerfen: "verwerfen" };
class LzsPruefen extends LzsBasis {
  constructor(c, el) {
    super(c, el);
    this.ergebnisse = [];
    this.root.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("input[data-pruef]")) { ev.preventDefault(); this._pruefen(); } });
  }
  set hass(h) { const neu = !this.h; super.hass = h; if (neu) this._render(true); }
  _html() {
    const dl = `<datalist id="dl-pruef">${Object.keys(this.h.states).sort().map((e) => `<option value="${esc(e)}">${esc(this.h.states[e].attributes.friendly_name || "")}</option>`).join("")}</datalist>`;
    const res = this.ergebnisse.map((r) => {
      if (r.fehler) return `<div class="card"><div class="t1"><ha-icon icon="mdi:alert" class="no"></ha-icon>${esc(r.entity_id)}</div><div class="msg err">${esc(r.fehler)}</div></div>`;
      const ja = r.wird_geschrieben, name = anzeigeName(this.h, "entities", r.entity_id);
      const labels = (r.labels || []).map((l) => anzeigeName(this.h, "labels", l)).join(", ") || "–";
      return `<div class="card"><div class="t1" data-e="${esc(r.entity_id)}" style="cursor:pointer"><ha-icon icon="${ja ? "mdi:database-check" : "mdi:database-off-outline"}" class="${ja ? "yes" : "no"}"></ha-icon>${esc(name)}<span class="id">${esc(r.entity_id)}</span></div>
        <table>
          <tr><td>Wird geschrieben</td><td class="${ja ? "yes" : "no"}">${ja ? "ja" : "nein"}${r.beta_modus ? ` <span style="font-weight:400;opacity:.7">(Beta: ${esc(r.beta_modus)})</span>` : ""}</td></tr>
          <tr><td>Nach den Regeln</td><td><span class="${r.nach_regeln ? "yes" : "no"}">${r.nach_regeln ? "speichern" : "nicht speichern"}</span> – ${esc(r.grund)}</td></tr>
          <tr><td>Bei Ausfall</td><td>${esc(MODUS_TXT[r.luecken] || r.luecken)} – ${esc(r.luecken_grund)}</td></tr>
          <tr><td>Attribute</td><td>${r.attribute ? "ja" : "nein"} – ${esc(r.attribute_grund)}</td></tr>
          ${r.fehler_ausgeblendet != null ? `<tr><td>Ausfall-Liste</td><td>${r.fehler_ausgeblendet ? "Ausnahme – keine Fehler-Entität" : "wird gezählt"}${r.fehler_entitaet ? ` · ${esc(r.fehler_entitaet)}` : ""}</td></tr>` : ""}
          ${r.profil_werte ? `<tr><td>Profil Werte</td><td>${esc(r.profil_werte)}</td></tr>` : ""}
          ${r.profil_attribute ? `<tr><td>Profil Attribute</td><td>${esc(r.profil_attribute)}</td></tr>` : ""}
          ${r.profil_fehler ? `<tr><td>Profil Fehler</td><td>${esc(r.profil_fehler)}</td></tr>` : ""}
          ${(r.profile_treffer || []).length ? `<tr><td>Profile</td><td>${esc(r.profile_treffer.join(" · "))}</td></tr>` : ""}
          <tr><td>Verdichtung</td><td>${r.art === "letzter" ? "letzter Wert (Zähler/Zustand)" : "Mittelwert"}</td></tr>
          <tr><td>Labels</td><td>${esc(labels)}</td></tr>
          <tr><td>Bereich / Gerät</td><td>${esc(r.bereich ? anzeigeName(this.h, "areas", r.bereich) : "–")} / ${esc(r.geraet ? anzeigeName(this.h, "devices", r.geraet) : "–")}</td></tr>
          ${r.vorhanden ? "" : `<tr><td></td><td class="no">Entität existiert gerade nicht</td></tr>`}
        </table></div>`;
    }).join("");
    return `<div class="head"><h3><ha-icon icon="mdi:help-circle-outline"></ha-icon>Warum (nicht) gespeichert?</h3></div>
      <div class="ask"><input data-pruef list="dl-pruef" placeholder="Entität oder Name …" autocomplete="off"><button data-pruefe="1">Prüfen</button></div>${dl}
      ${this.meldung && this.meldung.liste === "_p" ? `<div class="msg err">${esc(this.meldung.text)}</div>` : ""}
      <div class="res">${res}</div>`;
  }
  async _pruefen() {
    const i = this.root.querySelector("input[data-pruef]"), r = aufloesen(this.h, "entities", i ? i.value : "");
    if (r.fehler) { this.meldung = { liste: "_p", text: r.fehler, art: "err" }; this._render(true); return; }
    const a = this.st.attributes;
    try {
      const antw = await this.h.connection.sendMessagePromise({ type: "call_service", domain: a.dienst_domain, service: "regel_erklaeren",
        service_data: { entry_id: a.entry_id, entity_id: [r.wert] }, return_response: true });
      const x = antw && antw.response && antw.response[r.wert];
      this.ergebnisse = [x || { entity_id: r.wert, fehler: "Keine Antwort." }, ...this.ergebnisse.filter((e) => e.entity_id !== r.wert)].slice(0, 4);
      this.meldung = null;
    } catch (e) { this.meldung = { liste: "_p", text: `Fehler: ${(e && e.message) || e}`, art: "err" }; }
    this._render(true);
    const ni = this.root.querySelector("input[data-pruef]"); if (ni) { ni.value = ""; ni.focus(); }
  }
}

/* ---------- lzs-ausnahmen (06.12.2026): Ausfall-Liste – Muster ausblenden (Integration ab 0.1.26) ---------- */
class LzsAusnahmen extends LzsBasis {
  _html(a) {
    if (!("fehler_ausnahmen" in a)) return `<div class="banner bad"><ha-icon icon="mdi:eye-off-outline"></ha-icon><div>Die Integration kennt noch keine Ausnahmen – Langzeitspeicher ab 0.1.26 nötig.</div></div>`;
    const n = (a.fehler_ausnahmen || []).length;
    return `<div class="head"><h3><ha-icon icon="mdi:eye-off-outline"></ha-icon>${esc(this.c.name || "Ausfall-Liste: ausblenden")}</h3>
        <div class="r"><div class="kpi"><b>${fmt(n)}</b><span>Muster</span></div></div></div>
      <div class="hint">Sensoren, die nur durch ihr Abfrage- oder Sendeintervall kurz ungültig werden, z. B. sensor.wetterstation_*. Für sie werden keine Fehler-Entitäten mehr geschrieben, schon gespeicherte bleiben in Ausfall-Liste und Rangliste ausgeblendet. Nach dem Entfernen wird ab dann wieder gezählt.</div>
      ${this._fehlerZeile()}<div class="cols"><div class="col drop"><h4><ha-icon icon="mdi:eye-off-outline"></ha-icon>Ausgeblendet<span class="n">${n}</span></h4>
        ${this._liste(a, "fehler_ausnahmen", "ausnahmen", "drop", "Muster (nur * als Platzhalter)")}</div></div>${this._fuss()}`;
  }
}

/* ---------- lzs-logbuch (06.12.2026): Index-Gedaechtnis – letzte Aenderungen an Einheit/Klasse/Art/IDs ---------- */
const LOG_ART = {
  basis: ["mdi:flag-outline", "Ausgangsstand"], neu: ["mdi:plus-circle-outline", "Neu im Index"],
  einheit: ["mdi:ruler", "Einheit"], device_class: ["mdi:shape-outline", "Geräteklasse"],
  state_class: ["mdi:chart-bell-curve-cumulative", "Statistik-Art"], art: ["mdi:sigma", "Verdichtung"],
  umbenannt: ["mdi:rename-outline", "Umbenannt"], entfernt: ["mdi:delete-outline", "Entfernt"],
};
/* Zeit aus der Integration: mit oder ohne Offset; ohne Offset = UTC */
function logZeit(t) {
  if (!t) return null;
  const s = String(t), d = new Date(/([zZ]|[+-][0-9][0-9]:?[0-9][0-9])$/.test(s) ? s : `${s}Z`);
  return isNaN(d) ? null : d;
}
const logDatum = (d) => (d ? d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "–");
/* Liste mit Kopf zum Zuklappen; gezeichnet wird nur, wenn der Sensor einen neuen Stand hat – v1.3b: oder eine Entitaet, die gerade in der Liste steht
   (this.ids), einen neuen Namen. Vorher blieb ein umbenannter Sensor bis zum naechsten Stand unter dem alten stehen */
class LzsListe extends Geruest {
  constructor(c, el) { super(); this.c = c || {}; this.zu = klappZu(this.typ, this.c); this._rahmen(el, STYLE + this.constructor.css, LADE, "wrap", true); }
  _click(ev) {
    const t = klickZiel(ev, "e", "klapp"); if (!t) return;
    ev.stopPropagation();
    if (t.dataset.klapp) { const z = klappUmschalten(this.shadowRoot, this.typ, this.c); if (z !== null) this.zu = z; } else mehrInfo(this.el, t.dataset.e);
  }
  set hass(h) {
    this.h = h; const st = this._sensor(h), sig = st ? `${st.entity_id}|${st.last_updated}|${st.state}` : "x";
    if (sig === this.sig && this._namen() === this.namen) return;
    this.sig = sig; this.ids = []; this._render(st); this.namen = this._namen();
  }
  _namen() { return (this.ids || []).map((id) => anzeigeName(this.h, "entities", id)).join("\n"); }
}
class LzsLogbuch extends LzsListe {
  get typ() { return "lzs-logbuch"; }
  _sensor(h) { return logbuchSensor(h, this.c.logbuch); }
  static get css() { return `
      .lt { width:100%; border-collapse:collapse; font-size:12px; font-variant-numeric:tabular-nums; }
      .lt td { padding:5px 4px; vertical-align:top; border-top:1px solid var(--ea-tr,rgba(0,0,0,.06)); }
      .lt tr:first-child td { border-top:0; }
      .lt .z { white-space:nowrap; opacity:.7; width:1%; }
      .lt .e { min-width:0; overflow-wrap:anywhere; } .lt .e b { font-weight:600; cursor:pointer; } .lt .e .id { display:block; font-size:11px; opacity:.55; }
      .lt .w { white-space:nowrap; } .lt .w ha-icon { --mdc-icon-size:15px; color:var(--ea-akzent,#000080); vertical-align:-2px; margin-right:3px; }
      .lt .v { overflow-wrap:anywhere; } .lt .v .alt { opacity:.6; } .lt .n { display:block; font-size:11px; opacity:.6; }
      @media (max-width: 520px) { .lt .z { white-space:normal; } .lt .w { white-space:normal; } }
`; }
  _render(st) {
    if (!st) { this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:book-alert-outline"></ha-icon><div>Logbuch-Sensor ${esc(this.c.logbuch || "")} nicht gefunden – Langzeitspeicher ab 0.1.23 nötig.</div></div>`; return; }
    const a = st.attributes || {};
    if (st.state === "unavailable" || !("eintraege_gesamt" in a)) {
      this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:book-alert-outline"></ha-icon><div>Logbuch-Sensor ${esc(st.entity_id)} ist nicht verfügbar (${esc(ztext(this.h, st.entity_id))}).</div></div>`;
      return;
    }
    const status = String(a.status || "");
    const banner = status === "ok" ? ""
      : status === "aus" ? `<div class="banner info"><ha-icon icon="mdi:book-off-outline"></ha-icon><div>Index-Gedächtnis ist ausgeschaltet (Integration › Konfigurieren › Allgemein).</div></div>`
      : /^verbunden, wartet/.test(status) ? `<div class="banner info"><ha-icon icon="mdi:timer-sand"></ha-icon><div>${esc(status)} – Abgleich etwa 3 Minuten nach dem HA-Start.</div></div>`
      : `<div class="banner ${/fehlen|nicht erreichbar/.test(status) ? "bad" : "warn"}"><ha-icon icon="mdi:database-alert"></ha-icon><div>${esc(status || "Status unbekannt")}${a.offen ? ` · ${fmt(a.offen)} Einträge warten und werden nachgeliefert` : ""}</div></div>`;
    const zuletzt = logZeit(st.state);
    const max = Math.max(1, Math.min(10, Number(this.c.anzahl) || 10));
    const rows = (Array.isArray(a.eintraege) ? a.eintraege : []).filter((e) => e && typeof e === "object").slice(0, max).map((e) => {
      const [icon, was] = LOG_ART[e.art] || ["mdi:circle-small", e.art || "?"];
      const id = String(e.entity_id || "");
      const echt = id && id !== "*"; if (echt) this.ids.push(id);
      const name = echt ? anzeigeName(this.h, "entities", id) : id;
      const ent = echt ? `<b data-e="${esc(id)}">${esc(name)}</b>${name !== id ? `<span class="id">${esc(id)}</span>` : ""}` : `<span class="alt">alle</span>`;
      const leer = (v) => (v == null || v === "" ? "–" : v);
      const wert = e.art === "basis" ? `${esc(leer(e.neu))} Entitäten`
        : e.art === "entfernt" ? ""
        : e.art === "neu" ? esc(leer(e.neu))
        : `<span class="alt">${esc(leer(e.alt))}</span> → <b>${esc(leer(e.neu))}</b>`;
      return `<tr><td class="z">${esc(logDatum(logZeit(e.zeit)))}</td><td class="e">${ent}</td>
        <td class="w"><ha-icon icon="${icon}"></ha-icon>${esc(was)}</td><td class="v">${wert}${e.notiz ? `<span class="n">${esc(e.notiz)}</span>` : ""}</td></tr>`;
    }).join("");
    const fuss = [`DB ${esc(a.datenbank || "–")}`, a.offen ? `${fmt(a.offen)} offen` : "", a.verworfen ? `<span class="no">${fmt(a.verworfen)} verworfen</span>` : ""].filter(Boolean).join(" · ");
    this.box.innerHTML = `<div class="head klapp" data-klapp="1"><h3><ha-icon icon="mdi:book-clock-outline"></ha-icon>${esc(this.c.name || "Index-Gedächtnis")}</h3>
        <div class="r"><div class="kpi"><b>${fmt(a.eintraege_gesamt)}</b><span>Einträge · letzte Änderung ${esc(logDatum(zuletzt))}</span></div>${klappPfeil(this.zu)}</div></div>
      ${banner}<div class="koerper${this.zu ? " zu" : ""}">
      <div class="hint">Änderungen an Einheit, Geräteklasse, Statistik-Art, Verdichtung, Umbenennen und Entfernen der gespeicherten Entitäten. Wird nie gekürzt.</div>
      ${rows ? `<table class="lt">${rows}</table>` : `<div class="none">Noch keine Einträge.</div>`}
      <div class="foot">${fuss}</div></div>`;
  }
}

/* ---------- lzs-ausfaelle (06.12.2026): Fehler-Entitaeten – wer faellt am haeufigsten aus (30 Tage) ---------- */
/* v1.3b: Rangliste (Liste oder JSON-Text) lesen. lesbar: false = fehlt oder kaputt; unbrauchbar = Zahl der Eintraege ohne entity_id, die uebrigen gelten */
const rangliste = (roh) => {
  let l = roh; if (typeof l === "string") { try { l = JSON.parse(l); } catch (e) { l = null; } }
  if (!Array.isArray(l)) return { lesbar: false, zeilen: [], unbrauchbar: 0 };
  const zeilen = l.filter((x) => x && typeof x === "object" && typeof x.entity_id === "string" && x.entity_id.trim() !== "");
  return { lesbar: true, zeilen, unbrauchbar: l.length - zeilen.length };
};
/* Minuten -> lesbare Dauer */
const dauer = (m) => {
  const n = zahl(m); if (n === null) return "–";
  if (n < 1) return `${Math.round(n * 60)} s`;
  if (n < 60) return `${n.toLocaleString("de-DE", { maximumFractionDigits: 1 })} min`;
  if (n < 1440) return `${(n / 60).toLocaleString("de-DE", { maximumFractionDigits: 1 })} h`;
  return `${(n / 1440).toLocaleString("de-DE", { maximumFractionDigits: 1 })} d`;
};
class LzsAusfaelle extends LzsListe {
  get typ() { return "lzs-ausfaelle"; }
  _sensor(h) { return ausfallSensor(h, this.c.sensor); }
  static get css() { return `
      .mini { display:grid; gap:8px; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); margin-bottom:10px; }
      .mini div { border-radius:10px; padding:6px 10px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); }
      .mini b { display:block; font-size:18px; font-variant-numeric:tabular-nums; } .mini span { font-size:11px; opacity:.65; }
      .mini .warnz b { color:#a11a1a; }
      .lt { width:100%; border-collapse:collapse; font-size:12px; font-variant-numeric:tabular-nums; }
      .lt th { text-align:left; font-weight:600; font-size:11px; opacity:.6; padding:2px 4px 4px; }
      .lt td { padding:5px 4px; vertical-align:top; border-top:1px solid var(--ea-tr,rgba(0,0,0,.06)); }
      .lt .r { text-align:right; white-space:nowrap; width:1%; }
      .lt .p { opacity:.55; width:1%; }
      .lt .e { min-width:0; overflow-wrap:anywhere; } .lt .e b { font-weight:600; cursor:pointer; } .lt .e .id { display:block; font-size:11px; opacity:.55; }
      .lauf { display:inline-block; font-size:10px; font-weight:700; color:#fff; background:#db4437; border-radius:6px; padding:0 5px; margin-left:4px; vertical-align:1px; }
      @media (max-width: 520px) { .lt .opt { display:none; } }
`; }
  _render(st) {
    if (!st) { this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:alert-octagon-outline"></ha-icon><div>Ausfall-Sensor ${esc(this.c.sensor || "")} nicht gefunden – nötig sind SQL 842–845 der Integration Langzeitspeicher und ein SQL-Sensor mit fehler_board() (Beispiel in deren README).</div></div>`; return; }
    const a = st.attributes || {};
    if (fehlt(st) || !("rangliste" in a)) {
      this.box.innerHTML = `<div class="banner bad"><ha-icon icon="mdi:database-alert"></ha-icon><div>Ausfall-Sensor ${esc(st.entity_id)} ist nicht verfügbar (${esc(ztext(this.h, st.entity_id))}) – keine Aussage möglich.</div></div>`;
      return;
    }
    const liste = rangliste(a.rangliste);
    const max = Math.max(1, Math.min(10, Number(this.c.anzahl) || 10));
    const rows = liste.zeilen.slice(0, max).map((x, i) => {
      const id = x.entity_id, name = anzeigeName(this.h, "entities", id), anzahl = zahl(x.anzahl); this.ids.push(id);
      return `<tr><td class="p">${i + 1}.</td><td class="e"><b data-e="${esc(id)}">${esc(name)}</b>${x.laeuft ? `<span class="lauf">läuft</span>` : ""}${name !== id ? `<span class="id">${esc(id)}</span>` : ""}</td>
        <td class="r">${anzahl === null ? "–" : `${fmt(anzahl)}×`}</td><td class="r">${esc(dauer(x.gesamt_min))}</td><td class="r opt">${esc(dauer(x.laengster_min))}</td>
        <td class="r opt">${esc(logDatum(logZeit(x.letzter_beginn)))}</td></tr>`;
    }).join("");
    /* v1.3b: Was fehlt, ist unbekannt und nicht 0 (Regel 3) */
    const kpi = (wert, text, warn) => `<div class="${warn ? "warnz" : ""}"><b>${fmt(zahl(wert))}</b><span>${text}</span></div>`;
    const lauf = zahl(a.laufend), gesamt = zahl(st.state), kb = zahl(a.fehler_kb);
    /* v1.3b: "Keine Ausfaelle" steht nur da, wenn die Liste lesbar und leer ist, der Zaehler 0 sagt und keine andere Zahl dagegenspricht.
       Vorher stand das auch neben "3 Ausfaelle", wenn die Liste fehlte oder kaputt war */
    const gezaehlt = [gesamt, zahl(a.ausfaelle_7d), zahl(a.ausfaelle_24h), lauf, zahl(a.betroffen_30d)].some((n) => n > 0);
    const hinweis = (text) => `<div class="banner warn"><ha-icon icon="mdi:alert"></ha-icon><div>${text}</div></div>`, nichts = "Welche Sensoren ausgefallen sind, ist hier nicht zu sehen.";
    const einzeln = `${fmt(liste.unbrauchbar)} ${liste.unbrauchbar === 1 ? "Eintrag" : "Einträge"} der Rangliste nicht lesbar`;
    let unten;
    if (rows) unten = (liste.unbrauchbar ? hinweis(`${einzeln}, die übrigen stehen hier.`) : "")
      + `<table class="lt"><tr><th></th><th>Sensor</th><th class="r">Anzahl</th><th class="r">Gesamt</th><th class="r opt">Längster</th><th class="r opt">Zuletzt</th></tr>${rows}</table>`;
    else if (!liste.lesbar) unten = hinweis(`Die Rangliste fehlt oder ist nicht lesbar. ${nichts}`);
    else if (liste.unbrauchbar) unten = hinweis(`${einzeln}. ${nichts}`);
    else if (gezaehlt) unten = hinweis(`${gesamt > 0 ? `${fmt(gesamt)} ` : ""}${gesamt === 1 ? "Ausfall" : "Ausfälle"} gezählt, aber die Rangliste ist leer. ${nichts}`);
    else if (gesamt === null) unten = hinweis(`Die Zahl der Ausfälle ist unbekannt (${esc(st.state)}).`);
    else if (zahl(a.fehler_entitaeten) === 0) unten = `<div class="banner info"><ha-icon icon="mdi:information-outline"></ha-icon><div>Noch keine Fehler-Entitäten. Sie entstehen beim ersten echten Ausfall eines Sensors (nach der Startsperre).</div></div>`;
    else unten = `<div class="none">Keine Ausfälle in den letzten 30 Tagen.</div>`;
    let aus = a.ausnahmen;
    if (typeof aus === "string") { try { aus = JSON.parse(aus); } catch (e) { aus = null; } }
    const muster = Array.isArray(aus) ? aus.map((x) => x && x.muster).filter(Boolean) : [];
    const fuss = [`${fmt(zahl(a.fehler_entitaeten))} Fehler-Entitäten`, `${fmt(zahl(a.fehler_zeilen))} Zeilen (${kb === null ? "–" : `~${fmt(kb)}`} KB)`,
      a.letzter_beginn ? `letzter Ausfall ${esc(logDatum(logZeit(a.letzter_beginn)))}` : "",
      muster.length ? `<span title="${esc(muster.join(", "))}">${fmt(zahl(a.ausgeblendet_30d))} ausgeblendet (Ausnahmen: ${esc(muster.join(", "))})</span>` : ""].filter(Boolean).join(" · ");
    this.box.innerHTML = `<div class="head klapp" data-klapp="1"><h3><ha-icon icon="mdi:alert-octagon-outline"></ha-icon>${esc(this.c.name || "Ausfälle")}</h3>
        <div class="r"><div class="kpi"><b>${fmt(gesamt)}</b><span>Ausfälle · 30 Tage${lauf > 0 ? ` · <span class="no">${fmt(lauf)} laufen gerade</span>` : ""}</span></div>${klappPfeil(this.zu)}</div></div>
      <div class="koerper${this.zu ? " zu" : ""}">
      <div class="hint">Aus den Fehler-Entitäten (#f1g): ein Ausfall = Sensor unknown/unavailable bis wieder gültig. Gesamt zählt nur die 30 Tage, längster die volle Dauer.</div>
      <div class="mini">${kpi(a.ausfaelle_24h, "24 Stunden")}${kpi(a.ausfaelle_7d, "7 Tage")}${kpi(lauf, "laufen gerade", lauf > 0)}${kpi(a.betroffen_30d, "Sensoren betroffen")}</div>
      ${unten}
      <div class="foot">${fuss}</div></div>`;
  }
}

/* ---------- lzs-profile (07.12.2026): Profile mit Prio, Zeitfenster, Mindestdauer + Immer/Nie senden (Integration ab 0.1.29) ---------- */
const WAS_TXT = { entitaet: "Werte", attribute: "Attribute", fehler: "Fehler" };
const WAS_HILFE = {
  entitaet: "Ob die Werte des Sensors gespeichert werden.",
  attribute: "Ob die Attribute mit gespeichert werden.",
  fehler: "Ob Ausfälle (unknown/unavailable) als Fehler-Entität #f1g gezählt werden. Die Werte selbst bleiben unberührt.",
};
const BEZUG = [["uhr", "Uhrzeit"], ["untergang", "Sonnenuntergang"], ["aufgang", "Sonnenaufgang"]];
const LEERES_PROFIL = () => ({ id: "", name: "", prio: null, art: "sperre", was: "fehler", wann: { typ: "immer" }, mindestdauer: 0, ziele: [] });
const freiePrios = (profile, eigene) => { const b = new Set(profile.map((p) => Number(p.prio)).filter((n) => n !== Number(eigene))); const f = []; for (let n = 1; n <= 99; n++) if (!b.has(n)) f.push(n); return f; };
const vorschlagPrio = (profile) => { const b = new Set(profile.map((p) => Number(p.prio))); for (let n = 10; n <= 90; n += 10) if (!b.has(n)) return n; const f = freiePrios(profile); return f.length ? f[f.length - 1] : null; };
class LzsProfile extends LzsBasis {
  constructor(c, el) {
    super(c, el);
    this.zu = klappZu("lzs-profile", this.c);   // ganze Karte (v1.2)
    this.auf = new Set();          // aufgeklappte Profile
    this.edit = null;              // { id|"" (neu), form }
    this.zielOffen = null;         // Profil-ID mit offenem Ziel-Eingabefeld
    this.warnung = null;           // { pid, ziel, text[], knopf } – wartet auf "Trotzdem"
    this.weg = null;               // Profil, das auf das zweite Löschen wartet
    this.trefferAuf = new Set();
    this.root.addEventListener("input", (ev) => this._feld(ev));
    this.root.addEventListener("change", (ev) => this._feld(ev));
    this.root.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && ev.target.matches("input[data-pziel]")) { ev.preventDefault(); this._zielPruefen(ev.target.dataset.pziel); }
    });
  }
  get _profile() { const a = this.st && this.st.attributes; return (a && Array.isArray(a.profile)) ? a.profile : []; }
  _feld(ev) {
    const t = ev.target; if (!this.edit || !t.dataset || !t.dataset.f) return;
    const f = this.edit.form, k = t.dataset.f;
    const v = t.type === "number" ? (t.value === "" ? "" : Number(t.value)) : t.value;
    if (k === "name") f.name = v;
    else if (k === "prio") f.prio = Number(v);
    else if (k === "mindestdauer") f.mindestdauer = v === "" ? 0 : Math.max(0, Math.round(v));
    else if (k === "wann") { f.wann = v === "fenster" ? { typ: "fenster", beginn: { bezug: "untergang", versatz: 0 }, ende: { bezug: "aufgang", versatz: 0 } } : { typ: "immer" }; this._render(true); }
    else if (/^(beginn|ende)_(bezug|zeit|versatz)$/.test(k)) {
      const [pkt, teil] = k.split("_"); const p = f.wann[pkt];
      if (teil === "bezug") { f.wann[pkt] = v === "uhr" ? { bezug: "uhr", zeit: "22:00" } : { bezug: v, versatz: 0 }; this._render(true); }
      else if (teil === "zeit") p.zeit = v; else p.versatz = v === "" ? 0 : Math.round(v);
    }
  }
  _punkt(f, pkt) {
    const p = f.wann[pkt] || {};
    return `<div class="pkt"><span>${pkt === "beginn" ? "Beginn" : "Ende"}</span>
      <select data-f="${pkt}_bezug">${BEZUG.map(([v, n]) => `<option value="${v}" ${p.bezug === v ? "selected" : ""}>${n}</option>`).join("")}</select>
      ${p.bezug === "uhr" ? `<input type="time" data-f="${pkt}_zeit" value="${esc(p.zeit || "")}">`
        : `<input type="number" step="5" data-f="${pkt}_versatz" value="${esc(p.versatz || 0)}" title="Minuten, negativ = vorher"><span class="einh">min ±</span>`}</div>`;
  }
  _formular(prof) {
    const f = this.edit.form, neu = !this.edit.id;
    const prios = freiePrios(prof, neu ? null : f.prio);
    const md = f.art === "sperre" && f.was === "fehler";
    const knopf = (feld, wert, opts) => `<div class="seg">${opts.map(([v, n]) => `<button data-pf="${feld}" data-wert="${v}" class="${wert === v ? "on" : ""}">${n}</button>`).join("")}</div>`;
    return `<div class="form">
      <div class="fz"><label>Name</label><input data-f="name" value="${esc(f.name || "")}" placeholder="z. B. Growatt nachts"></div>
      <div class="fz"><label>Prio</label><select data-f="prio">${prios.map((n) => `<option value="${n}" ${Number(f.prio) === n ? "selected" : ""}>${n}</option>`).join("")}</select>
        <span class="einh">1 = wichtigste · nur freie Prios</span></div>
      <div class="fz"><label>Art</label>${knopf("art", f.art, [["sperre", "Sperre"], ["freigabe", "Freigabe"]])}</div>
      <div class="fz"><label>Was</label>${knopf("was", f.was, [["entitaet", "Werte"], ["attribute", "Attribute"], ["fehler", "Fehler"]])}</div>
      <div class="sub2">${esc(WAS_HILFE[f.was] || "")}</div>
      <div class="fz"><label>Wann</label><select data-f="wann"><option value="immer" ${f.wann.typ !== "fenster" ? "selected" : ""}>immer</option><option value="fenster" ${f.wann.typ === "fenster" ? "selected" : ""}>Zeitfenster</option></select></div>
      ${f.wann.typ === "fenster" ? this._punkt(f, "beginn") + this._punkt(f, "ende") + `<div class="sub2">Ende vor Beginn = über Mitternacht (z. B. Sonnenuntergang bis Sonnenaufgang).</div>` : ""}
      ${md ? `<div class="fz"><label>Mindestdauer</label><input type="number" min="0" max="3600" data-f="mindestdauer" value="${esc(f.mindestdauer === "" ? "" : f.mindestdauer || 0)}"><span class="einh">s · 0 = Fehler gar nicht weitergeben, sonst erst ab so langem Ausfall</span></div>` : ""}
      ${this.meldung && this.meldung.liste === "_form" ? `<div class="msg ${this.meldung.art}">${esc(this.meldung.text)}</div>` : ""}
      <div class="knoepfe"><button class="gross" data-pa="speichern">${neu ? "Profil anlegen" : "Speichern"}</button><button class="x" data-pa="abbrechen">Abbrechen</button></div></div>`;
  }
  _html(a) {
    if (!("profile" in a)) return `<div class="banner bad"><ha-icon icon="mdi:shield-alert-outline"></ha-icon><div>Die Integration kennt noch keine Profile – Langzeitspeicher ab 0.1.29 nötig.</div></div>`;
    const prof = this._profile, ed = this.admin;
    const aktiv = prof.filter((p) => p.aktiv).length;
    const konf = Array.isArray(a.profil_konflikte) ? a.profil_konflikte : [];
    const konfBanner = konf.length ? `<div class="banner bad"><ha-icon icon="mdi:alert-octagon"></ha-icon><div>Widerspruch: ${konf.length} Sensor(en) stehen in „Immer senden“ UND „Nie senden“ – es gilt „Nie senden“. ${esc(konf.slice(0, 3).map((k) => k.entity_id).join(", "))}</div></div>` : "";
    const fest = `<div class="cols">
      <div class="col inc"><h4><ha-icon icon="mdi:database-lock-outline"></ha-icon>Immer senden<span class="n">${fmt(((a.profil_listen || {}).immer_senden || {}).treffer)} Sensoren</span></h4>
        <div class="sub">Werte und Fehler immer normal – kein Profil greift.</div>${this._liste(a, "immer_senden", "ziele", "inc")}</div>
      <div class="col exc"><h4><ha-icon icon="mdi:database-off-outline"></ha-icon>Nie senden<span class="n">${fmt(((a.profil_listen || {}).nie_senden || {}).treffer)} Sensoren</span></h4>
        <div class="sub">Nichts wird gespeichert – auch keine Fehler. Gilt vor allem anderen.</div>${this._liste(a, "nie_senden", "ziele", "exc")}</div></div>`;
    const zeilen = prof.map((p) => this._profilZeile(p, prof)).join("");
    const neu = this.edit && !this.edit.id ? `<div class="pz offen"><div class="pk"><span class="prio">${esc(this.edit.form.prio ?? "–")}</span><b>Neues Profil</b></div>${this._formular(prof)}</div>` : "";
    const stand = a.profil_stand || {};
    const fuss = [stand.fehler_kurz_verworfen ? `${fmt(stand.fehler_kurz_verworfen)} kurze Ausfälle weggelassen` : "",
      stand.fehler_verzoegert ? `${fmt(stand.fehler_verzoegert)} nach Mindestdauer geschrieben` : "",
      stand.fehler_im_fenster ? `${fmt(stand.fehler_im_fenster)} Fehler im Fenster gesperrt` : "",
      stand.werte_im_fenster ? `${fmt(stand.werte_im_fenster)} Sensoren mit gesperrten Werten` : ""].filter(Boolean).join(" · ");
    const warnZu = konf.length || prof.some((p) => this._hinweise(p).some(([k]) => k !== "info"));
    return `<div class="head klapp" data-klapp="1"><h3><ha-icon icon="mdi:shield-half-full"></ha-icon>${esc(this.c.name || "Profile")}</h3>
        <div class="r">${warnZu ? `<ha-icon class="kw" icon="mdi:alert" title="Hinweise in den Profilen"></ha-icon>` : ""}<div class="kpi"><b>${fmt(prof.length)}</b><span>Profile · ${fmt(aktiv)} gerade aktiv</span></div>
        ${ed && !this.edit && !this.zu ? `<button class="add" data-pa="neu">+ Profil anlegen</button>` : ""}${klappPfeil(this.zu)}</div></div>
      <div class="koerper${this.zu ? " zu" : ""}">
      <div class="hint">Reihenfolge: Nie senden › Immer senden › gerade aktives Profil mit der kleinsten Prio-Zahl › bisherige Regeln. Pro Sensor und Bereich (Werte / Attribute / Fehler) gilt genau ein Profil. Eine Rückmeldung „wieder gültig“ geht immer durch, ein Ausfall bleibt nie offen hängen.</div>
      ${konfBanner}${this._fehlerZeile()}${fest}
      <div class="pliste">${neu}${zeilen || (neu ? "" : `<div class="none">Noch keine Profile.</div>`)}</div>
      <div class="foot">${fuss ? `seit HA-Start: ${fuss} · ` : ""}${ed ? "Klick auf ein Profil klappt es auf" : "Nur Anzeige – ändern können Administratoren"}</div></div>`;
  }
  _hinweise(p) {
    const h = [];
    if (!p.gueltig) h.push(["bad", "Profil ist ungültig und wird nicht angewendet – bitte bearbeiten."]);
    const ue = Object.entries(p.ueberdeckt || {});
    if (p.ueberdeckt_anzahl) h.push(["warn", `Ohne Wirkung bei ${p.ueberdeckt_anzahl} Sensor(en): ${ue.map(([id, l]) => { const q = this._profile.find((x) => x.id === id); return `${l.length}× durch „${q ? q.name : id}“ (Prio ${q ? q.prio : "?"})`; }).join(", ")} – solange dieses Profil aktiv ist.`]);
    if ((p.feste_liste || []).length) h.push(["warn", `${p.feste_liste.length} Sensor(en) stehen in „Immer/Nie senden“ – dort wirkt das Profil nicht.`]);
    for (const d of p.doppelt || []) h.push(["warn", `Doppelt: ${d}`]);
    for (const l of p.leer || []) h.push(["info", `Trifft derzeit nichts: ${l}`]);
    return h;
  }
  _profilZeile(p, prof) {
    const auf = this.auf.has(p.id), ed = this.admin, h = this._hinweise(p);
    const warn = h.some(([k]) => k === "bad") ? " bad" : h.some(([k]) => k === "warn") ? " warn" : "";
    const status = !p.gueltig ? `<span class="tag rot">ungültig</span>` : p.aktiv ? `<span class="tag an">aktiv</span>` : `<span class="tag aus">ruht</span>`;
    const kopf = `<div class="pk" data-pauf="${esc(p.id)}"><span class="prio">${esc(p.prio)}</span><b>${esc(p.name)}</b>${status}
      ${warn ? `<ha-icon class="wi${warn}" icon="mdi:alert"></ha-icon>` : ""}<span class="kurz">${esc(p.kurz)}</span><span class="tr">${fmt(p.treffer)} Sensoren</span>
      <ha-icon class="pfeil" icon="${auf ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></div>`;
    if (!auf) return `<div class="pz${warn}">${kopf}</div>`;
    if (this.edit && this.edit.id === p.id) return `<div class="pz offen${warn}">${kopf}${this._formular(prof)}</div>`;
    const hinw = h.map(([k, t]) => `<div class="banner ${k}"><ha-icon icon="${k === "info" ? "mdi:information-outline" : "mdi:alert"}"></ha-icon><div>${esc(t)}</div></div>`).join("");
    const z = p.zaehler || {};
    const zaehl = [z.fehler_kurz ? `${fmt(z.fehler_kurz)} kurze Ausfälle weggelassen` : "", z.fehler_lang ? `${fmt(z.fehler_lang)} nach Mindestdauer geschrieben` : "",
      z.fehler_gesperrt ? `${fmt(z.fehler_gesperrt)} Ausfälle im Fenster gesperrt` : "", z.werte_gesperrt ? `${fmt(z.werte_gesperrt)} Werte gesperrt` : ""].filter(Boolean).join(" · ");
    const chips = (p.ziele || []).length ? p.ziele.map((v) => {
      const sure = this.sicher === `pz|${p.id}|${v}`; const name = v.includes("*") ? v : anzeigeName(this.h, "entities", v);
      return `<span class="chip ${p.art === "sperre" ? "exc" : "inc"}${sure ? " sure" : ""}${ed ? "" : " ro"}" title="${esc(v)}"><span>${esc(sure ? "entfernen?" : name)}</span>${ed ? `<button data-pzweg="${esc(p.id)}" data-wert="${esc(v)}">${sure ? "✓" : "×"}</button>` : ""}</span>`;
    }).join("") : `<span class="none">– noch keine Ziele, das Profil wirkt nirgends</span>`;
    const offen = this.zielOffen === p.id;
    const w = this.warnung && this.warnung.pid === p.id ? `<div class="warnbox"><ha-icon icon="mdi:alert"></ha-icon><div>${this.warnung.text.map((t) => `<div>${esc(t)}</div>`).join("")}
        <div class="knoepfe"><button class="gelb" data-pa="trotzdem">${esc(this.warnung.knopf)}</button><button class="x" data-pa="nicht">Abbrechen</button></div></div></div>` : "";
    const add = offen ? `<div class="addrow"><input data-pziel="${esc(p.id)}" list="dl-pz" placeholder="${esc(ART.ziele.ph)}" autocomplete="off">
        <button data-pzhinzu="${esc(p.id)}">Prüfen und eintragen</button><button class="x" data-pa="zielzu">Abbrechen</button></div>
        <datalist id="dl-pz">${auswahl(this.h, "entities").slice(0, 3000).map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join("")}</datalist>` : "";
    const msg = this.meldung && this.meldung.liste === `pz|${p.id}` ? `<div class="msg ${this.meldung.art}">${esc(this.meldung.text)}</div>` : "";
    const uebMap = {}; for (const [id, l] of Object.entries(p.ueberdeckt || {})) for (const e of l) uebMap[e] = id;
    const trAuf = this.trefferAuf.has(p.id);
    const trListe = trAuf ? `<div class="trl">${(p.treffer_liste || []).map((e) => { const q = uebMap[e] && this._profile.find((x) => x.id === uebMap[e]);
      return `<span class="te${uebMap[e] ? " grau" : ""}" data-e="${esc(e)}" title="${esc(e)}">${esc(anzeigeName(this.h, "entities", e))}${q ? ` <i>(gilt: ${esc(q.name)})</i>` : ""}</span>`; }).join("")}${p.treffer > (p.treffer_liste || []).length ? `<span class="none">… und ${fmt(p.treffer - p.treffer_liste.length)} weitere</span>` : ""}</div>` : "";
    const loeschen = this.weg === p.id ? `<button class="rot" data-pa="loeschen" data-pid="${esc(p.id)}">Wirklich löschen: „${esc(p.name)}“</button>` : `<button class="x" data-pa="loeschen" data-pid="${esc(p.id)}">Löschen</button>`;
    return `<div class="pz offen${warn}">${kopf}<div class="pinhalt">${hinw}
      <div class="row"><div class="rl"><ha-icon icon="${ART.ziele.icon}"></ha-icon>Ziele${ed && !offen ? `<button class="add" data-pa="zielauf" data-pid="${esc(p.id)}">+ hinzufügen</button>` : ""}</div>
        <div class="chips">${chips}</div>${add}${w}${msg}</div>
      <div class="row"><div class="rl" data-pa="treffer" data-pid="${esc(p.id)}" style="cursor:pointer"><ha-icon icon="mdi:format-list-bulleted"></ha-icon>Betroffene Sensoren (${fmt(p.treffer)})
        <ha-icon icon="${trAuf ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></div>${trListe}</div>
      ${zaehl ? `<div class="sub2">seit HA-Start: ${esc(zaehl)}</div>` : ""}
      ${ed ? `<div class="knoepfe"><button data-pa="bearbeiten" data-pid="${esc(p.id)}">Regeln bearbeiten</button>${loeschen}</div>` : ""}</div></div>`;
  }
  _click(ev) {
    const t = ev.composedPath().find((x) => x && x.dataset && (x.dataset.pa || x.dataset.pauf || x.dataset.pf || x.dataset.pzweg || x.dataset.pzhinzu || x.dataset.klapp
      || x.dataset.weg != null || x.dataset.auf || x.dataset.hinzu || x.dataset.zu || x.dataset.e));
    if (t && t.dataset.klapp) { ev.stopPropagation(); this.zu = !this.zu; klappSetzen("lzs-profile", this.c, this.zu); this._render(true); return; }
    if (t && !(t.dataset.pa || t.dataset.pauf || t.dataset.pf || t.dataset.pzweg || t.dataset.pzhinzu)) return super._click(ev);
    if (!t) { if (this.weg) { this.weg = null; this._render(true); } return super._click(ev); }
    ev.stopPropagation();
    const d = t.dataset, prof = this._profile;
    if (d.pauf) { if (this.auf.has(d.pauf)) this.auf.delete(d.pauf); else this.auf.add(d.pauf); this._render(true); return; }
    if (d.pf) { const f = this.edit.form; f[d.pf] = d.wert; if (!(f.art === "sperre" && f.was === "fehler")) f.mindestdauer = 0; this._render(true); return; }
    if (d.pzweg != null && d.pzweg !== undefined && d.pzweg !== "") {
      if (!this._bestaetigt(`pz|${d.pzweg}|${d.wert}`)) return;
      this._dienst("profil_ziel", { id: d.pzweg, aktion: "entfernen", werte: [d.wert] }, `pz|${d.pzweg}`, "Entfernt."); return;
    }
    if (d.pzhinzu) { this._zielPruefen(d.pzhinzu); return; }
    switch (d.pa) {
      case "neu": this.edit = { id: "", form: { ...LEERES_PROFIL(), prio: vorschlagPrio(prof) } }; this.meldung = null; break;
      case "bearbeiten": {
        const p = prof.find((x) => x.id === d.pid), f = JSON.parse(JSON.stringify({ ...LEERES_PROFIL(), ...p })); this.edit = { id: p.id, form: f }; this.meldung = null;
        /* v1.3b: Steht im Altbestand etwas anderes als eine ganze Zahl, eine freie Prio vorschlagen und die Mindestdauer neu eingeben lassen (nicht als 0 ausgeben) */
        const ganz = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isInteger(Number(v));
        if (!ganz(f.prio) || Number(f.prio) < 1 || Number(f.prio) > 99) f.prio = vorschlagPrio(prof);
        if (f.mindestdauer != null && !ganz(f.mindestdauer)) f.mindestdauer = "";
        break;
      }
      case "abbrechen": this.edit = null; this.meldung = null; break;
      case "speichern": this._speichern(); return;
      case "loeschen": if (this.weg !== d.pid) { this.weg = d.pid; break; } this.weg = null; this.auf.delete(d.pid); this._dienst("profil_loeschen", { id: d.pid }, "_", null); return;
      case "zielauf": this.zielOffen = d.pid; this.warnung = null; this.meldung = null; break;
      case "zielzu": this.zielOffen = null; this.warnung = null; break;
      case "treffer": if (this.trefferAuf.has(d.pid)) this.trefferAuf.delete(d.pid); else this.trefferAuf.add(d.pid); break;
      case "nicht": this.warnung = null; break;
      case "trotzdem": { const w = this.warnung; this.warnung = null; this.zielOffen = null; this._dienst("profil_ziel", { id: w.pid, aktion: "hinzufuegen", werte: [w.ziel] }, `pz|${w.pid}`, `Eingetragen: ${w.ziel}`); return; }
      default: break;
    }
    this._render(true);
  }
  async _antwort(dienst, daten) {
    const a = this.st.attributes;
    const r = await this.h.connection.sendMessagePromise({ type: "call_service", domain: a.dienst_domain, service: dienst,
      service_data: { entry_id: a.entry_id, ...daten }, return_response: true });
    return (r && r.response) || {};
  }
  async _zielPruefen(pid) {
    const i = this.root.querySelector(`input[data-pziel="${pid}"]`);
    const r = aufloesen(this.h, "ziele", i ? i.value : "");
    if (r.fehler) { this.meldung = { liste: `pz|${pid}`, text: r.fehler, art: "err" }; this._render(true); return; }
    const p = this._profile.find((x) => x.id === pid);
    if ((p.ziele || []).includes(r.wert)) { this.meldung = { liste: `pz|${pid}`, text: "Steht schon in diesem Profil.", art: "err" }; this._render(true); return; }
    let x;
    try { x = await this._antwort("profil_pruefen", { ziel: r.wert, profil_id: pid }); }
    catch (e) { this.meldung = { liste: `pz|${pid}`, text: `Prüfung fehlgeschlagen: ${(e && e.message) || e}`, art: "err" }; this._render(true); return; }
    const text = [];
    if ((x.doppelt || []).length) text.push(`Bringt nichts: ${r.wert} ist in diesem Profil schon durch ${x.doppelt.join(", ")} abgedeckt.`);
    for (const o of x.andere_profile || []) {
      const gewinnt = Number(o.prio) < Number(p.prio) ? `„${o.name}“` : "dieses Profil";
      if (o.was === p.was) text.push(`ACHTUNG: ${o.anzahl} Sensor(en) stecken schon in „${o.name}“ (Prio ${o.prio}). Gewinnen wird ${gewinnt}.`);
      else text.push(`Info: ${o.anzahl} Sensor(en) stecken auch in „${o.name}“ (anderer Bereich: ${WAS_TXT[o.was] || o.was}) – kein Konflikt.`);
    }
    if ((x.feste_liste || []).length) text.push(`${x.feste_liste.length} Sensor(en) stehen in „Immer/Nie senden“ – dort wirkt das Profil nicht.`);
    if (!x.treffer) text.push("Trifft derzeit keinen Sensor.");
    const ernst = text.some((t) => !t.startsWith("Info:"));
    if (ernst) {
      this.warnung = { pid, ziel: r.wert, text, knopf: x.treffer ? `Trotzdem eintragen (${x.treffer} Sensoren)` : "Trotzdem eintragen" };
      this._render(true); return;
    }
    this.zielOffen = null;
    this._dienst("profil_ziel", { id: pid, aktion: "hinzufuegen", werte: [r.wert] }, `pz|${pid}`, `Eingetragen: ${r.wert} (${x.treffer} Sensoren)${text.length ? " · " + text.join(" ") : ""}`);
  }
  async _speichern() {
    const f = this.edit.form;
    if (!String(f.name || "").trim()) { this.meldung = { liste: "_form", text: "Bitte einen Namen eingeben.", art: "err" }; this._render(true); return; }
    if (!f.prio) { this.meldung = { liste: "_form", text: "Bitte eine Prio wählen.", art: "err" }; this._render(true); return; }
    if (f.mindestdauer === "" && f.art === "sperre" && f.was === "fehler") { this.meldung = { liste: "_form", text: "Bitte die Mindestdauer in ganzen Sekunden eingeben (0 = Fehler gar nicht weitergeben).", art: "err" }; this._render(true); return; }
    const profil = { name: f.name, prio: Number(f.prio), art: f.art, was: f.was, wann: f.wann, mindestdauer: Number(f.mindestdauer) || 0 };
    if (this.edit.id) profil.id = this.edit.id;
    if (this._busy) return;
    this._busy = true;
    const altId = this.edit.id;   /* v1.3a: vor dem await merken – "Abbrechen" setzt this.edit währenddessen auf null */
    try {
      const r = await this._antwort("profil_setzen", { profil });
      const id = altId || r.id;
      this.edit = null; this.meldung = null;
      if (id) { this.auf.add(id); if (!profil.id) this.zielOffen = id; }
    } catch (e) {
      this.meldung = { liste: "_form", text: /unauthorized/i.test(String(e && (e.code || e.message))) ? "Nur Administratoren können Profile ändern." : `${(e && e.message) || e}`, art: "err" };
    } finally { this._busy = false; }
    this._render(true);
  }
}
const PROFIL_STYLE = `
  .pliste { display:grid; gap:8px; margin-top:10px; }
  .pz { border-radius:12px; background: rgba(var(--ea-krgb,255,255,255),var(--ea-kachel,0.1)); border:1px solid rgba(var(--ea-rrgb,255,255,255),var(--ea-krand,0.2)); }
  .pz.warn { border:2px solid #f0a000; background:rgba(255,166,0,0.10); }
  .pz.bad { border:2px solid #c62828; background:rgba(198,40,40,0.10); }
  .pk { display:flex; align-items:center; gap:8px; padding:8px 12px; cursor:pointer; flex-wrap:wrap; }
  .pk b { font-size:14px; }
  .prio { min-width:26px; height:26px; border-radius:13px; background:var(--ea-akzent,#000080); color:#fff; font-weight:700; font-size:12px; display:inline-flex; align-items:center; justify-content:center; padding:0 6px; }
  .tag { font-size:10px; font-weight:700; border-radius:6px; padding:1px 6px; text-transform:uppercase; }
  .tag.an { background:#43a047; color:#fff; } .tag.aus { background:var(--ea-tr2,rgba(0,0,0,.18)); } .tag.rot { background:#c62828; color:#fff; }
  .wi { --mdc-icon-size:20px; } .wi.warn { color:#e08a00; } .wi.bad { color:#c62828; }
  .kurz { font-size:12px; opacity:.75; flex:1 1 220px; min-width:0; }
  .tr { font-size:12px; opacity:.7; white-space:nowrap; }
  .pfeil { --mdc-icon-size:20px; opacity:.6; margin-left:auto; }
  .pinhalt { padding:0 12px 10px; }
  .form { padding:0 12px 12px; display:grid; gap:8px; }
  .fz { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .fz label { width:100px; font-size:12px; font-weight:600; opacity:.8; }
  .fz input, .fz select, .pkt input, .pkt select { font:inherit; font-size:13px; border:1px solid var(--ea-tr2,rgba(0,0,0,.2)); border-radius:8px; padding:4px 8px; background:rgba(var(--ea-krgb,255,255,255),.7); color:var(--ea-text,#000); }
  .fz input[data-f="name"] { flex:1; min-width:160px; }
  .fz input[type=number], .pkt input[type=number] { width:80px; }
  .pkt { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding-left:108px; }
  .pkt > span:first-child { width:46px; font-size:12px; opacity:.7; }
  .einh { font-size:11px; opacity:.6; }
  .sub2 { font-size:11px; opacity:.65; line-height:1.35; margin:4px 0; }
  .knoepfe { display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; }
  .knoepfe button, .addrow button.gelb { font:inherit; font-size:13px; border:0; border-radius:8px; padding:6px 12px; cursor:pointer; background:var(--ea-akzent,#000080); color:#fff; }
  .knoepfe button.x { background:var(--ea-tr,rgba(0,0,0,.12)); color:inherit; }
  .knoepfe button.gross { font-weight:700; }
  .knoepfe button.rot { background:#c62828; font-weight:700; }
  .knoepfe button.gelb { background:#f0a000; color:#000; font-weight:700; font-size:14px; padding:8px 14px; }
  .warnbox { display:flex; gap:10px; margin-top:8px; padding:10px 12px; border-radius:10px; background:rgba(255,166,0,0.22); border:2px solid #f0a000; color:#5a3a00; font-size:13px; font-weight:600; }
  .warnbox ha-icon { --mdc-icon-size:26px; color:#e08a00; flex:none; }
  .warnbox > div > div { margin-bottom:4px; }
  .trl { display:flex; flex-wrap:wrap; gap:4px; }
  .te { font-size:11px; border-radius:8px; padding:2px 7px; background:rgba(0,0,128,0.07); cursor:pointer; }
  .te.grau { opacity:.5; text-decoration:line-through; } .te i { font-style:normal; text-decoration:none; }
  @media (max-width: 520px) { .pkt { padding-left:0; } .fz label { width:auto; } }
`;

/* ---------- Registrierung ---------- */
/* v1.2.1: ist schon ein neueres Langzeitspeicher-Zusatzpaket registriert (Ressource vor der Card geladen), nichts ueberschreiben */
const verNum = (v) => String(v || "0").split(".").map((x) => Number(x) || 0);
const neuer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
if (REG.lzs && neuer(REG.lzs.ver, VER)) return;
const { f, TXT } = REG.util.feld, SENSOR = { entity: { domain: "sensor" } }, REGELN = f("regeln", "Regel-Sensor (leer = automatisch)", SENSOR), NAME = f("name", "Überschrift", TXT), ZAHL_ = f("anzahl", "Zeilen (1–10)", { number: { min: 1, max: 10, mode: "box" } });
for (const [type, K, label, ...fields] of [["filter", LzsFilter, "Was wird gespeichert", REGELN], ["luecken", LzsLuecken, "Lücken", REGELN], ["attribute", LzsAttribute, "Attribute", REGELN], ["pruefen", LzsPruefen, "Warum gespeichert?", REGELN],
  ["ausnahmen", LzsAusnahmen, "Ausfall-Liste ausblenden", REGELN], ["profile", LzsProfile, "Profile", REGELN, NAME],
  ["logbuch", LzsLogbuch, "Index-Gedächtnis", f("logbuch", "Logbuch-Sensor (leer = automatisch)", SENSOR), NAME, ZAHL_], ["ausfaelle", LzsAusfaelle, "Ausfälle (Fehler-Entitäten)", f("sensor", "Ausfall-Sensor (leer = automatisch)", SENSOR), NAME, ZAHL_]])
  REG.melde(`lzs-${type}`, K, { label: `Langzeitspeicher: ${label}`, group: "Langzeitspeicher", groupIcon: "mdi:database-cog-outline", fields });
REG.lzs = { ver: VER };

});
