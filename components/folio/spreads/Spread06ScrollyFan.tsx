import { useEffect, useRef, useState } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { LimitingFanPackage } from "@/lib/analytics/folio";
import { formatFixed } from "@/lib/wizard/format";

type ScrollyMode = "all" | "worst1" | "guardband" | "fastest";

export function Spread06ScrollyFan({
  fanPackage,
  gaugeUncertaintyMm,
  onSelectCml,
}: {
  fanPackage: LimitingFanPackage;
  gaugeUncertaintyMm: number;
  onSelectCml: (cmlId: string) => void;
}) {
  const [activeStep, setActiveStep] = useState<ScrollyMode>("all");
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();
  const stepRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const { geometry, series } = fanPackage;

  const fastestIndex = series.reduce((bestIdx, s, idx) => {
    const bestRate = series[bestIdx]?.governingRateMmYr ?? -1;
    const rate = s.governingRateMmYr ?? -1;
    return rate > bestRate ? idx : bestIdx;
  }, 0);

  const steps: Array<{
    id: ScrollyMode;
    numeral: string;
    title: string;
    body: string;
  }> = [
    {
      id: "all",
      numeral: "STEP 01",
      title: "Five most limiting CML trajectories",
      body: "Plots the five lowest historical-minimum CMLs on one shared time and thickness axis with 10-year linear degradation forecasts.",
    },
    {
      id: "worst1",
      numeral: "STEP 02",
      title: `Most critical location (${series[0]?.cmlId ?? "—"})`,
      body: "Isolates the single lowest-margin CML so its trajectory and t-required crossing date stand clear of overlapping series.",
    },
    {
      id: "guardband",
      numeral: "STEP 03",
      title: `Gauge uncertainty guardband (±${formatFixed(gaugeUncertaintyMm, 2)} mm)`,
      body: "Highlights the RE-CHECK zone immediately above t-required where instrument tolerance overlaps code retirement limits.",
    },
    {
      id: "fastest",
      numeral: "STEP 04",
      title: `Highest corrosion velocity (${series[fastestIndex]?.cmlId ?? "—"})`,
      body: "Emphasizes the location losing wall thickness fastest per year, governing inspection-interval halving.",
    },
  ];

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute("data-step-id") as ScrollyMode | null;
            if (id) setActiveStep(id);
          }
        }
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: 0.2 },
    );

    for (const el of Object.values(stepRefs.current)) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const strokePalette = [
    "var(--vermilion)",
    "var(--magenta)",
    "var(--violet)",
    "var(--ink)",
    "var(--ink-3)",
  ];

  return (
    <section
      id="spread-06"
      className="spread spread--spined"
      aria-labelledby="spread-06-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 06 · STICKY DEGRADATION FAN NARRATIVE</p>
            <h2 id="spread-06-title" className="headline-h2">
              How limiting locations converge.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Step through or scroll past the four analytical lenses below; the shared fan plot
              updates smoothly to isolate the governing engineering limit.
            </p>

            <div className="scrolly-steps" role="group" aria-label="Analytical lenses">
              {steps.map((step) => {
                const isActive = activeStep === step.id;
                return (
                  <button
                    key={step.id}
                    ref={(el) => {
                      stepRefs.current[step.id] = el;
                    }}
                    data-step-id={step.id}
                    type="button"
                    onClick={() => setActiveStep(step.id)}
                    className={`scrolly-step ${isActive ? "is-active" : ""}`}
                    aria-pressed={isActive}
                  >
                    <span className="micro-upper">{step.numeral}</span>
                    <span className="scrolly-step-title">{step.title}</span>
                    <span className="scrolly-step-body">{step.body}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="page-right">
            <div className="scrolly-sticky">
              <div className="controls-row">
                <span className="micro-upper">Shared Multi-CML Fan Plot</span>
                <span className="mono-meta">{series.length} limiting series</span>
              </div>

              {geometry.series.length > 0 ? (
                <svg
                  viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                  className="w-full"
                  role="img"
                  aria-label="Multi-CML degradation fan plot"
                >
                  {/* t_required + gauge uncertainty guardbands */}
                  {geometry.bands.map((band, bIdx) => {
                    const yTop = Math.min(band.yTop, band.yBottom);
                    const bandH = Math.max(2, Math.abs(band.yBottom - band.yTop));
                    return (
                      <g key={`${band.tRequiredMm}-${bIdx}`}>
                        <rect
                          x={geometry.padding.left}
                          y={yTop}
                          width={geometry.width - geometry.padding.left - geometry.padding.right}
                          height={bandH}
                          fill="var(--vermilion-tint)"
                          opacity={activeStep === "guardband" ? 0.55 : 0.25}
                        />
                        <line
                          x1={geometry.padding.left}
                          y1={band.yBottom}
                          x2={geometry.width - geometry.padding.right}
                          y2={band.yBottom}
                          stroke="var(--vermilion-ink)"
                          strokeWidth={activeStep === "guardband" ? 2.2 : 1.2}
                          strokeDasharray="5 4"
                        />
                      </g>
                    );
                  })}

                  {/* Series */}
                  {geometry.series.map((s, idx) => {
                    const isEmphasized =
                      activeStep === "all" ||
                      activeStep === "guardband" ||
                      (activeStep === "worst1" && idx === 0) ||
                      (activeStep === "fastest" && idx === fastestIndex);
                    const color = strokePalette[idx % strokePalette.length];
                    const opacity = isEmphasized ? 1 : 0.16;
                    const rate = series[idx]?.governingRateMmYr;

                    return (
                      <g
                        key={s.cmlId}
                        opacity={opacity}
                        className="cursor-pointer transition-opacity"
                        onClick={() => onSelectCml(s.cmlId)}
                        onMouseEnter={(e) =>
                          showTooltip(
                            {
                              category: `Rank #${idx + 1} Limiting CML`,
                              value: s.cmlId,
                              subtitle: `CR: ${rate !== null && rate !== undefined ? `${formatFixed(rate, 3)} mm/yr` : "—"} · t-req: ${formatFixed(s.tRequiredMm, 2)} mm`,
                            },
                            e.clientX,
                            e.clientY,
                          )
                        }
                        onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                        onMouseLeave={hideTooltip}
                      >
                        <path d={s.historyPath} fill="none" stroke={color} strokeWidth={isEmphasized ? 2.5 : 1.5} />
                        <path
                          d={s.trajectoryPath}
                          fill="none"
                          stroke={color}
                          strokeWidth="1.8"
                          strokeDasharray="4 4"
                        />
                        {s.dataPoints.map((pt, pIdx) => (
                          <circle key={pIdx} cx={pt.x} cy={pt.y} r="3" fill={color} />
                        ))}
                        {s.interceptPoint ? (
                          <circle
                            cx={s.interceptPoint.x}
                            cy={s.interceptPoint.y}
                            r="4.5"
                            fill="var(--vermilion)"
                            stroke="var(--paper)"
                            strokeWidth="1"
                          />
                        ) : null}
                      </g>
                    );
                  })}

                  {/* Axes */}
                  <line
                    x1={geometry.padding.left}
                    y1={geometry.height - geometry.padding.bottom}
                    x2={geometry.width - geometry.padding.right}
                    y2={geometry.height - geometry.padding.bottom}
                    stroke="var(--ink)"
                  />
                  <line
                    x1={geometry.padding.left}
                    y1={geometry.padding.top}
                    x2={geometry.padding.left}
                    y2={geometry.height - geometry.padding.bottom}
                    stroke="var(--ink)"
                  />

                  {geometry.xTicks.map((t, idx) => (
                    <text key={idx} x={t.x} y={t.y} textAnchor="middle" className="svg-micro">
                      {t.label}
                    </text>
                  ))}
                  {geometry.yTicks.map((t, idx) => (
                    <text key={idx} x={t.x} y={t.y + 4} textAnchor="end" className="svg-micro">
                      {t.label}
                    </text>
                  ))}
                </svg>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                {series.map((s, idx) => (
                  <button
                    key={s.cmlId}
                    type="button"
                    onClick={() => onSelectCml(s.cmlId)}
                    className="inline-flex items-center gap-1.5 border border-[var(--rule)] bg-[var(--paper-raised)] px-2 py-1 hover:border-[var(--ink)]"
                  >
                    <span
                      className="inline-block h-2.5 w-2.5"
                      style={{ backgroundColor: strokePalette[idx % strokePalette.length] }}
                    />
                    <span className="font-mono break-words text-[var(--ink)]">{s.cmlId}</span>
                  </button>
                ))}
              </div>

              <FolioFigureCaption
                figureNumber="06"
                title="Shared-scale degradation fan for top-5 limiting CMLs"
                sourceNote="Matches PDF executive vector chart geometry via calcFanPlotGeometry."
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
