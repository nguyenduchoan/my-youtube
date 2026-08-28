// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  getYouTubeRiskFlags,
  parseYouTubeIso8601Duration,
} from "@/modules/youtube/duration";

describe("parseYouTubeIso8601Duration", () => {
  it.each([
    ["PT0S", 0],
    ["PT59S", 59],
    ["PT3M", 180],
    ["PT3M0.1S", 181],
    ["PT1H2M3.5S", 3_724],
    ["P1DT1H", 90_000],
  ])("parses %s", (input, expectedSeconds) => {
    expect(parseYouTubeIso8601Duration(input)).toBe(expectedSeconds);
  });

  it.each([
    "",
    "P",
    "PT",
    "P1W",
    "P1M",
    "PT1M60",
    "PT-1S",
    "PT1.5M",
    "1M30S",
    "PT1S trailing",
  ])("rejects an unsupported duration %s", (input) => {
    expect(parseYouTubeIso8601Duration(input)).toBeUndefined();
  });
});

describe("getYouTubeRiskFlags", () => {
  it.each([
    [179, ["SHORT_FORM_RISK"]],
    [180, ["SHORT_FORM_RISK"]],
    [181, []],
  ] as const)("applies the risk threshold at %i seconds", (seconds, expected) => {
    expect(getYouTubeRiskFlags(seconds)).toEqual(expected);
  });
});
