import * as React from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

export type ToastMessage = { kind: "success" | "error"; text: string };

/** A result notice in the top-right corner: green for success, red for failure. The caller owns when it goes away. */
export function Toast({ kind, text, onClose }: ToastMessage & { onClose: () => void }) {
  const Icon = kind === "success" ? CircleCheck : CircleAlert;
  return (
    <div
      role={kind === "success" ? "status" : "alert"}
      className={`fixed right-4 top-4 z-[200] flex max-w-sm items-start gap-3 rounded-lg px-4 py-3 text-body-sm text-white shadow-xl ${kind === "success" ? "bg-green-700" : "bg-red-700"}`}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{text}</span>
      <button type="button" aria-label="Dismiss" onClick={onClose} className="focus-ring mt-0.5 shrink-0 rounded">
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
