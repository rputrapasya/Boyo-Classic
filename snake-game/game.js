'use strict';

/* ============================================================
   BOYO CLASSIC
   Bagian 1: logika game (murni, tanpa DOM) — bisa diuji via `node game.js`
   Bagian 2: rendering + input + game loop (browser saja)
   ============================================================ */

// ---------- Bagian 1: Logika ----------

const COLS = 20;
const ROWS = 20;
const BASE_TICK = 170;   // ms per langkah di awal game (makin besar = makin lambat)
const MIN_TICK = 90;     // ms per langkah tercepat
const SPEED_STEP = 2;    // ms lebih cepat per 1 skor

// Makanan: bisa lebih dari satu, masing-masing punya batas waktu
const MAX_FOODS = 3;            // maksimal makanan sekaligus di arena
const FOOD_SECONDS = 5;         // lama tiap makanan bertahan (detik)
const EXTRA_FOOD_CHANCE = 0.05; // peluang per langkah muncul makanan tambahan

// Nyawa
const START_LIVES = 3;
const MAX_LIVES = 5;

// Sepatu: lebih sering muncul, tapi memotong 1 nyawa saat dimakan
const BOOT_COOLDOWN_MIN = 15;  // langkah sebelum sepatu bisa muncul
const BOOT_COOLDOWN_MAX = 35;
const BOOT_LIFE = 40;          // langkah sepatu bertahan di arena

// Hati: langka, menambah 1 nyawa saat dimakan
const HEART_COOLDOWN_MIN = 70;
const HEART_COOLDOWN_MAX = 130;
const HEART_LIFE = 30;

// Leaderboard
const LB_MAX = 10;       // jumlah baris yang ditampilkan
const NAME_MAX = 12;     // panjang nama maksimum

const DIRS = {
  up:    { x: 0, y: -1 },
  down:  { x: 0, y: 1 },
  left:  { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

let snake, dir, dirQueue, foods, score, state, deathCause;
let extraFoodChance = EXTRA_FOOD_CHANCE;
let boot, bootCooldown, heart, heartCooldown, lives;
let lastEvents = [];   // event pada langkah terakhir: 'fruit' | 'boot' | 'life' | 'heart'

function tickInterval() {
  return Math.max(MIN_TICK, BASE_TICK - score * SPEED_STEP);
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function resetGame() {
  snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  dir = DIRS.right;
  dirQueue = [];
  score = 0;
  lives = START_LIVES;
  deathCause = '';
  lastEvents = [];
  foods = [];
  boot = null;
  heart = null;
  bootCooldown = randInt(BOOT_COOLDOWN_MIN, BOOT_COOLDOWN_MAX);
  heartCooldown = randInt(HEART_COOLDOWN_MIN, HEART_COOLDOWN_MAX);
  const first = spawnFood();
  foods = first ? [first] : [];
}

function setDirection(d) {
  // Tolak putaran 180°; antrian max 2 agar tekan cepat antar-tick tidak hilang
  const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
  if (d.x === -last.x && d.y === -last.y) return;
  if (d === last) return;
  if (dirQueue.length < 2) dirQueue.push(d);
}

// Sel kosong: bukan badan ular, bukan makanan, bukan sepatu, bukan hati
function randomEmptyCell() {
  const empty = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (snake.some(s => s.x === x && s.y === y)) continue;
      if (foods.some(f => f.x === x && f.y === y)) continue;
      if (boot && boot.x === x && boot.y === y) continue;
      if (heart && heart.x === x && heart.y === y) continue;
      empty.push({ x, y });
    }
  }
  return empty.length ? empty[Math.floor(Math.random() * empty.length)] : null;
}

// Lama hidup makanan dalam jumlah langkah (setara FOOD_SECONDS pada kecepatan saat ini)
function foodLife() {
  return Math.max(8, Math.round(FOOD_SECONDS * 1000 / tickInterval()));
}

function spawnFood() {
  const cell = randomEmptyCell();
  if (!cell) return null; // papan penuh
  const life = foodLife();
  return { x: cell.x, y: cell.y, life, maxLife: life };
}

// Kurangi durasi makanan, buang yang kedaluwarsa, lalu isi ulang
function updateFoods() {
  foods.forEach(f => { f.life--; });
  foods = foods.filter(f => f.life > 0);

  if (foods.length === 0) {
    const f = spawnFood();         // selalu ada minimal 1 makanan
    if (f) foods.push(f);
  } else if (foods.length < MAX_FOODS && Math.random() < extraFoodChance) {
    const f = spawnFood();         // kadang muncul makanan tambahan
    if (f) foods.push(f);
  }
}

function updateBoot() {
  if (boot) {
    boot.life--;
    if (boot.life <= 0) {        // hilang; cooldown diulang supaya bisa spawn lagi
      boot = null;
      bootCooldown = randInt(BOOT_COOLDOWN_MIN, BOOT_COOLDOWN_MAX);
    }
    return;
  }
  bootCooldown--;
  if (bootCooldown <= 0) {
    const cell = randomEmptyCell();
    if (cell) boot = { x: cell.x, y: cell.y, life: BOOT_LIFE };
    else bootCooldown = 5;
  }
}

function updateHeart() {
  if (heart) {
    heart.life--;
    if (heart.life <= 0) {
      heart = null;
      heartCooldown = randInt(HEART_COOLDOWN_MIN, HEART_COOLDOWN_MAX);
    }
    return;
  }
  heartCooldown--;
  if (heartCooldown <= 0) {
    // Hati hanya muncul jika nyawa belum penuh
    if (lives >= MAX_LIVES) {
      heartCooldown = 10;
      return;
    }
    const cell = randomEmptyCell();
    if (cell) heart = { x: cell.x, y: cell.y, life: HEART_LIFE };
    else heartCooldown = 5;
  }
}

// Kembalikan: 'moved' | 'ate' | 'dead'
function step() {
  lastEvents = [];
  if (dirQueue.length) {
    const d = dirQueue.shift();
    if (!(d.x === -dir.x && d.y === -dir.y)) dir = d;
  }

  // Tembus tembok: keluar di satu sisi, muncul dari sisi seberang
  const head = {
    x: (snake[0].x + dir.x + COLS) % COLS,
    y: (snake[0].y + dir.y + ROWS) % ROWS,
  };

  const eatenIdx = foods.findIndex(f => f.x === head.x && f.y === head.y);
  const eating = eatenIdx !== -1;
  // Ekor berpindah setiap langkah, jadi ekor saat ini aman diinjak kecuali sedang makan
  const body = eating ? snake : snake.slice(0, -1);
  if (body.some(s => s.x === head.x && s.y === head.y)) {
    deathCause = 'self';
    return 'dead';
  }

  snake.unshift(head);
  if (eating) {
    score++;
    lastEvents.push('fruit');
    foods.splice(eatenIdx, 1);
    if (foods.length === 0) {
      const f = spawnFood();
      if (!f) {
        deathCause = 'full';
        return 'dead'; // papan penuh: menang
      }
      foods.push(f);
    }
  } else {
    snake.pop();
  }

  // Makan sepatu: nyawa -1
  if (boot && head.x === boot.x && head.y === boot.y) {
    boot = null;
    bootCooldown = randInt(BOOT_COOLDOWN_MIN, BOOT_COOLDOWN_MAX);
    lives--;
    lastEvents.push('boot', 'life');
    if (lives <= 0) {
      lives = 0;
      deathCause = 'boot';
      return 'dead';
    }
  }

  // Makan hati: nyawa +1 (maks MAX_LIVES)
  if (heart && head.x === heart.x && head.y === heart.y) {
    heart = null;
    heartCooldown = randInt(HEART_COOLDOWN_MIN, HEART_COOLDOWN_MAX);
    lives = Math.min(MAX_LIVES, lives + 1);
    lastEvents.push('heart');
  }

  updateBoot();
  updateHeart();
  updateFoods();

  return eating ? 'ate' : 'moved';
}

// ---------- Leaderboard (murni, tanpa DOM / localStorage) ----------

// Urut skor tertinggi dulu; skor sama diurutkan abjad supaya stabil
function sortBoard(list) {
  return list.slice().sort((a, b) =>
    (b.score - a.score) || a.name.localeCompare(b.name));
}

// Simpan skor terbaik per nama (tidak peka huruf besar/kecil)
function upsertScore(list, name, sc) {
  const key = name.toLowerCase();
  const out = list.map(e => ({ name: e.name, score: e.score }));
  const found = out.find(e => e.name.toLowerCase() === key);
  if (!found) out.push({ name, score: sc });
  else if (sc > found.score) found.score = sc;
  return sortBoard(out);
}

function rankOf(list, name) {
  const key = name.toLowerCase();
  return sortBoard(list).findIndex(e => e.name.toLowerCase() === key) + 1; // 0 = tidak ada
}

// ---------- Self-check (node game.js) vs browser ----------
if (typeof window === 'undefined') {
  const assert = require('assert');
  extraFoodChance = 0; // tes deterministik; makanan tambahan diuji terpisah

  function setFood(x, y, life) {
    foods = [{ x, y, life: life || 999, maxLife: life || 999 }];
  }

  resetGame();
  assert.strictEqual(snake.length, 3, 'panjang awal ular = 3');
  assert.strictEqual(lives, START_LIVES, 'nyawa awal');
  assert.ok(foods.length === 1 && !snake.some(s => s.x === foods[0].x && s.y === foods[0].y),
    'tepat 1 makanan awal, tidak di badan ular');
  assert.strictEqual(foods[0].life, Math.round(FOOD_SECONDS * 1000 / tickInterval()), 'durasi makanan awal');

  setDirection(DIRS.left); // 180° dari right → harus ditolak
  step();
  assert.strictEqual(snake[0].x, 10, 'larangan putar 180°');

  resetGame();
  setFood(snake[0].x + 1, snake[0].y); // makan di depan
  assert.strictEqual(step(), 'ate', 'makan = ate');
  assert.strictEqual(score, 1, 'skor +1');
  assert.strictEqual(snake.length, 4, 'ular bertambah panjang');

  // Tembus tembok
  resetGame();
  setFood(99, 99);
  for (let i = 0; i < COLS; i++) {
    assert.notStrictEqual(step(), 'dead', 'tembus tembok tidak boleh mati');
  }
  assert.strictEqual(snake[0].x, 9, 'wrap-around kanan kembali ke kolom awal');

  resetGame();
  setFood(99, 99);
  dir = DIRS.up;
  snake = [{ x: 5, y: 0 }, { x: 5, y: 1 }, { x: 5, y: 2 }];
  step();
  assert.strictEqual(snake[0].y, ROWS - 1, 'wrap-around atas muncul dari bawah');

  // Sepatu spawn
  resetGame();
  setFood(99, 99);
  bootCooldown = 1;
  step();
  assert.ok(boot, 'sepatu spawn setelah cooldown habis');
  assert.ok(!snake.some(s => s.x === boot.x && s.y === boot.y), 'sepatu tidak di badan ular');

  // Makan sepatu: nyawa -1, game lanjut
  resetGame();
  setFood(99, 99);
  boot = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  assert.notStrictEqual(step(), 'dead', 'masih hidup jika nyawa tersisa');
  assert.strictEqual(lives, START_LIVES - 1, 'sepatu mengurangi 1 nyawa');
  assert.strictEqual(boot, null, 'sepatu hilang setelah dimakan');

  // Sepatu saat nyawa terakhir: game over
  resetGame();
  setFood(99, 99);
  lives = 1;
  boot = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  assert.strictEqual(step(), 'dead', 'nyawa habis = dead');
  assert.strictEqual(deathCause, 'boot', 'penyebab kalah = sepatu');
  assert.strictEqual(lives, 0, 'nyawa tidak negatif');

  // Hati spawn langka & hanya jika nyawa belum penuh
  resetGame();
  setFood(99, 99);
  lives = 2;
  heartCooldown = 1;
  step();
  assert.ok(heart, 'hati spawn setelah cooldown habis');
  assert.ok(!snake.some(s => s.x === heart.x && s.y === heart.y), 'hati tidak di badan ular');

  resetGame();
  setFood(99, 99);
  lives = MAX_LIVES;
  heartCooldown = 1;
  step();
  assert.ok(!heart, 'hati tidak spawn saat nyawa penuh');

  // Makan hati: nyawa +1, maksimum MAX_LIVES
  resetGame();
  setFood(99, 99);
  lives = 2;
  heart = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  step();
  assert.strictEqual(lives, 3, 'hati menambah 1 nyawa');
  assert.strictEqual(heart, null, 'hati hilang setelah dimakan');

  resetGame();
  setFood(99, 99);
  lives = MAX_LIVES;
  heart = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  step();
  assert.strictEqual(lives, MAX_LIVES, 'nyawa tidak melebihi maksimum');

  // Makanan ganda dengan durasi
  extraFoodChance = 1; // paksa makanan tambahan tiap langkah
  resetGame();
  setFood(99, 99);
  for (let i = 0; i < 8; i++) {
    step();
    assert.ok(foods.length >= 1 && foods.length <= MAX_FOODS, 'jumlah makanan 1..MAX_FOODS');
    const keys = new Set(foods.map(f => f.x + ',' + f.y));
    assert.strictEqual(keys.size, foods.length, 'tidak ada makanan di sel yang sama');
    assert.ok(foods.every(f => !snake.some(s => s.x === f.x && s.y === f.y)), 'makanan tidak di badan ular');
  }
  extraFoodChance = 0;

  // Makanan kedaluwarsa lalu diganti di tempat lain
  resetGame();
  foods = [{ x: 99, y: 99, life: 1, maxLife: 5 }];
  step();
  assert.strictEqual(foods.length, 1, 'selalu ada minimal 1 makanan');
  assert.notStrictEqual(foods[0].x, 99, 'makanan kedaluwarsa diganti yang baru');

  // Memakan satu dari beberapa makanan
  resetGame();
  foods = [
    { x: snake[0].x + 1, y: snake[0].y, life: 99, maxLife: 99 },
    { x: 99, y: 99, life: 99, maxLife: 99 },
  ];
  assert.strictEqual(step(), 'ate', 'makan salah satu makanan');
  assert.strictEqual(score, 1, 'skor +1');
  assert.strictEqual(foods.length, 1, 'makanan lain tetap ada');
  assert.strictEqual(foods[0].x, 99, 'yang tersisa adalah makanan lain');

  // Memakan makanan terakhir: langsung muncul yang baru
  resetGame();
  setFood(snake[0].x + 1, snake[0].y);
  step();
  assert.strictEqual(foods.length, 1, 'makanan baru muncul setelah yang terakhir dimakan');
  assert.ok(!snake.some(s => s.x === foods[0].x && s.y === foods[0].y), 'makanan baru tidak di badan ular');

  // Event suara
  resetGame();
  setFood(snake[0].x + 1, snake[0].y);
  step();
  assert.deepStrictEqual(lastEvents, ['fruit'], 'event makan buah');

  resetGame();
  setFood(99, 99);
  boot = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  step();
  assert.deepStrictEqual(lastEvents, ['boot', 'life'], 'event sepatu + nyawa berkurang');

  resetGame();
  setFood(99, 99);
  lives = 2;
  heart = { x: snake[0].x + 1, y: snake[0].y, life: 10 };
  step();
  assert.deepStrictEqual(lastEvents, ['heart'], 'event makan hati');

  resetGame();
  setFood(99, 99);
  step();
  assert.deepStrictEqual(lastEvents, [], 'tidak ada event saat jalan biasa');

  // Leaderboard
  let board = [];
  board = upsertScore(board, 'Budi', 0);
  assert.deepStrictEqual(board, [{ name: 'Budi', score: 0 }], 'nama baru langsung tampil dengan skor 0');
  board = upsertScore(board, 'Ani', 12);
  board = upsertScore(board, 'Citra', 7);
  assert.deepStrictEqual(board.map(e => e.name), ['Ani', 'Citra', 'Budi'], 'urut skor tertinggi');
  board = upsertScore(board, 'budi', 20); // nama sama (beda huruf besar), skor lebih tinggi
  assert.strictEqual(board.length, 3, 'nama sama tidak diduplikasi');
  assert.strictEqual(board[0].score, 20, 'skor terbaik diperbarui');
  board = upsertScore(board, 'Budi', 5); // skor lebih rendah tidak menimpa
  assert.strictEqual(board[0].score, 20, 'skor lebih rendah tidak menimpa');
  assert.strictEqual(rankOf(board, 'Citra'), 3, 'peringkat benar');

  // Tabrak badan sendiri
  resetGame();
  setFood(99, 99); // dummy di luar papan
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
  lives: document.getElementById('lives-display'),
  leaderboard: document.getElementById('leaderboard-list'),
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
const BOARD_KEY = 'boyoClassicLeaderboard';

// ---------- Leaderboard online (Supabase) ----------
// Isi dua nilai ini setelah membuat project Supabase (lihat panduan).
// Selama masih kosong, game memakai leaderboard lokal seperti sebelumnya.
const SUPABASE_URL = 'https://kpepurhqrnqpgjyujtnl.supabase.co';   // contoh: 'https://abcdxyzcompany.supabase.co'
const SUPABASE_KEY = 'sb_publishable_6lqcbPNPRIh4FtGLdS0h6g_uVkXJFIY';   // publishable key, contoh: 'sb_publishable_...'
const ONLINE = !!(SUPABASE_URL && SUPABASE_KEY);
const BOARD_FETCH_LIMIT = 50;   // jumlah baris yang diambil dari server
const REFRESH_MS = 15000;       // perbarui leaderboard tiap 15 detik

let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
ui.highscore.textContent = highScore;

let userName = localStorage.getItem(USER_KEY) || 'Player';
ui.playerName.textContent = userName;
ui.usernameInput.value = localStorage.getItem(USER_KEY) || '';

let loopStarted = false;
let bgCanvas = null;

// ---------- Suara (Web Audio, dibuat dari kode — tanpa file eksternal) ----------

const Sound = (function () {
  const MUTE_KEY = 'boyoClassicMuted';
  let ac = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let offset = 0;
  let btn = null;

  // Browser hanya mengizinkan audio setelah interaksi pengguna
  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC(); } catch (err) { return null; }
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  function tone(freq, start, dur, type, vol, freqEnd) {
    const t0 = ac.currentTime + offset + start;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  const SFX = {
    // makan buah: dua nada naik, ceria
    fruit() {
      tone(660, 0, 0.08, 'square', 0.10);
      tone(990, 0.07, 0.12, 'square', 0.10);
    },
    // makan sepatu: bunyi berat "buk"
    boot() {
      tone(220, 0, 0.20, 'sawtooth', 0.20, 70);
    },
    // nyawa berkurang: nada turun
    life() {
      tone(440, 0.12, 0.42, 'triangle', 0.20, 110);
    },
    // makan hati: arpeggio naik
    heart() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.16, 'triangle', 0.16));
    },
    // kalah: nada turun sedih
    gameover() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.22, 0.30, 'sawtooth', 0.13, f * 0.9));
      tone(98, 0.88, 0.60, 'sawtooth', 0.15, 60);
    },
    // menang: fanfare singkat
    win() {
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.18, 'square', 0.10));
    },
  };

  function play(name, delaySec) {
    if (muted || !SFX[name]) return;
    if (!ensure()) return;
    offset = delaySec || 0;
    try { SFX[name](); } catch (err) { /* abaikan error audio */ }
    offset = 0;
  }

  function refreshButton() {
    if (!btn) return;
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', muted ? 'Suara mati' : 'Suara hidup');
  }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (err) { /* abaikan */ }
    refreshButton();
    if (!muted) play('fruit');
  }

  // Tombol kecil di pojok kanan bawah (gaya inline agar tidak tertimpa gaya tombol global)
  function mountButton() {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Suara (tombol M)';
    btn.style.cssText =
      'position:fixed;right:14px;bottom:14px;z-index:1500;padding:6px 10px;' +
      'font-size:18px;letter-spacing:0;text-transform:none;line-height:1;' +
      'background:rgba(4,16,10,0.85);color:#d7ffe4;border:1px solid rgba(61,255,122,0.45);' +
      'border-radius:6px;box-shadow:none;cursor:pointer;';
    btn.addEventListener('click', () => {
      btn.blur(); // supaya Spasi/Enter tidak menekan tombol ini lagi
      toggleMute();
    });
    document.body.appendChild(btn);
    refreshButton();
  }

  return { play, unlock: ensure, toggleMute, mountButton };
})();

// ---------- Leaderboard (localStorage + tampilan) ----------

function loadBoard() {
  try {
    const raw = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(e => e && typeof e.name === 'string' && Number.isFinite(Number(e.score)))
      .map(e => ({ name: e.name.slice(0, NAME_MAX), score: Number(e.score) }));
  } catch (err) {
    return [];
  }
}

let board = sortBoard(loadBoard());

function saveBoard() {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(board));
  } catch (err) { /* penyimpanan penuh / diblokir: abaikan */ }
}

function makeRow(rank, name, sc, isMe) {
  const li = document.createElement('li');
  li.className = 'lb-row rank-' + rank;
  if (isMe) li.style.outline = '1px solid rgba(255, 211, 77, 0.65)';
  const r = document.createElement('span');
  r.className = 'lb-rank';
  r.textContent = rank;
  const n = document.createElement('span');
  n.className = 'lb-name';
  n.textContent = name;
  const s = document.createElement('span');
  s.className = 'lb-score';
  s.textContent = sc;
  li.append(r, n, s);
  return li;
}

function renderBoard() {
  if (!ui.leaderboard) return;
  ui.leaderboard.textContent = '';

  if (!board.length) {
    const li = document.createElement('li');
    li.className = 'lb-row';
    li.textContent = 'Belum ada pemain';
    ui.leaderboard.appendChild(li);
    return;
  }

  const meKey = userName.toLowerCase();
  const top = board.slice(0, LB_MAX);
  top.forEach((e, i) => {
    ui.leaderboard.appendChild(makeRow(i + 1, e.name, e.score, e.name.toLowerCase() === meKey));
  });

  // Pemain aktif di luar top: tetap tampilkan dengan peringkat aslinya
  const myRank = rankOf(board, userName);
  if (myRank > LB_MAX) {
    const me = board[myRank - 1];
    ui.leaderboard.appendChild(makeRow(myRank, me.name, me.score, true));
  }
}

// Catat skor pemain; simpan & gambar ulang hanya jika ada perubahan
function recordScore(name, sc) {
  const next = upsertScore(board, name, sc);
  if (JSON.stringify(next) === JSON.stringify(board)) return;
  board = next;
  saveBoard();
  renderBoard();
}

// ---------- Sinkronisasi leaderboard dengan server ----------

let registered = false;     // true setelah pemain mengisi nama
let refreshing = false;
let statusEl = null;

function setStatus(text, ok) {
  if (!ui.leaderboard) return;
  if (!statusEl) {
    statusEl = document.createElement('div');
    statusEl.style.cssText = 'margin-top:8px;font-size:10px;letter-spacing:1px;text-align:center;';
    ui.leaderboard.insertAdjacentElement('afterend', statusEl);
  }
  statusEl.textContent = text;
  statusEl.style.color = ok ? '#7fbf95' : '#ffb3bc';
}

function apiBase() {
  return SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1';
}

function supaHeaders(withJson) {
  // Kunci baru (sb_publishable_...) hanya dikirim lewat header apikey.
  const h = { apikey: SUPABASE_KEY };
  // Kunci anon lama berbentuk JWT (eyJ...) juga dikirim sebagai Bearer.
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SUPABASE_KEY;
  if (withJson) h['Content-Type'] = 'application/json';
  return h;
}

// Ambil leaderboard global. allowResync: kirim ulang skor lokal yang belum
// sampai ke server (mis. saat tadi sedang offline).
async function refreshBoard(allowResync) {
  if (!ONLINE || refreshing) return;
  refreshing = true;
  try {
    const url = apiBase() + '/scores?select=name,score&order=score.desc,name.asc&limit=' +
      BOARD_FETCH_LIMIT;
    const res = await fetch(url, { headers: supaHeaders(false) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error('format tidak dikenal');

    let next = sortBoard(rows
      .filter(e => e && typeof e.name === 'string' && Number.isFinite(Number(e.score)))
      .map(e => ({ name: e.name.slice(0, NAME_MAX), score: Number(e.score) })));

    // Skor pemain aktif yang belum terkirim tetap tampil
    if (registered) {
      const key = userName.toLowerCase();
      const mine = board.find(e => e.name.toLowerCase() === key);
      const remoteMine = next.find(e => e.name.toLowerCase() === key);
      if (mine) next = upsertScore(next, userName, mine.score);
      if (allowResync && state !== 'playing' && mine &&
          (!remoteMine || mine.score > remoteMine.score)) {
        submitRemote(userName, mine.score);
      }
    }

    board = next;
    saveBoard();
    renderBoard();
    setStatus('ONLINE · papan skor global', true);
  } catch (err) {
    setStatus('OFFLINE · memakai skor lokal', false);
  } finally {
    refreshing = false;
  }
}

// Kirim skor ke server (server hanya menyimpan skor terbaik per nama)
async function submitRemote(name, sc) {
  if (!ONLINE) return;
  try {
    const res = await fetch(apiBase() + '/rpc/submit_score', {
      method: 'POST',
      headers: supaHeaders(true),
      body: JSON.stringify({ p_name: name, p_score: sc }),
      keepalive: true,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    refreshBoard(false);
  } catch (err) {
    setStatus('OFFLINE · skor akan dikirim ulang nanti', false);
  }
}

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
  const raw = ui.usernameInput.value.trim().slice(0, NAME_MAX);
  userName = raw || 'Player';
  ui.usernameInput.value = userName;
  localStorage.setItem(USER_KEY, userName);
  ui.playerName.textContent = userName;
  hideModal(ui.usernameModal);

  // Nama langsung masuk leaderboard (skor terbaik lama dipertahankan, baru = 0)
  registered = true;
  recordScore(userName, 0);
  renderBoard();
  submitRemote(userName, 0);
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

// Bar durasi kecil di bawah makanan: hijau -> kuning -> merah
function drawFoodTimer(f, ratio) {
  const w = 14;
  const x = Math.round(f.x * CELL + CELL / 2 - w / 2);
  const y = Math.round(f.y * CELL + CELL / 2 + 8);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(x - 1, y - 1, w + 2, 4);
  ctx.fillStyle = ratio > 0.5 ? '#3dff7a' : ratio > 0.25 ? '#ffd34d' : '#ff2b45';
  ctx.fillRect(x, y, Math.max(1, Math.round(w * ratio)), 2);
}

function drawBoot(cx, cy) {
  drawSprite(BOOT_SPRITE, BOOT_PAL, cx, cy);
}

function drawHeart(cx, cy, now) {
  const wave = Math.sin(now / 1000 * 5);
  const glow = 0.5 + 0.5 * wave;
  const aura = ctx.createRadialGradient(cx, cy, 3, cx, cy, 15);
  aura.addColorStop(0, 'rgba(255, 90, 120, ' + (0.25 + glow * 0.3).toFixed(3) + ')');
  aura.addColorStop(1, 'rgba(255, 90, 120, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(cx - 16, cy - 16, 32, 32);
  drawSprite(HEART_SPRITE, HEART_PAL, cx, cy + Math.round(wave));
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

// Selisih antar sel dengan memperhitungkan wrap-around
// (1 langkah, bukan lompatan selebar papan)
function wrapDelta(d, size) {
  if (d > 1) return d - size;
  if (d < -1) return d + size;
  return d;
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
      drawCrocTail(cx, cy, {
        x: wrapDelta(seg.x - prev.x, COLS),
        y: wrapDelta(seg.y - prev.y, ROWS),
      });
    } else {
      const prev = snake[i - 1];
      drawCrocBody(cx, cy, {
        x: wrapDelta(prev.x - seg.x, COLS),
        y: wrapDelta(prev.y - seg.y, ROWS),
      });
    }
  }
}

// ---------- Render loop ----------

function blinkVisible(life, now) {
  return life > 10 || Math.floor(now / 150) % 2 === 0; // berkedip saat hampir hilang
}

function render() {
  if (bgCanvas) {
    ctx.drawImage(bgCanvas, 0, 0);
  } else {
    ctx.fillStyle = '#0a1f14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const now = performance.now();
  foods.forEach((f) => {
    const ratio = f.life / f.maxLife;
    if (ratio <= 0.25 && Math.floor(now / 150) % 2 !== 0) return; // berkedip saat hampir habis
    drawFruit(f.x, f.y, now);
    drawFoodTimer(f, ratio);
  });

  if (boot && blinkVisible(boot.life, now)) {
    drawBoot(boot.x * CELL + CELL / 2, boot.y * CELL + CELL / 2);
  }
  if (heart && blinkVisible(heart.life, now)) {
    drawHeart(heart.x * CELL + CELL / 2, heart.y * CELL + CELL / 2, now);
  }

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

function livesText() {
  return '❤️'.repeat(lives) + '🖤'.repeat(Math.max(0, MAX_LIVES - lives));
}

function updateHud() {
  ui.score.textContent = score;
  if (ui.lives) ui.lives.textContent = livesText();

  if (score > highScore) {
    highScore = score;
    localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    ui.highscore.textContent = highScore;
  }

  // Leaderboard ikut naik secara langsung saat skor bertambah
  recordScore(userName, score);
}

function gameOver(reason) {
  state = 'gameover';
  ui.finalScore.textContent = score;
  ui.gameoverReason.textContent = reason;
  ui.gameoverScore.textContent = score;
  submitRemote(userName, score);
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
  submitRemote(userName, score);
  showOverlay(null);
  hideModal(ui.usernameModal);
  hideModal(ui.gameoverModal);
  showModal(ui.congratsModal);
}

function tick() {
  const result = step();
  updateHud();

  // Suara: buah / sepatu / nyawa berkurang / hati.
  // Saat nyawa habis, suara "nyawa berkurang" diganti suara kalah.
  lastEvents.forEach((ev) => {
    if (result === 'dead' && ev === 'life') return;
    Sound.play(ev);
  });

  if (result === 'dead') {
    if (deathCause === 'full') {
      Sound.play('win', 0.2);
      winGame();
    } else if (deathCause === 'boot') {
      Sound.play('gameover', 0.2);
      gameOver('Nyawa habis karena sepatu!');
    } else {
      Sound.play('gameover');
      gameOver('Menggigit badan sendiri!');
    }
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
  w: DIRS.up, s: DIRS.down, a: DIRS.left, d: DIRS.right,   // WASD
};

document.addEventListener('pointerdown', () => Sound.unlock());

document.addEventListener('keydown', (e) => {
  Sound.unlock();
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return; // biarkan mengetik
  if (e.ctrlKey || e.metaKey || e.altKey) return;    // jangan ganggu pintasan browser (Ctrl+S, dll.)

  // Huruf dinormalkan ke huruf kecil supaya W/A/S/D dan Caps Lock tetap bekerja
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const isDir = Object.prototype.hasOwnProperty.call(KEY_DIRS, key);

  if (isDir || key === ' ') e.preventDefault(); // cegah scroll halaman

  if (isDir) {
    if (state === 'playing') setDirection(KEY_DIRS[key]);
    return;
  }
  if (key === 'm') { Sound.toggleMute(); return; }
  if (key === ' ') togglePause();
  if (key === 'Enter') {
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
renderBoard();
if (ONLINE) {
  refreshBoard(true);
  setInterval(() => { if (!document.hidden) refreshBoard(true); }, REFRESH_MS);
} else {
  setStatus('MODE LOKAL · belum terhubung ke server', false);
}
if (ui.lives) ui.lives.textContent = livesText();
state = 'login';
showOverlay(null);
showModal(ui.usernameModal);
ui.usernameInput.focus();
Sound.mountButton();
requestAnimationFrame(renderFrame);

} // end browser
