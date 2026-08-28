import "server-only";

type LogLevel = "debug" | "info" | "warn" | "error";
type LogContext = Record<string, unknown>;

const sensitiveKeyPattern = /authorization|cookie|password|pin|secret|token|api[-_]?key/i;

function sanitize(value: unknown, key?: string): unknown {
  if (key && sensitiveKeyPattern.test(key)) {
    return "[REDACTED]";
  }

  if (value instanceof Error) {
    const error = value as unknown as { code?: unknown; name: string };

    return {
      name: error.name,
      code: typeof error.code === "string" ? error.code : undefined,
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        sanitize(entryValue, entryKey),
      ]),
    );
  }

  if (typeof value === "string" && value.length > 512) {
    return `${value.slice(0, 512)}…`;
  }

  return value;
}

function write(level: LogLevel, event: string, context: LogContext = {}): void {
  const safeContext = Object.fromEntries(
    Object.entries(context).map(([key, value]) => [key, sanitize(value, key)]),
  );
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...safeContext,
  });

  if (level === "error") {
    console.error(entry);
    return;
  }

  if (level === "warn") {
    console.warn(entry);
    return;
  }

  console.info(entry);
}

export const logger = {
  debug: (event: string, context?: LogContext) => write("debug", event, context),
  info: (event: string, context?: LogContext) => write("info", event, context),
  warn: (event: string, context?: LogContext) => write("warn", event, context),
  error: (event: string, context?: LogContext) => write("error", event, context),
};
