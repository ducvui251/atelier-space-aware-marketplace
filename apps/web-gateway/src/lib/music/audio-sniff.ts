export type AudioKind = "flac" | "wav" | "ogg" | "mp3";

const startsWith = (bytes: Uint8Array, text: string, at = 0) => [...text].every((char, i) => bytes[at + i] === char.charCodeAt(0));

/** What the first bytes say the file is, whatever it is called; null for anything that is not one of the four accepted audio formats. */
export function sniffAudio(head: Uint8Array): AudioKind | null {
  if (startsWith(head, "fLaC")) return "flac";
  if (startsWith(head, "OggS")) return "ogg";
  if (startsWith(head, "RIFF") && startsWith(head, "WAVE", 8)) return "wav";
  if (startsWith(head, "ID3") || (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0)) return "mp3";
  return null;
}
