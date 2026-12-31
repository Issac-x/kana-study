import * as React from "react";
import { DrawingCanvas, type DrawingCanvasRef } from "@/components/DrawingCanvas";
import { DeckSelectorModal } from "@/components/DeckSelectorModal";
import { QuizPromptCard } from "@/components/QuizPromptCard";
import { CheckActionButton } from "@/components/CheckActionButton";
import { KanaBrowser } from "@/components/KanaBrowser";
import { KanaStudy } from "@/components/KanaStudy";
import { useKanaDeck } from "@/hooks/useKanaDeck";
import { useKanaQuiz } from "@/hooks/useKanaQuiz";
import { useReviewSession } from "@/hooks/useReviewSession";
import { reviewItems, GOOD, AGAIN } from "@/services/srs";
import { ListeningQuiz } from "@/components/ListeningQuiz";
import { CardsModal } from "@/components/CardsModal";
import { cn } from "@/lib/utils";
import type { KanaItem } from "@/constants/kana";

import { evaluateDrawing, initAiEngine, useAiLoadingProgress } from "@/services/aiEngine";
import { initAutoBackup } from "@/services/autoBackup";

type View = "browse" | "practice";

export function App() {
  const canvasRef = React.useRef<DrawingCanvasRef>(null);
  const [isChecking, setIsChecking] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const aiProgress = useAiLoadingProgress();

  const deck = useKanaDeck();
  const quiz = useKanaQuiz({
    mode: deck.mode,
    activeItems: deck.activeItems,
  });
  const review = useReviewSession(deck.mode);
  const [listeningOpen, setListeningOpen] = React.useState(false);
  const [cardsOpen, setCardsOpen] = React.useState(false);

  // 视图路由：默认首页假名网格；点卡进详情练习。
  const [view, setView] = React.useState<View>("browse");
  const [studyItem, setStudyItem] = React.useState<KanaItem | null>(null);

  const activeQuestion = review.isActive ? review.question : quiz.question;

  React.useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // 复习队列走完 → 提示并退出复习
  React.useEffect(() => {
    if (review.isActive && review.isCompleted) {
      setToast(`今日复习完成！共复习 ${review.total} 项。`);
      review.exit();
    }
  }, [review]);

  // Pre-warm the ONNX AI engine in background on mount
  React.useEffect(() => {
    initAiEngine().catch((err) => {
      console.warn("AI engine prewarm warning:", err);
    });
    initAutoBackup();
  }, []);

  const handleNextQuestion = React.useCallback(() => {
    canvasRef.current?.clear();
    const q = activeQuestion;
    // 判错后放弃本题 → 写回 Again
    if (q && quiz.feedback?.status === "try_again") {
      reviewItems(q.itemKeys, AGAIN);
    }
    if (review.isActive) {
      review.advance();
    } else {
      quiz.nextQuestion();
    }
  }, [quiz, activeQuestion, review]);

  const handleRetry = React.useCallback(() => {
    quiz.clearFeedback();
  }, [quiz]);

  const handleOverride = React.useCallback(() => {
    if (!quiz.feedback) return;
    if (activeQuestion) reviewItems(activeQuestion.itemKeys, GOOD);
    quiz.setEvaluationFeedback({
      status: "correct",
      score: quiz.feedback.score,
      message: "已按你的判断记为正确，继续加油！",
    });
  }, [quiz, activeQuestion]);

  const handleCheck = React.useCallback(async () => {
    if (!activeQuestion) return;
    const strokes = canvasRef.current?.getStrokes() ?? [];

    if (strokes.length === 0) {
      quiz.setEvaluationFeedback({
        status: "try_again",
        score: 0,
        message: "画布是空的，先写出假名吧！",
      });
      return;
    }

    setIsChecking(true);
    try {
      const result = await evaluateDrawing(strokes, activeQuestion.characters);
      quiz.setEvaluationFeedback({
        status: result.status,
        score: result.score,
        message: result.message,
      });
      // 判对 → 写回 Good（复习与手动练习都写回，D7）
      if (result.status === "correct") {
        reviewItems(activeQuestion.itemKeys, GOOD);
      }
    } catch (err) {
      console.error("AI inference error:", err);
      quiz.setEvaluationFeedback({
        status: "try_again",
        score: 0,
        message: "判定出错了，请再试一次。",
      });
    } finally {
      setIsChecking(false);
    }
  }, [quiz, activeQuestion]);

  const handleReviewToggle = React.useCallback(() => {
    if (review.isActive) {
      review.exit();
      setToast("已退出复习，回到普通练习。");
      return;
    }
    canvasRef.current?.clear();
    quiz.clearFeedback();
    const count = review.start();
    setToast(count > 0 ? `开始复习：${count} 个到期项。` : "暂无到期复习，先去练习几题吧。");
  }, [review, quiz]);

  // 从首页/详情进入复习：切到练习视图并启动复习会话。
  const goToReview = React.useCallback(() => {
    setStudyItem(null);
    setView("practice");
    if (!review.isActive) {
      const count = review.start();
      setToast(count > 0 ? `开始复习：${count} 个到期项。` : "暂无到期复习，先去练习几题吧。");
    }
  }, [review]);

  const goHome = React.useCallback(() => {
    setView("browse");
    setStudyItem(null);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden select-none">
      {/* ===== 练习视图（手写 + 题目卡 + 组合选择） ===== */}
      {view === "practice" && (
        <>
          <DrawingCanvas ref={canvasRef} />

          {/* Brand mark + 返回首页 + Review entry (Top Left) */}
          <div className="fixed top-3.5 left-3 sm:top-5 sm:left-6 z-20 flex items-center gap-2 select-none">
            <button
              type="button"
              onClick={goHome}
              aria-label="返回首页"
              className="w-7 h-7 flex items-center justify-center rounded-full bg-white/90 dark:bg-google-grey-800/90 border border-google-grey-200 dark:border-google-grey-700 text-google-grey-600 dark:text-google-grey-300 hover:border-google-blue-400 cursor-pointer text-sm font-bold"
            >
              ⌂
            </button>
            <span className="font-bold text-sm tracking-tight text-google-grey-800 dark:text-google-grey-200">
              日语学习<span className="text-google-blue-600 dark:text-google-blue-400">.</span>
            </span>
            <button
              type="button"
              onClick={handleReviewToggle}
              title={review.isActive ? "退出复习" : "今日复习"}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-all cursor-pointer",
                review.isActive
                  ? "bg-google-blue-600 text-white border-google-blue-600"
                  : "bg-white/90 dark:bg-google-grey-800/90 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700 hover:border-google-blue-400",
              )}
            >
              {review.isActive ? "退出复习" : "复习"}
              {!review.isActive && review.dueCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-google-red-500 text-white text-[10px] font-bold">
                  {review.dueCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setListeningOpen(true)}
              title="听力练习"
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-all cursor-pointer",
                "bg-white/90 dark:bg-google-grey-800/90 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700 hover:border-google-blue-400",
              )}
            >
              听力
            </button>
            <button
              type="button"
              onClick={() => setCardsOpen(true)}
              title="学习卡片"
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-all cursor-pointer",
                "bg-white/90 dark:bg-google-grey-800/90 text-google-grey-700 dark:text-google-grey-200 border-google-grey-200 dark:border-google-grey-700 hover:border-google-blue-400",
              )}
            >
              卡片
            </button>
          </div>

          {/* Floating Prompt Card (Top Center) */}
          <QuizPromptCard
            question={activeQuestion}
            quizType={quiz.quizType}
            onQuizTypeChange={quiz.setQuizType}
            charCount={quiz.charCount}
            onCharCountChange={quiz.setCharCount}
            showHint={quiz.showHint}
            onToggleHint={quiz.toggleHint}
            onNextQuestion={handleNextQuestion}
            availableVocabCount={quiz.availableVocabCount}
            reviewBadge={
              review.isActive && activeQuestion
                ? `复习 ${review.index + 1}/${review.total}`
                : undefined
            }
          />

          {/* Floating Deck Selector (Top Right) */}
          <DeckSelectorModal
            mode={deck.mode}
            onModeChange={deck.setMode}
            selectedIds={deck.selectedIds}
            onToggleChar={deck.toggleChar}
            onToggleRow={deck.toggleRow}
            onSelectAll={deck.selectAll}
            onDeselectAll={deck.deselectAll}
            isCharSelected={deck.isCharSelected}
            isRowAllSelected={deck.isRowAllSelected}
            selectedCount={deck.selectedCount}
            totalCount={deck.totalCount}
          />

          {/* Floating Check Button (Bottom Right) */}
          <CheckActionButton
            feedback={quiz.feedback}
            isLoading={isChecking}
            aiProgress={aiProgress}
            onCheck={handleCheck}
            onNext={handleNextQuestion}
            onRetry={handleRetry}
            onOverride={handleOverride}
          />
        </>
      )}

      {/* ===== 首页：假名卡片网格 ===== */}
      {view === "browse" && (
        <KanaBrowser
          onSelect={setStudyItem}
          onReview={goToReview}
          onListening={() => setListeningOpen(true)}
          onCards={() => setCardsOpen(true)}
          dueCount={review.dueCount}
        />
      )}

      {/* ===== 假名详情练习（覆盖层） ===== */}
      {studyItem && (
        <KanaStudy
          item={studyItem}
          onBack={() => setStudyItem(null)}
          onReview={goToReview}
          onListening={() => setListeningOpen(true)}
          onCards={() => setCardsOpen(true)}
        />
      )}

      {/* Listening Practice Modal */}
      <ListeningQuiz
        open={listeningOpen}
        onOpenChange={setListeningOpen}
        deckMode={deck.mode}
      />

      {/* Cards Modal */}
      <CardsModal open={cardsOpen} onOpenChange={setCardsOpen} />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-google-grey-900/90 dark:bg-google-grey-100/95 text-white dark:text-google-grey-900 text-xs font-medium shadow-lg select-none">
          {toast}
        </div>
      )}
    </main>
  );
}

export default App;