import * as THREE from 'three';
import { Collider } from '../types';

const PLAYER_RADIUS = 0.3;
const PLAYER_HEIGHT = 1.4;

const _tmpBox = new THREE.Box3();

function playerBoxAt(x: number, z: number): THREE.Box3 {
  return _tmpBox.set(
    new THREE.Vector3(x - PLAYER_RADIUS, 0, z - PLAYER_RADIUS),
    new THREE.Vector3(x + PLAYER_RADIUS, PLAYER_HEIGHT, z + PLAYER_RADIUS)
  );
}

export function collidesAt(x: number, z: number, colliders: Collider[]): boolean {
  const box = playerBoxAt(x, z);
  for (const c of colliders) {
    if (box.intersectsBox(c.box)) return true;
  }
  return false;
}

export function addCollider(
  colliders: Collider[],
  debugGroup: THREE.Group,
  cx: number, cz: number,
  w: number, d: number, h = 2
): Collider {
  const center = new THREE.Vector3(cx, h / 2, cz);
  const box = new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(w, h, d));
  const collider: Collider = { box };
  colliders.push(collider);

  const dbg = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ color: 0xff0000, wireframe: true })
  );
  dbg.position.copy(center);
  debugGroup.add(dbg);
  return collider;
}
