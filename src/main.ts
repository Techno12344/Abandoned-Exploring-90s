import { loadSave, writeSave, SaveState } from "./save.js";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

const hudLevel = document.getElementById("hud-level")!;
const hudMask = document.getElementById("hud-mask")!;
const hudStatus = document.getElementById("hud-status")!;
const statusBanner = document.getElementById("status-banner")!;

const COLS = 20;
const ROWS = 15;

let save: SaveState = loadSave();

// Offscreen canvas with white/light background stripped so only the stalker remains
const cutoutCanvas = document.createElement("canvas");
const cutoutCtx = cutoutCanvas.getContext("2d")!;
let stalkerCutoutReady = false;

const rawStalkerImg = new Image();
rawStalkerImg.onload = () => {
  cutoutCanvas.width = rawStalkerImg.width;
  cutoutCanvas.height = rawStalkerImg.height;
  cutoutCtx.clearRect(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  cutoutCtx.drawImage(rawStalkerImg, 0, 0);

  const imgData = cutoutCtx.getImageData(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const isNearWhite = r > 215 && g > 215 && b > 215;
    const isLightPaper = r > 185 && g > 180 && b > 170 && Math.abs(r - b) < 25;
    if (isNearWhite || isLightPaper) {
      data[i + 3] = 0;
    }
  }

  cutoutCtx.putImageData(imgData, 0, 0);
  stalkerCutoutReady = true;
};
// Match your exact file name and case in the repo (e.g. ./stalker.png or ./Stalker.png)
rawStalkerImg.src = "./stalker.png";

const player = {
  gx: 10,
  gy: 12,
  stepFrame: 0,
  hiding: false,
  masked: false,
};

// Atari / FNAF minigame style discrete tile stepper
const stalker = {
  gx: 2,
  gy: 2,
  active: false,
  stepTimer: 0,
  stepFrame: 0,
  chasing: false,
  stunTimer: 0,
};

let maskTickTimer = 0;
let warningTimer = 0;
let jumpscareTimer = 0;
let msgTimer = 0;

const hideSpots = [
  { x: 2, y: 2 },
  { x: 17, y: 2 },
  { x: 2, y: 12 },
  { x: 17, y: 12 },
];

function isWallTile(tx: number, ty: number): boolean {
  if (tx <= 0 || tx >= COLS - 1 || ty <= 0 || ty >= ROWS - 1) {
    if (ty === 0 && (tx === 9 || tx === 10)) return false;
    return true;
  }
  const pillars = [
    [6, 3], [7, 3], [6, 4], [7, 4],
    [12, 3], [13, 3], [12, 4], [13, 4],
    [6, 10], [7, 10], [6, 11], [7, 11],
    [12, 10], [13, 10], [12, 11], [13, 11],
    [3, 7], [4, 7], [15, 7], [16, 7],
  ];
  return pillars.some(([px, py]) => px === tx && py === ty);
}

function isExitTile(tx: number, ty: number): boolean {
  return ty === 0 && (tx === 9 || tx === 10);
}

function nearHideSpot(): boolean {
  return hideSpots.some((h) => Math.abs(h.x - player.gx) <= 1 && Math.abs(h.y - player.gy) <= 1);
}

function showMsg(text: string, time = 2.0) {
  statusBanner.textContent = text;
  msgTimer = time;
}

function updateHUD() {
  hudLevel.textContent = `LVL ${String(save.level).padStart(3, "0")}/100`;
  hudMask.textContent = `MASK:${save.maskTicks}/12`;
  hudStatus.textContent = player.masked
    ? "MASK ON"
    : player.hiding
      ? "HIDDEN"
      : stalker.chasing
        ? "STALKER!"
        : "CLEARED";
}

function spawnStalker() {
  stalker.gx = Math.random() < 0.5 ? 2 : 17;
  stalker.gy = 2;
  stalker.stepTimer = 0;
  stalker.stepFrame = 0;
  stalker.chasing = false;
  stalker.stunTimer = 0;
  stalker.active = true;
}

function resetPlayerToStart() {
  player.gx = 10;
  player.gy = 12;
  player.stepFrame = 0;
  player.hiding = false;
  player.masked = false;
}

function nextLevel() {
  if (save.level < 100) {
    save.level++;
    writeSave(save);
    resetPlayerToStart();
    spawnStalker();
    showMsg(`ENTERED LEVEL ${save.level}`, 2.5);
    updateHUD();
  } else {
    showMsg("ESCAPED 1994! (LVL 100)", 5);
  }
}

function movePlayer(dx: number, dy: number) {
  if (jumpscareTimer > 0) return;
  if (player.hiding) {
    showMsg("EXIT HIDE TO MOVE", 1);
    return;
  }
  const nx = player.gx + dx;
  const ny = player.gy + dy;
  if (!isWallTile(nx, ny)) {
    player.gx = nx;
    player.gy = ny;
    player.stepFrame = (player.stepFrame + 1) % 2;
    if (isExitTile(nx, ny)) {
      nextLevel();
    }
  }
}

document.getElementById("btn-up")?.addEventListener("click", () => movePlayer(0, -1));
document.getElementById("btn-down")?.addEventListener("click", () => movePlayer(0, 1));
document.getElementById("btn-left")?.addEventListener("click", () => movePlayer(-1, 0));
document.getElementById("btn-right")?.addEventListener("click", () => movePlayer(1, 0));

document.getElementById("btn-hide")?.addEventListener("click", () => {
  if (player.hiding) {
    player.hiding = false;
    showMsg("LEFT HIDING SPOT", 1.2);
  } else if (nearHideSpot()) {
    player.hiding = true;
    player.masked = false;
    stalker.chasing = false;
    showMsg("HIDDEN IN SHADOWS", 1.5);
  } else {
    showMsg("GO NEAR A HIDE SPOT", 1.8);
  }
  updateHUD();
});

document.getElementById("btn-mask")?.addEventListener("click", () => {
  if (save.maskTicks <= 0) {
    showMsg("MASK BATTERY EMPTY!", 1.8);
    player.masked = false;
  } else {
    player.masked = !player.masked;
    if (player.masked) {
      player.hiding = false;
      showMsg("MASK ON — STAY STILL", 1.6);
    } else {
      showMsg("MASK OFF", 1.2);
    }
  }
  updateHUD();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w") movePlayer(0, -1);
  if (e.key === "ArrowDown" || e.key === "s") movePlayer(0, 1);
  if (e.key === "ArrowLeft" || e.key === "a") movePlayer(-1, 0);
  if (e.key === "ArrowRight" || e.key === "d") movePlayer(1, 0);
});

window.addEventListener("visibilitychange", () => {
  if (document.hidden) writeSave(save);
});

function performAtariStalkerStep() {
  const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
  stalker.chasing = dist < 7 && !player.hiding;

  if (player.masked && dist <= 2) {
    stalker.stunTimer = 2.4;
    stalker.stepFrame = (stalker.stepFrame + 1) % 2;
    showMsg("STALKER FOOLED BY MASK!", 1.5);
    return;
  }

  let nextX = stalker.gx;
  let nextY = stalker.gy;

  if (stalker.chasing && !player.masked) {
    const dx = player.gx - stalker.gx;
    const dy = player.gy - stalker.gy;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const stepX = Math.sign(dx);
      if (stepX !== 0 && !isWallTile(stalker.gx + stepX, stalker.gy)) {
        nextX += stepX;
      } else if (Math.sign(dy) !== 0 && !isWallTile(stalker.gx, stalker.gy + Math.sign(dy))) {
        nextY += Math.sign(dy);
      }
    } else {
      const stepY = Math.sign(dy);
      if (stepY !== 0 && !isWallTile(stalker.gx, stalker.gy + stepY)) {
        nextY += stepY;
      } else if (Math.sign(dx) !== 0 && !isWallTile(stalker.gx + Math.sign(dx), stalker.gy)) {
        nextX += Math.sign(dx);
      }
    }
  } else {
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
    if (!isWallTile(stalker.gx + dx, stalker.gy + dy)) {
      nextX += dx;
      nextY += dy;
    }
  }

  stalker.gx = nextX;
  stalker.gy = nextY;
  stalker.stepFrame = (stalker.stepFrame + 1) % 2;

  if (stalker.gx === player.gx && stalker.gy === player.gy && !player.hiding && !player.masked) {
    jumpscareTimer = 1.15;
    showMsg("FOUND YOU", 1.15);
  }
}

function update(dt: number) {
  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) statusBanner.textContent = "";
  }

  if (jumpscareTimer > 0) {
    jumpscareTimer -= dt;
    if (jumpscareTimer <= 0) {
      resetPlayerToStart();
      spawnStalker();
      showMsg(`CAUGHT! RETRY LEVEL ${save.level}`, 2.5);
      updateHUD();
    }
    return;
  }

  if (player.masked) {
    maskTickTimer += dt;
    if (maskTickTimer >= 25) {
      maskTickTimer = 0;
      save.maskTicks = Math.max(0, save.maskTicks - 1);
      writeSave(save);
      if (save.maskTicks === 0) {
        player.masked = false;
        showMsg("MASK DIED!", 2);
      }
      updateHUD();
    }
  }

  if (stalker.active) {
    const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
    if (dist < 4 && !player.hiding && !player.masked) {
      warningTimer += dt;
      if (warningTimer > 0.75) {
        warningTimer = 0;
        showMsg("...HEAVY BREATHING IN THE DARK...", 0.7);
      }
    }

    if (stalker.stunTimer > 0) {
      stalker.stunTimer -= dt;
    } else {
      const interval = stalker.chasing
        ? Math.max(0.24, 0.52 - save.level * 0.0025)
        : Math.max(0.45, 0.95 - save.level * 0.004);
      stalker.stepTimer += dt;
      if (stalker.stepTimer >= interval) {
        stalker.stepTimer = 0;
        performAtariStalkerStep();
      }
    }
  }
}

// 2D Atari minigame view — no flashlight, transparent white background behind stalker
function drawAtari2DScene() {
  const w = canvas.width;  // 320
  const h = canvas.height; // 240
  const tileW = w / COLS;
  const tileH = h / ROWS;

  ctx.fillStyle = "#090a10";
  ctx.fillRect(0, 0, w, h);

  // Retro 2D grid tiles
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = Math.floor(x * tileW);
      const py = Math.floor(y * tileH);
      const pw = Math.ceil(tileW);
      const ph = Math.ceil(tileH);

      if (isExitTile(x, y)) {
        ctx.fillStyle = "#16a34a";
      } else if (isWallTile(x, y)) {
        ctx.fillStyle = "#1d2233";
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#0d1018" : "#0a0c12";
      }
      ctx.fillRect(px, py, pw, ph);
    }
  }

  // Hiding spots
  hideSpots.forEach((spot) => {
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(
      Math.floor(spot.x * tileW + 3),
      Math.floor(spot.y * tileH + 3),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  });

  // Cutout stalker sprite (no white box behind it, snapped 2-frame Atari step)
  if (stalker.active && stalkerCutoutReady) {
    const snapX = stalker.stepFrame === 0 ? -2 : 2;
    const snapY = stalker.stepFrame === 0 ? -2 : 2;
    const spriteH = Math.ceil(tileH * 2.1);
    const spriteW = Math.ceil(spriteH * 0.78);
    const sx = Math.floor(stalker.gx * tileW + tileW / 2 - spriteW / 2 + snapX);
    const sy = Math.floor(stalker.gy * tileH + tileH - spriteH + snapY);

    ctx.drawImage(cutoutCanvas, sx, sy, spriteW, spriteH);
  }

  // Atari player marker with snapped step hop
  if (!player.hiding) {
    const hop = player.stepFrame === 0 ? 0 : -1;
    ctx.fillStyle = player.masked ? "#6b7280" : "#e5e7eb";
    ctx.fillRect(
      Math.floor(player.gx * tileW + 3),
      Math.floor(player.gy * tileH + 3 + hop),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  }

  // Jumpscare using cutout stalker without white box
  if (jumpscareTimer > 0 && stalkerCutoutReady) {
    ctx.fillStyle = "#140505";
    ctx.fillRect(0, 0, w, h);
    const jx = stalker.stepFrame === 0 ? -6 : 6;
    ctx.drawImage(cutoutCanvas, 65 + jx, 5, 190, 230);
  }
}

spawnStalker();
updateHUD();
showMsg(`ENTERED LEVEL ${save.level}`, 2);

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(dt);
  drawAtari2DScene();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);import { loadSave, writeSave, SaveState } from "./save.js";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

const hudLevel = document.getElementById("hud-level")!;
const hudMask = document.getElementById("hud-mask")!;
const hudStatus = document.getElementById("hud-status")!;
const statusBanner = document.getElementById("status-banner")!;

const COLS = 20;
const ROWS = 15;

let save: SaveState = loadSave();

// Offscreen canvas with white/light background stripped so only the stalker remains
const cutoutCanvas = document.createElement("canvas");
const cutoutCtx = cutoutCanvas.getContext("2d")!;
let stalkerCutoutReady = false;

const rawStalkerImg = new Image();
rawStalkerImg.onload = () => {
  cutoutCanvas.width = rawStalkerImg.width;
  cutoutCanvas.height = rawStalkerImg.height;
  cutoutCtx.clearRect(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  cutoutCtx.drawImage(rawStalkerImg, 0, 0);

  const imgData = cutoutCtx.getImageData(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const isNearWhite = r > 215 && g > 215 && b > 215;
    const isLightPaper = r > 185 && g > 180 && b > 170 && Math.abs(r - b) < 25;
    if (isNearWhite || isLightPaper) {
      data[i + 3] = 0;
    }
  }

  cutoutCtx.putImageData(imgData, 0, 0);
  stalkerCutoutReady = true;
};
// Match your exact file name and case in the repo (e.g. ./stalker.png or ./Stalker.png)
rawStalkerImg.src = "./stalker.png";

const player = {
  gx: 10,
  gy: 12,
  stepFrame: 0,
  hiding: false,
  masked: false,
};

// Atari / FNAF minigame style discrete tile stepper
const stalker = {
  gx: 2,
  gy: 2,
  active: false,
  stepTimer: 0,
  stepFrame: 0,
  chasing: false,
  stunTimer: 0,
};

let maskTickTimer = 0;
let warningTimer = 0;
let jumpscareTimer = 0;
let msgTimer = 0;

const hideSpots = [
  { x: 2, y: 2 },
  { x: 17, y: 2 },
  { x: 2, y: 12 },
  { x: 17, y: 12 },
];

function isWallTile(tx: number, ty: number): boolean {
  if (tx <= 0 || tx >= COLS - 1 || ty <= 0 || ty >= ROWS - 1) {
    if (ty === 0 && (tx === 9 || tx === 10)) return false;
    return true;
  }
  const pillars = [
    [6, 3], [7, 3], [6, 4], [7, 4],
    [12, 3], [13, 3], [12, 4], [13, 4],
    [6, 10], [7, 10], [6, 11], [7, 11],
    [12, 10], [13, 10], [12, 11], [13, 11],
    [3, 7], [4, 7], [15, 7], [16, 7],
  ];
  return pillars.some(([px, py]) => px === tx && py === ty);
}

function isExitTile(tx: number, ty: number): boolean {
  return ty === 0 && (tx === 9 || tx === 10);
}

function nearHideSpot(): boolean {
  return hideSpots.some((h) => Math.abs(h.x - player.gx) <= 1 && Math.abs(h.y - player.gy) <= 1);
}

function showMsg(text: string, time = 2.0) {
  statusBanner.textContent = text;
  msgTimer = time;
}

function updateHUD() {
  hudLevel.textContent = `LVL ${String(save.level).padStart(3, "0")}/100`;
  hudMask.textContent = `MASK:${save.maskTicks}/12`;
  hudStatus.textContent = player.masked
    ? "MASK ON"
    : player.hiding
      ? "HIDDEN"
      : stalker.chasing
        ? "STALKER!"
        : "CLEARED";
}

function spawnStalker() {
  stalker.gx = Math.random() < 0.5 ? 2 : 17;
  stalker.gy = 2;
  stalker.stepTimer = 0;
  stalker.stepFrame = 0;
  stalker.chasing = false;
  stalker.stunTimer = 0;
  stalker.active = true;
}

function resetPlayerToStart() {
  player.gx = 10;
  player.gy = 12;
  player.stepFrame = 0;
  player.hiding = false;
  player.masked = false;
}

function nextLevel() {
  if (save.level < 100) {
    save.level++;
    writeSave(save);
    resetPlayerToStart();
    spawnStalker();
    showMsg(`ENTERED LEVEL ${save.level}`, 2.5);
    updateHUD();
  } else {
    showMsg("ESCAPED 1994! (LVL 100)", 5);
  }
}

function movePlayer(dx: number, dy: number) {
  if (jumpscareTimer > 0) return;
  if (player.hiding) {
    showMsg("EXIT HIDE TO MOVE", 1);
    return;
  }
  const nx = player.gx + dx;
  const ny = player.gy + dy;
  if (!isWallTile(nx, ny)) {
    player.gx = nx;
    player.gy = ny;
    player.stepFrame = (player.stepFrame + 1) % 2;
    if (isExitTile(nx, ny)) {
      nextLevel();
    }
  }
}

document.getElementById("btn-up")?.addEventListener("click", () => movePlayer(0, -1));
document.getElementById("btn-down")?.addEventListener("click", () => movePlayer(0, 1));
document.getElementById("btn-left")?.addEventListener("click", () => movePlayer(-1, 0));
document.getElementById("btn-right")?.addEventListener("click", () => movePlayer(1, 0));

document.getElementById("btn-hide")?.addEventListener("click", () => {
  if (player.hiding) {
    player.hiding = false;
    showMsg("LEFT HIDING SPOT", 1.2);
  } else if (nearHideSpot()) {
    player.hiding = true;
    player.masked = false;
    stalker.chasing = false;
    showMsg("HIDDEN IN SHADOWS", 1.5);
  } else {
    showMsg("GO NEAR A HIDE SPOT", 1.8);
  }
  updateHUD();
});

document.getElementById("btn-mask")?.addEventListener("click", () => {
  if (save.maskTicks <= 0) {
    showMsg("MASK BATTERY EMPTY!", 1.8);
    player.masked = false;
  } else {
    player.masked = !player.masked;
    if (player.masked) {
      player.hiding = false;
      showMsg("MASK ON — STAY STILL", 1.6);
    } else {
      showMsg("MASK OFF", 1.2);
    }
  }
  updateHUD();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w") movePlayer(0, -1);
  if (e.key === "ArrowDown" || e.key === "s") movePlayer(0, 1);
  if (e.key === "ArrowLeft" || e.key === "a") movePlayer(-1, 0);
  if (e.key === "ArrowRight" || e.key === "d") movePlayer(1, 0);
});

window.addEventListener("visibilitychange", () => {
  if (document.hidden) writeSave(save);
});

function performAtariStalkerStep() {
  const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
  stalker.chasing = dist < 7 && !player.hiding;

  if (player.masked && dist <= 2) {
    stalker.stunTimer = 2.4;
    stalker.stepFrame = (stalker.stepFrame + 1) % 2;
    showMsg("STALKER FOOLED BY MASK!", 1.5);
    return;
  }

  let nextX = stalker.gx;
  let nextY = stalker.gy;

  if (stalker.chasing && !player.masked) {
    const dx = player.gx - stalker.gx;
    const dy = player.gy - stalker.gy;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const stepX = Math.sign(dx);
      if (stepX !== 0 && !isWallTile(stalker.gx + stepX, stalker.gy)) {
        nextX += stepX;
      } else if (Math.sign(dy) !== 0 && !isWallTile(stalker.gx, stalker.gy + Math.sign(dy))) {
        nextY += Math.sign(dy);
      }
    } else {
      const stepY = Math.sign(dy);
      if (stepY !== 0 && !isWallTile(stalker.gx, stalker.gy + stepY)) {
        nextY += stepY;
      } else if (Math.sign(dx) !== 0 && !isWallTile(stalker.gx + Math.sign(dx), stalker.gy)) {
        nextX += Math.sign(dx);
      }
    }
  } else {
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
    if (!isWallTile(stalker.gx + dx, stalker.gy + dy)) {
      nextX += dx;
      nextY += dy;
    }
  }

  stalker.gx = nextX;
  stalker.gy = nextY;
  stalker.stepFrame = (stalker.stepFrame + 1) % 2;

  if (stalker.gx === player.gx && stalker.gy === player.gy && !player.hiding && !player.masked) {
    jumpscareTimer = 1.15;
    showMsg("FOUND YOU", 1.15);
  }
}

function update(dt: number) {
  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) statusBanner.textContent = "";
  }

  if (jumpscareTimer > 0) {
    jumpscareTimer -= dt;
    if (jumpscareTimer <= 0) {
      resetPlayerToStart();
      spawnStalker();
      showMsg(`CAUGHT! RETRY LEVEL ${save.level}`, 2.5);
      updateHUD();
    }
    return;
  }

  if (player.masked) {
    maskTickTimer += dt;
    if (maskTickTimer >= 25) {
      maskTickTimer = 0;
      save.maskTicks = Math.max(0, save.maskTicks - 1);
      writeSave(save);
      if (save.maskTicks === 0) {
        player.masked = false;
        showMsg("MASK DIED!", 2);
      }
      updateHUD();
    }
  }

  if (stalker.active) {
    const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
    if (dist < 4 && !player.hiding && !player.masked) {
      warningTimer += dt;
      if (warningTimer > 0.75) {
        warningTimer = 0;
        showMsg("...HEAVY BREATHING IN THE DARK...", 0.7);
      }
    }

    if (stalker.stunTimer > 0) {
      stalker.stunTimer -= dt;
    } else {
      const interval = stalker.chasing
        ? Math.max(0.24, 0.52 - save.level * 0.0025)
        : Math.max(0.45, 0.95 - save.level * 0.004);
      stalker.stepTimer += dt;
      if (stalker.stepTimer >= interval) {
        stalker.stepTimer = 0;
        performAtariStalkerStep();
      }
    }
  }
}

// 2D Atari minigame view — no flashlight, transparent white background behind stalker
function drawAtari2DScene() {
  const w = canvas.width;  // 320
  const h = canvas.height; // 240
  const tileW = w / COLS;
  const tileH = h / ROWS;

  ctx.fillStyle = "#090a10";
  ctx.fillRect(0, 0, w, h);

  // Retro 2D grid tiles
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = Math.floor(x * tileW);
      const py = Math.floor(y * tileH);
      const pw = Math.ceil(tileW);
      const ph = Math.ceil(tileH);

      if (isExitTile(x, y)) {
        ctx.fillStyle = "#16a34a";
      } else if (isWallTile(x, y)) {
        ctx.fillStyle = "#1d2233";
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#0d1018" : "#0a0c12";
      }
      ctx.fillRect(px, py, pw, ph);
    }
  }

  // Hiding spots
  hideSpots.forEach((spot) => {
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(
      Math.floor(spot.x * tileW + 3),
      Math.floor(spot.y * tileH + 3),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  });

  // Cutout stalker sprite (no white box behind it, snapped 2-frame Atari step)
  if (stalker.active && stalkerCutoutReady) {
    const snapX = stalker.stepFrame === 0 ? -2 : 2;
    const snapY = stalker.stepFrame === 0 ? -2 : 2;
    const spriteH = Math.ceil(tileH * 2.1);
    const spriteW = Math.ceil(spriteH * 0.78);
    const sx = Math.floor(stalker.gx * tileW + tileW / 2 - spriteW / 2 + snapX);
    const sy = Math.floor(stalker.gy * tileH + tileH - spriteH + snapY);

    ctx.drawImage(cutoutCanvas, sx, sy, spriteW, spriteH);
  }

  // Atari player marker with snapped step hop
  if (!player.hiding) {
    const hop = player.stepFrame === 0 ? 0 : -1;
  import { loadSave, writeSave, SaveState } from "./save.js";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

const hudLevel = document.getElementById("hud-level")!;
const hudMask = document.getElementById("hud-mask")!;
const hudStatus = document.getElementById("hud-status")!;
const statusBanner = document.getElementById("status-banner")!;

const COLS = 20;
const ROWS = 15;

let save: SaveState = loadSave();

// Offscreen canvas with white/light background stripped so only the stalker remains
const cutoutCanvas = document.createElement("canvas");
const cutoutCtx = cutoutCanvas.getContext("2d")!;
let stalkerCutoutReady = false;

const rawStalkerImg = new Image();
rawStalkerImg.onload = () => {
  cutoutCanvas.width = rawStalkerImg.width;
  cutoutCanvas.height = rawStalkerImg.height;
  cutoutCtx.clearRect(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  cutoutCtx.drawImage(rawStalkerImg, 0, 0);

  const imgData = cutoutCtx.getImageData(0, 0, cutoutCanvas.width, cutoutCanvas.height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const isNearWhite = r > 215 && g > 215 && b > 215;
    const isLightPaper = r > 185 && g > 180 && b > 170 && Math.abs(r - b) < 25;
    if (isNearWhite || isLightPaper) {
      data[i + 3] = 0;
    }
  }

  cutoutCtx.putImageData(imgData, 0, 0);
  stalkerCutoutReady = true;
};
// Match your exact file name and case in the repo (e.g. ./stalker.png or ./Stalker.png)
rawStalkerImg.src = "./stalker.png";

const player = {
  gx: 10,
  gy: 12,
  stepFrame: 0,
  hiding: false,
  masked: false,
};

// Atari / FNAF minigame style discrete tile stepper
const stalker = {
  gx: 2,
  gy: 2,
  active: false,
  stepTimer: 0,
  stepFrame: 0,
  chasing: false,
  stunTimer: 0,
};

let maskTickTimer = 0;
let warningTimer = 0;
let jumpscareTimer = 0;
let msgTimer = 0;

const hideSpots = [
  { x: 2, y: 2 },
  { x: 17, y: 2 },
  { x: 2, y: 12 },
  { x: 17, y: 12 },
];

function isWallTile(tx: number, ty: number): boolean {
  if (tx <= 0 || tx >= COLS - 1 || ty <= 0 || ty >= ROWS - 1) {
    if (ty === 0 && (tx === 9 || tx === 10)) return false;
    return true;
  }
  const pillars = [
    [6, 3], [7, 3], [6, 4], [7, 4],
    [12, 3], [13, 3], [12, 4], [13, 4],
    [6, 10], [7, 10], [6, 11], [7, 11],
    [12, 10], [13, 10], [12, 11], [13, 11],
    [3, 7], [4, 7], [15, 7], [16, 7],
  ];
  return pillars.some(([px, py]) => px === tx && py === ty);
}

function isExitTile(tx: number, ty: number): boolean {
  return ty === 0 && (tx === 9 || tx === 10);
}

function nearHideSpot(): boolean {
  return hideSpots.some((h) => Math.abs(h.x - player.gx) <= 1 && Math.abs(h.y - player.gy) <= 1);
}

function showMsg(text: string, time = 2.0) {
  statusBanner.textContent = text;
  msgTimer = time;
}

function updateHUD() {
  hudLevel.textContent = `LVL ${String(save.level).padStart(3, "0")}/100`;
  hudMask.textContent = `MASK:${save.maskTicks}/12`;
  hudStatus.textContent = player.masked
    ? "MASK ON"
    : player.hiding
      ? "HIDDEN"
      : stalker.chasing
        ? "STALKER!"
        : "CLEARED";
}

function spawnStalker() {
  stalker.gx = Math.random() < 0.5 ? 2 : 17;
  stalker.gy = 2;
  stalker.stepTimer = 0;
  stalker.stepFrame = 0;
  stalker.chasing = false;
  stalker.stunTimer = 0;
  stalker.active = true;
}

function resetPlayerToStart() {
  player.gx = 10;
  player.gy = 12;
  player.stepFrame = 0;
  player.hiding = false;
  player.masked = false;
}

function nextLevel() {
  if (save.level < 100) {
    save.level++;
    writeSave(save);
    resetPlayerToStart();
    spawnStalker();
    showMsg(`ENTERED LEVEL ${save.level}`, 2.5);
    updateHUD();
  } else {
    showMsg("ESCAPED 1994! (LVL 100)", 5);
  }
}

function movePlayer(dx: number, dy: number) {
  if (jumpscareTimer > 0) return;
  if (player.hiding) {
    showMsg("EXIT HIDE TO MOVE", 1);
    return;
  }
  const nx = player.gx + dx;
  const ny = player.gy + dy;
  if (!isWallTile(nx, ny)) {
    player.gx = nx;
    player.gy = ny;
    player.stepFrame = (player.stepFrame + 1) % 2;
    if (isExitTile(nx, ny)) {
      nextLevel();
    }
  }
}

document.getElementById("btn-up")?.addEventListener("click", () => movePlayer(0, -1));
document.getElementById("btn-down")?.addEventListener("click", () => movePlayer(0, 1));
document.getElementById("btn-left")?.addEventListener("click", () => movePlayer(-1, 0));
document.getElementById("btn-right")?.addEventListener("click", () => movePlayer(1, 0));

document.getElementById("btn-hide")?.addEventListener("click", () => {
  if (player.hiding) {
    player.hiding = false;
    showMsg("LEFT HIDING SPOT", 1.2);
  } else if (nearHideSpot()) {
    player.hiding = true;
    player.masked = false;
    stalker.chasing = false;
    showMsg("HIDDEN IN SHADOWS", 1.5);
  } else {
    showMsg("GO NEAR A HIDE SPOT", 1.8);
  }
  updateHUD();
});

document.getElementById("btn-mask")?.addEventListener("click", () => {
  if (save.maskTicks <= 0) {
    showMsg("MASK BATTERY EMPTY!", 1.8);
    player.masked = false;
  } else {
    player.masked = !player.masked;
    if (player.masked) {
      player.hiding = false;
      showMsg("MASK ON — STAY STILL", 1.6);
    } else {
      showMsg("MASK OFF", 1.2);
    }
  }
  updateHUD();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w") movePlayer(0, -1);
  if (e.key === "ArrowDown" || e.key === "s") movePlayer(0, 1);
  if (e.key === "ArrowLeft" || e.key === "a") movePlayer(-1, 0);
  if (e.key === "ArrowRight" || e.key === "d") movePlayer(1, 0);
});

window.addEventListener("visibilitychange", () => {
  if (document.hidden) writeSave(save);
});

function performAtariStalkerStep() {
  const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
  stalker.chasing = dist < 7 && !player.hiding;

  if (player.masked && dist <= 2) {
    stalker.stunTimer = 2.4;
    stalker.stepFrame = (stalker.stepFrame + 1) % 2;
    showMsg("STALKER FOOLED BY MASK!", 1.5);
    return;
  }

  let nextX = stalker.gx;
  let nextY = stalker.gy;

  if (stalker.chasing && !player.masked) {
    const dx = player.gx - stalker.gx;
    const dy = player.gy - stalker.gy;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const stepX = Math.sign(dx);
      if (stepX !== 0 && !isWallTile(stalker.gx + stepX, stalker.gy)) {
        nextX += stepX;
      } else if (Math.sign(dy) !== 0 && !isWallTile(stalker.gx, stalker.gy + Math.sign(dy))) {
        nextY += Math.sign(dy);
      }
    } else {
      const stepY = Math.sign(dy);
      if (stepY !== 0 && !isWallTile(stalker.gx, stalker.gy + stepY)) {
        nextY += stepY;
      } else if (Math.sign(dx) !== 0 && !isWallTile(stalker.gx + Math.sign(dx), stalker.gy)) {
        nextX += Math.sign(dx);
      }
    }
  } else {
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
    if (!isWallTile(stalker.gx + dx, stalker.gy + dy)) {
      nextX += dx;
      nextY += dy;
    }
  }

  stalker.gx = nextX;
  stalker.gy = nextY;
  stalker.stepFrame = (stalker.stepFrame + 1) % 2;

  if (stalker.gx === player.gx && stalker.gy === player.gy && !player.hiding && !player.masked) {
    jumpscareTimer = 1.15;
    showMsg("FOUND YOU", 1.15);
  }
}

function update(dt: number) {
  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) statusBanner.textContent = "";
  }

  if (jumpscareTimer > 0) {
    jumpscareTimer -= dt;
    if (jumpscareTimer <= 0) {
      resetPlayerToStart();
      spawnStalker();
      showMsg(`CAUGHT! RETRY LEVEL ${save.level}`, 2.5);
      updateHUD();
    }
    return;
  }

  if (player.masked) {
    maskTickTimer += dt;
    if (maskTickTimer >= 25) {
      maskTickTimer = 0;
      save.maskTicks = Math.max(0, save.maskTicks - 1);
      writeSave(save);
      if (save.maskTicks === 0) {
        player.masked = false;
        showMsg("MASK DIED!", 2);
      }
      updateHUD();
    }
  }

  if (stalker.active) {
    const dist = Math.hypot(stalker.gx - player.gx, stalker.gy - player.gy);
    if (dist < 4 && !player.hiding && !player.masked) {
      warningTimer += dt;
      if (warningTimer > 0.75) {
        warningTimer = 0;
        showMsg("...HEAVY BREATHING IN THE DARK...", 0.7);
      }
    }

    if (stalker.stunTimer > 0) {
      stalker.stunTimer -= dt;
    } else {
      const interval = stalker.chasing
        ? Math.max(0.24, 0.52 - save.level * 0.0025)
        : Math.max(0.45, 0.95 - save.level * 0.004);
      stalker.stepTimer += dt;
      if (stalker.stepTimer >= interval) {
        stalker.stepTimer = 0;
        performAtariStalkerStep();
      }
    }
  }
}

// 2D Atari minigame view — no flashlight, transparent white background behind stalker
function drawAtari2DScene() {
  const w = canvas.width;  // 320
  const h = canvas.height; // 240
  const tileW = w / COLS;
  const tileH = h / ROWS;

  ctx.fillStyle = "#090a10";
  ctx.fillRect(0, 0, w, h);

  // Retro 2D grid tiles
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = Math.floor(x * tileW);
      const py = Math.floor(y * tileH);
      const pw = Math.ceil(tileW);
      const ph = Math.ceil(tileH);

      if (isExitTile(x, y)) {
        ctx.fillStyle = "#16a34a";
      } else if (isWallTile(x, y)) {
        ctx.fillStyle = "#1d2233";
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#0d1018" : "#0a0c12";
      }
      ctx.fillRect(px, py, pw, ph);
    }
  }

  // Hiding spots
  hideSpots.forEach((spot) => {
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(
      Math.floor(spot.x * tileW + 3),
      Math.floor(spot.y * tileH + 3),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  });

  // Cutout stalker sprite (no white box behind it, snapped 2-frame Atari step)
  if (stalker.active && stalkerCutoutReady) {
    const snapX = stalker.stepFrame === 0 ? -2 : 2;
    const snapY = stalker.stepFrame === 0 ? -2 : 2;
    const spriteH = Math.ceil(tileH * 2.1);
    const spriteW = Math.ceil(spriteH * 0.78);
    const sx = Math.floor(stalker.gx * tileW + tileW / 2 - spriteW / 2 + snapX);
    const sy = Math.floor(stalker.gy * tileH + tileH - spriteH + snapY);

    ctx.drawImage(cutoutCanvas, sx, sy, spriteW, spriteH);
  }

  // Atari player marker with snapped step hop
  if (!player.hiding) {
    const hop = player.stepFrame === 0 ? 0 : -1;
    ctx.fillStyle = player.masked ? "#6b7280" : "#e5e7eb";
    ctx.fillRect(
      Math.floor(player.gx * tileW + 3),
      Math.floor(player.gy * tileH + 3 + hop),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  }

  // Jumpscare using cutout stalker without white box
  if (jumpscareTimer > 0 && stalkerCutoutReady) {
    ctx.fillStyle = "#140505";
    ctx.fillRect(0, 0, w, h);
    const jx = stalker.stepFrame === 0 ? -6 : 6;
    ctx.drawImage(cutoutCanvas, 65 + jx, 5, 190, 230);
  }
}

spawnStalker();
updateHUD();
showMsg(`ENTERED LEVEL ${save.level}`, 2);

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(dt);
  drawAtari2DScene();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);  ctx.fillStyle = player.masked ? "#6b7280" : "#e5e7eb";
    ctx.fillRect(
      Math.floor(player.gx * tileW + 3),
      Math.floor(player.gy * tileH + 3 + hop),
      Math.ceil(tileW - 6),
      Math.ceil(tileH - 6)
    );
  }

  // Jumpscare using cutout stalker without white box
  if (jumpscareTimer > 0 && stalkerCutoutReady) {
    ctx.fillStyle = "#140505";
    ctx.fillRect(0, 0, w, h);
    const jx = stalker.stepFrame === 0 ? -6 : 6;
    ctx.drawImage(cutoutCanvas, 65 + jx, 5, 190, 230);
  }
}

spawnStalker();
updateHUD();
showMsg(`ENTERED LEVEL ${save.level}`, 2);

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(dt);
  drawAtari2DScene();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
