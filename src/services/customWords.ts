import { VOCABULARY_LIST, type WordItem } from "@/constants/vocabulary";

/**
 * 自建单词（D6）：用户通过 CSV/JSON 导入的自定义单词，存 localStorage，
 * 与内置 VOCABULARY_LIST 合并后供练习/卡片/听力使用。
 */

const STORAGE_KEY = "kadle_custom_words_v1";
export const CUSTOM_WORDS_UPDATED_EVENT = "kadle-custom-words-updated";

function isValidWord(w: unknown): w is WordItem {
  if (!w || typeof w !== "object") return false;
  const o = w as Record<string, unknown>;
  return typeof o.word === "string" && o.word.trim().length > 0;
}

/** word+mode 的稳定 id（跨导入稳定，SRS 键不会漂移）。 */
export function customId(word: string, mode: "hiragana" | "katakana"): string {
  const s = `${word}|${mode}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return `c_${Math.abs(h).toString(36)}`;
}

function detectMode(word: string): "hiragana" | "katakana" {
  // 含片假名片假名（ー 除外）→ katakana
  return /[\u30A1-\u30FA]/.test(word) ? "katakana" : "hiragana";
}

export function loadCustomWords(): WordItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(isValidWord);
  } catch {
    return [];
  }
}

export function saveCustomWords(words: WordItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
  } catch {
    // ignore
  }
  try {
    window.dispatchEvent(new Event(CUSTOM_WORDS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

/** 内置 + 自建合并（同词同写法去重，内置优先）。 */
export function getAllWords(): WordItem[] {
  const seen = new Set(VOCABULARY_LIST.map((w) => `${w.word}|${w.mode}`));
  const custom = loadCustomWords().filter((w) => !seen.has(`${w.word}|${w.mode}`));
  return [...VOCABULARY_LIST, ...custom];
}

export interface ImportResult {
  added: WordItem[];
  addedCount: number;
  skippedCount: number;
  errors: string[];
}

/** 简单 CSV 解析（支持双引号转义）。 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (field !== "" || row.length > 0) {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      }
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * 导入文本（CSV 或 JSON）。
 * CSV 列：word,romaji,meaning,mode（可有表头 word/romaji/meaning/mode；无表头按此顺序）。
 * JSON：数组 [{word, romaji?, meaning?, mode?}] 或 {words: [...]}。
 * mode 缺省按字符自动检测（含片假名→katakana）。
 */
export function importWordsText(text: string): ImportResult {
  const errors: string[] = [];
  const trimmed = text.trim();
  let records: Record<string, unknown>[] = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed);
      const arr = Array.isArray(obj) ? obj : (obj as { words?: unknown[] }).words;
      if (!Array.isArray(arr)) throw new Error("JSON 中未找到数组（应为 [...] 或 {words:[...]}）");
      records = arr as Record<string, unknown>[];
    } catch (err) {
      errors.push(`JSON 解析失败：${err instanceof Error ? err.message : String(err)}`);
      return { added: [], addedCount: 0, skippedCount: 0, errors };
    }
  } else {
    const rows = parseCsv(trimmed);
    if (rows.length === 0) {
      errors.push("CSV 为空");
      return { added: [], addedCount: 0, skippedCount: 0, errors };
    }
    // 表头检测
    const first = rows[0].map((c) => c.trim().toLowerCase());
    const hasHeader = first.includes("word") || first.includes("romaji") || first.includes("meaning");
    const colIndex: Record<string, number> = hasHeader
      ? { word: first.indexOf("word"), romaji: first.indexOf("romaji"), meaning: first.indexOf("meaning"), mode: first.indexOf("mode") }
      : { word: 0, romaji: 1, meaning: 2, mode: 3 };
    const dataRows = hasHeader ? rows.slice(1) : rows;
    for (const row of dataRows) {
      if (row.every((c) => !c.trim())) continue;
      records.push({
        word: colIndex.word >= 0 ? row[colIndex.word] : undefined,
        romaji: colIndex.romaji >= 0 ? row[colIndex.romaji] : undefined,
        meaning: colIndex.meaning >= 0 ? row[colIndex.meaning] : undefined,
        mode: colIndex.mode >= 0 ? row[colIndex.mode] : undefined,
      });
    }
  }

  const existing = loadCustomWords();
  const existingKeys = new Set(existing.map((w) => `${w.word}|${w.mode}`));
  for (const w of VOCABULARY_LIST) existingKeys.add(`${w.word}|${w.mode}`);

  const added: WordItem[] = [];
  let skippedCount = 0;
  for (const rec of records) {
    const word = typeof rec.word === "string" ? rec.word.trim() : "";
    if (!word) {
      skippedCount++;
      continue;
    }
    const modeRaw = typeof rec.mode === "string" ? rec.mode.trim().toLowerCase() : "";
    const mode = modeRaw === "katakana" || modeRaw === "カタカナ" || modeRaw === "片假名"
      ? "katakana"
      : modeRaw === "hiragana" || modeRaw === "平仮名" || modeRaw === "平假名"
        ? "hiragana"
        : detectMode(word);
    const key = `${word}|${mode}`;
    if (existingKeys.has(key)) {
      skippedCount++;
      continue;
    }
    existingKeys.add(key);
    const item: WordItem = {
      id: customId(word, mode),
      word,
      romaji: typeof rec.romaji === "string" ? rec.romaji.trim() : "",
      meaning: typeof rec.meaning === "string" ? rec.meaning.trim() : "",
      mode,
    };
    added.push(item);
  }

  if (added.length > 0) {
    saveCustomWords([...existing, ...added]);
  }
  return { added, addedCount: added.length, skippedCount, errors };
}

export function deleteCustomWord(id: string) {
  const rest = loadCustomWords().filter((w) => w.id !== id);
  saveCustomWords(rest);
}