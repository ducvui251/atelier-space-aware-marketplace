"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { DEFAULT_GUIDED_CAMERA_HEIGHT } from "@atelier/contracts";
import * as THREE from "three";
import type { GuidedTourTarget } from "./ExhibitionLiveScene";
import { prefersReducedMotion } from "./reduced-motion";
import { getPremadeFloor } from "./premade-floor";

export function GuidedTourCamera({ target, elevation, onArrive, useModelFloor = true }: { target: GuidedTourTarget | null; elevation: number; onArrive?: () => void; useModelFloor?: boolean }) {
  const { camera, scene } = useThree();
  const ground = useRef(0);
  const transition = useRef<{
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromQuaternion: THREE.Quaternion;
    toQuaternion: THREE.Quaternion;
    elapsed: number;
  } | null>(null);

  const pointId = target?.point.id;
  const x = target?.point.position[0];
  const z = target?.point.position[1];
  const cameraYaw = target?.point.cameraYaw;
  const cameraPitch = target?.point.cameraPitch;
  const cameraRoll = target?.point.cameraRoll;
  const cameraHeight = target?.point.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT;
  const nextX = target?.nextPosition?.[0];
  const nextZ = target?.nextPosition?.[1];

  useEffect(() => {
    if (!pointId || x === undefined || z === undefined) {
      transition.current = null;
      return;
    }
    const y = elevation + cameraHeight;
    const floor = useModelFloor ? getPremadeFloor(scene) : null;
    ground.current = floor?.height(camera.position.x, camera.position.z, camera.position.y - cameraHeight, true) ?? elevation;
    const toPosition = new THREE.Vector3(x, y, z);
    const lookObject = new THREE.Object3D();
    lookObject.position.copy(toPosition);
    if (cameraYaw !== undefined || cameraPitch !== undefined || cameraRoll !== undefined) {
      lookObject.rotation.order = "YXZ";
      lookObject.rotation.set(cameraPitch ?? 0, cameraYaw ?? 0, cameraRoll ?? 0);
    } else {
      const lookAt = nextX !== undefined && nextZ !== undefined
        ? new THREE.Vector3(nextX, y, nextZ)
        : new THREE.Vector3(0, y, 0);
      if (lookAt.distanceToSquared(toPosition) < 0.1) lookAt.z -= 1;
      lookObject.lookAt(lookAt);
    }
    transition.current = {
      fromPosition: camera.position.clone(),
      toPosition,
      fromQuaternion: camera.quaternion.clone(),
      toQuaternion: lookObject.quaternion,
      elapsed: 0,
    };
  }, [camera, scene, cameraHeight, cameraPitch, cameraRoll, cameraYaw, elevation, pointId, x, z, nextX, nextZ, useModelFloor]);

  useFrame((_, delta) => {
    const motion = transition.current;
    if (!motion) return;
    motion.elapsed += delta;
    const progress = prefersReducedMotion() ? 1 : Math.min(motion.elapsed / 1.25, 1);
    const eased = progress * progress * (3 - 2 * progress);
    camera.position.lerpVectors(motion.fromPosition, motion.toPosition, eased);
    const floor = useModelFloor ? getPremadeFloor(scene) : null;
    if (floor) {
      ground.current = floor.height(camera.position.x, camera.position.z, ground.current) ?? ground.current;
      camera.position.y = ground.current + cameraHeight;
    }
    camera.quaternion.slerpQuaternions(motion.fromQuaternion, motion.toQuaternion, eased);
    if (progress >= 1) {
      transition.current = null;
      onArrive?.();
    }
  });

  return null;
}

