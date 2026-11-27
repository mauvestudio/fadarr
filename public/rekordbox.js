/**
 * Skin « Rekordbox » : disposition 2 decks horizontale façon logiciel de préparation (idées de mise en page seulement,
 * aucun logo ni élément graphique de Pioneer DJ / AlphaTheta).
 *
 *   ┌───────────── forme d'onde zoomée du deck 1 (pleine largeur) ─────────────┐
 *   └───────────── forme d'onde zoomée du deck 2 (pleine largeur) ─────────────┘
 *   [1] titre / artiste / BPM · ton     -05:57.8 01:34.2  SYNC MASTER   │ mixeur │  [2] …
 *   vue d'ensemble                                                       │        │  …
 *   HOT CUE A-H (4 × 2) │ loop / beat jump │ CUE PLAY │ jog (BPM, %)     │        │  …
 *
 * Rien n'est dupliqué : on déplace les canvas, pads et boutons existants du deck (rendus à leur place en quittant le skin),
 * et les nouveaux boutons appellent les méthodes du deck. Le dessin des formes d'onde reste celui de app.js.
 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const SIZES = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16, 32];
  const SPIN = 1.8; // secondes par tour du repère du jog (33 1/3 tours/min)

  let A = null; let on = false; let raf = 0;
  let moved = []; let made = []; let st = null;

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  /** Déplace un élément existant (et note d'où il vient pour le remettre en place). */
  function park(node, parent, before = null) {
    moved.push({ el: node, parent: node.parentNode, next: node.nextSibling });
    parent.insertBefore(node, before);
  }
  const add = (node, parent, before = null) => { parent.insertBefore(node, before); made.push(node); return node; };
  /** Temps façon Rekordbox : 05:57.8 (minutes sur 2 chiffres, dixièmes). */
  function clock(s) {
    if (!Number.isFinite(s)) return '--:--.-';
    const neg = s < 0; s = Math.abs(s);
    const m = Math.floor(s / 60); const sec = s - m * 60;
    return `${neg ? '-' : ''}${String(m).padStart(2, '0')}:${sec.toFixed(1).padStart(4, '0')}`;
  }
  const beatLabel = (b) => (b >= 1 ? String(b) : `1/${Math.round(1 / b)}`);

  function mount() {
    A = window.fadarrApp;
    if (!A || on) return; // l'appli finit de démarrer : elle rappellera mount()
    on = true;
    st = { last: new Map(), size: { A: 4, B: 4 }, col: {} };
    document.body.classList.add('rb');
    const section = $('section.decks');

    // 1) les deux formes d'onde zoomées, l'une sous l'autre, sur toute la largeur
    const waves = add(el('div', 'rb-waves'), section, section.firstChild);
    for (const id of ['A', 'B']) {
      const d = A.decks[id];
      const row = el('div', `rb-wv rb-wv-${id.toLowerCase()}`, `<span class="rb-wv-n">${id === 'A' ? 1 : 2}</span><span class="rb-bars"></span>`);
      waves.appendChild(row);
      park(d.zoomEl, row, row.firstChild);
    }

    // 2) chaque deck : bandeau d'infos, vue d'ensemble, panneau de jeu
    for (const id of ['A', 'B']) {
      const d = A.decks[id]; const body = $('.deck-body', d.el); const n = id === 'A' ? 1 : 2;
      const head = add(el('div', 'rb-head', `
        <span class="rb-num">${n}</span>
        <span class="rb-art" aria-hidden="true"></span>
        <div class="rb-tt"><div class="rb-title"></div><div class="rb-sub"><span class="rb-artist"></span><span class="rb-bk"><b class="rb-bpm"></b><span class="rb-key"></span></span></div></div>
        <div class="rb-times"><b class="rb-rem"></b><span class="rb-el"></span></div>
        <div class="rb-btns">
          <button type="button" class="rb-b rb-sync" title="${A.t('Caler le tempo sur l\'autre deck')}">BEAT<br>SYNC</button>
          <button type="button" class="rb-b rb-master" title="${A.t('Deck de référence (tempo maître, morceaux compatibles dans la liste)')}">MASTER</button>
        </div>`), body, body.firstChild);
      $('.rb-sync', head).addEventListener('click', () => $('.d-sync', d.el).click());
      $('.rb-master', head).addEventListener('click', () => A.setRefDeck(d));

      // vue d'ensemble juste sous le bandeau
      park(d.overEl, body, head.nextSibling);

      const perf = add(el('div', 'rb-perf', `
        <div class="rb-cues"><div class="rb-pads"></div><div class="rb-lab">HOT CUE</div></div>
        <div class="rb-loop">
          <div class="rb-lsz"><button type="button" class="rb-b rb-half" title="÷2">◀</button><b class="rb-beats"></b><button type="button" class="rb-b rb-dbl" title="×2">▶</button></div>
          <div class="rb-lrow"><button type="button" class="rb-b" data-l="in">IN</button><button type="button" class="rb-b" data-l="out">OUT</button></div>
          <div class="rb-lrow"><button type="button" class="rb-b rb-auto" title="${A.t('Loop calée sur la grille')}">LOOP</button><button type="button" class="rb-b rb-reloop" data-l="exit">RELOOP</button></div>
          <div class="rb-lrow"><button type="button" class="rb-b rb-jb" data-j="-1" title="BEAT JUMP">◀◀</button><button type="button" class="rb-b rb-jb" data-j="1" title="BEAT JUMP">▶▶</button></div>
          <div class="rb-lab">LOOP · BEAT JUMP</div>
        </div>
        <div class="rb-tr"></div>
        <div class="rb-jog" title="${A.t('Jog : à l\'arrêt, se déplacer dans le morceau ; en lecture, pousser ou freiner')}"><canvas></canvas>
          <div class="rb-jt"><span class="rb-jlab">TEMPO</span><b class="rb-jbpm"></b><span class="rb-jpct"></span><span class="rb-jrange"></span></div></div>
        <div class="rb-side"><button type="button" class="rb-b rb-q" title="Quantize">Q</button></div>`), body, d.overEl.nextSibling);
      // pads, CUE / PLAY et fader de tempo existants
      park($('.pads', d.el), $('.rb-pads', perf));
      park($('[data-a="cue"]', d.el), $('.rb-tr', perf));
      park($('[data-a="play"]', d.el), $('.rb-tr', perf));
      park($('.deck-side', d.el), $('.rb-side', perf));

      const size = () => st.size[id];
      $('.rb-half', perf).addEventListener('click', () => setSize(d, SIZES[Math.max(0, SIZES.indexOf(size()) - 1)]));
      $('.rb-dbl', perf).addEventListener('click', () => setSize(d, SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(size()) + 1)]));
      $('.rb-auto', perf).addEventListener('click', () => d.loopAction(`b:${size()}`));
      $$('[data-l]', perf).forEach((b) => b.addEventListener('click', () => d.loopAction(b.dataset.l)));
      $$('.rb-jb', perf).forEach((b) => b.addEventListener('click', () => {
        if (!d.buffer) return;
        const beat = d.bpm ? 60 / d.bpm : 0.5;
        d.seek(Math.max(0, Math.min(d.duration, d.position + Number(b.dataset.j) * size() * beat)));
      }));
      $('.rb-q', perf).addEventListener('click', () => d.loopAction('q'));
      jog($('.rb-jog', perf), d);
    }
    raf = requestAnimationFrame(tick);
  }

  /** Taille de loop / beat jump ; si une loop calée est en cours, elle suit la nouvelle taille. */
  function setSize(d, b) {
    st.size[d.id] = b;
    if (d.loop && d.loop.active && d.loopBeats && d.loopBeats !== b && d.bpm) d.setLoop(d.loop.start, d.loop.start + b * 60 / d.bpm, b);
  }

  function unmount() {
    if (!on) return;
    cancelAnimationFrame(raf); raf = 0;
    for (const m of moved.reverse()) { if (m.next && m.next.parentNode === m.parent) m.parent.insertBefore(m.el, m.next); else m.parent.appendChild(m.el); }
    for (const n of made) n.remove();
    moved = []; made = [];
    document.body.classList.remove('rb');
    on = false;
  }

  /** Jog : à l'arrêt on se déplace dans le morceau, en lecture on pousse / freine le tempo (pitch bend). */
  function jog(box, d) {
    let drag = null;
    const angle = (ev) => { const r = box.getBoundingClientRect(); return Math.atan2(ev.clientY - (r.top + r.height / 2), ev.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
    box.addEventListener('pointerdown', (ev) => { if (!d.buffer) return; ev.preventDefault(); drag = { a: angle(ev), t: performance.now() }; box.setPointerCapture(ev.pointerId); box.classList.add('grab'); });
    box.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const a = angle(ev); let da = a - drag.a; if (da > 180) da -= 360; if (da < -180) da += 360; drag.a = a;
      const now = performance.now(); const dt = Math.max(1, now - drag.t) / 1000; drag.t = now;
      if (!d.playing) { d.seek(Math.max(0, Math.min(d.duration, d.position + (da / 360) * SPIN))); return; }
      const bend = Math.max(-0.1, Math.min(0.1, (da / dt) / 3600));
      if (d.source) { d.source.playbackRate.value = d.rate * (1 + bend); drag.extra = (drag.extra || 0) + bend * d.rate * dt; }
    });
    const end = () => {
      if (!drag) return;
      if (d.source) { d.source.playbackRate.value = d.rate; d.offset += drag.extra || 0; }
      drag = null; box.classList.remove('grab');
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    box.addEventListener('wheel', (ev) => { if (!d.buffer) return; ev.preventDefault(); d.seek(Math.max(0, Math.min(d.duration, d.position + (ev.deltaY > 0 ? 0.02 : -0.02)))); }, { passive: false });
  }

  const setOnce = (key, v, fn) => { if (st.last.get(key) === v) return; st.last.set(key, v); fn(v); };
  const toggle = (node, cls, v) => { if (node && node.classList.contains(cls) !== v) node.classList.toggle(cls, v); };

  function tick() {
    if (!on) return;
    raf = requestAnimationFrame(tick);
    for (const id of ['A', 'B']) {
      const d = A.decks[id]; const tr = d.track; const box = d.el;
      setOnce(`t${id}`, tr ? tr.title || '' : '', (v) => { $('.rb-title', box).textContent = v || A.t('Glisse un morceau ici'); });
      setOnce(`a${id}`, tr ? tr.artist || '' : '', (v) => { $('.rb-artist', box).textContent = v; });
      setOnce(`k${id}`, tr ? tr.key || '' : '', (v) => { const k = $('.rb-key', box); k.textContent = v ? A.showKey(v) : ''; k.style.color = v ? A.keyColor(v) || '' : ''; });
      const bpm = d.bpm ? (d.bpm * d.rate).toFixed(2) : '';
      setOnce(`b${id}`, bpm, (v) => { $('.rb-bpm', box).textContent = v; $('.rb-jbpm', box).textContent = v ? (Number(v).toFixed(1)) : '---.-'; });
      const rem = d.buffer ? clock(-(d.duration - d.position) / d.rate) : '--:--.-';
      const ela = d.buffer ? clock(d.position / d.rate) : '--:--.-';
      setOnce(`tm${id}`, rem + ela, () => { $('.rb-rem', box).textContent = rem; $('.rb-el', box).textContent = ela; });
      // fin de morceau : temps restant qui clignote en rouge (moins de 30 s), comme sur les platines
      toggle($('.rb-rem', box), 'warn', Boolean(d.buffer) && d.playing && (d.duration - d.position) / d.rate < 30);
      const pct = (d.rate - 1) * 100;
      setOnce(`p${id}`, `${pct.toFixed(1)}|${d.range}`, () => { $('.rb-jpct', box).textContent = `${pct >= 0 ? (pct > 0.05 ? '+' : '') : ''}${pct.toFixed(1)}%`; $('.rb-jrange', box).textContent = `±${d.range}`; });
      setOnce(`sz${id}`, st.size[id], (v) => { $('.rb-beats', box).textContent = beatLabel(v); });
      toggle($('.rb-sync', box), 'on', Boolean(d.synced));
      toggle($('.rb-master', box), 'on', A.refDeck === d);
      toggle($('.rb-q', box), 'on', Boolean(d.quant));
      const looping = Boolean(d.loop && d.loop.active);
      toggle($('.rb-reloop', box), 'on', looping);
      toggle($('.rb-auto', box), 'on', looping && d.loopBeats === st.size[id]);
      toggle($('[data-l="in"]', box), 'armed', d.loopIn !== null && d.loopIn !== undefined);
      toggle($('[data-a="cue"]', box), 'blink', !d.playing && Boolean(d.buffer) && Math.abs(d.position - d.mainCue) > 0.05);
      toggle($('[data-a="play"]', box), 'blink', !d.playing && Boolean(d.buffer));
      // mesures restantes jusqu'à la fin, en haut à droite de la forme d'onde zoomée
      const wv = $(`.rb-wv-${id.toLowerCase()} .rb-bars`);
      const bars = d.buffer && d.bpm ? `${((d.duration - d.position) / (240 / d.bpm)).toFixed(1)}Bars` : '';
      setOnce(`bar${id}`, bars, (v) => { wv.textContent = v; });
      drawJog($('.rb-jog canvas', box), d);
    }
  }

  /** Affichage du jog : anneau, part déjà jouée, repère qui tourne avec le morceau. */
  function drawJog(cv, d) {
    const r = cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)); const H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'); const cx = W / 2; const cy = H / 2; const R = Math.min(W, H) / 2 - 2 * dpr;
    const col = st.col[d.id] || (st.col[d.id] = getComputedStyle(d.el).getPropertyValue('--c').trim() || '#2aa0ff');
    g.clearRect(0, 0, W, H);
    // corps
    const grd = g.createRadialGradient(cx, cy - R * 0.3, R * 0.1, cx, cy, R);
    grd.addColorStop(0, '#2b2e33'); grd.addColorStop(1, '#111215');
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    // anneau de position (part jouée du morceau)
    const lw = Math.max(3, R * 0.075);
    g.lineWidth = lw; g.strokeStyle = '#26292e'; g.beginPath(); g.arc(cx, cy, R - lw, 0, Math.PI * 2); g.stroke();
    if (d.buffer) {
      const f = Math.max(0, Math.min(1, d.position / d.duration));
      g.strokeStyle = (d.duration - d.position) / d.rate < 30 && d.playing ? '#e5484d' : '#dfe3e8';
      g.beginPath(); g.arc(cx, cy, R - lw, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke();
      // repère qui tourne
      const a = -Math.PI / 2 + ((d.position / SPIN) % 1) * Math.PI * 2;
      g.strokeStyle = col; g.lineWidth = lw * 1.6; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy, R - lw, a - 0.09, a + 0.09); g.stroke(); g.lineCap = 'butt';
    }
    // halo quand le deck joue
    if (d.playing) { g.lineWidth = 1.5 * dpr; g.strokeStyle = col; g.globalAlpha = 0.7; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
  }

  window.fadarrRb = { mount, unmount };
}());
