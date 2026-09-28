"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";

function createConcreteTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 17;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const broad = Math.sin((x / size) * Math.PI * 8) * 3 + Math.cos((y / size) * Math.PI * 6) * 3;
      const grain = (random() - 0.5) * 16;
      const value = Math.max(0, Math.min(255, 238 + broad + grain));
      const offset = (y * size + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 5);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

let wallTextureMaps: { map: THREE.DataTexture; bumpMap: THREE.DataTexture } | undefined;

export function getWallTextureMaps() {
  if (wallTextureMaps) return wallTextureMaps;

  const size = 256;
  const colorData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  let seed = 29;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const broad = Math.sin((x / size) * Math.PI * 10 + Math.sin((y / size) * Math.PI * 4)) * 3
        + Math.cos((y / size) * Math.PI * 8 + Math.sin((x / size) * Math.PI * 2)) * 2;
      const grain = (random() - 0.5) * 12;
      const offset = (y * size + x) * 4;
      const color = Math.max(0, Math.min(255, 242 + broad + grain));
      const relief = Math.max(0, Math.min(255, 128 + (broad + grain) * 4));
      for (let channel = 0; channel < 3; channel += 1) {
        colorData[offset + channel] = color;
        bumpData[offset + channel] = relief;
      }
      colorData[offset + 3] = 255;
      bumpData[offset + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(colorData, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  wallTextureMaps = { map, bumpMap };
  return wallTextureMaps;
}

export function useConcreteTexture(enabled: boolean) {
  const texture = useMemo(() => enabled ? createConcreteTexture() : null, [enabled]);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}
