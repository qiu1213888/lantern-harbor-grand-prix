// race.js — the race itself: eight karts (the player plus seven AI rivals),
// arcade driving with drifting, pick-up items that reward the racers who are
// behind, lap counting, live positions and the finish order.

import {
  SAMPLES, LAP_LENGTH, TRACK_WIDTH, TOTAL_LAPS,
  locateOnTrack, pointAhead, itemBoxPositions, gridSlot, START_INDEX,
} from "./track.js";

// A tiny seeded generator so a race (and every staged screenshot) is
// reproducible from its seed instead of depending on the clock.
export function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// The field: names, kart colours and a skill rating (0..1) that sets each
// rival's pace. The player is YOU, in lantern red, starting 5th.
export const RACERS = [
  { name: "Miso", color: "#f2a541", skill: 0.97 },
  { name: "Pip", color: "#39c2a5", skill: 0.93 },
  { name: "Juno", color: "#7a5fd0", skill: 0.95 },
  { name: "Bram", color: "#4a90d9", skill: 0.9 },
  { name: "YOU", color: "#e23b3b", skill: 1.0 },
  { name: "Suki", color: "#ef7fb1", skill: 0.92 },
  { name: "Otto", color: "#8bc34a", skill: 0.88 },
  { name: "Wren", color: "#f4e04d", skill: 0.9 },
];
export const PLAYER_INDEX = 4;

// Items, drawn as icons in the HUD slot and over the kart that holds one.
// Chili Pepper: a burst of boost. Soap Slick: dropped behind, spins the
// next kart through it exactly once. Bubble Shield: blocks one spin.
export const ITEMS = {
  chili: { label: "Chili Boost", icon: "🌶" },
  soap: { label: "Soap Slick", icon: "🫧" },
  bubble: { label: "Bubble Shield", icon: "🛡" },
};

const TOP_SPEED = 248; // px per second on the racing surface
const BOOST_SPEED = 348;
const OFFTRACK_SPEED = 118;

function makeKart(i, rand) {
  const slot = gridSlot(i);
  const racer = RACERS[i];
  return {
    i,
    name: racer.name,
    color: racer.color,
    skill: racer.skill,
    isPlayer: i === PLAYER_INDEX,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    driftCharge: 0,
    sampleIndex: slot.index,
    lateral: 0,
    progress: -(((START_INDEX - slot.index) % SAMPLES.length) + SAMPLES.length) % SAMPLES.length / SAMPLES.length,
    lap: 1,
    finished: false,
    finishTime: null,
    item: null,
    boostTimer: 0,
    shieldTimer: 0,
    spinTimer: 0,
    itemCooldown: 2 + rand() * 4,
    laneOffset: (rand() * 2 - 1) * 24,
    lanePhase: rand() * Math.PI * 2,
    position: i + 1,
    offTrack: false,
  };
}

// A fresh race state. `phase` walks: grid (countdown) -> racing -> finished.
export function createRace(seed) {
  const rand = seededRandom(seed);
  return {
    seed,
    rand,
    phase: "grid",
    countdown: 3.6,
    time: 0,
    karts: RACERS.map((_, i) => makeKart(i, rand)),
    boxes: itemBoxPositions(),
    slicks: [], // dropped soap: {x, y, owner, age}
    particles: [],
    events: [], // one-frame messages for sound + banners: {type, kart}
    banner: null, // {text, until}
    playerLapSeen: 1,
  };
}

export function playerOf(race) { return race.karts[PLAYER_INDEX]; }

// What a kart draws from an item box. Racers who are behind draw stronger
// comebacks: the leader mostly gets a shield, last place mostly gets chili.
function drawItem(race, kart) {
  const r = race.rand();
  const behind = (kart.position - 1) / (race.karts.length - 1); // 0 leader .. 1 last
  const chiliChance = 0.18 + behind * 0.5;
  if (r < chiliChance) return "chili";
  if (r < chiliChance + 0.38) return "soap";
  return "bubble";
}

// Use the held item. Returns true when something actually happened.
export function useItem(race, kart) {
  if (!kart.item || kart.finished || kart.spinTimer > 0) return false;
  const item = kart.item;
  kart.item = null;
  if (item === "chili") {
    kart.boostTimer = Math.max(kart.boostTimer, 1.6);
    race.events.push({ type: "boost", kart });
  } else if (item === "soap") {
    race.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 30,
      y: kart.y - Math.sin(kart.angle) * 30,
      owner: kart.i,
      age: 0,
    });
    race.events.push({ type: "soapDrop", kart });
  } else if (item === "bubble") {
    kart.shieldTimer = 9;
    race.events.push({ type: "shield", kart });
  }
  return true;
}

// Spin a kart once (soap slick), unless its bubble shield eats the hit.
function spinKart(race, kart) {
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    race.events.push({ type: "shieldBlock", kart });
    return;
  }
  kart.spinTimer = 1.15;
  kart.speed *= 0.25;
  race.events.push({ type: "slip", kart });
}

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// AI driving: aim at a point ahead on the centreline, in a lane that wanders
// slowly, and lift off when the road bends hard. Mild rubber-banding keeps
// the pack honest: far behind the player they gain a little, far ahead they
// ease off, so a comeback is always possible but never gifted.
function aiControls(race, kart, dt) {
  const lookahead = 26 + Math.round(kart.speed * 0.11);
  const lane = kart.laneOffset + Math.sin(race.time * 0.35 + kart.lanePhase) * 14;
  const target = pointAhead(kart.sampleIndex, lookahead, lane);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleDelta(want, kart.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Curvature ahead: compare tangents now and further up the road.
  const here = SAMPLES[kart.sampleIndex];
  const far = SAMPLES[(kart.sampleIndex + 70) % SAMPLES.length];
  const bend = Math.abs(angleDelta(Math.atan2(far.ty, far.tx), Math.atan2(here.ty, here.tx)));
  let targetSpeed = TOP_SPEED * (0.8 + kart.skill * 0.17) * (1 - Math.min(0.42, bend * 0.34));

  const player = playerOf(race);
  const gap = (player.progress - kart.progress) * LAP_LENGTH; // px ahead of this kart
  if (gap > 700) targetSpeed *= 1.045;
  else if (gap < -700) targetSpeed *= 0.965;

  // Item use: boost on straights, drop soap when someone is close behind,
  // raise the shield as soon as it is drawn.
  kart.itemCooldown -= dt;
  if (kart.item && kart.itemCooldown <= 0) {
    const straight = bend < 0.35;
    const chased = race.karts.some((o) => o !== kart && !o.finished
      && (kart.progress - o.progress) * LAP_LENGTH > 0
      && (kart.progress - o.progress) * LAP_LENGTH < 130);
    if ((kart.item === "chili" && straight) || (kart.item === "soap" && chased) || kart.item === "bubble") {
      useItem(race, kart);
      kart.itemCooldown = 3 + race.rand() * 4;
    }
  }
  return { steer, throttle: kart.speed < targetSpeed ? 1 : 0.25, brake: kart.speed > targetSpeed + 55, drift: Math.abs(diff) > 0.85 && kart.speed > 150 };
}

// One kart's physics step. `controls` is {steer -1..1, throttle, brake, drift}.
function stepKart(race, kart, controls, dt) {
  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.angle += dt * 9; // one full, readable spin
    kart.speed = Math.max(0, kart.speed - 190 * dt);
    controls = { steer: 0, throttle: 0, brake: 0, drift: false };
  }
  const boosting = kart.boostTimer > 0;
  if (boosting) kart.boostTimer -= dt;
  if (kart.shieldTimer > 0) kart.shieldTimer -= dt;

  // Steering authority grows with speed, then tapers at the top end; a drift
  // turns harder, scrubs a little speed, and charges a mini-boost on release.
  const speed01 = Math.min(1, Math.abs(kart.speed) / TOP_SPEED);
  const turnRate = (1.5 + speed01 * 1.55) * (controls.drift ? 1.45 : 1);
  kart.steer = controls.steer;
  kart.drifting = Boolean(controls.drift && Math.abs(controls.steer) > 0.25 && kart.speed > 120);
  if (kart.speed > 4) kart.angle += controls.steer * turnRate * dt * Math.min(1, kart.speed / 70);
  if (kart.drifting) {
    kart.driftCharge = Math.min(1, kart.driftCharge + dt * 0.85);
    if (race.rand() < 0.7) spawnParticle(race, kart, "spark");
  } else if (kart.driftCharge > 0.45) {
    kart.boostTimer = Math.max(kart.boostTimer, 0.45 + kart.driftCharge * 0.5);
    kart.driftCharge = 0;
    race.events.push({ type: "driftBoost", kart });
  } else {
    kart.driftCharge = Math.max(0, kart.driftCharge - dt * 2);
  }

  const cap = boosting ? BOOST_SPEED : kart.offTrack ? OFFTRACK_SPEED : TOP_SPEED * (kart.isPlayer ? 1 : 0.82 + kart.skill * 0.16);
  if (controls.throttle > 0) {
    const accel = boosting ? 320 : 205;
    kart.speed += accel * controls.throttle * dt * (1 - Math.max(0, kart.speed) / (cap * 1.25));
  }
  if (controls.brake) kart.speed -= 300 * dt;
  kart.speed -= kart.speed * (kart.offTrack ? 0.9 : 0.32) * dt; // drag
  if (kart.drifting) kart.speed -= 26 * dt;
  kart.speed = Math.max(-70, Math.min(cap + 40, kart.speed));
  if (!controls.throttle && !controls.brake && Math.abs(kart.speed) < 3) kart.speed = 0;

  kart.x += Math.cos(kart.angle) * kart.speed * dt;
  kart.y += Math.sin(kart.angle) * kart.speed * dt;
  kart.x = Math.max(24, Math.min(1256, kart.x));
  kart.y = Math.max(24, Math.min(696, kart.y));

  // Where on the lap are we now? Unwrap the sample index into total progress
  // (in laps, negative on the grid) so laps and positions never flicker.
  const before = kart.sampleIndex;
  const loc = locateOnTrack(kart.x, kart.y, before);
  kart.sampleIndex = loc.index;
  kart.lateral = loc.lateral;
  kart.offTrack = Math.abs(loc.lateral) > TRACK_WIDTH / 2 - 6;
  let step = (loc.index - before) / SAMPLES.length;
  if (step > 0.5) step -= 1;
  if (step < -0.5) step += 1;
  kart.progress += step;
  kart.lap = Math.max(1, Math.min(TOTAL_LAPS, Math.floor(kart.progress) + 1));
  if (!kart.finished && kart.progress >= TOTAL_LAPS) {
    kart.finished = true;
    kart.finishTime = race.time;
    race.events.push({ type: "finish", kart });
  }
  if (boosting && race.rand() < 0.9) spawnParticle(race, kart, "flame");
  if (kart.offTrack && kart.speed > 60 && race.rand() < 0.5) spawnParticle(race, kart, "splash");
}

function spawnParticle(race, kart, kind) {
  race.particles.push({
    kind,
    x: kart.x - Math.cos(kart.angle) * 18 + (race.rand() * 10 - 5),
    y: kart.y - Math.sin(kart.angle) * 18 + (race.rand() * 10 - 5),
    vx: -Math.cos(kart.angle) * 40 + (race.rand() * 30 - 15),
    vy: -Math.sin(kart.angle) * 40 + (race.rand() * 30 - 15),
    life: kind === "flame" ? 0.32 : 0.5,
    age: 0,
  });
}

// Kart-to-kart bumps: soft circles that push apart and trade a little speed.
function collideKarts(race) {
  const karts = race.karts;
  for (let a = 0; a < karts.length; a++) {
    for (let b = a + 1; b < karts.length; b++) {
      const ka = karts[a];
      const kb = karts[b];
      const dx = kb.x - ka.x;
      const dy = kb.y - ka.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 34) {
        const push = ((34 - dist) / 2) * 0.8;
        const ux = dx / dist;
        const uy = dy / dist;
        ka.x -= ux * push; ka.y -= uy * push;
        kb.x += ux * push; kb.y += uy * push;
        const trade = (ka.speed - kb.speed) * 0.12;
        ka.speed -= trade; kb.speed += trade;
        if (ka.isPlayer || kb.isPlayer) race.events.push({ type: "bump", kart: ka.isPlayer ? ka : kb });
      }
    }
  }
}

// Item boxes, soap slicks and particles.
function stepPickups(race, dt) {
  for (const box of race.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of race.karts) {
      if (kart.finished || kart.item) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 30) {
        box.active = false;
        box.respawn = 6;
        kart.item = drawItem(race, kart);
        kart.itemCooldown = 1.2 + race.rand() * 2.5;
        race.events.push({ type: "pickup", kart });
        break;
      }
    }
  }
  for (const slick of race.slicks) slick.age += dt;
  race.slicks = race.slicks.filter((slick) => slick.age < 25);
  for (const kart of race.karts) {
    if (kart.finished || kart.spinTimer > 0) continue;
    const hit = race.slicks.find((s) => s.owner !== kart.i && s.age > 0.4
      && Math.hypot(kart.x - s.x, kart.y - s.y) < 26);
    if (hit) {
      race.slicks = race.slicks.filter((s) => s !== hit);
      spinKart(race, kart);
    }
  }
  for (const p of race.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  race.particles = race.particles.filter((p) => p.age < p.life);
}

// Live standings: finished karts by finish time, then by total progress.
export function standings(race) {
  return [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

// Advance the whole race. `playerControls` comes from keyboard/mouse;
// returns the events that happened this step (sounds, banners).
export function stepRace(race, playerControls, dt) {
  race.events = [];
  if (race.phase === "grid") {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = "racing";
      race.events.push({ type: "go", kart: playerOf(race) });
    }
    return race.events;
  }
  if (race.phase !== "racing") return race.events;
  race.time += dt;

  for (const kart of race.karts) {
    const controls = kart.finished
      ? { steer: 0, throttle: 0.4, brake: 0, drift: false }
      : kart.isPlayer ? playerControls : aiControls(race, kart, dt);
    stepKart(race, kart, controls, dt);
  }
  collideKarts(race);
  stepPickups(race, dt);

  const order = standings(race);
  order.forEach((kart, idx) => { kart.position = idx + 1; });

  const player = playerOf(race);
  if (player.lap > race.playerLapSeen && !player.finished) {
    race.playerLapSeen = player.lap;
    race.events.push({ type: "lap", kart: player });
  }
  if (player.finished) race.phase = "finished";
  return race.events;
}

export function formatTime(seconds) {
  if (seconds == null) return "--:--.-";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
