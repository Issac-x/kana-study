import * as React from "react";
import { cn } from "@/lib/utils";
import { ALL_KANA_ITEMS, type KanaItem, type KanaCategory } from "@/constants/kana";
import { useLearnedKeys } from "@/hooks/useLearnedKeys";

const CATEGORY_LABEL: Record<KanaCategory, string> = {
  main: "清音",
  dakuon: "浊音 · 半浊音",
  combo: "拗音",
};

export interface KanaBrowserProps {
  onSelect: (item: KanaItem) => void;
  onReview: () => void;
  onListening: () => void;
  onCards: () => void;
  dueCount: number;
}

/**
 * 首页：假名卡片网格。
 * 深色=已学（有 SRS 记录），浅色=未学。平假名(上)+片假名(下)上下排布。
 * 点任意卡片进入该假名详情练习。
 */
export function KanaBrowser({ onSelect, onReview, onListening, onCards, dueCount }: KanaBrowserProps) {
  const learnedKeys = useLearnedKeys();
  const learnedCount = React.useMemo(
    () => ALL_KANA_ITEMS.filter((it) => learnedKeys.has(`kana:${it.id}`)).length,
    [learnedKeys],
  );

  const groups = React.useMemo(() => {
    const byCategory = new Map<KanaCategory, KanaItem[]>();
    for (const it of ALL_KANA_ITEMS) {
      const arr = byCategory.get(it.category) ?? [];
      arr.push(it);
      byCategory.set(it.category, arr);
    }
    return ["main", "dakuon", "combo"]
      .map((c) => ({ category: c as KanaCategory, items: byCategory.get(c as KanaCategory) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, []);

  return (
    <div className="fixed inset-0 overflow-y-auto bg-google-grey-50 dark:bg-google-grey-950 select-none">
      {/* 顶部栏 */}
      <div className="sticky top-0 z-10 bg-google-grey-50/95 dark:bg-google-grey-950/95 backdrop-blur-md border-b border-google-grey-200 dark:border-google-grey-800 px-4 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-bold text-base tracking-tight text-google-grey-900 dark:text-google-grey-100 leading-tight">
              日语学习<span className="text-google-blue-600 dark:text-google-blue-400">.</span>
            </h1>
            <p className="text-[11px] text-google-grey-500 dark:text-google-grey-400 mt-0.5">
              已学 {learnedCount}/{ALL_KANA_ITEMS.length} · 点卡片开始练习
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onReview}
              className={cn(
                "relative inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-[13px] font-semibold border cursor-pointer transition-all active:scale-95",
                dueCount > 0
                  ? "bg-google-blue-600 text-white border-google-blue-600"
                  : "bg-white dark:bg-google-grey-800 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700",
              )}
            >
              复习
              {dueCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-google-red-500 text-white text-[10px] font-bold">
                  {dueCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onListening}
              className="inline-flex items-center px-3.5 py-2 rounded-full text-[13px] font-semibold border cursor-pointer bg-white dark:bg-google-grey-800 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700 active:scale-95"
            >
              听力
            </button>
            <button
              type="button"
              onClick={onCards}
              className="inline-flex items-center px-3.5 py-2 rounded-full text-[13px] font-semibold border cursor-pointer bg-white dark:bg-google-grey-800 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700 active:scale-95"
            >
              卡片
            </button>
          </div>
        </div>
        {/* 进度条 */}
        <div className="mt-2 h-1.5 w-full rounded-full bg-google-grey-200 dark:bg-google-grey-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-google-blue-500 transition-all"
            style={{ width: `${(learnedCount / ALL_KANA_ITEMS.length) * 100}%` }}
          />
        </div>
      </div>

      {/* 卡片网格 */}
      <div className="px-3 py-3 space-y-4 pb-24">
        {groups.map((group) => (
          <section key={group.category}>
            <h2 className="text-[12px] font-semibold text-google-grey-600 dark:text-google-grey-300 mb-2 px-1">
              {CATEGORY_LABEL[group.category]}
            </h2>
            <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
              {group.items.map((item) => {
                const learned = learnedKeys.has(`kana:${item.id}`);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    className={cn(
                      "group relative flex flex-col items-center justify-center rounded-2xl border-2 transition-all cursor-pointer aspect-square active:scale-95",
                      learned
                        ? "bg-google-grey-800 dark:bg-google-grey-700 border-google-grey-700 dark:border-google-grey-600 text-white hover:shadow-lg"
                        : "bg-white dark:bg-google-grey-900 border-google-grey-200 dark:border-google-grey-700 text-google-grey-900 dark:text-google-grey-100 hover:border-google-blue-400 hover:shadow-lg",
                    )}
                  >
                    <span className="font-japanese text-2xl sm:text-3xl leading-none font-semibold">
                      {item.hiragana}
                    </span>
                    <span className="font-japanese text-lg sm:text-xl leading-none mt-1 opacity-80">
                      {item.katakana}
                    </span>
                    {learned && (
                      <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-green-500 ring-2 ring-white/70" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}