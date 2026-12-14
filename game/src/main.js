// Stillwater Ledger — a fishing day, kept in ink.
// Cast into the sweet spot, wait out the nibbles, set the hook on the bite,
// then win the tension duel: reel to gain line, ease off through the surges.
// Sell the day's catch, upgrade your gear, unlock wilder water, and fill the
// ledger with all 21 species — if the Leviathan lets you.
//
// Controls: mouse aims · hold/release SPACE or mouse to cast · press on the
// "!" to hook · hold to reel, release to ease · A/D steer · 1-4 bait ·
// B shop · L ledger · H help · M mute.

import { SPECIES, SPOTS, BAITS, GEAR, QUESTS, WEATHERS, RARITY, phaseOf, PHASE_NAMES } from './data.js';
import { ensureAudio, toggleMute, isMuted, sfx } from './audio.js';

const W = 1280, H = 720, SURFACE = 432;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------- persistent profile ----------------
const SAVE_KEY = 'stillwater-ledger-v1';
let P = {
  coins: 60, day: 1, spot: 0, bait: 0,
  gear: { rod: 0, reel: 0, line: 0, luck: 0 },
  unlocked: [true, false, false, false, false],
  log: {},            // id -> {count, best}
  totals: { caught: 0, earned: 0, casts: 0, escaped: 0 },
};
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw && !SHOT) P = Object.assign(P, JSON.parse(raw));
} catch (e) { /* private mode: play unsaved */ }
function save() { try { if (!SHOT) localStorage.setItem(SAVE_KEY, JSON.stringify(P)); } catch (e) {} }

// ---------------- session state ----------------
const S = {
  screen: 'title',        // title | play | shop | log | help | dayend
  mode: 'idle',           // idle | charging | casting | waiting | bite | fight | caught | escaped
  t: 0, hour: 6.2, weather: 0,
  aimX: 820, power: 0, powerDir: 1, chargeT: 0,
  bobber: null,           // {x,y,vx,vy,landed}
  castQuality: 0,         // 0..1 closeness to sweet spot
  sweetX: 860,
  waitT: 0, biteAt: 0, nibbleAt: 0, biteWindow: 0, hooked: null,
  fight: null,            // {sp, kg, dist, tension, stamina, surge, surgeT, slackT, strain, x, y, dir}
  lastCatch: null, msg: '', msgT: 0, toast: '', toastT: 0,
  dayCatch: [], dayEarned: 0, questDone: {},
  holding: false, steer: 0, shake: 0, flash: 0,
  particles: [], ripples: [], floaters: [], ambientFish: [], birds: [], clouds: [],
  buttons: [], shopTab: 0, logScroll: 0,
};
for (let i = 0; i < 7; i++) S.clouds.push({ x: rr(0, W), y: rr(36, 190), s: rr(0.6, 1.5), v: rr(4, 11) });
for (let i = 0; i < 5; i++) S.birds.push({ x: rr(0, W), y: rr(70, 200), v: rr(18, 34), ph: rr(0, 6) });
function seedAmbientFish() {
  S.ambientFish = [];
  const pool = SPECIES.filter(s => s.spot === P.spot);
  for (let i = 0; i < 9; i++) {
    const sp = pool[(rnd() * pool.length) | 0];
    S.ambientFish.push({ sp, x: rr(420, 1240), y: rr(SURFACE + 60, H - 60),
      dir: rnd() < 0.5 ? -1 : 1, v: rr(14, 42), ph: rr(0, 6), scale: rr(0.5, 1.1) });
  }
}
seedAmbientFish();
S.weather = (rnd() * WEATHERS.length) | 0;

const gearVal = k => GEAR.find(g => g.key === k).tiers[P.gear[k]][2];
function say(msg, dur = 2.6) { S.msg = msg; S.msgT = dur; }
function toast(msg) { S.toast = msg; S.toastT = 3.2; }

// ---------------- fishing logic ----------------
function newSweetSpot() {
  const reach = 620 + gearVal('rod') * 90;
  S.sweetX = rr(560, Math.min(1180, 430 + reach));
}
newSweetSpot();

function startCharge() {
  if (S.mode !== 'idle') return;
  S.mode = 'charging'; S.power = 0; S.powerDir = 1; S.chargeT = 0;
}
function releaseCast() {
  if (S.mode !== 'charging') return;
  const reach = 620 + gearVal('rod') * 90;
  const targetX = 430 + S.power * reach;
  // Aim nudges the landing; power decides most of it. Wind adds drift.
  const wind = S.weather === 1 ? rr(-36, 36) : rr(-12, 12);
  const landX = clamp(lerp(targetX, S.aimX, 0.35) + wind, 440, 1240);
  const sweetHalf = 46 + gearVal('rod') * 14;
  S.castQuality = clamp(1 - Math.abs(landX - S.sweetX) / (sweetHalf * 3.2), 0, 1);
  S.bobber = { x: 372, y: 292, x0: 372, y0: 292, landX, t: 0, dur: 0.85 + S.power * 0.5, landed: false };
  S.mode = 'casting';
  P.totals.casts++;
  advanceTime(0.12);
  sfx.cast();
}
function landBobber() {
  const b = S.bobber;
  b.landed = true; b.x = b.landX; b.y = SURFACE;
  splash(b.x, SURFACE, 14);
  ripple(b.x, 1);
  sfx.splash(false);
  S.mode = 'waiting';
  const luck = gearVal('luck');
  const base = rr(2.2, 6.5) / (WEATHERS[S.weather].bite * (0.55 + S.castQuality * 0.9) * (1 + luck * 0.13));
  S.biteAt = S.t + Math.max(0.9, base);
  S.nibbleAt = S.t + rr(0.7, Math.max(1.0, base * 0.7));
  if (S.castQuality > 0.82) say('Perfect cast — right in the sweet spot!', 2.2);
  else if (S.castQuality > 0.5) say('Good cast. Now we wait…', 1.8);
  else say('A splashy cast. The fish are wary…', 1.8);
}
function pickSpecies() {
  const phase = phaseOf(S.hour);
  const luck = gearVal('luck');
  const pool = SPECIES.filter(s => s.spot === P.spot).map(sp => {
    let w = [100, 46, 20, 7, 2.2][sp.rarity];
    w *= 1 + luck * sp.rarity * 0.22;                       // charm favours rarity
    w *= 0.35 + S.castQuality * (sp.rarity >= 2 ? 2.4 : 0.8); // sweet spot draws the shy ones
    if (sp.time === phase) w *= 2.6; else if (sp.time !== -1) w *= 0.35;
    if (sp.bait === P.bait) w *= 2.2; else if (sp.bait !== -1) w *= 0.55;
    if (S.weather === 3 && sp.rarity >= 2) w *= 1.5;        // rain wakes the big ones
    return { sp, w };
  });
  let total = pool.reduce((a, p) => a + p.w, 0), roll = rnd() * total;
  for (const p of pool) { roll -= p.w; if (roll <= 0) return p.sp; }
  return pool[0].sp;
}
function startBite() {
  S.mode = 'bite';
  S.hooked = pickSpecies();
  S.biteWindow = 0.85 - S.hooked.rarity * 0.07;   // rarer = quicker hands
  ripple(S.bobber.x, 2.2);
  splash(S.bobber.x, SURFACE, 10);
  sfx.bite();
}
function missBite(early) {
  S.mode = 'idle'; S.bobber = null; S.hooked = null;
  say(early ? 'Too eager — you pulled it from its mouth.' : 'It spat the hook. Gone.', 2.4);
  sfx.escape();
  newSweetSpot();
}
function hookFish() {
  const sp = S.hooked;
  const kg = +(rr(sp.kg[0], sp.kg[1]) * (0.75 + rnd() * 0.6)).toFixed(2);
  const dist = clamp((S.bobber.x - 400) / 8, 18, 95);
  S.fight = {
    sp, kg, dist, maxDist: dist, tension: 34, stamina: 1,
    surge: 0, surgeT: rr(1.2, 2.4), warnT: 0, slackT: 0, strain: 0,
    x: S.bobber.x, y: SURFACE + 90, dir: 1, jumpT: 0, reelTickT: 0,
  };
  S.mode = 'fight';
  S.bobber = null;
  splash(S.fight.x, SURFACE, 22);
  S.shake = 5;
  say(`Hooked! Something ${sp.rarity >= 2 ? 'serious' : 'lively'} is on the line…`, 2.2);
  sfx.hook();
}
function updateFight(dt) {
  const f = S.fight, sp = f.sp;
  const reel = gearVal('reel'), line = gearVal('line');
  // Surge cycle: warn (fish turns, line sings), then a hard run.
  f.surgeT -= dt;
  if (f.surgeT <= 0 && f.warnT <= 0 && f.surge <= 0) { f.warnT = 0.55; }
  if (f.warnT > 0) { f.warnT -= dt; if (f.warnT <= 0) { f.surge = rr(0.7, 1.3); sfx.surge(); } }
  const surging = f.surge > 0;
  if (surging) f.surge -= dt;
  const pull = (0.35 + sp.fight * 1.15) * (surging ? 2.6 : 1) * (0.45 + f.stamina * 0.75);
  // Tension: reeling loads the line; the fish loads it too; easing sheds it.
  if (S.holding) f.tension += (30 + pull * 16) * dt;
  else f.tension -= 46 * dt;
  f.tension += pull * 7 * dt;
  f.tension = clamp(f.tension, 0, 118);
  // Line gained/lost.
  if (S.holding && f.tension < 104) f.dist -= (7.5 + reel * 2.2) * (f.tension > 55 ? 1.25 : 0.8) * dt;
  if (surging && !S.holding) f.dist += pull * 4.6 * dt;
  if (f.tension <= 2) { f.slackT += dt; } else f.slackT = Math.max(0, f.slackT - dt * 2);
  // Steering with the fish's run keeps the angle kind.
  f.dir = Math.sin(S.t * (0.7 + sp.fight)) > 0 ? 1 : -1;
  const steered = S.steer === f.dir;
  if (steered && S.holding) f.dist -= 2.4 * dt;
  // Stamina drains fastest in the green tension band.
  const inGreen = f.tension >= 38 && f.tension <= 82;
  if (inGreen) f.stamina -= dt * (0.072 + reel * 0.018) * (1.25 - sp.fight * 0.55);
  else if (f.tension > 82) f.stamina -= dt * 0.02;
  f.stamina = clamp(f.stamina, 0, 1);
  if (f.stamina <= 0.02) f.dist -= 9 * dt;   // spent fish comes to hand
  // Strain: time spent in the red risks a snap, line quality forgives.
  if (f.tension > 96) f.strain += dt * (1.5 - line * 0.24); else f.strain = Math.max(0, f.strain - dt * 0.7);
  // Fish position follows distance; it leaps when surging near the top.
  f.x = 400 + f.dist * 8 + Math.sin(S.t * 2.1) * 16;
  f.y = SURFACE + 78 + Math.sin(S.t * 1.7) * 34 + (surging ? -26 : 0);
  if (S.holding) { f.reelTickT -= dt; if (f.reelTickT <= 0) { sfx.reelTick(); f.reelTickT = 0.09; } }
  if (rnd() < dt * 6) ripple(clamp(f.x, 430, 1250), rr(0.7, 1.4));
  if (f.strain > 1) return endFight('snap');
  if (f.slackT > 2.6) return endFight('slack');
  if (f.dist > 118) return endFight('run');
  if (f.dist <= 2.5) return endFight('caught');
}
function endFight(how) {
  const f = S.fight;
  if (how !== 'caught') {
    P.totals.escaped++;
    S.mode = 'escaped'; S.escapeT = 1.6;
    say(how === 'snap' ? 'The line snapped! Ease off in the red.' :
        how === 'slack' ? 'Too much slack — it shook free.' :
        'It ran for deep water and won.', 2.8);
    splash(clamp(f.x, 430, 1250), SURFACE, 18);
    sfx[how === 'snap' ? 'snap' : 'escape']();
    S.fight = null; newSweetSpot(); save();
    return;
  }
  const sp = f.sp;
  const sizeBonus = clamp((f.kg - sp.kg[0]) / Math.max(0.01, sp.kg[1] - sp.kg[0]), 0, 1.4);
  const value = Math.max(1, Math.round(sp.price * (0.55 + sizeBonus * 0.9)));
  const isNew = !P.log[sp.id];
  const rec = P.log[sp.id] || { count: 0, best: 0 };
  rec.count++; rec.best = Math.max(rec.best, f.kg);
  P.log[sp.id] = rec;
  P.coins += value; P.totals.caught++; P.totals.earned += value;
  S.dayCatch.push({ sp, kg: f.kg, value });
  S.dayEarned += value;
  S.lastCatch = { sp, kg: f.kg, value, isNew, record: f.kg >= rec.best && rec.count > 1 };
  S.mode = 'caught';
  splash(430, SURFACE, 26);
  for (let i = 0; i < 26; i++) sparkle(430 + rr(-30, 60), SURFACE - rr(0, 130), RARITY[sp.rarity].color);
  sfx.catchFanfare(sp.rarity); sfx.coin();
  checkQuests();
  S.fight = null; newSweetSpot(); save();
}
function checkQuests() {
  for (const q of QUESTS) {
    if (S.questDone[q.id]) continue;
    const prog = q.kind === 'catch' ? S.dayCatch.length
      : q.kind === 'earn' ? S.dayEarned
      : S.dayCatch.filter(c => c.sp.rarity >= 2).length;
    if (prog >= q.goal) {
      S.questDone[q.id] = true;
      P.coins += q.reward;
      toast(`Quest complete: ${q.text}  (+${q.reward} coins)`);
      sfx.quest();
    }
  }
}
function advanceTime(h) {
  S.hour += h;
  if (S.hour >= 22 && S.screen === 'play') endDay();
}
function endDay() {
  S.screen = 'dayend'; S.mode = 'idle'; S.bobber = null; S.fight = null;
  sfx.dayEnd();
}
function nextDay() {
  P.day++; S.hour = 6.2; S.dayCatch = []; S.dayEarned = 0; S.questDone = {};
  S.weather = (rnd() * WEATHERS.length) | 0;
  S.screen = 'play'; seedAmbientFish(); newSweetSpot(); save();
  say(`Day ${P.day} — ${WEATHERS[S.weather].name.toLowerCase()} skies over ${SPOTS[P.spot].name}.`, 3);
}

// ---------------- particles ----------------
function splash(x, y, n) {
  for (let i = 0; i < n; i++) S.particles.push({
    x: x + rr(-8, 8), y, vx: rr(-70, 70), vy: rr(-190, -60), g: 620,
    life: rr(0.35, 0.8), t: 0, r: rr(1.5, 3.6), c: 'rgba(235,248,255,0.9)' });
}
function sparkle(x, y, c) {
  S.particles.push({ x, y, vx: rr(-40, 40), vy: rr(-70, -10), g: -30,
    life: rr(0.6, 1.3), t: 0, r: rr(1.6, 3.2), c });
}
function ripple(x, s) { S.ripples.push({ x, r: 4, max: 46 * s, t: 0 }); }

// ---------------- update ----------------
function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (S.toastT > 0) S.toastT -= dt;
  S.shake = Math.max(0, S.shake - dt * 14);
  for (const c of S.clouds) { c.x += c.v * dt; if (c.x > W + 160) c.x = -160; }
  for (const b of S.birds) { b.x += b.v * dt; if (b.x > W + 40) { b.x = -40; b.y = rr(70, 210); } }
  for (const f of S.ambientFish) {
    f.x += f.dir * f.v * dt;
    if (f.x > 1260) f.dir = -1; if (f.x < 410) f.dir = 1;
    // Curious fish drift toward a waiting bobber.
    if (S.mode === 'waiting' && S.bobber && Math.abs(f.x - S.bobber.x) < 190)
      f.x += Math.sign(S.bobber.x - f.x) * 22 * dt;
  }
  S.particles = S.particles.filter(p => (p.t += dt) < p.life);
  for (const p of S.particles) { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  S.ripples = S.ripples.filter(r => (r.t += dt) < 1.4);
  for (const r of S.ripples) r.r = 4 + (r.max - 4) * (r.t / 1.4);
  if (S.screen !== 'play') return;
  if (S.mode === 'charging') {
    S.chargeT += dt;
    S.power += S.powerDir * dt * 0.85;
    if (S.power > 1) { S.power = 1; S.powerDir = -1; }
    if (S.power < 0) { S.power = 0; S.powerDir = 1; }
  } else if (S.mode === 'casting' && S.bobber) {
    const b = S.bobber; b.t += dt;
    const k = clamp(b.t / b.dur, 0, 1);
    b.x = lerp(b.x0, b.landX, k);
    b.y = lerp(b.y0, SURFACE, k) - Math.sin(k * Math.PI) * 150;
    if (k >= 1) landBobber();
  } else if (S.mode === 'waiting') {
    if (S.t >= S.nibbleAt && S.t < S.biteAt) {
      ripple(S.bobber.x, 0.8); sfx.nibble();
      S.nibbleAt = S.t + rr(0.8, 1.8);
      if (rnd() < 0.4) say('A nibble… not yet. Wait for the plunge.', 1.4);
    }
    if (S.t >= S.biteAt) startBite();
  } else if (S.mode === 'bite') {
    S.biteWindow -= dt;
    if (S.biteWindow <= 0) missBite(false);
  } else if (S.mode === 'fight') {
    if (!SHOT) updateFight(dt);   // screenshot presets hold the duel mid-frame
    else if (S.fight) { S.fight.x = 768 + Math.sin(S.t * 2.1) * 14; S.fight.y = SURFACE + 96 + Math.sin(S.t * 1.7) * 12; }
  } else if (S.mode === 'escaped') {
    S.escapeT -= dt;
    if (S.escapeT <= 0) S.mode = 'idle';
  }
  if (S.mode === 'idle' || S.mode === 'waiting') advanceTime(dt * 0.004);
}

// ---------------- drawing helpers ----------------
function rrPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(x, y, w, h, alpha = 0.92) {
  ctx.fillStyle = `rgba(16,34,42,${alpha})`;
  rrPath(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(240,220,170,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(str, x, y, size = 18, color = '#f3ead2', align = 'left', bold = false, font = 'Georgia, serif') {
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, action, opts = {}) {
  const hov = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? 'rgba(70,84,90,0.85)' : hov ? '#e8b34b' : (opts.fill || 'rgba(38,66,78,0.95)');
  rrPath(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(240,220,170,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 17,
    opts.disabled ? '#9db0b6' : hov ? '#26303a' : '#f3ead2', 'center', true);
  if (!opts.disabled) S.buttons.push({ x, y, w, h, action });
}
function drawFishShape(x, y, len, sp, dir = 1, alpha = 1, wiggle = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = alpha;
  const hgt = len * 0.29, wag = Math.sin(S.t * 9 + wiggle) * len * 0.06;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.68, -hgt * 0.75 + wag);
  ctx.lineTo(-len * 0.62, wag * 0.4);
  ctx.lineTo(-len * 0.68, hgt * 0.75 + wag);
  ctx.closePath(); ctx.fill();
  // body
  const grad = ctx.createLinearGradient(0, -hgt, 0, hgt);
  grad.addColorStop(0, sp.body); grad.addColorStop(1, sp.fin);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-len * 0.45, 0);
  ctx.quadraticCurveTo(-len * 0.1, -hgt, len * 0.34, -hgt * 0.42);
  ctx.quadraticCurveTo(len * 0.52, 0, len * 0.34, hgt * 0.42);
  ctx.quadraticCurveTo(-len * 0.1, hgt, -len * 0.45, 0);
  ctx.fill();
  // dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.14, -hgt * 0.78);
  ctx.quadraticCurveTo(len * 0.02, -hgt * 1.18, len * 0.18, -hgt * 0.62);
  ctx.quadraticCurveTo(len * 0.0, -hgt * 0.55, -len * 0.14, -hgt * 0.78);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(len * 0.08, hgt * 0.35, len * 0.13, hgt * 0.3, 0.7, 0, Math.PI * 2);
  ctx.fill();
  // gill + eye + sheen
  ctx.strokeStyle = 'rgba(20,30,36,0.35)'; ctx.lineWidth = Math.max(1, len * 0.02);
  ctx.beginPath(); ctx.arc(len * 0.22, 0, hgt * 0.55, -1.1, 1.1); ctx.stroke();
  ctx.fillStyle = '#14202a';
  ctx.beginPath(); ctx.arc(len * 0.36, -hgt * 0.18, Math.max(1.6, len * 0.035), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.arc(len * 0.375, -hgt * 0.24, Math.max(0.8, len * 0.014), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.ellipse(-len * 0.02, -hgt * 0.42, len * 0.3, hgt * 0.22, -0.08, 0, Math.PI * 2); ctx.fill();
  if (sp.id === 'lantern' || sp.id === 'levi') {
    const glow = ctx.createRadialGradient(len * 0.5, -hgt * 0.5, 2, len * 0.5, -hgt * 0.5, len * 0.5);
    glow.addColorStop(0, 'rgba(255,220,130,0.85)'); glow.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(len * 0.5, -hgt * 0.5, len * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------------- scene ----------------
function skyColors() {
  const phase = phaseOf(S.hour);
  const base = SPOTS[P.spot].sky;
  if (phase === 3) return ['#131f38', '#2c3a5c'];
  if (phase === 2) return ['#e87f4f', '#f7c98b'];
  if (phase === 0) return ['#f2b879', base[1]];
  return S.weather === 2 || S.weather === 3 ? ['#8fa8b5', '#c8d6da'] : base;
}
function drawScene() {
  const spot = SPOTS[P.spot], phase = phaseOf(S.hour);
  const [skyTop, skyBot] = skyColors();
  const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, skyTop); sky.addColorStop(1, skyBot);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, SURFACE);
  // sun / moon
  const sunK = clamp((S.hour - 6) / 16, 0, 1);
  const sunX = lerp(140, 1140, sunK), sunY = SURFACE - 60 - Math.sin(sunK * Math.PI) * 250;
  if (phase === 3) {
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath(); ctx.arc(1080, 96, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = skyTop;
    ctx.beginPath(); ctx.arc(1096, 86, 26, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 70; i++) {
      const sx = (i * 173) % W, sy = (i * 97) % 300;
      ctx.fillStyle = `rgba(255,255,240,${0.35 + 0.4 * Math.abs(Math.sin(S.t + i))})`;
      ctx.fillRect(sx, sy, 2, 2);
    }
  } else if (S.weather !== 2 && S.weather !== 3) {
    const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 130);
    glow.addColorStop(0, 'rgba(255,236,180,0.95)'); glow.addColorStop(0.25, 'rgba(255,214,130,0.55)');
    glow.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = glow; ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
    ctx.fillStyle = '#ffedb8';
    ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, Math.PI * 2); ctx.fill();
  }
  // clouds
  ctx.fillStyle = phase === 3 ? 'rgba(40,52,80,0.8)' : S.weather >= 2 ? 'rgba(120,138,148,0.85)' : 'rgba(255,252,244,0.88)';
  for (const c of S.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 62 * c.s, 19 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x - 38 * c.s, c.y + 6 * c.s, 40 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 42 * c.s, c.y + 5 * c.s, 44 * c.s, 15 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // birds
  if (phase !== 3) {
    ctx.strokeStyle = 'rgba(38,52,60,0.75)'; ctx.lineWidth = 2;
    for (const b of S.birds) {
      const flap = Math.sin(S.t * 7 + b.ph) * 5;
      ctx.beginPath();
      ctx.moveTo(b.x - 10, b.y + flap); ctx.quadraticCurveTo(b.x - 3, b.y - 4, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 3, b.y - 4, b.x + 10, b.y + flap);
      ctx.stroke();
    }
  }
  // hills + treeline (two parallax layers, deterministic silhouettes)
  const hill = (baseY, amp, color, off) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, SURFACE);
    for (let x = 0; x <= W; x += 32) {
      const y = baseY - Math.abs(Math.sin((x + off) * 0.004)) * amp - Math.sin((x + off) * 0.017) * 12;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  };
  hill(SURFACE - 96, 120, spot.hill, P.spot * 300);
  hill(SURFACE - 34, 66, spot.hill2, 700 + P.spot * 300);
  ctx.fillStyle = spot.hill2;
  for (let i = 0; i < 26; i++) {
    const tx = (i * 97 + P.spot * 61) % W, th = 34 + ((i * 53) % 30);
    const ty = SURFACE - 26 - Math.abs(Math.sin((tx + 700 + P.spot * 300) * 0.004)) * 66;
    ctx.beginPath();
    ctx.moveTo(tx, ty - th); ctx.lineTo(tx - 11, ty); ctx.lineTo(tx + 11, ty);
    ctx.closePath(); ctx.fill();
  }
  // water body (side view: we see beneath the surface)
  const water = ctx.createLinearGradient(0, SURFACE, 0, H);
  water.addColorStop(0, spot.water[0]); water.addColorStop(1, spot.water[1]);
  ctx.fillStyle = water; ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // light rays + caustic shimmer
  ctx.save(); ctx.beginPath(); ctx.rect(0, SURFACE, W, H - SURFACE); ctx.clip();
  if (phase !== 3) {
    ctx.fillStyle = 'rgba(255,246,200,0.07)';
    for (let i = 0; i < 6; i++) {
      const rx = ((i * 230 + S.t * 14) % (W + 300)) - 150;
      ctx.beginPath();
      ctx.moveTo(rx, SURFACE); ctx.lineTo(rx + 60, SURFACE);
      ctx.lineTo(rx + 150, H); ctx.lineTo(rx + 40, H);
      ctx.closePath(); ctx.fill();
    }
  }
  // lake bed, rocks, weeds
  ctx.fillStyle = 'rgba(24,44,40,0.55)';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H - 26 - Math.abs(Math.sin(x * 0.011 + P.spot)) * 30);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,160,110,0.7)'; ctx.lineWidth = 3;
  for (let i = 0; i < 22; i++) {
    const wx = 430 + ((i * 149 + P.spot * 77) % 830);
    const sway = Math.sin(S.t * 1.3 + i) * 7;
    ctx.beginPath(); ctx.moveTo(wx, H - 30);
    ctx.quadraticCurveTo(wx + sway, H - 80, wx + sway * 1.6, H - 118 - (i % 4) * 14);
    ctx.stroke();
  }
  // ambient fish
  for (const f of S.ambientFish)
    drawFishShape(f.x, f.y + Math.sin(S.t * 1.4 + f.ph) * 7, 54 * f.scale, f.sp, f.dir, 0.72, f.ph);
  // bubbles
  ctx.fillStyle = 'rgba(230,248,255,0.5)';
  for (let i = 0; i < 16; i++) {
    const bx = 450 + ((i * 211) % 800), by = H - ((S.t * 26 + i * 67) % 240);
    ctx.beginPath(); ctx.arc(bx + Math.sin(S.t * 2 + i) * 4, by, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // surface line + sparkle
  ctx.fillStyle = phase === 3 ? 'rgba(200,220,255,0.5)' : 'rgba(255,255,255,0.65)';
  ctx.fillRect(0, SURFACE - 1.5, W, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 34; i++) {
    const sx = (i * 127 + Math.sin(S.t * 2 + i) * 14 + W) % W;
    ctx.fillRect(sx, SURFACE + 4 + (i % 5) * 7, 16 + (i % 4) * 9, 2);
  }
  // ripples
  ctx.strokeStyle = 'rgba(240,252,255,0.75)';
  for (const r of S.ripples) {
    ctx.globalAlpha = 1 - r.t / 1.4; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, SURFACE + 3, r.r, r.r * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (S.weather === 3) drawRain();
  drawDockAndAngler();
}
function drawRain() {
  ctx.strokeStyle = 'rgba(210,232,245,0.5)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const rx = (i * 149 + S.t * 420) % W, ry = (i * 89 + S.t * 640) % H;
    ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 17);
  }
  ctx.stroke();
}
const ROD_BASE = { x: 318, y: 356 };
function rodTip() {
  const bend = S.mode === 'fight' ? clamp(S.fight.tension / 100, 0, 1.15) * 46
    : S.mode === 'charging' ? -S.power * 26 : Math.sin(S.t * 1.6) * 3;
  const castSwing = S.mode === 'casting' ? Math.sin(clamp(S.bobber.t / S.bobber.dur, 0, 1) * Math.PI) * -34 : 0;
  return { x: 392 + bend * 0.55, y: 272 + bend + castSwing };
}
function drawDockAndAngler() {
  const spot = SPOTS[P.spot];
  // dock planks + posts
  ctx.fillStyle = spot.dock;
  ctx.fillRect(36, SURFACE - 8, 330, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let x = 52; x < 360; x += 34) ctx.fillRect(x, SURFACE - 8, 3, 14);
  ctx.fillStyle = spot.dock;
  ctx.fillRect(70, SURFACE + 4, 16, 120); ctx.fillRect(300, SURFACE + 4, 16, 132);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(70, SURFACE + 4, 5, 120); ctx.fillRect(300, SURFACE + 4, 5, 132);
  // crate, bucket, lantern
  ctx.fillStyle = '#9a7648'; ctx.fillRect(96, SURFACE - 44, 40, 36);
  ctx.strokeStyle = 'rgba(60,40,20,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(96, SURFACE - 44, 40, 36);
  ctx.beginPath(); ctx.moveTo(96, SURFACE - 44); ctx.lineTo(136, SURFACE - 8);
  ctx.moveTo(136, SURFACE - 44); ctx.lineTo(96, SURFACE - 8); ctx.stroke();
  ctx.fillStyle = '#7d8b91';
  ctx.beginPath(); ctx.moveTo(152, SURFACE - 34); ctx.lineTo(184, SURFACE - 34);
  ctx.lineTo(179, SURFACE - 8); ctx.lineTo(157, SURFACE - 8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bfe0ea'; ctx.fillRect(154, SURFACE - 34, 28, 5);
  const night = phaseOf(S.hour) === 3;
  if (night || phaseOf(S.hour) === 2) {
    const lg = ctx.createRadialGradient(226, SURFACE - 52, 4, 226, SURFACE - 52, 90);
    lg.addColorStop(0, 'rgba(255,205,110,0.8)'); lg.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = lg; ctx.fillRect(130, SURFACE - 150, 200, 200);
  }
  ctx.fillStyle = '#4a3a28'; ctx.fillRect(218, SURFACE - 70, 16, 34);
  ctx.fillStyle = '#ffcf7d'; ctx.fillRect(221, SURFACE - 64, 10, 18);
  ctx.fillStyle = '#4a3a28'; ctx.fillRect(215, SURFACE - 74, 22, 6);
  // angler: seated silhouette with hat, scarf, boots
  const ax = 292, ay = SURFACE - 8;
  const lean = S.mode === 'fight' ? -8 - S.fight.tension * 0.05 : S.mode === 'charging' ? S.power * 7 : Math.sin(S.t * 1.2) * 1.6;
  ctx.save(); ctx.translate(ax, ay);
  ctx.fillStyle = '#33566b';                                   // legs (seated)
  ctx.beginPath(); ctx.moveTo(-8, -34); ctx.lineTo(30, -30); ctx.lineTo(34, -4); ctx.lineTo(22, -2);
  ctx.lineTo(16, -20); ctx.lineTo(-6, -18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d4630'; ctx.fillRect(24, -10, 18, 8);     // boot
  ctx.save(); ctx.rotate(lean * Math.PI / 180);
  ctx.fillStyle = '#c4553b';                                   // coat
  ctx.beginPath(); ctx.moveTo(-16, -36); ctx.quadraticCurveTo(-20, -78, -4, -92);
  ctx.quadraticCurveTo(14, -96, 16, -72); ctx.lineTo(14, -36); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8b34b'; ctx.fillRect(-13, -88, 26, 9);    // scarf
  ctx.fillStyle = '#e8b98d';                                   // head
  ctx.beginPath(); ctx.arc(2, -104, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5a34';                                   // hat
  ctx.beginPath(); ctx.ellipse(2, -112, 22, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-10, -128, 24, 16);
  ctx.fillStyle = '#5d4630'; ctx.fillRect(-10, -116, 24, 5);
  ctx.strokeStyle = '#c4553b'; ctx.lineWidth = 11; ctx.lineCap = 'round';  // arm to rod
  ctx.beginPath(); ctx.moveTo(8, -80); ctx.lineTo(26, -64); ctx.stroke();
  ctx.restore();
  ctx.restore();
  // rod
  const tip = rodTip();
  ctx.strokeStyle = '#4c3a26'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ROD_BASE.x - 26, ROD_BASE.y + 22);
  ctx.quadraticCurveTo(ROD_BASE.x + 34, ROD_BASE.y - 44, tip.x, tip.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,220,170,0.8)'; ctx.lineWidth = 1.6;
  for (const k of [0.45, 0.7, 0.92]) {
    const gx = lerp(ROD_BASE.x + 10, tip.x, k), gy = lerp(ROD_BASE.y - 20, tip.y, k) + 5;
    ctx.beginPath(); ctx.arc(gx, gy, 3.4, 0, Math.PI * 2); ctx.stroke();
  }
}

// ---------------- tackle + fight rendering ----------------
function drawTackle() {
  const tip = rodTip();
  if (S.screen !== 'play') return;
  // sweet spot + aim marker while idle/charging
  if (S.mode === 'idle' || S.mode === 'charging') {
    const pulse = 1 + Math.sin(S.t * 3.4) * 0.12;
    ctx.strokeStyle = 'rgba(255,214,110,0.9)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(S.sweetX, SURFACE + 4, 44 * pulse, 10 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,110,0.45)';
    ctx.beginPath(); ctx.ellipse(S.sweetX, SURFACE + 4, 26 * pulse, 6 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    text('sweet spot', S.sweetX, SURFACE + 30, 13, 'rgba(255,230,170,0.9)', 'center', false);
    const ax = clamp(S.aimX, 440, 1240);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(ax - 12, SURFACE + 4); ctx.lineTo(ax + 12, SURFACE + 4);
    ctx.moveTo(ax, SURFACE - 8); ctx.lineTo(ax, SURFACE + 16); ctx.stroke();
    // dotted preview arc while charging
    if (S.mode === 'charging') {
      const reach = 620 + gearVal('rod') * 90;
      const landX = clamp(lerp(430 + S.power * reach, S.aimX, 0.35), 440, 1240);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 1; i < 16; i++) {
        const k = i / 16;
        const px = lerp(tip.x, landX, k), py = lerp(tip.y, SURFACE, k) - Math.sin(k * Math.PI) * 150;
        ctx.beginPath(); ctx.arc(px, py, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  const lineTo = (x, y, sag) => {
    ctx.strokeStyle = 'rgba(245,250,252,0.9)'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + x) / 2, (tip.y + y) / 2 + sag, x, y); ctx.stroke();
  };
  if (S.bobber && (S.mode === 'casting' || S.mode === 'waiting' || S.mode === 'bite')) {
    const b = S.bobber;
    const bobY = b.landed ? SURFACE + Math.sin(S.t * 2.6) * 3 - (S.mode === 'bite' ? 13 : 0) : b.y;
    lineTo(b.x, bobY, b.landed ? 26 : 8);
    if (b.landed) {   // leader + bait below the surface
      ctx.strokeStyle = 'rgba(245,250,252,0.55)';
      ctx.beginPath(); ctx.moveTo(b.x, bobY); ctx.lineTo(b.x + Math.sin(S.t * 1.8) * 6, SURFACE + 74); ctx.stroke();
      ctx.fillStyle = ['#c98a5a', '#8fae4a', '#b8f26d', '#d8dee2'][P.bait];
      ctx.beginPath(); ctx.arc(b.x + Math.sin(S.t * 1.8) * 6, SURFACE + 78, 5, 0, Math.PI * 2); ctx.fill();
    }
    // bobber: red/white with a flag
    ctx.save(); ctx.translate(b.x, bobY);
    ctx.fillStyle = '#e8e2d2'; ctx.beginPath(); ctx.arc(0, 2, 9, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#d9453f'; ctx.beginPath(); ctx.arc(0, 2, 9, Math.PI, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -20); ctx.stroke();
    ctx.fillStyle = '#ffc857';
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(13, -16); ctx.lineTo(0, -12); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (S.mode === 'bite') {
      const pop = 1 + Math.sin(S.t * 18) * 0.14;
      ctx.save(); ctx.translate(b.x, SURFACE - 74); ctx.scale(pop, pop);
      ctx.fillStyle = '#e8452f';
      ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 3; ctx.stroke();
      text('!', 0, 2, 38, '#fff', 'center', true);
      ctx.restore();
      text('HOOK IT — SPACE / CLICK', b.x, SURFACE - 122, 19, '#fff3d6', 'center', true);
    }
  }
  if (S.mode === 'fight' && S.fight) {
    const f = S.fight;
    const len = 64 + clamp(f.kg, 0, 40) * 2.6 + f.sp.rarity * 12;
    lineTo(f.x + len * 0.42 * f.dir, f.y - 6, clamp(30 - f.tension * 0.3, -6, 30));
    drawFishShape(f.x, f.y, len, f.sp, f.dir, 1, 2);
    if (f.warnT > 0) text('⚠ it is about to run — ease off!', f.x, f.y - 64, 19, '#ffd66e', 'center', true);
    if (f.surge > 0) text('RUN!', f.x, f.y - 64, 24, '#ff8a6b', 'center', true);
    drawFightHud();
  }
  // particles
  for (const p of S.particles) {
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawFightHud() {
  const f = S.fight, x = 508, y = H - 104, w = 560;
  panel(x - 18, y - 40, w + 36, 108, 0.88);
  text('TENSION', x, y - 18, 14, '#cfe0d8', 'left', true);
  text(S.holding ? 'REELING…' : 'EASING', x + w, y - 18, 14, S.holding ? '#ffc857' : '#9fd8c9', 'right', true);
  // tension bar with green band + red zone
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; rrPath(x, y - 6, w, 20, 8); ctx.fill();
  ctx.fillStyle = 'rgba(110,220,140,0.55)';
  ctx.fillRect(x + w * 0.38, y - 6, w * 0.44, 20);
  ctx.fillStyle = 'rgba(232,69,47,0.65)';
  ctx.fillRect(x + w * 0.82, y - 6, w * 0.18, 20);
  const tx = x + w * clamp(f.tension / 118, 0, 1);
  ctx.fillStyle = f.tension > 96 ? '#ff5a3c' : '#fff3d6';
  rrPath(tx - 5, y - 11, 10, 30, 4); ctx.fill();
  text('slack', x + 4, y + 26, 12, '#9db0b6');
  text('green = stamina drains', x + w / 2, y + 26, 12, '#bfe6c8', 'center');
  text('SNAP', x + w - 4, y + 26, 12, '#ff9a82', 'right', true);
  // distance + stamina
  text(`Line out: ${Math.max(0, f.dist).toFixed(0)} m`, x, y + 48, 15, '#f3ead2', 'left', true);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; rrPath(x + 138, y + 40, 168, 12, 6); ctx.fill();
  ctx.fillStyle = '#5db4e8'; rrPath(x + 138, y + 40, 168 * (1 - clamp(f.dist / 118, 0, 1)), 12, 6); ctx.fill();
  text('Stamina', x + 326, y + 48, 15, '#f3ead2', 'left', true);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; rrPath(x + 402, y + 40, 158, 12, 6); ctx.fill();
  ctx.fillStyle = '#e8b34b'; rrPath(x + 402, y + 40, 158 * f.stamina, 12, 6); ctx.fill();
  text(`Steer ${f.dir > 0 ? '▶ D' : '◀ A'} with its run`, x + w / 2, y + 48 + 0, 1, 'rgba(0,0,0,0)', 'center');
}

// ---------------- HUD + screens ----------------
function drawHud() {
  if (S.screen === 'title') return;
  panel(16, 14, 468, 64, 0.82);
  const hh = Math.floor(S.hour), mm = Math.floor((S.hour - hh) * 60);
  text(`${SPOTS[P.spot].name}`, 34, 36, 21, '#fff3d6', 'left', true);
  text(`Day ${P.day} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${PHASE_NAMES[phaseOf(S.hour)]} · ${WEATHERS[S.weather].icon} ${WEATHERS[S.weather].name}`,
    34, 62, 15, '#cfe0d8');
  panel(1010, 14, 254, 64, 0.82);
  text(`◉ ${P.coins} coins`, 1232, 36, 21, '#ffc857', 'right', true);
  text(`Today: ${S.dayCatch.length} fish · ${S.dayEarned} coins`, 1232, 62, 15, '#cfe0d8', 'right');
  // bait selector
  for (let i = 0; i < 4; i++) {
    const bx = 16 + i * 118, by = H - 56;
    ctx.fillStyle = P.bait === i ? 'rgba(232,179,75,0.95)' : 'rgba(16,34,42,0.85)';
    rrPath(bx, by, 110, 42, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(240,220,170,0.4)'; ctx.stroke();
    text(`${i + 1} ${BAITS[i].name}`, bx + 55, by + 21, 14.5, P.bait === i ? '#26303a' : '#f3ead2', 'center', true);
    S.buttons.push({ x: bx, y: by, w: 110, h: 42, action: () => { P.bait = i; sfx.ui(); save(); } });
  }
  text('B shop · L ledger · H help · M mute', W - 18, H - 30, 15, 'rgba(240,240,230,0.85)', 'right');
  // quest tracker
  const q = QUESTS.find(q => !S.questDone[q.id]);
  if (q && S.screen === 'play') {
    const prog = q.kind === 'catch' ? S.dayCatch.length : q.kind === 'earn' ? S.dayEarned
      : S.dayCatch.filter(c => c.sp.rarity >= 2).length;
    panel(16, 90, 300, 46, 0.72);
    text(`Quest: ${q.text}`, 30, 106, 14.5, '#ffe9b8', 'left', true);
    text(`${Math.min(prog, q.goal)}/${q.goal} · reward ${q.reward}`, 30, 126, 13.5, '#cfe0d8');
  }
  if (S.msgT > 0 && S.screen === 'play') {
    ctx.font = 'bold 21px Georgia, serif';
    const wdt = ctx.measureText(S.msg).width + 44;
    panel(W / 2 - wdt / 2, 96, wdt, 44, 0.85);
    text(S.msg, W / 2, 119, 21, '#fff3d6', 'center', true);
  }
  if (S.toastT > 0) {
    ctx.font = 'bold 18px Georgia, serif';
    const wdt = ctx.measureText(S.toast).width + 44;
    panel(W / 2 - wdt / 2, 148, wdt, 40, 0.9);
    text(S.toast, W / 2, 169, 18, '#bfe6c8', 'center', true);
  }
  if (S.screen === 'play' && S.mode === 'idle')
    text('Aim with the mouse · hold SPACE / mouse to charge, release to cast into the sweet spot',
      W / 2, H - 30, 16.5, 'rgba(255,243,214,0.92)', 'center', true);
  if (S.screen === 'play' && S.mode === 'charging') {
    const x = 440, y = H - 118, w = 400;
    panel(x - 16, y - 34, w + 32, 78, 0.88);
    text('CAST POWER', x, y - 14, 14, '#cfe0d8', 'left', true);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; rrPath(x, y, w, 20, 8); ctx.fill();
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#7fd08a'); grad.addColorStop(0.7, '#ffc857'); grad.addColorStop(1, '#e8452f');
    ctx.fillStyle = grad; rrPath(x, y, w * S.power, 20, 8); ctx.fill();
    // marker where the sweet spot sits on the power scale
    const reach = 620 + gearVal('rod') * 90;
    const sweetP = clamp(((S.sweetX - S.aimX * 0.35) / 0.65 - 430) / reach, 0, 1);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + w * sweetP - 2, y - 6, 4, 32);
    text('release on the white mark!', x + w / 2, y + 36, 13.5, '#ffe9b8', 'center');
  }
}
function drawTitle() {
  ctx.fillStyle = 'rgba(10,24,32,0.42)'; ctx.fillRect(0, 0, W, H);
  text('STILLWATER', W / 2, 150, 84, '#fff3d6', 'center', true);
  text('L E D G E R', W / 2, 222, 52, '#ffc857', 'center', true);
  text('A fishing day, kept in ink. Cast true, hook fast, ease through the surges —', W / 2, 282, 20, '#e8f0e6', 'center');
  text('then sell the catch, better your gear, and fill all 21 pages of the ledger.', W / 2, 310, 20, '#e8f0e6', 'center');
  button(W / 2 - 150, 352, 300, 58, P.totals.caught ? `Continue — Day ${P.day}` : 'Start fishing', () => {
    ensureAudio(); S.screen = 'play'; sfx.buy();
    say(`Day ${P.day} at ${SPOTS[P.spot].name}. The sweet spot glows gold.`, 3.4);
  }, { size: 22, fill: 'rgba(196,85,59,0.95)' });
  button(W / 2 - 150, 426, 300, 46, 'How to play', () => { S.screen = 'help'; S.helpFrom = 'title'; });
  const found = Object.keys(P.log).length;
  text(found ? `Ledger: ${found}/21 species · ${P.totals.caught} fish landed · ${P.coins} coins`
             : '21 species · 5 waters · one Leviathan',
    W / 2, 516, 17, '#cfe0d8', 'center');
  text('Mouse + SPACE · sound on for the bite bell · progress saves in your browser', W / 2, 548, 14.5, 'rgba(207,224,216,0.8)', 'center');
}
function drawCaught() {
  const c = S.lastCatch; if (!c) return;
  const x = W / 2 - 270, y = 128, w = 540, h = 400;
  panel(x, y, w, h, 0.95);
  text(c.isNew ? '★ NEW SPECIES FOR THE LEDGER ★' : 'CAUGHT!', W / 2, y + 40, 24,
    c.isNew ? '#ffc857' : '#fff3d6', 'center', true);
  drawFishShape(W / 2, y + 150, 230 + c.sp.rarity * 26, c.sp, 1, 1, 0);
  text(c.sp.name, W / 2, y + 232, 34, '#fff3d6', 'center', true);
  text(`${'★'.repeat(RARITY[c.sp.rarity].stars)} ${RARITY[c.sp.rarity].name}`,
    W / 2, y + 266, 18, RARITY[c.sp.rarity].color, 'center', true);
  text(`${c.kg.toFixed(2)} kg${c.record ? ' — a personal record!' : ''}   ·   sold for ${c.value} coins`,
    W / 2, y + 298, 19, '#cfe0d8', 'center');
  text(`“${c.sp.blurb}”`, W / 2, y + 330, 16.5, 'rgba(230,238,228,0.85)', 'center');
  button(W / 2 - 110, y + h - 58, 220, 44, 'Cast again', () => { S.mode = 'idle'; sfx.ui(); }, { size: 18 });
}
function drawShop() {
  ctx.fillStyle = 'rgba(8,20,28,0.55)'; ctx.fillRect(0, 0, W, H);
  const x = 190, y = 78, w = 900, h = 564;
  panel(x, y, w, h, 0.97);
  text('The Tackle Shed', x + 36, y + 44, 32, '#fff3d6', 'left', true);
  text(`◉ ${P.coins} coins`, x + w - 36, y + 44, 24, '#ffc857', 'right', true);
  button(x + 36, y + 76, 170, 40, 'Gear', () => { S.shopTab = 0; }, { fill: S.shopTab === 0 ? 'rgba(196,85,59,0.95)' : undefined });
  button(x + 218, y + 76, 170, 40, 'Waters', () => { S.shopTab = 1; }, { fill: S.shopTab === 1 ? 'rgba(196,85,59,0.95)' : undefined });
  button(x + w - 150, y + h - 58, 114, 42, 'Close (B)', () => { S.screen = 'play'; });
  if (S.shopTab === 0) {
    GEAR.forEach((g, i) => {
      const gy = y + 146 + i * 92, tier = P.gear[g.key], cur = g.tiers[tier], next = g.tiers[tier + 1];
      panel(x + 36, gy, w - 72, 80, 0.55);
      text(`${g.label}: ${cur[0]}`, x + 58, gy + 26, 20, '#fff3d6', 'left', true);
      text(g.desc, x + 58, gy + 54, 15, '#cfe0d8');
      text('●'.repeat(tier + 1) + '○'.repeat(4 - tier), x + 470, gy + 26, 17, '#ffc857');
      if (next) button(x + w - 286, gy + 18, 214, 46, `${next[0]} — ${next[1]}◉`, () => {
        if (P.coins < next[1]) { sfx.deny(); toast('Not enough coins yet — the lake provides.'); return; }
        P.coins -= next[1]; P.gear[g.key]++; sfx.buy(); save();
        toast(`${g.label} upgraded: ${next[0]}`);
      }, { size: 15.5, disabled: P.coins < next[1] });
      else text('MASTERED', x + w - 179, gy + 41, 17, '#7fd08a', 'center', true);
    });
  } else {
    SPOTS.forEach((sp, i) => {
      const gy = y + 146 + i * 76;
      panel(x + 36, gy, w - 72, 66, 0.55);
      const here = P.spot === i, open = P.unlocked[i];
      text(sp.name, x + 58, gy + 24, 20, here ? '#ffc857' : '#fff3d6', 'left', true);
      text(sp.desc, x + 58, gy + 48, 15, '#cfe0d8');
      const speciesHere = SPECIES.filter(s => s.spot === i);
      text(`${speciesHere.filter(s => P.log[s.id]).length}/${speciesHere.length} species logged`,
        x + 520, gy + 33, 15, '#9fd8c9');
      if (here) text('YOU ARE HERE', x + w - 179, gy + 33, 16, '#7fd08a', 'center', true);
      else if (open) button(x + w - 286, gy + 12, 214, 42, 'Travel here', () => {
        P.spot = i; seedAmbientFish(); newSweetSpot(); advanceTime(0.5);
        S.screen = 'play'; sfx.buy(); save();
        say(`${sp.name}. ${sp.desc}`, 3);
      });
      else button(x + w - 286, gy + 12, 214, 42, `Unlock — ${sp.unlock}◉`, () => {
        if (P.coins < sp.unlock) { sfx.deny(); toast('Not enough coins to charter that water yet.'); return; }
        P.coins -= sp.unlock; P.unlocked[i] = true; P.spot = i;
        seedAmbientFish(); newSweetSpot(); S.screen = 'play'; sfx.buy(); save();
        say(`Welcome to ${sp.name}.`, 3);
      }, { disabled: P.coins < sp.unlock });
    });
  }
}
function drawLog() {
  ctx.fillStyle = 'rgba(8,20,28,0.55)'; ctx.fillRect(0, 0, W, H);
  const x = 150, y = 64, w = 980, h = 592;
  panel(x, y, w, h, 0.97);
  const found = Object.keys(P.log).length;
  text('The Ledger', x + 36, y + 42, 32, '#fff3d6', 'left', true);
  text(`${found}/21 species · ${P.totals.caught} landed · ${P.totals.earned} coins earned all-time`,
    x + w - 36, y + 42, 17, '#cfe0d8', 'right');
  button(x + w - 150, y + h - 58, 114, 42, 'Close (L)', () => { S.screen = 'play'; });
  SPECIES.forEach((sp, i) => {
    const col = i % 3, row = (i / 3) | 0;
    const cx = x + 36 + col * 312, cy = y + 76 + row * 64;
    const rec = P.log[sp.id];
    panel(cx, cy, 296, 56, 0.5);
    if (rec) {
      drawFishShape(cx + 52, cy + 28, 72, sp, 1, 1, i);
      text(sp.name, cx + 102, cy + 19, 15.5, '#fff3d6', 'left', true);
      text(`${'★'.repeat(RARITY[sp.rarity].stars)} ×${rec.count} · best ${rec.best.toFixed(2)}kg`,
        cx + 102, cy + 40, 13.5, RARITY[sp.rarity].color);
    } else {
      drawFishShape(cx + 52, cy + 28, 72, { ...sp, body: '#3a4a52', fin: '#2c3a42' }, 1, 0.85, i);
      text('???', cx + 102, cy + 19, 15.5, '#8fa5ad', 'left', true);
      text(`${SPOTS[sp.spot].name} · ${PHASE_NAMES[sp.time < 0 ? 1 : sp.time]}${sp.time < 0 ? '/any' : ''} · ${sp.bait < 0 ? 'any bait' : BAITS[sp.bait].name}`,
        cx + 102, cy + 40, 12.5, '#7d939c');
    }
  });
}
function drawHelp() {
  ctx.fillStyle = 'rgba(8,20,28,0.6)'; ctx.fillRect(0, 0, W, H);
  const x = 300, y = 92, w = 680, h = 536;
  panel(x, y, w, h, 0.97);
  text('How to fish', x + w / 2, y + 44, 32, '#fff3d6', 'center', true);
  const lines = [
    ['1 · Aim & cast', 'Move the mouse to aim. Hold SPACE (or mouse) to charge,'],
    ['', 'release to cast. Land in the gold sweet spot for faster bites'],
    ['', 'and shyer, rarer fish. The white mark is the perfect power.'],
    ['2 · Wait', 'Nibbles ripple the bobber — do not strike yet. When the'],
    ['', 'bobber plunges and “!” pops, press SPACE / click instantly.'],
    ['3 · The duel', 'Hold to reel, release to ease. Keep tension in the green'],
    ['', 'to drain stamina; red strains the line until it snaps, and'],
    ['', 'total slack lets the fish shake free. When it warns, it is'],
    ['', 'about to RUN — ease off, then steer with A / D into its run.'],
    ['4 · The day', 'Fish sell on the spot. Spend coins in the Tackle Shed (B)'],
    ['', 'on gear and new waters; check the Ledger (L) for hints on'],
    ['', 'where each species hides, and when. Days end at 22:00.'],
  ];
  lines.forEach(([a, b], i) => {
    if (a) text(a, x + 48, y + 96 + i * 30, 17, '#ffc857', 'left', true);
    text(b, x + 196, y + 96 + i * 30, 16.5, '#e8f0e6');
  });
  button(x + w / 2 - 90, y + h - 62, 180, 44, 'Back', () => {
    S.screen = S.helpFrom === 'title' ? 'title' : 'play';
  });
}
function drawDayEnd() {
  ctx.fillStyle = 'rgba(8,16,28,0.62)'; ctx.fillRect(0, 0, W, H);
  const x = W / 2 - 330, y = 96, w = 660, h = 528;
  panel(x, y, w, h, 0.97);
  text(`Day ${P.day} — the ledger closes`, W / 2, y + 48, 31, '#fff3d6', 'center', true);
  const best = S.dayCatch.slice().sort((a, b) => b.value - a.value)[0];
  text(`${S.dayCatch.length} fish landed · ${S.dayEarned} coins earned · balance ${P.coins}`,
    W / 2, y + 92, 19, '#cfe0d8', 'center');
  if (best) {
    drawFishShape(W / 2, y + 176, 200, best.sp, 1, 1, 0);
    text(`Catch of the day: ${best.sp.name}, ${best.kg.toFixed(2)} kg (${best.value} coins)`,
      W / 2, y + 240, 19, RARITY[best.sp.rarity].color, 'center', true);
  } else text('An empty creel. The lake keeps its secrets another day.', W / 2, y + 180, 18, '#cfe0d8', 'center');
  const rows = S.dayCatch.slice(-7);
  rows.forEach((c, i) => {
    text(`${c.sp.name}`, x + 90, y + 288 + i * 30, 16.5, '#e8f0e6');
    text(`${c.kg.toFixed(2)} kg`, x + 400, y + 288 + i * 30, 16.5, '#cfe0d8', 'right');
    text(`${c.value}◉`, x + w - 90, y + 288 + i * 30, 16.5, '#ffc857', 'right', true);
  });
  const quests = Object.keys(S.questDone).length;
  text(`Quests completed today: ${quests}/${QUESTS.length} · Ledger ${Object.keys(P.log).length}/21 species`,
    W / 2, y + h - 96, 16.5, '#9fd8c9', 'center');
  button(W / 2 - 130, y + h - 66, 260, 48, `Sleep → Day ${P.day + 1}`, nextDay, { size: 19, fill: 'rgba(196,85,59,0.95)' });
}
function render() {
  S.buttons = [];
  ctx.save();
  if (S.shake > 0) ctx.translate(rr(-S.shake, S.shake), rr(-S.shake, S.shake));
  drawScene();
  drawTackle();
  ctx.restore();
  drawHud();
  if (S.screen === 'title') drawTitle();
  else if (S.screen === 'shop') drawShop();
  else if (S.screen === 'log') drawLog();
  else if (S.screen === 'help') drawHelp();
  else if (S.screen === 'dayend') drawDayEnd();
  else if (S.mode === 'caught') drawCaught();
  if (isMuted()) text('🔇', W - 30, 108, 20, '#fff', 'center');
}

// ---------------- input ----------------
S.mouse = { x: 820, y: 400 };
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function press() {
  ensureAudio();
  if (S.screen !== 'play') return;
  if (S.mode === 'idle') startCharge();
  else if (S.mode === 'waiting') missBite(true);
  else if (S.mode === 'bite') hookFish();
  else if (S.mode === 'caught') { S.mode = 'idle'; }
}
function release() {
  if (S.screen === 'play' && S.mode === 'charging') releaseCast();
}
canvas.addEventListener('mousemove', e => { S.mouse = toGame(e); S.aimX = S.mouse.x; });
canvas.addEventListener('mousedown', e => {
  ensureAudio();
  const m = toGame(e); S.mouse = m;
  for (let i = S.buttons.length - 1; i >= 0; i--) {
    const b = S.buttons[i];
    if (m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h) { b.action(); return; }
  }
  S.holding = true; press();
});
window.addEventListener('mouseup', () => { S.holding = false; release(); });
const keys = {};
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  keys[e.code] = true;
  ensureAudio();
  if (e.code === 'Space') { e.preventDefault(); S.holding = true; press(); }
  if (e.code === 'KeyM') { toast(toggleMute() ? 'Sound off' : 'Sound on'); }
  if (e.code >= 'Digit1' && e.code <= 'Digit4') { P.bait = +e.code.slice(-1) - 1; sfx.ui(); save(); }
  if (e.code === 'KeyB' && (S.screen === 'play' || S.screen === 'shop'))
    S.screen = S.screen === 'shop' ? 'play' : 'shop';
  if (e.code === 'KeyL' && (S.screen === 'play' || S.screen === 'log'))
    S.screen = S.screen === 'log' ? 'play' : 'log';
  if (e.code === 'KeyH' && (S.screen === 'play' || S.screen === 'help')) {
    if (S.screen === 'help') S.screen = S.helpFrom === 'title' ? 'title' : 'play';
    else { S.screen = 'help'; S.helpFrom = 'play'; }
  }
  if (e.code === 'Escape' && ['shop', 'log', 'help'].includes(S.screen))
    S.screen = S.helpFrom === 'title' && S.screen === 'help' ? 'title' : 'play';
  if (e.code === 'Enter' && S.screen === 'title') { S.screen = 'play'; }
  if (e.code === 'Enter' && S.screen === 'dayend') nextDay();
  S.steer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Space') { S.holding = false; release(); }
  S.steer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
});

// ---------------- screenshot presets (deterministic scenes) ----------------
function applyShot(name) {
  P.coins = 1840; P.day = 4;
  P.gear = { rod: 2, reel: 2, line: 1, luck: 1 };
  P.unlocked = [true, true, true, false, false];
  for (const id of ['minnow', 'perch', 'sunfish', 'catfish', 'dace', 'trout', 'bream', 'bass'])
    P.log[id] = { count: 3, best: 1.2 };
  P.totals = { caught: 47, earned: 2310, casts: 63, escaped: 9 };
  S.dayCatch = [{ sp: SPECIES[6], kg: 1.4, value: 34 }, { sp: SPECIES[11], kg: 2.8, value: 71 }];
  S.dayEarned = 105;
  if (name === 'title') { S.screen = 'title'; S.hour = 17.6; S.weather = 0; }
  if (name === 'fight') {
    S.screen = 'play'; S.hour = 18.4; S.weather = 1; P.spot = 2; seedAmbientFish();
    const sp = SPECIES.find(s => s.id === 'zander');
    S.mode = 'fight'; S.holding = true;
    S.fight = { sp, kg: 3.86, dist: 46, maxDist: 72, tension: 68, stamina: 0.58,
      surge: 0, surgeT: 99, warnT: 0, slackT: 0, strain: 0, x: 768, y: SURFACE + 96, dir: 1, reelTickT: 9 };
    say('Hooked! Something serious is on the line…', 99);
  }
  if (name === 'caught') {
    S.screen = 'play'; S.hour = 9.4; S.weather = 0; P.spot = 1; seedAmbientFish();
    const sp = SPECIES.find(s => s.id === 'grayling');
    S.lastCatch = { sp, kg: 1.42, value: 88, isNew: true, record: false };
    S.mode = 'caught';
    for (let i = 0; i < 20; i++) sparkle(430 + rr(-30, 70), SURFACE - rr(0, 140), RARITY[sp.rarity].color);
  }
  if (name === 'shop') { S.screen = 'shop'; S.hour = 12.2; S.weather = 0; P.spot = 1; seedAmbientFish(); }
  if (name === 'night') {
    S.screen = 'play'; S.hour = 20.8; S.weather = 0; P.spot = 4; P.unlocked[4] = true; seedAmbientFish();
    S.mode = 'waiting'; S.biteAt = 1e9; S.nibbleAt = 1e9;
    S.bobber = { x: 880, y: SURFACE, landX: 880, landed: true, t: 0, dur: 1 };
    say('The lanternfish are rising…', 99);
  }
}
if (SHOT) applyShot(SHOT);

// ---------------- main loop ----------------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Exposed for automated play-testing (headless sim drives the same paths).
window.__stillwater = { S, P, startCharge, releaseCast, hookFish, endFight, nextDay, SPECIES };
