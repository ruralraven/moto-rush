// Moto Rush — terrain, level generation and bike physics (no DOM).
import { PHYS, PX_PER_METER, BIOMES, BIOME_LENGTH, BIOME_BLEND, REWARDS, stageLength } from './config.js';

export const WHEEL_R = 17;
export const WHEEL_BASE = 58;
export const RIDER_TOP = 78; // height of helmet above ground contact

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Terrain ----------
export function terrainHeight(x) {
  if (x < 900) {
    // flat, gentle start area
    const t = Math.max(0, x - 500) / 400;
    return 120 + (Math.sin(x * 0.0031) * 34 + Math.sin(x * 0.0073 + 1.2) * 16) * t * t;
  }
  return 120
    + Math.sin(x * 0.0031) * 34
    + Math.sin(x * 0.0073 + 1.2) * 16
    + Math.sin(x * 0.0013 + 0.4) * 26
    + Math.sin(x * 0.017 + 2.1) * 4;
}

export function terrainSlope(x) {
  const e = 2;
  return (terrainHeight(x + e) - terrainHeight(x - e)) / (2 * e);
}

export function terrainAngle(x) {
  return Math.atan(terrainSlope(x));
}

// ---------- Biomes ----------
export function biomeAt(x) {
  const n = BIOMES.length;
  const pos = Math.max(0, x) / BIOME_LENGTH;
  const idx = Math.floor(pos) % n;
  const next = (idx + 1) % n;
  const into = Math.max(0, x) - Math.floor(pos) * BIOME_LENGTH;
  const startBlend = BIOME_LENGTH - BIOME_BLEND;
  const t = into > startBlend ? (into - startBlend) / BIOME_BLEND : 0;
  return { index: idx, next, t: Math.min(1, t), biome: BIOMES[t > 0.5 ? next : idx] };
}

export function biomeIndexAt(x) {
  return Math.floor(Math.max(0, x) / BIOME_LENGTH) % BIOMES.length;
}

// ---------- Level generation ----------
export const OBSTACLE_INFO = {
  rock:    { w: 40, h: 34, smashable: true,  hazard: true },
  double:  { w: 84, h: 38, smashable: true,  hazard: true },
  mossy:   { w: 56, h: 48, smashable: true,  hazard: true },
  log:     { w: 96, h: 28, smashable: true,  hazard: true },
  barrier: { w: 64, h: 42, smashable: true,  hazard: true },
  cone:    { w: 26, h: 34, smashable: true,  hazard: true },
  mud:     { w: 130, h: 6, smashable: false, hazard: false },
  weed:    { w: 40, h: 40, smashable: true,  hazard: true },
  ramp:    { w: 120, h: 50, smashable: false, hazard: false },
  pad:     { w: 92, h: 8,  smashable: false, hazard: false },
};

export const MIN_HAZARD_GAP = 560;

function pickType(rng, biome, dist) {
  const r = rng();
  if (biome === 1) {
    if (r < 0.25) return 'rock';
    if (r < 0.42) return 'double';
    if (r < 0.55) return 'mossy';
    if (r < 0.66) return 'cone';
    if (r < 0.76) return 'barrier';
    if (r < 0.86) return 'mud';
    return dist > 300 ? 'weed' : 'rock';
  }
  if (biome === 2) {
    if (r < 0.25) return 'rock';
    if (r < 0.42) return 'mossy';
    if (r < 0.62) return 'log';
    if (r < 0.74) return 'barrier';
    if (r < 0.84) return 'double';
    return 'cone';
  }
  if (r < 0.28) return 'rock';
  if (r < 0.44) return 'double';
  if (r < 0.58) return 'log';
  if (r < 0.68) return 'cone';
  if (r < 0.78) return 'barrier';
  if (r < 0.9) return 'mud';
  return 'mossy';
}

export function createLevel(opts = {}) {
  const mode = opts.mode === 'checkpoint' ? 'checkpoint' : 'endless';
  const stage = opts.stage || 1;
  const seed = opts.seed ?? ((Math.random() * 1e9) | 0);
  const rng = mulberry32(seed);
  const level = {
    mode, stage, seed, rng,
    objects: [],
    pickups: [],
    nextX: 1500,
    lastHazardEnd: 0,
    finishX: mode === 'checkpoint' ? stageLength(stage) * PX_PER_METER : Infinity,
    genUntil: 0,
    idSeq: 1,
  };
  return level;
}

function addCoinArc(level, cx, peakY, span, count) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - span / 2 + span * t;
    const y = terrainHeight(x) + 30 + Math.sin(Math.PI * t) * peakY;
    level.pickups.push({ id: level.idSeq++, type: 'coin', x, y, r: 13, taken: false });
  }
}

function generateSegment(level) {
  const rng = level.rng;
  const x = level.nextX;
  if (level.mode === 'checkpoint' && x > level.finishX - 700) {
    level.nextX = Infinity;
    // coin line before the finish gate
    for (let i = 0; i < 6; i++) {
      const cx = level.finishX - 560 + i * 70;
      level.pickups.push({ id: level.idSeq++, type: 'coin', x: cx, y: terrainHeight(cx) + 40, r: 13, taken: false });
    }
    return;
  }
  const dist = x / PX_PER_METER;
  const biome = biomeIndexAt(x);
  const roll = rng();
  const difficulty = Math.min(1, dist / 2500);

  if (roll < 0.17) {
    // wooden stunt ramp with a coin arc and often a nitro can at the top
    const info = OBSTACLE_INFO.ramp;
    level.objects.push({ id: level.idSeq++, type: 'ramp', x, w: info.w, h: info.h, hit: false });
    addCoinArc(level, x + info.w + 190, 210, 330, 7);
    if (rng() < 0.6) level.pickups.push({ id: level.idSeq++, type: 'nitro', x: x + info.w + 150, y: terrainHeight(x + info.w + 150) + 215, r: 18, taken: false });
    level.nextX = x + info.w + 520 + rng() * 160;
    return;
  }
  if (roll < 0.3) {
    const info = OBSTACLE_INFO.pad;
    level.objects.push({ id: level.idSeq++, type: 'pad', x, w: info.w, h: info.h, hit: false, cool: 0 });
    for (let i = 0; i < 5; i++) {
      const cx = x + info.w + 60 + i * 64;
      level.pickups.push({ id: level.idSeq++, type: 'coin', x: cx, y: terrainHeight(cx) + 42, r: 13, taken: false });
    }
    level.nextX = x + info.w + 460 + rng() * 140;
    return;
  }

  const type = pickType(rng, biome, dist);
  const info = OBSTACLE_INFO[type];
  const gapOk = x - level.lastHazardEnd >= MIN_HAZARD_GAP;
  if (info.hazard && !gapOk) {
    level.nextX = level.lastHazardEnd + MIN_HAZARD_GAP + 10;
    return;
  }
  const obj = { id: level.idSeq++, type, x, w: info.w, h: info.h, hit: false, smashed: false, cleared: false };
  if (type === 'weed') { obj.vx = -(50 + rng() * 40); obj.spin = 0; obj.baseX = x; }
  level.objects.push(obj);

  if (info.hazard) {
    level.lastHazardEnd = x + info.w;
    addCoinArc(level, x + info.w / 2 + 20, 120 + info.h, 260, 5);
    const pr = rng();
    if (pr < 0.16) level.pickups.push({ id: level.idSeq++, type: 'nitro', x: x + info.w / 2, y: terrainHeight(x) + info.h + 120, r: 18, taken: false });
    else if (pr < 0.22) level.pickups.push({ id: level.idSeq++, type: 'magnet', x: x + info.w / 2 + 40, y: terrainHeight(x) + info.h + 100, r: 17, taken: false });
    else if (pr < 0.27) level.pickups.push({ id: level.idSeq++, type: 'shield', x: x + info.w / 2 + 40, y: terrainHeight(x) + info.h + 100, r: 17, taken: false });
  } else {
    addCoinArc(level, x + info.w / 2, 110, 200, 4);
  }
  const spacing = 520 - difficulty * 90;
  level.nextX = x + info.w + spacing + rng() * 220;
}

export function ensureGenerated(level, untilX) {
  let guard = 0;
  while (level.nextX < untilX && guard++ < 500) generateSegment(level);
  level.genUntil = Math.max(level.genUntil, untilX);
}

// ---------- Run state ----------
export function createRun(opts = {}) {
  const stats = opts.stats;
  const level = createLevel(opts);
  ensureGenerated(level, 3000);
  const x0 = 200;
  return {
    mode: level.mode,
    stage: level.stage,
    stats,
    level,
    time: 0,
    x: x0,
    y: terrainHeight(x0),
    vx: 230,
    vy: 0,
    angle: terrainAngle(x0),
    angVel: 0,
    grounded: true,
    airTime: 0,
    coyote: 0,
    jumpBuffer: 0,
    jumpsUsed: 0,
    airSpin: 0,
    wheelSpin: 0,
    suspension: 0,
    suspensionVel: 0,
    lean: 0,
    hearts: 3,
    shield: false,
    invincible: 0,
    boostMeter: 1,
    boostTimer: 0,
    boostKind: null,
    mudTimer: 0,
    magnetTimer: 0,
    coins: 0,
    coinStreak: 0,
    coinStreakTimer: 0,
    flips: 0,
    rocksCleared: 0,
    smashed: 0,
    distance: 0,
    finished: false,
    over: false,
    crashPose: 0,
    events: [],
  };
}

// Height of a stunt ramp surface above the terrain at world x (0 if none).
export function rampLift(run, x) {
  let lift = 0;
  for (const o of run.level.objects) {
    if (o.type !== 'ramp') continue;
    if (x >= o.x && x <= o.x + o.w) {
      const t = (x - o.x) / o.w;
      lift = Math.max(lift, o.h * t * t);
    }
  }
  return lift;
}

function emit(run, type, data) {
  run.events.push(Object.assign({}, data || {}, { type }));
}

export function isBoosting(run) {
  return run.boostTimer > 0;
}

function hurt(run, reason) {
  if (run.invincible > 0 || run.over) return false;
  if (run.shield) {
    run.shield = false;
    run.invincible = 1.0;
    emit(run, 'shieldBreak', { x: run.x, y: run.y });
    return false;
  }
  run.hearts -= 1;
  run.invincible = PHYS.invincible;
  run.coinStreak = 0;
  emit(run, 'hurt', { reason, hearts: run.hearts });
  if (run.hearts <= 0) {
    run.over = true;
    emit(run, 'gameover', {});
  }
  return true;
}

function startBoost(run, kind) {
  const base = kind === 'pad' ? PHYS.padBoostTime : PHYS.manualBoostTime;
  const dur = base * run.stats.boostMul;
  run.boostTimer = Math.max(run.boostTimer, dur);
  run.boostKind = kind;
  emit(run, 'boost', { kind });
}

export function tryManualBoost(run) {
  if (run.over || run.finished) return false;
  if (run.boostMeter < 0.999) return false;
  run.boostMeter = 0;
  startBoost(run, 'manual');
  return true;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// input: { gas, brake, jumpPressed, jumpHeld, left, right, boostPressed }
export function stepRun(run, input, dt) {
  dt = Math.min(dt, 1 / 30);
  if (run.over || run.finished) return;
  run.time += dt;
  const st = run.stats;

  // timers
  run.invincible = Math.max(0, run.invincible - dt);
  run.boostTimer = Math.max(0, run.boostTimer - dt);
  run.mudTimer = Math.max(0, run.mudTimer - dt);
  run.magnetTimer = Math.max(0, run.magnetTimer - dt);
  run.coinStreakTimer -= dt;
  if (run.coinStreakTimer <= 0) run.coinStreak = 0;
  if (run.boostTimer <= 0) {
    run.boostKind = null;
    run.boostMeter = Math.min(1, run.boostMeter + dt / 9);
  }
  if (input.boostPressed) tryManualBoost(run);
  const boosting = run.boostTimer > 0;

  if (input.jumpPressed) run.jumpBuffer = PHYS.buffer;
  else run.jumpBuffer = Math.max(0, run.jumpBuffer - dt);

  const slope = terrainSlope(run.x);
  const groundAngle = Math.atan(slope);

  // ---- horizontal speed ----
  let maxSpeed = st.maxSpeed;
  if (boosting) maxSpeed = st.boostMaxSpeed;
  if (run.mudTimer > 0 && !boosting) maxSpeed *= PHYS.mudSlow;

  if (run.grounded) {
    if (input.brake && !input.gas) run.vx -= PHYS.brake * dt;
    else if (input.gas || true) {
      // auto-throttle: the bike always rides forward; gas gives a little extra push
      const target = input.brake ? maxSpeed * 0.6 : maxSpeed;
      if (run.vx < target) run.vx += PHYS.accel * (boosting ? 2.2 : 1) * dt;
      else run.vx -= PHYS.coast * 2 * dt;
    }
    // hills: uphill slows a bit, downhill speeds up a bit
    run.vx -= slope * 140 * dt;
    run.vx = Math.max(PHYS.minSpeed * (input.brake ? 0.6 : 1), run.vx);
  } else {
    if (run.vx < maxSpeed && !input.brake) run.vx += PHYS.accel * 0.35 * dt;
    if (input.brake) run.vx -= PHYS.airDrag * 2 * dt;
    run.vx = Math.max(PHYS.minSpeed * 0.7, run.vx);
  }
  if (boosting && run.vx < maxSpeed) run.vx += 900 * dt;

  // ---- jumping ----
  const canGroundJump = run.grounded || run.coyote > 0;
  if (run.jumpBuffer > 0) {
    if (canGroundJump) {
      run.vy = st.jumpVel + Math.max(0, slope) * run.vx * 0.35;
      run.grounded = false;
      run.coyote = 0;
      run.jumpBuffer = 0;
      run.jumpsUsed = 1;
      run.airSpin = 0;
      run.suspensionVel = -6;
      emit(run, 'jump', { x: run.x, y: run.y });
    } else if (st.canDoubleJump && run.jumpsUsed === 1 && run.airTime > 0.12) {
      run.vy = Math.max(run.vy * 0.2, 0) + st.doubleJumpVel;
      run.jumpBuffer = 0;
      run.jumpsUsed = 2;
      emit(run, 'doubleJump', { x: run.x, y: run.y });
    }
  }

  // ---- integrate ----
  const prevX = run.x;
  run.x += run.vx * dt;

  if (run.grounded) {
    run.y = terrainHeight(run.x) + rampLift(run, run.x);
    // leaving the ground over a crest: if terrain drops faster than we can follow
    run.angle += (groundAngle - run.angle) * Math.min(1, dt * 14);
    run.coyote = PHYS.coyote;
    run.airTime = 0;
    // rider lean: gas leans back slightly, brake leans forward
    const leanTarget = input.brake ? 0.16 : boosting ? -0.14 : -0.05;
    run.lean += (leanTarget - run.lean) * Math.min(1, dt * 8);
  } else {
    run.airTime += dt;
    run.coyote = Math.max(0, run.coyote - dt);
    run.vy -= PHYS.gravity * dt;
    run.y += run.vy * dt;

    // mid-air flips: left/brake = backflip (CCW, +), right/gas = frontflip (CW, -)
    let spin = 0;
    if (input.left || input.brake) spin += 1;
    if (input.right || input.gas) spin -= 1;
    if (spin !== 0) {
      run.angVel = spin * PHYS.flipSpeed;
    } else {
      // gently settle toward upright relative to predicted landing slope
      run.angVel *= Math.max(0, 1 - dt * 3);
      const target = terrainAngle(run.x + run.vx * 0.25);
      const diff = normalizeAngle(target - run.angle);
      if (Math.abs(run.airSpin) < Math.PI * 1.2) run.angVel += diff * dt * 6;
    }
    const dA = run.angVel * dt;
    run.angle += dA;
    run.airSpin += dA;
    run.lean += ((spin !== 0 ? -spin * 0.25 : 0) - run.lean) * Math.min(1, dt * 6);

    // landing
    const g = terrainHeight(run.x);
    if (run.y <= g && run.vy <= 0) {
      run.y = g;
      const landAngle = terrainAngle(run.x);
      const diff = Math.abs(normalizeAngle(run.angle - landAngle));
      const flips = Math.floor((Math.abs(run.airSpin) + 0.6) / (Math.PI * 2));
      const impact = -run.vy;
      run.grounded = true;
      run.vy = 0;
      run.angVel = 0;
      run.jumpsUsed = 0;
      run.suspensionVel = Math.min(10, impact / 90);
      const badLimit = 1.25 * st.landForgive;
      if (diff > badLimit) {
        // landed on the helmet / sideways: cartoon bounce and auto-right
        hurt(run, 'crash');
        run.vx *= 0.55;
        run.crashPose = 0.6;
        emit(run, 'crashLand', { x: run.x, y: run.y });
      } else if (flips >= 1) {
        const bonus = REWARDS.flip * flips;
        run.coins += bonus;
        run.flips += flips;
        run.boostMeter = 1;
        startBoost(run, 'flip');
        emit(run, 'flip', { flips, bonus, x: run.x, y: run.y, dir: run.airSpin > 0 ? 'back' : 'front' });
      } else if (impact > 500) {
        emit(run, 'hardLand', { x: run.x, y: run.y });
      } else {
        emit(run, 'land', { x: run.x, y: run.y });
      }
      run.angle = landAngle;
      run.airSpin = 0;
    }
  }
  run.crashPose = Math.max(0, run.crashPose - dt);

  // suspension spring
  run.suspensionVel += (-run.suspension * 90 - run.suspensionVel * 9) * dt;
  run.suspension += run.suspensionVel * dt;
  run.suspension = Math.max(-1, Math.min(1, run.suspension));

  run.wheelSpin += (run.vx * dt) / WHEEL_R + (run.grounded ? 0 : dt * 4);
  run.distance = Math.max(run.distance, (run.x - 200) / PX_PER_METER);

  // ---- world interactions ----
  const level = run.level;
  ensureGenerated(level, run.x + 3200);

  for (const o of level.objects) {
    if (o.x < run.x - 1200) continue;
    if (o.x > run.x + 1600) break;
    if (o.type === 'weed' && !o.smashed) {
      o.x += o.vx * dt;
      o.spin += dt * 5;
    }
    const info = OBSTACLE_INFO[o.type];
    const left = o.x, right = o.x + o.w;
    const bikeFront = run.x + WHEEL_BASE / 2 + WHEEL_R * 0.6;
    const bikeBack = run.x - WHEEL_BASE / 2 - WHEEL_R * 0.6;
    const overlaps = bikeFront > left && bikeBack < right;
    const g = terrainHeight(o.x + o.w / 2);

    if (o.type === 'ramp') {
      // launch when riding off the top lip
      if (run.grounded && prevX + WHEEL_BASE / 2 < right && run.x + WHEEL_BASE / 2 >= right) {
        run.grounded = false;
        run.vy = Math.max(run.vy, 560 + run.vx * 0.55);
        run.y = g + o.h;
        run.jumpsUsed = 1;
        run.airSpin = 0;
        emit(run, 'ramp', { x: run.x, y: run.y });
      }
      continue;
    }
    if (o.type === 'pad') {
      o.cool = Math.max(0, (o.cool || 0) - dt);
      if (overlaps && run.y < g + 40 && o.cool <= 0) {
        o.cool = 1.5;
        startBoost(run, 'pad');
      }
      continue;
    }
    if (o.type === 'mud') {
      if (overlaps && run.grounded && !boosting) {
        if (run.mudTimer <= 0) emit(run, 'mud', { x: run.x, y: run.y });
        run.mudTimer = 0.25;
        run.vx = Math.max(PHYS.minSpeed * 0.8, run.vx - 260 * dt * 4);
      } else if (overlaps && boosting) {
        // boost skims over mud
      }
      continue;
    }
    if (o.smashed || !info.hazard) continue;

    const bottom = run.y; // wheel contact point
    const top = g + o.h;
    if (overlaps && bottom < top - 6) {
      if (boosting) {
        o.smashed = true;
        run.smashed++;
        run.coins += REWARDS.smash;
        emit(run, 'smash', { x: o.x + o.w / 2, y: g + o.h / 2, type: o.type, bonus: REWARDS.smash });
      } else if (run.invincible <= 0) {
        o.hit = true;
        hurt(run, 'bump');
        run.vx *= 0.5;
        // small bounce back up
        if (!run.grounded) run.vy = Math.max(run.vy, 200);
        else { run.grounded = false; run.vy = 330; run.jumpsUsed = 1; }
        emit(run, 'bump', { x: o.x, y: g, type: o.type });
      }
    }
    // cleared a hazard: count once the bike passes it without touching
    if (!o.cleared && bikeBack > right) {
      o.cleared = true;
      if (!o.hit && !o.smashed) {
        run.rocksCleared++;
        emit(run, 'cleared', { type: o.type });
      }
    }
  }

  // pickups
  const bodyY = run.y + 36;
  for (const p of level.pickups) {
    if (p.taken) continue;
    if (p.x < run.x - 400) continue;
    if (p.x > run.x + 900) break;
    let dx = p.x - run.x, dy = p.y - bodyY;
    let d = Math.hypot(dx, dy);
    if (p.type === 'coin' && run.magnetTimer > 0 && d < 260) {
      p.x -= dx * Math.min(1, dt * 7);
      p.y -= dy * Math.min(1, dt * 7);
      dx = p.x - run.x; dy = p.y - bodyY; d = Math.hypot(dx, dy);
    }
    if (d < p.r + 30) {
      p.taken = true;
      if (p.type === 'coin') {
        run.coins += 1;
        run.coinStreak++;
        run.coinStreakTimer = 1.2;
        emit(run, 'coin', { x: p.x, y: p.y, streak: run.coinStreak });
      } else if (p.type === 'nitro') {
        run.boostMeter = 1;
        emit(run, 'nitro', { x: p.x, y: p.y });
      } else if (p.type === 'magnet') {
        run.magnetTimer = 8;
        emit(run, 'magnet', { x: p.x, y: p.y });
      } else if (p.type === 'shield') {
        run.shield = true;
        emit(run, 'shield', { x: p.x, y: p.y });
      }
    }
  }

  // finish gate
  if (level.mode === 'checkpoint' && run.x >= level.finishX) {
    run.finished = true;
    run.distance = Math.max(run.distance, level.finishX / PX_PER_METER);
    run.coins += REWARDS.finish;
    emit(run, 'finish', { bonus: REWARDS.finish });
  }

  // cull far-behind objects
  if (level.objects.length && level.objects[0].x < run.x - 2500) {
    level.objects = level.objects.filter((o) => o.x > run.x - 2000 || (o.type === 'weed' && o.x > run.x - 2500));
    level.pickups = level.pickups.filter((p) => p.x > run.x - 2000);
  }
}

export function runIsFinite(run) {
  for (const k of ['x', 'y', 'vx', 'vy', 'angle', 'angVel', 'suspension', 'boostMeter', 'distance']) {
    if (!Number.isFinite(run[k])) return false;
  }
  return true;
}
