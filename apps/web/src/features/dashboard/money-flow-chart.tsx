import { useMemo } from "react";
import { Activity } from "lucide-react";

import type { Transfer } from "../../types/transfer";
import { useI18n } from "../../lib/i18n";

const DAYS = 14;
const WIDTH = 520;
const HEIGHT = 300;
const PADDING = { top: 18, right: 12, bottom: 28, left: 40 };

const compactFormatter = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const dayFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
});

interface MoneyFlowChartProps {
  transfers: Transfer[];
}

export function MoneyFlowChart({ transfers }: MoneyFlowChartProps) {
  const { t } = useI18n();
  const series = useMemo(() => {
    const currency = transfers.some((transfer) => transfer.currency === "IDR")
      ? "IDR"
      : "USD";

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const points = Array.from({ length: DAYS }, (_, index) => {
      const date = new Date(today);
      date.setDate(date.getDate() - (DAYS - 1 - index));

      return { date, total: 0 };
    });

    const start = points[0].date.getTime();
    const dayMs = 86_400_000;

    for (const transfer of transfers) {
      if (transfer.currency !== currency) {
        continue;
      }

      const createdAt = new Date(transfer.createdAt);
      createdAt.setHours(0, 0, 0, 0);

      const index = Math.round((createdAt.getTime() - start) / dayMs);

      if (index >= 0 && index < DAYS) {
        points[index].total += Number(transfer.amount);
      }
    }

    const totals = points.map((point) => point.total);
    const max = Math.max(...totals);
    const peakIndex = totals.indexOf(max);

    return {
      currency,
      points,
      totals,
      max,
      peakIndex: max > 0 ? peakIndex : -1,
    };
  }, [transfers]);

  const innerWidth = WIDTH - PADDING.left - PADDING.right;
  const innerHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const baseline = PADDING.top + innerHeight;
  const yMax = series.max > 0 ? series.max * 1.18 : 1;

  const x = (index: number) =>
    PADDING.left + (index * innerWidth) / (DAYS - 1);
  const y = (value: number) => baseline - (value / yMax) * innerHeight;

  const prefix = series.currency === "IDR" ? "Rp " : "$";

  if (series.max === 0) {
    return (
      <div className="sp-chart-empty">
        <Activity size={22} strokeWidth={1.7} />
        <strong>{t("No transfer activity yet")}</strong>
        <span>{t("Your transfer volume will appear here.")}</span>
      </div>
    );
  }

  const linePoints = series.points
    .map((point, index) => `${x(index)},${y(point.total)}`)
    .join(" ");

  const areaPoints = [
    `${x(0)},${baseline}`,
    ...series.points.map(
      (point, index) => `${x(index)},${y(point.total)}`,
    ),
    `${x(DAYS - 1)},${baseline}`,
  ].join(" ");

  const peakValue = series.totals[series.peakIndex];
  const peakX = x(series.peakIndex);
  const peakY = y(peakValue);

  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const ratio = index / 4;
    const value = yMax * (1 - ratio);

    return {
      y: PADDING.top + innerHeight * ratio,
      label: compactFormatter.format(Math.round(value)),
    };
  });

  return (
    <div className="sp-chart">
      <div className="sp-chart-plot">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={t("Transfer volume over the last {days} days in {currency}", { days: DAYS, currency: series.currency })}
        >
          <defs>
            <linearGradient id="sp-flow-fill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                style={{
                  stopColor: "var(--chart-line)",
                  stopOpacity: "var(--chart-area-opacity)",
                }}
              />
              <stop
                offset="100%"
                style={{ stopColor: "var(--chart-line)", stopOpacity: 0 }}
              />
            </linearGradient>
          </defs>

          {gridLines.map((line) => (
            <g key={line.y}>
              <line
                className="sp-chart-grid"
                x1={PADDING.left}
                x2={WIDTH - PADDING.right}
                y1={line.y}
                y2={line.y}
              />
              <text
                className="sp-chart-y-label"
                x={PADDING.left - 10}
                y={line.y + 3}
                textAnchor="end"
              >
                {line.label}
              </text>
            </g>
          ))}

          <polygon className="sp-chart-area" points={areaPoints} />

          <polyline className="sp-chart-line" points={linePoints} />

          {series.peakIndex >= 0 && (
            <>
              <line
                className="sp-chart-guide"
                x1={peakX}
                x2={peakX}
                y1={PADDING.top}
                y2={baseline}
              />
              <circle className="sp-chart-point" cx={peakX} cy={peakY} r={4} />
            </>
          )}

          {series.points.map((point, index) => {
            if (index % 3 !== 0 && index !== DAYS - 1) {
              return null;
            }

            return (
              <text
                key={point.date.toISOString()}
                className="sp-chart-x-label"
                x={x(index)}
                y={HEIGHT - 8}
                textAnchor="middle"
              >
                {dayFormatter.format(point.date)}
              </text>
            );
          })}
        </svg>

        {series.peakIndex >= 0 && (
          <span
            className="sp-chart-tooltip"
            style={{
              left: `${(peakX / WIDTH) * 100}%`,
              top: `${(peakY / HEIGHT) * 100}%`,
            }}
          >
            +{prefix}
            {compactFormatter.format(Math.round(peakValue))}
          </span>
        )}
      </div>
    </div>
  );
}
