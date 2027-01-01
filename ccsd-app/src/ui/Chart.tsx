import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { useApp } from '../core/store';
import { compact, fmt, sgn } from '../core/util';
import { rtl } from '../core/i18n';

echarts.use([BarChart, LineChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
type Ink = Record<'ink' | 'ink2' | 'ink3' | 'line' | 'card' | 's1' | 's2' | 's3' | 's4' | 'ok' | 'bad' | 'mutbar', string>;
const ink = () => { const s = getComputedStyle(document.documentElement); return Object.fromEntries(['ink', 'ink2', 'ink3', 'line', 'card', 's1', 's2', 's3', 's4', 'ok', 'bad', 'mutbar'].map(k => [k, s.getPropertyValue('--' + k).trim()])) as Ink; };

export function Chart({ option, height = 260, label, onPick, k }: { option: (c: Ink) => any; height?: number | string; label: string; onPick?: (index: number) => void; /** redraw key */ k: unknown }) {
  const box = useRef<HTMLDivElement>(null), inst = useRef<echarts.ECharts | null>(null), pick = useRef(onPick); pick.current = onPick;
  useApp(); const theme = document.documentElement.dataset.theme + document.documentElement.lang;
  useEffect(() => {
    const c = inst.current = echarts.init(box.current!, null, { renderer: 'canvas' }); let alive = true;
    void document.fonts.ready.then(() => { if (alive) c.resize(); });
    c.getZr().on('click', e => { const p = c.convertFromPixel('grid', [e.offsetX, e.offsetY]); if (p && c.containPixel('grid', [e.offsetX, e.offsetY])) pick.current?.(Math.round(p[0])); });
    const ro = new ResizeObserver(() => c.resize()); ro.observe(box.current!);
    return () => { alive = false; ro.disconnect(); c.dispose(); inst.current = null; };
  }, []);
  useEffect(() => {
    const c = ink(), base = {
      animation: !calm, animationDuration: 450, textStyle: { fontFamily: 'IBM Plex Sans Arabic, sans-serif', color: c.ink2 },
      grid: { left: 8, right: 12, top: 16, bottom: 4, containLabel: true },
      tooltip: { trigger: 'axis', confine: true, backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.ink, fontSize: 13, fontFamily: 'IBM Plex Sans Arabic' }, extraCssText: `direction:${rtl() ? 'rtl' : 'ltr'};border-radius:10px;box-shadow:0 8px 24px #0002`, axisPointer: { lineStyle: { color: c.ink3 }, shadowStyle: { color: c.ink + '0d' } }, valueFormatter: (v: any) => fmt(v) },
    };
    inst.current?.setOption({ ...base, ...option(c) }, true);
  }, [JSON.stringify(k), theme]);
  return <div ref={box} className="chart" style={{ height, cursor: onPick ? 'pointer' : undefined }} role="img" aria-label={label} dir="ltr" />;
}
export const axes = (c: Ink, cats: string[], opt: { rotate?: number; zero?: boolean } = {}) => ({
  xAxis: { type: 'category', data: cats, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false }, axisLabel: { color: c.ink3, fontSize: 11, hideOverlap: true, rotate: opt.rotate ?? 0 } },
  yAxis: { type: 'value', scale: !opt.zero, splitNumber: 4, axisLabel: { color: c.ink3, fontSize: 11, formatter: compact }, splitLine: { lineStyle: { color: c.line } } },
});
const barR = (v: number) => (v < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0]);

/** Opening → movements → closing. Each bar starts where the previous one ended. */
export function Waterfall({ steps, height = 260, label }: { steps: { l: string; v: number; total?: boolean }[]; height?: number; label: string }) {
  let run = 0;
  const segs = steps.map(s => { const from = s.total ? 0 : run; run = s.total ? s.v : run + s.v; return { ...s, from, to: run }; });
  return <Chart k={steps} height={height} label={label} option={c => ({
    ...axes(c, steps.map(s => s.l), { zero: true }),
    xAxis: { ...axes(c, steps.map(s => s.l)).xAxis, axisLabel: { color: c.ink2, fontSize: 11, interval: 0, lineHeight: 15, formatter: (s: string) => s.replace(' ', '\n') } },
    grid: { left: 8, right: 8, top: 26, bottom: 4, containLabel: true },
    tooltip: { show: true, trigger: 'item', confine: true, backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.ink }, formatter: (p: any) => { const s = segs[p.dataIndex]; return `${s.l}<br><b dir="ltr">${s.total ? fmt(s.v) : sgn(s.v)}</b>${s.total ? '' : ` → <span dir="ltr">${fmt(s.to)}</span>`}`; } },
    series: [{
      // two stacks: positive part and negative part, so a balance that crosses zero is still drawn correctly
      type: 'bar', stack: 'p', silent: true, itemStyle: { color: 'transparent' }, barWidth: '58%', data: segs.map(s => Math.max(0, Math.min(s.from, s.to))),
    }, {
      type: 'bar', stack: 'p', barWidth: '58%', data: segs.map(s => ({ value: Math.max(0, Math.max(s.from, s.to)) - Math.max(0, Math.min(s.from, s.to)), itemStyle: { color: s.total ? c.ink2 : s.v < 0 ? c.s1 : c.ok, borderRadius: 4 } })),
      label: { show: true, position: 'top', color: c.ink, fontWeight: 600, fontSize: 12, formatter: (p: any) => { const s = segs[p.dataIndex]; return s.to < 0 && s.from <= 0 ? '' : s.total ? compact(s.v) : s.v ? (s.v > 0 ? '+' : '') + compact(s.v) : '0'; } },
    }, { type: 'bar', stack: 'p', silent: true, itemStyle: { color: 'transparent' }, data: segs.map(s => Math.min(0, Math.max(s.from, s.to))) },
    { type: 'bar', stack: 'p', data: segs.map(s => ({ value: Math.min(0, Math.min(s.from, s.to)) - Math.min(0, Math.max(s.from, s.to)), itemStyle: { color: c.bad, borderRadius: 4 } })), label: { show: true, position: 'bottom', color: c.bad, fontWeight: 600, formatter: (p: any) => (segs[p.dataIndex].to < 0 && p.value ? compact(segs[p.dataIndex].total ? segs[p.dataIndex].v : segs[p.dataIndex].v) : '') } }],
  } as any)} />;
}
export function Columns({ cats, vals, name, height = 220, color = 's2', onPick, label }: { cats: string[]; vals: (number | null)[]; name: string; height?: number; color?: 's1' | 's2' | 's3' | 's4'; onPick?: (i: number) => void; label: string }) {
  return <Chart k={[cats, vals, name]} height={height} label={label} onPick={onPick} option={c => ({ ...axes(c, cats, { zero: true }), tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.ink }, valueFormatter: (v: any) => fmt(v) }, series: [{ name, type: 'bar', barMaxWidth: 26, barCategoryGap: '28%', data: vals.map(v => ({ value: v, itemStyle: { color: c[color], borderRadius: barR(v ?? 0) } })) }] })} />;
}
export function Line({ cats, vals, name, height = 240, color = 's1', label, onPick }: { cats: string[]; vals: number[]; name: string; height?: number | string; color?: 's1' | 's2' | 's3' | 's4'; label: string; onPick?: (i: number) => void }) {
  return <Chart k={[cats, vals, name]} height={height} label={label} onPick={onPick} option={c => ({ ...axes(c, cats), series: [{ name, type: 'line', data: vals, symbol: 'circle', symbolSize: 8, showSymbol: vals.length < 16, lineStyle: { width: 2, color: c[color] }, itemStyle: { color: c[color], borderColor: c.card, borderWidth: 2 }, areaStyle: { color: c[color], opacity: .1 }, ...(Math.min(...vals) < 0 ? { markLine: { silent: true, symbol: 'none', data: [{ yAxis: 0 }], label: { show: false }, lineStyle: { color: c.bad, type: 'solid' } } } : {}) }] })} />;
}
export function ForecastChart({ hist, next, sigma, names, height = 280, label }: { hist: { date: string; v: number }[]; next: { date: string; v: number }[]; sigma: number; names: [string, string, string]; height?: number; label: string }) {
  const h = hist.slice(-45), cats = [...h, ...next].map(p => `${+p.date.slice(8)}/${+p.date.slice(5, 7)}`), pad = Array(Math.max(0, h.length - 1)).fill(null), last = h[h.length - 1]?.v ?? 0;
  const lo = next.map(p => Math.max(0, p.v - 1.28 * sigma)), hi = next.map(p => p.v + 1.28 * sigma), r = Math.round;
  return <Chart k={[h, next, sigma]} height={height} label={label} option={c => ({
    ...axes(c, cats, { zero: true }), grid: { left: 8, right: 12, top: 40, bottom: 4, containLabel: true },
    legend: { top: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 4, textStyle: { color: c.ink2, fontFamily: 'IBM Plex Sans Arabic' }, data: names },
    series: [
      { name: names[0], type: 'line', data: h.map(p => p.v), showSymbol: h.length < 12, symbolSize: 8, symbol: 'circle', lineStyle: { width: 2 }, color: c.s2 },
      { name: names[1], type: 'line', data: [...pad, last, ...next.map(p => r(p.v))], showSymbol: false, lineStyle: { width: 2, type: [6, 4] }, color: c.s1 },
      { name: '', type: 'line', stack: 'b', data: [...pad, last, ...lo.map(r)], showSymbol: false, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
      { name: names[2], type: 'line', stack: 'b', data: [...pad, 0, ...hi.map((v, i) => r(v - lo[i]))], showSymbol: false, lineStyle: { opacity: 0 }, areaStyle: { color: c.s1, opacity: .13 }, color: c.s1 + '55', silent: true, tooltip: { show: false } },
    ],
  })} />;
}
