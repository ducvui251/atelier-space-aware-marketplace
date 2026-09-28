import * as THREE from "three";

export const SURFACE_WALLPAPERS = [
  { id: "linen", name: "Linen", color: "#e7e2d8", width: 12, height: 12, pattern: '<path d="M0 3h12M0 9h12M3 0v12M9 0v12" stroke="#b9b2a6" stroke-width=".6"/>' },
  { id: "brick", name: "Brick", color: "#d6d0c8", width: 32, height: 16, pattern: '<path d="M0 0h32M0 8h32M0 16h32M8 0v8M24 0v8M0 8v8M16 8v8M32 8v8" stroke="#aaa39a" stroke-width="1"/>' },
  { id: "dots", name: "Dots", color: "#f3f0eb", width: 16, height: 16, pattern: '<circle cx="4" cy="4" r="1.5" fill="#aaa39a"/><circle cx="12" cy="12" r="1.5" fill="#aaa39a"/>' },
  { id: "stripes", name: "Stripes", color: "#f4f1ec", width: 12, height: 12, pattern: '<path d="M0 0v12M6 0v12" stroke="#c2b9ad" stroke-width="2"/>' },
  { id: "geometric", name: "Geometric", color: "#e8e5df", width: 24, height: 24, pattern: '<path d="M0 12 12 0l12 12-12 12zM0 0l24 24M24 0 0 24" fill="none" stroke="#bdb7ae" stroke-width=".8"/>' },
  { id: "floral", name: "Floral", color: "#eeece5", width: 32, height: 32, pattern: '<g fill="none" stroke="#b2b8a5" stroke-width="1"><circle cx="16" cy="16" r="3"/><circle cx="16" cy="9" r="4"/><circle cx="23" cy="16" r="4"/><circle cx="16" cy="23" r="4"/><circle cx="9" cy="16" r="4"/></g>' },
  { id: "mosaic", name: "Mosaic", color: "#e1e5e2", width: 20, height: 20, pattern: '<path d="M0 0h9v9H0zM11 0h9v9h-9zM0 11h9v9H0zM11 11h9v9h-9z" fill="none" stroke="#aebbb6" stroke-width="1"/>' },
  { id: "terrazzo", name: "Terrazzo", color: "#e7e2da", width: 32, height: 32, pattern: '<g fill="#aaa39a"><circle cx="6" cy="7" r="2"/><circle cx="24" cy="5" r="1.5"/><circle cx="15" cy="19" r="2.5"/><circle cx="28" cy="25" r="2"/><circle cx="4" cy="29" r="1.5"/></g>' },
] as const;

const wallpaperById = new Map(SURFACE_WALLPAPERS.map((wallpaper) => [wallpaper.id, wallpaper]));
const EMPTY_TEXTURE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2' height='2'%3E%3Crect width='2' height='2' fill='white'/%3E%3C/svg%3E";

export function surfaceWallpaperTextureSource(value?: string | null): string {
  if (!value) return EMPTY_TEXTURE;
  const wallpaper = wallpaperById.get(value as (typeof SURFACE_WALLPAPERS)[number]["id"]);
  if (!wallpaper) return value;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wallpaper.width}" height="${wallpaper.height}"><rect width="100%" height="100%" fill="${wallpaper.color}"/>${wallpaper.pattern}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function configureSurfaceTexture(texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = 4;
}
