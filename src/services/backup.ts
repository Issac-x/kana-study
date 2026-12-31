import { SRS_UPDATED_EVENT } from "@/services/srs";
import { CUSTOM_WORDS_UPDATED_EVENT } from "@/services/customWords";

/**
 * 完整备份导出/导入（D10/D11）：
 * 收集全部 kadle_ 前缀的 localStorage 键（SRS、牌组选择、自建词表等），
 * 导出为 JSON；导入时校验并写回。
 * 保存主路径 showSaveFilePicker（可选 iCloud Drive），降级为浏览器下载。
 */

const KEY_PREFIX = "kadle_";
export const BACKUP_APP_ID = "japanese-learning-pwa";
export const BACKUP_VERSION = 1;

export interface BackupPayload {
  app: string;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
}

export function collectBackup(): BackupPayload {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(KEY_PREFIX)) {
      data[key] = localStorage.getItem(key) ?? "";
    }
  }
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function exportBackupJson(): string {
  return JSON.stringify(collectBackup(), null, 2);
}

export type SaveResult = "saved" | "cancelled" | "downloaded";

/** 导出备份文件：showSaveFilePicker 主路径，降级下载。 */
export async function saveBackupFile(): Promise<SaveResult> {
  const json = exportBackupJson();
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `日语学习备份-${stamp}.json`;

  const w = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{
      createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }>;
    }>;
  };

  if (typeof w.showSaveFilePicker === "function") {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      return "saved";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "cancelled";
      // 其他错误 → 降级下载
    }
  }

  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return "downloaded";
}

export interface ImportBackupResult {
  ok: boolean;
  restoredKeys: string[];
  error?: string;
}

/** 从备份 JSON 文本恢复。校验 app/version，写回全部 kadle_ 键并通知 UI。 */
export function importBackupText(text: string): ImportBackupResult {
  let payload: BackupPayload;
  try {
    payload = JSON.parse(text) as BackupPayload;
  } catch {
    return { ok: false, restoredKeys: [], error: "JSON 解析失败" };
  }
  if (!payload || payload.app !== BACKUP_APP_ID || typeof payload.version !== "number") {
    return { ok: false, restoredKeys: [], error: "不是本应用的备份文件" };
  }
  if (!payload.data || typeof payload.data !== "object") {
    return { ok: false, restoredKeys: [], error: "备份数据为空" };
  }
  const restoredKeys: string[] = [];
  for (const [key, value] of Object.entries(payload.data)) {
    if (key.startsWith(KEY_PREFIX) && typeof value === "string") {
      localStorage.setItem(key, value);
      restoredKeys.push(key);
    }
  }
  if (restoredKeys.length === 0) {
    return { ok: false, restoredKeys: [], error: "备份中没有可恢复的数据" };
  }
  try {
    window.dispatchEvent(new Event(SRS_UPDATED_EVENT));
    window.dispatchEvent(new Event(CUSTOM_WORDS_UPDATED_EVENT));
  } catch {
    // ignore
  }
  return { ok: true, restoredKeys };
}