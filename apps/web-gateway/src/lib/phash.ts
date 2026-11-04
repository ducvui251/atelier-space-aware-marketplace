/**
 * Perceptual hash of an image (64-bit difference hash). Two files of the same picture hash alike even after a
 * screenshot, a resize or a JPEG re-save, which a byte hash (the upload's sha256) cannot do. The artwork service uses
 * it to carry an earlier AI verdict over to a re-upload of the same picture and to flag a copy of someone else's work.
 *
 * Returned as a signed decimal string: that is how a Postgres bigint travels through JSON without losing precision.
 */
const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;
// BigInt() calls rather than 0n/1n literals: the gateway's TypeScript target is below ES2020.
const ZERO = BigInt(0);
const ONE = BigInt(1);

/** The dHash of a 9x8 grayscale grid: one bit per pixel, 1 when it is brighter than its right-hand neighbour. */
export function dHashOfGrid(gray: ArrayLike<number>): string {
  let hash = ZERO;
  for (let y = 0; y < HASH_HEIGHT; y++) {
    for (let x = 0; x < HASH_WIDTH - 1; x++) {
      hash = (hash << ONE) | (gray[y * HASH_WIDTH + x]! > gray[y * HASH_WIDTH + x + 1]! ? ONE : ZERO);
    }
  }
  return BigInt.asIntN(64, hash).toString();
}

/** Number of bits in which two hashes differ; small (about 6 or less) means the same picture. */
export function hammingDistance(a: string, b: string): number {
  let diff = BigInt.asUintN(64, BigInt(a)) ^ BigInt.asUintN(64, BigInt(b));
  let bits = 0;
  while (diff) { bits += Number(diff & ONE); diff >>= ONE; }
  return bits;
}

/** The hash of an uploaded image, or null when it cannot be read (an odd file must never fail the upload). */
export async function phashOfImage(image: Uint8Array | Buffer): Promise<string | null> {
  try {
    const { default: sharp } = await import("sharp");
    // flatten onto white so a transparent PNG and its screenshot hash alike; `fill` ignores aspect ratio on purpose.
    const gray = await sharp(image, { failOn: "none" }).flatten({ background: "#ffffff" }).grayscale().resize(HASH_WIDTH, HASH_HEIGHT, { fit: "fill" }).raw().toBuffer();
    return dHashOfGrid(gray);
  } catch {
    return null;
  }
}
