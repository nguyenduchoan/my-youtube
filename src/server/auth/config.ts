import "server-only";

export type AuthEnvironment = Readonly<Record<string, string | undefined>>;

export interface AuthRuntimeConfig {
  nodeEnv: "development" | "test" | "production";
  appOrigin: string;
  nextAuthUrl: string;
  nextAuthSecret: string;
  csrfSecret: string;
  pinPepper: string;
  devAuthEnabled: boolean;
  devParentAuthSubject?: string;
  google?: {
    clientId: string;
    clientSecret: string;
  };
}

function getRequiredValue(name: string, environment: AuthEnvironment): string {
  const value = environment[name]?.trim();

  if (!value) {
    throw new Error(`${name} must be configured before authentication is used.`);
  }

  return value;
}

function getOptionalValue(name: string, environment: AuthEnvironment): string | undefined {
  const value = environment[name]?.trim();
  return value || undefined;
}

function parseNodeEnv(environment: AuthEnvironment): AuthRuntimeConfig["nodeEnv"] {
  const value = environment.NODE_ENV ?? "development";

  if (value === "development" || value === "test" || value === "production") {
    return value;
  }

  throw new Error("NODE_ENV must be development, test, or production.");
}

function parseCanonicalOrigin(name: string, value: string): string {
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a canonical HTTP(S) origin.`);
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
    throw new Error(`${name} must be a canonical HTTP(S) origin.`);
  }

  return value;
}

function parseDevAuthEnabled(environment: AuthEnvironment): boolean {
  const value = environment.DEV_AUTH_ENABLED;

  if (value === undefined || value === "false") {
    return false;
  }

  if (value === "true") {
    return true;
  }

  throw new Error("DEV_AUTH_ENABLED must be true or false.");
}

export function getAuthRuntimeConfig(
  environment: AuthEnvironment = process.env,
): AuthRuntimeConfig {
  const nodeEnv = parseNodeEnv(environment);
  const appOrigin = parseCanonicalOrigin(
    "APP_ORIGIN",
    getRequiredValue("APP_ORIGIN", environment),
  );
  const nextAuthUrl = parseCanonicalOrigin(
    "NEXTAUTH_URL",
    getRequiredValue("NEXTAUTH_URL", environment),
  );
  const nextAuthSecret = getRequiredValue("NEXTAUTH_SECRET", environment);
  const csrfSecret = getRequiredValue("CSRF_SECRET", environment);
  const pinPepper = getRequiredValue("PIN_PEPPER", environment);
  const devAuthEnabled = parseDevAuthEnabled(environment);
  const googleClientId = getOptionalValue("GOOGLE_CLIENT_ID", environment);
  const googleClientSecret = getOptionalValue("GOOGLE_CLIENT_SECRET", environment);

  if (appOrigin !== nextAuthUrl) {
    throw new Error("APP_ORIGIN and NEXTAUTH_URL must match.");
  }

  if (nodeEnv === "production" && appOrigin.startsWith("http:")) {
    throw new Error("APP_ORIGIN and NEXTAUTH_URL must use HTTPS in production.");
  }

  if (devAuthEnabled) {
    const hostname = new URL(appOrigin).hostname;
    const isLoopback =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]";

    if (environment.NODE_ENV !== "development" || !isLoopback) {
      throw new Error(
        "DEV_AUTH_ENABLED requires explicit development mode on a loopback origin.",
      );
    }
  }

  if (nodeEnv === "production" && (!googleClientId || !googleClientSecret)) {
    throw new Error("Google credentials must be configured in production.");
  }

  if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
    throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together.");
  }

  const devParentAuthSubject = devAuthEnabled
    ? getRequiredValue("DEV_PARENT_AUTH_SUBJECT", environment)
    : undefined;

  return {
    nodeEnv,
    appOrigin,
    nextAuthUrl,
    nextAuthSecret,
    csrfSecret,
    pinPepper,
    devAuthEnabled,
    devParentAuthSubject,
    google: googleClientId && googleClientSecret
      ? { clientId: googleClientId, clientSecret: googleClientSecret }
      : undefined,
  };
}
