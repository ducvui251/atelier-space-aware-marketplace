import { sparklinePoints } from "@/lib/admin-dashboard";

/** A tiny trend line under a KPI. Decorative: the figure beside it already says what it shows. */
export function Sparkline({ values }: { values: number[] }) {
  const points = sparklinePoints(values, 112, 28);
  if (!points) return null;
  const [x, y] = points.split(" ").at(-1)!.split(",");
  return (
    <svg aria-hidden="true" viewBox="0 0 120 28" preserveAspectRatio="xMinYMid meet" className="mt-1 h-6 w-full">
      <g transform="translate(4 0)">
        <polyline points={points} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" />
        <circle cx={x} cy={y} r="3" className="fill-primary stroke-surface" strokeWidth="2" />
      </g>
    </svg>
  );
}
