import { afterEach, describe, expect, it, vi } from "vitest";
import { detectAi, matchPrompt, scanProvenance } from "./ai-provenance";

const bytes = (text: string) => new Uint8Array([0xff, 0xd8, ...Buffer.from(text, "latin1"), 0x00, 0x10]);
const jsonResponse = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

afterEach(() => { delete process.env.AI_DETECTOR_URL; });

describe("scanProvenance", () => {
  it("finds the IPTC/C2PA digital source type a generator writes", () => {
    const scan = scanProvenance(bytes('<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>'));
    expect(scan.metadataHit).toBe(true);
    expect(scan.source).toContain("trained algorithmic media");
  });
  it("finds generator names in text chunks", () => {
    expect(scanProvenance(bytes("parameters\0Stable Diffusion v1.5")).source).toBe("Stable Diffusion");
    expect(scanProvenance(bytes("Software\0Made with Google AI")).metadataHit).toBe(true);
  });
  it("does not treat a plain C2PA signature on a real photo as AI", () => {
    expect(scanProvenance(bytes("jumb c2pa.hash.data c2pa.actions action c2pa.created digitalSourceType digitalCapture")).metadataHit).toBe(false);
  });
  it("finds nothing in an ordinary image", () => {
    expect(scanProvenance(bytes("Exif\0Canon EOS 5D")).metadataHit).toBe(false);
    expect(scanProvenance(new Uint8Array(0)).metadataHit).toBe(false);
  });
});

describe("detectAi", () => {
  it("returns the detector probability and model", async () => {
    process.env.AI_DETECTOR_URL = "http://detector:4109/";
    const fetcher = vi.fn(async () => jsonResponse({ aiProbability: 0.87, label: "ai", model: "Organika/sdxl-detector" }));
    expect(await detectAi(new Uint8Array([1]), "image/png", fetcher as unknown as typeof fetch)).toEqual({ score: 0.87, model: "Organika/sdxl-detector" });
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe("http://detector:4109/v1/detect-ai");
  });
  it("fails open when unconfigured, erroring, malformed or unreachable", async () => {
    expect(await detectAi(new Uint8Array([1]), "image/png")).toBeNull();
    process.env.AI_DETECTOR_URL = "http://detector:4109";
    expect(await detectAi(new Uint8Array([1]), "image/png", (async () => jsonResponse({}, false)) as unknown as typeof fetch)).toBeNull();
    expect(await detectAi(new Uint8Array([1]), "image/png", (async () => jsonResponse({ aiProbability: 7 })) as unknown as typeof fetch)).toBeNull();
    expect(await detectAi(new Uint8Array([1]), "image/png", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBeNull();
  });
});

describe("matchPrompt", () => {
  it("returns the score and sends the prompt", async () => {
    process.env.AI_DETECTOR_URL = "http://detector:4109";
    const fetcher = vi.fn(async () => jsonResponse({ similarity: 0.3, score: 0.75 }));
    expect(await matchPrompt(new Uint8Array([1]), "image/png", "a red fox", ["a cat"], fetcher as unknown as typeof fetch)).toBe(0.75);
    const form = (fetcher.mock.calls[0] as unknown as [string, { body: FormData }])[1].body;
    expect(form.get("prompt")).toBe("a red fox");
    expect(form.get("distractors")).toBe("a cat");
  });
  it("is null without a prompt, a detector, or a usable answer", async () => {
    expect(await matchPrompt(new Uint8Array([1]), "image/png", "a fox")).toBeNull();
    process.env.AI_DETECTOR_URL = "http://detector:4109";
    expect(await matchPrompt(new Uint8Array([1]), "image/png", "   ")).toBeNull();
    expect(await matchPrompt(new Uint8Array([1]), "image/png", "a fox", [], (async () => jsonResponse({ score: "high" })) as unknown as typeof fetch)).toBeNull();
  });
});
