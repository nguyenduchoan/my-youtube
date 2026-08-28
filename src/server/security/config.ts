import "server-only";

export type SecurityEnvironment = Readonly<Record<string, string | undefined>>;

function getRequiredSecret(
  name: "PIN_PEPPER" | "CSRF_SECRET",
  environment: SecurityEnvironment,
): string {
  const value = environment[name];

  if (!value || value.trim().length === 0) {
    throw new Error(`${name} must be configured before this security operation.`);
  }

  return value;
}

export function getPinPepper(
  environment: SecurityEnvironment = process.env,
): string {
  return getRequiredSecret("PIN_PEPPER", environment);
}

export function getCsrfSecret(
  environment: SecurityEnvironment = process.env,
): string {
  return getRequiredSecret("CSRF_SECRET", environment);
}

export function getAppOrigin(
  environment: SecurityEnvironment = process.env,
): string {
  const value = environment.APP_ORIGIN;

  if (!value) {
    throw new Error("APP_ORIGIN must be configured before this security operation.");
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("APP_ORIGIN must be a canonical HTTP(S) origin.");
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.origin !== value
  ) {
    throw new Error("APP_ORIGIN must be a canonical HTTP(S) origin.");
  }

  return value;
}
