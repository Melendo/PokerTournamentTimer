'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/schedule.js');

const steps = T.buildSchedule();
const levels = steps.filter((s) => s.type === 'level');
const phase1 = levels.filter((s) => s.phase === 1);

test('Fase I: 9 niveles de 20 min = 180 minutos', () => {
  assert.equal(phase1.length, 9);
  const total = phase1.reduce((a, s) => a + s.durationMs, 0);
  assert.equal(total, 180 * T.MIN);
});

test('Ciegas de la Fase I según reglamento', () => {
  assert.deepEqual(
    phase1.map((s) => [s.sb, s.bb]),
    [[50, 100], [100, 200], [200, 400], [300, 600], [400, 800], [500, 1000], [600, 1200], [800, 1600], [1000, 2000]],
  );
  assert.equal(phase1[6].status, 'Últimas Recompras');
  assert.equal(phase1[8].status, 'Cierre de Caja');
});

test('Descanso de 10 min tras cada nivel par de la Fase I', () => {
  const refills = steps.filter((s) => s.variant === 'refill');
  assert.deepEqual(refills.map((s) => s.afterLevel), [2, 4, 6, 8]);
  refills.forEach((b) => {
    assert.equal(b.durationMs, 10 * T.MIN);
    assert.equal(steps[b.index - 1].level, b.afterLevel);
  });
});

test('Tras el Nivel 9: color up y Freezeout con ciegas dobles', () => {
  const cu = steps.find((s) => s.variant === 'colorup');
  assert.equal(steps[cu.index - 1].level, 9);
  assert.equal(cu.rebuys, false);
  const p2 = levels.filter((s) => s.phase === 2);
  assert.deepEqual([p2[0].sb, p2[0].bb], [2000, 4000]);
  assert.deepEqual([p2[1].sb, p2[1].bb], [4000, 8000]);
  for (let i = 1; i < p2.length; i++) {
    assert.equal(p2[i].bb, p2[i - 1].bb * 2);
    assert.equal(p2[i].durationMs, 20 * T.MIN);
    assert.equal(p2[i].rebuys, false);
  }
});

test('Utilidades de tiempo y formato', () => {
  assert.equal(T.formatChips(1000), '1.000');
  assert.equal(T.formatChips(128000), '128.000');
  assert.equal(T.formatClock(20 * T.MIN), '20:00');
  assert.equal(T.formatClock(59001), '01:00');
  assert.equal(T.formatClock(3725000), '1:02:05');
  assert.equal(T.timeToNextBreak(steps, 0, 20 * T.MIN), 40 * T.MIN);
  assert.equal(T.timeToNextBreak(steps, 2, 0), 0);
  assert.equal(T.nextLevel(steps, 2).level, 3);
  assert.equal(T.elapsedTournament(steps, 1, 5 * T.MIN), 35 * T.MIN);
});
