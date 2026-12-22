// main.js — wires the race to the page: keyboard and mouse driving, the
// fixed-step game loop, countdown/lap/finish banners and sounds, pause,
// mute and restart, plus staged scenes (?shot=grid|race|item|finish) that
// pose the real game for its screenshots.

import { createRace, stepRace, useItem, playerOf, standings } from "./race.js";
import { drawRace, VIEW_W, VIEW_H } from "./render.js";
import { SAMPLES, pointAhead, TOTAL_LAPS } from "./track.js";
import { ensureAudio, setMuted, isMuted, engineSound, sfx } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed")) || 20261222;
const shot = params.get("shot");

let race = createRace(seed);
const ui = { paused: false, banner: null, now: 0, muted: false };
const keys = new Set();
let mouseSteer = 0; // -1 left half held, +1 right half held
let lastCountdownBeep = 4;

function banner(text, seconds = 2.2) {
  ui.banner = { text, until: ui.now + seconds };
}

function startRace() {
  ensureAudio();
  race = createRace(seed + Math.floor(ui.now * 10) % 997);
  ui.paused = false;
  ui.banner = null;
  lastCountdownBeep = 4;
}

function togglePause() {
  if (race.phase === "racing" || race.phase === "grid") ui.paused = !ui.paused;
}

function toggleMute() {
  ensureAudio();
  setMuted(!isMuted());
  ui.muted = isMuted();
}

function fireItem() {
  ensureAudio();
  if (race.phase === "racing" && !ui.paused) useItem(race, playerOf(race));
}

// --- input ------------------------------------------------------------------

const GAME_KEYS = new Set([
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS",
  "KeyD", "Space", "ShiftLeft", "ShiftRight", "KeyP", "KeyM", "KeyR", "Enter",
]);

window.addEventListener("keydown", (event) => {
  if (GAME_KEYS.has(event.code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  ensureAudio();
  if (event.code === "Space") fireItem();
  else if (event.code === "KeyP" || event.code === "Escape") togglePause();
  else if (event.code === "KeyM") toggleMute();
  else if (event.code === "KeyR") startRace();
  else if (event.code === "Enter" && race.phase !== "racing") startRace();
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("blur", () => { keys.clear(); mouseSteer = 0; });

// Mouse driving: hold on the left or right half of the track to steer that
// way (with the throttle on), so the game is fully playable with the mouse.
canvas.addEventListener("pointerdown", (event) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  mouseSteer = x < VIEW_W / 2 ? -1 : 1;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!mouseSteer) return;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  mouseSteer = x < VIEW_W / 2 ? -1 : 1;
});
for (const type of ["pointerup", "pointercancel"]) {
  canvas.addEventListener(type, () => { mouseSteer = 0; });
}

document.getElementById("btn-start").addEventListener("click", startRace);
document.getElementById("btn-item").addEventListener("click", fireItem);
document.getElementById("btn-pause").addEventListener("click", togglePause);
document.getElementById("btn-mute").addEventListener("click", toggleMute);
document.getElementById("btn-restart").addEventListener("click", startRace);

function playerControls() {
  const left = keys.has("ArrowLeft") || keys.has("KeyA");
  const right = keys.has("ArrowRight") || keys.has("KeyD");
  const up = keys.has("ArrowUp") || keys.has("KeyW");
  const down = keys.has("ArrowDown") || keys.has("KeyS");
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0) + (left || right ? 0 : mouseSteer),
    throttle: up || mouseSteer !== 0 ? 1 : 0,
    brake: down,
    drift: keys.has("ShiftLeft") || keys.has("ShiftRight"),
  };
}

// --- events to sound and banners ---------------------------------------------

function handleEvents(events) {
  const player = playerOf(race);
  for (const event of events) {
    const mine = event.kart === player;
    if (event.type === "go") { sfx.countdown(true); banner("GO!", 1.1); }
    else if (event.type === "pickup" && mine) sfx.pickup();
    else if (event.type === "boost" && mine) sfx.boost();
    else if (event.type === "driftBoost" && mine) sfx.boost();
    else if (event.type === "soapDrop" && mine) sfx.soapDrop();
    else if (event.type === "shield" && mine) sfx.shield();
    else if (event.type === "slip") {
      sfx.slip();
      if (mine) banner("🫧 You slipped on soap!", 1.6);
    } else if (event.type === "shieldBlock" && mine) {
      sfx.shield();
      banner("🛡 Bubble shield blocked it!", 1.6);
    } else if (event.type === "bump" && mine) sfx.bump();
    else if (event.type === "lap" && mine) {
      sfx.lap();
      banner(player.lap >= TOTAL_LAPS ? "🏁 FINAL LAP!" : `LAP ${player.lap}/${TOTAL_LAPS}`);
    } else if (event.type === "finish" && mine) {
      sfx.finish(player.position === 1);
    }
  }
}

// --- staged screenshot scenes ------------------------------------------------
// Each ?shot= scene poses the real race state — same karts, track, items and
// HUD a player sees — so the screenshots are honest renders of the game.

function placeKart(kart, sampleIndex, lateral, progress) {
  const p = pointAhead(sampleIndex, 0, lateral);
  kart.x = p.x;
  kart.y = p.y;
  kart.angle = p.angle;
  kart.sampleIndex = ((sampleIndex % SAMPLES.length) + SAMPLES.length) % SAMPLES.length;
  kart.progress = progress;
  kart.lap = Math.max(1, Math.min(TOTAL_LAPS, Math.floor(progress) + 1));
  kart.speed = 210;
}

function refreshPositions() {
  standings(race).forEach((kart, idx) => { kart.position = idx + 1; });
}

function stageShot(name) {
  race = createRace(seed);
  const player = playerOf(race);
  if (name === "grid") {
    race.phase = "grid";
    race.countdown = 1.4; // all three start lights lit, "1" on screen
    return;
  }
  race.phase = "racing";
  if (name === "race") {
    // Lap 2 on the harbour front: the pack strung out, player boosting with
    // a chili in hand, item boxes ahead, finish gantry in frame.
    race.time = 74.3;
    const spots = [
      [184, -14, 1.17], [162, 16, 1.14], [140, -20, 1.12], [118, 10, 1.09],
      [96, -6, 1.07], [74, 18, 1.04], [52, -16, 1.02], [30, 8, 0.99],
    ];
    race.karts.forEach((kart, i) => placeKart(kart, spots[i][0], spots[i][1], spots[i][2]));
    player.item = "chili";
    player.boostTimer = 1.2;
    player.speed = 320;
    for (let i = 0; i < 16; i++) {
      race.particles.push({
        kind: "flame",
        x: player.x - Math.cos(player.angle) * (20 + i * 3),
        y: player.y - Math.sin(player.angle) * (20 + i * 3) + (i % 3 - 1) * 4,
        vx: 0, vy: 0, life: 0.4, age: i * 0.012,
      });
    }
    banner("LAP 2/3", 99);
  } else if (name === "item") {
    // The infield hairpin on lap 2: a soap slick down, a rival shielded,
    // the player holding a bubble shield, item boxes on the racing line.
    race.time = 96.8;
    const spots = [
      [730, -12, 1.62], [700, 18, 1.58], [670, -18, 1.55], [640, 8, 1.51],
      [610, -8, 1.48], [580, 16, 1.44], [550, -14, 1.41], [520, 10, 1.37],
    ];
    race.karts.forEach((kart, i) => placeKart(kart, spots[i][0], spots[i][1], spots[i][2]));
    player.item = "bubble";
    race.karts[2].shieldTimer = 6;
    race.karts[0].item = "soap";
    const slickAt = pointAhead(622, 0, -4);
    race.slicks.push({ x: slickAt.x, y: slickAt.y, owner: 0, age: 2 });
    const slickAt2 = pointAhead(562, 0, 14);
    race.slicks.push({ x: slickAt2.x, y: slickAt2.y, owner: 2, age: 2 });
    banner("Soap slick ahead!", 99);
  } else if (name === "finish") {
    // The player crosses the chequered line first at the end of lap 3,
    // confetti in the air, the pack still racing behind.
    race.time = 148.6;
    const spots = [
      [46, 14, 2.95], [24, -16, 2.92], [2, 8, 2.89], [880, -10, 2.86],
      [68, -4, 3.0], [855, 16, 2.83], [830, -14, 2.8], [805, 6, 2.77],
    ];
    race.karts.forEach((kart, i) => placeKart(kart, spots[i][0], spots[i][1], spots[i][2]));
    player.item = "chili";
    player.boostTimer = 0.8;
    player.speed = 330;
    const colours = ["flame", "spark", "splash"];
    for (let i = 0; i < 42; i++) {
      race.particles.push({
        kind: colours[i % 3],
        x: player.x + ((i * 37) % 190) - 95,
        y: player.y - 30 - ((i * 53) % 110),
        vx: 0, vy: 0, life: 0.9, age: (i % 7) * 0.05,
      });
    }
    banner("🏁 YOU CROSS FIRST!", 99);
  }
  refreshPositions();
  race.playerLapSeen = player.lap;
}

if (shot) stageShot(shot);

// --- game loop ----------------------------------------------------------------
// Fixed 120 Hz physics steps under a requestAnimationFrame render, so the
// driving feels the same on any display. In a staged shot scene the race is
// frozen (only the item boxes bob), keeping screenshots reproducible.

let lastTimestamp = null;
let accumulator = 0;
const STEP = 1 / 120;

function frame(timestamp) {
  requestAnimationFrame(frame);
  if (lastTimestamp == null) lastTimestamp = timestamp;
  const dt = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  ui.now += dt;

  if (!shot && !ui.paused) {
    accumulator += dt;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (race.phase === "grid") {
        const beep = Math.ceil(race.countdown - 0.6);
        if (beep < lastCountdownBeep && beep > 0) {
          lastCountdownBeep = beep;
          sfx.countdown(false);
        }
      }
      handleEvents(stepRace(race, playerControls(), STEP));
    }
  }
  const player = playerOf(race);
  engineSound(Math.min(1, Math.abs(player.speed) / 320), race.phase === "racing" && !ui.paused && !shot);
  drawRace(ctx, race, ui);
}
requestAnimationFrame(frame);

// A small handle for automated play-testing: read the live race, start a new
// one, fire the item. The game itself never reads it back.
window.lanternHarbor = {
  get race() { return race; },
  get paused() { return ui.paused; },
  samples: SAMPLES,
  startRace,
  fireItem,
};
