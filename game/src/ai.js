// Team-mate and opponent brains. Each function returns a wish — where to run
// and, for the carrier, what to do with the ball — and match.js carries it out.
import { PITCH, TUNING } from './config.js';
import { angleTo, clamp, dist } from './rng.js';

export const goalX = (team) => (team === 0 ? PITCH.length : 0); // goal a team attacks
export const ownGoalX = (team) => (team === 0 ? 0 : PITCH.length);

/** Formation spot shifted by where the ball is: the whole block breathes. */
export function formationSpot(m, p) {
  const dir = p.team === 0 ? 1 : -1;
  const ballPull = (m.ball.x - 50) * 0.34 * dir;
  const hasBall = m.ball.owner && m.ball.owner.team === p.team;
  let x = p.home.x + ballPull * dir + (hasBall ? dir * 4 : -dir * 2);
  let y = p.home.y + (m.ball.y - 32) * 0.22;
  if (p.role === 'FW' && hasBall) x += dir * 6; // strikers stretch the line
  if (p.role === 'DF' && !hasBall) x -= dir * 3; // back line drops goal-side
  return { x: clamp(x, 3, 97), y: clamp(y, 4, 60) };
}

/** Nearest outfield player of a team to a point, optionally skipping one. */
export function nearestOf(m, team, x, y, skip = null) {
  let best = null;
  let bestD = Infinity;
  for (const p of m.players) {
    if (p.team !== team || p.role === 'GK' || p === skip) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/**
 * What an AI carrier does: dribble at goal, slip a pass when pressed, shoot
 * in range. Returns {moveAngle, speedFactor, action|null}.
 */
export function carrierDecision(m, p, skill) {
  const gx = goalX(p.team);
  const goalDist = dist(p.x, p.y, gx, 32);
  const presser = nearestOf(m, 1 - p.team, p.x, p.y);
  const pressDist = presser ? dist(presser.x, presser.y, p.x, p.y) : 99;
  p.decisionT -= m.dt;
  p.passCd = Math.max(0, (p.passCd ?? 0) - m.dt);
  if (p.decisionT <= 0) {
    p.decisionT = m.rng.range(0.3, 0.55);
    // Shoot when close and the angle is kind.
    if (goalDist < 26 && Math.abs(p.y - 32) < 20 && m.rng.chance(0.4 + skill.shotSkill * 0.5)) {
      const corner = 32 + (p.y < 32 ? 3.4 : -3.4) + m.rng.range(-1, 1) * (1.6 - skill.shotSkill);
      return { action: { type: 'shoot', tx: gx, ty: corner, power: clamp(goalDist / 30, 0.45, 1) } };
    }
    // Pass when pressed, or to switch play when a team-mate is freer.
    if ((pressDist < 5.5 || m.rng.chance(0.22)) && p.passCd <= 0) {
      const mate = bestPassTarget(m, p, skill);
      if (mate) {
        p.passCd = 1.1;
        return { action: { type: 'pass', to: mate, through: m.rng.chance(0.35) } };
      }
    }
  }
  // Dribble: head for goal, veering away from the nearest presser.
  let angle = angleTo(p.x, p.y, gx, 32 + (p.y - 32) * 0.4);
  if (presser && pressDist < 7) {
    const away = angleTo(presser.x, presser.y, p.x, p.y);
    angle = angle + Math.sin(away - angle) * 0.55;
  }
  const sprint = pressDist > 6 && goalDist > 18;
  return { moveAngle: angle, speedFactor: sprint ? 1 : 0.82, sprint };
}

/** The team-mate a pass should find: forward, open, not offside-trapped. */
export function bestPassTarget(m, p, skill) {
  const dir = p.team === 0 ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of m.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'GK') continue;
    const d = dist(p.x, p.y, mate.x, mate.y);
    if (d < 6 || d > 42) continue;
    const forward = (mate.x - p.x) * dir;
    const marker = nearestOf(m, 1 - p.team, mate.x, mate.y);
    const open = marker ? dist(marker.x, marker.y, mate.x, mate.y) : 20;
    const score = forward * 1.4 + open * 1.1 - d * 0.35 + m.rng.range(0, 4) * (1.2 - skill.shotSkill);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

/**
 * Off-ball wish for one player: press, contain, mark, support or hold shape.
 * `pressRank` 0 = closest defender to the ball, 1 = second, else shape.
 */
export function offBallWish(m, p, pressRank, skill, talents) {
  const ball = m.ball;
  const owner = ball.owner;
  const weHaveIt = owner && owner.team === p.team;
  const theyHaveIt = owner && owner.team !== p.team;
  if (p.role === 'GK') return keeperWish(m, p, skill);
  if (!owner) {
    // Loose ball: the closest two from each side chase, the rest hold shape.
    if (pressRank <= 1) return chase(ball.x + ball.vx * 0.25, ball.y + ball.vy * 0.25, p, true);
    return holdShape(m, p);
  }
  if (theyHaveIt) {
    if (pressRank === 0) {
      // Press the carrier's front foot; lunge when close enough.
      const lead = 0.35;
      return {
        ...chase(owner.x + owner.vx * lead, owner.y + owner.vy * lead, p, true),
        tackle: dist(p.x, p.y, owner.x, owner.y) < TUNING.tackleRange + 0.5 && p.tackleCd <= 0,
      };
    }
    if (pressRank === 1 && skill.press > 0.45) {
      // Second man cuts the return pass, goal-side of the carrier.
      const gx = ownGoalX(p.team);
      return chase((owner.x + gx) / 2, owner.y + (owner.y < 32 ? 6 : -6), p, false);
    }
    // Mark the nearest opponent, staying goal-side.
    const mark = nearestOf(m, 1 - p.team, p.x, p.y, owner);
    if (mark && dist(p.x, p.y, mark.x, mark.y) < 22) {
      const gx = ownGoalX(p.team);
      return chase(mark.x + (gx - mark.x) * 0.18, mark.y, p, false);
    }
    return holdShape(m, p);
  }
  // We have it: support angles and forward runs.
  const spot = formationSpot(m, p);
  const dir = p.team === 0 ? 1 : -1;
  const brave = talents && talents.has('captain') && p.team === 0 ? 5 : 0;
  if ((p.role === 'FW' || p.role === 'MF') && owner !== p) {
    const runX = clamp(spot.x + dir * (7 + brave), 4, 96);
    const runY = clamp(spot.y + (p.home.y < 32 ? -4 : 4), 4, 60);
    if (Math.abs(owner.x - p.x) < 34) return chase(runX, runY, p, true);
  }
  return chase(spot.x, spot.y, p, false);
}

function chase(tx, ty, p, sprint) {
  const d = dist(p.x, p.y, tx, ty);
  return {
    moveAngle: angleTo(p.x, p.y, tx, ty),
    speedFactor: d > 6 ? 1 : d > 2 ? 0.7 : 0.35,
    sprint: sprint && d > 5,
    arrive: d,
  };
}

function holdShape(m, p) {
  const spot = formationSpot(m, p);
  return chase(spot.x, spot.y, p, false);
}

/** Keeper: arc off the line toward the ball, rush loose balls in the box. */
export function keeperWish(m, p, skill) {
  const ball = m.ball;
  const gx = ownGoalX(p.team);
  const dir = p.team === 0 ? 1 : -1;
  const ballDist = dist(ball.x, ball.y, gx, 32);
  const looseInBox = !ball.owner && Math.abs(ball.x - gx) < PITCH.boxDepth && Math.abs(ball.y - 32) < 17;
  if (looseInBox && ballDist < 15) return chase(ball.x, ball.y, p, true);
  const out = clamp(14 - ballDist * 0.12, 2.2, 7) * (0.7 + skill.keeper * 0.5);
  const ty = 32 + clamp((ball.y - 32) * 0.55, -5.5, 5.5);
  return chase(gx + dir * out, ty, p, false);
}

/** The opponent's readable state for the intent panel. */
export function computeIntent(m) {
  const opp = 1;
  const owner = m.ball.owner;
  const diff = m.score[opp] - m.score[0];
  const late = m.half === 2 && m.halfElapsed > 55;
  if (m.phase === 'goal' && m.lastScorerTeam === opp) return 'CELEBRATING';
  if (owner && owner.team === opp) {
    const inOurHalf = owner.x < 50;
    if (late && diff < 0) return 'DESPERATE';
    if (m.possessionAge < 2.2 && owner.x < 62) return 'COUNTER';
    return inOurHalf ? 'BUILDING' : 'CHASING';
  }
  if (owner && owner.team === 0) {
    if (late && diff < 0) return 'DESPERATE';
    if (m.oppAi.press > 0.65) return 'PRESSING';
    return 'MARKING';
  }
  return late && diff !== 0 ? 'DESPERATE' : 'SETTLING';
}
