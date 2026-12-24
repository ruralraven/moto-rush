// Moto Rush — main loop, input, particles, HUD, menus and garage.
import {
  BIKES, UPGRADES, MAX_LEVEL, upgradeCost, loadSave, writeSave, computeStats, stageLength,
} from './config.js';
import { createRun, stepRun, runIsFinite, terrainHeight, biomeAt } from './physics.js';
import { Renderer, paletteAt } from './renderer.js';
import { GameAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const storage = (() => { try { return window.localStorage; } catch (e) { return null; } })();

const save = loadSave(storage);
const audio = new GameAudio();
audio.setMuted(save.muted);

const canvas = $('game');
const renderer = new Renderer(canvas);

const game = {
  state: 'menu', // menu | playing | paused | results
  run: null,
  mode: 'endless',
  cam: { x: 200, y: 120, zoom: 1 },
  particles: [],
  popups: [],
  shakeX: 0, shakeY: 0, shake: 0,
  flash: 0, hurtFlash: 0,
  time: 0,
  bikeColors: computeStats(save).bike,
  lastBiome: '',
  resultReady: 0,
};
window.__motoRush = game; // used by automated tests

// ---------------- Input ----------------
const keys = { left: false, right: false, jumpHeld: false };
let jumpQueued = false;
let boostQueued = false;

function unlockAudio() {
  audio.unlock();
}

window.addEventListener('keydown', (e) => {
  unlockAudio();
  const k = e.key;
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = true;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = true;
  if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
    if (game.state === 'results' && performance.now() > game.resultReady) { playAgain(); return; }
    if (game.state === 'menu' && $('garage').classList.contains('hidden')) { startRun(); return; }
    keys.jumpHeld = true;
    jumpQueued = true;
  }
  if (k === 'Shift' || k === 'e' || k === 'E' || k === 'b' || k === 'B') boostQueued = true;
  if (k === 'Enter') {
    if (game.state === 'results' && performance.now() > game.resultReady) playAgain();
    else if (game.state === 'menu') startRun();
  }
  if (k === 'p' || k === 'P' || k === 'Escape') togglePause();
  if (k === 'm' || k === 'M') toggleMute();
});
window.addEventListener('keyup', (e) => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') keys.jumpHeld = false;
});

const touch = { left: false, right: false };
document.querySelectorAll('.tbtn').forEach((btn) => {
  const key = btn.dataset.key;
  const down = (e) => {
    e.preventDefault();
    unlockAudio();
    btn.classList.add('pressed');
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (key === 'left') touch.left = true;
    if (key === 'right') touch.right = true;
    if (key === 'jump') jumpQueued = true;
    if (key === 'boost') boostQueued = true;
  };
  const up = (e) => {
    btn.classList.remove('pressed');
    if (key === 'left') touch.left = false;
    if (key === 'right') touch.right = false;
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
});

// prevent iOS gesture zoom / double-tap zoom
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------------- Particles & popups ----------------
function spawn(p) {
  if (game.particles.length > 420) game.particles.shift();
  p.maxLife = p.life;
  game.particles.push(p);
}
function burst(x, y, n, opts) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (opts.speed || 150) * (0.4 + Math.random() * 0.8);
    spawn({
      kind: opts.kind || 'dust', x, y,
      vx: Math.cos(a) * s + (opts.vx || 0), vy: Math.sin(a) * s + (opts.vy || 0),
      life: (opts.life || 0.6) * (0.6 + Math.random() * 0.6),
      size: (opts.size || 6) * (0.6 + Math.random() * 0.8),
      color: Array.isArray(opts.color) ? opts.color[(Math.random() * opts.color.length) | 0] : opts.color,
      grav: opts.grav ?? 300, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
    });
  }
}
function popup(text, x, y, color = '#ffe14a', big = false) {
  game.popups.push({ text, x, y, color, big, life: 1.1, vy: 70 });
}

function updateEffects(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy -= (p.grav || 0) * dt;
    if (p.kind === 'confetti' || p.kind === 'chunk') p.rot += p.vr * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  for (const p of game.popups) { p.life -= dt; p.y += p.vy * dt; }
  game.popups = game.popups.filter((p) => p.life > 0);
  game.shake = Math.max(0, game.shake - dt * 30);
  game.shakeX = (Math.random() - 0.5) * game.shake;
  game.shakeY = (Math.random() - 0.5) * game.shake;
  game.flash = Math.max(0, game.flash - dt * 2);
  game.hurtFlash = Math.max(0, game.hurtFlash - dt * 1.2);
}

// ---------------- Events from physics ----------------
function handleEvents(run) {
  for (const ev of run.events) {
    switch (ev.type) {
      case 'jump':
        audio.jump();
        burst(run.x - 30, run.y + 4, 8, { color: '#c9a070', speed: 120, vy: 60 });
        break;
      case 'doubleJump':
        audio.doubleJump();
        burst(run.x, run.y + 10, 12, { kind: 'spark', color: ['#fff', '#9fe8ff'], speed: 160 });
        popup('AIR HOP!', run.x, run.y + 110, '#9fe8ff');
        break;
      case 'land':
        burst(run.x - 20, run.y + 2, 5, { color: '#c9a070', speed: 90 });
        break;
      case 'hardLand':
        audio.land();
        burst(run.x - 10, run.y + 2, 12, { color: '#c9a070', speed: 160, vy: 80 });
        game.shake = Math.max(game.shake, 4);
        break;
      case 'ramp':
        audio.ramp();
        burst(run.x - 20, run.y, 10, { color: '#d9b080', speed: 150 });
        break;
      case 'boost':
        audio.boost();
        if (ev.kind === 'pad') popup('TURBO BOOST!', run.x + 40, run.y + 130, '#3ff2ff', true);
        break;
      case 'coin':
        audio.coin(ev.streak);
        burst(ev.x, ev.y, 5, { kind: 'spark', color: ['#ffe14a', '#fff6a8'], speed: 120, grav: 0 });
        break;
      case 'nitro':
        audio.pickup();
        popup('⚡ BOOST REFILLED', ev.x, ev.y + 30, '#3ff2ff');
        burst(ev.x, ev.y, 10, { kind: 'spark', color: ['#3ff2ff', '#fff'], speed: 150, grav: 0 });
        break;
      case 'magnet':
        audio.pickup();
        popup('🧲 MAGNET!', ev.x, ev.y + 30, '#ff7a8a');
        break;
      case 'shield':
        audio.pickup();
        popup('🛡 SHIELD!', ev.x, ev.y + 30, '#7dffb0');
        break;
      case 'shieldBreak':
        audio.thud();
        popup('SHIELD SAVED YOU!', run.x, run.y + 120, '#7dffb0');
        burst(run.x, run.y + 40, 14, { kind: 'spark', color: ['#7dffb0', '#fff'], speed: 200, grav: 0 });
        break;
      case 'bump':
        audio.thud();
        game.shake = Math.max(game.shake, 10);
        game.hurtFlash = 0.35;
        burst(run.x + 20, run.y + 20, 12, { color: ['#c9a070', '#8a8178'], speed: 180, vy: 100 });
        popup('-1 ❤️', run.x, run.y + 120, '#ff6a6a', true);
        break;
      case 'crashLand':
        audio.thud();
        game.shake = Math.max(game.shake, 12);
        game.hurtFlash = 0.35;
        burst(run.x, run.y + 10, 16, { color: '#c9a070', speed: 200, vy: 120 });
        popup('OUCH! -1 ❤️', run.x, run.y + 120, '#ff6a6a', true);
        break;
      case 'hurt':
        break;
      case 'smash':
        audio.smash();
        game.shake = Math.max(game.shake, 5);
        burst(ev.x, ev.y, 14, { kind: 'chunk', color: ['#8a8178', '#a8703a', '#ff8a1a'], speed: 260, vy: 160, size: 9, life: 0.9 });
        popup(`SMASH! +${ev.bonus}`, ev.x, ev.y + 50, '#ffd23f');
        break;
      case 'mud':
        audio.mud();
        burst(run.x - 20, run.y + 2, 10, { color: ['#4a3322', '#6b4a30'], speed: 160, vy: 140 });
        break;
      case 'flip':
        audio.flip();
        game.shake = Math.max(game.shake, 6);
        game.flash = 0.3;
        popup(`${ev.dir === 'back' ? 'BACKFLIP' : 'FRONTFLIP'}! +${ev.bonus} 🪙`, run.x, run.y + 130, '#ffe14a', true);
        popup('⚡ BOOST!', run.x, run.y + 100, '#3ff2ff');
        burst(run.x, run.y + 60, 20, { kind: 'spark', color: ['#ffe14a', '#fff', '#ff9a3a'], speed: 240, grav: 100 });
        break;
      case 'finish': {
        audio.finish();
        const colors = ['#ff4a3a', '#ffd23f', '#3ff2ff', '#7dffb0', '#ff8af0'];
        for (let i = 0; i < 120; i++) {
          spawn({ kind: 'confetti', x: run.x + (Math.random() - 0.5) * 500, y: run.y + 250 + Math.random() * 200,
            vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 80, life: 3 + Math.random() * 2, size: 6,
            color: colors[i % colors.length], grav: 120, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12 });
        }
        popup(`FINISH! +${ev.bonus} 🪙`, run.x, run.y + 150, '#ffe14a', true);
        setTimeout(() => endRun(true), 1800);
        break;
      }
      case 'gameover':
        audio.gameover();
        audio.stopEngine();
        burst(run.x, run.y + 30, 20, { color: '#bbb', speed: 120, vy: 80, life: 1.2 });
        setTimeout(() => endRun(false), 900);
        break;
    }
  }
  run.events.length = 0;
}

function emitTrail(run, dt) {
  const bike = run.stats.bike;
  if (run.grounded && Math.random() < dt * 40) {
    spawn({ kind: 'dust', x: run.x - 34, y: run.y + 4, vx: -60 - Math.random() * 60, vy: 30 + Math.random() * 50,
      life: 0.5 + Math.random() * 0.3, size: 5 + Math.random() * 5, color: run.mudTimer > 0 ? '#5a3d26' : '#d2ab7a', grav: -20 });
  }
  // exhaust smoke
  if (Math.random() < dt * 14) {
    const a = run.angle;
    const lx = -42, ly = 40;
    spawn({ kind: 'smoke', x: run.x + lx * Math.cos(a) - ly * Math.sin(a), y: run.y + lx * Math.sin(a) + ly * Math.cos(a),
      vx: -40 - Math.random() * 30, vy: 20 + Math.random() * 20, life: 0.7, size: 4 + Math.random() * 3, color: 'rgba(240,240,245,0.8)', grav: -30 });
  }
  if (run.boostTimer > 0) {
    const a = run.angle;
    const lx = -44, ly = 42;
    const len = bike.id === 'blaze' ? 1.6 : 1;
    for (let i = 0; i < 3; i++) {
      const flame = bike.flame;
      spawn({ kind: 'flame', x: run.x + lx * Math.cos(a) - ly * Math.sin(a), y: run.y + lx * Math.sin(a) + ly * Math.cos(a) + (Math.random() - 0.5) * 6,
        vx: -260 * len - Math.random() * 120, vy: (Math.random() - 0.5) * 40, life: 0.22 * len, size: 7 + Math.random() * 5,
        color: i === 0 ? '#ffffff' : i === 1 ? '#3ff2ff' : flame[1], grav: 0 });
    }
    spawn({ kind: 'flame', x: run.x - 50, y: run.y + 40, vx: -200, vy: 0, life: 0.3, size: 9, color: bike.flame[0], grav: 0 });
  }
}

// ---------------- Game flow ----------------
function startRun() {
  unlockAudio();
  audio.click();
  const stats = computeStats(save);
  game.bikeColors = stats.bike;
  game.run = createRun({ mode: game.mode, stage: save.stage, stats });
  game.particles = [];
  game.popups = [];
  game.cam.x = game.run.x;
  game.cam.y = game.run.y;
  game.state = 'playing';
  game.lastBiome = '';
  show('menu', false); show('results', false); show('pause', false); show('garage', false);
  show('hud', true); show('touch', true);
  updateRotateHint();
  audio.startEngine();
  updateHud();
}

function playAgain() {
  if (game.run && game.run.finished && game.mode === 'checkpoint') {
    // next stage
  }
  startRun();
}

function endRun(finished) {
  const run = game.run;
  if (!run || game.state === 'results') return;
  game.state = 'results';
  game.resultReady = performance.now() + 500;
  const dist = Math.floor(run.distance);
  const key = run.mode;
  const isBest = dist > (save.best[key] || 0);
  if (isBest) save.best[key] = dist;
  save.coins += run.coins;
  if (finished && run.mode === 'checkpoint') save.stage += 1;
  writeSave(storage, save);

  $('resultTitle').textContent = finished ? '🏁 STAGE COMPLETE!' : 'RUN OVER';
  $('resDist').textContent = `${dist}m`;
  $('resCoins').textContent = `🪙 ${run.coins}`;
  $('resFlips').textContent = String(run.flips);
  $('resCleared').textContent = String(run.rocksCleared);
  $('resBest').textContent = `${Math.floor(save.best[key])}m`;
  $('newBest').classList.toggle('hidden', !isBest);
  $('btnAgain').textContent = finished && run.mode === 'checkpoint' ? `▶ NEXT STAGE ${save.stage}` : '↻ PLAY AGAIN';
  show('results', true);
  show('touch', false);
  audio.stopEngine();
}

function goMenu() {
  game.state = 'menu';
  show('results', false); show('pause', false); show('garage', false);
  show('hud', false); show('touch', false);
  show('menu', true);
  updateRotateHint();
  audio.stopEngine();
  if (!game.run) {
    const stats = computeStats(save);
    game.run = createRun({ mode: 'endless', stats });
  }
  refreshMenu();
}

function togglePause() {
  if (game.state === 'playing') {
    game.state = 'paused';
    show('pause', true);
    audio.stopEngine();
  } else if (game.state === 'paused') {
    game.state = 'playing';
    show('pause', false);
  }
}

function toggleMute() {
  save.muted = !save.muted;
  audio.setMuted(save.muted);
  writeSave(storage, save);
  refreshMute();
}
function refreshMute() {
  const t = save.muted ? '🔇' : '🔊';
  $('btnMute').textContent = t;
  $('btnMuteMenu').textContent = t;
}

function show(id, on) { $(id).classList.toggle('hidden', !on); }

// ---------------- HUD ----------------
let hudTick = 0;
function updateHud() {
  const run = game.run;
  if (!run) return;
  $('hudDist').textContent = String(Math.floor(run.distance));
  $('hudCoins').textContent = String(run.coins);
  $('hudBest').textContent = String(Math.floor(save.best[run.mode] || 0));
  let hearts = '';
  for (let i = 0; i < 3; i++) hearts += i < run.hearts ? '❤️' : '🖤';
  if (run.shield) hearts += ' 🛡️';
  if (run.magnetTimer > 0) hearts += ' 🧲';
  $('hudHearts').textContent = hearts;
  const sp = Math.round(run.vx / 4);
  $('speedVal').textContent = String(sp);
  $('speedFill').style.width = `${Math.min(100, (run.vx / run.stats.boostMaxSpeed) * 100)}%`;
  const bf = $('boostFill');
  if (run.boostTimer > 0) {
    bf.style.width = '100%';
    bf.classList.add('ready');
  } else {
    bf.style.width = `${Math.round(run.boostMeter * 100)}%`;
    bf.classList.toggle('ready', run.boostMeter >= 0.999);
  }
  document.querySelector('.tbtn.boost').classList.toggle('ready', run.boostMeter >= 0.999 && run.boostTimer <= 0);
  const pal = paletteAt(run.x);
  if (pal.name !== game.lastBiome) {
    if (game.lastBiome) popup(`Welcome to ${pal.name}!`, run.x + 150, run.y + 200, '#fff', true);
    game.lastBiome = pal.name;
    $('hudBiome').textContent = pal.name;
  }
  const goal = $('hudGoal');
  if (run.mode === 'checkpoint') {
    goal.classList.remove('hidden');
    goal.textContent = `🏁 Stage ${run.stage} • ${Math.min(Math.floor(run.distance), stageLength(run.stage))} / ${stageLength(run.stage)}m`;
  } else goal.classList.add('hidden');
}

function refreshMenu() {
  $('menuCoins').textContent = String(save.coins);
  $('menuBest').textContent = String(Math.floor(save.best[game.mode] || 0));
  $('stageLabel').textContent = `Stage ${save.stage} • ${stageLength(save.stage)}m to the finish!`;
  document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === game.mode));
  refreshMute();
}

// ---------------- Garage ----------------
function drawBikePreview(cv, bike) {
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H * 0.82);
  const s = W / 150;
  ctx.scale(s, s);
  const wheel = (x) => {
    ctx.fillStyle = '#1d1d22'; ctx.beginPath(); ctx.arc(x, -17, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9ced6'; ctx.beginPath(); ctx.arc(x, -17, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#555'; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(x, -17); ctx.lineTo(x + Math.cos(a) * 11, -17 + Math.sin(a) * 11); ctx.stroke(); }
    ctx.fillStyle = bike.accent; ctx.beginPath(); ctx.arc(x, -17, 3, 0, Math.PI * 2); ctx.fill();
  };
  wheel(-29); wheel(29);
  ctx.strokeStyle = '#d0a030'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(29, -17); ctx.lineTo(16, -60); ctx.stroke();
  ctx.fillStyle = bike.bodyDark; ctx.fillRect(-22, -40, 46, 18);
  ctx.fillStyle = bike.body;
  ctx.beginPath(); ctx.moveTo(-32, -38); ctx.quadraticCurveTo(-36, -58, -16, -57); ctx.lineTo(6, -55); ctx.quadraticCurveTo(24, -62, 26, -48); ctx.lineTo(20, -38); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#22242a'; ctx.fillRect(-30, -60, 26, 6);
  ctx.fillStyle = bike.accent; ctx.fillRect(-16, -48, 32, 3);
  ctx.fillStyle = bike.body;
  ctx.beginPath(); ctx.moveTo(-18, -60); ctx.lineTo(-10, -84); ctx.lineTo(8, -80); ctx.lineTo(4, -60); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff4a3a'; ctx.beginPath(); ctx.moveTo(-10, -82); ctx.quadraticCurveTo(-30, -86, -44, -78); ctx.quadraticCurveTo(-28, -76, -12, -76); ctx.closePath(); ctx.fill();
  ctx.fillStyle = bike.accent; ctx.beginPath(); ctx.arc(-2, -93, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1b2b4a'; ctx.fillRect(0, -97, 11, 7);
  ctx.restore();
}

function renderGarage() {
  $('garageCoins').textContent = String(save.coins);
  const grid = $('bikeGrid');
  grid.innerHTML = '';
  for (const bike of BIKES) {
    const owned = save.owned.includes(bike.id);
    const selected = save.selected === bike.id;
    const card = document.createElement('div');
    card.className = 'bike-card' + (selected ? ' selected' : '');
    const cv = document.createElement('canvas');
    cv.width = 180; cv.height = 140;
    drawBikePreview(cv, bike);
    card.appendChild(cv);
    const h = document.createElement('h4'); h.textContent = bike.name; card.appendChild(h);
    const p = document.createElement('p'); p.textContent = bike.desc; card.appendChild(p);
    const btn = document.createElement('button');
    btn.className = 'card-btn';
    if (selected) { btn.textContent = '✓ RIDING'; btn.classList.add('using'); }
    else if (owned) { btn.textContent = 'SELECT'; }
    else {
      btn.textContent = `BUY 🪙 ${bike.price}`;
      btn.classList.add(save.coins >= bike.price ? 'buy' : 'locked');
    }
    btn.addEventListener('click', () => {
      unlockAudio();
      if (selected) return;
      if (owned) { save.selected = bike.id; audio.click(); }
      else if (save.coins >= bike.price) {
        save.coins -= bike.price;
        save.owned.push(bike.id);
        save.selected = bike.id;
        audio.buy();
      } else { audio.thud(); return; }
      writeSave(storage, save);
      game.bikeColors = computeStats(save).bike;
      renderGarage();
      refreshMenu();
    });
    card.appendChild(btn);
    grid.appendChild(card);
  }
  const list = $('upgradeList');
  list.innerHTML = '';
  for (const u of UPGRADES) {
    const lvl = save.upgrades[u.id];
    const row = document.createElement('div');
    row.className = 'upgrade-row';
    row.innerHTML = `<div><div class="uname">${u.icon} ${u.name}</div><div class="udesc">${u.desc}</div></div>`;
    const pips = document.createElement('div');
    pips.className = 'pips';
    for (let i = 1; i <= MAX_LEVEL; i++) {
      const pip = document.createElement('div');
      pip.className = 'pip' + (i <= lvl ? ' on' : '');
      pips.appendChild(pip);
    }
    row.appendChild(pips);
    const btn = document.createElement('button');
    btn.className = 'card-btn';
    if (lvl >= MAX_LEVEL) { btn.textContent = 'MAX'; btn.classList.add('using'); }
    else {
      const cost = upgradeCost(lvl);
      btn.textContent = `UP 🪙 ${cost}`;
      btn.classList.add(save.coins >= cost ? 'buy' : 'locked');
      btn.addEventListener('click', () => {
        unlockAudio();
        if (save.coins < cost) { audio.thud(); return; }
        save.coins -= cost;
        save.upgrades[u.id] = lvl + 1;
        writeSave(storage, save);
        audio.buy();
        renderGarage();
        refreshMenu();
      });
    }
    row.appendChild(btn);
    list.appendChild(row);
  }
}

let garageReturn = 'menu';
function openGarage(from) {
  unlockAudio();
  audio.click();
  garageReturn = from;
  renderGarage();
  show('garage', true);
  updateRotateHint();
  if (from === 'menu') show('menu', false);
  if (from === 'results') show('results', false);
}
function closeGarage() {
  show('garage', false);
  setTimeout(updateRotateHint, 0);
  if (garageReturn === 'results') show('results', true);
  else { show('menu', true); refreshMenu(); }
}

// ---------------- Buttons ----------------
$('btnPlay').addEventListener('click', startRun);
$('btnGarage').addEventListener('click', () => openGarage('menu'));
$('btnResGarage').addEventListener('click', () => openGarage('results'));
$('btnGarageClose').addEventListener('click', closeGarage);
$('btnAgain').addEventListener('click', () => { if (performance.now() > game.resultReady) playAgain(); });
$('btnResMenu').addEventListener('click', goMenu);
$('btnPause').addEventListener('click', togglePause);
$('btnResume').addEventListener('click', togglePause);
$('btnPauseMenu').addEventListener('click', goMenu);
$('btnMute').addEventListener('click', toggleMute);
$('btnMuteMenu').addEventListener('click', toggleMute);
document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => {
  unlockAudio(); audio.click();
  game.mode = b.dataset.mode;
  refreshMenu();
}));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') togglePause();
});
window.addEventListener('resize', () => { renderer.resize(); updateRotateHint(); });
window.addEventListener('orientationchange', () => setTimeout(() => { renderer.resize(); updateRotateHint(); }, 200));
function updateRotateHint() {
  const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 600;
  $('rotateHint').classList.toggle('hidden', !(portrait && game.state === 'menu' && $('garage').classList.contains('hidden')));
}

// ---------------- Loop ----------------
let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (!Number.isFinite(dt) || dt < 0) dt = 0;
  dt = Math.min(dt, 1 / 20);
  game.time += dt;

  const run = game.run;
  if (game.state === 'playing' && run) {
    const input = {
      gas: keys.right || touch.right,
      brake: keys.left || touch.left,
      left: keys.left || touch.left,
      right: keys.right || touch.right,
      jumpPressed: jumpQueued,
      jumpHeld: keys.jumpHeld,
      boostPressed: boostQueued,
    };
    jumpQueued = false;
    boostQueued = false;
    // fixed substeps for stable physics
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < steps; i++) {
      stepRun(run, input, dt / steps);
      input.jumpPressed = false;
      input.boostPressed = false;
      handleEvents(run);
    }
    emitTrail(run, dt);
    audio.updateEngine(Math.min(1.3, run.vx / 600), run.boostTimer > 0, !run.over && !run.finished);
    if (!runIsFinite(run)) {
      console.error('Non-finite physics state, restarting run');
      startRun();
    }
    if (++hudTick % 3 === 0) updateHud();
  } else if (run && game.state === 'menu') {
    // idle preview: bike parked, gentle wheel roll? keep still
  }
  jumpQueued = game.state === 'playing' ? jumpQueued : false;
  boostQueued = game.state === 'playing' ? boostQueued : false;

  updateEffects(dt);

  // camera
  if (run) {
    const targetZoomBase = renderer.zoom() * (window.innerHeight > window.innerWidth ? 0.9 : 1);
    const boostZoom = run.boostTimer > 0 ? 0.9 : 1;
    const targetZoom = targetZoomBase * boostZoom;
    game.cam.zoom += (targetZoom - game.cam.zoom) * Math.min(1, dt * 3);
    const lookAhead = Math.min(160, run.vx * 0.25);
    game.cam.x += (run.x + lookAhead - game.cam.x) * Math.min(1, dt * 6);
    const targetY = run.grounded ? run.y : Math.max(terrainHeight(run.x), run.y - 60);
    game.cam.y += (targetY - game.cam.y) * Math.min(1, dt * 4);
  }

  renderer.draw(game);
  requestAnimationFrame(frame);
}

// boot
game.cam.zoom = renderer.zoom();
goMenu();
updateRotateHint();
requestAnimationFrame(frame);
