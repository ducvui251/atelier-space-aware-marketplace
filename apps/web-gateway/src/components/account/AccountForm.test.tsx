import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => auth.value }));
vi.mock("./ArtistAvatarUpload", () => ({ ArtistAvatarUpload: () => <p>AVATAR</p> }));
import { AccountForm } from "./AccountForm";

const buyer = { currentUser: { fullName: "Vu", phone: "", role: "buyer", email: "vui1@gmail.com" }, currentArtist: null, updateProfile: vi.fn(), refreshUser: vi.fn() };
const artist = { ...buyer, currentUser: { ...buyer.currentUser, role: "artist" }, currentArtist: { imageUrl: "/a.jpg", bio: "", portfolioUrl: "", originPostalCode: "", originCountry: "", originPhone: "", originEmail: "", originState: "" } };
const html = () => renderToStaticMarkup(<AccountForm aside={<p>ASIDE</p>} />);

beforeEach(() => vi.stubGlobal("React", React));

it("an artist's extra section (Change password) sits under the profile form, not under the avatar beside a much taller form", () => {
  auth.value = artist;
  const markup = html();
  const [save, aside, avatar] = [markup.indexOf("Save changes"), markup.indexOf("ASIDE"), markup.indexOf("AVATAR")];
  expect(save).toBeGreaterThan(-1);
  expect(aside).toBeGreaterThan(save); // after the form's Save button
  expect(avatar).toBeGreaterThan(aside); // the avatar column comes after the whole left column, so the section is not in it
});

it("a buyer's extra section stays in the right-hand column, beside the profile", () => {
  auth.value = buyer;
  const markup = html();
  expect(markup.indexOf("ASIDE")).toBeGreaterThan(markup.indexOf("Save changes"));
  expect(markup).toContain("lg:grid-cols-2");
  expect(markup).not.toContain("AVATAR");
});

it("an admin gets no Change password section (and no empty column where it would have been)", () => {
  auth.value = { ...buyer, currentUser: { ...buyer.currentUser, role: "admin" } };
  const markup = html();
  expect(markup).not.toContain("ASIDE");
  expect(markup).not.toContain("lg:grid-cols-2");
  expect(markup).toContain("Save changes"); // the profile form itself is still there
});

it("a buyer and an artist both keep the section", () => {
  for (const who of [buyer, artist]) {
    auth.value = who;
    expect(html()).toContain("ASIDE");
  }
});

it("renders nothing for a signed-out visitor", () => {
  auth.value = { currentUser: null, currentArtist: null, updateProfile: vi.fn(), refreshUser: vi.fn() };
  expect(html()).toBe("");
});
