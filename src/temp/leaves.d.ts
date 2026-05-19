import * as THREE from "three"
import type { LeafCluster } from "./branches"

export interface LeafPalette {
	lit?: string
	mid?: string
	dark?: string
}

export function buildLeaves(opts: {
	clusters: LeafCluster[]
	treePositions: THREE.Vector3[]
	leavesPerTree: number
	camera: THREE.Camera
	lightDir: THREE.Vector3
	material: THREE.Material
	palette?: LeafPalette
	lighting?: boolean
}): THREE.InstancedMesh
