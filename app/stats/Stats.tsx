"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicStatsResponse } from "../../lib/api-client";
import { getPublicStats } from "../../lib/api-client";
import { publicApiClient } from "../../lib/publicApiClient";
import Step from "../../components/Stats/step";

const MAX_HISTORY_POINTS = 300;

const seriesConfig = [
  { key: "connected", label: "Connected render nodes", color: "#60a5fa" },
  { key: "rendering", label: "Running render nodes", color: "#34d399" },
  { key: "jobs", label: "Jobs", color: "#fbbf24" },
  { key: "tasks", label: "Tasks", color: "#a78bfa" },
  { key: "sps", label: "SPS", color: "#f472b6" },
] as const;

type HistoryPoint = {
  timestamp: number;
  connected: number | null;
  rendering: number | null;
  jobs: number | null;
  tasks: number | null;
  sps: number | null;
};

const defaultStats: PublicStatsResponse = {
  nodes: {
    connected: 0,
    rendering: 0,
  },
  jobs: {
    queued: 0,
    running: 0,
  },
  tasks: {
    queued: 0,
    running: 0,
  },
  historical: {
    last24h: { completedJobs: 0, completedTasks: 0 },
    last7d: { completedJobs: 0, completedTasks: 0 },
    allTime: { completedJobs: 0, completedTasks: 0 },
  },
  totalSamplesPerSeconds: 0,
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-US").format(value);

const getActiveCount = (counts: PublicStatsResponse["jobs"]): number | null => {
  const queued = counts?.queued;
  const running = counts?.running;

  if (queued == null && running == null) {
    return null;
  }

  return (queued ?? 0) + (running ?? 0);
};

const buildHistoryPoint = (stats: PublicStatsResponse): HistoryPoint | null => {
  const connected = stats.nodes?.connected ?? null;
  const rendering = stats.nodes?.rendering ?? null;
  const jobs = getActiveCount(stats.jobs);
  const tasks = getActiveCount(stats.tasks);
  const sps = stats.totalSamplesPerSeconds ?? null;

  if (
    connected == null &&
    rendering == null &&
    jobs == null &&
    tasks == null &&
    sps == null
  ) {
    return null;
  }

  return {
    timestamp: Date.now(),
    connected: typeof connected === "number" ? connected : null,
    rendering: typeof rendering === "number" ? rendering : null,
    jobs: typeof jobs === "number" ? jobs : null,
    tasks: typeof tasks === "number" ? tasks : null,
    sps: typeof sps === "number" ? sps : null,
  };
};

type StatsProps = {
  initialStats?: PublicStatsResponse;
};

export default function Stats({ initialStats = defaultStats }: StatsProps) {
  const [stats, setStats] = useState<PublicStatsResponse>(initialStats);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tooltipX, setTooltipX] = useState<number | null>(null);
  const lastSampleTimeRef = useRef<number | null>(null);

  const appendHistoryPoint = (nextPoint: HistoryPoint) => {
    if (
      lastSampleTimeRef.current != null &&
      nextPoint.timestamp <= lastSampleTimeRef.current
    ) {
      return;
    }

    lastSampleTimeRef.current = nextPoint.timestamp;
    setHistory((current) => {
      if (
        current.length > 0 &&
        current[current.length - 1].timestamp >= nextPoint.timestamp
      ) {
        return current;
      }

      const next = [...current, nextPoint];
      return next.length > MAX_HISTORY_POINTS
        ? next.slice(next.length - MAX_HISTORY_POINTS)
        : next;
    });
  };

  useEffect(() => {
    let stale = false;

    async function loadStats() {
      try {
        const { data } = await getPublicStats({
          client: publicApiClient,
          throwOnError: false,
        });

        if (!stale && data) {
          setStats(data);

          const nextPoint = buildHistoryPoint(data);
          if (nextPoint) {
            appendHistoryPoint(nextPoint);
          }
        }
      } catch (err) {
        console.error("Fehler beim Laden der Stats:", err);
      }
    }

    const seedFromInitial = buildHistoryPoint(initialStats);
    if (seedFromInitial) {
      appendHistoryPoint(seedFromInitial);
    }

    loadStats();
    const interval = setInterval(loadStats, 10_000);
    return () => {
      stale = true;
      clearInterval(interval);
    };
  }, [initialStats]);

  const chartSeries = useMemo(() => {
    if (history.length === 0) {
      return [] as Array<{
        key: (typeof seriesConfig)[number]["key"];
        label: string;
        color: string;
        points: Array<{ x: number; y: number }>;
      }>;
    }

    const width = 640;
    const height = 260;
    const padding = { top: 16, right: 16, bottom: 26, left: 30 };

    return seriesConfig.map((series) => {
      const values = history
        .map((point) => point[series.key])
        .filter((value): value is number => value != null && value >= 0);

      if (values.length === 0) {
        return {
          ...series,
          points: [] as Array<{ x: number; y: number }>,
        };
      }

      const positiveValues = values.filter((value) => value > 0);
      const minValue =
        positiveValues.length > 0 ? Math.min(...positiveValues) : 1;
      const maxValue =
        positiveValues.length > 0 ? Math.max(...positiveValues) : 1;
      const lowerBound = 1;
      const effectiveMin = Math.min(lowerBound, minValue || 1);
      const effectiveMax = Math.max(25, maxValue || 25);

      const points = history.map((point, index) => {
        const rawValue = point[series.key];
        if (rawValue == null) {
          return null;
        }

        const x =
          padding.left +
          (history.length <= 1
            ? 0
            : (index / (history.length - 1)) *
              (width - padding.left - padding.right));

        const safeValue = Math.max(rawValue, 0);
        const normalizedValue =
          safeValue <= 0
            ? 0
            : (Math.log10(safeValue + 1) - Math.log10(effectiveMin + 1)) /
              (Math.log10(effectiveMax + 1) - Math.log10(effectiveMin + 1) ||
                1);

        const y =
          height -
          padding.bottom -
          normalizedValue * (height - padding.top - padding.bottom);

        return { x, y };
      });

      return {
        ...series,
        points: points.filter(
          (point): point is { x: number; y: number } => point != null,
        ),
      };
    });
  }, [history]);

  const pathMarkup = useMemo(() => {
    return chartSeries.map((series) => {
      const d = series.points
        .map(
          (point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`,
        )
        .join(" ");

      return { ...series, d };
    });
  }, [chartSeries]);

  const hoveredPoint = hoverIndex != null ? history[hoverIndex] : null;
  const hoverMarkerX =
    hoveredPoint && hoverIndex != null && chartSeries.length > 0
      ? (chartSeries[0].points[hoverIndex]?.x ?? null)
      : null;

  const formatTimestamp = (value: number) =>
    new Date(value).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="mb-6 text-2xl font-bold tracking-tight text-base-content sm:text-3xl">
        Statistics
      </h1>
      <div className="flex flex-col gap-4 mb-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-0 sm:overflow-hidden sm:rounded-box sm:bg-base-200 sm:shadow">
          <div className="stats bg-base-200 shadow sm:rounded-none sm:border-e sm:border-dashed sm:border-base-content/10 sm:shadow-none">
            <Step
              Title="Total samples / second"
              value={stats.totalSamplesPerSeconds ?? 0}
            />
          </div>
          <div className="stats stats-horizontal grid-cols-2 bg-base-200 shadow sm:col-span-2 sm:rounded-none sm:shadow-none">
            <Step
              Title="Connected render nodes"
              value={stats.nodes?.connected ?? 0}
            />
            <Step Title="Rendering nodes" value={stats.nodes?.rendering ?? 0} />
          </div>
        </div>
        <div className="stats stats-horizontal grid-cols-2 bg-base-200 shadow">
          <Step Title="Queued jobs" value={stats.jobs?.queued ?? 0} />
          <Step Title="Running jobs" value={stats.jobs?.running ?? 0} />
        </div>
        <div className="stats stats-horizontal grid-cols-2 bg-base-200 shadow">
          <Step Title="Queued tasks" value={stats.tasks?.queued ?? 0} />
          <Step Title="Running tasks" value={stats.tasks?.running ?? 0} />
        </div>
      </div>

      <div className="mb-8 rounded-xl bg-base-200 p-4 sm:p-6 shadow">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Live render activity</h2>
            <p className="mt-1 text-sm text-base-content/80">
              Updated from the public stats API. Jobs and tasks include queued
              and running work.
            </p>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-base-content/40 bg-base-100/40 text-sm text-base-content/80">
            Waiting for the first stats samples…
          </div>
        ) : (
          <>
            <div className="relative overflow-visible rounded-xl border border-base-300/80 bg-base-100/50 p-2">
              <svg
                viewBox="0 0 640 260"
                preserveAspectRatio="none"
                className="h-64 w-full"
                onMouseMove={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const relativeX = Math.min(
                    Math.max(event.clientX - rect.left, 0),
                    rect.width,
                  );
                  const ratio = rect.width === 0 ? 0 : relativeX / rect.width;

                  const nextIndex = Math.min(
                    history.length - 1,
                    Math.max(0, Math.round(ratio * (history.length - 1))),
                  );

                  setHoverIndex(nextIndex);
                  setTooltipX(Math.min(Math.max(relativeX, 0), rect.width));
                }}
                onMouseLeave={() => {
                  setHoverIndex(null);
                  setTooltipX(null);
                }}
              >
                <g>
                  {[0, 1, 2, 3, 4].map((step) => {
                    const y = 16 + (step * (260 - 42)) / 4;
                    return (
                      <line
                        key={step}
                        x1={30}
                        x2={624}
                        y1={y}
                        y2={y}
                        stroke="rgba(148,163,184,0.18)"
                        strokeDasharray="4 6"
                      />
                    );
                  })}
                </g>

                {pathMarkup.map((series) =>
                  series.points.length === 1 ? (
                    <circle
                      key={series.key}
                      cx={series.points[0].x}
                      cy={series.points[0].y}
                      r={3.5}
                      fill={series.color}
                    />
                  ) : (
                    <path
                      key={series.key}
                      d={series.d}
                      fill="none"
                      stroke={series.color}
                      strokeWidth={2.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  ),
                )}

                {hoverMarkerX != null && (
                  <line
                    x1={hoverMarkerX}
                    x2={hoverMarkerX}
                    y1={16}
                    y2={234}
                    stroke="rgba(255,255,255,0.2)"
                    strokeDasharray="4 6"
                  />
                )}
              </svg>

              {hoveredPoint && hoverIndex != null && tooltipX != null && (
                <div
                  className="pointer-events-none absolute top-3 z-10 -translate-x-1/2 rounded-lg border border-base-300/80 bg-slate-950/95 px-3 py-2 text-[11px] shadow-lg"
                  style={{
                    left: `${tooltipX}px`,
                  }}
                >
                  <div className="font-medium text-white">
                    {formatTimestamp(hoveredPoint.timestamp)}
                  </div>
                  <div className="mt-1 space-y-0.5 text-slate-200">
                    {seriesConfig.map((series) => {
                      const value = hoveredPoint[series.key];
                      return value == null ? null : (
                        <div
                          key={series.key}
                          className="flex items-center gap-2"
                        >
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: series.color }}
                          />
                          <span>{series.label}:</span>
                          <span className="font-medium text-white">
                            {formatNumber(Number(value))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              {seriesConfig.map((series) => (
                <div
                  key={series.key}
                  className="flex items-center gap-2 text-sm text-base-content/80"
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: series.color }}
                  />
                  <span>{series.label}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-end text-sm text-base-content/80">
              <span>
                {history.length > 1
                  ? `${formatTimestamp(history[0].timestamp)} → ${formatTimestamp(history[history.length - 1].timestamp)}`
                  : formatTimestamp(history[0].timestamp)}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="mb-8 rounded-xl bg-base-200 p-4 sm:p-6 shadow">
        <h2 className="text-lg font-semibold">Historical data</h2>
        <p className="mt-1 text-sm text-base-content/80">
          Completed jobs and tasks by completion time.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="table w-full">
            <caption className="sr-only">
              Completed jobs and tasks by period
            </caption>
            <thead className="text-sm text-base-content/80">
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="text-right">Completed jobs</th>
                <th scope="col" className="text-right">Completed tasks</th>
              </tr>
            </thead>
            <tbody>
              {([
                ["last24h", "Last 24 hours"],
                ["last7d", "Last 7 days"],
                ["allTime", "All time"],
              ] as const).map(([key, label]) => {
                const period = stats.historical?.[key];
                return (
                  <tr key={key}>
                    <th scope="row" className="font-medium">{label}</th>
                    <td className="text-right tabular-nums">
                      {period?.completedJobs != null
                        ? formatNumber(period.completedJobs)
                        : "—"}
                    </td>
                    <td className="text-right tabular-nums">
                      {period?.completedTasks != null
                        ? formatNumber(period.completedTasks)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-center gap-3 text-sm text-base-content/80">
        <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
        </span>
        <span>Stats are updated every 10 seconds.</span>
      </div>
    </div>
  );
}
