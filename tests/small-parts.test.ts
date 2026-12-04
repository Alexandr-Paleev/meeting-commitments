// Signature, prices, limits and the prompt messages.

import { describe, expect, it, vi } from "vitest";
import { regionBlocked } from "../lib/limits";
import { hostingCostUsd, llmCostUsd, sttCostUsd, tokenPrice } from "../lib/pricing";
import { problemsMessage, transcriptMessage } from "../lib/prompt";
import { hasValidSignature, signTranscript } from "../lib/sign";
import { transcript } from "./fixtures";

describe("transcript signature", () => {
  process.env.TRANSCRIPT_SIGNING_SECRET = "test-secret";
  // What the browser sends back: the same object after a JSON round trip.
  const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value));

  it("accepts the transcript exactly as the server produced it", () => {
    expect(hasValidSignature(roundTrip(transcript), signTranscript(transcript))).toBe(true);
  });

  it("rejects an edited transcript and a bad signature", () => {
    const edited = roundTrip(transcript);
    edited.segments[3].text = "No, I won't.";
    expect(hasValidSignature(edited, signTranscript(transcript))).toBe(false);
    expect(hasValidSignature(transcript, "not-hex")).toBe(false);
    expect(hasValidSignature(transcript, undefined)).toBe(false);
  });
});

describe("pricing", () => {
  it("prices tokens at the paid tier list rates, thinking as output", () => {
    expect(llmCostUsd("gemini-4-hydrogen", { promptTokenCount: 1_000_000 })).toBeCloseTo(1.5);
    expect(llmCostUsd("gemini-4-hydrogen", { candidatesTokenCount: 500_000, thoughtsTokenCount: 500_000 })).toBeCloseTo(7.5);
    // Cached tokens are part of promptTokenCount and billed at the cached rate instead.
    expect(llmCostUsd("gemini-4-hydrogen", { promptTokenCount: 1_000_000, cachedContentTokenCount: 1_000_000 })).toBeCloseTo(0.075);
  });

  it("prices speech to text per audio minute", () => {
    expect(sttCostUsd("nova-3", 60)).toBeCloseTo(0.0043);
  });

  it("estimates hosting per recording: memory while waiting, CPU only as an upper bound", () => {
    const h = hostingCostUsd(3600);
    expect(h.memory).toBeCloseTo(0.0212); // 2 GB for one hour
    expect(h.cpuAtMost).toBeCloseTo(0.128);
    expect(h.invocations).toBeCloseTo(0.0000012); // two requests
  });

  it("fails loudly for a model without a price", () => {
    expect(() => tokenPrice("some-other-model")).toThrow(/No price/);
    expect(() => sttCostUsd("nova-2", 60)).toThrow(/No price/);
  });
});

describe("limits", () => {
  it("applies the per-IP limit and the daily cap, then resets on a new day", async () => {
    vi.stubEnv("RATE_LIMIT_PER_IP_PER_HOUR", "2");
    vi.stubEnv("DAILY_REQUEST_CAP", "3");
    vi.resetModules();
    const { takeRequest } = await import("../lib/limits");
    const now = Date.parse("2026-11-17T10:00:00Z");
    expect(takeRequest("1.1.1.1", now).ok).toBe(true);
    expect(takeRequest("1.1.1.1", now).ok).toBe(true);
    expect(takeRequest("1.1.1.1", now).ok).toBe(false); // third request from this address in the hour
    expect(takeRequest("2.2.2.2", now).ok).toBe(true); // third request of the day
    const capped = takeRequest("3.3.3.3", now);
    expect(capped.ok).toBe(false);
    expect(!capped.ok && capped.retryAfterSec).toBe(14 * 60 * 60); // until UTC midnight
    expect(takeRequest("3.3.3.3", Date.parse("2026-11-18T00:00:01Z")).ok).toBe(true);
    vi.unstubAllEnvs();
  });

  it("refuses visitors from the EEA, Switzerland and the UK, on the free tier only", () => {
    const from = (country?: string) =>
      new Request("http://localhost/api/extract", { headers: country ? { "x-vercel-ip-country": country } : {} });
    expect(regionBlocked(from("DE"))).toBe(true);
    expect(regionBlocked(from("NO"))).toBe(true);
    expect(regionBlocked(from("GB"))).toBe(true);
    expect(regionBlocked(from("RE"))).toBe(true); // Reunion, part of the EU with its own country code
    expect(regionBlocked(from("JE"))).toBe(true); // Jersey, treated as the UK to be safe
    expect(regionBlocked(from("UA"))).toBe(false);
    expect(regionBlocked(from())).toBe(false); // a local run has no country header
    vi.stubEnv("GEMINI_PAID_TIER", "true");
    expect(regionBlocked(from("DE"))).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("prompt messages", () => {
  it("numbers the segments with their speaker labels", () => {
    const text = transcriptMessage(transcript);
    expect(text).toContain("[1] S0: Hi, I'm Dana from the platform team.");
    expect(text).toContain("<transcript>");
  });

  it("marks an unsure speaker label with a question mark", () => {
    const t = structuredClone(transcript);
    t.segments[1].speakerConfidence = 0.69;
    expect(transcriptMessage(t)).toContain("[2] S1?: And I'm Lee.");
  });

  it("lists every problem with its item", () => {
    const text = problemsMessage([{ section: "commitments", index: 2, message: "owner is not supported" }]);
    expect(text).toContain("- commitments[2]: owner is not supported");
  });
});
