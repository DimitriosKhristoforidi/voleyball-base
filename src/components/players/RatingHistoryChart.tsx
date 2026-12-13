import { useLayoutEffect, useRef, useState } from "react";
import { ratingDomain } from "@/lib/ratingHistory";
import type { RatingHistoryPoint } from "@/types/domain";
import { formatDecimal } from "@/lib/number";

const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS_FULL = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
];

const HEIGHT = 168;
const PAD = { top: 16, right: 36, bottom: 26, left: 28 };

function monthLabel(month: string, full = false): string {
  const [y, m] = month.split("-").map(Number);
  return full ? `${MONTHS_FULL[m - 1]} ${y}` : MONTHS_SHORT[m - 1];
}

function formatRating(v: number): string {
  return formatDecimal(v);
}

/** Monthly rating line: one series, hover/tap shows the month's details. */
export function RatingHistoryChart({ points }: { points: RatingHistoryPoint[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(200, el.clientWidth));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [lo, hi] = ratingDomain(points.map((p) => p.rating));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  // Real month scale: a month without ratings leaves a visible gap.
  const idx = points.map((p) => {
    const [yy, mm] = p.month.split("-").map(Number);
    return yy * 12 + mm;
  });
  const span = Math.max(1, idx[idx.length - 1] - idx[0]);
  const x = (i: number) => PAD.left + ((idx[i] - idx[0]) / span) * plotW;
  // Hover zone of a point: halfway to its neighbours.
  const zone = (i: number) => {
    const left = i === 0 ? 0 : (x(i - 1) + x(i)) / 2;
    const right = i === points.length - 1 ? width : (x(i) + x(i + 1)) / 2;
    return { left, width: right - left };
  };
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * plotH;
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter(
    (t, _, all) => all.length <= 5 || (t - lo) % 2 === 0,
  );
  // Month labels: skip any that would sit closer than 36px to the previous one.
  const labelled = new Set<number>([points.length - 1]);
  let lastX = x(points.length - 1);
  for (let i = points.length - 2; i >= 0; i--) {
    if (lastX - x(i) >= 36) {
      labelled.add(i);
      lastX = x(i);
    }
  }
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(p.rating)}`).join("");
  const last = points.length - 1;
  const shown = active ?? last;

  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Рейтинг по месяцам: ${points.map((p) => `${monthLabel(p.month, true)} ${formatRating(p.rating)}`).join(", ")}`}
        className="block select-none"
        onMouseLeave={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t)}
              y2={y(t)}
              className="stroke-border"
              strokeWidth={1}
            />
            <text x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          labelled.has(i) ? (
            <text
              key={p.month}
              x={x(i)}
              y={HEIGHT - 6}
              textAnchor="middle"
              className="fill-muted text-[11px]"
            >
              {monthLabel(p.month)}
            </text>
          ) : null,
        )}
        {active != null && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={PAD.top}
            y2={HEIGHT - PAD.bottom}
            className="stroke-muted"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
        <path d={path} fill="none" className="stroke-foreground" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle
            key={p.month}
            cx={x(i)}
            cy={y(p.rating)}
            r={i === shown ? 5 : 4}
            className="fill-foreground stroke-card"
            strokeWidth={2}
          />
        ))}
        {active == null && (
          <text
            x={x(last) + 9}
            y={y(points[last].rating)}
            dy="0.35em"
            className="fill-foreground text-[12px] font-semibold tabular-nums"
          >
            {formatRating(points[last].rating)}
          </text>
        )}
        {points.map((p, i) => (
          <rect
            key={p.month}
            x={zone(i).left}
            y={0}
            width={zone(i).width}
            height={HEIGHT}
            fill="transparent"
            onMouseEnter={() => setActive(i)}
            onClick={() => setActive((cur) => (cur === i ? null : i))}
          />
        ))}
      </svg>
      {active != null && (
        <div
          className="pointer-events-none absolute top-0 rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-sm"
          style={{
            left: Math.min(Math.max(x(active) - 70, 0), width - 140),
            width: 140,
          }}
        >
          <div className="text-muted">{monthLabel(points[active].month, true)}</div>
          <div className="text-sm font-semibold tabular-nums">{formatRating(points[active].rating)}</div>
          <div className="text-muted">оценок: {points[active].count}</div>
        </div>
      )}
      <table className="sr-only">
        <caption>Рейтинг по месяцам</caption>
        <thead>
          <tr>
            <th>Месяц</th>
            <th>Рейтинг</th>
            <th>Оценок</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.month}>
              <td>{monthLabel(p.month, true)}</td>
              <td>{formatRating(p.rating)}</td>
              <td>{p.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
