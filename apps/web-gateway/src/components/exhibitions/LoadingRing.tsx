import { Box, Check } from "lucide-react";

/** The loading ring with the cube in it, shared by the walk-in overlay and the direct-visit loading card (no three.js: the overlay sits in the root layout). */
export function LoadingRing({ value, complete, label, className = "size-32" }: { value: number; complete: boolean; label: string; className?: string }) {
  const Icon = complete ? Check : Box;
  return (
    <div className={`relative ${className}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r="53" fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="2" />
        <circle cx="60" cy="60" r="53" fill="none" stroke="#dfc8a1" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={333} strokeDashoffset={333 * (1 - value / 100)} className="transition-all duration-500 ease-out motion-reduce:transition-none" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center"><Icon className="size-9 text-[#dfc8a1]" strokeWidth={complete ? 2 : 1} aria-hidden /></div>
    </div>
  );
}
