"use client";

import * as React from "react";
import { Heart } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/client/hooks";
import { cn, loginHref } from "@/lib/utils";

const HINT_MS = 4000;

interface SaveButtonProps {
  saved: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
  /** Initial state of the sign-in bubble; only tests set it. */
  hintOpen?: boolean;
}

/** A signed-out visitor is asked to sign in instead of saving. */
export function saveClickAction(signedIn: boolean): "toggle" | "prompt" {
  return signedIn ? "toggle" : "prompt";
}

export function SaveButton({ saved, disabled = false, onToggle, className, hintOpen = false }: SaveButtonProps) {
  const { currentUser } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [paused, setPaused] = React.useState(false);
  const [open, setOpen] = React.useState(hintOpen);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const bubbleRef = React.useRef<HTMLDivElement>(null);
  const showHint = open && !currentUser;

  React.useEffect(() => {
    if (!showHint) {
      setPaused(false); // the emptied bubble may never get its mouseleave
      return;
    }
    // Hover or focus inside the bubble holds it open; leaving restarts the 4 s.
    const timer = paused ? undefined : window.setTimeout(() => setOpen(false), HINT_MS);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!bubbleRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showHint, paused]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={saved ? "Remove saved artwork" : "Save artwork"}
        aria-pressed={saved}
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (saveClickAction(Boolean(currentUser)) === "toggle") onToggle();
          else setOpen(true);
        }}
        className={cn(
          "focus-ring absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-on-image/80 shadow-xs backdrop-blur-sm transition-opacity duration-normal",
          "disabled:pointer-events-none disabled:opacity-50",
          saved
            ? "text-danger-on-image opacity-100"
            : "text-ink opacity-0 hover:bg-on-image focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
          className,
        )}
      >
        <Heart className={cn("size-4", saved && "fill-current")} />
      </button>
      {/* Always mounted, so screen readers announce the text when it appears. Sits inside the card's link: swallow clicks. */}
      <div
        ref={bubbleRef}
        role="status"
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
        }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className="absolute right-3 top-14 z-10 w-max max-w-[calc(100%-1.5rem)]"
      >
        {showHint ? (
          <div className="rounded-md border border-border bg-surface p-3 text-body-sm text-foreground shadow-md">
            <p>Sign in to save artworks</p>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                event.preventDefault();
                router.push(loginHref(pathname));
              }}
              className="focus-ring mt-1 rounded-sm font-medium underline underline-offset-2"
            >
              Sign in
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
