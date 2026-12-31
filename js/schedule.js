/*
 * Estructura del torneo (configuración + lógica pura, sin DOM).
 * Funciona como script clásico en el navegador (window.TournamentSchedule)
 * y como módulo CommonJS en Node para los tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TournamentSchedule = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MIN = 60 * 1000;

  const CONFIG = {
    title: "Torneo Texas Hold'em",
    subtitle: 'Bounty Fijo',
    edition: 'III Edición',
    year: 2027,
    levelMinutes: 20,
    breakMinutes: 10,
    colorUpMinutes: 10,
    warningSeconds: 60,
    rebuy: { price: '20 €', stack: 10000 },
    // Fase I: [SB, BB, estado]
    phase1: [
      [50, 100, 'Registro Abierto'],
      [100, 200, 'Registro Abierto'],
      [200, 400, 'Registro Abierto'],
      [300, 600, 'Registro Abierto'],
      [400, 800, 'Registro Abierto'],
      [500, 1000, 'Registro Abierto'],
      [600, 1200, 'Últimas Recompras'],
      [800, 1600, 'Últimas Recompras'],
      [1000, 2000, 'Cierre de Caja'],
    ],
    // Pausa técnica (refills) tras los niveles pares de la Fase I
    breakAfterLevels: [2, 4, 6, 8],
    // Fase II: las ciegas se duplican cada nivel
    freezeout: { startSb: 2000, startBb: 4000, levels: 15 },
  };

  function buildSchedule(cfg) {
    cfg = cfg || CONFIG;
    const steps = [];
    let levelNo = 0;

    cfg.phase1.forEach(function (row, i) {
      levelNo = i + 1;
      steps.push({
        type: 'level',
        level: levelNo,
        sb: row[0],
        bb: row[1],
        phase: 1,
        status: row[2],
        rebuys: true,
        durationMs: cfg.levelMinutes * MIN,
        title: 'Nivel ' + levelNo,
      });
      if (cfg.breakAfterLevels.indexOf(levelNo) !== -1) {
        steps.push({
          type: 'break',
          variant: 'refill',
          phase: 1,
          rebuys: true,
          afterLevel: levelNo,
          durationMs: cfg.breakMinutes * MIN,
          title: 'Descanso',
          status: 'Pausa técnica · Refills',
        });
      }
    });

    steps.push({
      type: 'break',
      variant: 'colorup',
      phase: 2,
      rebuys: false,
      afterLevel: levelNo,
      durationMs: cfg.colorUpMinutes * MIN,
      title: 'Color Up',
      status: 'Retirada de fichas de 50 y 100 · Cierre de recompras',
    });

    let sb = cfg.freezeout.startSb;
    let bb = cfg.freezeout.startBb;
    for (let k = 0; k < cfg.freezeout.levels; k++) {
      levelNo++;
      steps.push({
        type: 'level',
        level: levelNo,
        sb: sb,
        bb: bb,
        phase: 2,
        status: 'Freezeout · Eliminación directa',
        rebuys: false,
        durationMs: cfg.levelMinutes * MIN,
        title: 'Nivel ' + levelNo,
      });
      sb *= 2;
      bb *= 2;
    }

    steps.forEach(function (s, i) { s.index = i; });
    return steps;
  }

  /** Primer nivel de juego posterior a `index` (o null). */
  function nextLevel(steps, index) {
    for (let j = index + 1; j < steps.length; j++) {
      if (steps[j].type === 'level') return steps[j];
    }
    return null;
  }

  /** ms hasta el próximo descanso (0 si ya estamos en uno, null si no hay más). */
  function timeToNextBreak(steps, index, remainingMs) {
    if (steps[index].type === 'break') return 0;
    let t = remainingMs;
    for (let j = index + 1; j < steps.length; j++) {
      if (steps[j].type === 'break') return t;
      t += steps[j].durationMs;
    }
    return null;
  }

  /** Tiempo de juego acumulado (sin contar pausas ni prórrogas de mano). */
  function elapsedTournament(steps, index, remainingMs) {
    let t = 0;
    for (let j = 0; j < index; j++) t += steps[j].durationMs;
    return t + (steps[index].durationMs - remainingMs);
  }

  /** 1000 -> "1.000" (formato español, también para 4 cifras). */
  function formatChips(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /** ms -> "mm:ss" o "h:mm:ss". Redondea hacia arriba (un reloj nunca muestra 00:00 antes de tiempo). */
  function formatClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = function (v) { return String(v).padStart(2, '0'); };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }

  return {
    CONFIG: CONFIG,
    MIN: MIN,
    buildSchedule: buildSchedule,
    nextLevel: nextLevel,
    timeToNextBreak: timeToNextBreak,
    elapsedTournament: elapsedTournament,
    formatChips: formatChips,
    formatClock: formatClock,
  };
});
