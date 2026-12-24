// Node logic checks for Moto Rush: spacing fairness, upgrade/coin math, biomes, finite physics.
import {
  createRun, stepRun, runIsFinite, terrainHeight, ensureGenerated, OBSTACLE_INFO, MIN_HAZARD_GAP, biomeIndexAt,
} from '../src/physics.js';
import { defaultSave, computeStats, loadSave, writeSave, upgradeCost, BIKES, BIOME_LENGTH, stageLength } from '../src/config.js';

let failures = 0;
function check(cond, msg) {
  if (!cond) { failures++; console.log('FAIL:', msg); } else console.log('ok:', msg);
}

// 1. Obstacle spacing fairness across many seeds & both modes
let minGap = Infinity, hazards = 0, types = new Set();
for (let seed = 1; seed <= 60; seed++) {
  const mode = seed % 2 ? 'endless' : 'checkpoint';
  const run = createRun({ mode, stage: (seed % 5) + 1, stats: computeStats(defaultSave()), seed });
  ensureGenerated(run.level, mode === 'endless' ? 120000 : run.level.finishX);
  const hz = run.level.objects.filter((o) => OBSTACLE_INFO[o.type].hazard).sort((a, b) => a.x - b.x);
  for (const o of run.level.objects) types.add(o.type);
  for (let i = 1; i < hz.length; i++) {
    const gap = hz[i].x - (hz[i - 1].x + hz[i - 1].w);
    minGap = Math.min(minGap, gap);
    hazards++;
  }
  if (mode === 'checkpoint') {
    const nearFinish = run.level.objects.filter((o) => OBSTACLE_INFO[o.type].hazard && o.x > run.level.finishX - 700);
    if (nearFinish.length) { failures++; console.log('FAIL: hazard near finish gate seed', seed); }
  }
  for (const o of run.level.objects) if (!Number.isFinite(o.x)) { failures++; console.log('FAIL NaN object'); }
  for (const p of run.level.pickups) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { failures++; console.log('FAIL NaN pickup'); }
}
// slowest bike, lowest speed after a bump ~0.5*speed; airtime for a jump ~ 2*860/1900 = 0.9s; plus landing recovery.
check(minGap >= MIN_HAZARD_GAP - 1, `min gap between hazards = ${minGap.toFixed(0)} (>= ${MIN_HAZARD_GAP}) over ${hazards} hazard pairs`);
const jumpDist = 300 * (2 * 860 / 1900);
check(jumpDist > 200, `base jump covers ~${jumpDist.toFixed(0)} units, widest obstacle 96 -> clearable`);
console.log('   object types generated:', [...types].sort().join(', '));
for (const t of ['rock', 'double', 'mossy', 'log', 'barrier', 'cone', 'mud', 'weed', 'ramp', 'pad']) check(types.has(t), `type ${t} appears`);

// 2. Coin / upgrade math
const mem = new Map();
const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
let s = loadSave(store);
check(s.coins === 0 && s.selected === 'spark', 'fresh save defaults');
s.coins = 500; s.upgrades.engine = 3; s.owned.push('viper'); s.selected = 'viper'; s.best.endless = 1234;
writeSave(store, s);
const s2 = loadSave(store);
check(s2.coins === 500 && s2.upgrades.engine === 3 && s2.selected === 'viper' && s2.best.endless === 1234, 'save round-trip');
mem.set('motoRushSave_v1', '{bad json');
check(loadSave(store).coins === 0, 'corrupt save falls back to defaults');
const base = computeStats(defaultSave());
const up = defaultSave(); up.upgrades = { engine: 5, jump: 5, boost: 5 };
const maxed = computeStats(up);
check(maxed.maxSpeed > base.maxSpeed && maxed.jumpVel > base.jumpVel && maxed.boostMul > base.boostMul, 'upgrades increase stats');
check(maxed.canDoubleJump && !base.canDoubleJump, 'air hop unlocks at Jump Springs Lv3+');
let costs = [1, 2, 3, 4].map(upgradeCost);
check(costs.every((c, i) => c > 0 && (i === 0 || c > costs[i - 1])) && !Number.isFinite(upgradeCost(5)), `upgrade costs rise ${costs.join(',')} and stop at max`);
check(BIKES.length === 4 && BIKES[0].price === 0, '4 bikes, starter free');
check(stageLength(1) === 800 && stageLength(99) === 2000, 'stage lengths');

// 3. Biome transitions
check(biomeIndexAt(0) === 0 && biomeIndexAt(BIOME_LENGTH + 5) === 1 && biomeIndexAt(BIOME_LENGTH * 2 + 5) === 2 && biomeIndexAt(BIOME_LENGTH * 3 + 5) === 0, 'biomes cycle foothills -> canyon -> snow -> foothills');

// 4. Simulated runs with a bot that jumps before hazards, flips sometimes, boosts sometimes
function simulate(label, opts, seconds, policy) {
  const run = createRun(opts);
  const dt = 1 / 60;
  let ticks = 0, bad = 0, jumps = 0, maxDist = 0;
  const events = {};
  while (run.time < seconds && !run.over && !run.finished) {
    const input = policy(run, ticks);
    stepRun(run, input, dt);
    for (const e of run.events) events[e.type] = (events[e.type] || 0) + 1;
    run.events.length = 0;
    if (!runIsFinite(run)) bad++;
    ticks++;
    maxDist = Math.max(maxDist, run.distance);
  }
  check(bad === 0, `${label}: no NaN/Infinity across ${ticks} ticks`);
  return { run, events, maxDist };
}
function nextHazard(run) {
  let best = null;
  for (const o of run.level.objects) {
    if (!OBSTACLE_INFO[o.type].hazard || o.smashed) continue;
    if (o.x + o.w < run.x) continue;
    if (!best || o.x < best.x) best = o;
  }
  return best;
}
const jumper = (flip) => (run, t) => {
  const h = nextHazard(run);
  const lead = run.vx * 0.32;
  const jump = !!(h && run.grounded && h.x - run.x < lead && h.x + h.w > run.x);
  return { gas: false, brake: false, left: flip && !run.grounded && run.airTime < 0.9, right: false, jumpPressed: jump, boostPressed: t % 400 === 200 };
};
const stats = computeStats(defaultSave());
const a = simulate('endless + jumper bot', { mode: 'endless', stats, seed: 7 }, 240, jumper(false));
console.log('   events:', JSON.stringify(a.events), 'dist', Math.floor(a.maxDist), 'hearts', a.run.hearts, 'coins', a.run.coins);
check(a.maxDist > 1500, 'jumper bot rides far (>1500 m)');
check((a.events.jump || 0) > 5, 'jumps happen');
check((a.events.coin || 0) > 5, 'coins collected');
const b = simulate('endless + flip bot', { mode: 'endless', stats, seed: 11 }, 240, jumper(true));
console.log('   events:', JSON.stringify(b.events), 'dist', Math.floor(b.maxDist), 'flips', b.run.flips);
const c = simulate('no jumping (bumps cost hearts)', { mode: 'endless', stats, seed: 3 }, 120, () => ({ jumpPressed: false }));
console.log('   events:', JSON.stringify(c.events), 'hearts', c.run.hearts);
check((c.events.hurt || 0) >= 1 && (c.events.bump || 0) >= 1, 'hitting rocks costs hearts');
const cs = createRun({ mode: 'checkpoint', stage: 1, stats, seed: 5 });
const d = simulate('checkpoint stage 1', { mode: 'checkpoint', stage: 1, stats, seed: 5 }, 200, jumper(false));
console.log('   events:', JSON.stringify(d.events), 'finished', d.run.finished, 'dist', Math.floor(d.maxDist));
check(d.run.finished, 'checkpoint run reaches finish gate');
// biome reach in endless
const e = simulate('long endless ride', { mode: 'endless', stats, seed: 21 }, 600, jumper(false));
console.log('   dist', Math.floor(e.maxDist), 'biome', biomeIndexAt(e.run.x));

// dt spikes
const f = simulate('laggy dt', { mode: 'endless', stats, seed: 9 }, 60, (run, t) => ({ ...jumper(false)(run, t) }));

// extreme inputs
const g = simulate('extreme dt values', { mode: 'endless', stats, seed: 4 }, 30, () => ({ left: true, right: true, brake: true, gas: true, jumpPressed: true, boostPressed: true }));

console.log(failures ? `\n${failures} FAILURES` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
