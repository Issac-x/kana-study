import { FSRS, createEmptyCard, Rating, type Card, type Grade } from "ts-fsrs";

/**
 * 简化 SRS（D7）：每个学习项一条独立 FSRS 卡片，存 localStorage。
 * 键格式：假名 `kana:{id}`（平/片共用一条，字形知识同一），单词 `word:{id}`，语法 `grammar:{id}`。
 * 判分映射：判对/覆盖为对 → Good；判错放弃 → Again。
 */

const STORAGE_KEY = "kadle_srs_v1";
export const SRS_UPDATED_EVENT = "kadle-srs-updated";

interface StoredCard {
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
}

type SrsStore = Record<string, StoredCard>;

const fsrs = new FSRS();

export const kanaKey = (id: string) => `kana:${id}`;
export const wordKey = (id: string) => `word:${id}`;
export const grammarKey = (id: string) => `grammar:${id}`;

function loadStore(): SrsStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as SrsStore;
    }
    return {};
  } catch {
    return {};
  }
}

function saveStore(store: SrsStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new Event(SRS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

function reviveCard(stored: StoredCard): Card {
  return {
    due: new Date(stored.due),
    stability: stored.stability,
    difficulty: stored.difficulty,
    scheduled_days: stored.scheduled_days,
    learning_steps: stored.learning_steps,
    reps: stored.reps,
    lapses: stored.lapses,
    state: stored.state as 0 | 1 | 2 | 3,
    last_review: stored.last_review ? new Date(stored.last_review) : undefined,
  };
}

function toStored(card: Card): StoredCard {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
  };
}

/** 全部到期键（含新卡片：未练过的项不入库，练过且到期才算）。可按键前缀过滤。 */
export function getDueKeys(now: Date = new Date(), filter?: (key: string) => boolean): string[] {
  const store = loadStore();
  const due: string[] = [];
  for (const [key, stored] of Object.entries(store)) {
    if (filter && !filter(key)) continue;
    try {
      if (new Date(stored.due) <= now) due.push(key);
    } catch {
      due.push(key);
    }
  }
  return due;
}

export function getDueCount(now: Date = new Date(), filter?: (key: string) => boolean): number {
  return getDueKeys(now, filter).length;
}

/** 对单个学习项按评分复习一次；无记录时以空卡片入队。 */
export function reviewItem(key: string, grade: Grade, now: Date = new Date()) {
  const store = loadStore();
  const existing = store[key];
  let card = existing ? reviveCard(existing) : createEmptyCard(now);
  // 时钟回拨保护：delta_t 不能为负（以 last_review 为下限）
  if (card.last_review && card.last_review > now) {
    card = { ...card, last_review: now };
  }
  const result = fsrs.next(card, now, grade);
  store[key] = toStored(result.card);
  saveStore(store);
}

export function reviewItems(keys: string[], grade: Grade, now: Date = new Date()) {
  for (const key of keys) reviewItem(key, grade, now);
}

export const GOOD = Rating.Good;
export const AGAIN = Rating.Again;

/** 已学键集合：store 中存在记录即视为已学（用于首页卡片深色/浅色区分）。 */
export function getLearnedKeys(): Set<string> {
  return new Set(Object.keys(loadStore()));
}
