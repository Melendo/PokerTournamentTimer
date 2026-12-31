/* Reloj del torneo: estado, controles, sonido y efectos. */
(function () {
  'use strict';

  const T = window.TournamentSchedule;
  const CFG = T.CONFIG;
  const STEPS = T.buildSchedule();
  const WARN_MS = CFG.warningSeconds * 1000;
  const STORAGE_KEY = 'ptt-2027-state-v1';
  const PREFS_KEY = 'ptt-2027-prefs-v1';
  const NEW_YEAR = new Date(CFG.year, 0, 1, 0, 0, 0).getTime();
  const RING = 2 * Math.PI * 80;

  const $ = function (id) { return document.getElementById(id); };
  const el = {
    body: document.body,
    clock: $('clock'), ny: $('ny'),
    phaseName: $('phaseName'), phaseDesc: $('phaseDesc'),
    statusText: $('statusText'),
    rebuyCard: $('rebuyCard'), rebuyText: $('rebuyText'), rebuyDesc: $('rebuyDesc'),
    nextBreak: $('nextBreak'), elapsed: $('elapsed'),
    levelLabel: $('levelLabel'), timer: $('timer'), timerSub: $('timerSub'),
    progress: $('progress'),
    blindsCard: document.querySelector('.blinds-card'),
    blindsLabel: $('blindsLabel'), sb: $('sb'), bb: $('bb'),
    nextLabel: $('nextLabel'), nextText: $('nextText'), nextAfter: $('nextAfter'),
    banner: $('banner'), timeline: $('timeline'),
    mainBtn: $('mainBtn'), pauseBtn: $('pauseBtn'), muteBtn: $('muteBtn'),
    toast: $('toast'),
    tableModal: $('tableModal'), tableBody: $('tableBody'), helpModal: $('helpModal'),
  };

  /* ------------------------------------------------------------------ */
  /* Estado persistente                                                  */
  /* ------------------------------------------------------------------ */
  // status: idle (sin empezar) | running | paused | ended (esperando avance)
  function freshState() {
    return { index: 0, status: 'idle', remainingMs: STEPS[0].durationMs, endAt: null, endedAt: null, warned: false };
  }
  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!s || typeof s.index !== 'number' || !STEPS[s.index]) return null;
      if (['idle', 'running', 'paused', 'ended'].indexOf(s.status) === -1) return null;
      if (s.status === 'running' && typeof s.endAt !== 'number') return null;
      return s;
    } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento */ }
  }
  function loadPrefs() {
    try { return Object.assign({ muted: false, voice: false }, JSON.parse(localStorage.getItem(PREFS_KEY))); }
    catch (e) { return { muted: false, voice: false }; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* noop */ }
  }

  let state = loadState() || freshState();
  const prefs = loadPrefs();

  function step() { return STEPS[state.index]; }
  function remaining(now) {
    return state.status === 'running' ? Math.max(0, state.endAt - now) : state.remainingMs;
  }

  /* ------------------------------------------------------------------ */
  /* Sonido (Web Audio, sin ficheros externos)                           */
  /* ------------------------------------------------------------------ */
  const Sound = {
    ctx: null,
    get: function () {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    // Campana: fundamental + parciales inarmónicos con caída exponencial
    bell: function (ctx, freq, when, dur, vol) {
      const out = ctx.createGain();
      out.gain.value = 1;
      out.connect(ctx.destination);
      [[1, 1], [2.0, .45], [2.76, .25], [5.4, .08]].forEach(function (p) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq * p[0];
        const d = dur / (1 + (p[0] - 1) * .6);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(vol * p[1], when + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, when + d);
        o.connect(g);
        g.connect(out);
        o.start(when);
        o.stop(when + d + 0.05);
      });
    },
    play: function (notes, force) {
      if (prefs.muted && !force) return;
      const ctx = this.get();
      if (!ctx) return;
      const t0 = ctx.currentTime + 0.05;
      const self = this;
      notes.forEach(function (n) { self.bell(ctx, n[0], t0 + n[1], n[2], n[3]); });
    },
    levelEnd: function () {
      const arp = [523.25, 659.25, 783.99, 1046.5];
      const notes = [];
      for (let r = 0; r < 3; r++) {
        arp.forEach(function (f, i) { notes.push([f, r * 1.7 + i * .17, 2.4, .3]); });
      }
      notes.push([1046.5, 5.3, 3.5, .32], [1318.5, 5.3, 3.5, .18]);
      this.play(notes);
    },
    breakEnd: function () {
      const notes = [];
      [0, 1.6].forEach(function (o) {
        notes.push([783.99, o, 2, .3], [659.25, o + .22, 2, .3], [523.25, o + .44, 2.6, .3]);
      });
      notes.push([392, 3.4, 3.5, .34], [784, 3.4, 3.5, .14]);
      this.play(notes);
    },
    warning: function () { this.play([[880, 0, 1.4, .22], [880, .4, 1.6, .22]]); },
    go: function () { this.play([[783.99, 0, 1.6, .22], [1046.5, .14, 2, .24]]); },
    test: function () { this.play([[659.25, 0, 1.6, .25], [783.99, .18, 1.6, .25], [1046.5, .36, 2.2, .25]], true); },
  };

  function speak(text) {
    if (!prefs.voice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-ES';
      u.rate = 0.95;
      setTimeout(function () { window.speechSynthesis.speak(u); }, 2200);
    } catch (e) { /* noop */ }
  }

  /* ------------------------------------------------------------------ */
  /* Acciones                                                            */
  /* ------------------------------------------------------------------ */
  function start() {
    const now = Date.now();
    state.status = 'running';
    state.endAt = now + state.remainingMs;
    state.endedAt = null;
    Sound.go();
    requestWakeLock();
    save();
    render();
  }

  function pause() {
    if (state.status !== 'running') return;
    state.remainingMs = Math.max(0, state.endAt - Date.now());
    state.status = 'paused';
    state.endAt = null;
    save();
    toast('⏸ Reloj en pausa');
    render();
  }

  function resume() {
    if (state.status !== 'paused') return;
    start();
    toast('▶ Reloj en marcha');
  }

  function togglePause() {
    if (state.status === 'running') pause();
    else if (state.status === 'paused') resume();
    else if (state.status === 'idle') start();
    else toast('El nivel ha terminado · pulsa ESPACIO para avanzar');
  }

  function goTo(index, autoRun) {
    if (index < 0 || index >= STEPS.length) return false;
    state.index = index;
    state.remainingMs = STEPS[index].durationMs;
    state.warned = false;
    state.endedAt = null;
    if (autoRun) {
      state.status = 'running';
      state.endAt = Date.now() + state.remainingMs;
    } else {
      state.status = state.status === 'idle' ? 'idle' : 'paused';
      state.endAt = null;
    }
    flashBlinds();
    save();
    render();
    return true;
  }

  function advance() {
    if (state.index >= STEPS.length - 1) { toast('No hay más niveles definidos'); return; }
    goTo(state.index + 1, true);
    Sound.go();
    requestWakeLock();
    const s = step();
    toast(s.type === 'break' ? '☕ ' + s.title + ' · ' + (s.durationMs / 60000) + ' min' : '♠ ' + s.title + ' · ' + T.formatChips(s.sb) + ' / ' + T.formatChips(s.bb));
  }

  function primary() {
    switch (state.status) {
      case 'idle': start(); toast('♠ ¡Que empiece el torneo! Suerte a todos'); break;
      case 'ended': advance(); break;
      case 'paused': resume(); break;
      case 'running': toast('El nivel sigue en curso · usa → para saltarlo'); break;
    }
  }

  function skip(dir) {
    const wasRunning = state.status === 'running' || state.status === 'ended';
    if (goTo(state.index + dir, wasRunning)) {
      toast((dir > 0 ? '⏭ ' : '⏮ ') + label(step()));
    }
  }

  function adjust(deltaMs) {
    const now = Date.now();
    const dur = step().durationMs;
    if (state.status === 'running') {
      state.endAt = Math.max(now + 1000, state.endAt + deltaMs);
    } else if (state.status === 'ended') {
      if (deltaMs <= 0) return;
      state.status = 'paused';
      state.remainingMs = deltaMs;
      state.endedAt = null;
    } else {
      state.remainingMs = Math.max(1000, state.remainingMs + deltaMs);
    }
    if (remaining(now) > WARN_MS) state.warned = false;
    if (state.status === 'running' && state.endAt - now > dur * 3) state.endAt = now + dur * 3;
    if (state.status !== 'running' && state.remainingMs > dur * 3) state.remainingMs = dur * 3;
    save();
    toast((deltaMs > 0 ? '+' : '−') + Math.abs(deltaMs / 60000) + ' min');
    render();
  }

  function restartStep() {
    goTo(state.index, false);
    toast('↺ ' + label(step()) + ' reiniciado');
  }

  function resetAll() {
    if (!window.confirm('¿Reiniciar el torneo completo desde el Nivel 1?')) return;
    state = freshState();
    save();
    buildTimeline();
    render();
    toast('Torneo reiniciado');
  }

  function onStepEnded() {
    const s = step();
    const nxt = STEPS[s.index + 1];
    if (s.type === 'break') Sound.breakEnd(); else Sound.levelEnd();
    if (s.type === 'level') {
      speak('Fin del ' + s.title.toLowerCase() + '. Terminad la mano en curso.' +
        (nxt && nxt.type === 'level' ? ' Próximas ciegas: ' + nxt.sb + ' y ' + nxt.bb + '.' : nxt ? ' Después, ' + nxt.title.toLowerCase() + '.' : ''));
    } else {
      speak('Fin del descanso. Ocupad vuestros asientos.');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  function setHTML(node, html) { if (node._html !== html) { node.innerHTML = html; node._html = html; } }
  function blinds(s) { return T.formatChips(s.sb) + ' / ' + T.formatChips(s.bb); }
  function label(s) { return s.type === 'break' ? s.title : s.title + ' · ' + blinds(s); }

  let lastIndex = -1;

  function render() {
    const now = Date.now();
    const s = step();
    const rem = remaining(now);
    const kind = s.type === 'break' ? (s.variant === 'colorup' ? 'colorup' : 'break') : 'level';

    if (el.body.dataset.kind !== kind) el.body.dataset.kind = kind;
    if (el.body.dataset.phase !== String(s.phase)) el.body.dataset.phase = String(s.phase);
    if (el.body.dataset.status !== state.status) el.body.dataset.status = state.status;
    el.body.classList.toggle('warning', state.status === 'running' && rem <= WARN_MS);

    // Centro
    setText(el.levelLabel, s.type === 'break' ? (s.variant === 'colorup' ? 'Color Up' : 'Descanso') : s.title);
    const clockText = T.formatClock(rem);
    setText(el.timer, clockText);
    el.timer.classList.toggle('long', clockText.length > 5);
    const frac = s.durationMs ? Math.min(1, Math.max(0, 1 - rem / s.durationMs)) : 1;
    el.progress.style.strokeDashoffset = String(RING * (1 - frac));

    let sub;
    if (state.status === 'ended') sub = 'Tiempo · +' + T.formatClock(now - (state.endedAt || now));
    else if (state.status === 'idle') sub = 'Listo para empezar';
    else if (state.status === 'paused') sub = 'Reloj detenido';
    else if (s.type === 'break') sub = s.variant === 'colorup' ? 'Cambio de fichas' : 'Refills · ' + (s.durationMs / 60000) + ' min';
    else sub = s.phase === 1 ? 'Fase I · Recompras' : 'Fase II · Freezeout';
    setText(el.timerSub, sub);

    // Ciegas
    const nl = s.type === 'level' ? s : T.nextLevel(STEPS, s.index);
    setText(el.blindsLabel, s.type === 'level' ? 'Ciegas' : 'Ciegas al reanudar');
    setText(el.sb, nl ? T.formatChips(nl.sb) : '—');
    setText(el.bb, nl ? T.formatChips(nl.bb) : '—');

    // Siguiente
    const nextStep = STEPS[s.index + 1];
    if (!nextStep) {
      setText(el.nextLabel, 'Siguiente');
      setText(el.nextText, '—');
      setText(el.nextAfter, '');
    } else if (nextStep.type === 'break') {
      setText(el.nextLabel, 'Después');
      setText(el.nextText, nextStep.title + ' · ' + nextStep.durationMs / 60000 + ' min');
      const after = T.nextLevel(STEPS, nextStep.index);
      setText(el.nextAfter, nextStep.variant === 'colorup' ? 'Fin de recompras · Fase II: ' + (after ? blinds(after) : '') : 'Refills · luego ' + (after ? after.title + ' · ' + blinds(after) : ''));
    } else if (s.type === 'break') {
      setText(el.nextLabel, 'Al reanudar');
      setText(el.nextText, nextStep.title + ' · ' + blinds(nextStep));
      setText(el.nextAfter, nextStep.status);
    } else {
      setText(el.nextLabel, 'Siguiente nivel');
      setText(el.nextText, nextStep.title + ' · ' + blinds(nextStep));
      setText(el.nextAfter, nextStep.status !== s.status ? nextStep.status : '');
    }

    // Panel izquierdo
    if (s.phase === 1) {
      setText(el.phaseName, 'Fase I');
      setText(el.phaseDesc, 'Acumulación y recompras');
    } else {
      setText(el.phaseName, 'Fase II');
      setText(el.phaseDesc, 'Freezeout · Eliminación directa');
    }
    setText(el.statusText, s.status);
    el.rebuyCard.classList.toggle('closed', !s.rebuys);
    if (s.rebuys) {
      setText(el.rebuyText, s.level >= 7 || (s.type === 'break' && s.afterLevel >= 6) ? 'Últimas recompras' : 'Abiertas');
      setText(el.rebuyDesc, CFG.rebuy.price + ' · ' + T.formatChips(CFG.rebuy.stack) + ' pts + Bounty · sólo con 0 fichas');
    } else {
      setText(el.rebuyText, 'Cerradas');
      setText(el.rebuyDesc, 'Toda eliminación es definitiva');
    }
    const tb = T.timeToNextBreak(STEPS, s.index, rem);
    setText(el.nextBreak, tb === null ? 'Sin descansos' : tb === 0 ? 'En curso' : T.formatClock(tb));
    const el2 = T.elapsedTournament(STEPS, s.index, rem);
    const total = Math.floor(el2 / 1000);
    setText(el.elapsed, Math.floor(total / 3600) + ':' + String(Math.floor(total / 60) % 60).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0'));

    // Banner
    let banner = '';
    if (state.status === 'idle') {
      banner = 'Pulsa <kbd>Espacio</kbd> para comenzar el torneo';
    } else if (state.status === 'paused') {
      banner = 'Reloj en pausa · <kbd>P</kbd> o <kbd>Espacio</kbd> para continuar';
    } else if (state.status === 'ended') {
      if (!nextStep) banner = 'Fin del último nivel definido';
      else if (s.type === 'break') banner = '¡Fin del descanso! Ocupad vuestros asientos · <kbd>Espacio</kbd> → ' + label(nextStep);
      else banner = '¡Fin del ' + s.title + '! Terminad la mano en curso · <kbd>Espacio</kbd> → ' + label(nextStep);
    } else if (rem <= WARN_MS && s.type === 'level') {
      banner = 'Último minuto del ' + s.title;
    }
    setHTML(el.banner, banner);

    // Botones
    const mainLabel = { idle: '▶ Empezar', running: '● En juego', paused: '▶ Reanudar', ended: '⏭ Avanzar' }[state.status];
    setText(el.mainBtn, mainLabel);
    setText(el.pauseBtn, state.status === 'paused' ? '▶' : '⏸');
    setText(el.muteBtn, prefs.muted ? '🔕' : '🔔');
    el.muteBtn.classList.toggle('off', prefs.muted);

    // Timeline y título
    if (lastIndex !== state.index) { updateTimeline(); lastIndex = state.index; }
    const title = (state.status === 'ended' ? '⏰ ' : state.status === 'paused' ? '⏸ ' : '') + clockText + ' · ' + label(s);
    if (document.title !== title) document.title = title;
  }

  function flashBlinds() {
    el.blindsCard.classList.remove('flash');
    void el.blindsCard.offsetWidth;
    el.blindsCard.classList.add('flash');
  }

  /* Timeline inferior: ventana de pasos alrededor del actual */
  function buildTimeline() { lastIndex = -1; }
  function updateTimeline() {
    const from = Math.max(0, state.index - 3);
    const to = Math.min(STEPS.length, from + 12);
    const frag = document.createDocumentFragment();
    for (let i = from; i < to; i++) {
      const s = STEPS[i];
      const li = document.createElement('li');
      li.textContent = s.type === 'break' ? (s.variant === 'colorup' ? '◆ Color Up' : '☕ ' + s.durationMs / 60000 + '′') : 'N' + s.level + ' · ' + blinds(s);
      if (s.type === 'break') li.classList.add(s.variant === 'colorup' ? 'colorup' : 'break');
      if (i < state.index) li.classList.add('done');
      if (i === state.index) li.classList.add('current');
      frag.appendChild(li);
    }
    el.timeline.replaceChildren(frag);
    if (!el.tableModal.hidden) buildTable();
  }

  function buildTable() {
    const rows = STEPS.map(function (s, i) {
      const cls = [s.type === 'break' ? (s.variant === 'colorup' ? 'colorup' : 'break') : '', i === state.index ? 'current' : '', i < state.index ? 'done' : ''].join(' ');
      const name = s.type === 'break' ? (s.variant === 'colorup' ? '◆ Color Up' : '☕ Descanso') : s.title;
      return '<tr class="' + cls + '"><td>' + name + '</td><td>' + (s.type === 'level' ? blinds(s) : '—') +
        '</td><td>' + s.durationMs / 60000 + ' min</td><td>' + s.status + '</td></tr>';
    });
    el.tableBody.innerHTML = rows.join('');
    const cur = el.tableBody.querySelector('tr.current');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }

  /* ------------------------------------------------------------------ */
  /* Reloj real y cuenta atrás de Año Nuevo                              */
  /* ------------------------------------------------------------------ */
  let newYearFired = false;
  function renderClock(now) {
    const d = new Date(now);
    setText(el.clock, String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
    const diff = NEW_YEAR - now;
    if (diff > 0) {
      setHTML(el.ny, diff <= 24 * 3600 * 1000 ? 'Faltan <b>' + T.formatClock(diff) + '</b> para ' + CFG.year : '');
    } else {
      setHTML(el.ny, '✦ ¡Feliz ' + CFG.year + '! ✦');
      if (!newYearFired && diff > -15 * 60 * 1000) {
        newYearFired = true;
        Fireworks.start(45);
        toast('🥂 ¡Feliz ' + CFG.year + '!');
        Sound.play([[523.25, 0, 2, .25], [659.25, .2, 2, .25], [783.99, .4, 2, .25], [1046.5, .6, 3, .3]]);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Fuegos artificiales (canvas)                                        */
  /* ------------------------------------------------------------------ */
  const Fireworks = (function () {
    const canvas = $('fx');
    const ctx = canvas.getContext('2d');
    const colors = ['#f6e3a1', '#d4af37', '#ffffff', '#ff5a6e', '#9cc3ff', '#ffd36b'];
    let parts = [];
    let until = 0;
    let running = false;
    let lastLaunch = 0;

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = innerWidth * dpr;
      canvas.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function burst(x, y) {
      const color = colors[Math.floor(Math.random() * colors.length)];
      const n = 70 + Math.floor(Math.random() * 50);
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n;
        const v = 2 + Math.random() * 3.5;
        parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: .008 + Math.random() * .012, color: Math.random() < .2 ? '#fff' : color });
      }
    }
    function loop(t) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,.22)';
      ctx.fillRect(0, 0, innerWidth, innerHeight);
      ctx.globalCompositeOperation = 'lighter';
      if (t < until && t - lastLaunch > 380 + Math.random() * 500) {
        lastLaunch = t;
        burst(innerWidth * (.15 + Math.random() * .7), innerHeight * (.12 + Math.random() * .4));
      }
      parts = parts.filter(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += .045; p.vx *= .985; p.vy *= .985; p.life -= p.decay;
        if (p.life <= 0) return false;
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        return true;
      });
      ctx.globalAlpha = 1;
      if (t < until || parts.length) requestAnimationFrame(loop);
      else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    addEventListener('resize', resize);
    resize();
    return {
      start: function (seconds) {
        until = performance.now() + seconds * 1000;
        if (!running) { running = true; requestAnimationFrame(loop); }
      },
    };
  })();

  /* ------------------------------------------------------------------ */
  /* Utilidades UI                                                       */
  /* ------------------------------------------------------------------ */
  let toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  function toggleFullscreen() {
    const d = document;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      const r = d.documentElement;
      (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
    } else {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    }
  }
  function onFsChange() {
    el.body.classList.toggle('fs', !!(document.fullscreenElement || document.webkitFullscreenElement));
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  let mouseTimer = null;
  document.addEventListener('mousemove', function () {
    el.body.classList.add('mouse-active');
    clearTimeout(mouseTimer);
    mouseTimer = setTimeout(function () { el.body.classList.remove('mouse-active'); }, 2500);
  });

  // Evitar que la pantalla se apague durante el torneo
  let wakeLock = null;
  function requestWakeLock() {
    if (!('wakeLock' in navigator) || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l;
      l.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { /* no soportado / sin permiso */ });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.status !== 'idle') requestWakeLock();
    render();
  });

  function toggleModal(modal, onOpen) {
    const open = modal.hidden;
    closeModals();
    if (open) { modal.hidden = false; if (onOpen) onOpen(); }
  }
  function closeModals() { el.tableModal.hidden = true; el.helpModal.hidden = true; }
  function anyModalOpen() { return !el.tableModal.hidden || !el.helpModal.hidden; }
  document.querySelectorAll('.modal').forEach(function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.hasAttribute('data-close')) closeModals();
    });
  });

  function toggleMute() {
    prefs.muted = !prefs.muted;
    savePrefs();
    toast(prefs.muted ? '🔕 Sonido desactivado' : '🔔 Sonido activado');
    if (!prefs.muted) Sound.test();
    render();
  }
  function toggleVoice() {
    prefs.voice = !prefs.voice;
    savePrefs();
    toast(prefs.voice ? '🗣 Anuncio por voz activado' : 'Anuncio por voz desactivado');
  }

  /* ------------------------------------------------------------------ */
  /* Entrada: teclado y botones                                          */
  /* ------------------------------------------------------------------ */
  const ACTIONS = {
    main: primary,
    pause: togglePause,
    prev: function () { skip(-1); },
    next: function () { skip(1); },
    plus: function () { adjust(60000); },
    minus: function () { adjust(-60000); },
    table: function () { toggleModal(el.tableModal, buildTable); },
    help: function () { toggleModal(el.helpModal); },
    mute: toggleMute,
    fullscreen: toggleFullscreen,
  };

  el.mainBtn.parentElement.addEventListener('click', function (e) {
    const b = e.target.closest('button[data-action]');
    if (!b) return;
    Sound.get(); // desbloquea el audio con el gesto del usuario
    ACTIONS[b.dataset.action]();
    b.blur();
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    Sound.get();
    const k = e.key;
    if (k === 'Escape') { closeModals(); return; }
    if (anyModalOpen() && k !== 't' && k !== 'T' && k !== 'h' && k !== 'H' && k !== '?') return;

    let handled = true;
    switch (k) {
      case ' ': case 'Spacebar': if (!e.repeat) primary(); break;
      case 'p': case 'P': case 'Enter': if (!e.repeat) togglePause(); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'm': case 'M': toggleMute(); break;
      case 's': case 'S': Sound.test(); toast('🔔 Prueba de sonido'); break;
      case 'v': case 'V': toggleVoice(); break;
      case 'ArrowRight': case 'n': case 'N': skip(1); break;
      case 'ArrowLeft': case 'b': case 'B': skip(-1); break;
      case '+': case '=': case 'ArrowUp': adjust(60000); break;
      case '-': case '_': case 'ArrowDown': adjust(-60000); break;
      case 'r': restartStep(); break;
      case 'R': resetAll(); break;
      case 't': case 'T': ACTIONS.table(); break;
      case 'h': case 'H': case '?': ACTIONS.help(); break;
      case 'c': case 'C': Fireworks.start(12); toast('🏆 ¡Enhorabuena, campeón!'); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  /* ------------------------------------------------------------------ */
  /* Bucle principal                                                     */
  /* ------------------------------------------------------------------ */
  function tick() {
    const now = Date.now();
    if (state.status === 'running') {
      const rem = state.endAt - now;
      const s = step();
      if (!state.warned && rem <= WARN_MS && rem > 0 && s.durationMs > WARN_MS * 2) {
        state.warned = true;
        if (s.type === 'level') Sound.warning();
        save();
      }
      if (rem <= 0) {
        state.endedAt = state.endAt;
        state.status = 'ended';
        state.remainingMs = 0;
        state.endAt = null;
        save();
        onStepEnded();
      }
    }
    render();
    renderClock(now);
  }

  // Sincroniza entre pestañas (p. ej. pantalla + portátil del director)
  addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY) { const s = loadState(); if (s) { state = s; render(); } }
  });

  renderClock(Date.now());
  render();
  setInterval(tick, 200);
})();
