import "server-only";

import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DEV_AUTH_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  YOUTUBE_ADAPTER: z
    .enum(["unconfigured", "fake", "live"])
    .default("unconfigured"),
  YOUTUBE_API_KEY: z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().min(1).optional(),
  ),
  DATABASE_URL: z.url(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(10),
  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(30_000)
    .default(5_000),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(30_000),
  DATABASE_QUERY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(30_000)
    .default(10_000),
});

export type ServerConfig = z.output<typeof environmentSchema>;

export function parseServerConfig(
  environment: Record<string, string | undefined> = process.env,
): ServerConfig {
  const parsed = environmentSchema.safeParse(environment);

  if (!parsed.success) {
    throw new Error("Invalid server configuration.");
  }

  const config = parsed.data;

  if (config.NODE_ENV === "production" && config.DEV_AUTH_ENABLED) {
    throw new Error("DEV_AUTH_ENABLED must be false in production.");
  }

  if (config.NODE_ENV === "production" && config.YOUTUBE_ADAPTER === "fake") {
    throw new Error("YOUTUBE_ADAPTER cannot be fake in production.");
  }

  if (config.YOUTUBE_ADAPTER === "live" && !config.YOUTUBE_API_KEY) {
    throw new Error("YOUTUBE_API_KEY is required when YOUTUBE_ADAPTER is live.");
  }

  return config;
}

export function getServerConfig(): ServerConfig {
  return parseServerConfig();
}
