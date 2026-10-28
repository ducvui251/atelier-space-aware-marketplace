import { describe, expect, it } from "vitest";
import { sniffAudio } from "./audio-sniff";

const ascii = (text: string) => new Uint8Array([...text].map((c) => c.charCodeAt(0)));
const withTail = (head: Uint8Array) => new Uint8Array([...head, ...new Array(16).fill(0)]);

describe("sniffAudio", () => {
  it("names the four accepted formats by their first bytes", () => {
    expect(sniffAudio(withTail(ascii("fLaC")))).toBe("flac");
    expect(sniffAudio(withTail(ascii("OggS")))).toBe("ogg");
    expect(sniffAudio(withTail(ascii("RIFF\0\0\0\0WAVE")))).toBe("wav");
    expect(sniffAudio(withTail(ascii("ID3")))).toBe("mp3");
    expect(sniffAudio(withTail(new Uint8Array([0xff, 0xfb, 0x90])))).toBe("mp3");
  });

  it("refuses text, images, other RIFF files and empty input, whatever the file is called", () => {
    expect(sniffAudio(ascii("hello world, not audio"))).toBeNull();
    expect(sniffAudio(withTail(new Uint8Array([0x89, 0x50, 0x4e, 0x47])))).toBeNull();
    expect(sniffAudio(withTail(ascii("RIFF\0\0\0\0AVI ")))).toBeNull();
    expect(sniffAudio(new Uint8Array())).toBeNull();
  });
});
