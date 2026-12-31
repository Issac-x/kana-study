import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";
import { GRAMMAR_LIST, type GrammarItem } from "@/constants/grammar";
import { getAllWords, importWordsText } from "@/services/customWords";
import type { WordItem } from "@/constants/vocabulary";
import { getDueKeys, reviewItem, grammarKey, wordKey, GOOD, AGAIN } from "@/services/srs";
import { saveBackupFile, importBackupText } from "@/services/backup";

type Tab = "word" | "grammar";

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function playAudio(url: string) {
  const audio = new Audio(url);
  audio.play().catch(() => { /* custom words may have no audio */ });
}

export interface CardsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CardsModal({ open, onOpenChange }: CardsModalProps) {
  const [tab, setTab] = React.useState<Tab>("word");
  const [revealed, setRevealed] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);

  // Word study queue
  const [wordQueue, setWordQueue] = React.useState<WordItem[]>([]);
  const [wordIdx, setWordIdx] = React.useState(0);

  // Grammar study queue
  const [grammarQueue, setGrammarQueue] = React.useState<GrammarItem[]>([]);
  const [grammarIdx, setGrammarIdx] = React.useState(0);

  const [importMsg, setImportMsg] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const backupRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Build queues when modal opens or tab changes
  React.useEffect(() => {
    if (!open) return;
    setRevealed(false);

    if (tab === "word") {
      const all = getAllWords();
      const dueKeys = new Set(getDueKeys(new Date(), (k) => k.startsWith("word:")));
      const due = all.filter((w) => dueKeys.has(wordKey(w.id)));
      const rest = shuffle(all.filter((w) => !dueKeys.has(wordKey(w.id))));
      setWordQueue([...due, ...rest]);
      setWordIdx(0);
    } else {
      const dueKeys = new Set(getDueKeys(new Date(), (k) => k.startsWith("grammar:")));
      const due = GRAMMAR_LIST.filter((g) => dueKeys.has(grammarKey(g.id)));
      const rest = shuffle(GRAMMAR_LIST.filter((g) => !dueKeys.has(grammarKey(g.id))));
      setGrammarQueue([...due, ...rest]);
      setGrammarIdx(0);
    }
  }, [open, tab]);

  const currentWord: WordItem | null = wordQueue[wordIdx] ?? null;
  const currentGrammar: GrammarItem | null = grammarQueue[grammarIdx] ?? null;

  const handleWordResult = React.useCallback((correct: boolean) => {
    if (!currentWord) return;
    reviewItem(wordKey(currentWord.id), correct ? GOOD : AGAIN);
    const next = wordIdx + 1;
    if (next >= wordQueue.length) {
      setToast(`单词复习完成，共 ${wordQueue.length} 张。`);
      setWordIdx(0);
      setRevealed(false);
    } else {
      setWordIdx(next);
      setRevealed(false);
    }
  }, [currentWord, wordIdx, wordQueue.length]);

  const handleGrammarResult = React.useCallback((correct: boolean) => {
    if (!currentGrammar) return;
    reviewItem(grammarKey(currentGrammar.id), correct ? GOOD : AGAIN);
    const next = grammarIdx + 1;
    if (next >= grammarQueue.length) {
      setToast(`语法复习完成，共 ${grammarQueue.length} 张。`);
      setGrammarIdx(0);
      setRevealed(false);
    } else {
      setGrammarIdx(next);
      setRevealed(false);
    }
  }, [currentGrammar, grammarIdx, grammarQueue.length]);

  const handleImportFile = React.useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const result = importWordsText(text);
    if (result.addedCount > 0) {
      setImportMsg(`导入成功：新增 ${result.addedCount} 个单词，跳过 ${result.skippedCount} 个。`);
      // Rebuild queue
      const all = getAllWords();
      const dueKeys = new Set(getDueKeys(new Date(), (k) => k.startsWith("word:")));
      const due = all.filter((w) => dueKeys.has(wordKey(w.id)));
      const rest = shuffle(all.filter((w) => !dueKeys.has(wordKey(w.id))));
      setWordQueue([...due, ...rest]);
      setWordIdx(0);
      setRevealed(false);
    } else {
      setImportMsg(`未新增：跳过 ${result.skippedCount} 个。${result.errors.join("; ")}`);
    }
    if (fileRef.current) fileRef.current.value = "";
  }, []);

  const handleExport = React.useCallback(async () => {
    const result = await saveBackupFile();
    setToast(result === "saved" ? "备份已保存。" : result === "downloaded" ? "备份已下载。" : "已取消。");
  }, []);

  const handleBackupImport = React.useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const result = importBackupText(text);
    if (result.ok) {
      setImportMsg(`备份恢复成功：${result.restoredKeys.length} 个数据项。`);
    } else {
      setImportMsg(`恢复失败：${result.error ?? "未知错误"}`);
    }
    if (backupRef.current) backupRef.current.value = "";
  }, []);

  const progressWord = wordQueue.length > 0 ? `${wordIdx + 1}/${wordQueue.length}` : "0/0";
  const progressGrammar = grammarQueue.length > 0 ? `${grammarIdx + 1}/${grammarQueue.length}` : "0/0";

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/40 z-40" />
        <Dialog.Popup className="fixed inset-4 sm:inset-8 md:inset-16 z-50 bg-white dark:bg-google-grey-900 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-google-grey-200 dark:border-google-grey-700 shrink-0">
            <div className="flex items-center gap-2">
              <Dialog.Title className="text-sm font-semibold text-google-grey-800 dark:text-google-grey-100">
                学习卡片
              </Dialog.Title>
              <div className="flex gap-1 ml-2">
                {(["word", "grammar"] as Tab[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all cursor-pointer",
                      tab === t
                        ? "bg-google-blue-600 text-white"
                        : "bg-google-grey-100 dark:bg-google-grey-800 text-google-grey-600 dark:text-google-grey-300 hover:bg-google-grey-200",
                    )}
                  >
                    {t === "word" ? "单词" : "语法"}
                  </button>
                ))}
              </div>
            </div>
            <Dialog.Close className="text-google-grey-400 hover:text-google-grey-700 dark:hover:text-google-grey-200 text-lg leading-none cursor-pointer">
              ✕
            </Dialog.Close>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            {tab === "word" && (
              <>
                <div className="text-xs text-google-grey-500 text-center">{progressWord}</div>
                {currentWord ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-4">
                    {/* Front */}
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => playAudio(`${import.meta.env.BASE_URL}audio/word/${currentWord.id}.mp3`)}
                        className="text-3xl font-bold text-google-grey-900 dark:text-google-grey-100 cursor-pointer hover:text-google-blue-600 transition-colors"
                      >
                        {currentWord.word} 🔊
                      </button>
                      {revealed && (
                        <div className="mt-3 space-y-1">
                          <div className="text-lg text-google-grey-700 dark:text-google-grey-300">
                            {currentWord.meaning}
                          </div>
                          <div className="text-sm text-google-grey-400">
                            {currentWord.romaji}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex gap-3 mt-4">
                      {!revealed ? (
                        <button
                          type="button"
                          onClick={() => setRevealed(true)}
                          className="px-6 py-2 rounded-full bg-google-blue-600 text-white text-sm font-medium cursor-pointer hover:bg-google-blue-700 transition-colors"
                        >
                          显示答案
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleWordResult(false)}
                            className="px-5 py-2 rounded-full bg-google-red-500 text-white text-sm font-medium cursor-pointer hover:bg-google-red-600 transition-colors"
                          >
                            不知道
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWordResult(true)}
                            className="px-5 py-2 rounded-full bg-google-green-600 text-white text-sm font-medium cursor-pointer hover:bg-google-green-700 transition-colors"
                          >
                            知道
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-google-grey-400 text-sm">
                    暂无单词。
                  </div>
                )}
              </>
            )}

            {tab === "grammar" && (
              <>
                <div className="text-xs text-google-grey-500 text-center">{progressGrammar}</div>
                {currentGrammar ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-4">
                    <div className="text-center max-w-md">
                      <div className="text-xl font-bold text-google-grey-900 dark:text-google-grey-100">
                        {currentGrammar.point}
                      </div>
                      {!revealed ? (
                        <button
                          type="button"
                          onClick={() => setRevealed(true)}
                          className="mt-4 px-6 py-2 rounded-full bg-google-blue-600 text-white text-sm font-medium cursor-pointer hover:bg-google-blue-700 transition-colors"
                        >
                          显示答案
                        </button>
                      ) : (
                        <div className="mt-4 space-y-3 text-left">
                          <div className="text-sm text-google-grey-700 dark:text-google-grey-300">
                            {currentGrammar.meaning}
                          </div>
                          <div className="text-xs text-google-grey-500 leading-relaxed">
                            {currentGrammar.explanation}
                          </div>
                          <div className="bg-google-grey-50 dark:bg-google-grey-800 rounded-lg p-3 space-y-1">
                            <button
                              type="button"
                              onClick={() => playAudio(`${import.meta.env.BASE_URL}audio/grammar/${currentGrammar.id}.mp3`)}
                              className="text-sm font-medium text-google-grey-800 dark:text-google-grey-200 cursor-pointer hover:text-google-blue-600 transition-colors"
                            >
                              {currentGrammar.exampleJa} 🔊
                            </button>
                            <div className="text-xs text-google-grey-500">{currentGrammar.exampleZh}</div>
                          </div>
                          <div className="flex gap-3 justify-center mt-2">
                            <button
                              type="button"
                              onClick={() => handleGrammarResult(false)}
                              className="px-5 py-2 rounded-full bg-google-red-500 text-white text-sm font-medium cursor-pointer hover:bg-google-red-600 transition-colors"
                            >
                              不知道
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGrammarResult(true)}
                              className="px-5 py-2 rounded-full bg-google-green-600 text-white text-sm font-medium cursor-pointer hover:bg-google-green-700 transition-colors"
                            >
                              知道
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-google-grey-400 text-sm">
                    暂无语法条目。
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer: import/export */}
          <div className="px-4 py-3 border-t border-google-grey-200 dark:border-google-grey-700 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 rounded-full text-[11px] font-medium border border-google-grey-200 dark:border-google-grey-700 text-google-grey-600 dark:text-google-grey-300 hover:border-google-blue-400 cursor-pointer transition-colors"
            >
              导入单词 (CSV/JSON)
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 rounded-full text-[11px] font-medium border border-google-grey-200 dark:border-google-grey-700 text-google-grey-600 dark:text-google-grey-300 hover:border-google-blue-400 cursor-pointer transition-colors"
            >
              导出备份
            </button>
            <button
              type="button"
              onClick={() => backupRef.current?.click()}
              className="px-3 py-1.5 rounded-full text-[11px] font-medium border border-google-grey-200 dark:border-google-grey-700 text-google-grey-600 dark:text-google-grey-300 hover:border-google-blue-400 cursor-pointer transition-colors"
            >
              恢复备份
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={handleImportFile}
            />
            <input
              ref={backupRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleBackupImport}
            />
            {(importMsg || toast) && (
              <span className="text-[11px] text-google-grey-500 ml-2 truncate">
                {importMsg ?? toast}
              </span>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}