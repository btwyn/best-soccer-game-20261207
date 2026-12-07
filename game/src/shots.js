// Screenshot scenes behind ?shot=cover|match|goal|results. Each one plays the
// real simulation forward with an autopilot steering Harbour City, so every
// frame is a moment a real match produced, identical for the same seed.
import { CUP_ROUNDS, DIFFICULTIES, STEP } from './config.js';
import { angleTo, clamp, dist } from './rng.js';
import { createMatch, stepMatch } from './match.js';

let chargeFrames = 0;

/** A decent player's hands: dribble, pass under pressure, shoot in range. */
export function autopilotInput(m) {
  const me = m.active;
  const ball = m.ball;
  const input = {
    move: { x: 0, y: 0 }, sprint: false,
    passPressed: false, throughPressed: false,
    shootHeld: false, shootReleased: false, switchPressed: false,
    aimWorld: null,
  };
  if (!me || m.phase !== 'play') return input;
  const owner = ball.owner;
  if (owner === me) {
    const goalDist = dist(me.x, me.y, 100, 32);
    let nearestOpp = 99;
    for (const p of m.players) {
      if (p.team === 1) nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, me.x, me.y));
    }
    if (goalDist < 26 && Math.abs(me.y - 32) < 19) {
      chargeFrames += 1;
      input.shootHeld = chargeFrames < 20;
      input.shootReleased = chargeFrames >= 20;
      if (input.shootReleased) chargeFrames = 0;
      input.aimWorld = { x: 100, y: 32 + (me.y < 32 ? 3.4 : -3.4) };
      return input;
    }
    chargeFrames = 0;
    if (nearestOpp < 3.6) {
      input.passPressed = true;
      input.aimWorld = { x: me.x + 18, y: me.y + (me.y < 32 ? 8 : -8) };
      return input;
    }
    const angle = angleTo(me.x, me.y, 100, 32 + (me.y - 32) * 0.35);
    input.move = { x: Math.cos(angle), y: Math.sin(angle) };
    input.sprint = nearestOpp > 7;
    return input;
  }
  chargeFrames = 0;
  if (owner && owner.team === 0) {
    // Support the carrier from a useful angle.
    const tx = clamp(owner.x + 10, 5, 95);
    const ty = clamp(me.home.y, 5, 59);
    const angle = angleTo(me.x, me.y, tx, ty);
    if (dist(me.x, me.y, tx, ty) > 3) input.move = { x: Math.cos(angle), y: Math.sin(angle) };
    return input;
  }
  // Defend: close the ball down, tackle in range.
  const angle = angleTo(me.x, me.y, ball.x, ball.y);
  input.move = { x: Math.cos(angle), y: Math.sin(angle) };
  input.sprint = dist(me.x, me.y, ball.x, ball.y) > 6;
  if (owner && owner.team === 1 && dist(me.x, me.y, owner.x, owner.y) < 1.9) {
    input.passPressed = true; // tackle
  }
  return input;
}

function simulate(m, seconds, stopWhen = null) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepMatch(m, autopilotInput(m), STEP);
    m.events.length = 0;
    if (stopWhen && stopWhen(m)) return true;
    if (m.phase === 'fulltime' || m.phase === 'shootout') return true;
  }
  return false;
}

const baseUi = () => ({
  menuIndex: 0,
  difficulty: 1,
  cupRound: 2,
  records: { cups: 1, wins: 7, goals: 19, bestGrade: 'A', quests: 11 },
  resultsPrompt: 'Press ENTER to continue',
  talentChoices: [],
  talentIndex: 0,
});

/** Stage one named scene; returns {match, screen, ui} for main.js to draw. */
export function stageShot(name, seed = 7) {
  const ui = baseUi();
  if (name === 'cover') {
    const m = createMatch({ seed, round: CUP_ROUNDS[2], difficulty: DIFFICULTIES[1], cup: true, talents: ['boots'] });
    simulate(m, 5);
    return { match: m, screen: 'title', ui };
  }
  if (name === 'goal') {
    // Try a few seeds and keep the first where Harbour score: same seed in,
    // same celebration out, but the frame always shows a real goal.
    for (let s = seed; s < seed + 8; s++) {
      const m = createMatch({ seed: s, round: CUP_ROUNDS[0], difficulty: DIFFICULTIES[1], cup: true, talents: ['golden'] });
      const hit = simulate(m, 300, (mm) => mm.phase === 'goal' && mm.lastScorerTeam === 0 && mm.phaseT < 2.35);
      if (hit && m.phase === 'goal') return { match: m, screen: 'match', ui };
    }
    const m = createMatch({ seed, round: CUP_ROUNDS[0], difficulty: DIFFICULTIES[1], cup: true, talents: ['golden'] });
    simulate(m, 60);
    return { match: m, screen: 'match', ui };
  }
  if (name === 'results') {
    let best = null;
    for (let s = seed; s < seed + 6; s++) {
      const m = createMatch({ seed: s, round: CUP_ROUNDS[0], difficulty: DIFFICULTIES[1], cup: false, talents: ['boots', 'golden'] });
      simulate(m, 420, (mm) => mm.phase === 'fulltime');
      if (!best || m.score[0] - m.score[1] > best.score[0] - best.score[1]) best = m;
      if (best.winner === 0 && best.score[0] >= 2) break;
    }
    ui.resultsPrompt = 'Press ENTER for the talent draft';
    return { match: best, screen: 'results', ui };
  }
  // match: an attacking moment with the HUD alive, first half.
  const m = createMatch({ seed, round: CUP_ROUNDS[1], difficulty: DIFFICULTIES[1], cup: true, talents: ['boots', 'lungs'] });
  simulate(m, 30);
  simulate(m, 38, (mm) => mm.phase === 'play' && !mm.banner && mm.ball.owner && mm.ball.owner.team === 0 && mm.ball.x > 58);
  return { match: m, screen: 'match', ui };
}
