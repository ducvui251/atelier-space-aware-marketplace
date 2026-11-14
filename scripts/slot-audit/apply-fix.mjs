// Applies one hand-checked correction to a baseline artwork slot. A fix is always relative to the
// baseline slot: offset [right, up] and depth (out of the wall) in metres along the slot's own axes,
// absolute width and height in metres, rotationDelta [x, y, z] degrees in the slot frame, outline verbatim.
const DEG = Math.PI / 180;
const KEYS = ['offset', 'depth', 'width', 'height', 'rotationDelta', 'outline'];

// Rotation matrix (row-major 3x3) for Euler angles in degrees, order XYZ (three.js convention).
function eulerMatrix([x, y, z]) {
  const a = Math.cos(x * DEG), b = Math.sin(x * DEG), c = Math.cos(y * DEG), d = Math.sin(y * DEG), e = Math.cos(z * DEG), f = Math.sin(z * DEG);
  return [
    [c * e, -c * f, d],
    [a * f + b * d * e, a * e - b * d * f, -b * c],
    [b * f - a * d * e, b * e + a * d * f, a * c],
  ];
}

function multiply(m, n) {
  return m.map(row => [0, 1, 2].map(j => row[0] * n[0][j] + row[1] * n[1][j] + row[2] * n[2][j]));
}

// Same extraction as three.js Euler.setFromRotationMatrix(m, 'XYZ'), in degrees.
function matrixEuler(m) {
  const y = Math.asin(Math.min(1, Math.max(-1, m[0][2])));
  const [x, z] = Math.abs(m[0][2]) < 0.9999999 ? [Math.atan2(-m[1][2], m[2][2]), Math.atan2(-m[0][1], m[0][0])] : [Math.atan2(m[2][1], m[1][1]), 0];
  return [x / DEG, y / DEG, z / DEG];
}

const column = (m, j) => [m[0][j], m[1][j], m[2][j]];

function slotMatrix(slot) {
  return eulerMatrix(slot.rotation ?? [0, Math.atan2(slot.normal[0], slot.normal[1]) / DEG, 0]);
}

export function applyFix(slot, fix) {
  const matrix = slotMatrix(slot);
  const [right, up, normal] = [0, 1, 2].map(j => column(matrix, j));
  const [across, along] = fix.offset ?? [0, 0], depth = fix.depth ?? 0;
  const result = { ...slot, center: slot.center.map((value, i) => value + right[i] * across + up[i] * along + normal[i] * depth) };
  if (fix.width !== undefined) result.width = fix.width;
  if (fix.height !== undefined) result.height = fix.height;
  if (fix.outline !== undefined) result.outline = fix.outline.map(point => [...point]);
  if (fix.rotationDelta) {
    const turned = multiply(matrix, eulerMatrix(fix.rotationDelta));
    const facing = column(turned, 2), length = Math.hypot(facing[0], facing[2]);
    result.normal = [facing[0] / length, facing[2] / length];
    result.rotation = matrixEuler(turned);
  }
  // Keep the input's key order; a newly added rotation goes right after normal, as in the slot type.
  if (!('rotation' in slot) && 'rotation' in result) {
    const ordered = {};
    for (const key of Object.keys(slot)) { ordered[key] = result[key]; if (key === 'normal') ordered.rotation = result.rotation; }
    return { ...ordered, ...result };
  }
  return result;
}

const finite = value => typeof value === 'number' && Number.isFinite(value);
const pair = value => Array.isArray(value) && value.length === 2 && value.every(finite);

export function fixError(slot, fix) {
  if (!fix || typeof fix !== 'object' || Array.isArray(fix)) return 'fix must be an object';
  const unknown = Object.keys(fix).find(key => !KEYS.includes(key));
  if (unknown) return `unknown fix field "${unknown}"`;
  if (fix.offset !== undefined) {
    if (!pair(fix.offset)) return 'offset must be [right, up] metres';
    if (fix.offset.some(value => Math.abs(value) > 0.5)) return `offset ${JSON.stringify(fix.offset)} exceeds 0.5 m`;
  }
  if (fix.depth !== undefined) {
    if (!finite(fix.depth)) return 'depth must be a number of metres';
    if (Math.abs(fix.depth) > 0.15) return `depth ${fix.depth} exceeds 0.15 m`;
  }
  for (const key of ['width', 'height']) {
    if (fix[key] === undefined) continue;
    if (!finite(fix[key])) return `${key} must be a number of metres`;
    if (fix[key] < slot[key] * 0.5 || fix[key] > slot[key] * 1.5) return `${key} ${fix[key]} is outside 50%-150% of the baseline ${slot[key]}`;
  }
  if (fix.rotationDelta !== undefined) {
    if (!Array.isArray(fix.rotationDelta) || fix.rotationDelta.length !== 3 || !fix.rotationDelta.every(finite)) return 'rotationDelta must be [x, y, z] degrees';
    if (fix.rotationDelta.some(value => Math.abs(value) > 15)) return `rotationDelta ${JSON.stringify(fix.rotationDelta)} exceeds 15 degrees`;
  }
  if (fix.outline !== undefined && (!Array.isArray(fix.outline) || fix.outline.length < 3 || !fix.outline.every(pair))) return 'outline must be at least three [x, y] points';
  return null;
}

// Rounds every number to 6 decimals, the precision the slot data files are written with.
export const round = value => Array.isArray(value) ? value.map(round) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, round(item)])) : typeof value === 'number' ? Number(value.toFixed(6)) || 0 : value;
