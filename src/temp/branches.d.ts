import * as THREE from "three"

export interface LeafCluster {
	cx: number
	cy: number
	cz: number
	r: number
	count?: number
}

export function buildTrunkAndBranches(): {
	mergedGeo: THREE.BufferGeometry
	clusters: LeafCluster[]
}
