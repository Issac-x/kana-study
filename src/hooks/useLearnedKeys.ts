import { useMemo } from "react";
import { useSyncExternalStore } from "react";
import { getLearnedKeys, SRS_UPDATED_EVENT } from "@/services/srs";

function subscribe(cb: () => void) {
  window.addEventListener(SRS_UPDATED_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SRS_UPDATED_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function getSnapshot(): string {
  // 序列化已学键集合，作为外部 store 快照（变化时触发重渲染）
  return Array.from(getLearnedKeys()).join(",");
}

/**
 * 返回已学学习项键集合（存在 SRS 记录即视为已学）。
 * 用于首页假名卡片深色/浅色区分，SRS 更新时自动刷新。
 */
export function useLearnedKeys(): Set<string> {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => new Set(snap ? snap.split(",") : []), [snap]);
}

/** 判断单个假名是否已学（键 kana:{id}）。 */
export function useLearnedKana(id: string): boolean {
  const keys = useLearnedKeys();
  return keys.has(`kana:${id}`);
}