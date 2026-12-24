// Moto Rush — canvas drawing: parallax biomes, terrain, obstacles, pickups, bike & rider.
import { biomeAt, terrainHeight, rampLift, WHEEL_R, WHEEL_BASE } from './physics.js';
import { BIOMES } from './config.js';

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function paletteAt(x) {
  const b = biomeAt(x);
  const A = BIOMES[b.index], B = BIOMES[b.next];
  const t = b.t * b.t * (3 - 2 * b.t);
  const p = {};
  for (const k of ['skyTop', 'skyBottom', 'sun', 'far', 'mid', 'near', 'dirt', 'dirtDark', 'rim', 'rimDark']) p[k] = mix(A[k], B[k], t);
  p.biomeMix = { index: b.index, next: b.next, t };
  p.name = t > 0.5 ? B.name : A.name;
  return p;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 800; this.h = 450; this.dpr = 1;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.w = w; this.h = h; this.dpr = dpr;
  }

  // zoom so ~900 world units are visible horizontally on wide screens, less tall screens adapt
  zoom() {
    const z = Math.min(this.w / 900, this.h / 480);
    return Math.max(0.55, Math.min(1.25, z));
  }

  draw(game) {
    const ctx = this.ctx;
    const run = game.run;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const cam = game.cam;
    const pal = paletteAt(run ? run.x : cam.x);
    this.drawSky(pal, game);
    this.drawParallax(pal, cam, game);
    if (run) {
      this.drawWorld(game, pal);
    }
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.5, game.flash)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (game.hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,40,40,${Math.min(0.35, game.hurtFlash)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  drawSky(pal, game) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, pal.skyTop);
    g.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
    // sun
    const sx = this.w * 0.78, sy = this.h * 0.2;
    const rg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 140);
    rg.addColorStop(0, pal.sun);
    rg.addColorStop(0.25, pal.sun);
    rg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(sx, sy, 140, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.sun;
    ctx.beginPath(); ctx.arc(sx, sy, 38, 0, Math.PI * 2); ctx.fill();
  }

  layer(cam, factor, baseY, amp, freq, color, seedOff, shape) {
    const ctx = this.ctx;
    const off = cam.x * factor;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, this.h);
    for (let sx = 0; sx <= this.w + 8; sx += 8) {
      const wx = sx + off;
      let y;
      if (shape === 'peaks') {
        const f = wx * freq;
        const tri = Math.abs((f - Math.floor(f)) - 0.5) * 2;
        y = baseY - (1 - tri) * amp - Math.sin(wx * freq * 0.37 + seedOff) * amp * 0.25;
      } else if (shape === 'mesa') {
        const n = Math.sin(wx * freq + seedOff) * 0.6 + Math.sin(wx * freq * 2.3 + seedOff * 2) * 0.4;
        const stepped = Math.round(n * 2.2) / 2.2;
        y = baseY - (stepped + 1) * amp * 0.5;
      } else {
        y = baseY - (Math.sin(wx * freq + seedOff) * 0.6 + Math.sin(wx * freq * 2.1 + seedOff * 1.7) * 0.4) * amp;
      }
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(this.w, this.h);
    ctx.closePath();
    ctx.fill();
  }

  drawParallax(pal, cam, game) {
    const ctx = this.ctx;
    const H = this.h;
    const bm = pal.biomeMix;
    // clouds
    const coff = cam.x * 0.08;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 7; i++) {
      const span = this.w + 300;
      let cx = ((i * 260 + hash(i) * 120 - coff - game.time * 8) % span + span) % span - 150;
      const cy = 40 + hash(i + 20) * H * 0.22;
      const s = 0.7 + hash(i + 40) * 0.7;
      ctx.beginPath();
      ctx.arc(cx, cy, 22 * s, 0, Math.PI * 2);
      ctx.arc(cx + 24 * s, cy - 10 * s, 28 * s, 0, Math.PI * 2);
      ctx.arc(cx + 52 * s, cy, 20 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // far mountains: draw both biomes blended by alpha
    const drawMountains = (idx, alpha) => {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const b = BIOMES[idx];
      if (idx === 0) this.layer(cam, 0.15, H * 0.55, H * 0.22, 0.0022, b.far, 1, 'peaks');
      else if (idx === 1) this.layer(cam, 0.15, H * 0.56, H * 0.24, 0.0016, b.far, 2, 'mesa');
      else this.layer(cam, 0.15, H * 0.58, H * 0.3, 0.002, b.far, 3, 'peaks');
      ctx.restore();
    };
    drawMountains(bm.index, 1);
    drawMountains(bm.next, bm.t);

    // snow caps on far peaks
    if (bm.index === 2 || (bm.next === 2 && bm.t > 0.3)) {
      ctx.save();
      ctx.globalAlpha = bm.index === 2 ? 1 - bm.t * (bm.next !== 2 ? 1 : 0) : bm.t;
      ctx.fillStyle = 'rgba(255,255,255,0.0)';
      ctx.restore();
    }

    const drawMid = (idx, alpha) => {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const b = BIOMES[idx];
      if (idx === 1) this.layer(cam, 0.35, H * 0.66, H * 0.16, 0.0024, b.mid, 5, 'mesa');
      else this.layer(cam, 0.35, H * 0.66, H * 0.14, 0.003, b.mid, 4, 'hill');
      this.drawMidProps(idx, cam, 0.35);
      ctx.restore();
    };
    drawMid(bm.index, 1);
    drawMid(bm.next, bm.t);

    const drawNear = (idx, alpha) => {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const b = BIOMES[idx];
      this.layer(cam, 0.6, H * 0.76, H * 0.09, 0.0035, b.near, 7, idx === 1 ? 'mesa' : 'hill');
      this.drawNearProps(idx, cam, 0.6, game);
      ctx.restore();
    };
    drawNear(bm.index, 1);
    drawNear(bm.next, bm.t);
  }

  propPositions(cam, factor, spacing, seed) {
    const off = cam.x * factor;
    const first = Math.floor(off / spacing) - 1;
    const out = [];
    for (let i = first; i < first + Math.ceil(this.w / spacing) + 3; i++) {
      const wx = i * spacing + hash(i + seed) * spacing * 0.6;
      out.push({ sx: wx - off, r: hash(i * 3.3 + seed), i });
    }
    return out;
  }

  drawMidProps(idx, cam, factor) {
    const ctx = this.ctx;
    const baseY = this.h * 0.64;
    for (const p of this.propPositions(cam, factor, 150, idx * 17)) {
      const s = 0.6 + p.r * 0.6;
      if (idx === 1) this.cactus(p.sx, baseY + 10, 34 * s, '#4f8a3a');
      else if (idx === 2) this.pine(p.sx, baseY + 14, 60 * s, '#2f5f4a', true);
      else this.pine(p.sx, baseY + 14, 56 * s, '#2f6b3a', false);
    }
  }

  drawNearProps(idx, cam, factor, game) {
    const ctx = this.ctx;
    const baseY = this.h * 0.75;
    for (const p of this.propPositions(cam, factor, 230, idx * 31 + 5)) {
      const s = 0.8 + p.r * 0.5;
      if (idx === 1) {
        if (p.r < 0.35) this.arch(p.sx, baseY + 12, s);
        else this.cactus(p.sx, baseY + 12, 52 * s, '#3f7a30');
      } else if (idx === 2) {
        this.pine(p.sx, baseY + 16, 90 * s, '#24503e', true);
      } else {
        if (p.r < 0.25) this.trailSign(p.sx, baseY + 16, s);
        else this.pine(p.sx, baseY + 16, 84 * s, '#2a6334', false);
      }
    }
  }

  pine(x, y, h, color, snowy) {
    const ctx = this.ctx;
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(x - h * 0.04, y - h * 0.15, h * 0.08, h * 0.15);
    ctx.fillStyle = color;
    for (let k = 0; k < 3; k++) {
      const top = y - h + k * h * 0.25;
      const half = h * (0.18 + k * 0.08);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + half, top + h * 0.38);
      ctx.lineTo(x - half, top + h * 0.38);
      ctx.closePath();
      ctx.fill();
      if (snowy) {
        ctx.fillStyle = '#f4f9ff';
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + half * 0.45, top + h * 0.17);
        ctx.lineTo(x - half * 0.45, top + h * 0.17);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = color;
      }
    }
  }

  cactus(x, y, h, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    const w = h * 0.22;
    const rr = (rx, ry, rw, rh) => {
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, Math.min(rw, rh) / 2);
      ctx.fill();
    };
    rr(x - w / 2, y - h, w, h);
    rr(x - w * 1.9, y - h * 0.7, w * 0.7, h * 0.35);
    rr(x - w * 1.9, y - h * 0.7, w * 1.6, w * 0.7);
    rr(x + w * 1.2, y - h * 0.82, w * 0.7, h * 0.42);
    rr(x + w * 0.3, y - h * 0.5, w * 1.6, w * 0.7);
  }

  arch(x, y, s) {
    const ctx = this.ctx;
    ctx.fillStyle = '#a34a30';
    ctx.beginPath();
    ctx.moveTo(x - 70 * s, y);
    ctx.lineTo(x - 66 * s, y - 80 * s);
    ctx.quadraticCurveTo(x, y - 120 * s, x + 66 * s, y - 80 * s);
    ctx.lineTo(x + 70 * s, y);
    ctx.lineTo(x + 42 * s, y);
    ctx.lineTo(x + 40 * s, y - 62 * s);
    ctx.quadraticCurveTo(x, y - 90 * s, x - 40 * s, y - 62 * s);
    ctx.lineTo(x - 42 * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,200,150,0.25)';
    ctx.fillRect(x - 66 * s, y - 80 * s, 12 * s, 80 * s);
  }

  trailSign(x, y, s) {
    const ctx = this.ctx;
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(x - 3 * s, y - 60 * s, 6 * s, 60 * s);
    ctx.fillStyle = '#a8703a';
    ctx.beginPath();
    ctx.moveTo(x - 30 * s, y - 58 * s);
    ctx.lineTo(x + 22 * s, y - 58 * s);
    ctx.lineTo(x + 32 * s, y - 50 * s);
    ctx.lineTo(x + 22 * s, y - 42 * s);
    ctx.lineTo(x - 30 * s, y - 42 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7a4a22';
    ctx.fillRect(x - 26 * s, y - 38 * s, 44 * s, 12 * s);
  }

  // world -> screen transform helpers
  toScreen(game, x, y) {
    const z = game.cam.zoom;
    return [this.w * 0.3 + (x - game.cam.x) * z + game.shakeX, this.groundScreenY(game) - (y - game.cam.y) * z + game.shakeY];
  }

  groundScreenY(game) {
    return this.h * (this.h > this.w ? 0.66 : 0.72);
  }

  drawWorld(game, pal) {
    const ctx = this.ctx;
    const run = game.run;
    const z = game.cam.zoom;

    // terrain
    const left = game.cam.x - (this.w * 0.3) / z - 40;
    const right = game.cam.x + (this.w * 0.7) / z + 40;
    const step = 6 / z;
    const pts = [];
    for (let x = left; x <= right; x += step) {
      const y = terrainHeight(x) + (run ? rampLift(run, x) : 0);
      pts.push([x, y]);
    }
    ctx.beginPath();
    let p0 = this.toScreen(game, pts[0][0], pts[0][1]);
    ctx.moveTo(p0[0], p0[1]);
    for (const [x, y] of pts) {
      const p = this.toScreen(game, x, y);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.lineTo(this.w + 10, this.h + 10);
    ctx.lineTo(-10, this.h + 10);
    ctx.closePath();
    const topP = this.toScreen(game, 0, game.cam.y + 120);
    const g = ctx.createLinearGradient(0, topP[1] - 60, 0, this.h);
    g.addColorStop(0, pal.dirt);
    g.addColorStop(1, pal.dirtDark);
    ctx.fillStyle = g;
    ctx.fill();

    // dirt texture pebbles
    ctx.save();
    ctx.clip();
    const firstPeb = Math.floor(left / 34);
    for (let i = firstPeb; i < firstPeb + (right - left) / 34 + 2; i++) {
      for (let k = 0; k < 3; k++) {
        const px = i * 34 + hash(i * 7 + k) * 34;
        const depth = 14 + hash(i * 11 + k * 3) * 220;
        const py = terrainHeight(px) - depth;
        const p = this.toScreen(game, px, py);
        ctx.fillStyle = k === 0 ? 'rgba(255,220,170,0.18)' : 'rgba(40,20,10,0.18)';
        ctx.beginPath();
        ctx.ellipse(p[0], p[1], (2 + hash(i + k) * 3) * z, (1.5 + hash(i - k) * 2) * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // strata lines
    ctx.strokeStyle = 'rgba(40,20,10,0.12)';
    ctx.lineWidth = 3 * z;
    for (const d of [60, 130]) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const p = this.toScreen(game, x, y - d - Math.sin(x * 0.01) * 6);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      });
      ctx.stroke();
    }
    ctx.restore();

    // rim (grass / rock / snow)
    ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.rimDark;
    ctx.lineWidth = 16 * z;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const p = this.toScreen(game, x, y - 4);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.stroke();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 10 * z;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const p = this.toScreen(game, x, y);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.stroke();

    // objects
    for (const o of run.level.objects) {
      if (o.x + o.w < left || o.x > right) continue;
      this.drawObject(game, o, pal);
    }
    if (run.level.mode === 'checkpoint' && run.level.finishX < right) this.drawFinish(game);

    for (const p of run.level.pickups) {
      if (p.taken || p.x < left || p.x > right) continue;
      this.drawPickup(game, p);
    }

    this.drawParticles(game);
    this.drawBike(game, run, game.bikeColors);
    this.drawPopups(game);
    if (run.boostTimer > 0) this.drawSpeedLines(game);
  }

  drawObject(game, o, pal) {
    const ctx = this.ctx;
    const z = game.cam.zoom;
    const g = terrainHeight(o.x + o.w / 2);
    const [sx, sy] = this.toScreen(game, o.x, g);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, z);
    if (o.smashed) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#5a4636';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(6 + i * (o.w / 4), -3, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    const w = o.w, h = o.h;
    switch (o.type) {
      case 'rock': case 'double': case 'mossy': {
        const drawRock = (rx, rw, rh, mossy) => {
          ctx.fillStyle = mossy ? '#6f6a62' : '#8a8178';
          ctx.strokeStyle = '#4d4740';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(rx, 0);
          ctx.lineTo(rx + rw * 0.08, -rh * 0.55);
          ctx.lineTo(rx + rw * 0.3, -rh * (mossy ? 1 : 0.9));
          ctx.lineTo(rx + rw * 0.5, -rh * 0.8);
          ctx.lineTo(rx + rw * 0.72, -rh);
          ctx.lineTo(rx + rw * 0.95, -rh * 0.5);
          ctx.lineTo(rx + rw, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.moveTo(rx + rw * 0.3, -rh * 0.85);
          ctx.lineTo(rx + rw * 0.5, -rh * 0.72);
          ctx.lineTo(rx + rw * 0.36, -rh * 0.45);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40,30,20,0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rx + rw * 0.6, -rh * 0.6);
          ctx.lineTo(rx + rw * 0.55, -rh * 0.25);
          ctx.stroke();
          if (mossy) {
            ctx.fillStyle = '#5faa3c';
            ctx.beginPath();
            ctx.ellipse(rx + rw * 0.5, -rh * 0.86, rw * 0.32, rh * 0.14, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        };
        if (o.type === 'double') { drawRock(0, w * 0.55, h * 0.85, false); drawRock(w * 0.45, w * 0.55, h, false); }
        else drawRock(0, w, h, o.type === 'mossy');
        break;
      }
      case 'log': {
        const grd = ctx.createLinearGradient(0, -h, 0, 0);
        grd.addColorStop(0, '#a8703a');
        grd.addColorStop(1, '#6b4423');
        ctx.fillStyle = grd;
        ctx.strokeStyle = '#4a2e16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(0, -h, w, h, 8);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(60,30,10,0.45)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(10, -h + 7 + i * 7);
          ctx.bezierCurveTo(w * 0.3, -h + 4 + i * 7, w * 0.6, -h + 10 + i * 7, w - 18, -h + 6 + i * 7);
          ctx.stroke();
        }
        // cut end rings
        ctx.fillStyle = '#d9a86a';
        ctx.beginPath(); ctx.ellipse(w - 6, -h / 2, 6, h / 2 - 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#8a5a2a';
        ctx.beginPath(); ctx.ellipse(w - 6, -h / 2, 3, h / 4, 0, 0, Math.PI * 2); ctx.stroke();
        // stub branch
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(w * 0.4, -h - 10, 8, 12);
        break;
      }
      case 'barrier': {
        ctx.fillStyle = '#555';
        ctx.fillRect(4, -h * 0.5, 5, h * 0.5);
        ctx.fillRect(w - 9, -h * 0.5, 5, h * 0.5);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, -h, w, h * 0.55);
        ctx.clip();
        ctx.fillStyle = '#ff8a1a';
        ctx.fillRect(0, -h, w, h * 0.55);
        ctx.fillStyle = '#fff';
        for (let i = -1; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 16, 0);
          ctx.lineTo(i * 16 + 8, 0);
          ctx.lineTo(i * 16 + 8 + h * 0.55, -h);
          ctx.lineTo(i * 16 + h * 0.55, -h);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -h, w, h * 0.55);
        // little warning lamp
        ctx.fillStyle = Math.sin(game.time * 8) > 0 ? '#ffe14a' : '#b8860b';
        ctx.beginPath(); ctx.arc(w / 2, -h - 5, 5, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'cone': {
        ctx.fillStyle = '#ff6a1a';
        ctx.beginPath();
        ctx.moveTo(w / 2, -h);
        ctx.lineTo(w * 0.85, -4);
        ctx.lineTo(w * 0.15, -4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(w * 0.36, -h * 0.55);
        ctx.lineTo(w * 0.64, -h * 0.55);
        ctx.lineTo(w * 0.7, -h * 0.38);
        ctx.lineTo(w * 0.3, -h * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e05510';
        ctx.fillRect(0, -5, w, 5);
        break;
      }
      case 'mud': {
        ctx.fillStyle = '#4a3322';
        ctx.beginPath();
        ctx.ellipse(w / 2, -1, w / 2, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(150,110,70,0.55)';
        ctx.beginPath();
        ctx.ellipse(w * 0.4, -2, w * 0.22, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        // warning bubbles
        ctx.fillStyle = 'rgba(120,80,50,0.7)';
        const b = (game.time * 1.5) % 1;
        ctx.beginPath(); ctx.arc(w * 0.65, -4 - b * 8, 3 * (1 - b) + 1, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'weed': {
        ctx.save();
        ctx.translate(w / 2, -h / 2);
        ctx.rotate(o.spin || 0);
        ctx.strokeStyle = '#b08a4a';
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, h * 0.38, a, a + 2.2);
          ctx.stroke();
        }
        ctx.strokeStyle = '#8a6a34';
        ctx.beginPath(); ctx.arc(0, 0, h * 0.22, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ramp': {
        ctx.fillStyle = '#b5793a';
        ctx.strokeStyle = '#5a3a1a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const yy = terrainHeight(o.x + t * w) - g + h * t * t;
          ctx.lineTo(t * w, -yy);
        }
        ctx.lineTo(w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // planks
        ctx.strokeStyle = 'rgba(60,30,10,0.4)';
        ctx.lineWidth = 2;
        for (let i = 1; i < 6; i++) {
          const t = i / 6;
          const yy = terrainHeight(o.x + t * w) - g + h * t * t;
          ctx.beginPath(); ctx.moveTo(t * w, -yy); ctx.lineTo(t * w, 0); ctx.stroke();
        }
        // yellow edge stripe
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const yy = terrainHeight(o.x + t * w) - g + h * t * t;
          if (i === 0) ctx.moveTo(0, -yy); else ctx.lineTo(t * w, -yy);
        }
        ctx.stroke();
        // support leg
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(w - 12, -h, 8, h);
        break;
      }
      case 'pad': {
        ctx.fillStyle = '#1b2a44';
        ctx.beginPath();
        ctx.roundRect(0, -8, w, 10, 4);
        ctx.fill();
        const shift = (game.time * 60) % 24;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, -8, w, 10); ctx.clip();
        for (let i = -1; i < 6; i++) {
          const cx = i * 24 + shift;
          ctx.strokeStyle = i % 2 === 0 ? '#3ff2ff' : '#ffb03f';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(cx, -6);
          ctx.lineTo(cx + 8, -3);
          ctx.lineTo(cx, 0);
          ctx.stroke();
        }
        ctx.restore();
        ctx.shadowColor = '#3ff2ff';
        ctx.shadowBlur = 12;
        ctx.strokeStyle = 'rgba(63,242,255,0.8)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -8, w, 10);
        break;
      }
    }

    // warning marker before hazards
    const hazard = ['rock', 'double', 'mossy', 'log', 'barrier', 'cone', 'weed', 'mud'].includes(o.type);
    if (hazard && !o.cleared && !o.hit) {
      const bob = Math.sin(game.time * 6 + o.id) * 3;
      ctx.fillStyle = o.type === 'mud' ? '#8a5a2a' : '#ff3b3b';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w / 2, -h - 34 + bob);
      ctx.lineTo(w / 2 + 13, -h - 12 + bob);
      ctx.lineTo(w / 2 - 13, -h - 12 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', w / 2, -h - 15 + bob);
    }
    ctx.restore();
  }

  drawFinish(game) {
    const ctx = this.ctx;
    const run = game.run;
    const z = game.cam.zoom;
    const fx = run.level.finishX;
    const g = terrainHeight(fx);
    const [sx, sy] = this.toScreen(game, fx, g);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, z);
    ctx.fillStyle = '#eee';
    ctx.fillRect(-4, -190, 8, 190);
    ctx.fillRect(116, -190, 8, 190);
    ctx.fillStyle = '#e33';
    ctx.fillRect(-4, -190, 8, 20);
    ctx.fillRect(116, -190, 8, 20);
    const cols = 10, rows = 3, cw = 12, ch = 12;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(c * cw, -186 + r * ch, cw, ch);
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FINISH', 60, -196);
    ctx.restore();
  }

  drawPickup(game, p) {
    const ctx = this.ctx;
    const z = game.cam.zoom;
    const [sx, sy] = this.toScreen(game, p.x, p.y + Math.sin(game.time * 3 + p.id) * 3);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, z);
    if (p.type === 'coin') {
      const sq = Math.abs(Math.cos(game.time * 4 + p.x * 0.01));
      ctx.fillStyle = '#c88a00';
      ctx.beginPath(); ctx.ellipse(1.5, 1.5, 13 * sq + 1, 13, 0, 0, Math.PI * 2); ctx.fill();
      const grd = ctx.createRadialGradient(-3, -3, 2, 0, 0, 14);
      grd.addColorStop(0, '#fff6a8');
      grd.addColorStop(0.6, '#ffd23f');
      grd.addColorStop(1, '#f0a500');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.ellipse(0, 0, 13 * sq + 0.5, 13, 0, 0, Math.PI * 2); ctx.fill();
      if (sq > 0.4) {
        ctx.fillStyle = '#b87800';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, 1);
      }
    } else {
      ctx.shadowBlur = 14;
      if (p.type === 'nitro') {
        ctx.shadowColor = '#3ff2ff';
        ctx.fillStyle = '#1f8fff';
        ctx.beginPath(); ctx.roundRect(-11, -18, 22, 34, 5); ctx.fill();
        ctx.fillStyle = '#dfefff';
        ctx.fillRect(-5, -24, 10, 7);
        ctx.fillStyle = '#ffe14a';
        ctx.beginPath();
        ctx.moveTo(2, -13); ctx.lineTo(-6, 1); ctx.lineTo(0, 1); ctx.lineTo(-3, 12); ctx.lineTo(7, -3); ctx.lineTo(1, -3);
        ctx.closePath(); ctx.fill();
      } else if (p.type === 'magnet') {
        ctx.shadowColor = '#ff4a6a';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#e3243b';
        ctx.beginPath(); ctx.arc(0, -2, 11, Math.PI, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-11, -2); ctx.lineTo(-11, 10); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(11, -2); ctx.lineTo(11, 10); ctx.stroke();
        ctx.strokeStyle = '#dfefff';
        ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(-11, 11); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(11, 6); ctx.lineTo(11, 11); ctx.stroke();
      } else if (p.type === 'shield') {
        ctx.shadowColor = '#7dffb0';
        ctx.fillStyle = '#2fd27a';
        ctx.beginPath();
        ctx.moveTo(0, -17); ctx.lineTo(15, -10); ctx.lineTo(13, 6); ctx.quadraticCurveTo(8, 15, 0, 18);
        ctx.quadraticCurveTo(-8, 15, -13, 6); ctx.lineTo(-15, -10); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✚', 0, 6);
      }
    }
    ctx.restore();
  }

  drawParticles(game) {
    const ctx = this.ctx;
    const z = game.cam.zoom;
    for (const p of game.particles) {
      const [sx, sy] = this.toScreen(game, p.x, p.y);
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a * (p.alpha ?? 1);
      if (p.kind === 'flame') {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(sx, sy, p.size * z * (0.4 + a * 0.6), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.fillRect(sx - 2 * z, sy - 2 * z, 4 * z, 4 * z);
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-4 * z, -2 * z, 8 * z, 4 * z);
        ctx.restore();
      } else if (p.kind === 'chunk') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * z / 2, -p.size * z / 2, p.size * z, p.size * z);
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(sx, sy, p.size * z * (1.4 - a * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawPopups(game) {
    const ctx = this.ctx;
    for (const p of game.popups) {
      const [sx, sy] = this.toScreen(game, p.x, p.y);
      const a = Math.max(0, Math.min(1, p.life / 0.4));
      ctx.globalAlpha = a;
      ctx.font = `900 ${p.big ? 30 : 22}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(40,20,0,0.8)';
      ctx.strokeText(p.text, sx, sy);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  drawSpeedLines(game) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const yy = hash(i * 3.1) * this.h;
      const xx = ((hash(i * 7.7) * this.w - game.time * 1800) % (this.w + 200) + this.w + 200) % (this.w + 200) - 100;
      const len = 60 + hash(i) * 120;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + len, yy); ctx.stroke();
    }
  }

  // Draw the bike in local coordinates: origin at ground contact under the bike center, y up.
  drawBike(game, run, colors) {
    const ctx = this.ctx;
    const z = game.cam.zoom;
    const [sx, sy] = this.toScreen(game, run.x, run.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, -z); // y up locally
    ctx.rotate(run.angle);
    if (run.invincible > 0 && !run.over && Math.floor(game.time * 14) % 2 === 0) ctx.globalAlpha = 0.45;

    const c = colors;
    const susp = run.suspension * 5; // + = compressed? we treat positive as squashed
    const R = WHEEL_R;
    const rear = -WHEEL_BASE / 2, front = WHEEL_BASE / 2;
    const lift = 0; 

    // shadow
    ctx.save();
    ctx.rotate(-run.angle);
    ctx.scale(1, -1);
    const air = Math.max(0, run.y - terrainHeight(run.x));
    ctx.fillStyle = `rgba(0,0,0,${Math.max(0.08, 0.3 - air / 900)})`;
    ctx.beginPath();
    ctx.ellipse(0, 4 / 1 + Math.min(air, 200) , 46 * (1 - Math.min(air, 300) / 700), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const wheel = (wx) => {
      ctx.save();
      ctx.translate(wx, R);
      // tire
      ctx.fillStyle = '#1d1d22';
      ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      // tread ticks
      ctx.fillStyle = '#3a3a42';
      for (let i = 0; i < 14; i++) {
        const a = run.wheelSpin + (i / 14) * Math.PI * 2;
        ctx.save(); ctx.rotate(a); ctx.fillRect(R - 4, -1.6, 4, 3.2); ctx.restore();
      }
      // rim
      ctx.fillStyle = '#c9ced6';
      ctx.beginPath(); ctx.arc(0, 0, R - 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a2a30';
      ctx.beginPath(); ctx.arc(0, 0, R - 7, 0, Math.PI * 2); ctx.fill();
      // spokes
      ctx.strokeStyle = '#e6e9ee';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) {
        const a = run.wheelSpin * 1.0 + (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (R - 6), Math.sin(a) * (R - 6));
        ctx.stroke();
      }
      ctx.fillStyle = c.accent;
      ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };

    wheel(rear);

    // swingarm & rear shock (spring compresses with suspension)
    ctx.strokeStyle = '#9aa0aa';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(rear, R); ctx.lineTo(-6, R + 12 - susp * 0.5); ctx.stroke();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const shTop = R + 30 - susp;
    ctx.moveTo(-8, R + 12 - susp * 0.5);
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      ctx.lineTo(-8 + (i % 2 ? 4 : -4), R + 12 - susp * 0.5 + t * (shTop - R - 12 + susp * 0.5));
    }
    ctx.stroke();

    // exhaust pipe + smoke handled by particles; draw pipe
    ctx.strokeStyle = '#b8bcc4';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(4, R + 14);
    ctx.quadraticCurveTo(-14, R + 12, -30, R + 20);
    ctx.lineTo(-40, R + 24);
    ctx.stroke();
    ctx.fillStyle = '#555';
    ctx.fillRect(-44, R + 21, 5, 6);

    // frame
    ctx.fillStyle = c.bodyDark;
    ctx.beginPath();
    ctx.moveTo(-24, R + 8);
    ctx.lineTo(18, R + 8);
    ctx.lineTo(24, R + 24);
    ctx.lineTo(-20, R + 28);
    ctx.closePath();
    ctx.fill();
    // engine block
    ctx.fillStyle = '#6d727c';
    ctx.fillRect(-10, R + 6, 20, 14);
    ctx.strokeStyle = '#3d4148';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-8, R + 9 + i * 4); ctx.lineTo(8, R + 9 + i * 4); ctx.stroke(); }

    // body plastics: tank and seat
    const bodyGrad = ctx.createLinearGradient(0, R + 20, 0, R + 44);
    bodyGrad.addColorStop(0, c.body);
    bodyGrad.addColorStop(1, c.bodyDark);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-30, R + 30 - susp * 0.3);
    ctx.quadraticCurveTo(-34, R + 40, -18, R + 40);
    ctx.lineTo(4, R + 38);
    ctx.quadraticCurveTo(22, R + 46, 26, R + 34);
    ctx.lineTo(20, R + 24);
    ctx.lineTo(-26, R + 24);
    ctx.closePath();
    ctx.fill();
    // number plate
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect(-30, R + 27, 13, 11, 2); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.save(); ctx.scale(1, -1); ctx.textAlign = 'center'; ctx.fillText('7', -23.5, -(R + 30)); ctx.restore();
    // seat
    ctx.fillStyle = '#22242a';
    ctx.beginPath(); ctx.roundRect(-30, R + 36, 26, 6, 3); ctx.fill();
    // accent stripe
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-16, R + 30); ctx.lineTo(16, R + 30); ctx.stroke();

    // front fork with compression
    ctx.strokeStyle = '#d0a030';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(front, R); ctx.lineTo(front - 8, R + 20 - susp); ctx.stroke();
    ctx.strokeStyle = '#e6e9ee';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(front - 8, R + 18 - susp); ctx.lineTo(front - 14, R + 44); ctx.stroke();
    // front fender
    ctx.strokeStyle = c.body;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(front, R, R + 5, 0.3, Math.PI - 0.6); ctx.stroke();

    wheel(front);

    // handlebars
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(front - 14, R + 44); ctx.lineTo(front - 20, R + 48); ctx.lineTo(front - 8, R + 50); ctx.stroke();
    ctx.fillStyle = c.accent;
    ctx.fillRect(front - 9, R + 48, 5, 4);
    // headlight plate
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect(front - 12, R + 30, 8, 14, 2); ctx.fill();

    // ---- rider ----
    const crashed = run.crashPose > 0;
    const lean = run.lean + (crashed ? 0.9 : 0);
    ctx.save();
    ctx.translate(-8, R + 40);
    ctx.rotate(lean);
    // legs
    ctx.strokeStyle = '#2b3a66';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(4, -12); ctx.lineTo(0, -24); ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.fillRect(-6, -28, 14, 6);
    // torso
    ctx.fillStyle = c.body;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(-4, 24);
    ctx.lineTo(12, 20);
    ctx.lineTo(8, -2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c.accent;
    ctx.fillRect(-8, 8, 18, 4);
    // scarf fluttering
    const sp = Math.min(1, run.vx / 500);
    const flut = Math.sin(game.time * (10 + sp * 14)) * (3 + sp * 5);
    ctx.fillStyle = '#ff4a3a';
    ctx.beginPath();
    ctx.moveTo(-2, 21);
    ctx.quadraticCurveTo(-20 - sp * 10, 24 + flut, -36 - sp * 16, 18 + flut * 1.6);
    ctx.quadraticCurveTo(-22 - sp * 8, 16 + flut * 0.6, -4, 15);
    ctx.closePath();
    ctx.fill();
    // arm to handlebars
    ctx.strokeStyle = c.bodyDark;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(6, 17); ctx.lineTo(22, 10); ctx.lineTo(front - 8 + 8 - 6, 8); ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(front - 6, 8, 3.5, 0, Math.PI * 2); ctx.fill();
    // helmet
    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.arc(4, 32, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c.bodyDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // visor
    ctx.fillStyle = '#1b2b4a';
    ctx.beginPath();
    ctx.moveTo(6, 36); ctx.lineTo(17, 34); ctx.lineTo(16, 27); ctx.lineTo(6, 28);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(120,220,255,0.6)';
    ctx.fillRect(9, 32, 5, 2);
    // helmet stripe
    ctx.strokeStyle = c.body;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(4, 32, 9, 1.2, 2.6); ctx.stroke();
    ctx.restore();

    // shield bubble
    if (run.shield) {
      ctx.strokeStyle = 'rgba(90,255,170,0.9)';
      ctx.fillStyle = 'rgba(90,255,170,0.15)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 44, 58, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (run.boostTimer > 0) {
      ctx.strokeStyle = 'rgba(63,242,255,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 44, 56 + Math.sin(game.time * 20) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}
