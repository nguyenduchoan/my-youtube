// @vitest-environment node

import { randomBytes, randomInt } from "node:crypto";

import { describe, expect, it } from "vitest";

import { hashPin, isValidPin, verifyPin } from "@/server/security/pin";

function createTestPin(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function createTestPepper(): string {
  return randomBytes(32).toString("base64url");
}

function differentPin(pin: string): string {
  return `${(Number(pin) + 1) % 1_000_000}`.padStart(6, "0");
}

describe("PIN verifier", () => {
  it("accepts exactly six ASCII digits", () => {
    const pin = createTestPin();

    expect(isValidPin(pin)).toBe(true);
    expect(isValidPin(`${pin}0`)).toBe(false);
    expect(isValidPin(pin.slice(1))).toBe(false);
    expect(isValidPin("１２３４５６")).toBe(false);
  });

  it("hashes and verifies a valid PIN with a random salt", async () => {
    const pin = createTestPin();
    const pepper = createTestPepper();
    const [firstVerifier, secondVerifier] = await Promise.all([
      hashPin(pin, pepper),
      hashPin(pin, pepper),
    ]);

    expect(firstVerifier).toMatch(/^scrypt-v1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(secondVerifier).not.toBe(firstVerifier);
    await expect(verifyPin(pin, firstVerifier, pepper)).resolves.toBe(true);
  });

  it("rejects an incorrect PIN and a verifier derived with another pepper", async () => {
    const pin = createTestPin();
    const verifier = await hashPin(pin, createTestPepper());
    const correctPepper = createTestPepper();
    const verifierWithCorrectPepper = await hashPin(pin, correctPepper);

    await expect(
      verifyPin(differentPin(pin), verifierWithCorrectPepper, correctPepper),
    ).resolves.toBe(false);
    await expect(verifyPin(pin, verifier, createTestPepper())).resolves.toBe(false);
  });

  it("rejects malformed verifiers without throwing", async () => {
    const pin = createTestPin();
    const pepper = createTestPepper();

    await expect(verifyPin(pin, "not-a-verifier", pepper)).resolves.toBe(false);
    await expect(verifyPin(pin, "scrypt-v1$-$-", pepper)).resolves.toBe(false);
  });

  it("rejects non-six-digit input before deriving a verifier", async () => {
    const pepper = createTestPepper();

    await expect(hashPin("１２３４５６", pepper)).rejects.toThrow(
      "PIN must contain exactly six ASCII digits.",
    );
  });
});
