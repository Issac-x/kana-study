import {
  useRef,
  useEffect,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from "react";
import type { Stroke } from "@/components/DrawingCanvas";

export interface PracticePadRef {
  clear: () => void;
  getStrokes: () => Stroke[];
  hasStrokes: () => boolean;
}

export interface PracticePadProps {
  className?: string;
}

/**
 * 有界手写练习画布（详情页单字练习用）。
 * 支持 Pen/橡皮/撤销/清空，DPR 自适应，暗色模式适配。
 * 与全屏 DrawingCanvas 不同，本组件填满父容器（建议父级给 aspect-square）。
 */
export const PracticePad = forwardRef<PracticePadRef, PracticePadProps>(
  function PracticePad(_props, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);

    const isDrawing = useRef(false);
    const currentStroke = useRef<Stroke | null>(null);
    const lastPoint = useRef<{ x: number; y: number } | null>(null);
    const strokesRef = useRef<Stroke[]>([]);
    const historyRef = useRef<Stroke[][]>([[]]);
    const histIdxRef = useRef(0);

    const getPenColor = () =>
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "#e8eaed"
        : "#202124";

    const setupCtx = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      return { ctx, dpr };
    }, []);

    const redraw = useCallback(
      (strokes: Stroke[]) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const setup = setupCtx();
        if (!setup) return;
        const { ctx, dpr } = setup;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const color = getPenColor();
        for (const s of strokes) {
          if (!s.points.length) continue;
          ctx.strokeStyle = s.color || color;
          ctx.fillStyle = s.color || color;
          if (s.points.length === 1) {
            const p = s.points[0];
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.width / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            for (let i = 1; i < s.points.length; i++) {
              const prev = s.points[i - 1];
              const curr = s.points[i];
              ctx.lineWidth = curr.width;
              ctx.beginPath();
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(curr.x, curr.y);
              ctx.stroke();
            }
          }
        }
      },
      [setupCtx],
    );

    const resize = useCallback(() => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      redraw(strokesRef.current);
    }, [redraw]);

    useEffect(() => {
      resize();
      window.addEventListener("resize", resize);
      const ro = new ResizeObserver(resize);
      if (wrapRef.current) ro.observe(wrapRef.current);
      return () => {
        window.removeEventListener("resize", resize);
        ro.disconnect();
      };
    }, [resize]);

    const pushHistory = useCallback(() => {
      const cur = strokesRef.current;
      const next = [...historyRef.current.slice(0, histIdxRef.current + 1), cur];
      historyRef.current = next;
      histIdxRef.current = next.length - 1;
    }, []);

    const clear = useCallback(() => {
      strokesRef.current = [];
      pushHistory();
      redraw([]);
    }, [pushHistory, redraw]);

    const undo = useCallback(() => {
      if (histIdxRef.current <= 0) return;
      histIdxRef.current -= 1;
      strokesRef.current = historyRef.current[histIdxRef.current];
      redraw(strokesRef.current);
    }, [redraw]);

    useImperativeHandle(
      ref,
      () => ({
        clear,
        getStrokes: () => strokesRef.current,
        hasStrokes: () => strokesRef.current.length > 0,
      }),
      [clear],
    );

    const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const pressure = Math.max(e.pressure, 0.25);
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        width: 3 + pressure * 4,
      };
    };

    const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 5) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);
      const setup = setupCtx();
      if (!setup) return;
      const pt = getPoint(e);
      lastPoint.current = pt;
      isDrawing.current = true;
      currentStroke.current = { points: [pt] };
      const { ctx } = setup;
      ctx.fillStyle = getPenColor();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.width / 2, 0, Math.PI * 2);
      ctx.fill();
    };

    const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawing.current || !lastPoint.current || !currentStroke.current) return;
      const setup = setupCtx();
      if (!setup) return;
      const { ctx } = setup;
      const pt = getPoint(e);
      currentStroke.current.points.push(pt);
      ctx.strokeStyle = getPenColor();
      ctx.lineWidth = pt.width;
      ctx.beginPath();
      ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      lastPoint.current = pt;
    };

    const onUp = () => {
      if (!isDrawing.current) return;
      isDrawing.current = false;
      lastPoint.current = null;
      if (currentStroke.current && currentStroke.current.points.length > 0) {
        strokesRef.current = [...strokesRef.current, currentStroke.current];
        currentStroke.current = null;
        pushHistory();
      }
    };

    return (
      <div
        ref={wrapRef}
        className={
          _props.className ??
          "relative w-full h-full rounded-2xl overflow-hidden bg-google-grey-50 dark:bg-google-grey-900 border-2 border-dashed border-google-grey-300 dark:border-google-grey-600"
        }
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          style={{ touchAction: "none" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
          onPointerCancel={onUp}
        />
        {/* 撤销/清空浮动按钮 */}
        <div className="absolute bottom-1.5 right-1.5 flex gap-1">
          <button
            type="button"
            onClick={undo}
            aria-label="撤销"
            className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/80 dark:bg-google-grey-800/80 text-google-grey-600 dark:text-google-grey-300 text-xs font-medium shadow-sm"
          >
            撤
          </button>
          <button
            type="button"
            onClick={clear}
            aria-label="清空"
            className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/80 dark:bg-google-grey-800/80 text-google-grey-600 dark:text-google-grey-300 text-xs font-medium shadow-sm"
          >
            清
          </button>
        </div>
      </div>
    );
  },
);