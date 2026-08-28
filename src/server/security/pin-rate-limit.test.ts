// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  EMPTY_PIN_ATTEMPT_STATE,
  PIN_RATE_LIMIT,
  getPinAttemptStatus,
  recordFailedPinAttempt,
  recordSuccessfulPinAttempt,
} from "@/server/security/pin-rate-limit";

const start = 1_000_000;

describe("PIN attempt rate limit", () => {
  it("starts a bounded failure window and enters cooldown at the limit", () => {
    let state = { ...EMPTY_PIN_ATTEMPT_STATE };

    for (let attempt = 1; attempt < PIN_RATE_LIMIT.maxFailures; attempt += 1) {
      const result = recordFailedPinAttempt(state, start + attempt);
      expect(result.canAttempt).toBe(true);
      state = result.state;
    }

    const limited = recordFailedPinAttempt(state, start + PIN_RATE_LIMIT.maxFailures);

    expect(limited.canAttempt).toBe(false);
    expect(limited.retryAfterMs).toBe(PIN_RATE_LIMIT.cooldownMs);
    expect(limited.state.failedAttempts).toBe(PIN_RATE_LIMIT.maxFailures);
  });

  it("does not permit success to bypass an active cooldown", () => {
    let state = { ...EMPTY_PIN_ATTEMPT_STATE };

    for (let attempt = 0; attempt < PIN_RATE_LIMIT.maxFailures; attempt += 1) {
      state = recordFailedPinAttempt(state, start + attempt).state;
    }

    const duringCooldown = recordSuccessfulPinAttempt(state, start + 10);

    expect(duringCooldown.canAttempt).toBe(false);
    expect(duringCooldown.state).toEqual(state);
  });

  it("resets failures after successful verification", () => {
    const failed = recordFailedPinAttempt(
      { ...EMPTY_PIN_ATTEMPT_STATE },
      start,
    ).state;

    expect(recordSuccessfulPinAttempt(failed, start + 1)).toEqual({
      canAttempt: true,
      retryAfterMs: 0,
      state: EMPTY_PIN_ATTEMPT_STATE,
    });
  });

  it("resets at the failure-window and cooldown boundaries", () => {
    const inWindow = {
      failedAttempts: 1,
      firstFailureAt: start,
      cooldownUntil: null,
    };
    const atWindowBoundary = getPinAttemptStatus(
      inWindow,
      start + PIN_RATE_LIMIT.windowMs,
    );
    const coolingDown = {
      failedAttempts: PIN_RATE_LIMIT.maxFailures,
      firstFailureAt: start,
      cooldownUntil: start + PIN_RATE_LIMIT.cooldownMs,
    };
    const beforeCooldownBoundary = getPinAttemptStatus(
      coolingDown,
      start + PIN_RATE_LIMIT.cooldownMs - 1,
    );
    const atCooldownBoundary = getPinAttemptStatus(
      coolingDown,
      start + PIN_RATE_LIMIT.cooldownMs,
    );

    expect(atWindowBoundary).toEqual({
      canAttempt: true,
      retryAfterMs: 0,
      state: EMPTY_PIN_ATTEMPT_STATE,
    });
    expect(beforeCooldownBoundary.canAttempt).toBe(false);
    expect(beforeCooldownBoundary.retryAfterMs).toBe(1);
    expect(atCooldownBoundary).toEqual({
      canAttempt: true,
      retryAfterMs: 0,
      state: EMPTY_PIN_ATTEMPT_STATE,
    });
  });
});
