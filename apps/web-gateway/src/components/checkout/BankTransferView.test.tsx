import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/client/api", () => ({ apiFetch: vi.fn() }));
import { BankTransferView } from "./BankTransferView";
import { pollUntil, safeQrUrl } from "@/lib/client/bank-transfer";

const qr = "https://qr.sepay.vn/img?acc=1&bank=TPBank&amount=250000&des=ATL12AB34CD";

const session = { bank: "TPBank", account: "0123456789", code: "ATL12AB34CD", amountVnd: 250000, qrUrl: qr, expiresAt: "2026-12-09T10:13:00.000Z", status: "open" as const };

describe("BankTransferView", () => {
  it("shows the QR, the VND amount and the transfer content from the server session", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="bank_ATL12AB34CD" session={session} />);
    expect(out).toContain("ATL12AB34CD");
    expect(out).toContain("250.000");
    expect(out).toContain("qr.sepay.vn");
  });

  it("shows the receiving bank and account so the buyer can transfer by hand if the QR fails", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="bank_ATL12AB34CD" session={session} />);
    expect(out).toContain("TPBank");
    expect(out).toContain("0123456789");
  });

  it("in demo mode says so, links the confirm page and draws no VietQR", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="s" session={{ ...session, demoPayUrl: "http://192.168.1.5:3000/pay/demo?code=ATL12AB34CD" }} />);
    expect(out).toContain("DEMO");
    expect(out).toContain('href="http://192.168.1.5:3000/pay/demo?code=ATL12AB34CD"');
    expect(out).not.toContain("qr.sepay.vn");
  });

  it("lets the buyer go back to orders or cancel and pick another method", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="s" session={session} />);
    expect(out).toContain('href="/orders"');
    expect(out).toContain("Back to my orders");
    expect(out).toContain("Cancel and choose another method");
  });

  it("an expired window still offers a way back to checkout", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="s" session={{ ...session, status: "expired" }} />);
    expect(out).toContain('href="/checkout"');
  });

  it("does not render an image from any other host", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="s" session={{ ...session, qrUrl: "https://evil.example/x.png" }} />);
    expect(out).not.toContain("<img");
  });

  it("an expired session tells the buyer not to transfer", () => {
    const out = renderToStaticMarkup(<BankTransferView sessionId="s" session={{ ...session, status: "expired" }} />);
    expect(out).toContain("do not transfer");
    expect(out).not.toContain("<img");
  });
});

describe("bank transfer helpers", () => {
  it("safeQrUrl accepts only https qr.sepay.vn", () => {
    expect(safeQrUrl(qr)).toBe(qr);
    expect(safeQrUrl("http://qr.sepay.vn/img")).toBeNull();
    expect(safeQrUrl("javascript:alert(1)")).toBeNull();
    expect(safeQrUrl(null)).toBeNull();
  });

  it("pollUntil stops at the first success and treats errors as not yet", async () => {
    const check = vi.fn().mockRejectedValueOnce(new Error("409")).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await pollUntil(check, { intervalMs: 1, maxMs: 100, sleep: async () => {} })).toBe(true);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it("pollUntil gives up after maxMs", async () => {
    expect(await pollUntil(async () => false, { intervalMs: 10, maxMs: 30, sleep: async () => {} })).toBe(false);
  });
});
