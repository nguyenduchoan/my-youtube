import "server-only";

import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";

import { getPinPepper, type SecurityEnvironment } from "@/server/security/config";

const PIN_PATTERN = /^[0-9]{6}$/;
const VERIFIER_PREFIX = "scrypt-v1";
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const SCRYPT_OPTIONS = Object.freeze({ N: 16_384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });

export type PinVerifier = string;

export function isValidPin(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

function decodeBase64Url(value: string): Buffer | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return undefined;
  }

  try {
    const decoded = Buffer.from(value, "base64url");
    return decoded.length > 0 && decoded.toString("base64url") === value
      ? decoded
      : undefined;
  } catch {
    return undefined;
  }
}

function parseVerifier(
  verifier: PinVerifier,
): { salt: Buffer; derivedKey: Buffer } | undefined {
  const [version, encodedSalt, encodedKey, ...unexpectedParts] = verifier.split("$");

  if (
    version !== VERIFIER_PREFIX ||
    !encodedSalt ||
    !encodedKey ||
    unexpectedParts.length > 0
  ) {
    return undefined;
  }

  const salt = decodeBase64Url(encodedSalt);
  const derivedKey = decodeBase64Url(encodedKey);

  if (!salt || salt.length !== SALT_BYTES || !derivedKey || derivedKey.length !== KEY_BYTES) {
    return undefined;
  }

  return { salt, derivedKey };
}

async function derivePinKey(pin: string, pepper: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      `${pepper}\0${pin}`,
      salt,
      KEY_BYTES,
      SCRYPT_OPTIONS,
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(derivedKey);
      },
    );
  });
}

export async function hashPin(pin: string, pepper: string): Promise<PinVerifier> {
  if (!isValidPin(pin)) {
    throw new Error("PIN must contain exactly six ASCII digits.");
  }

  if (pepper.trim().length === 0) {
    throw new Error("PIN_PEPPER must be configured before this security operation.");
  }

  const salt = randomBytes(SALT_BYTES);
  const derivedKey = await derivePinKey(pin, pepper, salt);

  return `${VERIFIER_PREFIX}$${salt.toString("base64url")}$${derivedKey.toString("base64url")}`;
}

export async function verifyPin(
  pin: string,
  verifier: PinVerifier,
  pepper: string,
): Promise<boolean> {
  if (!isValidPin(pin) || pepper.trim().length === 0) {
    return false;
  }

  const parsed = parseVerifier(verifier);

  if (!parsed) {
    return false;
  }

  const derivedKey = await derivePinKey(pin, pepper, parsed.salt);

  return timingSafeEqual(derivedKey, parsed.derivedKey);
}

export async function hashPinFromEnvironment(
  pin: string,
  environment?: SecurityEnvironment,
): Promise<PinVerifier> {
  return hashPin(pin, getPinPepper(environment));
}

export async function verifyPinFromEnvironment(
  pin: string,
  verifier: PinVerifier,
  environment?: SecurityEnvironment,
): Promise<boolean> {
  return verifyPin(pin, verifier, getPinPepper(environment));
}
