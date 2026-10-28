/**
 * One byte range of a file `size` bytes long (inclusive ends). "unsatisfiable" starts past the end (answer 416);
 * null means serve the whole file: no header, one this does not understand, or several ranges.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (match[1] === "" && match[2] === "")) return null;
  let start: number;
  let end: number;
  if (match[1] === "") {
    start = Math.max(0, size - Number(match[2])); // "-500": the last 500 bytes
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
    if (match[2] !== "" && Number(match[2]) < start) return null;
  }
  return start >= size ? "unsatisfiable" : { start, end };
}
