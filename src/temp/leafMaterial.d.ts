import * as THREE from "three"

export interface UniformRef<T> {
	value: T
}

export function createLeafMaterial(texture: THREE.Texture): {
	material: THREE.Material
	uTime: UniformRef<number>
}
