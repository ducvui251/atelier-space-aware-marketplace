import { describe, expect, it, vi } from "vitest";
import { CreateExhibitionBuilderRequestSchema } from "@atelier/contracts";
import { createExhibitionDraft } from "./create-exhibition";

describe("createExhibitionDraft", () => {
  it("posts a valid curated draft with an empty scene and returns where its editor is", async () => {
    const post = vi.fn(async () => ({ id: "ex 1/a" }));
    const result = await createExhibitionDraft("individual", post);
    const [url, body] = post.mock.calls[0] as unknown as [string, string];
    expect(url).toBe("/api/exhibitions");
    const draft = CreateExhibitionBuilderRequestSchema.parse(JSON.parse(body));
    expect(draft.type).toBe("individual");
    expect(draft.title).toBe("Untitled exhibition");
    expect(draft.slug).toMatch(/^draft-/);
    expect(result).toEqual({ id: "ex 1/a", editorPath: "/exhibitions/manage/ex%201%2Fa" });
  });

  it("makes a group exhibition draft when asked and a different slug each time", async () => {
    const bodies: string[] = [];
    const post = async (_url: string, body: string) => { bodies.push(body); return { id: "x" }; };
    await createExhibitionDraft("public", post);
    await createExhibitionDraft("public", post);
    const [first, second] = bodies.map((b) => CreateExhibitionBuilderRequestSchema.parse(JSON.parse(b)));
    expect(first.type).toBe("public");
    expect(first.title).toBe("Untitled group exhibition");
    expect(first.slug).not.toBe(second.slug);
  });

  it("makes an AI draft that hangs only AI works, curated or as an open call", async () => {
    const bodies: string[] = [];
    const post = async (_url: string, body: string) => { bodies.push(body); return { id: "x" }; };
    await createExhibitionDraft("individual", post, "ai");
    await createExhibitionDraft("public", post, "ai");
    await createExhibitionDraft("private", post, "ai");
    const [curated, group, inviteOnly] = bodies.map((b) => CreateExhibitionBuilderRequestSchema.parse(JSON.parse(b)));
    expect(curated).toMatchObject({ type: "individual", contentKind: "ai", fillMode: "manual", title: "Untitled AI exhibition" });
    expect(group).toMatchObject({ type: "public", contentKind: "ai", fillMode: "open_call", title: "Untitled AI group exhibition" });
    expect(inviteOnly).toMatchObject({ type: "private", contentKind: "ai", fillMode: "manual", title: "Untitled AI group exhibition" });
  });

  it("sends nothing about AI for an ordinary draft", async () => {
    const post = vi.fn(async () => ({ id: "x" }));
    await createExhibitionDraft("individual", post);
    const body = JSON.parse((post.mock.calls[0] as unknown as [string, string])[1]);
    expect(body).not.toHaveProperty("contentKind");
    expect(body).not.toHaveProperty("fillMode");
  });

  it("lets a failure reach the caller so it can say what went wrong", async () => {
    await expect(createExhibitionDraft("individual", async () => { throw new Error("Could not create"); })).rejects.toThrow("Could not create");
  });
});
