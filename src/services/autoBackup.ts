/**
 * 自动备份（D10）：
 * - 主路径：OPFS（Origin Private File System）自动写入，无需用户交互。
 * - 触发节点：会话结束（visibilitychange hidden）/ 累计 20 次复习 / 距上次备份 7 天。
 * - 降级：OPFS 不可用时跳过自动备份，用户可手动导出。
 */
import { collectBackup, type BackupPayload } from "@/services/backup";
import { SRS_UPDATED_EVENT } from "@/services/srs";

const META_KEY = "kadle_backup_meta_v1";
const OPFS_DIR = "kadle-backups";
const OPFS_FILE = "latest.json";
const REVIEW_THRESHOLD = 20;
const DAYS_THRESHOLD = 7;

interface BackupMeta {
  lastBackup: string; // ISO date
  reviewCountSinceBackup: number;
}

function loadMeta(): BackupMeta {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return { lastBackup: "", reviewCountSinceBackup: 0 };
    return JSON.parse(raw) as BackupMeta;
  } catch {
    return { lastBackup: "", reviewCountSinceBackup: 0 };
  }
}

function saveMeta(meta: BackupMeta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

async function getOpfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR, { create: true });
  } catch {
    return null;
  }
}

async function writeToOpfs(payload: BackupPayload): Promise<boolean> {
  try {
    const dir = await getOpfsDir();
    if (!dir) return false;
    const fileHandle = await dir.getFileHandle(OPFS_FILE, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

async function readFromOpfs(): Promise<BackupPayload | null> {
  try {
    const dir = await getOpfsDir();
    if (!dir) return null;
    const fileHandle = await dir.getFileHandle(OPFS_FILE);
    const file = await fileHandle.getFile();
    const text = await file.text();
    return JSON.parse(text) as BackupPayload;
  } catch {
    return null;
  }
}

function needsBackup(meta: BackupMeta): boolean {
  if (meta.reviewCountSinceBackup >= REVIEW_THRESHOLD) return true;
  if (meta.lastBackup) {
    const days = (Date.now() - new Date(meta.lastBackup).getTime()) / 86400000;
    if (days >= DAYS_THRESHOLD) return true;
  } else {
    return true; // never backed up
  }
  return false;
}

let lastTriggeredAt = 0;
const TRIGGER_COOLDOWN_MS = 60000; // don't re-trigger within 60s

async function tryAutoBackup(reason: string): Promise<void> {
  const now = Date.now();
  if (now - lastTriggeredAt < TRIGGER_COOLDOWN_MS) return;
  lastTriggeredAt = now;

  const meta = loadMeta();
  if (!needsBackup(meta)) return;

  const payload = collectBackup();
  const ok = await writeToOpfs(payload);
  if (ok) {
    saveMeta({ lastBackup: new Date().toISOString(), reviewCountSinceBackup: 0 });
    console.log(`[autoBackup] saved to OPFS (${reason})`);
  }
}

/** Initialize auto-backup listeners. Call once on app mount. */
export function initAutoBackup(): () => void {
  // Trigger on SRS update (count reviews)
  const srsHandler = () => {
    const meta = loadMeta();
    meta.reviewCountSinceBackup++;
    saveMeta(meta);
    if (meta.reviewCountSinceBackup >= REVIEW_THRESHOLD) {
      tryAutoBackup("20 reviews");
    }
  };
  window.addEventListener(SRS_UPDATED_EVENT, srsHandler);

  // Trigger on tab hidden (session end approximation)
  const visibilityHandler = () => {
    if (document.visibilityState === "hidden") {
      tryAutoBackup("session end");
    }
  };
  document.addEventListener("visibilitychange", visibilityHandler);

  // Trigger on load if 7 days passed
  const meta = loadMeta();
  if (needsBackup(meta)) {
    tryAutoBackup("7 days / first run");
  }

  return () => {
    window.removeEventListener(SRS_UPDATED_EVENT, srsHandler);
    document.removeEventListener("visibilitychange", visibilityHandler);
  };
}

/** Read the latest OPFS backup (for manual restore). */
export async function loadOpfsBackup(): Promise<BackupPayload | null> {
  return readFromOpfs();
}

/** Check if OPFS backup exists and is recent. */
export async function checkOpfsBackupAge(): Promise<number | null> {
  const payload = await readFromOpfs();
  if (!payload) return null;
  return Date.now() - new Date(payload.exportedAt).getTime();
}