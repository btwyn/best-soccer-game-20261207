// Menu screens drawn over the live stadium: title, how to play, results with
// the stat tally and grade, the between-matches talent pick, and penalties.
import { CUP_ROUNDS, DIFFICULTIES, PLAYER_TEAM, TALENTS, VIEW } from './config.js';
import { clamp, clockText } from './rng.js';
import { card, drawMatchScene, drawMomentum, drawScoreboard, font } from './render.js';
import { matchGrade } from './match.js';

export function drawTitle(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  drawScoreboard(ctx, m);
  drawMomentum(ctx, m);
  // Soft cream wash so type reads over the grass.
  const wash = ctx.createLinearGradient(0, 120, 0, 800);
  wash.addColorStop(0, 'rgba(255,250,238,0)');
  wash.addColorStop(0.45, 'rgba(255,250,238,0.28)');
  wash.addColorStop(1, 'rgba(255,250,238,0.62)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 120, VIEW.width, 680);

  ctx.textAlign = 'center';
  ctx.font = font(92, 900);
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(20,60,30,0.9)';
  ctx.strokeText('GOLDEN BOOT CUP', 640, 252);
  const gold = ctx.createLinearGradient(0, 180, 0, 260);
  gold.addColorStop(0, '#ffe066');
  gold.addColorStop(1, '#f08c00');
  ctx.fillStyle = gold;
  ctx.fillText('GOLDEN BOOT CUP', 640, 252);
  ctx.font = font(21, 800);
  ctx.fillStyle = '#1c2b1e';
  ctx.fillText(PLAYER_TEAM.motto, 640, 288);
  ctx.font = font(15, 700);
  ctx.fillStyle = '#3d5a3d';
  ctx.fillText('4 cup rounds · 8 readable opponent states · 12 match quests · 3 talents to draft', 640, 314);

  // Menu card.
  const items = [
    ui.cupRound > 0 ? `CONTINUE CUP — ${CUP_ROUNDS[ui.cupRound].round}` : 'PLAY THE CUP',
    'QUICK MATCH',
    `DIFFICULTY: ${DIFFICULTIES[ui.difficulty].name}`,
    'HOW TO PLAY',
  ];
  card(ctx, 440, 340, 400, 216);
  items.forEach((label, i) => {
    const y = 386 + i * 46;
    if (i === ui.menuIndex) {
      ctx.fillStyle = PLAYER_TEAM.shirt;
      ctx.beginPath(); ctx.roundRect(462, y - 30, 356, 40, 10); ctx.fill();
      ctx.fillStyle = '#ffffff';
    } else ctx.fillStyle = '#1c2b1e';
    ctx.font = font(21, 900);
    ctx.fillText((i === ui.menuIndex ? '▶ ' : '') + label, 640, y);
  });

  // Records card, left.
  card(ctx, 36, 340, 330, 216);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(14, 900);
  ctx.fillText('CLUB RECORDS', 58, 372);
  const rows = [
    ['Cups lifted', ui.records.cups],
    ['Matches won', ui.records.wins],
    ['Goals scored', ui.records.goals],
    ['Best grade', ui.records.bestGrade || '—'],
    ['Quests done', ui.records.quests],
  ];
  rows.forEach(([label, value], i) => {
    const y = 404 + i * 30;
    ctx.font = font(15, 600);
    ctx.fillStyle = '#4a5a4a';
    ctx.fillText(label, 58, y);
    ctx.textAlign = 'right';
    ctx.font = font(16, 900);
    ctx.fillStyle = '#1c2b1e';
    ctx.fillText(String(value), 344, y);
    ctx.textAlign = 'left';
  });

  // Cup path strip, right.
  card(ctx, 914, 340, 330, 216);
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(14, 900);
  ctx.fillText('THE ROAD TO THE FINAL', 936, 372);
  CUP_ROUNDS.forEach((round, i) => {
    const y = 404 + i * 40;
    ctx.fillStyle = round.shirt;
    ctx.beginPath(); ctx.roundRect(936, y - 17, 30, 24, 5); ctx.fill();
    ctx.fillStyle = round.shirt === '#f2f2f2' ? '#20242c' : '#ffffff';
    ctx.font = font(10.5, 900);
    ctx.textAlign = 'center';
    ctx.fillText(round.short, 951, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = i < ui.cupRound ? '#0e9f6e' : '#1c2b1e';
    ctx.font = font(15, 800);
    ctx.fillText(`${i < ui.cupRound ? '✓ ' : ''}${round.name}`, 976, y - 2);
    ctx.font = font(11, 600);
    ctx.fillStyle = '#6a7a6a';
    ctx.fillText(round.round, 976, y + 13);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#33502f';
  ctx.font = font(14.5, 700);
  ctx.fillText('WASD move · SHIFT sprint · J pass / tackle · K through-ball / slide · hold SPACE to shoot · Q switch · mouse aims', 640, 606);
  ctx.font = font(13, 600);
  ctx.fillStyle = '#5a7260';
  ctx.fillText('Enter or click to choose · M mute · P pause', 640, 632);
}

export function drawHowTo(ctx, m) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  ctx.fillStyle = 'rgba(20,40,25,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  card(ctx, 290, 120, 700, 560);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(38, 900);
  ctx.fillText('HOW TO PLAY', 640, 182);
  const lines = [
    ['Move', 'WASD or arrow keys — the ringed player is yours'],
    ['Sprint', 'Hold SHIFT. Watch the stamina bar; tired legs slow down'],
    ['Pass', 'J or left-click. Aims at the team-mate nearest your mouse'],
    ['Through-ball', 'K slips it into space for a runner to chase'],
    ['Shoot', 'Hold SPACE (or right mouse) to charge, release to strike'],
    ['', 'Shots rise with power — overcharge and you sky it'],
    ['Tackle', 'J lunges for the ball when defending'],
    ['Slide tackle', 'K slides in: longer reach, real foul risk'],
    ['Switch', 'Q hands control to the team-mate nearest the ball'],
    ['Mouse', 'Aims passes and picks your corner when shooting'],
  ];
  ctx.textAlign = 'left';
  lines.forEach(([key, text], i) => {
    const y = 232 + i * 36;
    ctx.font = font(16, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.fillText(key, 350, y);
    ctx.font = font(15.5, 600);
    ctx.fillStyle = '#2c3e2c';
    ctx.fillText(text, 490, y);
  });
  ctx.textAlign = 'center';
  ctx.font = font(15, 700);
  ctx.fillStyle = '#5a7260';
  ctx.fillText('Arcade rules: no offside. Throw-ins, corners, goal kicks and free kicks all apply.', 640, 612);
  ctx.fillText('Two 75-second halves. Level in the cup? Penalties. Press ESC to go back.', 640, 638);
}

export function drawResults(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true, noBanner: true });
  ctx.fillStyle = 'rgba(20,40,25,0.38)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  card(ctx, 330, 108, 620, 584);
  ctx.textAlign = 'center';
  const won = m.winner === 0;
  ctx.font = font(46, 900);
  ctx.fillStyle = won ? '#0e9f6e' : m.winner === 1 ? '#c0392b' : '#1c2b1e';
  ctx.fillText(
    m.shootout ? (won ? 'WON ON PENALTIES!' : 'OUT ON PENALTIES')
      : won ? 'VICTORY!' : m.winner === 1 ? 'DEFEAT' : 'DRAW',
    640, 176,
  );
  ctx.font = font(30, 900);
  ctx.fillStyle = '#1c2b1e';
  ctx.fillText(`${PLAYER_TEAM.name}  ${m.score[0]} — ${m.score[1]}  ${m.round.name}`, 640, 220);
  if (m.scorers.length) {
    ctx.font = font(14, 700);
    ctx.fillStyle = '#5a7260';
    const text = m.scorers.map((s) => `${s.team === 0 ? 'HAR' : m.round.short} No.${s.num} ${Math.floor(s.clock / 60)}'`).join('   ·   ');
    ctx.fillText(text, 640, 248, 580);
  }
  // Stat tally, two columns.
  const total = m.stats[0].possession + m.stats[1].possession || 1;
  const rows = [
    ['Shots', m.stats[0].shots, m.stats[1].shots],
    ['On target', m.stats[0].onTarget, m.stats[1].onTarget],
    ['Possession', Math.round((m.stats[0].possession / total) * 100) + '%', Math.round((m.stats[1].possession / total) * 100) + '%'],
    ['Passes', `${m.stats[0].passOk}/${m.stats[0].passes}`, `${m.stats[1].passOk}/${m.stats[1].passes}`],
    ['Tackles won', m.stats[0].tackles, m.stats[1].tackles],
    ['Fouls', m.stats[0].fouls, m.stats[1].fouls],
    ['Corners', m.stats[0].corners, m.stats[1].corners],
  ];
  rows.forEach(([label, a, b], i) => {
    const y = 292 + i * 34;
    ctx.font = font(17, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.textAlign = 'right';
    ctx.fillText(String(a), 560, y);
    ctx.textAlign = 'center';
    ctx.font = font(14.5, 700);
    ctx.fillStyle = '#5a7260';
    ctx.fillText(label.toUpperCase(), 640, y);
    ctx.textAlign = 'left';
    ctx.font = font(17, 900);
    ctx.fillStyle = '#8a3b2e';
    ctx.fillText(String(b), 720, y);
  });
  // Quests + grade.
  ctx.textAlign = 'left';
  ctx.font = font(14, 900);
  ctx.fillStyle = '#1c2b1e';
  ctx.fillText('QUESTS', 386, 552);
  m.quests.forEach((q, i) => {
    const y = 578 + i * 24;
    ctx.font = font(14, 800);
    ctx.fillStyle = q.done ? '#0e9f6e' : '#b0a696';
    ctx.fillText(q.done ? '✓' : '✗', 386, y);
    ctx.fillStyle = q.done ? '#1c2b1e' : '#9a917f';
    ctx.font = font(14, 600);
    ctx.fillText(`${q.name} — ${q.text}`, 408, y);
  });
  const grade = matchGrade(m);
  ctx.textAlign = 'center';
  ctx.font = font(15, 800);
  ctx.fillStyle = '#5a7260';
  ctx.fillText('MATCH GRADE', 838, 552);
  ctx.font = font(76, 900);
  ctx.fillStyle = grade === 'S' ? '#f08c00' : grade === 'A' ? '#0e9f6e' : '#14619f';
  ctx.fillText(grade, 838, 628);
  ctx.font = font(16, 800);
  ctx.fillStyle = '#1c2b1e';
  ctx.fillText(ui.resultsPrompt, 640, 674);
}

export function drawTalentPick(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  ctx.fillStyle = 'rgba(20,40,25,0.42)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = font(44, 900);
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(20,60,30,0.85)';
  ctx.strokeText('PICK A TALENT', 640, 190);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('PICK A TALENT', 640, 190);
  ctx.font = font(17, 700);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`Next up: ${CUP_ROUNDS[ui.cupRound].name} — ${CUP_ROUNDS[ui.cupRound].blurb}`, 640, 226);
  ui.talentChoices.forEach((talent, i) => {
    const x = 215 + i * 300;
    const selected = i === ui.talentIndex;
    card(ctx, x, 280, 270, 300, selected ? '#fff3cf' : 'rgba(255,250,238,0.94)');
    if (selected) {
      ctx.strokeStyle = '#f08c00';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(x, 280, 270, 300, 12); ctx.stroke();
    }
    ctx.font = font(64, 900);
    ctx.fillStyle = PLAYER_TEAM.shirt;
    ctx.fillText(talent.icon, x + 135, 392);
    ctx.font = font(24, 900);
    ctx.fillStyle = '#1c2b1e';
    ctx.fillText(talent.name, x + 135, 452);
    ctx.font = font(15.5, 600);
    ctx.fillStyle = '#4a5a4a';
    wrapText(ctx, talent.text, x + 135, 490, 220, 22);
    ctx.font = font(13, 800);
    ctx.fillStyle = '#8a9484';
    ctx.fillText(`PRESS ${i + 1}`, x + 135, 552);
  });
  ctx.font = font(15, 700);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Talents stack for the whole cup run. Arrow keys + Enter, or click.', 640, 640);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxWidth && line) {
      ctx.fillText(line.trim(), cx, yy);
      yy += lineHeight;
      line = '';
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), cx, yy);
}

export function drawShootout(ctx, m, time) {
  // Behind-goal view: big goal mouth, keeper, ball on the spot.
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, '#7ec8f7');
  sky.addColorStop(0.42, '#cdeffd');
  sky.addColorStop(0.43, '#43aa52');
  sky.addColorStop(1, '#35853f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#2c4356';
  ctx.fillRect(0, 60, VIEW.width, 120);
  ctx.fillStyle = '#f4d35e';
  ctx.font = font(20, 900);
  ctx.textAlign = 'center';
  ctx.fillText('★ PENALTY SHOOTOUT ★', 640, 100);
  const s = m.shootout;
  // Goal frame.
  const gx = 290; const gy = 210; const gw = 700; const gh = 330;
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 14; i++) {
    ctx.beginPath(); ctx.moveTo(gx + (gw / 14) * i, gy); ctx.lineTo(gx + (gw / 14) * i, gy + gh); ctx.stroke();
  }
  for (let i = 1; i < 7; i++) {
    ctx.beginPath(); ctx.moveTo(gx, gy + (gh / 7) * i); ctx.lineTo(gx + gw, gy + (gh / 7) * i); ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(gx, gy, gw, gh);
  // Keeper, diving by phase.
  const myTurn = s.turn % 2 === 0;
  const diveProgress = s.phase === 'flight' || s.phase === 'result' ? clamp(s.t / 0.45, 0, 1) : 0;
  const keeperKit = myTurn ? m.round.keeper : PLAYER_TEAM.keeper;
  const kx = 640 + s.keeperDive * 250 * diveProgress;
  const ky = gy + gh - 60 - Math.abs(s.keeperDive) * 90 * diveProgress;
  drawBigKeeper(ctx, kx, ky, keeperKit, s.keeperDive * diveProgress);
  // Ball: on the spot, then flying to the aim point.
  const spotX = 640; const spotY = 700;
  let bx = spotX; let by = spotY; let br = 26;
  if (s.phase === 'flight' || s.phase === 'result') {
    const t = clamp(s.t / 0.5, 0, 1);
    bx = spotX + (gx + ((s.aimX + 1) / 2) * gw - spotX) * t;
    by = spotY + (gy + ((1 - (s.aimY + 1) / 2)) * gh - spotY) * t - Math.sin(t * Math.PI) * 30;
    br = 26 - t * 13;
  }
  ctx.fillStyle = 'rgba(15,50,20,0.35)';
  ctx.beginPath(); ctx.ellipse(bx, by + br * 0.9, br * 0.9, br * 0.3, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(bx, by, br, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#20242c';
  ctx.beginPath(); ctx.arc(bx, by, br * 0.36, 0, 6.29); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const a = time * 2 + (i * 6.28) / 4;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * br * 0.62, by + Math.sin(a) * br * 0.62, br * 0.24, 0, 6.29);
    ctx.fill();
  }
  // Aim reticle while the player shoots.
  if (s.phase === 'aim' && myTurn) {
    const ax = gx + ((s.aimX + 1) / 2) * gw;
    const ay = gy + (1 - (s.aimY + 1) / 2) * gh;
    ctx.strokeStyle = '#e23b3b';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ax, ay, 18, 0, 6.29); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 26, ay); ctx.lineTo(ax - 8, ay);
    ctx.moveTo(ax + 8, ay); ctx.lineTo(ax + 26, ay);
    ctx.moveTo(ax, ay - 26); ctx.lineTo(ax, ay - 8);
    ctx.moveTo(ax, ay + 8); ctx.lineTo(ax, ay + 26);
    ctx.stroke();
  }
  // Score pips + prompt.
  card(ctx, 440, 16, 400, 54);
  ctx.font = font(17, 900);
  ctx.fillStyle = '#1c2b1e';
  ctx.fillText(`${PLAYER_TEAM.short} ${s.kicks[0].filter(Boolean).length} — ${s.kicks[1].filter(Boolean).length} ${m.round.short}`, 640, 40);
  drawPips(ctx, s.kicks[0], 520, 58);
  drawPips(ctx, s.kicks[1], 760, 58);
  ctx.font = font(19, 800);
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(20,60,30,0.8)';
  const prompt = s.result
    || (myTurn ? 'Aim with the mouse — click or SPACE to shoot' : 'Pick a side: A / D to dive, keeper!');
  ctx.strokeText(prompt, 640, 772);
  ctx.fillText(prompt, 640, 772);
  if (s.result) {
    ctx.font = font(72, 900);
    ctx.lineWidth = 10;
    ctx.strokeText(s.result, 640, 160);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(s.result, 640, 160);
  }
}

function drawPips(ctx, kicks, cx, y) {
  for (let i = 0; i < Math.max(5, kicks.length); i++) {
    const x = cx + (i - 2) * 22;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.29);
    if (i < kicks.length) {
      ctx.fillStyle = kicks[i] ? '#37b24d' : '#e23b3b';
      ctx.fill();
    } else {
      ctx.strokeStyle = '#b0a696'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

function drawBigKeeper(ctx, x, y, kit, lean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean * 0.9);
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-16, 30); ctx.lineTo(-34, 84);
  ctx.moveTo(16, 30); ctx.lineTo(34, 84);
  ctx.stroke();
  ctx.fillStyle = '#20242c';
  ctx.beginPath(); ctx.roundRect(-30, 6, 60, 34, 8); ctx.fill();
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-26, -38); ctx.lineTo(-78, -12);
  ctx.moveTo(26, -38); ctx.lineTo(78, -12);
  ctx.stroke();
  ctx.fillStyle = kit;
  ctx.beginPath(); ctx.roundRect(-34, -58, 68, 68, 12); ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -78, 19, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.arc(0, -86, 18, Math.PI, 6.29); ctx.fill();
  ctx.restore();
  ctx.lineCap = 'butt';
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(20,40,25,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  card(ctx, 490, 320, 300, 150);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1c2b1e';
  ctx.font = font(36, 900);
  ctx.fillText('PAUSED', 640, 386);
  ctx.font = font(15, 700);
  ctx.fillStyle = '#5a7260';
  ctx.fillText('P to resume · ESC to quit to title', 640, 424);
}

export { clockText };
