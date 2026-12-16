import * as React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { CreateExhibitionChoice } from "@/components/exhibitions/CreateExhibitionChoice";
import { NewExhibitionButton } from "./NewExhibition";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), push: vi.fn(), setPendingType: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/components/ui/portal-container", () => ({ usePortalContainer: () => null }));
vi.mock("@/lib/client/api", () => ({ apiFetch: mocks.apiFetch, ApiError: Error }));
vi.mock("react", async (original) => ({
  ...await original<typeof React>(),
  useState: (value: unknown) => [value, value === null ? mocks.setPendingType : vi.fn()],
  useRef: (value: unknown) => ({ current: value }),
}));

function findChoice(node: React.ReactNode): React.ReactElement<React.ComponentProps<typeof CreateExhibitionChoice>> | undefined {
  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return;
  if (node.type === CreateExhibitionChoice) return node as React.ReactElement<React.ComponentProps<typeof CreateExhibitionChoice>>;
  return React.Children.toArray(node.props.children).map(findChoice).find(Boolean);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.apiFetch.mockResolvedValue({ id: "draft-id" });
});

it("uses the regular type chooser before making an admin draft", () => {
  const choice = findChoice(NewExhibitionButton())!.props;
  expect(choice.pendingType).toBeNull();
  choice.onPickType("public");
  expect(mocks.setPendingType).toHaveBeenCalledWith("public");
  expect(mocks.apiFetch).not.toHaveBeenCalled();
});

it("creates an AI group draft through the shared chooser and opens its editor", async () => {
  const choice = findChoice(NewExhibitionButton())!.props;
  choice.onCreate("public", "ai");
  choice.onCreate("public", "ai");

  expect(mocks.apiFetch).toHaveBeenCalledOnce();
  const [url, request] = mocks.apiFetch.mock.calls[0];
  expect(url).toBe("/api/exhibitions");
  expect(JSON.parse(request.body)).toMatchObject({ type: "public", contentKind: "ai", fillMode: "open_call" });
  await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/draft-id"));
});
