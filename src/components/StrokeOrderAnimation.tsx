import * as React from "react";
import { cn } from "@/lib/utils";
import { UndoIcon } from "@/components/Icon";

/**
 * 假名笔顺动画（参考用，不参与判定）。
 * 数据来自 app/public/stroke-medians.json（提取自 @k1low/hanzi-writer-data-jp）。
 * 格式: { [codePoint]: { strokes: string[], medians: number[][][] } }
 *   strokes  = 每笔的轮廓路径（用于浅色底字参考）
 *   medians  = 每笔的中线点列 [[x,y],...]（1024 viewBox），沿中线逐笔动画=真实笔顺
 */
interface KanaStrokeData {
  strokes: string[];
  medians: number[][][];
}
type StrokeData = Record<string, KanaStrokeData>;

let cachedData: StrokeData | null = null;
let loadPromise: Promise<StrokeData> | null = null;

function loadStrokeData(): Promise<StrokeData> {
  if (!loadPromise) {
    loadPromise = fetch(`${import.meta.env.BASE_URL}stroke-medians.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`stroke-medians.json ${res.status}`);
        return res.json() as Promise<StrokeData>;
      })
      .then((data) => {
        cachedData = data;
        return data;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

/** 将中线点列转为 SVG 路径（M/L 折线）。单点退化为小线段以可描边。 */
function medianToPath(points: number[][]): string {
  if (!points || points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y} L ${x + 1} ${y}`;
  }
  return points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`)
    .join(" ");
}

interface Props {
  characters: string[];
  size?: number;
  className?: string;
}

export function StrokeOrderAnimation({ characters, size = 120, className }: Props) {
  const [data, setData] = React.useState<StrokeData | null>(cachedData);
  const [loadError, setLoadError] = React.useState(false);
  const [playNonce, setPlayNonce] = React.useState(0);
  const svgRefs = React.useRef<(SVGSVGElement | null)[]>([]);

  React.useEffect(() => {
    let alive = true;
    loadStrokeData()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // 数据或题目变化时重排动画：沿中线逐笔描边
  React.useLayoutEffect(() => {
    if (!data) return;
    svgRefs.current.forEach((svg) => {
      if (!svg) return;
      const paths = svg.querySelectorAll<SVGPathElement>("path[data-anim]");
      let cursor = 0.15; // 首笔前起始停顿（秒）
      paths.forEach((p) => {
        const len = p.getTotalLength();
        const duration = Math.min(1.1, Math.max(0.35, len / 700));
        p.style.strokeDasharray = `${len}`;
        p.style.strokeDashoffset = `${len}`;
        p.style.animation = `so-draw ${duration}s linear ${cursor}s forwards`;
        cursor += duration + 0.18; // 笔画间停顿
      });
    });
  }, [data, characters, playNonce]);

  const replay = React.useCallback(() => setPlayNonce((n) => n + 1), []);

  if (loadError) {
    return (
      <div className={cn("text-[11px] text-google-grey-500 dark:text-google-grey-400", className)}>
        笔顺数据加载失败
      </div>
    );
  }
  if (!data) {
    return (
      <div className={cn("text-[11px] text-google-grey-400", className)}>笔顺加载中…</div>
    );
  }

  return (
    <div className={cn("flex flex-col items-center gap-1", className)}>
      <style>{`@keyframes so-draw { to { stroke-dashoffset: 0; } }`}</style>
      <div className="flex items-center justify-center gap-2">
        {characters.map((ch, ci) => {
          const entry = data[String(ch.codePointAt(0) ?? 0)];
          if (!entry || !entry.medians || entry.medians.length === 0) {
            return (
              <div
                key={ci}
                className="flex items-center justify-center rounded-xl bg-google-grey-50 dark:bg-google-grey-900 border border-google-grey-200/60 dark:border-google-grey-700/60"
                style={{ width: size, height: size }}
              >
                <span className="font-japanese text-2xl text-google-grey-400">{ch}</span>
              </div>
            );
          }
          return (
            <div
              key={`${ci}-${playNonce}`}
              className="rounded-xl bg-white dark:bg-google-grey-900 border border-google-grey-200/60 dark:border-google-grey-700/60 overflow-hidden"
              style={{ width: size, height: size }}
            >
              <svg
                ref={(el) => {
                  svgRefs.current[ci] = el;
                }}
                viewBox="0 0 1024 1024"
                width="100%"
                height="100%"
                role="img"
                aria-label={`${ch} 笔顺动画`}
              >
                {/* 浅色轮廓底字（参考） */}
                {entry.strokes.map((d, pi) => (
                  <path
                    key={`o${pi}`}
                    d={d}
                    fill="none"
                    stroke="currentColor"
                    className="text-google-grey-200 dark:text-google-grey-700"
                    strokeWidth={48}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {/* 中线逐笔动画（真实笔顺） */}
                {entry.medians.map((pts, mi) => (
                  <path
                    key={`m${mi}`}
                    data-anim="1"
                    d={medianToPath(pts)}
                    fill="none"
                    stroke="#4285f4"
                    strokeWidth={72}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={replay}
          title="重播笔顺"
          aria-label="重播笔顺"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-google-grey-600 dark:text-google-grey-300 bg-google-grey-100 dark:bg-google-grey-800 hover:bg-google-grey-200 dark:hover:bg-google-grey-700 transition-colors cursor-pointer"
        >
          <UndoIcon className="w-3 h-3" />
          重播
        </button>
        <span className="text-[10px] text-google-grey-400 dark:text-google-grey-500">
          按笔顺依次书写，仅供参考
        </span>
      </div>
    </div>
  );
}