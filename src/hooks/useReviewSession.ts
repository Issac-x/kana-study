import { useCallback, useEffect, useMemo, useState } from "react";
import { KANA_BY_ID, type KanaMode } from "@/constants/kana";
import { getWordCharacters } from "@/constants/vocabulary";
import { getAllWords } from "@/services/customWords";
import { getDueCount, getDueKeys, SRS_UPDATED_EVENT } from "@/services/srs";
import type { QuizQuestion } from "@/hooks/useKanaQuiz";

/**
 * 今日复习会话（D7）：把全部到期项（假名 + 单词）合并成一个队列，
 * 逐题手写练习；判定结果由调用方写回 SRS。
 */
export interface ReviewSession {
  dueCount: number;
  isActive: boolean;
  isCompleted: boolean;
  index: number;
  total: number;
  question: QuizQuestion | null;
  /** 开始复习；返回队列长度，0 表示无到期项。 */
  start: () => number;
  advance: () => void;
  exit: () => void;
}

export function useReviewSession(mode: KanaMode): ReviewSession {
  const [dueCount, setDueCount] = useState<number>(0);
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState<number>(0);
  const [isActive, setIsActive] = useState<boolean>(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);

  const refreshDue = useCallback(() => {
    setDueCount(getDueCount());
  }, []);

  useEffect(() => {
    refreshDue();
    const handler = () => refreshDue();
    window.addEventListener(SRS_UPDATED_EVENT, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(SRS_UPDATED_EVENT, handler);
      window.removeEventListener("storage", handler);
    };
  }, [refreshDue]);

  const buildQuestion = useCallback(
    (key: string): QuizQuestion | null => {
      const stamp = Date.now();
      if (key.startsWith("kana:")) {
        const item = KANA_BY_ID.get(key.slice("kana:".length));
        if (!item) return null;
        return {
          id: `review_${key}_${stamp}`,
          type: "chars",
          prompt: mode === "hiragana" ? item.hiragana : item.katakana,
          romaji: item.romaji,
          characters: [mode === "hiragana" ? item.hiragana : item.katakana],
          mode,
          itemKeys: [key],
        };
      }
      if (key.startsWith("word:")) {
        const word = getAllWords().find((w) => w.id === key.slice("word:".length));
        if (!word) return null;
        return {
          id: `review_${key}_${stamp}`,
          type: "vocab",
          prompt: word.word,
          romaji: word.romaji,
          meaning: word.meaning,
          characters: getWordCharacters(word.word),
          mode: word.mode,
          itemKeys: [key],
        };
      }
      return null;
    },
    [mode],
  );

  const question = useMemo<QuizQuestion | null>(() => {
    if (!isActive || isCompleted) return null;
    const key = queue[index];
    if (!key) return null;
    return buildQuestion(key);
  }, [isActive, isCompleted, queue, index, buildQuestion]);

  const start = useCallback((): number => {
    const keys = getDueKeys(new Date(), (key) => !key.startsWith("grammar:"));
    if (keys.length === 0) return 0;
    setQueue(keys);
    setIndex(0);
    setIsActive(true);
    setIsCompleted(false);
    return keys.length;
  }, []);

  const advance = useCallback(() => {
    setIndex((i) => {
      const next = i + 1;
      if (next >= queue.length) setIsCompleted(true);
      return next;
    });
  }, [queue.length]);

  const exit = useCallback(() => {
    setIsActive(false);
    setIsCompleted(false);
    setQueue([]);
    setIndex(0);
  }, []);

  return {
    dueCount,
    isActive,
    isCompleted,
    index,
    total: queue.length,
    question,
    start,
    advance,
    exit,
  };
}
