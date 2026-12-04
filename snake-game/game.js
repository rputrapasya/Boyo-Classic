'use strict';

/* ============================================================
   BOYO CLASSIC
   Bagian 1: logika game (murni, tanpa DOM) — bisa diuji via `node game.js`
   Bagian 2: rendering + input + game loop (browser saja)
   ============================================================ */

// ---------- Bagian 1: Logika ----------

const COLS = 20;
const ROWS = 20;
const BASE_TICK = 140;   // ms per langkah di awal game
const MIN_TICK = 60;     // ms per langkah maksimum
const SPEED_STEP = 3;    // ms lebih cepat per 1 skor

const DIRS = {
  up:    { x: 0, y: -1 },
  down:  { x: 0, y: 1 },
  left:  { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

let snake, dir, dirQueue, food, score, state, deathCause;

function tickInterval() {
  return Math.max(MIN_TICK, BASE_TICK - score * SPEED_STEP);
}

function resetGame() {
  snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  dir = DIRS.right;
  dirQueue = [];
  score = 0;
  deathCause = '';
  food = spawnFood();
}

function setDirection(d) {
  // Tolak putaran 180°; antrian max 2 agar tekan cepat antar-tick tidak hilang
  const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
  if (d.x === -last.x && d.y === -last.y) return;
  if (d === last) return;
  if (dirQueue.length < 2) dirQueue.push(d);
}

function spawnFood() {
  const empty = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!snake.some(s => s.x === x && s.y === y)) empty.push({ x, y });
    }
  }
  if (!empty.length) return null; // papan penuh = menang
  return empty[Math.floor(Math.random() * empty.length)];
}

// Kembalikan: 'moved' | 'ate' | 'dead'
function step() {
  if (dirQueue.length) {
    const d = dirQueue.shift();
    if (!(d.x === -dir.x && d.y === -dir.y)) dir = d;
  }
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS) {
    deathCause = 'wall';
    return 'dead';
  }

  const eating = food && head.x === food.x && head.y === food.y;
  // Ekor berpindah setiap langkah, jadi ekor saat ini aman diinjak kecuali sedang makan
  const body = eating ? snake : snake.slice(0, -1);
  if (body.some(s => s.x === head.x && s.y === head.y)) {
    deathCause = 'self';
    return 'dead';
  }

  snake.unshift(head);
  if (eating) {
    score++;
    food = spawnFood();
    if (!food) {
      deathCause = 'full';
      return 'dead'; // papan penuh: menang
    }
    return 'ate';
  }
  snake.pop();
  return 'moved';
}

// ---------- Self-check (node game.js) vs browser ----------
if (typeof window === 'undefined') {
  const assert = require('assert');

  resetGame();
  assert.strictEqual(snake.length, 3, 'panjang awal ular = 3');
  assert.ok(food && !snake.some(s => s.x === food.x && s.y === food.y), 'makanan tidak di badan ular');

  setDirection(DIRS.left); // 180° dari right → harus ditolak
  step();
  assert.strictEqual(snake[0].x, 10, 'larangan putar 180°');

  resetGame();
  food = { x: snake[0].x + 1, y: snake[0].y }; // makan di depan
  assert.strictEqual(step(), 'ate', 'makan = ate');
  assert.strictEqual(score, 1, 'skor +1');
  assert.strictEqual(snake.length, 4, 'ular bertambah panjang');

  resetGame();
  let r = step();
  while (r === 'moved' || r === 'ate') r = step(); // jalan terus sampai dinding
  assert.strictEqual(r, 'dead', 'tabrak dinding = dead');
  assert.strictEqual(deathCause, 'wall', 'penyebab kalah = dinding');

  resetGame();
  food = { x: 99, y: 99 }; // dummy di luar papan
  // U-shape: kepala (5,5) gerak up akan menabrak segmen ke-4, bukan ekor
  snake = [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 4 }, { x: 5, y: 4 }, { x: 4, y: 4 }];
  dir = DIRS.up;
  dirQueue = [];
  assert.strictEqual(step(), 'dead', 'tabrak badan sendiri = dead');
  assert.strictEqual(deathCause, 'self', 'penyebab kalah = badan sendiri');

  console.log('self-check OK');

} else {

// ---------- Bagian 2: Rendering + input + loop (browser) ----------

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const CELL = canvas.width / COLS;
ctx.imageSmoothingEnabled = false;

const ui = {
  score: document.getElementById('score'),
  highscore: document.getElementById('highscore'),
  finalScore: document.getElementById('final-score'),
  start: document.getElementById('overlay-start'),
  pause: document.getElementById('overlay-pause'),
  gameover: document.getElementById('overlay-gameover'),
  playerName: document.getElementById('player-name-display'),
  changeUser: document.getElementById('change-user-btn'),
  usernameModal: document.getElementById('username-modal'),
  usernameInput: document.getElementById('username-input'),
  startGameBtn: document.getElementById('start-game-btn'),
  gameoverModal: document.getElementById('gameover-modal'),
  gameoverReason: document.getElementById('gameover-reason'),
  gameoverScore: document.getElementById('gameover-score'),
  restartGameoverBtn: document.getElementById('restart-gameover-btn'),
  congratsModal: document.getElementById('congrats-modal'),
  congratsMessage: document.getElementById('congrats-message'),
  congratsScore: document.getElementById('congrats-score'),
  restartCongratsBtn: document.getElementById('restart-congrats-btn'),
};

const HIGH_SCORE_KEY = 'snakeClassicHighScore';
const USER_KEY = 'boyoClassicUsername';

let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
ui.highscore.textContent = highScore;

let userName = localStorage.getItem(USER_KEY) || 'Player';
ui.playerName.textContent = userName;
ui.usernameInput.value = localStorage.getItem(USER_KEY) || '';

let loopStarted = false;
let bgCanvas = null;

// ---------- Modal helpers ----------

function showModal(el) { el.classList.remove('hidden'); }
function hideModal(el) { el.classList.add('hidden'); }

function openUsernameModal() {
  state = 'login';
  hideModal(ui.gameoverModal);
  hideModal(ui.congratsModal);
  showOverlay(null);
  ui.usernameInput.value = userName;
  showModal(ui.usernameModal);
  ui.usernameInput.focus();
  ui.usernameInput.select();
}

function submitUsername() {
  const raw = ui.usernameInput.value.trim();
  userName = raw || 'Player';
  ui.usernameInput.value = userName;
  localStorage.setItem(USER_KEY, userName);
  ui.playerName.textContent = userName;
  hideModal(ui.usernameModal);
  startGame();
}

// ---------- Latar belakang rawa (offscreen, deterministik) ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBackground() {
  const w = canvas.width;
  const h = canvas.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d2a1a');
  grad.addColorStop(0.45, '#0a2114');
  grad.addColorStop(1, '#071a10');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  const rand = mulberry32(0x80B0A7);

  // genangan air gelap
  for (let i = 0; i < 14; i++) {
    const pw = 30 + Math.floor(rand() * 70);
    const ph = 20 + Math.floor(rand() * 50);
    const px = Math.floor(rand() * Math.max(1, w - pw));
    const py = Math.floor(rand() * Math.max(1, h - ph));
    g.fillStyle = rand() > 0.5 ? 'rgba(6, 26, 18, 0.55)' : 'rgba(10, 40, 30, 0.40)';
    g.fillRect(px + 6, py, Math.max(1, pw - 12), ph);
    g.fillRect(px, py + 6, pw, Math.max(1, ph - 12));
  }

  // lumut / rumput rawa (noktah piksel)
  const moss = ['#17452a', '#1b5231', '#123b24', '#1f5c36', '#0f3320'];
  for (let i = 0; i < 380; i++) {
    g.fillStyle = moss[Math.floor(rand() * moss.length)];
    const s = rand() > 0.75 ? 3 : 2;
    g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), s, s);
  }

  // kilau air horizontal
  for (let i = 0; i < 90; i++) {
    const a = 0.04 + rand() * 0.07;
    g.fillStyle = 'rgba(120, 220, 190, ' + a.toFixed(3) + ')';
    const len = 4 + Math.floor(rand() * 9);
    g.fillRect(Math.floor(rand() * Math.max(1, w - len)), Math.floor(rand() * h), len, 1);
  }

  // bintik cahaya lumut
  for (let i = 0; i < 26; i++) {
    g.fillStyle = 'rgba(170, 255, 190, 0.05)';
    g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 2, 2);
  }

  // grid halus menyatu dengan tema rawa
  g.strokeStyle = 'rgba(120, 220, 150, 0.055)';
  g.lineWidth = 1;
  for (let x = CELL; x < w; x += CELL) {
    g.beginPath();
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, h);
    g.stroke();
  }
  for (let y = CELL; y < h; y += CELL) {
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(w, y + 0.5);
    g.stroke();
  }

  // vignette tepi rawa
  const vig = g.createRadialGradient(w / 2, h / 2, w * 0.30, w / 2, h / 2, w * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);

  bgCanvas = c;
}

// ---------- Sprite pixel-art prosedural ----------

const FRUIT_SPRITE = [
  '......ss...',
  '..ggg.ss...',
  '.dgg..ss...',
  '..kkkkkkk..',
  '.krrrrrrrk.',
  'krrwwrrrrrk',
  'krrwwrrrrRk',
  'krrrrrrrRRk',
  'krrrrrrRRRk',
  '.krrrrrRRk.',
  '..krrrrrk..',
  '...kkkkk...',
];
const FRUIT_PAL = {
  k: '#7a1024', r: '#e8283f', R: '#ff6b78', w: '#ffe3e6',
  g: '#39c95f', d: '#1f8f42', s: '#6b4423',
};

const BOOT_SPRITE = [
  '..kkkkk....',
  '.kcbbbk....',
  '.kbbbBk....',
  '.kbdbbk....',
  '.kbbbBk....',
  '.kbdbbk....',
  '.kbbbBk....',
  '.kbbbbkk...',
  '.kbbbbbbkk.',
  '.kbbbbbbbBk',
  'koooooooook',
  '..kkkkkkk..',
];
const BOOT_PAL = {
  k: '#2f1d0e', b: '#8a5a2b', B: '#a9713b', d: '#5f3c1c',
  c: '#d9c9a3', o: '#241a12',
};

const HEART_SPRITE = [
  '..kk...kk..',
  '.krrk.krrk.',
  'krrrrkrrrrk',
  'krrrrrrrrrk',
  'krrwwrrrrrk',
  'krrwwrrrRRk',
  '.krrrrrRRk.',
  '..krrrrRk..',
  '...krrrk...',
  '....kkk....',
];
const HEART_PAL = {
  k: '#7a0f22', r: '#f02a44', R: '#ff6b80', w: '#ffe9ed',
};

function drawSprite(map, palette, cx, cy) {
  const h = map.length;
  const w = map[0].length;
  const ox = Math.round(cx - w / 2);
  const oy = Math.round(cy - h / 2);
  for (let r = 0; r < h; r++) {
    const row = map[r];
    for (let c = 0; c < w; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      const col = palette[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
}

function drawFruit(cellX, cellY, now) {
  const cx = cellX * CELL + CELL / 2;
  const cy = cellY * CELL + CELL / 2;
  const t = now / 1000;
  const wave = Math.sin(t * 4.2);
  const bob = Math.round(wave);
  const glow = 0.5 + 0.5 * wave;

  const aura = ctx.createRadialGradient(cx, cy + bob, 3, cx, cy + bob, 15);
  aura.addColorStop(0, 'rgba(255, 70, 95, ' + (0.22 + glow * 0.25).toFixed(3) + ')');
  aura.addColorStop(1, 'rgba(255, 70, 95, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(cx - 16, cy + bob - 16, 32, 32);

  drawSprite(FRUIT_SPRITE, FRUIT_PAL, cx, cy + bob);
}

// siap dipakai pada tahap mekanik berikutnya
function drawBoot(cx, cy) {
  drawSprite(BOOT_SPRITE, BOOT_PAL, cx, cy);
}

function drawHeart(cx, cy) {
  drawSprite(HEART_SPRITE, HEART_PAL, cx, cy);
}

// ---------- Renderer buaya "Boyo" ----------

const CROC = {
  out:   '#0e3b1f',
  base:  '#2f9b52',
  light: '#46c473',
  dark:  '#17613a',
  deep:  '#0f4a2a',
  eye:   '#ffd23f',
  pupil: '#0d1f12',
  nose:  '#0a2413',
};

function fillRoundRect(x, y, w, h, r, color) {
  ctx.fillStyle = color;
  const rr = Math.min(r, Math.floor(w / 2), Math.floor(h / 2));
  for (let j = 0; j < h; j++) {
    let inset = 0;
    if (rr > 0) {
      const dj = j + 0.5;
      if (dj < rr) {
        const dy = rr - dj;
        inset = Math.round(rr - Math.sqrt(rr * rr - dy * dy));
      } else if (dj > h - rr) {
        const dy = dj - (h - rr);
        inset = Math.round(rr - Math.sqrt(rr * rr - dy * dy));
      }
    }
    ctx.fillRect(x + inset, y + j, w - inset * 2, 1);
  }
}

function dirAngle(v) {
  if (v.y === -1) return -Math.PI / 2;
  if (v.y === 1) return Math.PI / 2;
  if (v.x === -1) return Math.PI;
  return 0;
}

function drawCrocHead(cx, cy, vec) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(dirAngle(vec));

  // moncong panjang + tengkorak
  fillRoundRect(-10, -7, 13, 14, 3, CROC.out);
  fillRoundRect(2, -5, 8, 10, 2, CROC.out);
  fillRoundRect(-9, -6, 11, 12, 2, CROC.base);
  fillRoundRect(3, -4, 6, 8, 1, CROC.base);

  // punggung kepala gelap
  ctx.fillStyle = CROC.deep;
  ctx.fillRect(-9, -2, 10, 4);
  ctx.fillRect(3, -2, 4, 4);

  // tekstur sisik
  ctx.fillStyle = CROC.dark;
  ctx.fillRect(-7, -5, 2, 2);
  ctx.fillRect(-7, 3, 2, 2);
  ctx.fillRect(4, -3, 1, 1);
  ctx.fillRect(4, 2, 1, 1);

  // sorot atas
  ctx.fillStyle = CROC.light;
  ctx.fillRect(-9, -6, 11, 1);
  ctx.fillRect(3, -4, 6, 1);

  // mata kuning + pupil
  ctx.fillStyle = CROC.eye;
  ctx.fillRect(-3, -6, 3, 3);
  ctx.fillRect(-3, 3, 3, 3);
  ctx.fillStyle = CROC.pupil;
  ctx.fillRect(-1, -4, 1, 1);
  ctx.fillRect(-1, 4, 1, 1);

  // lubang hidung di ujung moncong
  ctx.fillStyle = CROC.nose;
  ctx.fillRect(7, -3, 1, 2);
  ctx.fillRect(7, 1, 1, 2);

  ctx.restore();
}

function drawCrocBody(cx, cy, vec) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(dirAngle(vec));

  // badan membulat
  fillRoundRect(-10, -8, 20, 16, 4, CROC.out);
  fillRoundRect(-9, -7, 18, 14, 3, CROC.base);

  // corak garis punggung silang hijau tua-muda
  for (let x = -8; x < 8; x += 4) {
    ctx.fillStyle = CROC.dark;
    ctx.fillRect(x, -6, 2, 12);
    ctx.fillStyle = CROC.light;
    ctx.fillRect(x + 2, -6, 2, 12);
  }

  // tulang punggung
  ctx.fillStyle = CROC.deep;
  ctx.fillRect(-9, -1, 18, 2);

  // gerigi sisik di sisi tubuh
  const spikes = [-7, -3, 1, 5];
  for (let i = 0; i < spikes.length; i++) {
    const x = spikes[i];
    ctx.fillStyle = CROC.out;
    ctx.fillRect(x, -10, 3, 2);
    ctx.fillRect(x, 8, 3, 2);
    ctx.fillStyle = CROC.base;
    ctx.fillRect(x, -9, 3, 1);
    ctx.fillRect(x, 8, 3, 1);
  }

  ctx.restore();
}

function drawCrocTail(cx, cy, vec) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(dirAngle(vec));

  // ekor meruncing ke arah +x
  for (let i = -10; i < 10; i++) {
    const t = (i + 10) / 20;
    const half = Math.max(1, Math.round(7 * (1 - t) + 1 * t));
    ctx.fillStyle = CROC.out;
    ctx.fillRect(i, -half - 1, 1, half * 2 + 2);
    ctx.fillStyle = CROC.base;
    ctx.fillRect(i, -half, 1, half * 2);
  }

  // corak punggung ekor
  for (let i = -8; i < 6; i += 4) {
    const t = (i + 10) / 20;
    const half = Math.max(1, Math.round(7 * (1 - t) + 1 * t));
    if (half < 2) continue;
    ctx.fillStyle = CROC.dark;
    ctx.fillRect(i, -half + 1, 2, half * 2 - 2);
  }

  // ujung runcing
  ctx.fillStyle = CROC.deep;
  ctx.fillRect(9, -1, 1, 2);

  ctx.restore();
}

function drawSnake() {
  const n = snake.length;
  for (let i = n - 1; i >= 0; i--) {
    const seg = snake[i];
    const cx = seg.x * CELL + CELL / 2;
    const cy = seg.y * CELL + CELL / 2;
    if (i === 0) {
      drawCrocHead(cx, cy, dir);
    } else if (i === n - 1) {
      const prev = snake[i - 1];
      drawCrocTail(cx, cy, { x: seg.x - prev.x, y: seg.y - prev.y });
    } else {
      const prev = snake[i - 1];
      drawCrocBody(cx, cy, { x: prev.x - seg.x, y: prev.y - seg.y });
    }
  }
}

// ---------- Render loop ----------

function render() {
  if (bgCanvas) {
    ctx.drawImage(bgCanvas, 0, 0);
  } else {
    ctx.fillStyle = '#0a1f14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const now = performance.now();
  if (food) drawFruit(food.x, food.y, now);
  drawSnake();
}

function renderFrame() {
  render();
  requestAnimationFrame(renderFrame);
}

// ---------- Alur game & HUD ----------

function showOverlay(which) {
  ui.start.classList.toggle('hidden', which !== 'start');
  ui.pause.classList.toggle('hidden', which !== 'pause');
  ui.gameover.classList.toggle('hidden', which !== 'gameover');
}

function updateHud() {
  ui.score.textContent = score;
  if (score > highScore) {
    highScore = score;
    localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    ui.highscore.textContent = highScore;
  }
}

function gameOver(reason) {
  state = 'gameover';
  ui.finalScore.textContent = score;
  ui.gameoverReason.textContent = reason;
  ui.gameoverScore.textContent = score;
  showOverlay(null);
  hideModal(ui.usernameModal);
  hideModal(ui.congratsModal);
  showModal(ui.gameoverModal);
}

function winGame() {
  state = 'won';
  ui.finalScore.textContent = score;
  ui.congratsMessage.textContent =
    'Selamat! Kamu menuntaskan seluruh arena rawa. Boyo jadi legenda!';
  ui.congratsScore.textContent =
    'SKOR AKHIR: ' + score + '  ·  HIGH SCORE: ' + highScore;
  showOverlay(null);
  hideModal(ui.usernameModal);
  hideModal(ui.gameoverModal);
  showModal(ui.congratsModal);
}

function tick() {
  const result = step();
  if (result === 'dead') {
    updateHud();
    if (deathCause === 'full') {
      winGame();
    } else if (deathCause === 'wall') {
      gameOver('Menabrak tepi rawa!');
    } else {
      gameOver('Menggigit badan sendiri!');
    }
  } else {
    updateHud();
  }
}

// Game loop berbasis setTimeout chain — delay mengikuti tickInterval()
function loop() {
  if (state === 'playing') {
    tick();
  }
  setTimeout(loop, tickInterval());
}

function startGame() {
  hideModal(ui.usernameModal);
  hideModal(ui.gameoverModal);
  hideModal(ui.congratsModal);
  resetGame();
  state = 'playing';
  updateHud();
  showOverlay(null);
  if (!loopStarted) {
    loopStarted = true;
    loop();
  }
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    showOverlay('pause');
  } else if (state === 'paused') {
    state = 'playing';
    showOverlay(null);
  }
}

// ---------- Input ----------

const KEY_DIRS = {
  ArrowUp: DIRS.up, ArrowDown: DIRS.down, ArrowLeft: DIRS.left, ArrowRight: DIRS.right,
};

document.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return; // biarkan mengetik

  if (e.key in KEY_DIRS || e.key === ' ') e.preventDefault(); // cegah scroll halaman

  if (e.key in KEY_DIRS) {
    if (state === 'playing') setDirection(KEY_DIRS[e.key]);
    return;
  }
  if (e.key === ' ') togglePause();
  if (e.key === 'Enter') {
    if (state === 'start' || state === 'paused' || state === 'gameover' || state === 'won') {
      startGame();
    }
  }
});

ui.usernameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitUsername();
  }
});

ui.startGameBtn.addEventListener('click', submitUsername);

ui.changeUser.addEventListener('click', () => {
  ui.changeUser.blur();
  openUsernameModal();
});

ui.restartGameoverBtn.addEventListener('click', startGame);
ui.restartCongratsBtn.addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

// ---------- Init ----------

buildBackground();
resetGame();
state = 'login';
showOverlay(null);
showModal(ui.usernameModal);
ui.usernameInput.focus();
requestAnimationFrame(renderFrame);

} // end browser
