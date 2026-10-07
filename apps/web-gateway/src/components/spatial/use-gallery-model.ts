"use client";

import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { KTX2Loader } from "three-stdlib";

// Share the decoder for the same lifetime as useGLTF's cached models.
const ktx2Loader = new KTX2Loader().setTranscoderPath("/basis/").setWorkerLimit(2);

export function useGalleryModel(path: string) {
  const gl = useThree((state) => state.gl);
  return useGLTF(path, "/draco/", true, (loader) => {
    loader.setKTX2Loader(ktx2Loader.detectSupport(gl));
  });
}
