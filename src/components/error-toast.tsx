"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { ERROR_EVENT } from "@/lib/api";

/** Shows a message at the bottom of the screen when saving or creating something fails. */
export function ErrorToast() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (event: Event) => {
      setMessage(String((event as CustomEvent).detail));
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 8000);
    };
    window.addEventListener(ERROR_EVENT, show);
    return () => {
      window.removeEventListener(ERROR_EVENT, show);
      clearTimeout(timer);
    };
  }, []);

  if (!message) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div role="alert" className="flex max-w-[560px] items-center gap-2 rounded-xl bg-danger-bg py-1 pr-1 pl-4 text-danger-ink shadow-lg">
        <span className="py-2">{message}</span>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setMessage(null)}
          className="flex size-11 shrink-0 items-center justify-center rounded-[10px] hover:brightness-125"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
