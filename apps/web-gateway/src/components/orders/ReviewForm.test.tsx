import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
vi.mock("@/lib/client/api", () => ({ apiFetch: vi.fn(), requestError: vi.fn() }));
import { ReviewForm } from "./ReviewForm";

it("is five stars, a comment box and a Submit review button", () => {
  const out = renderToStaticMarkup(<ReviewForm orderId="o1" />);
  expect(out.match(/aria-label="\d stars"/g)).toHaveLength(5);
  expect(out).toContain("<textarea");
  expect(out).toContain("Submit review");
});

it("puts the order's other actions in the same row as Submit review, right after it", () => {
  const out = renderToStaticMarkup(<ReviewForm orderId="o1" actions={<><button>Request return</button><button>Report a problem</button></>} />);
  expect(out).toMatch(/Submit review<\/button><button>Request return<\/button><button>Report a problem<\/button>/);
});
