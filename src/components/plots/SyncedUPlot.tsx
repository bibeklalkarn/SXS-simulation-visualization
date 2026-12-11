"use client";
import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { useSimStore } from "@/store/useSimStore";
import type { Series } from "@/lib/plotData";

interface Props {
  x: Float64Array;           // t - t_peak
  series: Series[];
  tPeak: number;
  /** x values are (t - t_peak) * tScale; the playhead and scrubbing convert back to simulation time. */
  tScale?: number;
  xLabel?: string;
  height?: number;
  yLabel?: string;
  y2Label?: string;
}

const AXIS = { stroke: "#9ca3af", grid: { stroke: "rgba(255,255,255,0.07)", width: 1 }, ticks: { stroke: "rgba(255,255,255,0.15)", width: 1 } };

/** uPlot panel with a 60 FPS playhead (DOM overlay, no chart redraw) and drag-to-scrub. */
export function SyncedUPlot({ x, series, tPeak, tScale = 1, xLabel, height = 160, yLabel, y2Label }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const hasY2 = series.some((s) => s.axis === "y2");
    const opts: uPlot.Options = {
      width: el.clientWidth || 300,
      height,
      legend: { show: false },
      cursor: { drag: { x: false, y: false, setScale: false }, points: { show: false }, y: false },
      select: { show: false, left: 0, top: 0, width: 0, height: 0 },
      scales: { x: { time: false }, y: { auto: true }, y2: { auto: true } },
      axes: [
        { ...AXIS, size: xLabel ? 38 : 26, font: "10px sans-serif", label: xLabel, labelFont: "10px sans-serif", labelSize: 12 },
        { ...AXIS, scale: "y", size: 46, font: "10px sans-serif", label: yLabel, labelFont: "10px sans-serif", labelSize: 14 },
        ...(hasY2 ? [{ ...AXIS, scale: "y2", side: 1, size: 46, font: "10px sans-serif", grid: { show: false }, label: y2Label, labelFont: "10px sans-serif", labelSize: 14 }] : []),
      ],
      series: [
        {},
        ...series.map((s) => ({
          label: s.label, stroke: s.color, width: 1.5, scale: s.axis, dash: s.dash ? [5, 4] : undefined, points: { show: false }, spanGaps: false,
        })),
      ],
    };
    // uPlot marks gaps with null (NaN would poison its auto-range when a series starts with a gap)
    const gapped = series.map((s) => Array.from(s.data, (v) => (Number.isNaN(v) ? null : v)));
    const u = new uPlot(opts, [x, ...gapped] as uPlot.AlignedData, el);

    // playhead overlay
    const head = document.createElement("div");
    head.style.cssText = "position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:rgba(255,255,255,.85);pointer-events:none;box-shadow:0 0 6px rgba(120,220,255,.9)";
    u.over.appendChild(head);
    u.over.style.touchAction = "none";
    u.over.style.cursor = "ew-resize";

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const left = u.valToPos((useSimStore.getState().time - tPeak) * tScale, "x");
      const w = u.over.clientWidth;
      head.style.display = left >= 0 && left <= w ? "block" : "none";
      head.style.left = `${left}px`;
    };
    raf = requestAnimationFrame(loop);

    // drag to scrub: pause while dragging, restore afterwards
    let dragging = false, wasPlaying = false;
    const seek = (e: PointerEvent) => {
      const px = e.clientX - u.over.getBoundingClientRect().left;
      useSimStore.getState().setTime(u.posToVal(px, "x") / tScale + tPeak);
    };
    const down = (e: PointerEvent) => {
      dragging = true;
      wasPlaying = useSimStore.getState().playing;
      useSimStore.getState().setPlaying(false);
      u.over.setPointerCapture(e.pointerId);
      seek(e);
    };
    const move = (e: PointerEvent) => { if (dragging) seek(e); };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      u.over.releasePointerCapture(e.pointerId);
      if (wasPlaying) useSimStore.getState().setPlaying(true);
    };
    u.over.addEventListener("pointerdown", down);
    u.over.addEventListener("pointermove", move);
    u.over.addEventListener("pointerup", up);
    u.over.addEventListener("pointercancel", up);

    const ro = new ResizeObserver(() => u.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      u.destroy();
    };
  }, [x, series, tPeak, tScale, xLabel, height, yLabel, y2Label]);

  return <div ref={host} className="w-full" />;
}
