import * as React from "react";

interface RevealRangeControlProps {
  className: string;
  range: React.ComponentProps<"input">;
  button: React.ComponentProps<"button">;
  icon: React.ReactNode;
  showRangeOnMobile?: boolean;
}

export function RevealRangeControl({ className, range, button, icon, showRangeOnMobile = false }: RevealRangeControlProps) {
  const reveal = "group-hover:opacity-100 group-focus-within:opacity-100";
  return (
    <div className={`group flex items-center rounded-full border border-transparent p-0.5 text-foreground transition-colors duration-150 hover:border-border hover:bg-background/85 hover:shadow-sm hover:backdrop-blur-sm focus-within:border-border focus-within:bg-background/85 focus-within:shadow-sm focus-within:backdrop-blur-sm ${className}`}>
      <input
        {...range}
        type="range"
        className={`${showRangeOnMobile ? "block" : "hidden sm:block"} h-9 w-0 cursor-pointer opacity-0 accent-primary transition-[width,opacity] duration-150 group-hover:w-24 group-focus-within:w-24 sm:h-11 ${reveal}`}
      />
      <button
        {...button}
        type="button"
        className={`focus-ring flex size-9 items-center justify-center rounded-full sm:size-11 text-white mix-blend-difference opacity-50 transition-opacity duration-150 hover:bg-muted group-hover:text-foreground group-hover:mix-blend-normal group-focus-within:text-foreground group-focus-within:mix-blend-normal ${reveal}`}
      >
        {icon}
      </button>
    </div>
  );
}
