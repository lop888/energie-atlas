// Laeuft in der Seite: vollstaendige Aufnahme (Aufbau, Attribute, berechnete Stile, Lage) und Bedienung fuer den strengen Vergleich
(() => {
  // feste Zufallszahlen, echte Bilder (die Uhr der Seite ist angehalten)
  let z = 12345; Math.random = () => { z = (z * 1103515245 + 12345) & 0x7fffffff; return z / 0x7fffffff; };
  window.__zufall = () => { z = 12345; };
  const raf = window.requestAnimationFrame.bind(window), st0 = window.setTimeout.bind(window);
  window.__bilder = (n = 3) => new Promise((ok) => { let k = n; const f = () => (--k > 0 ? raf(f) : ok()); raf(f); st0(ok, 1500); });
  window.__protokoll = [];
  document.addEventListener("hass-more-info", (e) => window.__protokoll.push("mehr:" + (e.detail && e.detail.entityId)));
  for (const t of ["config-changed", "location-changed", "ll-rebuild"]) document.addEventListener(t, (e) => window.__protokoll.push(t));
  const hash = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
  const norm = (s) => s.replace(/(id="|url\((?:&quot;|"|')?#|href="#|#)(?:ea|f|g|h|k|u|w)?[a-z0-9]{5,8}(?:_\d+)?(?=["')&]|$)/g, "$1X");
  const stil = (e, p) => { const c = getComputedStyle(e, p || null); let s = c.cssText; if (!s) { s = ""; for (let i = 0; i < c.length; i++) s += c[i] + ":" + c.getPropertyValue(c[i]) + ";"; } return s.replace(/url\("[^"]*#[^"]*"\)/g, "url(#X)").replace(/\b(slcrise|sigrise|mrise)\b/g, "eaauf").replace(/\b(slcfall|sigfall|mfall)\b/g, "eaab").replace(/\b(eaflow|sigflow)\b/g, "eafluss").replace(/(^|;)\s*--[\w-]+:[^;]*/g, "").replace(/(^|;)\s*touch-action:[^;]*/g, ""); };
  const tiefe = (w, f) => { const lauf = (n) => { f(n); if (n.shadowRoot) lauf2(n.shadowRoot); lauf2(n); }, lauf2 = (n) => { for (const c of n.children) lauf(c); }; lauf(w); };
  window.__alle = (w, sel) => { const o = []; tiefe(w, (e) => { if (e.matches && e.matches(sel)) o.push(e); }); return o; };
  const ruhig = (w) => { const R = [document]; tiefe(w, (e) => { if (e.shadowRoot) R.push(e.shadowRoot); }); for (const r of R) for (const a of r.getAnimations ? r.getAnimations() : []) { try { if (a.constructor.name === "CSSTransition") a.finish(); else { a.pause(); a.currentTime = 0; } } catch (e) { /* endlos */ } } };
  window.__aufnahme = (w, mitStil = true) => {
    ruhig(w); const L = []; window.__els = [];
    const lauf = (n, t) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const s = c.textContent.replace(/\s+/g, " ").trim(); if (s) L.push(`${t}T ${norm(s)}`), window.__els.push(null); continue; }
        if (c.nodeType !== 1) continue; const T = c.tagName.toLowerCase(); if (T === "style" || T === "script") continue; if (T === "span" && c.hidden && c.classList.contains("hw")) continue;
        const a = [...c.attributes].filter((x) => !(x.name === "text-anchor" && x.value === "start")).map((x) => `${x.name}="${norm(x.value.replace(/\s+/g, " ").trim().replace(/(\d)\.0+(?!\d)/g, "$1"))}"`).sort().join(" ");
        let z = `${t}<${T} ${a}`;
        if (mitStil) { const r = c.getBoundingClientRect(), b = w.getBoundingClientRect(); z += ` |${[r.left - b.left, r.top - b.top, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(",")}|${hash(stil(c) + "|" + stil(c, "::before") + "|" + stil(c, "::after"))}`; }
        if ("value" in c && /^(input|select|textarea)$/.test(T)) z += ` val=${c.type === "checkbox" ? c.checked : c.value}`;
        L.push(z); window.__els.push(c);
        if (c.shadowRoot) { L.push(`${t} #schatten`); window.__els.push(null); lauf(c.shadowRoot, t + " "); }
        lauf(c, t + " ");
      }
    };
    lauf({ childNodes: [w] }, ""); return L;
  };
  window.__stil = (i) => { const e = window.__els[i]; return e ? [stil(e), stil(e, "::before"), stil(e, "::after")] : null; };
  // Karte anlegen; dienste mit Inhalt mitschreiben
  window.__h = (lage, weg) => { const h = window.__lage(lage, weg); const cs = h.callService; h.callService = (...a) => { window.__protokoll.push("dienst:" + JSON.stringify(a.slice(0, 4))); return cs(...a); };
    const c0 = h.callWS; h.callWS = (m) => { if (m && m.type === "call_service" && m.domain !== "pyscript") window.__protokoll.push("ws-dienst:" + JSON.stringify(m)); else if (m && !/^(recorder|history)\//.test(m.type) && m.type !== "call_service") window.__protokoll.push("ws:" + m.type); return c0(m); };
    if (window.__dreh) for (const [id, s] of Object.entries(h.states)) { const n = Number(s.state); if (/^(sensor|number|input_number)\./.test(id) && !/^total/.test((s.attributes || {}).state_class || "") && s.state !== "" && Number.isFinite(n) && n) h.states[id] = { ...s, state: String(+(n * window.__dreh).toPrecision(6)) }; else if (/^(binary_sensor|switch)\./.test(id) && window.__dreh > 1.04 && (id.length % 3 === 0)) h.states[id] = { ...s, state: s.state === "on" ? "off" : s.state === "off" ? "on" : s.state }; }
    return h; };
  window.__setze = (cfg, lage, weg) => { const b = document.getElementById("buehne"); b.innerHTML = ""; window.__zufall(); window.__dreh = 0; window.__protokoll = []; window.__ws2 = []; const { __karte, ...rest } = cfg; const el = document.createElement(__karte || "energie-atlas"); window.__el = el;
    const U = (window.energieAtlas || {}).util; if (U && U.vergiss) U.vergiss(); try { localStorage.clear(); } catch (e) { /* egal */ }
    const h = window.__h(lage, weg); try { el.setConfig(__karte ? rest : cfg.modules ? cfg : { title: "", datenquelle: { dienst: "pyscript.demo" }, modules: [cfg] }); } catch (e) { b.textContent = "WURF " + e.message; return; } el.hass = h; b.appendChild(el); el.hass = h; };
  window.__neu = (lage, weg, dreh) => { window.__dreh = dreh || 0; window.__el.hass = window.__h(lage, weg); };
  const pe = (t, e, x, y) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse" }));
  window.__zeige = (i, f) => { const H = window.__alle(window.__el, "#hit, .hit, svg[data-hover]"), e = H[i]; if (!e) return H.length; const r = e.getBoundingClientRect(); if (f == null) pe("pointerleave", e, r.right + 5, r.top); else pe("pointermove", e, r.left + r.width * f, r.top + r.height / 2); return H.length; };
  window.__klick = (sel, i) => { const E = window.__alle(window.__el, sel), e = E[i]; if (e) e.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, cancelable: true })); return E.length; };
  window.__eingabe = () => { let n = 0; for (const e of window.__alle(window.__el, "input, select, textarea")) { if (++n > 14) break; const t = e.type; if (e.tagName === "SELECT") { if (e.options.length > 1) e.selectedIndex = (e.selectedIndex + 1) % e.options.length; } else if (t === "checkbox") e.checked = !e.checked; else if (t === "date") e.value = "2026-11-05"; else if (t === "number" || e.inputMode === "decimal") e.value = String((parseFloat(e.value) || 10) + 1); else e.value = "Test " + n;
    e.dispatchEvent(new Event("input", { bubbles: true, composed: true })); e.dispatchEvent(new Event("change", { bubbles: true, composed: true })); } return n; };
})();
