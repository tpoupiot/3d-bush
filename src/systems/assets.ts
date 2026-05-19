import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

interface CachedModel {
  mesh: THREE.Object3D;
  size: THREE.Vector3;
}

const loader = new GLTFLoader();
const cache = new Map<string, CachedModel>();

export async function loadModel(url: string): Promise<{ mesh: THREE.Object3D; size: THREE.Vector3 }> {
  if (cache.has(url)) {
    const c = cache.get(url)!;
    return { mesh: c.mesh.clone(true), size: c.size.clone() };
  }

  const gltf = await loader.loadAsync(url);
  const mesh = gltf.scene;
  mesh.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const box = new THREE.Box3().setFromObject(mesh);
  const size = new THREE.Vector3();
  box.getSize(size);
  cache.set(url, { mesh, size });

  return { mesh: mesh.clone(true), size: size.clone() };
}

// Charge un GLB, regroupe tous les enfants directs qui ne correspondent PAS à excludeFilter
// dans un seul Group, puis centre ce groupe (X/Z) en alignant sa base à Y=0.
export async function loadGLBAsGroup(url: string, excludeFilter: RegExp): Promise<THREE.Object3D> {
  const gltf = await loader.loadAsync(url);
  const group = new THREE.Group();

  for (const child of gltf.scene.children) {
    if (excludeFilter.test(child.name)) continue;
    const clone = child.clone(true);
    clone.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    group.add(clone);
  }

  // Centre le groupe sur X/Z et aligne la base à Y=0
  const box = new THREE.Box3().setFromObject(group);
  const center = new THREE.Vector3();
  box.getCenter(center);
  for (const child of group.children) {
    child.position.x -= center.x;
    child.position.z -= center.z;
    child.position.y -= box.min.y;
  }

  return group;
}
