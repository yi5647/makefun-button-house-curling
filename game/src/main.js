// Button House Curling
// A complete top-down curling match in one canvas: you throw
// the red stones against a yellow CPU over four ends, eight
// stones a side per end, with aim, power, curl, sweeping,
// stone-on-stone takeouts, hammer, and real house scoring.
// No libraries, no network: plain canvas and WebAudio clicks.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
canvas.width = W; canvas.height = H;

// ---- sheet geometry (logical pixels) -------------------------
const SHEET = { x: 70, y: 120, w: 1140, h: 470 };
const HOUSE = { x: 1035, y: 355, r: 118 };      // button at centre
const HACK = { x: 185, y: 355 };                 // delivery point
const HOG_X = 905;                               // far hog line
const STONE_R = 21;
const TEAMS = [
  { name: 'YOU', short: 'RED', color: '#d7263d', dark: '#8f1626', light: '#ff8fa0' },
  { name: 'CPU', short: 'YEL', color: '#f4b41a', dark: '#9a6d05', light: '#ffe08a' },
];
const STONES_PER_END = 8;
const TOTAL_ENDS = 4;

// ---- match state ---------------------------------------------
let mode = 'title';            // title | aim | charge | slide | settle | endcard | matchcard
let endNo = 1;
let hammer = 0;                // team throwing last this end
let score = [0, 0];
let endScores = [];            // [red, yellow] per finished end
let stones = [];               // {x,y,vx,vy,team,spin,live,trail:[]}
let thrown = [0, 0];           // stones thrown this end
let turn = 1;                  // team to throw (hammer throws last)
let aimAngle = 0;              // radians from straight down-sheet
let power = 0;                 // 0..1 while charging
let powerDir = 1;
let spin = 1;                  // -1 curls up-sheet, +1 down-sheet
let sweeping = false;
let brushTrail = [];           // fading sweep marks {x,y,life}
let message = '';
let messageUntil = 0;
let cpuTimer = 0;
let settleTimer = 0;
let lastEndResult = null;
let shake = 0;
let time = 0;
const keys = new Set();
const mouse = { x: 900, y: 355, down: false };

function say(text, seconds = 2.6) {
  message = text;
  messageUntil = time + seconds;
  statusEl.textContent = text;
}
function currentTeam() { return turn; }
function stonesLeft(team) { return STONES_PER_END - thrown[team]; }
function matchOver() { return endNo > TOTAL_ENDS; }

function resetEnd() {
  stones = [];
  brushTrail = [];
  thrown = [0, 0];
  turn = 1 - hammer;           // non-hammer throws first
  aimAngle = 0; power = 0; spin = 1;
  mode = 'aim';
  if (turn === 1) cpuTimer = 1.1;
  say(`End ${endNo} of ${TOTAL_ENDS} — ${TEAMS[hammer].name} has the hammer`, 3);
}
function resetMatch() {
  endNo = 1; hammer = 0; score = [0, 0]; endScores = [];
  lastEndResult = null;
  resetEnd();
}

// ---- scoring --------------------------------------------------
// Only stones touching the house can count. The team with the
// stone closest to the button scores one for each of its
// stones nearer than the opponent's best.
function houseStones() {
  return stones
    .filter(s => s.live)
    .map(s => ({ s, d: Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y) }))
    .filter(o => o.d < HOUSE.r + STONE_R)
    .sort((a, b) => a.d - b.d);
}
function scoreEnd() {
  const inHouse = houseStones();
  if (!inHouse.length) return { team: -1, points: 0, best: null };
  const winner = inHouse[0].s.team;
  let points = 0;
  for (const o of inHouse) {
    if (o.s.team !== winner) break;
    points++;
  }
  return { team: winner, points, best: inHouse[0].s };
}
function provisionalLeader() {
  const r = scoreEnd();
  return r.team === -1 ? 'House empty' :
    `${TEAMS[r.team].short} sitting ${r.points}`;
}

// ---- throwing -------------------------------------------------
function deliver(team, angle, pwr, spinDir) {
  const speed = 215 + pwr * 330;             // px per second
  const stone = {
    x: HACK.x, y: HACK.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    team, spin: spinDir, live: true, trail: [], born: time,
  };
  stones.push(stone);
  thrown[team]++;
  mode = 'slide';
  sweeping = false;
  click(320, 0.05, 0.12);
  return stone;
}
function playerDeliver() {
  deliver(0, aimAngle, power, spin);
  say(spin < 0 ? 'Red away, curling up-sheet…' : 'Red away, curling down-sheet…', 1.6);
}
function cpuDeliver() {
  // The CPU reads the house: draw to the button when empty,
  // guard or take out when red is sitting shot.
  const result = scoreEnd();
  let targetX = HOUSE.x + (Math.random() * 36 - 18);
  let targetY = HOUSE.y + (Math.random() * 70 - 35);
  let takeout = false;
  if (result.team === 0 && result.best) {
    if (Math.random() < 0.62) {
      targetX = result.best.x; targetY = result.best.y; takeout = true;
    } else {
      targetX = HOUSE.x - 150; targetY = result.best.y; // guard
    }
  } else if (result.team === 1) {
    targetX = HOUSE.x - 140;                 // guard its own shot
    targetY = HOUSE.y + (Math.random() * 90 - 45);
  }
  const dx = targetX - HACK.x, dy = targetY - HACK.y;
  const dist = Math.hypot(dx, dy);
  const spinDir = Math.random() < 0.5 ? -1 : 1;
  // Compensate for curl so the stone bends onto the target.
  const curlBend = 0.028 * spinDir;
  const angle = Math.atan2(dy, dx) - curlBend + (Math.random() * 0.012 - 0.006);
  const want = takeout ? dist * 0.62 + 90 : dist * 0.5 + 26;
  const pwr = Math.max(0.12, Math.min(0.98,
    (want - 215) / 330 + (Math.random() * 0.05 - 0.025)));
  spin = spinDir;
  deliver(1, angle, pwr, spinDir);
  say(takeout ? 'Yellow goes for the takeout!' : 'Yellow draws toward the house…', 1.8);
}

// ---- physics --------------------------------------------------
const FRICTION = 52;           // px/s^2 on unswept ice
function stepPhysics(dt) {
  let anyMoving = false;
  for (const s of stones) {
    if (!s.live) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > 0.5) {
      anyMoving = true;
      const isThrown = mode === 'slide' && s === stones[stones.length - 1];
      const swept = isThrown && sweeping && s.team === 0;
      const friction = swept ? FRICTION * 0.42 : FRICTION;
      // Curl: lateral acceleration grows as the stone slows.
      const curlAccel = s.spin * Math.min(26, 3400 / (speed + 60)) * (swept ? 0.45 : 1);
      const px = -s.vy / speed, py = s.vx / speed;
      s.vx += px * curlAccel * dt;
      s.vy += py * curlAccel * dt;
      const newSpeed = Math.max(0, speed - friction * dt);
      const scale = speed > 0 ? newSpeed / speed : 0;
      s.vx *= scale; s.vy *= scale;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 90) s.trail.shift();
      if (swept && Math.random() < 0.85) {
        brushTrail.push({
          x: s.x + 34 + Math.random() * 26,
          y: s.y + (Math.random() * 44 - 22),
          life: 1, w: 12 + Math.random() * 20,
        });
      }
    } else { s.vx = 0; s.vy = 0; }
    // Out of play: off the sheet sides or through the back.
    if (s.y < SHEET.y - 6 || s.y > SHEET.y + SHEET.h + 6 ||
        s.x > SHEET.x + SHEET.w + 26 || s.x < SHEET.x - 30) {
      if (s.live && (Math.abs(s.vx) > 1 || Math.abs(s.vy) > 1)) {
        say(`${TEAMS[s.team].short} stone is out of play`, 1.6);
      }
      s.live = false; s.vx = 0; s.vy = 0;
    }
  }
  // Elastic stone-on-stone collisions (equal mass).
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      if (!a.live || !b.live) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_R * 2;
      if (dist > 0.01 && dist < minDist) {
        const nx = dx / dist, ny = dy / dist;
        const overlap = (minDist - dist) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) {
          const impulse = rel * 0.94;
          a.vx -= impulse * nx; a.vy -= impulse * ny;
          b.vx += impulse * nx; b.vy += impulse * ny;
          if (rel > 55) { shake = Math.min(7, rel / 45); click(140, 0.09, Math.min(0.5, rel / 500)); }
          else click(220, 0.05, 0.15);
          anyMoving = true;
        }
      }
    }
  }
  for (const b of brushTrail) b.life -= dt * 0.55;
  brushTrail = brushTrail.filter(b => b.life > 0);
  return anyMoving;
}

// ---- turn flow ------------------------------------------------
function afterStoneStops() {
  // Hog-line rule, simplified: a thrown stone that never
  // crosses the far hog line and touches nothing is removed.
  const last = stones[stones.length - 1];
  if (last && last.live && last.x + STONE_R < HOG_X && last.trail.length > 4) {
    const touched = stones.some(s => s !== last && s.live &&
      Math.hypot(s.x - last.x, s.y - last.y) < STONE_R * 2 + 3);
    if (!touched && last.x > HACK.x + 120) {
      last.live = false;
      say('Short of the hog line — stone removed', 2.2);
    }
  }
  if (thrown[0] >= STONES_PER_END && thrown[1] >= STONES_PER_END) {
    finishEnd();
    return;
  }
  turn = 1 - turn;
  // If one side is out of stones the other throws the rest.
  if (stonesLeft(turn) <= 0) turn = 1 - turn;
  aimAngle = 0; power = 0;
  mode = 'aim';
  if (turn === 1) cpuTimer = 1.15;
  else say(`Your stone — ${provisionalLeader().toLowerCase()}`, 2);
}
function finishEnd() {
  const result = scoreEnd();
  lastEndResult = result;
  const row = [0, 0];
  if (result.team >= 0) {
    score[result.team] += result.points;
    row[result.team] = result.points;
    // The team that did not score takes the hammer next end;
    // a blank end keeps the hammer where it is.
    hammer = 1 - result.team;
  }
  endScores.push(row);
  mode = 'endcard';
  settleTimer = 0;
  click(result.team === 0 ? 660 : 330, 0.16, 0.25);
}
function nextAfterEndCard() {
  endNo++;
  if (matchOver()) {
    mode = 'matchcard';
    say(score[0] > score[1] ? 'You win the match!' :
        score[0] < score[1] ? 'CPU wins the match' : 'The match is tied', 4);
  } else {
    resetEnd();
  }
}
function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 22);
  if (mode === 'aim' || mode === 'charge') {
    if (turn === 0) {
      if (keys.has('ArrowUp') || keys.has('KeyW')) aimAngle -= dt * 0.16;
      if (keys.has('ArrowDown')) aimAngle += dt * 0.16;
      aimAngle = Math.max(-0.24, Math.min(0.24, aimAngle));
      if (mode === 'charge') {
        power += powerDir * dt * 0.85;
        if (power >= 1) { power = 1; powerDir = -1; }
        if (power <= 0) { power = 0; powerDir = 1; }
      }
    } else {
      cpuTimer -= dt;
      if (cpuTimer <= 0) cpuDeliver();
    }
  }
  if (mode === 'slide') {
    sweeping = turn === 0 && (keys.has('KeyS') || mouse.down);
    // Sub-step so fast takeouts do not tunnel through stones.
    let moving = false;
    const steps = 3;
    for (let i = 0; i < steps; i++) moving = stepPhysics(dt / steps) || moving;
    if (!moving) {
      mode = 'settle';
      settleTimer = 0.85;
    }
  } else if (mode === 'settle') {
    stepPhysics(dt);
    settleTimer -= dt;
    if (settleTimer <= 0) afterStoneStops();
  } else {
    stepPhysics(dt);
  }
}

// ---- sound (tiny WebAudio clicks, created on first input) -----
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function click(freq, dur, gain) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const amp = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.55),
    audioCtx.currentTime + dur);
  amp.gain.setValueAtTime(gain, audioCtx.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(amp).connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + dur);
}

// ---- input ----------------------------------------------------
function toLogical(evt) {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (evt.clientX - rect.left) / rect.width * W;
  mouse.y = (evt.clientY - rect.top) / rect.height * H;
}
canvas.addEventListener('pointermove', evt => {
  toLogical(evt);
  if (mode === 'aim' && turn === 0 && !mouse.down) {
    const dx = mouse.x - HACK.x, dy = mouse.y - HACK.y;
    if (dx > 60) aimAngle = Math.max(-0.24, Math.min(0.24, Math.atan2(dy, dx)));
  }
});
canvas.addEventListener('pointerdown', evt => {
  ensureAudio(); toLogical(evt); mouse.down = true;
  if (mode === 'title') { resetMatch(); return; }
  if (mode === 'endcard') { nextAfterEndCard(); return; }
  if (mode === 'matchcard') { mode = 'title'; return; }
  if (mode === 'aim' && turn === 0) { mode = 'charge'; power = 0; powerDir = 1; }
});
window.addEventListener('pointerup', () => {
  const wasDown = mouse.down;
  mouse.down = false;
  if (wasDown && mode === 'charge' && turn === 0) playerDeliver();
});
window.addEventListener('keydown', evt => {
  ensureAudio();
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(evt.code)) evt.preventDefault();
  if (evt.repeat) return;
  keys.add(evt.code);
  if (mode === 'title' && (evt.code === 'Space' || evt.code === 'Enter')) { resetMatch(); return; }
  if (mode === 'endcard' && (evt.code === 'Space' || evt.code === 'Enter')) { nextAfterEndCard(); return; }
  if (mode === 'matchcard' && (evt.code === 'Space' || evt.code === 'Enter')) { mode = 'title'; return; }
  if (mode === 'aim' && turn === 0) {
    if (evt.code === 'KeyQ') { spin = -1; say('Curl set: up-sheet (Q)', 1.2); }
    if (evt.code === 'KeyE') { spin = 1; say('Curl set: down-sheet (E)', 1.2); }
    if (evt.code === 'Space') { mode = 'charge'; power = 0; powerDir = 1; }
  }
  if (evt.code === 'KeyR' && mode !== 'title') resetMatch();
});
window.addEventListener('keyup', evt => {
  keys.delete(evt.code);
  if (evt.code === 'Space' && mode === 'charge' && turn === 0) playerDeliver();
});

// ---- drawing --------------------------------------------------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawSheet() {
  // Arena boards and crowd hint.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#16324a'); bg.addColorStop(1, '#0b1c2b');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 149) % W, y = 18 + ((i * 37) % 58);
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, H - 22 - ((i * 29) % 40), 3.2, 0, Math.PI * 2); ctx.fill();
  }
  // Ice.
  const ice = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x, SHEET.y + SHEET.h);
  ice.addColorStop(0, '#eef7fb'); ice.addColorStop(0.5, '#dceef6'); ice.addColorStop(1, '#cfe6f1');
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.fillStyle = ice;
  roundRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 18); ctx.fill();
  ctx.restore();
  // Pebble texture and skate scratches.
  ctx.strokeStyle = 'rgba(120,170,200,0.16)'; ctx.lineWidth = 1;
  for (let i = 0; i < 46; i++) {
    const y = SHEET.y + 14 + ((i * 83) % (SHEET.h - 28));
    const x = SHEET.x + 30 + ((i * 211) % 700);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 90 + (i % 5) * 34, y + ((i % 7) - 3)); ctx.stroke();
  }
  // Centre line, hog lines, back line, tee line.
  ctx.strokeStyle = 'rgba(30,90,140,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(SHEET.x + 8, HOUSE.y); ctx.lineTo(SHEET.x + SHEET.w - 8, HOUSE.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(215,38,61,0.75)'; ctx.lineWidth = 7;
  for (const x of [330, HOG_X]) {
    ctx.beginPath(); ctx.moveTo(x, SHEET.y + 8); ctx.lineTo(x, SHEET.y + SHEET.h - 8); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(30,90,140,0.65)'; ctx.lineWidth = 4;
  for (const x of [HOUSE.x, HOUSE.x + HOUSE.r + 34]) {
    ctx.beginPath(); ctx.moveTo(x, SHEET.y + 8); ctx.lineTo(x, SHEET.y + SHEET.h - 8); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20,70,110,0.75)';
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOG LINE', HOG_X, SHEET.y + 26);
  ctx.fillText('HACK', HACK.x, SHEET.y + SHEET.h - 14);
  // Hack footholds.
  ctx.fillStyle = '#33566e';
  roundRect(HACK.x - 34, HACK.y - 30, 16, 24, 4); ctx.fill();
  roundRect(HACK.x - 34, HACK.y + 6, 16, 24, 4); ctx.fill();
  drawHouse();
}
function drawHouse() {
  const rings = [
    [HOUSE.r, '#2a6fb5'], [HOUSE.r * 0.66, '#f4fafc'],
    [HOUSE.r * 0.38, '#d7263d'], [HOUSE.r * 0.14, '#f4fafc'],
  ];
  for (const [r, color] of rings) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,95,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = '#173d59';
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '800 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('BUTTON', HOUSE.x, HOUSE.y - HOUSE.r - 10);
}
function drawBrushTrail() {
  for (const b of brushTrail) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 * b.life})`;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.w, 5.5, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(140,190,220,${0.55 * b.life})`;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(b.x - b.w * 0.7, b.y + i * 3);
      ctx.lineTo(b.x + b.w * 0.7, b.y + i * 3 - 4);
      ctx.stroke();
    }
  }
}
function drawStone(s, ghost = false) {
  const team = TEAMS[s.team];
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.55;
  // Motion trail on the ice.
  if (s.trail.length > 2) {
    ctx.strokeStyle = 'rgba(90,150,190,0.30)'; ctx.lineWidth = 7;
    ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(s.trail[0].x, s.trail[0].y);
    for (const p of s.trail) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.shadowColor = 'rgba(10,40,60,0.4)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 4;
  const body = ctx.createRadialGradient(s.x - 7, s.y - 8, 4, s.x, s.y, STONE_R + 3);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.55, '#c9d6de'); body.addColorStop(1, '#7e97a6');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#5d7686'; ctx.lineWidth = 2; ctx.stroke();
  // Coloured handle band, rotated by travel so spin reads.
  const rot = Math.atan2(s.vy, s.vx) + (time * (s.spin || 1) * (Math.hypot(s.vx, s.vy) > 4 ? 1.6 : 0));
  ctx.strokeStyle = team.color; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R - 6, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(rot);
  ctx.fillStyle = team.dark;
  roundRect(-11, -4, 22, 8, 4); ctx.fill();
  ctx.fillStyle = team.light;
  roundRect(-11, -4, 22, 3, 2); ctx.fill();
  ctx.restore();
  ctx.restore();
}
function drawAimGuide() {
  if (turn !== 0 || (mode !== 'aim' && mode !== 'charge')) return;
  // Predicted dotted path including curl bend.
  let x = HACK.x, y = HACK.y;
  let vx = Math.cos(aimAngle), vy = Math.sin(aimAngle);
  const speed0 = 215 + (mode === 'charge' ? power : 0.55) * 330;
  vx *= speed0; vy *= speed0;
  ctx.fillStyle = 'rgba(215,38,61,0.85)';
  for (let i = 0; i < 130; i++) {
    const dt = 0.045;
    const speed = Math.hypot(vx, vy);
    if (speed < 8) break;
    const curl = spin * Math.min(26, 3400 / (speed + 60));
    vx += (-vy / speed) * curl * dt;
    vy += (vx / speed) * curl * dt;
    const ns = Math.max(0, speed - FRICTION * dt);
    vx *= ns / speed; vy *= ns / speed;
    x += vx * dt; y += vy * dt;
    if (i % 3 === 0) {
      ctx.globalAlpha = Math.max(0.12, 0.9 - i / 150);
      ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill();
    }
    if (x > SHEET.x + SHEET.w || y < SHEET.y || y > SHEET.y + SHEET.h) break;
  }
  ctx.globalAlpha = 1;
  drawStone({ x: HACK.x, y: HACK.y, vx: 1, vy: 0, team: 0, spin, trail: [] }, true);
  // Broom target where the skip stands.
  const tx = HACK.x + Math.cos(aimAngle) * 760;
  const ty = HACK.y + Math.sin(aimAngle) * 760 + spin * 46;
  ctx.strokeStyle = '#173d59'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tx, ty - 34); ctx.lineTo(tx, ty + 10); ctx.stroke();
  ctx.fillStyle = '#d7263d';
  roundRect(tx - 17, ty + 8, 34, 11, 4); ctx.fill();
}
function drawSweepingBrush() {
  if (!sweeping || mode !== 'slide') return;
  const s = stones[stones.length - 1];
  if (!s) return;
  const bx = s.x + 52, by = s.y + Math.sin(time * 26) * 26;
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx + 44, by - 66); ctx.lineTo(bx, by); ctx.stroke();
  ctx.fillStyle = '#f4b41a';
  roundRect(bx - 24, by - 7, 48, 14, 5); ctx.fill();
  ctx.fillStyle = '#173d59';
  ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SWEEP!', bx, by - 44);
}

function drawHUD() {
  // Top score bar: end, hammer, score, stones left.
  ctx.fillStyle = 'rgba(7,24,38,0.88)';
  roundRect(70, 22, 1140, 76, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,235,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#bfe3f5';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(`END ${Math.min(endNo, TOTAL_ENDS)} / ${TOTAL_ENDS}`, 96, 54);
  ctx.fillStyle = '#7fb6d4'; ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(provisionalLeader(), 96, 80);
  // Team panels.
  for (let t = 0; t < 2; t++) {
    const x = t === 0 ? 400 : 760;
    const active = (mode === 'aim' || mode === 'charge' || mode === 'slide') && turn === t;
    ctx.fillStyle = active ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.04)';
    roundRect(x, 32, 300, 56, 12); ctx.fill();
    if (active) { ctx.strokeStyle = TEAMS[t].color; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.fillStyle = TEAMS[t].color;
    ctx.beginPath(); ctx.arc(x + 28, 60, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x + 28, 60, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(`${TEAMS[t].name}  ${score[t]}`, x + 54, 58);
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = '#bfe3f5';
    const hammerMark = hammer === t ? '  🔨 HAMMER' : '';
    ctx.fillText(`${TEAMS[t].short}${hammerMark}`, x + 54, 80);
    // Stones remaining as pips.
    for (let i = 0; i < STONES_PER_END; i++) {
      ctx.fillStyle = i < stonesLeft(t) ? TEAMS[t].color : 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.arc(x + 198 + i * 12, 72, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Power meter and curl indicator (player aiming).
  if (turn === 0 && (mode === 'aim' || mode === 'charge')) {
    ctx.fillStyle = 'rgba(7,24,38,0.88)';
    roundRect(70, 612, 560, 82, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,235,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#bfe3f5'; ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('POWER', 92, 640);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(92, 650, 330, 18, 9); ctx.fill();
    const grad = ctx.createLinearGradient(92, 0, 422, 0);
    grad.addColorStop(0, '#37b24d'); grad.addColorStop(0.62, '#f4b41a'); grad.addColorStop(1, '#d7263d');
    ctx.fillStyle = grad;
    if (power > 0.01) { roundRect(92, 650, 330 * power, 18, 9); ctx.fill(); }
    // Draw-weight marker: power that stops near the button.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(92 + 330 * 0.56, 646, 3, 26);
    ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('draw', 92 + 330 * 0.56, 686);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff'; ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(spin < 0 ? 'CURL ↖ up-sheet (Q)' : 'CURL ↙ down-sheet (E)', 442, 664);
  }
  // Controls hint, bottom right.
  ctx.fillStyle = 'rgba(7,24,38,0.78)';
  roundRect(660, 612, 550, 82, 14); ctx.fill();
  ctx.fillStyle = '#d9eef8'; ctx.font = '600 15.5px system-ui, sans-serif';
  const hint = mode === 'slide' && turn === 0
    ? ['Hold S or mouse to SWEEP: less friction, straighter line.',
       'Let go to let the curl bite.']
    : ['Mouse / ↑↓ aim · hold Space or mouse for power, release to throw',
       'Q / E choose curl · sweep with S · R restart match'];
  ctx.fillText(hint[0], 684, 646);
  ctx.fillText(hint[1], 684, 672);
  // Centre message.
  if (message && time < messageUntil) {
    ctx.font = '900 27px system-ui, sans-serif';
    const w = ctx.measureText(message).width + 44;
    ctx.fillStyle = 'rgba(7,24,38,0.86)';
    roundRect(W / 2 - w / 2, 102, w, 42, 21); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.fillText(message, W / 2, 130);
    ctx.textAlign = 'left';
  }
}
function drawScoreTable(x, y) {
  ctx.fillStyle = 'rgba(7,24,38,0.92)';
  roundRect(x, y, 520, 96 + TOTAL_ENDS * 34, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,235,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#bfe3f5'; ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('END', x + 28, y + 36);
  ctx.fillText('YOU (RED)', x + 150, y + 36);
  ctx.fillText('CPU (YELLOW)', x + 320, y + 36);
  for (let i = 0; i < TOTAL_ENDS; i++) {
    const ry = y + 72 + i * 34;
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'transparent';
    ctx.fillRect(x + 14, ry - 22, 492, 30);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(String(i + 1), x + 34, ry);
    const row = endScores[i];
    ctx.fillText(row ? String(row[0]) : '–', x + 176, ry);
    ctx.fillText(row ? String(row[1]) : '–', x + 356, ry);
  }
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText(`TOTAL   ${score[0]}  —  ${score[1]}`, x + 28, y + 80 + TOTAL_ENDS * 34);
}
function drawTitle() {
  drawSheet();
  // Demo stones arranged in and around the house.
  const demo = [
    [0, HOUSE.x - 14, HOUSE.y + 10], [1, HOUSE.x + 52, HOUSE.y - 34],
    [0, HOUSE.x + 88, HOUSE.y + 44], [1, HOUSE.x - 150, HOUSE.y - 6],
    [0, HOUSE.x - 205, HOUSE.y + 58], [1, HOUSE.x + 24, HOUSE.y + 92],
  ];
  for (const [team, x, y] of demo) drawStone({ x, y, vx: 1, vy: 0, team, spin: 1, trail: [] });
  ctx.fillStyle = 'rgba(6,22,36,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('BUTTON HOUSE', W / 2, 196);
  ctx.fillStyle = '#f4b41a';
  ctx.fillText('CURLING', W / 2, 272);
  ctx.fillStyle = '#d9eef8'; ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('Four ends · eight stones a side · closest to the button scores', W / 2, 326);
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Aim with the mouse, hold Space for power, Q/E set the curl,', W / 2, 372);
  ctx.fillText('then hold S to sweep your stone home. Takeouts welcome.', W / 2, 400);
  const pulse = 0.72 + Math.sin(time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff'; ctx.font = '900 28px system-ui, sans-serif';
  ctx.fillText('CLICK OR PRESS SPACE TO PLAY', W / 2, 486);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
function drawEndCard() {
  drawSheet();
  drawBrushTrail();
  for (const s of stones) if (s.live) drawStone(s);
  drawHUD();
  ctx.fillStyle = 'rgba(6,22,36,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px system-ui, sans-serif';
  const r = lastEndResult;
  const headline = !r || r.team === -1 ? `End ${endNo}: blank end` :
    `End ${endNo}: ${TEAMS[r.team].name} scores ${r.points}`;
  ctx.fillText(headline, W / 2, 168);
  ctx.font = '600 21px system-ui, sans-serif'; ctx.fillStyle = '#d9eef8';
  ctx.fillText(r && r.team >= 0
    ? `${TEAMS[hammer].name} takes the hammer for the next end`
    : 'Hammer stays where it is', W / 2, 204);
  drawScoreTable(W / 2 - 260, 238);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText(endNo >= TOTAL_ENDS ? 'CLICK FOR THE FINAL RESULT' : 'CLICK FOR THE NEXT END', W / 2, 238 + 124 + TOTAL_ENDS * 34);
  ctx.textAlign = 'left';
}
function drawMatchCard() {
  drawSheet();
  for (const s of stones) if (s.live) drawStone(s);
  ctx.fillStyle = 'rgba(6,22,36,0.74)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = score[0] > score[1] ? '#7be495' : score[0] < score[1] ? '#ff8fa0' : '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(score[0] > score[1] ? 'YOU WIN!' : score[0] < score[1] ? 'CPU WINS' : 'TIED MATCH', W / 2, 176);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`Final score  ${score[0]} — ${score[1]}`, W / 2, 224);
  drawScoreTable(W / 2 - 260, 256);
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText('CLICK TO PLAY AGAIN', W / 2, 256 + 124 + TOTAL_ENDS * 34);
  ctx.textAlign = 'left';
}
function draw() {
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  if (mode === 'title') drawTitle();
  else if (mode === 'endcard') drawEndCard();
  else if (mode === 'matchcard') drawMatchCard();
  else {
    drawSheet();
    drawBrushTrail();
    drawAimGuide();
    for (const s of stones) if (s.live) drawStone(s);
    drawSweepingBrush();
    drawHUD();
  }
  ctx.restore();
}

// ---- screenshot presets (?shot=title|play|sweep|score) -------
function preset(name) {
  if (name === 'title') { mode = 'title'; return; }
  resetMatch();
  message = ''; messageUntil = 0;
  const put = (team, x, y) => stones.push({
    x, y, vx: 0, vy: 0, team, spin: 1, live: true, trail: [],
  });
  if (name === 'play') {
    put(1, HOUSE.x + 46, HOUSE.y - 30);
    put(0, HOUSE.x - 18, HOUSE.y + 14);
    put(1, HOUSE.x - 168, HOUSE.y - 4);
    put(0, HOUSE.x + 92, HOUSE.y + 52);
    thrown = [3, 4]; turn = 0; mode = 'charge'; power = 0.58; spin = -1;
    aimAngle = -0.035;
    say('Your stone — RED sitting 1', 99);
  } else if (name === 'sweep') {
    put(1, HOUSE.x + 40, HOUSE.y + 26);
    put(0, HOUSE.x - 30, HOUSE.y - 18);
    put(1, HOUSE.x - 140, HOUSE.y + 40);
    const s = { x: 690, y: 392, vx: 150, vy: -14, team: 0, spin: 1, live: true, trail: [] };
    for (let i = 0; i < 42; i++) s.trail.push({ x: 690 - i * 9, y: 392 + i * 0.8 });
    stones.push(s);
    for (let i = 0; i < 26; i++) {
      brushTrail.push({ x: 716 - i * 13, y: 392 + Math.sin(i) * 20, life: 1 - i / 34, w: 20 });
    }
    thrown = [5, 5]; turn = 0; mode = 'slide'; sweeping = true;
    score = [3, 2]; endNo = 3; hammer = 1;
    say('Sweep it home!', 99);
  } else if (name === 'score') {
    put(0, HOUSE.x - 12, HOUSE.y + 8);
    put(0, HOUSE.x + 54, HOUSE.y - 40);
    put(1, HOUSE.x + 96, HOUSE.y + 30);
    put(1, HOUSE.x - 150, HOUSE.y - 52);
    endScores = [[2, 0], [0, 1], [2, 0]];
    score = [4, 1]; endNo = 3;
    lastEndResult = { team: 0, points: 2, best: stones[0] };
    hammer = 1;
    mode = 'endcard';
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) preset(shot);

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (!shot) update(dt);
  else time += dt;
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
