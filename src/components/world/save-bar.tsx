import { Redo2, Undo2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/core";
import type { Autosave, AutosaveState } from "./autosave";

/** The parts of a toolbar over work that saves by itself (./autosave.ts): undo and redo, whether it's saved, and what to do when it isn't. */
type Parts<T> = { store: Autosave<T>; state: AutosaveState<T> };

export function ToolButton({ label, icon: Icon, onClick, disabled }: { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-ink transition-colors duration-150 enabled:hover:bg-hover disabled:cursor-not-allowed disabled:text-muted/40">
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

export function UndoButtons<T>({ store, state }: Parts<T>) {
  return (
    <div className="flex gap-1">
      <ToolButton label="Undo" icon={Undo2} onClick={() => store.undo()} disabled={!state.canUndo} />
      <ToolButton label="Redo" icon={Redo2} onClick={() => store.redo()} disabled={!state.canRedo} />
    </div>
  );
}

export function SaveNote<T>({ store, state: { status } }: Parts<T>) {
  if (status === "failed") {
    return (
      <span className="flex items-center gap-2">
        <span role="status" className="text-[13px] text-danger">
          Not saved
        </span>
        <Button size="sm" onClick={() => void store.save()}>
          Try again
        </Button>
      </span>
    );
  }
  return (
    <span role="status" className="text-[13px] whitespace-nowrap text-muted">
      {status === "stale" ? "Not saved" : status === "saved" ? "Saved" : "Saving…"}
    </span>
  );
}

/** Under the toolbar: why a save failed, or a clash with a newer version to settle. `what` is "map", "storyboard" or "chapter". */
export function SaveProblem<T>({ store, state: { status, problem }, what }: Parts<T> & { what: string }) {
  if (status !== "failed" && status !== "stale") return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 bg-danger-bg px-5 py-2 text-[14.5px] text-danger-ink">
      {status === "failed" ? (
        problem
      ) : (
        <>
          <span className="flex-1">This {what} was also changed in another tab, or by someone who shares this world. Keep one of the two: the other&apos;s changes are lost.</span>
          <Button size="sm" onClick={() => void store.settle("newer")}>
            Use the other one
          </Button>
          <Button size="sm" onClick={() => void store.settle("this")}>
            Keep this one
          </Button>
        </>
      )}
    </div>
  );
}
