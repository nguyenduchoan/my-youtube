import "server-only";

export const PIN_RATE_LIMIT = Object.freeze({
  maxFailures: 5,
  windowMs: 15 * 60 * 1_000,
  cooldownMs: 15 * 60 * 1_000,
});

export interface PinAttemptState {
  failedAttempts: number;
  firstFailureAt: number | null;
  cooldownUntil: number | null;
}

export interface PinAttemptStatus {
  canAttempt: boolean;
  retryAfterMs: number;
  state: PinAttemptState;
}

export const EMPTY_PIN_ATTEMPT_STATE: Readonly<PinAttemptState> = Object.freeze({
  failedAttempts: 0,
  firstFailureAt: null,
  cooldownUntil: null,
});

function emptyState(): PinAttemptState {
  return { ...EMPTY_PIN_ATTEMPT_STATE };
}

function isFiniteTimestamp(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

function normalizedFailures(value: number): number {
  if (!Number.isInteger(value) || value <= 0) {
    return 0;
  }

  return Math.min(value, PIN_RATE_LIMIT.maxFailures);
}

export function getPinAttemptStatus(
  state: PinAttemptState,
  now: number,
): PinAttemptStatus {
  if (!Number.isFinite(now)) {
    throw new Error("PIN attempt time must be a finite timestamp.");
  }

  const failures = normalizedFailures(state.failedAttempts);
  const cooldownUntil = isFiniteTimestamp(state.cooldownUntil)
    ? state.cooldownUntil
    : null;

  if (cooldownUntil !== null && now < cooldownUntil) {
    return {
      canAttempt: false,
      retryAfterMs: cooldownUntil - now,
      state: {
        failedAttempts: failures,
        firstFailureAt: isFiniteTimestamp(state.firstFailureAt)
          ? state.firstFailureAt
          : now,
        cooldownUntil,
      },
    };
  }

  const firstFailureAt = isFiniteTimestamp(state.firstFailureAt)
    ? state.firstFailureAt
    : null;

  if (
    failures === 0 ||
    firstFailureAt === null ||
    now - firstFailureAt >= PIN_RATE_LIMIT.windowMs
  ) {
    return { canAttempt: true, retryAfterMs: 0, state: emptyState() };
  }

  return {
    canAttempt: true,
    retryAfterMs: 0,
    state: {
      failedAttempts: failures,
      firstFailureAt,
      cooldownUntil: null,
    },
  };
}

export function recordFailedPinAttempt(
  state: PinAttemptState,
  now: number,
): PinAttemptStatus {
  const current = getPinAttemptStatus(state, now);

  if (!current.canAttempt) {
    return current;
  }

  const failedAttempts = current.state.failedAttempts + 1;
  const firstFailureAt = current.state.firstFailureAt ?? now;

  if (failedAttempts < PIN_RATE_LIMIT.maxFailures) {
    return {
      canAttempt: true,
      retryAfterMs: 0,
      state: { failedAttempts, firstFailureAt, cooldownUntil: null },
    };
  }

  const cooldownUntil = now + PIN_RATE_LIMIT.cooldownMs;

  return {
    canAttempt: false,
    retryAfterMs: PIN_RATE_LIMIT.cooldownMs,
    state: {
      failedAttempts: PIN_RATE_LIMIT.maxFailures,
      firstFailureAt,
      cooldownUntil,
    },
  };
}

export function recordSuccessfulPinAttempt(
  state: PinAttemptState,
  now: number,
): PinAttemptStatus {
  const current = getPinAttemptStatus(state, now);

  return current.canAttempt
    ? { canAttempt: true, retryAfterMs: 0, state: emptyState() }
    : current;
}
