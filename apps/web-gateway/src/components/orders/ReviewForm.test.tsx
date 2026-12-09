import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
vi.mock("@/lib/client/api", () => ({ apiFetch: vi.fn(), requestError: vi.fn() }));
import { ReviewForm } from "./ReviewForm";

it("starts as a Rate this order button: no stars and no comment box until it is pressed", () => {
  const out = renderToStaticMarkup(<ReviewForm orderId="o1" />);
  expect(out).toContain("Rate this order");
  expect(out).not.toContain("stars");
  expect(out).not.toContain("<textarea");
});

it("puts the order's other actions in the same row as the button, right after it", () => {
  const out = renderToStaticMarkup(<ReviewForm orderId="o1" actions={<><button>Request return</button><button>Report a problem</button></>} />);
  expect(out).toMatch(/Rate this order<\/button><button>Request return<\/button><button>Report a problem<\/button>/);
});

it("shows an order's saved review with Edit review, not an empty form", () => {
  const out = renderToStaticMarkup(<ReviewForm orderId="o1" review={{ rating: 4, comment: "Lovely print" }} actions={<button>Report a problem</button>} />);
  expect(out).toContain("Your review");
  expect(out).toContain('aria-label="Rated 4 out of 5 stars"');
  expect(out).toContain("Lovely print");
  expect(out).toMatch(/Edit review<\/button><button>Report a problem<\/button>/);
  expect(out).not.toContain("<textarea");
  expect(out).not.toContain("Rate this order");
});
