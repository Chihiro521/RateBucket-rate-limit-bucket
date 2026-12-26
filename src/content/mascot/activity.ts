import type { Action } from "./motion";

export type Activity = "quiet" | "normal" | "lively";

type Routine = {
  signature: Action;
  still: number;
  interval: number;
  sequence: readonly Action[];
};

// Selecting a level is a deliberate interaction, even in quiet mode.
// Only the idle sequence runs unattended. Quota events are never simulated.
export const routines = {
  quiet: {
    signature: "peek", still: 1940, interval: Infinity, sequence: []
  },
  normal: {
    signature: "hum", still: 1550, interval: 17400,
    sequence: ["read", "swing", "bunny", "sleep", "stretch", "hum", "curious", "shy"]
  },
  lively: {
    signature: "greet", still: 1010, interval: 5200,
    sequence: ["butterfly", "blink", "sneeze", "greet", "bunny", "swing", "stargaze", "giggle"]
  }
} as const satisfies Record<Activity, Routine>;

const beats = [0.84, 1.14, 1, 1.32, 0.92];

/** Supply only visible, unoccupied time. An interaction restarts the
 * countdown without rewinding to the first action on every click. */
export class IdleSequence {
  private index = 0;
  private remaining = 0;

  constructor(readonly activity: Activity) {
    this.defer();
  }

  defer(): void {
    this.remaining = beats[this.index % beats.length] * routines[this.activity].interval;
  }

  advance(ms: number): Action | null {
    const { sequence } = routines[this.activity];
    if (!sequence.length) return null;
    this.remaining -= Math.max(0, ms);
    if (this.remaining > 0) return null;
    const action = sequence[this.index++ % sequence.length];
    this.defer();
    return action;
  }
}
