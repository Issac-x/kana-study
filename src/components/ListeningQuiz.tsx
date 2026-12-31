import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";
import { ALL_KANA_ITEMS, type KanaMode } from "@/constants/kana";
import { getAllWords } from "@/services/customWords";
import { reviewItems, GOOD, AGAIN, kanaKey, wordKey } from "@/services/srs";

type PoolKind = "kana" | "word";
type KanaPoolFilter = "dakuon" | "all";

interface ListeningOption {
  id: string;
  label: string;
  sub?: string;
  audioUrl: string;
  srsKey: string;
}

interface ListeningQuestion {
  target: ListeningOption;
  options: ListeningOption[];
}

export interface ListeningQuizProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deckMode: KanaMode;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function buildKanaOptions(filter: KanaPoolFilter, deckMode: KanaMode): ListeningOption[] {
  const items =
    filter === "dakuon"
      ? ALL_KANA_ITEMS.filter((i) => i.category === "dakuon")
      : ALL_KANA_ITEMS;
  return items.map((i) => ({
    id: `kana:${i.id}`,
    label: deckMode === "hiragana" ? i.hiragana : i.katakana,
    sub: i.romaji,
    audioUrl: `${import.meta.env.BASE_URL}audio/kana/${i.id}.mp3`,
    srsKey: kanaKey(i.id),
  }));
}

function buildWordOptions(deckMode: KanaMode): ListeningOption[] {
  return getAllWords().filter((w) => w.mode === deckMode).map((w) => ({
    id: `word:${w.id}`,
    label: w.word,
    sub: w.meaning,
    audioUrl: `${import.meta.env.BASE_URL}audio/word/${w.id}.mp3`,
    srsKey: wordKey(w.id),
  }));
}

function SpeakerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
    </svg>
  );
}

export function ListeningQuiz({ open, onOpenChange, deckMode }: ListeningQuizProps) {
  const [poolKind, setPoolKind] = React.useState<PoolKind>("kana");
  const [kanaFilter, setKanaFilter] = React.useState<KanaPoolFilter>("dakuon");
  const [question, setQuestion] = React.useState<ListeningQuestion | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [answered, setAnswered] = React.useState(false);
  const [count, setCount] = React.useState(0);
  const lastTargetId = React.useRef<string | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const options = React.useMemo<ListeningOption[]>(
    () => (poolKind === "kana" ? buildKanaOptions(kanaFilter, deckMode) : buildWordOptions(deckMode)),
    [poolKind, kanaFilter, deckMode],
  );

  const playAudio = React.useCallback((url: string) => {
    audioRef.current?.pause();
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play().catch(() => {
      // iOS 首次交互前可能拒绝自动播放，用户可点按重播
    });
  }, []);

  const nextQuestion = React.useCallback(() => {
    if (options.length === 0) {
      setQuestion(null);
      return;
    }
    let target = options[Math.floor(Math.random() * options.length)];
    // 避免连续同一目标
    if (options.length > 1 && target.id === lastTargetId.current) {
      target = options[(options.indexOf(target) + 1) % options.length];
    }
    lastTargetId.current = target.id;
    const distractors = shuffle(options.filter((o) => o.id !== target.id)).slice(0, 3);
    setQuestion({ target, options: shuffle([target, ...distractors]) });
    setSelectedId(null);
    setAnswered(false);
    setCount((c) => c + 1);
    playAudio(target.audioUrl);
  }, [options, playAudio]);

  // 打开时自动出第一题
  React.useEffect(() => {
    if (open) {
      setCount(0);
      nextQuestion();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSelect = React.useCallback(
    (option: ListeningOption) => {
      if (!question || answered) return;
      setSelectedId(option.id);
      setAnswered(true);
      const correct = option.id === question.target.id;
      reviewItems([question.target.srsKey], correct ? GOOD : AGAIN);
    },
    [question, answered],
  );

  const close = React.useCallback(() => {
    audioRef.current?.pause();
    onOpenChange(false);
  }, [onOpenChange]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" />
        <Dialog.Popup
          className={cn(
            "fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2",
            "rounded-2xl bg-white dark:bg-google-grey-800 p-4 shadow-2xl select-none",
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Dialog.Title className="text-sm font-bold text-google-grey-800 dark:text-google-grey-100">
                听力练习
              </Dialog.Title>
              <div className="flex rounded-full border border-google-grey-200 dark:border-google-grey-700 overflow-hidden">
                {(["kana", "word"] as PoolKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPoolKind(k)}
                    className={cn(
                      "px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                      poolKind === k
                        ? "bg-google-blue-600 text-white"
                        : "bg-transparent text-google-grey-600 dark:text-google-grey-300 hover:bg-google-grey-100 dark:hover:bg-google-grey-700",
                    )}
                  >
                    {k === "kana" ? "假名" : "单词"}
                  </button>
                ))}
              </div>
            </div>
            <Dialog.Close
              className="p-1 rounded-full text-google-grey-500 hover:bg-google-grey-100 dark:hover:bg-google-grey-700 cursor-pointer"
              aria-label="关闭"
              onClick={close}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </Dialog.Close>
          </div>

          {/* Kana pool filter (D8: default dakuon/semi-dakuon) */}
          {poolKind === "kana" && (
            <div className="flex gap-1.5 mb-3">
              {(
                [
                  { key: "dakuon" as KanaPoolFilter, label: "浊音/半浊音" },
                  { key: "all" as KanaPoolFilter, label: "全部假名" },
                ]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setKanaFilter(f.key)}
                  className={cn(
                    "px-2.5 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer",
                    kanaFilter === f.key
                      ? "bg-google-blue-600 text-white border-google-blue-600"
                      : "border-google-grey-200 dark:border-google-grey-700 text-google-grey-600 dark:text-google-grey-300 hover:border-google-blue-400",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {/* Play button */}
          <div className="flex flex-col items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => question && playAudio(question.target.audioUrl)}
              className={cn(
                "w-16 h-16 rounded-full flex items-center justify-center cursor-pointer transition-all",
                "bg-google-blue-600 hover:bg-google-blue-700 active:scale-95 text-white shadow-lg",
              )}
              aria-label="播放音频"
            >
              <SpeakerIcon className="w-7 h-7" />
            </button>
            <span className="text-[11px] text-google-grey-500 dark:text-google-grey-400">
              {question ? `第 ${count} 题 · 听音选字` : "题库为空"}
            </span>
          </div>

          {/* Options */}
          {question && (
            <div className="grid grid-cols-2 gap-2">
              {question.options.map((option) => {
                const isSelected = selectedId === option.id;
                const isTarget = option.id === question.target.id;
                const showCorrect = answered && isTarget;
                const showWrong = answered && isSelected && !isTarget;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleSelect(option)}
                    disabled={answered}
                    className={cn(
                      "flex flex-col items-center justify-center rounded-xl border-2 py-3 transition-all min-h-16",
                      !answered &&
                        "border-google-grey-200 dark:border-google-grey-700 hover:border-google-blue-400 cursor-pointer bg-white dark:bg-google-grey-900",
                      showCorrect && "border-green-500 bg-green-50 dark:bg-green-900/30",
                      showWrong && "border-red-500 bg-red-50 dark:bg-red-900/30",
                      answered && !isSelected && !isTarget && "border-transparent opacity-60",
                    )}
                  >
                    <span className="text-xl font-bold text-google-grey-800 dark:text-google-grey-100">
                      {option.label}
                    </span>
                    {option.sub && (
                      <span className="text-[10px] text-google-grey-500 dark:text-google-grey-400 mt-0.5">
                        {option.sub}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Feedback + next */}
          {answered && question && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <span
                className={cn(
                  "text-xs font-medium",
                  selectedId === question.target.id
                    ? "text-green-600 dark:text-green-400"
                    : "text-red-600 dark:text-red-400",
                )}
              >
                {selectedId === question.target.id
                  ? "答对了！"
                  : `正确答案：${question.target.label}`}
              </span>
              <button
                type="button"
                onClick={nextQuestion}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer",
                  "bg-google-blue-600 hover:bg-google-blue-700 text-white",
                )}
              >
                下一题
              </button>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}