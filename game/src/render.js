// render.js — draws the whole harbour circuit on one 1280x720 canvas: the
// pre-rendered night track (water, lanterns, pagoda pond, kerbs, grid slots
// and the chequered finish), then the live layer — item boxes, soap slicks,
// karts with drivers, particles — and the HUD with lap counter, position
// tower, race clock and the held-item slot.

import { SAMPLES, TRACK_WIDTH, TOTAL_LAPS, gridSlot, START_INDEX } from "./track.js";
import { ITEMS, standings, formatTime, playerOf } from "./race.js";

export const VIEW_W = 1280;
export const VIEW_H = 720;

let backdrop = null;

// Deterministic scatter for lanterns and stars, so the backdrop is the same
// every load and in every screenshot.
function scatter(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function traceCentreline(ctx) {
  ctx.beginPath();
  SAMPLES.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
}

// The static scene, rendered once to an offscreen canvas: harbour water,
// festival ground, the track ribbon with red-and-white kerbs, start grid,
// finish chequers, lanterns along the edges and the pagoda in the infield.
function buildBackdrop() {
  const c = document.createElement("canvas");
  c.width = VIEW_W;
  c.height = VIEW_H;
  const ctx = c.getContext("2d");
  const rand = scatter(20261222);

  // Night harbour water with a soft radial glow over the circuit.
  const water = ctx.createRadialGradient(640, 380, 120, 640, 380, 820);
  water.addColorStop(0, "#1d4e63");
  water.addColorStop(0.55, "#14384e");
  water.addColorStop(1, "#0a1f33");
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Moonlit ripples.
  ctx.strokeStyle = "rgba(190,225,255,0.10)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 130; i++) {
    const x = rand() * VIEW_W;
    const y = rand() * VIEW_H;
    const w = 12 + rand() * 30;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y - 3, x + w, y);
    ctx.stroke();
  }

  // Festival ground the circuit sits on: a wide warm apron under the track.
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  traceCentreline(ctx);
  ctx.strokeStyle = "#27586b";
  ctx.lineWidth = TRACK_WIDTH + 86;
  ctx.stroke();
  traceCentreline(ctx);
  ctx.strokeStyle = "#2f6a72";
  ctx.lineWidth = TRACK_WIDTH + 58;
  ctx.stroke();

  // Kerbs: alternate red and white dashes just outside the ribbon edges.
  for (const side of [-1, 1]) {
    for (let i = 0; i < SAMPLES.length; i += 6) {
      const a = SAMPLES[i];
      const b = SAMPLES[(i + 6) % SAMPLES.length];
      const off = (TRACK_WIDTH / 2 + 5) * side;
      ctx.strokeStyle = (i / 6) % 2 === 0 ? "#d64541" : "#f6efe2";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * off, a.y + a.ny * off);
      ctx.lineTo(b.x + b.nx * off, b.y + b.ny * off);
      ctx.stroke();
    }
  }

  // The asphalt ribbon itself, with a lighter racing line worn into it.
  traceCentreline(ctx);
  ctx.strokeStyle = "#333d4d";
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  traceCentreline(ctx);
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = TRACK_WIDTH - 26;
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = "rgba(244,233,212,0.5)";
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 20]);
  traceCentreline(ctx);
  ctx.stroke();
  ctx.setLineDash([]);

  drawFinishLine(ctx);
  drawGridSlots(ctx);
  drawInfield(ctx, rand);
  drawLanterns(ctx, rand);
  drawStalls(ctx);
  return c;
}

// Chequered finish band across the harbour-front straight, with a gantry
// banner so the line reads at a glance in every screenshot.
function drawFinishLine(ctx) {
  const s = SAMPLES[START_INDEX];
  const half = TRACK_WIDTH / 2;
  const rows = 3;
  const cols = 8;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cellW = 11;
  const cellH = TRACK_WIDTH / cols;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? "#f8f4ea" : "#14181f";
      ctx.fillRect(-cellW * rows / 2 + r * cellW, -half + col * cellH, cellW, cellH);
    }
  }
  // Gantry posts and banner.
  ctx.fillStyle = "#8a5a1d";
  ctx.fillRect(-5, -half - 26, 10, 26);
  ctx.fillRect(-5, half, 10, 26);
  ctx.fillStyle = "#b3352c";
  ctx.fillRect(-16, -half - 58, 32, TRACK_WIDTH + 116);
  ctx.fillStyle = "#ffd98a";
  ctx.font = "bold 19px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillText("★ FINISH ★", 0, 0);
  ctx.restore();
  ctx.restore();
}

// Painted grid boxes where the eight karts line up.
function drawGridSlots(ctx) {
  ctx.strokeStyle = "rgba(248,244,234,0.85)";
  ctx.lineWidth = 3;
  for (let slot = 0; slot < 8; slot++) {
    const p = gridSlot(slot);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.strokeRect(-24, -17, 48, 34);
    ctx.restore();
  }
}

// Infield: the pagoda pond the hairpin wraps around, plus festival trees.
function drawInfield(ctx, rand) {
  // Pond.
  ctx.fillStyle = "#1a5d74";
  ctx.beginPath();
  ctx.ellipse(508, 330, 92, 66, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(190,225,255,0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();
  // Lily pads and koi glints.
  for (let i = 0; i < 14; i++) {
    const x = 508 + (rand() * 2 - 1) * 72;
    const y = 330 + (rand() * 2 - 1) * 48;
    ctx.fillStyle = i % 3 === 0 ? "#e8863b" : "#3f9e63";
    ctx.beginPath();
    ctx.ellipse(x, y, 7, 4.5, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pagoda silhouette with lit windows, on the pond's island.
  ctx.fillStyle = "#20303f";
  ctx.fillRect(492, 300, 32, 44);
  ctx.fillStyle = "#b3352c";
  for (const [w, y] of [[58, 302], [46, 282], [34, 264]]) {
    ctx.beginPath();
    ctx.moveTo(508 - w / 2, y);
    ctx.lineTo(508, y - 15);
    ctx.lineTo(508 + w / 2, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "#ffd98a";
  for (let i = 0; i < 6; i++) ctx.fillRect(498 + (i % 2) * 13, 308 + Math.floor(i / 2) * 12, 7, 8);
  // Cherry trees dotted around the infield and outer apron.
  const trees = [[300, 330], [330, 420], [700, 470], [820, 470], [920, 300], [300, 140], [560, 110], [120, 620], [1180, 620], [1180, 120]];
  for (const [x, y] of trees) {
    ctx.fillStyle = "#4a3220";
    ctx.fillRect(x - 3, y, 6, 16);
    ctx.fillStyle = "#d979a8";
    for (const [dx, dy, r] of [[0, -14, 20], [-15, -4, 14], [15, -4, 14]]) {
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,220,235,0.7)";
    ctx.beginPath();
    ctx.arc(x - 6, y - 18, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Paper lanterns strung along both edges of the circuit.
function drawLanterns(ctx, rand) {
  const colours = ["#ffb84d", "#ff7a59", "#ffd98a", "#ff9ecb"];
  for (let i = 0; i < SAMPLES.length; i += 30) {
    const s = SAMPLES[i];
    for (const side of [-1, 1]) {
      const off = (TRACK_WIDTH / 2 + 24) * side;
      const x = s.x + s.nx * off;
      const y = s.y + s.ny * off;
      const colour = colours[Math.floor(rand() * colours.length)];
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
      glow.addColorStop(0, colour);
      glow.addColorStop(1, "rgba(255,170,80,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(x, y, 7, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(120,60,20,0.8)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
}

// Festival stalls along the harbour front, below the start straight.
function drawStalls(ctx) {
  const awnings = ["#d64541", "#39c2a5", "#f2a541", "#7a5fd0", "#4a90d9"];
  for (let i = 0; i < 5; i++) {
    const x = 330 + i * 150;
    const y = 678;
    ctx.fillStyle = "#5a4030";
    ctx.fillRect(x, y, 104, 30);
    for (let s = 0; s < 6; s++) {
      ctx.fillStyle = s % 2 === 0 ? awnings[i] : "#f6efe2";
      ctx.fillRect(x - 4 + s * 19, y - 14, 19, 14);
    }
    ctx.fillStyle = "#ffd98a";
    ctx.beginPath();
    ctx.arc(x + 18, y + 12, 5, 0, Math.PI * 2);
    ctx.arc(x + 86, y + 12, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- live layer -------------------------------------------------------------

function drawItemBoxes(ctx, race, now) {
  for (const box of race.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(now * 3 + box.x * 0.05) * 3;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(now * 2 + box.y) * 0.18);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, "rgba(140,230,255,0.75)");
    glow.addColorStop(1, "rgba(140,230,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2fb9d8";
    ctx.strokeStyle = "#e8fbff";
    ctx.lineWidth = 2.5;
    roundRect(ctx, -14, -14, 28, 28, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 19px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, 1);
    ctx.restore();
  }
}

function drawSlicks(ctx, race) {
  for (const slick of race.slicks) {
    ctx.save();
    ctx.translate(slick.x, slick.y);
    ctx.fillStyle = "rgba(170,225,255,0.75)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 14, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (const [dx, dy, r] of [[-9, -3, 5], [4, 3, 6], [11, -4, 4]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// One kart, top-down: shadow, four wheels (front pair turned with the
// steering), coloured body with a racing stripe, seat and helmeted driver.
function drawKart(ctx, kart, now) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow, offset down-right.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(3, 5, 24, 15, kart.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(kart.angle);
  // Wheels.
  ctx.fillStyle = "#14181f";
  for (const [wx, wy, front] of [[13, -15, 1], [13, 15, 1], [-14, -16, 0], [-14, 16, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steer * 0.45);
    roundRect(ctx, -7, -4.5, 14, 9, 3);
    ctx.fill();
    ctx.restore();
  }
  // Body: nose cone, side pods and rear wing in the racer's colour.
  ctx.fillStyle = kart.color;
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 1.6;
  roundRect(ctx, -20, -13, 42, 26, 9);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(20, -8);
  ctx.lineTo(30, 0);
  ctx.lineTo(20, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-25, -16, 7, 32); // rear wing
  ctx.strokeRect(-25, -16, 7, 32);
  // Racing stripe.
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(-18, -3, 42, 6);
  // Seat and driver helmet.
  ctx.fillStyle = "#232a35";
  roundRect(ctx, -13, -9, 18, 18, 6);
  ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.arc(-3, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.stroke();
  ctx.fillStyle = "#f6efe2";
  ctx.beginPath();
  ctx.arc(-1, 0, 5.5, -0.9, 0.9);
  ctx.lineTo(-1, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Bubble shield: a soap-film dome around the kart.
  if (kart.shieldTimer > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const pulse = 30 + Math.sin(now * 5) * 2;
    ctx.fillStyle = "rgba(150,220,255,0.20)";
    ctx.strokeStyle = "rgba(190,240,255,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(-11, -13, 8, 4.5, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Held item floats above the kart; the player also gets a name tag and a
  // bouncing marker so they never lose themselves in the pack.
  if (kart.item) {
    ctx.font = "19px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(ITEMS[kart.item].icon, kart.x, kart.y - 30 + Math.sin(now * 4 + kart.i) * 2);
  }
  if (kart.isPlayer) {
    const bob = Math.sin(now * 5) * 3;
    ctx.fillStyle = "#ffd23f";
    ctx.strokeStyle = "#8a5a1d";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(kart.x - 9, kart.y - 52 + bob);
    ctx.lineTo(kart.x + 9, kart.y - 52 + bob);
    ctx.lineTo(kart.x, kart.y - 40 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = "bold 14px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.lineWidth = 3.5;
    ctx.strokeText("YOU", kart.x, kart.y - 58 + bob);
    ctx.fillText("YOU", kart.x, kart.y - 58 + bob);
  }
}

function drawParticles(ctx, race) {
  for (const p of race.particles) {
    const fade = 1 - p.age / p.life;
    if (p.kind === "flame") ctx.fillStyle = `rgba(255,${140 + Math.floor(fade * 90)},40,${fade})`;
    else if (p.kind === "spark") ctx.fillStyle = `rgba(255,220,120,${fade})`;
    else ctx.fillStyle = `rgba(170,225,255,${fade * 0.8})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.kind === "flame" ? 6 * fade + 2 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// --- HUD --------------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = "rgba(10,24,40,0.78)";
  ctx.strokeStyle = "rgba(255,217,138,0.55)";
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
}

function drawHud(ctx, race) {
  const player = playerOf(race);
  ctx.textBaseline = "middle";

  // Title + lap counter + race clock across the top.
  panel(ctx, 14, 12, 430, 54);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd98a";
  ctx.font = "bold 21px 'Trebuchet MS', sans-serif";
  ctx.fillText("🏮 Lantern Harbor Grand Prix", 28, 40);

  panel(ctx, 458, 12, 196, 54);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 27px 'Trebuchet MS', sans-serif";
  ctx.fillText(`LAP ${player.lap}/${TOTAL_LAPS}`, 556, 40);

  panel(ctx, 668, 12, 196, 54);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 25px 'Trebuchet MS', sans-serif";
  ctx.fillText(`TIME ${formatTime(race.time)}`, 766, 40);

  // Big position readout, top right.
  panel(ctx, 1096, 12, 170, 74);
  ctx.fillStyle = "#ffd23f";
  ctx.font = "bold 44px 'Trebuchet MS', sans-serif";
  ctx.fillText(`${player.position}`, 1148, 50);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 21px 'Trebuchet MS', sans-serif";
  ctx.fillText("/ 8", 1204, 58);

  // Position tower down the left edge.
  const order = standings(race);
  panel(ctx, 14, 80, 132, 30 + order.length * 27);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd98a";
  ctx.font = "bold 14px 'Trebuchet MS', sans-serif";
  ctx.fillText("POSITIONS", 26, 98);
  order.forEach((kart, idx) => {
    const y = 126 + idx * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.28)";
      roundRect(ctx, 20, y - 12, 120, 24, 6);
      ctx.fill();
    }
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(34, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `${kart.isPlayer ? "bold " : ""}15px 'Trebuchet MS', sans-serif`;
    ctx.fillText(`${idx + 1}. ${kart.name}`, 48, y);
    if (kart.finished) ctx.fillText("🏁", 118, y);
  });

  // Held-item slot, bottom right, with the speed readout beside it.
  panel(ctx, 1052, 612, 214, 94);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd98a";
  ctx.font = "bold 13px 'Trebuchet MS', sans-serif";
  ctx.fillText("ITEM  (SPACE)", 1159, 630);
  if (player.item) {
    ctx.font = "36px 'Trebuchet MS', sans-serif";
    ctx.fillText(ITEMS[player.item].icon, 1112, 668);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 17px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(ITEMS[player.item].label, 1140, 668);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "15px 'Trebuchet MS', sans-serif";
    ctx.fillText("drive through a ? box", 1159, 666);
  }
  panel(ctx, 14, 640, 170, 66);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 30px 'Trebuchet MS', sans-serif";
  ctx.fillText(`${Math.round(Math.abs(player.speed) * 0.55)}`, 72, 674);
  ctx.font = "bold 14px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffd98a";
  ctx.fillText("km/h", 128, 682);
  if (player.driftCharge > 0.05) {
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    roundRect(ctx, 28, 690, 142, 8, 4);
    ctx.fill();
    ctx.fillStyle = player.driftCharge > 0.45 ? "#ffd23f" : "#7fd4ff";
    roundRect(ctx, 28, 690, 142 * player.driftCharge, 8, 4);
    ctx.fill();
  }
}

// Centre-screen messages: countdown, lap banners, pause, help and results.
function drawOverlay(ctx, race, ui) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (race.phase === "grid") {
    const n = Math.ceil(race.countdown - 0.6);
    ctx.fillStyle = "rgba(10,24,40,0.16)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px 'Trebuchet MS', sans-serif";
    ctx.fillText("Eight karts on the grid — three laps of Lantern Harbor!", 640, 196);
    ctx.font = "19px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#ffd98a";
    ctx.fillText("WASD / arrows to drive · Shift to drift · Space for items · grab the ? boxes", 640, 234);
    // Start lights.
    for (let i = 0; i < 3; i++) {
      const lit = race.countdown < 3.6 - i;
      ctx.fillStyle = lit ? "#e23b3b" : "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(580 + i * 60, 300, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 92px 'Trebuchet MS', sans-serif";
    ctx.fillText(n > 0 ? String(n) : "GO!", 640, 392);
    return;
  }
  if (ui.banner && ui.now < ui.banner.until) {
    ctx.font = "bold 54px 'Trebuchet MS', sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.lineWidth = 8;
    ctx.strokeText(ui.banner.text, 640, 150);
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(ui.banner.text, 640, 150);
  }
  if (ui.paused) {
    ctx.fillStyle = "rgba(10,24,40,0.62)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 56px 'Trebuchet MS', sans-serif";
    ctx.fillText("PAUSED", 640, 320);
    ctx.font = "20px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#ffd98a";
    ctx.fillText("P to resume · R to restart · M to mute", 640, 374);
  }
  if (race.phase === "finished") {
    const player = playerOf(race);
    const order = standings(race);
    ctx.fillStyle = "rgba(10,24,40,0.55)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(ctx, 390, 108, 500, 470);
    ctx.fillStyle = "#ffd23f";
    ctx.font = "bold 46px 'Trebuchet MS', sans-serif";
    ctx.fillText(player.position === 1 ? "🏆 YOU WIN!" : `🏁 ${ordinal(player.position)} PLACE`, 640, 162);
    ctx.fillStyle = "#ffffff";
    ctx.font = "19px 'Trebuchet MS', sans-serif";
    ctx.fillText(`You crossed the finish in ${formatTime(player.finishTime)}`, 640, 204);
    order.forEach((kart, idx) => {
      const y = 252 + idx * 36;
      if (kart.isPlayer) {
        ctx.fillStyle = "rgba(255,210,63,0.28)";
        roundRect(ctx, 430, y - 16, 420, 32, 8);
        ctx.fill();
      }
      ctx.fillStyle = kart.color;
      ctx.beginPath();
      ctx.arc(466, y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `${kart.isPlayer ? "bold " : ""}20px 'Trebuchet MS', sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(`${idx + 1}. ${kart.name}`, 488, y);
      ctx.textAlign = "right";
      ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `Lap ${kart.lap}/${TOTAL_LAPS}`, 818, y);
      ctx.textAlign = "center";
    });
    ctx.fillStyle = "#ffd98a";
    ctx.font = "bold 20px 'Trebuchet MS', sans-serif";
    ctx.fillText("Press R or Start race to run it again", 640, 552);
  }
}

function ordinal(n) {
  return ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"][n - 1] || `${n}th`;
}

// Draw one frame. `ui` carries pause/banner/clock state from main.js.
export function drawRace(ctx, race, ui) {
  if (!backdrop) backdrop = buildBackdrop();
  ctx.drawImage(backdrop, 0, 0);
  drawSlicks(ctx, race);
  drawItemBoxes(ctx, race, ui.now);
  // Karts sorted by y so lower ones overlap upper ones naturally.
  for (const kart of [...race.karts].sort((a, b) => a.y - b.y)) drawKart(ctx, kart, ui.now);
  drawParticles(ctx, race);
  drawHud(ctx, race);
  drawOverlay(ctx, race, ui);
  if (ui.muted) {
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = "bold 16px 'Trebuchet MS', sans-serif";
    ctx.fillText("🔇 muted (M)", 1266, 596);
  }
}
