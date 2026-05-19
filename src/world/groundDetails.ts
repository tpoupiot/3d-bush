import * as THREE from "three"
import { mulberry32, SimplexNoise } from "./noise"
import type { Collider } from "../types"

interface DetailsOpts {
	colliders?: Collider[]
	area?: number
	tuftCount?: number
	seed?: number
	avoidCenterRadius?: number
	tuftDark?: string
	tuftLit?: string
	sampleHeight?: (x: number, z: number) => number
}

interface DetailsSystem {
	meshes: THREE.InstancedMesh[]
}

function pointBlocked(x: number, z: number, colliders: Collider[]): boolean {
	for (const c of colliders) {
		if (
			x >= c.box.min.x &&
			x <= c.box.max.x &&
			z >= c.box.min.z &&
			z <= c.box.max.z
		)
			return true
	}
	return false
}

function buildTuftGeometry(width: number, height: number): THREE.BufferGeometry {
	const geo = new THREE.BufferGeometry()
	const w = width / 2
	const verts: number[] = []
	const colors: number[] = []
	const indices: number[] = []

	const base = new THREE.Color("#1f4a16")
	const tip = new THREE.Color("#9adf5a")

	for (let q = 0; q < 3; q++) {
		const angle = (q * Math.PI) / 3
		const cos = Math.cos(angle)
		const sin = Math.sin(angle)
		const x1 = -w * cos
		const z1 = -w * sin
		const x2 = w * cos
		const z2 = w * sin
		const offset = q * 4
		verts.push(x1, 0, z1)
		verts.push(x2, 0, z2)
		verts.push(x2, height, z2)
		verts.push(x1, height, z1)
		colors.push(base.r, base.g, base.b)
		colors.push(base.r, base.g, base.b)
		colors.push(tip.r, tip.g, tip.b)
		colors.push(tip.r, tip.g, tip.b)
		indices.push(offset, offset + 1, offset + 2)
		indices.push(offset, offset + 2, offset + 3)
	}

	geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3))
	geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
	geo.setIndex(indices)
	geo.computeVertexNormals()
	return geo
}

export function spawnGroundDetails(
	scene: THREE.Scene,
	opts: DetailsOpts = {},
): DetailsSystem {
	const colliders = opts.colliders ?? []
	const area = opts.area ?? 60
	const tuftCount = opts.tuftCount ?? 4000
	const seed = opts.seed ?? Math.floor(Math.random() * 1e9)
	const avoidCenterRadius = opts.avoidCenterRadius ?? 1.2
	const sampleHeight = opts.sampleHeight ?? (() => 0)

	const rng = mulberry32(seed)
	const densityNoise = new SimplexNoise(mulberry32(seed ^ 0x12345))

	const tuftGeo = buildTuftGeometry(0.18, 0.28)
	const tuftMat = new THREE.MeshStandardMaterial({
		vertexColors: true,
		side: THREE.DoubleSide,
		flatShading: true,
		roughness: 1.0,
	})

	type Sample = { x: number; z: number }

	function gatherPlacements(target: number, densityBias: number): Sample[] {
		const out: Sample[] = []
		const maxTries = target * 5
		let tries = 0
		while (out.length < target && tries < maxTries) {
			tries++
			const x = (rng() - 0.5) * 2 * area
			const z = (rng() - 0.5) * 2 * area
			if (Math.hypot(x, z) < avoidCenterRadius) continue
			if (pointBlocked(x, z, colliders)) continue
			const d = densityNoise.fbm2D(x * 0.08, z * 0.08, 3, 0.5, 2.0)
			const density = (d + 1) / 2
			if (rng() > density * densityBias + (1 - densityBias)) continue
			out.push({ x, z })
		}
		return out
	}

	const tuftPlacements = gatherPlacements(tuftCount, 0.7)
	const dummy = new THREE.Object3D()

	const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftPlacements.length)
	tuftMesh.castShadow = false
	tuftMesh.receiveShadow = true
	tuftMesh.frustumCulled = false
	for (let i = 0; i < tuftPlacements.length; i++) {
		const p = tuftPlacements[i]
		const y = sampleHeight(p.x, p.z)
		dummy.position.set(p.x, y, p.z)
		dummy.rotation.set(0, rng() * Math.PI * 2, 0)
		const s = 0.7 + rng() * 0.7
		dummy.scale.set(s, s * (0.85 + rng() * 0.4), s)
		dummy.updateMatrix()
		tuftMesh.setMatrixAt(i, dummy.matrix)
	}
	tuftMesh.instanceMatrix.needsUpdate = true
	scene.add(tuftMesh)

	return { meshes: [tuftMesh] }
}
