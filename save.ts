export interface SaveState {
  level: number;
  maskSecondsUsed: number;
  milestones: number[];
}

const SAVE_KEY = "ae90s_save_v1";
const MILESTONES = [9, 90, 100];

export function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { level: 1, maskSecondsUsed: 0, milestones: [] };
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const lvl = Math.min(100, Math.max(1, Number(parsed.level) || 1));
    return {
      level: lvl,
      maskSecondsUsed: Math.max(0, Number(parsed.maskSecondsUsed) || 0),
      milestones: Array.isArray(parsed.milestones) ? parsed.milestones : []
    };
  } catch {
    return { level: 1, maskSecondsUsed: 0, milestones: [] };
  }
}

export function writeSave(data: SaveState): void {
  const unlocked = new Set(data.milestones);
  for (const m of MILESTONES) {
    if (data.level >= m) unlocked.add(m);
  }
  const clean: SaveState = {
    level: Math.min(100, Math.max(1, data.level)),
    maskSecondsUsed: Math.min(300, Math.max(0, data.maskSecondsUsed)),
    milestones: Array.from(unlocked)
  };
  localStorage.setItem(SAVE_KEY, JSON.stringify(clean));
}
