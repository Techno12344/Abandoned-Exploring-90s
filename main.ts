import { loadSave, writeSave, SaveState } from "./save.js";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
ctx.imageSmoothingEnabled = false;

const hudLevel = document.getElementById("hud-level")!;
const hudSave = document.getElementById("hud-save")!;
const banner = document.getElementById("banner")!;
const hideBtn = document.getElementById("btn-hide")!;
const maskBtn = document.getElementById("btn-mask")!;

const TILE = 16;
const COLS = 20; // 320 / 16
const ROWS = 15; // 240 / 16

// 0 = floor, 1 = wall, 2 = exit door, 3 = hiding spot
const roomGrid: number[][] = [
  [1,1,1,1,1,1,1,1,1,2,2,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,3,0,0,0,1,1,0,0,0,0,1,1,0,0,0,3,0,1],
  [1,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,1,1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,1],
  [1,0,3,0,0,0,1,1,0,0,0,0,1,1,0,0,0,3,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
];

const save: SaveState = loadSave();
let px = 9.5 * TILE;
let py = 12 * TILE;
let isHiding = false;
let isMasked = false;
const held = new Set<string>();

function syncHud(tag = "SAVED"): void {
  hudLevel.textContent = `LVL ${String(save.level).padStart(3, "0")}/100`;
  const notches = Math.max(0, 12 - Math.floor(save.maskSecondsUsed / 25));
  hudSave.textContent = `${tag} • MASK:${notches}/12`;
}

function persistNow(tag = "SAVED"): void {
  writeSave(save);
  syncHud(tag);
}

// Auto-save when switching tabs, locking screen, or leaving page
document.addEventListener("visibilitychange", () => {
  if (document.hidden) persistNow("AUTO-SAVED");
});
window.addEventListener("pagehide", () => persistNow("AUTO-SAVED"));

document.querySelectorAll("[data-dir]").forEach(btn => {
  const dir = btn.getAttribute("data-dir")!;
  const down = (e: Event) => { e.preventDefault(); held.add(dir); };
  const up = () => held.delete(dir);
  btn.addEventListener("pointerdown", down);
  btn.addEventListener("pointerup", up);
  btn.addEventListener("pointercancel", up);
  btn.addEventListener("pointerleave", up);
});

hideBtn.addEventListener("click", () => {
  isHiding = !isHiding;
  hideBtn.classList.toggle("active", isHiding);
  banner.textContent = isHiding ? "HIDDEN IN SHADOWS" : "EXPOSED — STAY ALERT";
});

maskBtn.addEventListener("click", () => {
  if (!isMasked && save.maskSecondsUsed >= 300) {
    banner.textContent = "MASK BATTERY DEPLETED (5:00 MAX)";
    return;
  }
  isMasked = !isMasked;
  maskBtn.classList.toggle("active", isMasked);
  banner.textContent = isMasked ? "STALKER MASK ON (DRAINS EVERY 25s)" : "MASK REMOVED";
});

function canWalk(nx: number, ny: number): boolean {
  const r = 5;
  const corners = [
    [nx - r, ny - r], [nx + r, ny - r],
    [nx - r, ny + r], [nx + r, ny + r]
  ];
  for (const [cx, cy] of corners) {
    const col = Math.floor(cx / TILE);
    const row = Math.floor(cy / TILE);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return false;
    if (roomGrid[row][col] === 1) return false;
  }
  return true;
}

function checkExit(): void {
  const col = Math.floor(px / TILE);
  const row = Math.floor(py / TILE);
  if (roomGrid[row]?.[col] === 2) {
    if (save.level < 100) {
      save.level += 1;
      persistNow("CLEARED");
      px = 9.5 * TILE;
      py = 12 * TILE;
      const note = [9, 90, 100].includes(save.level) ? ` — MILESTONE ${save.level}!` : "";
      banner.textContent = `ENTERED LEVEL ${save.level}${note}`;
    } else {
      banner.textContent = "ALL 100 TAPES CLEARED!";
    }
  }
}

let lastTime = performance.now();
let maskAccum = 0;

function tick(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (!isHiding) {
    const speed = 72 * dt;
    let dx = 0, dy = 0;
    if (held.has("left")) dx -= speed;
    if (held.has("right")) dx += speed;
    if (held.has("up")) dy -= speed;
    if (held.has("down")) dy += speed;

    if (dx !== 0 && canWalk(px + dx, py)) px += dx;
    if (dy !== 0 && canWalk(px, py + dy)) py += dy;
    checkExit();
  }

  if (isMasked && save.maskSecondsUsed < 300) {
    save.maskSecondsUsed = Math.min(300, save.maskSecondsUsed + dt);
    maskAccum += dt;
    if (maskAccum >= 25) {
      maskAccum %= 25;
      persistNow("MASK -25s");
    }
    if (save.maskSecondsUsed >= 300) {
      isMasked = false;
      maskBtn.classList.remove("active");
      banner.textContent = "MASK EXPIRED AT 5:00 LIMIT";
    }
  }

  ctx.fillStyle = "#07090d";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = roomGrid[r][c];
      const x = c * TILE;
      const y = r * TILE;
      if (t === 0) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#121722" : "#0d111a";
        ctx.fillRect(x, y, TILE, TILE);
      } else if (t === 1) {
        ctx.fillStyle = "#263248";
        ctx.fillRect(x, y, TILE, TILE);
      } else if (t === 2) {
        ctx.fillStyle = "#16a34a";
        ctx.fillRect(x, y, TILE, TILE);
      } else if (t === 3) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "#eab308";
        ctx.fillRect(x + 6, y + 6, 4, 4);
      }
    }
  }

  ctx.fillStyle = isMasked ? "#f59e0b" : isHiding ? "#38bdf8" : "#f8fafc";
  ctx.fillRect(Math.round(px - 5), Math.round(py - 5), 10, 10);

  requestAnimationFrame(tick);
}

syncHud("READY");
requestAnimationFrame(tick);
