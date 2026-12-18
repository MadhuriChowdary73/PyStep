/** Safeguards. The Python side enforces MAX_STEPS and (softly) RUN_TIMEOUT_MS;
 *  the main thread enforces the hard limit by terminating the worker. */
export const MAX_STEPS = 2000
export const RUN_TIMEOUT_MS = 10_000
/** Extra time before the worker is killed outright (covers code stuck in C calls such as time.sleep). */
export const HARD_KILL_GRACE_MS = 3_000
export const INIT_TIMEOUT_MS = 120_000
