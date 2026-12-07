// The match simulation: ball physics, possession, tackles, set pieces,
// goals, the clock, quests, momentum and the penalty shootout. Rendering
// reads this state; ai.js supplies the wishes; main.js feeds the input.
import {
  CLOCK_RATE, FORMATION, HALF_SECONDS, PITCH, PLAYER_TEAM, QUEST_POOL, TUNING,
} from './config.js';
import { angleLerp, angleTo, clamp, dist, makeRng } from './rng.js';
import { bestPassTarget, carrierDecision, computeIntent, goalX, nearestOf, offBallWish } from './ai.js';

const SKIN = ['#f2c79b', '#e0a878', '#c68642', '#8d5524', '#ffdbac'];
const HAIR = ['#2b2118', '#4a3220', '#151312', '#7a4a21', '#d9b36a', '#3a3a3a'];

function makePlayer(rng, team, def, slot) {
  const dir = team === 0 ? 1 : -1;
  const home = { x: team === 0 ? slot.x : 100 - slot.x, y: slot.y };
  return {
    team, role: slot.role, num: slot.num, home,
    x: home.x, y: home.y, vx: 0, vy: 0,
    face: dir > 0 ? 0 : Math.PI,
    stamina: 1, anim: rng.range(0, 6), speedNow: 0,
    tackleCd: 0, stunT: 0, decisionT: rng.range(0, 0.3),
    skin: rng.pick(SKIN), hair: rng.pick(HAIR),
    goals: 0, celebrating: 0,
  };
}

export function createMatch(opts) {
  const rng = makeRng(opts.seed ?? 1);
  const m = {
    rng,
    dt: 1 / 60,
    round: opts.round, // CUP_ROUNDS entry for the opponent
    difficulty: opts.difficulty,
    talents: new Set(opts.talents ?? []),
    cup: !!opts.cup,
    phase: 'kickoff', phaseT: 0,
    half: 1, halfElapsed: 0, clock: 0,
    score: [0, 0],
    players: [],
    ball: { x: 50, y: 32, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, spin: 0 },
    active: null,
    charge: 0, charging: false,
    momentum: 0, crowd: 0.25,
    intent: 'SETTLING', possessionAge: 0, lastPossessionTeam: 0,
    banner: null, commentary: [],
    confetti: [], netRipple: 0, shake: 0,
    stats: [freshStats(), freshStats()],
    scorers: [],
    quests: drawQuests(rng),
    trailed: false, lastScorerTeam: -1,
    setpiece: null, shootout: null,
    events: [], // sound cues main.js drains each frame
    finished: false, winner: -1,
    oppAi: scaleAi(opts.round.ai, opts.difficulty.aiScale),
    time: 0,
  };
  for (const slot of FORMATION) m.players.push(makePlayer(rng, 0, slot, slot));
  for (const slot of FORMATION) m.players.push(makePlayer(rng, 1, slot, slot));
  resetForKickoff(m, 0);
  say(m, `${opts.round.round} — Harbour City v ${opts.round.name}. The sun is out.`);
  return m;
}

function freshStats() {
  return { shots: 0, onTarget: 0, passes: 0, passOk: 0, tackles: 0, fouls: 0, possession: 0, corners: 0 };
}

function scaleAi(ai, s) {
  return {
    speed: ai.speed * (0.94 + s * 0.06),
    press: clamp(ai.press * s, 0, 1),
    passErr: ai.passErr / s,
    shotSkill: clamp(ai.shotSkill * s, 0, 1),
    keeper: clamp(ai.keeper * s, 0, 1),
  };
}

function drawQuests(rng) {
  const pool = [...QUEST_POOL];
  const picked = [];
  while (picked.length < 3) picked.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  return picked.map((q) => ({ ...q, done: false }));
}

export function say(m, text) {
  m.commentary.unshift({ text, clock: m.clock });
  m.commentary = m.commentary.slice(0, 4);
}

function banner(m, text, sub = '', seconds = 2.2) {
  m.banner = { text, sub, t: seconds, total: seconds };
}

export function resetForKickoff(m, teamWithBall) {
  for (const p of m.players) {
    p.x = p.home.x; p.y = p.home.y; p.vx = 0; p.vy = 0;
    p.face = p.team === 0 ? 0 : Math.PI;
    p.stunT = 0; p.celebrating = 0;
  }
  const taker = m.players.find((p) => p.team === teamWithBall && p.role === 'FW');
  taker.x = 50; taker.y = 32;
  m.ball.x = 50; m.ball.y = 32; m.ball.z = 0;
  m.ball.vx = 0; m.ball.vy = 0; m.ball.vz = 0;
  m.ball.owner = taker; m.ball.lastTouch = teamWithBall;
  m.possessionAge = 0; m.lastPossessionTeam = teamWithBall;
  if (teamWithBall === 0) m.active = taker;
  else m.active = nearestOf(m, 0, 50, 32);
  m.phase = 'kickoff'; m.phaseT = 1.6;
}

// ---------------------------------------------------------------- actions
function talentBoost(m, team, id, amount) {
  return team === 0 && m.talents.has(id) ? amount : 0;
}

export function doPass(m, p, tx, ty, speed, through = false) {
  const d = dist(p.x, p.y, tx, ty);
  const angle = angleTo(p.x, p.y, tx, ty);
  m.ball.owner = null;
  m.ball.x = p.x + Math.cos(angle) * 0.9;
  m.ball.y = p.y + Math.sin(angle) * 0.9;
  m.ball.z = 0; m.ball.vz = through ? 1.6 : 0;
  m.ball.vx = Math.cos(angle) * speed;
  m.ball.vy = Math.sin(angle) * speed;
  m.ball.lastTouch = p.team;
  m.ball.passFrom = p;
  m.ball.passTeam = p.team;
  m.stats[p.team].passes += 1;
  m.events.push('kick:' + clamp(d / 40, 0.2, 0.7));
}

export function doShoot(m, p, tx, ty, power) {
  const golden = talentBoost(m, p.team, 'golden', 0.12);
  const speed = TUNING.shotSpeedMin + (TUNING.shotSpeedMax - TUNING.shotSpeedMin) * clamp(power, 0, 1);
  const angle = angleTo(p.x, p.y, tx, ty);
  m.ball.owner = null;
  m.ball.x = p.x + Math.cos(angle) * 0.9;
  m.ball.y = p.y + Math.sin(angle) * 0.9;
  m.ball.z = 0.1;
  m.ball.vx = Math.cos(angle) * speed * (1 + golden);
  m.ball.vy = Math.sin(angle) * speed * (1 + golden);
  m.ball.vz = 2 + power * power * 7.5; // shots rise; overcharge skies it
  m.ball.lastTouch = p.team;
  m.ball.shooter = p;
  m.ball.shotFromX = p.x;
  m.stats[p.team].shots += 1;
  m.momentum = clamp(m.momentum + (p.team === 0 ? 0.18 : -0.18), -1, 1);
  m.events.push('kick:' + (0.5 + power * 0.5));
  say(m, `${p.team === 0 ? 'Harbour' : m.round.name} No.${p.num} lets fly!`);
}

function doTackle(m, p, slide) {
  const owner = m.ball.owner;
  p.tackleCd = slide ? 1.1 : 0.7;
  p.lungeT = 0.28;
  const range = slide ? TUNING.slideRange : TUNING.tackleRange;
  m.events.push('tackle');
  if (!owner || owner.team === p.team) return;
  const d = dist(p.x, p.y, owner.x, owner.y);
  const facing = Math.abs(Math.sin(angleTo(p.x, p.y, owner.x, owner.y) - p.face)) < 0.8;
  if (d < range && facing) {
    const winChance = slide ? 0.62 : 0.55;
    if (m.rng.chance(winChance)) {
      m.ball.owner = p;
      m.ball.lastTouch = p.team;
      m.stats[p.team].tackles += 1;
      owner.stunT = Math.max(owner.stunT, 0.35);
      if (p.team === 0) m.active = p;
      m.momentum = clamp(m.momentum + (p.team === 0 ? 0.12 : -0.12), -1, 1);
      if (m.time - (m.lastTackleSay ?? -99) > 9) {
        m.lastTackleSay = m.time;
        say(m, `Crunching ${slide ? 'slide ' : ''}tackle by No.${p.num}!`);
      }
      return;
    }
  }
  // Missed or late: a foul if we clipped the carrier.
  if (d < range + 0.7 && m.rng.chance(slide ? 0.3 : 0.14)) {
    commitFoul(m, p, owner);
  }
}

function commitFoul(m, offender, victim) {
  m.stats[offender.team].fouls += 1;
  m.events.push('whistle', 'card');
  banner(m, 'FOUL', `Free kick — No.${offender.num} goes in the book`, 1.8);
  say(m, `Foul by No.${offender.num}. The referee reaches for a card.`);
  startSetpiece(m, 'freekick', victim.team, clamp(victim.x, 6, 94), clamp(victim.y, 5, 59));
}

function startSetpiece(m, kind, team, x, y) {
  m.phase = 'setpiece';
  m.phaseT = kind === 'corner' ? 1.5 : 1.3;
  m.ball.owner = null;
  m.ball.x = x; m.ball.y = y; m.ball.z = 0;
  m.ball.vx = 0; m.ball.vy = 0; m.ball.vz = 0;
  m.ball.lastTouch = team;
  const taker = kind === 'goalkick'
    ? m.players.find((p) => p.team === team && p.role === 'GK')
    : nearestOf(m, team, x, y);
  taker.x = x + (team === 0 ? -1 : 1) * 0.8;
  taker.y = y;
  m.setpiece = { kind, team, x, y, taker };
  if (team === 0 && kind !== 'goalkick') m.active = taker;
}

function deliverSetpiece(m) {
  const sp = m.setpiece;
  const taker = sp.taker;
  m.phase = 'play';
  m.setpiece = null;
  if (sp.kind === 'corner') {
    const gx = goalX(sp.team);
    doPass(m, taker, gx + (sp.team === 0 ? -7 : 7), 32 + m.rng.range(-5, 5), 17);
    m.ball.vz = 6.5; // whipped cross, rises then drops in the box
    say(m, 'Corner swung into the mixer!');
  } else if (sp.kind === 'goalkick') {
    const mate = bestPassTarget(m, taker, m.oppAi) || nearestOf(m, sp.team, 50, 32);
    doPass(m, taker, mate.x, mate.y, 24);
    m.ball.vz = 7;
  } else if (sp.kind === 'throwin') {
    const mate = nearestOf(m, sp.team, sp.x, sp.y, taker);
    doPass(m, taker, mate.x, mate.y, 11);
    m.ball.vz = 3;
  } else { // free kick: shoot if close, else pass
    const gx = goalX(sp.team);
    if (dist(sp.x, sp.y, gx, 32) < 30) doShoot(m, taker, gx, 32 + m.rng.range(-3.4, 3.4), 0.75);
    else {
      const mate = bestPassTarget(m, taker, m.oppAi) || nearestOf(m, sp.team, 50, 32);
      doPass(m, taker, mate.x, mate.y, TUNING.passSpeed);
    }
  }
}

function goalScored(m, team) {
  m.score[team] += 1;
  m.lastScorerTeam = team;
  const shooter = m.ball.shooter;
  if (shooter && shooter.team === team) {
    shooter.goals += 1;
    shooter.celebrating = 2.6;
    const fromDist = Math.abs(goalX(team) - (m.ball.shotFromX ?? goalX(team)));
    say(m, `GOAL! No.${shooter.num} ${fromDist > PITCH.boxDepth ? 'from downtown' : 'buries it'} — ${m.score[0]}-${m.score[1]}!`);
    if (team === 0 && fromDist > PITCH.boxDepth) completeQuest(m, 'longrange');
  }
  m.scorers.push({ team, num: shooter ? shooter.num : 0, clock: m.clock });
  if (m.score[0] < m.score[1]) m.trailed = true;
  m.stats[team].onTarget += 1;
  m.phase = 'goal';
  m.phaseT = 3.0;
  m.netRipple = 1;
  m.shake = team === 0 ? 0.5 : 0.25;
  m.momentum = clamp(m.momentum + (team === 0 ? 0.55 : -0.55), -1, 1);
  banner(m, team === 0 ? 'GOAL!' : 'GOAL', `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.round.short}`, 2.8);
  m.events.push('whistle', team === 0 ? 'cheer:big' : 'groan');
  spawnConfetti(m, team === 0 ? 160 : 50);
  if (team === 0 && m.score[0] >= 2) completeQuest(m, 'two');
  const scorer = m.players.find((p) => p.team === 0 && p.goals >= 3);
  if (scorer) completeQuest(m, 'hat');
}

function completeQuest(m, id) {
  const q = m.quests.find((x) => x.id === id);
  if (q && !q.done) {
    q.done = true;
    m.events.push('cheer');
    say(m, `Quest complete: ${q.name}!`);
  }
}

function spawnConfetti(m, count) {
  const colors = ['#ffd23f', '#1d7fd6', '#ffffff', '#ff7a1a', '#37b24d'];
  for (let i = 0; i < count; i++) {
    m.confetti.push({
      x: m.rng.range(8, 92), y: m.rng.range(2, 30),
      vx: m.rng.range(-2, 2), vy: m.rng.range(1, 4),
      rot: m.rng.range(0, 6.28), vr: m.rng.range(-6, 6),
      color: m.rng.pick(colors), life: m.rng.range(1.6, 3.2),
    });
  }
}

// ---------------------------------------------------------------- stepping
const EMPTY_INPUT = { move: { x: 0, y: 0 }, sprint: false };

export function stepMatch(m, input = EMPTY_INPUT, dt = 1 / 60) {
  m.dt = dt;
  m.humanInput = input;
  m.time += dt;
  runTimers(m);
  if (m.banner) { m.banner.t -= dt; if (m.banner.t <= 0) m.banner = null; }
  m.netRipple = Math.max(0, m.netRipple - dt * 1.4);
  m.shake = Math.max(0, m.shake - dt * 1.8);
  for (const c of m.confetti) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; c.life -= dt;
  }
  m.confetti = m.confetti.filter((c) => c.life > 0);
  for (const p of m.players) {
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.stunT = Math.max(0, p.stunT - dt);
    p.lungeT = Math.max(0, (p.lungeT ?? 0) - dt);
    p.celebrating = Math.max(0, p.celebrating - dt);
  }

  if (m.phase === 'shootout') return stepShootout(m, input, dt);
  if (m.phase === 'fulltime') return;

  if (m.phase === 'kickoff' || m.phase === 'goal' || m.phase === 'halftime') {
    m.phaseT -= dt;
    idlePlayers(m, dt);
    if (m.phaseT <= 0) {
      if (m.phase === 'goal') resetForKickoff(m, 1 - m.lastScorerTeam);
      else if (m.phase === 'halftime') { m.half = 2; m.halfElapsed = 0; resetForKickoff(m, 1); }
      else { m.phase = 'play'; m.events.push('whistle'); }
    }
    return;
  }
  if (m.phase === 'setpiece') {
    m.phaseT -= dt;
    idlePlayers(m, dt);
    retreatOpponents(m, dt);
    if (m.phaseT <= 0) deliverSetpiece(m);
    return;
  }

  // ---- live play
  m.halfElapsed += dt;
  m.clock = (m.half - 1) * 45 * 60 + m.halfElapsed * CLOCK_RATE;
  const ownerTeam = m.ball.owner ? m.ball.owner.team : -1;
  if (ownerTeam >= 0) {
    m.stats[ownerTeam].possession += dt;
    if (ownerTeam === m.lastPossessionTeam) m.possessionAge += dt;
    else { m.lastPossessionTeam = ownerTeam; m.possessionAge = 0; }
  }
  m.momentum *= Math.pow(0.92, dt);
  m.crowd = clamp(0.3 + Math.abs(m.momentum) * 0.45 + (m.half === 2 && m.halfElapsed > 60 ? 0.15 : 0), 0, 1);
  m.intent = computeIntent(m);

  handleHuman(m, input, dt);
  updatePlayers(m, dt);
  updateBall(m, dt);
  evaluateQuests(m);

  if (m.halfElapsed >= HALF_SECONDS) {
    if (m.half === 1) {
      m.phase = 'halftime'; m.phaseT = 3;
      banner(m, 'HALF TIME', `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.round.short}`, 2.8);
      m.events.push('whistle:long');
      say(m, 'Half time. Oranges all round.');
    } else {
      finishMatch(m);
    }
  }
}

function finishMatch(m) {
  m.events.push('whistle:long');
  if (m.score[0] === m.score[1] && m.cup) {
    banner(m, 'FULL TIME — LEVEL', 'Penalties decide it', 2.6);
    say(m, 'Level at full time. Penalties. Deep breaths.');
    m.phase = 'shootout';
    m.shootout = {
      kicks: [[], []], turn: 0, phase: 'aim', t: 0,
      aimX: 0, aimY: 0, dive: 0, keeperDive: 0, result: '', ballT: 0,
    };
    return;
  }
  m.phase = 'fulltime';
  m.finished = true;
  m.winner = m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : -1;
  banner(m, 'FULL TIME', `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.round.short}`, 3);
  if (m.winner === 0) { m.events.push('cheer:big'); spawnConfetti(m, 200); }
  finalQuests(m);
}

function evaluateQuests(m) {
  if (m.stats[0].fouls > 0) markQuestFailed(m, 'cleanhands');
  const total = m.stats[0].possession + m.stats[1].possession;
  if (total > 20 && m.stats[0].possession / total >= 0.55) completeQuest(m, 'possession');
}

function markQuestFailed(m, id) {
  const q = m.quests.find((x) => x.id === id);
  if (q && !q.done) q.failed = true;
}

function finalQuests(m) {
  if (m.score[1] === 0) completeQuest(m, 'clean');
  if (m.score[0] - m.score[1] >= 2) completeQuest(m, 'margin');
  if (m.stats[0].fouls === 0) completeQuest(m, 'cleanhands');
  if (m.trailed && m.winner === 0) completeQuest(m, 'comeback');
  const total = m.stats[0].possession + m.stats[1].possession;
  if (total > 0 && m.stats[0].possession / total >= 0.55) completeQuest(m, 'possession');
  for (const q of m.quests) if (!q.done) q.failed = true;
}

/** Grade from result, margin, quests and style points. */
export function matchGrade(m) {
  let pts = 0;
  if (m.winner === 0) pts += 50;
  else if (m.winner === -1) pts += 22;
  pts += clamp((m.score[0] - m.score[1]) * 7, -14, 21);
  pts += m.quests.filter((q) => q.done).length * 9;
  pts += clamp(m.stats[0].shots * 1.2, 0, 8);
  if (m.score[1] === 0) pts += 6;
  return pts >= 82 ? 'S' : pts >= 64 ? 'A' : pts >= 44 ? 'B' : 'C';
}

function idlePlayers(m, dt) {
  for (const p of m.players) {
    const celebrate = p.celebrating > 0;
    p.vx *= 0.8; p.vy *= 0.8;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.anim += dt * (celebrate ? 14 : 2);
    p.speedNow = Math.hypot(p.vx, p.vy);
    if (celebrate) p.face = angleLerp(p.face, Math.PI / 2, dt * 4);
  }
  if (m.ball.owner) stickBallToOwner(m);
}

function retreatOpponents(m, dt) {
  const sp = m.setpiece;
  if (!sp) return;
  for (const p of m.players) {
    if (p.team === sp.team || p.role === 'GK') continue;
    const d = dist(p.x, p.y, sp.x, sp.y);
    if (d < 7 && d > 0.01) {
      p.x += ((p.x - sp.x) / d) * 4 * dt;
      p.y += ((p.y - sp.y) / d) * 4 * dt;
    }
  }
}

// ---------------------------------------------------------------- human
function handleHuman(m, input, dt) {
  const me = m.active;
  if (!me) return;
  const owner = m.ball.owner;
  const iHaveIt = owner === me;
  const weHaveIt = owner && owner.team === 0;

  if (input.switchPressed && !weHaveIt) {
    const next = nearestOf(m, 0, m.ball.x, m.ball.y, me);
    if (next) m.active = next;
  }

  if (iHaveIt) {
    if (input.passPressed) {
      const target = aimTeammate(m, me, input);
      if (target) {
        const lead = 0.32;
        doPass(m, me, target.x + target.vx * lead, target.y + target.vy * lead, TUNING.passSpeed);
        m.ball.intended = target;
      }
    } else if (input.throughPressed) {
      const target = aimTeammate(m, me, input);
      if (target) {
        doPass(m, me, target.x + 7, target.y + (target.y < 32 ? -2 : 2), TUNING.throughSpeed, true);
        m.ball.intended = target;
      }
    }
    if (input.shootHeld) {
      m.charging = true;
      m.charge = clamp(m.charge + dt * 1.9, 0, 1.15);
    }
    if (input.shootReleased && m.charging) {
      const aim = input.aimWorld;
      const ty = aim ? clamp(aim.y, 32 - 6, 32 + 6) : 32 + (me.y < 32 ? 3.2 : -3.2);
      const err = (m.charge > 1 ? (m.charge - 1) * 26 : 0) * (m.rng.next() - 0.5);
      doShoot(m, me, PITCH.length, ty + err, clamp(m.charge, 0.25, 1));
      m.charging = false; m.charge = 0;
    }
  } else {
    m.charging = false; m.charge = 0;
    if (!weHaveIt) {
      if (input.passPressed) doTackle(m, me, false);
      if (input.throughPressed) doTackle(m, me, true);
    }
  }
}

/** Pick the team-mate a pass should find: toward the aim, else best option. */
function aimTeammate(m, me, input) {
  if (input.aimWorld) {
    const aimAngle = angleTo(me.x, me.y, input.aimWorld.x, input.aimWorld.y);
    let best = null; let bestScore = -Infinity;
    for (const mate of m.players) {
      if (mate.team !== 0 || mate === me || mate.role === 'GK') continue;
      const d = dist(me.x, me.y, mate.x, mate.y);
      const diff = Math.abs(Math.sin(angleTo(me.x, me.y, mate.x, mate.y) - aimAngle));
      const score = -diff * 30 - d * 0.25 + (mate.x - me.x) * 0.4;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (best) return best;
  }
  return bestPassTarget(m, me, { shotSkill: 0.8 }) || nearestOf(m, 0, me.x, me.y, me);
}

// ---------------------------------------------------------------- players
function playerTopSpeed(m, p, sprint, carrying) {
  let base = carrying ? (sprint ? TUNING.carrierSprint : TUNING.carrierSpeed)
    : (sprint ? TUNING.sprintSpeed : TUNING.playerSpeed);
  if (p.team === 1) base *= m.oppAi.speed;
  if (p.team === 0 && m.talents.has('boots')) base *= 1.08;
  if (p.stamina < 0.25) base *= 0.82;
  return base;
}

function movePlayer(m, p, wish, dt, carrying) {
  if (p.stunT > 0) wish = { moveAngle: p.face, speedFactor: 0, sprint: false };
  const sprint = wish.sprint && p.stamina > 0.03;
  const top = playerTopSpeed(m, p, sprint, carrying) * (wish.speedFactor ?? 1);
  const accel = 26;
  const tx = Math.cos(wish.moveAngle) * top;
  const ty = Math.sin(wish.moveAngle) * top;
  p.vx += clamp(tx - p.vx, -accel * dt, accel * dt);
  p.vy += clamp(ty - p.vy, -accel * dt, accel * dt);
  p.x = clamp(p.x + p.vx * dt, 1.2, 98.8);
  p.y = clamp(p.y + p.vy * dt, 1.2, 62.8);
  p.speedNow = Math.hypot(p.vx, p.vy);
  if (p.speedNow > 0.6) p.face = angleLerp(p.face, Math.atan2(p.vy, p.vx), dt * 10);
  p.anim += dt * (2 + p.speedNow * 1.9);
  const drain = (p.team === 0 && m.talents.has('lungs') ? 0.5 : 1) * (p.team === 0 ? m.difficulty.staminaDrain : 1);
  if (sprint && p.speedNow > 5) p.stamina = clamp(p.stamina - dt * 0.09 * drain, 0, 1);
  else p.stamina = clamp(p.stamina + dt * 0.045, 0, 1);
}

function updatePlayers(m, dt) {
  const owner = m.ball.owner;
  // Press ranks per team for off-ball AI.
  const ranks = new Map();
  for (const team of [0, 1]) {
    const sorted = m.players
      .filter((p) => p.team === team && p.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, m.ball.x, m.ball.y) - dist(b.x, b.y, m.ball.x, m.ball.y));
    sorted.forEach((p, i) => ranks.set(p, i));
  }
  for (const p of m.players) {
    const carrying = owner === p;
    if (p === m.active && p.team === 0 && m.humanInput && !m.demo) {
      const mv = m.humanInput.move;
      const wish = (mv.x || mv.y)
        ? { moveAngle: Math.atan2(mv.y, mv.x), speedFactor: 1, sprint: m.humanInput.sprint }
        : { moveAngle: p.face, speedFactor: 0, sprint: false };
      movePlayer(m, p, wish, dt, carrying);
      continue;
    }
    const skill = p.team === 1 ? m.oppAi : { speed: 1, press: 0.6, passErr: 0.09, shotSkill: 0.62, keeper: 0.62 + talentBoost(m, 0, 'wall', 0.18) };
    if (carrying) {
      const decision = carrierDecision(m, p, skill);
      if (decision.action) {
        executeAiAction(m, p, decision.action, skill);
        movePlayer(m, p, { moveAngle: p.face, speedFactor: 0.4, sprint: false }, dt, false);
      } else {
        movePlayer(m, p, decision, dt, true);
      }
    } else {
      const wish = offBallWish(m, p, ranks.get(p) ?? 5, skill, m.talents);
      movePlayer(m, p, wish, dt, false);
      if (wish.tackle && p.team === 1 && m.rng.chance(0.03)) doTackle(m, p, m.rng.chance(0.3));
      else if (wish.tackle && p.team === 0 && p !== m.active && m.rng.chance(0.03)) doTackle(m, p, false);
    }
  }
  separatePlayers(m);
}

function executeAiAction(m, p, action, skill) {
  if (action.type === 'shoot') {
    doShoot(m, p, action.tx, action.ty, action.power);
  } else if (action.type === 'pass') {
    const mate = action.to;
    const err = m.rng.range(-1, 1) * skill.passErr * 22;
    const tx = mate.x + mate.vx * 0.32 + (action.through ? (p.team === 0 ? 6 : -6) : 0);
    const ty = mate.y + mate.vy * 0.32 + err;
    doPass(m, p, tx, ty, action.through ? TUNING.throughSpeed : TUNING.passSpeed, action.through);
    m.ball.intended = mate;
  }
}

function separatePlayers(m) {
  for (let i = 0; i < m.players.length; i++) {
    for (let j = i + 1; j < m.players.length; j++) {
      const a = m.players[i]; const b = m.players[j];
      const d = dist(a.x, a.y, b.x, b.y);
      if (d > 0.01 && d < 1.1) {
        const push = ((1.1 - d) / d) * 0.5;
        a.x -= (b.x - a.x) * push; a.y -= (b.y - a.y) * push;
        b.x += (b.x - a.x) * push; b.y += (b.y - a.y) * push;
      }
    }
  }
}

function stickBallToOwner(m) {
  const o = m.ball.owner;
  const reach = o.speedNow > 7.5 ? 1.35 : 0.9;
  m.ball.x = o.x + Math.cos(o.face) * reach;
  m.ball.y = o.y + Math.sin(o.face) * reach;
  m.ball.z = 0;
  m.ball.vx = o.vx; m.ball.vy = o.vy; m.ball.vz = 0;
}

// ---------------------------------------------------------------- ball
function updateBall(m, dt) {
  const ball = m.ball;
  if (ball.owner) {
    stickBallToOwner(m);
    ball.spin += dt * 6;
    return;
  }
  ball.vz -= TUNING.gravity * dt;
  ball.z += ball.vz * dt;
  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -2.5) { ball.vz = -ball.vz * 0.45; m.events.push('bounce'); }
    else ball.vz = 0;
  }
  const friction = ball.z > 0.2 ? TUNING.ballAirFriction : TUNING.ballFriction;
  const keep = Math.pow(friction, dt);
  ball.vx *= keep; ball.vy *= keep;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += dt * Math.hypot(ball.vx, ball.vy) * 0.8;

  // Posts bounce.
  for (const gx of [0, PITCH.length]) {
    for (const py of [32 - PITCH.goalWidth / 2, 32 + PITCH.goalWidth / 2]) {
      const d = dist(ball.x, ball.y, gx, py);
      if (d < 0.45 && ball.z < 2.8) {
        ball.vx = -ball.vx * 0.62;
        ball.vy += (ball.y - py) * 6;
        ball.x += ball.vx * dt * 2;
        m.events.push('post');
        say(m, 'Off the woodwork!');
        m.crowd = clamp(m.crowd + 0.2, 0, 1);
      }
    }
  }

  // Goals and goal-line outs.
  if (ball.x <= 0 || ball.x >= PITCH.length) {
    const inMouth = Math.abs(ball.y - 32) < PITCH.goalWidth / 2;
    if (inMouth && ball.z < 2.6) {
      goalScored(m, ball.x >= PITCH.length ? 0 : 1);
      return;
    }
    if (inMouth && ball.z >= 2.6) say(m, 'Over the bar!');
    const attackingTeam = ball.x >= PITCH.length ? 0 : 1;
    if (ball.lastTouch === attackingTeam) {
      banner(m, 'GOAL KICK', '', 1.2);
      startSetpiece(m, 'goalkick', 1 - attackingTeam, attackingTeam === 0 ? 94 : 6, 32);
    } else {
      m.stats[attackingTeam].corners += 1;
      banner(m, 'CORNER', '', 1.2);
      m.events.push('cheer');
      startSetpiece(m, 'corner', attackingTeam,
        attackingTeam === 0 ? 98.6 : 1.4, ball.y < 32 ? 1.4 : 62.6);
    }
    return;
  }
  // Touchlines: throw-in to the other team.
  if (ball.y <= 0 || ball.y >= PITCH.width) {
    const team = 1 - ball.lastTouch;
    banner(m, 'THROW-IN', '', 1.0);
    startSetpiece(m, 'throwin', team, clamp(ball.x, 4, 96), ball.y <= 0 ? 1.6 : 62.4);
    return;
  }

  // Keeper saves and catches.
  for (const p of m.players) {
    if (p.role !== 'GK') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    const skill = p.team === 1 ? m.oppAi.keeper : 0.62 + talentBoost(m, 0, 'wall', 0.18);
    const reach = 1.05 + skill * 0.75;
    if (d < reach && ball.z < 2.5 && ball.lastTouch !== p.team) {
      const speed = Math.hypot(ball.vx, ball.vy);
      const headingIn = (p.team === 0 && ball.vx < -4) || (p.team === 1 && ball.vx > 4);
      if (headingIn) m.stats[1 - p.team].onTarget += 1;
      if (speed < 11.5) {
        ball.owner = p; ball.lastTouch = p.team;
        ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.z = 0;
        say(m, `Held by the ${p.team === 0 ? 'Harbour' : m.round.name} keeper.`);
        m.events.push('cheer');
        setTimeoutSafe(m, () => distributeFromKeeper(m, p), 0.9);
      } else {
        const away = angleTo(goalX(1 - p.team), 32, ball.x, ball.y);
        ball.vx = Math.cos(away) * speed * 0.42 + m.rng.range(-3, 3);
        ball.vy = Math.sin(away) * speed * 0.42 + (ball.y < 32 ? -5 : 5);
        ball.vz = 3.5;
        ball.lastTouch = p.team;
        say(m, 'What a save! Tipped away!');
        m.events.push('cheer');
        m.crowd = clamp(m.crowd + 0.25, 0, 1);
      }
      return;
    }
  }

  // Gaining possession: control a slow ball, deflect a fast one.
  const speed = Math.hypot(ball.vx, ball.vy);
  let closest = null; let closestD = Infinity;
  for (const p of m.players) {
    if (p.stunT > 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < closestD) { closestD = d; closest = p; }
  }
  if (closest && closestD < TUNING.controlRadius && ball.z < 1.6) {
    const magnet = closest.team === 0 && m.talents.has('magnet') ? 4 : 0;
    if (speed < 15 + magnet || ball.intended === closest) {
      if (ball.passTeam !== undefined && ball.passTeam === closest.team && ball.passFrom !== closest) {
        m.stats[closest.team].passOk += 1;
      }
      if (ball.passTeam !== undefined && ball.passTeam !== closest.team) {
        say(m, `Intercepted by No.${closest.num}!`);
        m.momentum = clamp(m.momentum + (closest.team === 0 ? 0.15 : -0.15), -1, 1);
      }
      ball.owner = closest;
      ball.lastTouch = closest.team;
      ball.passTeam = undefined; ball.intended = null; ball.shooter = null;
      closest.face = angleTo(closest.x, closest.y, goalX(closest.team), 32);
      if (closest.team === 0) m.active = closest;
      else if (!m.ball.owner || m.ball.owner.team !== 0) {
        m.active = nearestOf(m, 0, ball.x, ball.y);
      }
    } else if (speed >= 15 && closestD < 0.85) {
      // Blocked: ricochet off the body.
      ball.vx = -ball.vx * 0.35 + m.rng.range(-2, 2);
      ball.vy = -ball.vy * 0.35 + m.rng.range(-3, 3);
      ball.lastTouch = closest.team;
      m.events.push('bounce');
    }
  }
}

// Timers inside the simulation (keeper distribution) without wall-clock drift
// in screenshot replays: queue against match time.
function setTimeoutSafe(m, fn, seconds) {
  (m.timers ??= []).push({ at: m.time + seconds, fn });
}

export function runTimers(m) {
  if (!m.timers) return;
  const due = m.timers.filter((t) => m.time >= t.at);
  m.timers = m.timers.filter((t) => m.time < t.at);
  for (const t of due) if (m.phase === 'play') t.fn();
}

function distributeFromKeeper(m, keeper) {
  if (m.ball.owner !== keeper) return;
  const mate = bestPassTarget(m, keeper, { shotSkill: 0.7 }) || nearestOf(m, keeper.team, 50, 32);
  doPass(m, keeper, mate.x, mate.y, 23);
  m.ball.vz = 6.5;
  m.ball.intended = mate;
}

// ---------------------------------------------------------------- shootout
function stepShootout(m, input, dt) {
  const s = m.shootout;
  s.t += dt;
  const myTurn = s.turn % 2 === 0;
  if (s.phase === 'aim') {
    if (myTurn) {
      if (input.aimNorm) { s.aimX = input.aimNorm.x; s.aimY = input.aimNorm.y; }
      if (input.shootPressed) {
        s.keeperDive = m.rng.pick([-1, 0, 1]) * (m.rng.chance(0.25 + m.oppAi.keeper * 0.4) ? Math.sign(s.aimX || 1) : 1);
        s.phase = 'flight'; s.t = 0;
        m.events.push('kick:0.8');
      }
    } else {
      // Opponent shoots: pick a dive side with A/D or arrows, or click a side.
      if (input.divePressed !== undefined && input.divePressed !== null) s.dive = input.divePressed;
      if (s.t > 1.6) {
        s.aimX = m.rng.pick([-0.85, -0.45, 0.45, 0.85]);
        s.aimY = m.rng.range(-0.8, 0.6);
        s.keeperDive = s.dive;
        s.phase = 'flight'; s.t = 0;
        m.events.push('kick:0.8');
      }
    }
  } else if (s.phase === 'flight' && s.t > 0.55) {
    const team = myTurn ? 0 : 1;
    const offTarget = Math.abs(s.aimX) > 1 || s.aimY > 1;
    const saved = !offTarget && Math.sign(s.aimX) === Math.sign(s.keeperDive)
      && Math.abs(s.aimX) < 0.92 && m.rng.chance(myTurn ? 0.55 + m.oppAi.keeper * 0.35 : 0.62);
    const scored = !offTarget && !saved;
    s.kicks[team].push(scored);
    s.result = offTarget ? 'WIDE!' : saved ? 'SAVED!' : 'GOAL!';
    m.events.push(scored === (team === 0) ? 'cheer:big' : 'groan');
    if (scored) spawnConfetti(m, team === 0 ? 120 : 30);
    s.phase = 'result'; s.t = 0;
  } else if (s.phase === 'result' && s.t > 1.5) {
    s.turn += 1;
    s.dive = 0; s.aimX = 0; s.aimY = 0; s.result = '';
    const a = s.kicks[0].filter(Boolean).length;
    const b = s.kicks[1].filter(Boolean).length;
    const takenA = s.kicks[0].length; const takenB = s.kicks[1].length;
    const decided = (takenA >= 5 && takenB >= 5 && a !== b)
      || (takenA < 5 && a > b + (5 - takenB))
      || (takenB < 5 && b > a + (5 - takenA))
      || (takenA >= 5 && takenA === takenB && a !== b);
    if (decided) {
      m.winner = a > b ? 0 : 1;
      m.phase = 'fulltime';
      m.finished = true;
      banner(m, m.winner === 0 ? 'HARBOUR WIN ON PENS!' : 'OUT ON PENS', `${a} — ${b} in the shootout`, 3);
      finalQuests(m);
    } else {
      s.phase = 'aim'; s.t = 0;
    }
  }
}
