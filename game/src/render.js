// All canvas drawing for a live match: sunlit stadium, striped pitch with
// full markings, little kit-wearing players with shadows, the ball with its
// height, and the cream-card HUD (scoreboard, clock, quests, intent panel).
import { INTENT_STATES, PITCH, PLAYER_TEAM, STAGE, VIEW } from './config.js';
import { clamp, clockText } from './rng.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const font = (size, weight = 700) => `${weight} ${size}px ${FONT}`;

/** World metres -> screen pixels, with a gentle perspective squeeze. */
export function project(x, y) {
  const t = clamp(y / PITCH.width, 0, 1);
  const inset = STAGE.farInset * (1 - t);
  const left = STAGE.left + inset;
  const width = (STAGE.right - STAGE.left) - inset * 2;
  return {
    x: left + (x / PITCH.length) * width,
    y: STAGE.top + Math.pow(t, 1.08) * (STAGE.bottom - STAGE.top),
    scale: 0.78 + t * 0.42,
  };
}

export function unproject(sx, sy) {
  // Invert project() approximately by scanning t, then solving x.
  let bestT = 0; let bestErr = Infinity;
  for (let t = 0; t <= 1.001; t += 0.01) {
    const y = STAGE.top + Math.pow(t, 1.08) * (STAGE.bottom - STAGE.top);
    const err = Math.abs(y - sy);
    if (err < bestErr) { bestErr = err; bestT = t; }
  }
  const inset = STAGE.farInset * (1 - bestT);
  const left = STAGE.left + inset;
  const width = (STAGE.right - STAGE.left) - inset * 2;
  return {
    x: clamp(((sx - left) / width) * PITCH.length, 0, PITCH.length),
    y: clamp(bestT * PITCH.width, 0, PITCH.width),
  };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function card(ctx, x, y, w, h, fill = 'rgba(255,250,238,0.94)') {
  ctx.save();
  ctx.shadowColor = 'rgba(20,40,20,0.35)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 12);
  ctx.strokeStyle = 'rgba(30,50,30,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Deterministic crowd dots, generated once.
const CROWD = (() => {
  const dots = [];
  let s = 1234567;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const palette = ['#f4d35e', '#ee964b', '#faf0ca', '#0d3b66', '#e23b3b', '#ffffff', '#7fb069', '#f2c79b'];
  for (let row = 0; row < 7; row++) {
    for (let i = 0; i < 150; i++) {
      dots.push({
        x: 30 + rnd() * 1220,
        y: 52 + row * 13 + rnd() * 6,
        c: palette[Math.floor(rnd() * palette.length)],
        phase: rnd() * 6.28,
      });
    }
  }
  return dots;
})();

export function drawStadium(ctx, m, time) {
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, 170);
  sky.addColorStop(0, '#7ec8f7');
  sky.addColorStop(1, '#cdeffd');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Sun.
  ctx.fillStyle = 'rgba(255,236,160,0.9)';
  ctx.beginPath(); ctx.arc(1180, 44, 30, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,248,200,0.45)';
  ctx.beginPath(); ctx.arc(1180, 44, 48, 0, 6.29); ctx.fill();
  // Clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [[180, 36, 1], [520, 24, 0.7], [900, 40, 0.85]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 15 * s, 0, 0, 6.29);
    ctx.ellipse(cx + 34 * s, cy + 4 * s, 38 * s, 12 * s, 0, 0, 6.29);
    ctx.fill();
  }
  // Stand roof + crowd bowl.
  ctx.fillStyle = '#274156';
  ctx.fillRect(0, 34, VIEW.width, 16);
  ctx.fillStyle = '#f4d35e';
  ctx.font = font(13, 800);
  ctx.textAlign = 'center';
  ctx.fillText('★  GOLDEN BOOT CUP  ★  HARBOUR CITY  ★  EST. 1927  ★', 640, 47);
  const stand = ctx.createLinearGradient(0, 50, 0, 150);
  stand.addColorStop(0, '#3d5a73');
  stand.addColorStop(1, '#2c4356');
  ctx.fillStyle = stand;
  ctx.fillRect(0, 50, VIEW.width, 102);
  const bounce = m ? m.crowd * 3.2 : 1;
  for (const d of CROWD) {
    const hop = Math.abs(Math.sin(time * 5 + d.phase)) * bounce;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - hop, 3.1, 0, 6.29);
    ctx.fill();
  }
  // Banners in the stand.
  ctx.font = font(15, 800);
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20,40,55,0.75)';
  ctx.strokeText('COME ON HARBOUR!', 300, 140);
  ctx.fillText('COME ON HARBOUR!', 300, 140);
  const awayLabel = m ? m.round.name.toUpperCase() + ' AWAY END' : 'AWAY END';
  ctx.strokeText(awayLabel, 980, 140);
  ctx.fillText(awayLabel, 980, 140);
  // Ad boards along the far touchline.
  const boards = [['POPPY COLA', '#e23b3b'], ['HARBOUR AIR', '#14619f'], ['BOOT & CO', '#20242c'], ['SUNNY TEA', '#e8a013'], ['PIER PIES', '#7a1f2b'], ['GOLDEN BOOT', '#0e9f6e']];
  boards.forEach(([label, color], i) => {
    const x = 92 + i * 184;
    ctx.fillStyle = color;
    rr(ctx, x, 148, 176, 20, 3); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = font(12, 800);
    ctx.fillText(label, x + 88, 162);
  });
  // Floodlight pylons.
  for (const fx of [36, 1244]) {
    ctx.strokeStyle = '#5a6b7a';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(fx, 168); ctx.lineTo(fx, 66); ctx.stroke();
    ctx.fillStyle = '#33424f';
    rr(ctx, fx - 17, 44, 34, 24, 3); ctx.fill();
    ctx.fillStyle = '#fff6c9';
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      ctx.beginPath(); ctx.arc(fx - 10 + c * 10, 51 + r * 10, 3.4, 0, 6.29); ctx.fill();
    }
  }
}

export function drawPitch(ctx, m) {
  // Apron.
  ctx.fillStyle = '#3f9e4d';
  ctx.fillRect(0, 168, VIEW.width, VIEW.height - 168);
  // Mowing stripes, following the perspective.
  for (let i = 0; i < 10; i++) {
    const x0 = i * 10; const x1 = x0 + 10;
    const a = project(x0, 0); const b = project(x1, 0);
    const c = project(x1, PITCH.width); const d = project(x0, PITCH.width);
    ctx.fillStyle = i % 2 ? '#4cb85c' : '#43aa52';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath(); ctx.fill();
  }
  const line = (pts, width = 2.4) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const p = project(x, y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  };
  const W = PITCH.width; const L = PITCH.length;
  line([[0, 0], [L, 0], [L, W], [0, W], [0, 0]], 3);
  line([[50, 0], [50, W]]);
  // Centre circle + spot.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let a = 0; a <= 6.3; a += 0.15) {
    const p = project(50 + Math.cos(a) * PITCH.circleR, 32 + Math.sin(a) * PITCH.circleR);
    if (a === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  spot(ctx, 50, 32);
  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : L;
    const dir = side === 0 ? 1 : -1;
    const bx = gx + dir * PITCH.boxDepth;
    line([[gx, 32 - PITCH.boxWidth / 2], [bx, 32 - PITCH.boxWidth / 2], [bx, 32 + PITCH.boxWidth / 2], [gx, 32 + PITCH.boxWidth / 2]]);
    const sx = gx + dir * PITCH.sixDepth;
    line([[gx, 32 - PITCH.sixWidth / 2], [sx, 32 - PITCH.sixWidth / 2], [sx, 32 + PITCH.sixWidth / 2], [gx, 32 + PITCH.sixWidth / 2]]);
    spot(ctx, gx + dir * PITCH.spotDist, 32);
    drawGoal(ctx, m, gx, dir);
  }
  // Corner flags.
  for (const [cx, cy] of [[0, 0], [L, 0], [0, W], [L, W]]) {
    const p = project(cx, cy);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 16 * p.scale); ctx.stroke();
    ctx.fillStyle = '#e23b3b';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 16 * p.scale);
    ctx.lineTo(p.x + 10 * p.scale, p.y - 12.5 * p.scale);
    ctx.lineTo(p.x, p.y - 9 * p.scale);
    ctx.closePath(); ctx.fill();
  }
}

function spot(ctx, x, y) {
  const p = project(x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y, 3.4 * p.scale, 2 * p.scale, 0, 0, 6.29); ctx.fill();
}

function drawGoal(ctx, m, gx, dir) {
  const top = project(gx, 32 - PITCH.goalWidth / 2);
  const bot = project(gx, 32 + PITCH.goalWidth / 2);
  const backTop = project(gx - dir * PITCH.goalDepth, 32 - PITCH.goalWidth / 2);
  const backBot = project(gx - dir * PITCH.goalDepth, 32 + PITCH.goalWidth / 2);
  const h = 34 * top.scale;
  const ripple = m && ((gx === 0 && m.lastScorerTeam === 1) || (gx === PITCH.length && m.lastScorerTeam === 0))
    ? Math.sin(m.time * 22) * 5 * m.netRipple : 0;
  // Net.
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - h);
  ctx.lineTo(backTop.x + ripple * dir, backTop.y - h * 0.8);
  ctx.lineTo(backBot.x + ripple * dir, backBot.y - h * 0.8);
  ctx.lineTo(bot.x, bot.y - h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    ctx.beginPath();
    ctx.moveTo(top.x + (bot.x - top.x) * t, top.y + (bot.y - top.y) * t - h);
    ctx.lineTo(backTop.x + (backBot.x - backTop.x) * t + ripple * dir, backTop.y + (backBot.y - backTop.y) * t - h * 0.8);
    ctx.stroke();
  }
  // Posts and bar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y); ctx.lineTo(top.x, top.y - h);
  ctx.lineTo(bot.x, bot.y - h); ctx.lineTo(bot.x, bot.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

export function drawPlayer(ctx, m, p, isActive) {
  const pos = project(p.x, p.y);
  const s = pos.scale;
  const run = clamp(p.speedNow / 8, 0, 1);
  const bob = Math.abs(Math.sin(p.anim)) * 3 * run * s;
  const celebrate = p.celebrating > 0;
  const jump = celebrate ? Math.abs(Math.sin(p.anim * 0.9)) * 9 * s : 0;
  const kit = p.team === 0 ? PLAYER_TEAM : m.round;
  const shirt = p.role === 'GK' ? kit.keeper : kit.shirt;
  const shirtDark = p.role === 'GK' ? kit.keeper : kit.shirtDark;
  // Shadow.
  ctx.fillStyle = 'rgba(15,50,20,0.35)';
  ctx.beginPath();
  ctx.ellipse(pos.x + 3 * s, pos.y + 2, 11 * s, 4 * s, 0, 0, 6.29);
  ctx.fill();
  // Active ring + arrow.
  if (isActive) {
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 15 * s, 6 * s, 0, 0, 6.29);
    ctx.stroke();
    const ay = pos.y - 52 * s + Math.sin(m.time * 6) * 3;
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(pos.x - 7, ay); ctx.lineTo(pos.x + 7, ay); ctx.lineTo(pos.x, ay + 9);
    ctx.closePath(); ctx.fill();
  }
  const baseY = pos.y - bob - jump;
  const legSwing = Math.sin(p.anim) * 8 * run * s;
  const lunge = (p.lungeT ?? 0) > 0 ? 6 * s : 0;
  const fx = Math.cos(p.face); const fy = Math.sin(p.face);
  // Legs.
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 4.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pos.x - 3 * s, baseY - 13 * s);
  ctx.lineTo(pos.x - 3 * s + legSwing + fx * lunge, baseY);
  ctx.moveTo(pos.x + 3 * s, baseY - 13 * s);
  ctx.lineTo(pos.x + 3 * s - legSwing + fx * lunge, baseY);
  ctx.stroke();
  // Socks.
  ctx.strokeStyle = kit.socks;
  ctx.lineWidth = 4.6 * s;
  ctx.beginPath();
  ctx.moveTo(pos.x - 3 * s + legSwing * 0.75, baseY - 4.5 * s);
  ctx.lineTo(pos.x - 3 * s + legSwing + fx * lunge, baseY);
  ctx.moveTo(pos.x + 3 * s - legSwing * 0.75, baseY - 4.5 * s);
  ctx.lineTo(pos.x + 3 * s - legSwing + fx * lunge, baseY);
  ctx.stroke();
  // Shorts.
  ctx.fillStyle = kit.shorts;
  rr(ctx, pos.x - 7.5 * s, baseY - 19 * s, 15 * s, 8 * s, 2.5 * s);
  ctx.fill();
  // Arms.
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 3.8 * s;
  const armSwing = Math.sin(p.anim) * 6 * run * s;
  ctx.beginPath();
  if (celebrate) {
    ctx.moveTo(pos.x - 7 * s, baseY - 30 * s); ctx.lineTo(pos.x - 12 * s, baseY - 44 * s);
    ctx.moveTo(pos.x + 7 * s, baseY - 30 * s); ctx.lineTo(pos.x + 12 * s, baseY - 44 * s);
  } else if (p.role === 'GK') {
    ctx.moveTo(pos.x - 7 * s, baseY - 30 * s); ctx.lineTo(pos.x - 13 * s, baseY - 24 * s);
    ctx.moveTo(pos.x + 7 * s, baseY - 30 * s); ctx.lineTo(pos.x + 13 * s, baseY - 24 * s);
  } else {
    ctx.moveTo(pos.x - 7 * s, baseY - 30 * s); ctx.lineTo(pos.x - 9 * s - armSwing * 0.6, baseY - 19 * s);
    ctx.moveTo(pos.x + 7 * s, baseY - 30 * s); ctx.lineTo(pos.x + 9 * s + armSwing * 0.6, baseY - 19 * s);
  }
  ctx.stroke();
  // Shirt with a darker side panel and the number.
  ctx.fillStyle = shirt;
  rr(ctx, pos.x - 8.5 * s, baseY - 34 * s, 17 * s, 16 * s, 4 * s);
  ctx.fill();
  ctx.fillStyle = shirtDark;
  rr(ctx, pos.x + 3.5 * s, baseY - 34 * s, 5 * s, 16 * s, 2.5 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = font(Math.max(8, 10.5 * s), 800);
  ctx.textAlign = 'center';
  ctx.fillText(String(p.num), pos.x - 1 * s, baseY - 22.5 * s);
  // Head + hair.
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(pos.x, baseY - 40 * s, 6.2 * s, 0, 6.29); ctx.fill();
  ctx.fillStyle = p.hair;
  ctx.beginPath(); ctx.arc(pos.x, baseY - 42.5 * s, 6 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.lineCap = 'butt';
}

export function drawBall(ctx, m) {
  const b = m.ball;
  const pos = project(b.x, b.y);
  const s = pos.scale;
  const lift = b.z * 9 * s;
  ctx.fillStyle = 'rgba(15,50,20,0.4)';
  ctx.beginPath();
  ctx.ellipse(pos.x + 2, pos.y + 2, (7 - clamp(b.z, 0, 3)) * s, 2.8 * s, 0, 0, 6.29);
  ctx.fill();
  const r = 6.4 * s;
  const cy = pos.y - r - lift;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(pos.x, cy, r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(30,40,50,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#20242c';
  for (let i = 0; i < 3; i++) {
    const a = b.spin + (i * 6.28) / 3;
    ctx.beginPath();
    ctx.arc(pos.x + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.3, 0, 6.29);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(pos.x, cy, r * 0.34, 0, 6.29); ctx.fill();
}

export function drawConfetti(ctx, m) {
  for (const c of m.confetti) {
    const pos = project(c.x, c.y);
    ctx.save();
    ctx.translate(pos.x, pos.y - 60 - (3 - c.life) * 26);
    ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(c.life, 0, 1);
    ctx.fillStyle = c.color;
    ctx.fillRect(-3.4, -2, 6.8, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- HUD
export function drawScoreboard(ctx, m) {
  card(ctx, 22, 16, 330, 58);
  // Team chips.
  ctx.fillStyle = PLAYER_TEAM.shirt;
  rr(ctx, 34, 28, 34, 34, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = font(13, 800); ctx.textAlign = 'center';
  ctx.fillText(PLAYER_TEAM.short, 51, 50);
  ctx.fillStyle = m.round.shirt;
  rr(ctx, 252, 28, 34, 34, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(30,50,30,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = m.round.shirt === '#f2f2f2' ? '#20242c' : '#fff';
  ctx.fillText(m.round.short, 269, 50);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(30, 900);
  ctx.fillText(`${m.score[0]} — ${m.score[1]}`, 160, 54);
  ctx.font = font(15, 800);
  ctx.fillStyle = '#c0392b';
  const halfLabel = m.phase === 'shootout' ? 'PENS' : m.half === 1 ? '1ST' : '2ND';
  ctx.fillText(`${halfLabel}  ${clockText(m.clock)}`, 160, 70);
  ctx.fillStyle = '#5a6b5a';
  ctx.font = font(10.5, 700);
  ctx.fillText(m.round.round, 160, 27);
}

export function drawMomentum(ctx, m) {
  card(ctx, 928, 16, 330, 58);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(11, 800);
  ctx.textAlign = 'left';
  ctx.fillText('MOMENTUM', 944, 34);
  ctx.textAlign = 'right';
  ctx.fillText('CROWD ' + (m.crowd > 0.72 ? 'ROARING' : m.crowd > 0.45 ? 'BUZZING' : 'MURMURING'), 1242, 34);
  // Bar: blue pushes right for Harbour, red left for the visitors.
  rr(ctx, 944, 44, 298, 14, 7);
  ctx.fillStyle = '#e6ddc8'; ctx.fill();
  const mid = 944 + 149;
  const w = Math.abs(m.momentum) * 145;
  ctx.fillStyle = m.momentum >= 0 ? PLAYER_TEAM.shirt : '#e23b3b';
  if (w > 2) {
    rr(ctx, m.momentum >= 0 ? mid : mid - w, 44, w, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#1c2b1e';
  ctx.fillRect(mid - 1, 42, 2, 18);
}

export function drawQuests(ctx, m) {
  card(ctx, 16, 196, 196, 104);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(11.5, 800);
  ctx.textAlign = 'left';
  ctx.fillText('MATCH QUESTS', 30, 216);
  m.quests.forEach((q, i) => {
    const y = 240 + i * 21;
    ctx.font = font(13, 800);
    ctx.fillStyle = q.done ? '#0e9f6e' : q.failed ? '#b0a696' : '#e8a013';
    ctx.fillText(q.done ? '✓' : q.failed ? '✗' : '○', 30, y);
    ctx.fillStyle = q.failed ? '#9a917f' : '#1c2b1e';
    ctx.font = font(12.5, 700);
    ctx.fillText(q.name, 50, y);
  });
}

export function drawIntentPanel(ctx, m) {
  card(ctx, 1096, 196, 172, 196);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(11.5, 800);
  ctx.textAlign = 'left';
  ctx.fillText(m.round.short + ' INTENT', 1110, 216);
  INTENT_STATES.forEach((state, i) => {
    const y = 226 + i * 20;
    const live = m.intent === state;
    if (live) {
      ctx.fillStyle = m.round.shirtDark;
      rr(ctx, 1106, y - 13, 152, 18, 5); ctx.fill();
    }
    ctx.fillStyle = live ? '#ffffff' : '#8a9484';
    ctx.font = font(12, live ? 900 : 700);
    ctx.fillText((live ? '▶ ' : '   ') + state, 1114, y);
  });
}

export function drawCommentary(ctx, m) {
  if (!m.commentary.length) return;
  card(ctx, 16, 640, 372, 96, 'rgba(28,43,30,0.82)');
  ctx.textAlign = 'left';
  m.commentary.slice(0, 3).forEach((line, i) => {
    ctx.fillStyle = i === 0 ? '#ffe9a8' : 'rgba(255,255,255,0.66)';
    ctx.font = font(12.5, i === 0 ? 800 : 600);
    const mins = Math.floor(line.clock / 60);
    ctx.fillText(`${mins}'  ${line.text}`, 30, 668 + i * 22, 348);
  });
}

export function drawPlayerBars(ctx, m) {
  const me = m.active;
  if (!me) return;
  card(ctx, 500, 748, 280, 40);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(11, 800);
  ctx.textAlign = 'left';
  ctx.fillText(`No.${me.num} ${me.role}`, 514, 764);
  ctx.fillText('STAMINA', 514, 781);
  rr(ctx, 578, 771, 120, 9, 4.5);
  ctx.fillStyle = '#e6ddc8'; ctx.fill();
  rr(ctx, 578, 771, 120 * me.stamina, 9, 4.5);
  ctx.fillStyle = me.stamina > 0.3 ? '#37b24d' : '#e23b3b';
  ctx.fill();
  if (m.charging) {
    ctx.fillStyle = '#1c2b1e';
    ctx.fillText('POWER', 708, 764);
    rr(ctx, 708, 771, 58, 9, 4.5);
    ctx.fillStyle = '#e6ddc8'; ctx.fill();
    rr(ctx, 708, 771, 58 * clamp(m.charge, 0, 1), 9, 4.5);
    ctx.fillStyle = m.charge > 1 ? '#e23b3b' : '#e8a013';
    ctx.fill();
  }
}

export function drawBanner(ctx, m) {
  if (!m.banner) return;
  const b = m.banner;
  const age = b.total - b.t;
  const pop = clamp(age * 5, 0, 1);
  const scale = 0.7 + 0.3 * (1 - Math.pow(1 - pop, 3));
  const alpha = clamp(b.t / 0.4, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(640, 330);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.font = font(84, 900);
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(20,60,30,0.85)';
  ctx.strokeText(b.text, 0, 0);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = font(26, 800);
    ctx.lineWidth = 6;
    ctx.strokeText(b.sub, 0, 42);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, 0, 42);
  }
  ctx.restore();
}

/** The whole match scene: stadium, pitch, sorted players, ball, HUD. */
export function drawMatchScene(ctx, m, opts = {}) {
  ctx.save();
  if (m.shake > 0) {
    ctx.translate((Math.random() - 0.5) * m.shake * 10, (Math.random() - 0.5) * m.shake * 7);
  }
  drawStadium(ctx, m, m.time);
  drawPitch(ctx, m);
  const sorted = [...m.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, m, p, p === m.active && !opts.hideActive);
  drawBall(ctx, m);
  drawConfetti(ctx, m);
  ctx.restore();
  if (!opts.bare) {
    drawScoreboard(ctx, m);
    drawMomentum(ctx, m);
    drawQuests(ctx, m);
    drawIntentPanel(ctx, m);
    drawCommentary(ctx, m);
    drawPlayerBars(ctx, m);
  }
  if (!opts.noBanner) drawBanner(ctx, m);
}
