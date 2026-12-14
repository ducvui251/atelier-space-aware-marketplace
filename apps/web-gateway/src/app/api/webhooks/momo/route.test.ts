import { describe, expect, it, vi } from "vitest";

const { relayMomoIpn } = vi.hoisted(() => ({ relayMomoIpn: vi.fn() }));
vi.mock("@/lib/gateway/clients/commerce-checkout.client", () => ({ relayMomoIpn }));

import { POST } from "./route";

const post = (body: string) => POST(new Request("http://x/api/webhooks/momo", { method: "POST", body }) as never);

describe("MoMo IPN route", () => {
  it("relays the body untouched and answers 204", async () => {
    relayMomoIpn.mockResolvedValueOnce({ received: true });
    const response = await post(JSON.stringify({ orderId: "momo_o1", signature: "s" }));
    expect(response.status).toBe(204);
    expect(relayMomoIpn).toHaveBeenCalledWith({ orderId: "momo_o1", signature: "s" });
  });

  it("answers 502 when Commerce fails so MoMo retries, 400 for garbage", async () => {
    relayMomoIpn.mockRejectedValueOnce(new Error("down"));
    expect((await post("{}")).status).toBe(502);
    expect((await post("not json")).status).toBe(400);
  });
});
