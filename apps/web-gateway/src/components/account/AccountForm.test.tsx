import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => auth.value }));
vi.mock("./ArtistAvatarUpload", () => ({ ArtistAvatarUpload: () => <p>AVATAR</p> }));
import { AccountForm } from "./AccountForm";

const buyer = { currentUser: { fullName: "Vu", phone: "", role: "buyer", email: "vui1@gmail.com" }, currentArtist: null, updateProfile: vi.fn(), refreshUser: vi.fn() };
const artist = { ...buyer, currentUser: { ...buyer.currentUser, role: "artist" }, currentArtist: { imageUrl: "/a.jpg", bio: "", portfolioUrl: "", originPostalCode: "", originCountry: "", originPhone: "", originEmail: "", originState: "" } };
const html = () => renderToStaticMarkup(<AccountForm aside={<p>ADDRESSES</p>} passwordPanel={<p>PASSWORD FORM</p>} />);

beforeEach(() => vi.stubGlobal("React", React));

it("Change password is a button beside Save changes; its form stays closed until the button is pressed", () => {
  for (const who of [buyer, artist]) {
    auth.value = who;
    const markup = html();
    expect(markup).toMatch(/Save changes<\/button><button[^>]*aria-expanded="false"[^>]*aria-controls="change-password-panel"[^>]*>Change password/);
    expect(markup).not.toContain("PASSWORD FORM");
    expect(markup).not.toContain('id="change-password-panel"');
  }
});

it("a buyer's addresses take the right-hand column, beside the profile (where Change password used to be)", () => {
  auth.value = buyer;
  const markup = html();
  expect(markup).toContain("lg:grid-cols-2");
  expect(markup.indexOf("ADDRESSES")).toBeGreaterThan(markup.indexOf("Save changes"));
  expect(markup.match(/ADDRESSES/g)).toHaveLength(1);
  expect(markup).not.toContain("AVATAR");
});

it("an artist's addresses go full width under the profile and the avatar, not in a column beside a much taller form", () => {
  auth.value = artist;
  const markup = html();
  const [save, avatar, addresses] = [markup.indexOf("Save changes"), markup.indexOf("AVATAR"), markup.indexOf("ADDRESSES")];
  expect(avatar).toBeGreaterThan(save);
  expect(addresses).toBeGreaterThan(avatar);
  expect(markup.match(/ADDRESSES/g)).toHaveLength(1);
});

it("an admin gets no Change password button, and the addresses still show", () => {
  auth.value = { ...buyer, currentUser: { ...buyer.currentUser, role: "admin" } };
  const markup = html();
  expect(markup).not.toContain("Change password");
  expect(markup).toContain("Save changes");
  expect(markup).toContain("ADDRESSES");
});

it("renders nothing for a signed-out visitor", () => {
  auth.value = { currentUser: null, currentArtist: null, updateProfile: vi.fn(), refreshUser: vi.fn() };
  expect(html()).toBe("");
});
