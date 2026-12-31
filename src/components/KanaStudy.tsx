import * as React from "react";
import { cn } from "@/lib/utils";
import type { KanaItem } from "@/constants/kana";
import { StrokeOrderAnimation } from "@/components/StrokeOrderAnimation";
import { PracticePad, type PracticePadRef } from "@/components/PracticePad";
import { evaluateDrawing } from "@/services/aiEngine";
import { reviewItems, GOOD, AGAIN } from "@/services/srs";
import { CloseIcon, VolumeUpIcon, CheckIcon } from "@/components/Icon";

export interface KanaStudyProps {
  item: KanaItem;
  onBack: () => void;
  onReview: () => void;
  onListening: () => void;
  onCards: () => void;
}

type PracticeMode = "hiragana" | "katakana";

/**
 * 假名详情练习页：平/片假名上下排布 + 笔顺动画 + 读音 + 手写练习区。
 * 手写判定单字并写回 SRS。底部导航：复习 / 听力 / 卡片 / 返回。
 */
export function KanaStudy({ item, onBack, onReview, onListening, onCards }: KanaStudyProps) {
  const padRef = React.useRef<PracticePadRef>(null);
  const [practiceMode, setPracticeMode] = React.useState<PracticeMode>("hiragana");
  const [feedback, setFeedback] = React.useState<{ status: "correct" | "try_again"; message: string } | null>(null);
  const [isChecking, setIsChecking] = React.useState(false);

  const targetChar = practiceMode === "hiragana" ? item.hiragana : item.katakana;

  const speak = React.useCallback(() => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(item.hiragana);
      u.lang = "ja-JP";
      u.rate = 0.85;
      window.speechSynthesis.speak(u);
    }
  }, [item.hiragana]);

  const handleCheck = React.useCallback(async () => {
    const strokes = padRef.current?.getStrokes() ?? [];
    if (strokes.length === 0) {
      setFeedback({ status: "try_again", message: "画布是空的，先写出假名吧！" });
      return;
    }
    setIsChecking(true);
    try {
      const result = await evaluateDrawing(strokes, [targetChar]);
      setFeedback({ status: result.status, message: result.message });
      if (result.status === "correct") {
        reviewItems([`kana:${item.id}`], GOOD);
      }
    } catch {
      setFeedback({ status: "try_again", message: "判定出错了，请再试一次。" });
    } finally {
      setIsChecking(false);
    }
  }, [targetChar, item.id]);

  const handleGiveUp = React.useCallback(() => {
    reviewItems([`kana:${item.id}`], AGAIN);
    setFeedback(null);
    padRef.current?.clear();
  }, [item.id]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white dark:bg-google-grey-950 select-none">
      {/* 顶部栏 */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2 border-b border-google-grey-200 dark:border-google-grey-800">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回"
          className="w-9 h-9 flex items-center justify-center rounded-full text-google-grey-600 dark:text-google-grey-300 hover:bg-google-grey-100 dark:hover:bg-google-grey-800 cursor-pointer"
        >
          <CloseIcon className="w-5 h-5" />
        </button>
        <span className="font-mono text-sm font-semibold text-google-grey-700 dark:text-google-grey-200">
          {item.romaji}
        </span>
        <button
          type="button"
          onClick={speak}
          aria-label="朗读发音"
          className="w-9 h-9 flex items-center justify-center rounded-full text-google-grey-600 dark:text-google-grey-300 hover:bg-google-grey-100 dark:hover:bg-google-grey-800 cursor-pointer"
        >
          <VolumeUpIcon className="w-5 h-5" />
        </button>
      </div>

      {/* 主体：左侧字符+笔顺，右侧手写练习 */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="flex flex-col md:flex-row gap-4 items-stretch max-w-3xl mx-auto">
          {/* 左：字符展示 + 笔顺 */}
          <div className="flex-1 flex flex-col items-center justify-center gap-3 rounded-2xl bg-google-grey-50 dark:bg-google-grey-900 border border-google-grey-200 dark:border-google-grey-700 p-4">
            <div className="flex flex-col items-center leading-none">
              <span className="font-japanese text-6xl text-google-grey-900 dark:text-google-grey-100">
                {item.hiragana}
              </span>
              <span className="font-japanese text-6xl text-google-grey-700 dark:text-google-grey-300 mt-2">
                {item.katakana}
              </span>
            </div>
            <StrokeOrderAnimation characters={[targetChar]} size={130} />
          </div>

          {/* 右：手写练习区 */}
          <div className="flex-1 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-google-grey-700 dark:text-google-grey-200">
                手写练习
              </span>
              <div className="inline-flex items-center p-0.5 rounded-full bg-google-grey-100 dark:bg-google-grey-800 border border-google-grey-200/60 dark:border-google-grey-700/60">
                {(["hiragana", "katakana"] as PracticeMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPracticeMode(m);
                      setFeedback(null);
                      padRef.current?.clear();
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-all",
                      practiceMode === m
                        ? "bg-white dark:bg-google-grey-700 text-google-blue-600 dark:text-google-blue-300 shadow-xs font-semibold"
                        : "text-google-grey-600 dark:text-google-grey-400",
                    )}
                  >
                    {m === "hiragana" ? "平假名" : "片假名"}
                  </button>
                ))}
              </div>
            </div>

            <div className="aspect-square w-full max-h-[40vh]">
              <PracticePad ref={padRef} />
            </div>

            {/* 判定反馈 */}
            {feedback && (
              <div
                className={cn(
                  "rounded-xl px-3 py-2 text-[12px] font-medium",
                  feedback.status === "correct"
                    ? "bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-700/50"
                    : "bg-google-red-50 dark:bg-google-red-900/30 text-google-red-700 dark:text-google-red-300 border border-google-red-200 dark:border-google-red-700/50",
                )}
              >
                {feedback.message}
              </div>
            )}

            {/* 判定按钮 */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCheck}
                disabled={isChecking}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all",
                  isChecking
                    ? "bg-google-grey-200 dark:bg-google-grey-700 text-google-grey-500"
                    : "bg-google-blue-600 text-white hover:bg-google-blue-700",
                )}
              >
                <CheckIcon className="w-4 h-4" />
                {isChecking ? "判定中…" : "检查"}
              </button>
              <button
                type="button"
                onClick={handleGiveUp}
                className="px-4 py-2.5 rounded-full text-[13px] font-medium border border-google-grey-300 dark:border-google-grey-600 text-google-grey-600 dark:text-google-grey-300 hover:bg-google-grey-100 dark:hover:bg-google-grey-800 cursor-pointer"
              >
                放弃
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 底部导航：复习 / 听力 / 卡片 */}
      <div className="border-t border-google-grey-200 dark:border-google-grey-800 px-3 py-2.5 flex gap-2 justify-center bg-white dark:bg-google-grey-950">
        <button
          type="button"
          onClick={onReview}
          className="flex-1 max-w-32 px-3 py-2 rounded-full text-[12px] font-medium bg-google-blue-50 dark:bg-google-blue-900/40 text-google-blue-700 dark:text-google-blue-300 border border-google-blue-200 dark:border-google-blue-700/50 cursor-pointer"
        >
          复习
        </button>
        <button
          type="button"
          onClick={onListening}
          className="flex-1 max-w-32 px-3 py-2 rounded-full text-[12px] font-medium bg-google-grey-100 dark:bg-google-grey-800 text-google-grey-700 dark:text-google-grey-200 border border-google-grey-200 dark:border-google-grey-700 cursor-pointer"
        >
          听力
        </button>
        <button
          type="button"
          onClick={onCards}
          className="flex-1 max-w-32 px-3 py-2 rounded-full text-[12px] font-medium bg-google-grey-100 dark:bg-google-grey-800 text-google-grey-700 dark:text-google-grey-200 border border-google-grey-200 dark:border-google-grey-700 cursor-pointer"
        >
          卡片
        </button>
      </div>
    </div>
  );
}