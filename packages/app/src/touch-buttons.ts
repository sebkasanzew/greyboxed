import type { TouchButtonElementLike } from "./touch-dom";

export class TouchButtonTracker<TNode> {
  private readonly pointers = new Map<string, Set<number>>();
  private readonly latched = new Set<string>();
  private readonly buttons = new Map<string, TouchButtonElementLike<TNode>>();

  register(name: string, button: TouchButtonElementLike<TNode>): void {
    this.pointers.set(name, new Set());
    this.buttons.set(name, button);
  }

  press(name: string, pointerId: number, latchAlways: boolean): void {
    const set = this.pointers.get(name);
    if (set === undefined) return;
    if (latchAlways || set.size === 0) this.latched.add(name);
    set.add(pointerId);
    this.buttons.get(name)?.classList.add("is-pressed");
  }

  release(pointerId: number): void {
    for (const [name, set] of this.pointers) {
      if (set.delete(pointerId) && set.size === 0) {
        this.buttons.get(name)?.classList.remove("is-pressed");
      }
    }
  }

  isHeld(name: string): boolean {
    return (this.pointers.get(name)?.size ?? 0) > 0;
  }

  hasAnyHeld(): boolean {
    for (const set of this.pointers.values()) {
      if (set.size > 0) return true;
    }
    return false;
  }

  consume(name: string, includeHeld: boolean): boolean {
    const wasLatched = this.latched.delete(name);
    return wasLatched || (includeHeld && this.isHeld(name));
  }

  clear(): void {
    for (const [name, set] of this.pointers) {
      set.clear();
      this.buttons.get(name)?.classList.remove("is-pressed");
    }
    this.latched.clear();
  }
}
