import * as THREE from "three"
import { buildTrunkAndBranches, type LeafCluster } from "../temp/branches"
import { buildLeaves, type LeafPalette } from "../temp/leaves"
import { loadLeafTexture } from "../temp/textures"
import { createLeafMaterial, type UniformRef } from "../temp/leafMaterial"
import { addCollider } from "../systems/collision"
import type { Collider } from "../types"

const MAX_HITS = 4
const WOBBLE_DURATION = 0.6
const WOBBLE_AMPL = 0.28
const WOBBLE_FREQ = 14
const WOBBLE_DECAY = 4.5

export interface TreeSystem {
	update(time: number): void
	chop(pos: THREE.Vector3, range: number): boolean
	setLeavesPerTree(n: number): void
	setLeafPalette(palette: LeafPalette): void
	setLeafLighting(on: boolean): void
}

interface TreeOptions {
	count: number
	spawnRadius: number
	minSpacing?: number
	variants?: number
	leavesPerTree?: number
	scale?: number
	sunDir: THREE.Vector3
	colliders: Collider[]
	debugGroup: THREE.Group
	palette?: LeafPalette
	lighting?: boolean
}

interface Variant {
	geo: THREE.BufferGeometry
	clusters: LeafCluster[]
}

interface LeafSet {
	mesh: THREE.InstancedMesh
	positions: Float32Array
	scales: Float32Array
	quats: Float32Array
	hidden: Uint8Array
}

interface TreeRecord {
	variantIdx: number
	idxInVariant: number
	worldPos: THREE.Vector3
	trunkMesh: THREE.InstancedMesh
	trunkIdx: number
	trunkBase: THREE.Matrix4
	leafSet: LeafSet
	leafStart: number
	leafEnd: number
	collider: Collider
	alive: boolean
	hits: number
	wobbleStart: number
	wobbleAxis: THREE.Vector3
}

function scatterPositions(count: number, radius: number, minSpacing: number): THREE.Vector3[] {
	const out: THREE.Vector3[] = []
	for (let i = 0; i < count; i++) {
		let placed = false
		for (let tries = 0; tries < 30 && !placed; tries++) {
			const x = (Math.random() - 0.5) * 2 * radius
			const z = (Math.random() - 0.5) * 2 * radius
			if (out.every((p) => Math.hypot(p.x - x, p.z - z) >= minSpacing)) {
				out.push(new THREE.Vector3(x, 0, z))
				placed = true
			}
		}
		if (!placed)
			out.push(
				new THREE.Vector3((Math.random() - 0.5) * 2 * radius, 0, (Math.random() - 0.5) * 2 * radius),
			)
	}
	return out
}

function scaleClusters(clusters: LeafCluster[], k: number): LeafCluster[] {
	return clusters.map((c) => ({ cx: c.cx * k, cy: c.cy * k, cz: c.cz * k, r: c.r * k }))
}

export function spawnTrees(
	scene: THREE.Scene,
	camera: THREE.Camera,
	opts: TreeOptions,
): TreeSystem {
	const { count, spawnRadius, sunDir, colliders, debugGroup } = opts
	const minSpacing = opts.minSpacing ?? 3
	const variantCount = Math.min(opts.variants ?? 5, count)
	const initialLeavesPerTree = opts.leavesPerTree ?? 280
	const scale = opts.scale ?? 1
	let currentLeavesPerTree = initialLeavesPerTree
	let currentPalette: LeafPalette = opts.palette ?? {}
	let currentLighting = opts.lighting !== false

	const positions = scatterPositions(count, spawnRadius, minSpacing)

	const variants: Variant[] = []
	for (let k = 0; k < variantCount; k++) {
		const { mergedGeo, clusters } = buildTrunkAndBranches()
		variants.push({ geo: mergedGeo, clusters })
	}

	const trunkMat = new THREE.MeshStandardMaterial({
		color: 0x6b4a2b,
		roughness: 0.95,
	})

	const lightDir = sunDir.clone().normalize()

	const leafTex = loadLeafTexture(() => {})
	const { material: leafMat, uTime } = createLeafMaterial(leafTex)

	const byVariant: THREE.Vector3[][] = variants.map(() => [])
	for (const p of positions) {
		const k = Math.floor(Math.random() * variantCount)
		byVariant[k].push(p)
	}

	const trees: TreeRecord[] = []
	const leafSetByVariant = new Map<number, LeafSet>()

	const buildDummy = new THREE.Object3D()
	const decompP = new THREE.Vector3()
	const decompQ = new THREE.Quaternion()
	const decompS = new THREE.Vector3()
	const decompM = new THREE.Matrix4()
	const baseQ = new THREE.Quaternion()
	const baseScale = new THREE.Vector3(scale, scale, scale)

	const collRadius = 0.35 * scale
	const collHeight = 4.5 * scale
	const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0)

	function buildLeavesForVariant(
		k: number,
		positionsK: THREE.Vector3[],
		leavesCount: number,
	): { leafSet: LeafSet; leavesPerTreeActual: number } {
		const scaledClusters = scaleClusters(variants[k].clusters, scale)
		const leaves = buildLeaves({
			clusters: scaledClusters,
			treePositions: positionsK,
			leavesPerTree: leavesCount,
			camera,
			lightDir,
			material: leafMat,
			palette: currentPalette,
			lighting: currentLighting,
		})
		scene.add(leaves)

		const n = leaves.count
		const lpos = new Float32Array(n * 3)
		const lscale = new Float32Array(n)
		const lquat = new Float32Array(n * 4)
		const lhidden = new Uint8Array(n)
		for (let i = 0; i < n; i++) {
			leaves.getMatrixAt(i, decompM)
			decompM.decompose(decompP, decompQ, decompS)
			lpos[i * 3] = decompP.x
			lpos[i * 3 + 1] = decompP.y
			lpos[i * 3 + 2] = decompP.z
			lscale[i] = decompS.x * scale
			lhidden[i] = decompP.y < -100 ? 1 : 0
			if (!lhidden[i]) {
				lquat[i * 4] = decompQ.x
				lquat[i * 4 + 1] = decompQ.y
				lquat[i * 4 + 2] = decompQ.z
				lquat[i * 4 + 3] = decompQ.w
				decompS.setScalar(lscale[i])
				decompM.compose(decompP, decompQ, decompS)
				leaves.setMatrixAt(i, decompM)
			}
		}
		leaves.instanceMatrix.needsUpdate = true
		const leavesPerTreeActual = scaledClusters.reduce((s, c) => s + (c.count ?? 0), 0)
		return {
			leafSet: { mesh: leaves, positions: lpos, scales: lscale, quats: lquat, hidden: lhidden },
			leavesPerTreeActual,
		}
	}

	function hideDeadTreeLeaves(tree: TreeRecord): void {
		for (let i = tree.leafStart; i < tree.leafEnd; i++) {
			tree.leafSet.mesh.setMatrixAt(i, zeroMat)
			tree.leafSet.hidden[i] = 1
		}
		tree.leafSet.mesh.instanceMatrix.needsUpdate = true
	}

	for (let k = 0; k < variantCount; k++) {
		const positionsK = byVariant[k]
		if (positionsK.length === 0) continue

		const trunk = new THREE.InstancedMesh(variants[k].geo, trunkMat, positionsK.length)
		trunk.castShadow = true
		trunk.receiveShadow = true
		for (let i = 0; i < positionsK.length; i++) {
			buildDummy.position.copy(positionsK[i])
			buildDummy.rotation.set(0, 0, 0)
			buildDummy.scale.setScalar(scale)
			buildDummy.updateMatrix()
			trunk.setMatrixAt(i, buildDummy.matrix)
		}
		trunk.instanceMatrix.needsUpdate = true
		scene.add(trunk)

		const { leafSet, leavesPerTreeActual } = buildLeavesForVariant(k, positionsK, initialLeavesPerTree)
		leafSetByVariant.set(k, leafSet)

		for (let i = 0; i < positionsK.length; i++) {
			const wp = positionsK[i]
			const collider = addCollider(
				colliders,
				debugGroup,
				wp.x,
				wp.z,
				collRadius * 2,
				collRadius * 2,
				collHeight,
			)
			const start = i * leavesPerTreeActual
			const end = Math.min(start + leavesPerTreeActual, leafSet.mesh.count)
			const trunkBase = new THREE.Matrix4().compose(wp, baseQ, baseScale)
			trees.push({
				variantIdx: k,
				idxInVariant: i,
				worldPos: wp,
				trunkMesh: trunk,
				trunkIdx: i,
				trunkBase,
				leafSet,
				leafStart: start,
				leafEnd: end,
				collider,
				alive: true,
				hits: 0,
				wobbleStart: -1,
				wobbleAxis: new THREE.Vector3(1, 0, 0),
			})
		}
	}

	const tmpP = new THREE.Vector3()
	const tmpS = new THREE.Vector3()
	const tmpM = new THREE.Matrix4()
	const tmpM2 = new THREE.Matrix4()
	const wobbleQ = new THREE.Quaternion()
	const storedQ = new THREE.Quaternion()
	const combinedQ = new THREE.Quaternion()
	const relP = new THREE.Vector3()
	const uTimeRef: UniformRef<number> = uTime
	let currentTime = 0

	function readStoredQuat(set: LeafSet, i: number): void {
		storedQ.set(set.quats[i * 4], set.quats[i * 4 + 1], set.quats[i * 4 + 2], set.quats[i * 4 + 3])
	}

	return {
		update(time: number) {
			currentTime = time
			uTimeRef.value = time

			for (const tree of trees) {
				if (!tree.alive || tree.wobbleStart < 0) continue
				const elapsed = time - tree.wobbleStart

				if (elapsed > WOBBLE_DURATION) {
					tree.wobbleStart = -1
					tree.trunkMesh.setMatrixAt(tree.trunkIdx, tree.trunkBase)
					tree.trunkMesh.instanceMatrix.needsUpdate = true
					for (let i = tree.leafStart; i < tree.leafEnd; i++) {
						if (tree.leafSet.hidden[i]) continue
						tmpP.set(
							tree.leafSet.positions[i * 3],
							tree.leafSet.positions[i * 3 + 1],
							tree.leafSet.positions[i * 3 + 2],
						)
						readStoredQuat(tree.leafSet, i)
						tmpS.setScalar(tree.leafSet.scales[i])
						tmpM.compose(tmpP, storedQ, tmpS)
						tree.leafSet.mesh.setMatrixAt(i, tmpM)
					}
					tree.leafSet.mesh.instanceMatrix.needsUpdate = true
					continue
				}

				const decay = Math.exp(-elapsed * WOBBLE_DECAY)
				const angle = WOBBLE_AMPL * Math.sin(elapsed * WOBBLE_FREQ) * decay
				wobbleQ.setFromAxisAngle(tree.wobbleAxis, angle)

				tmpM2.compose(tree.worldPos, wobbleQ, baseScale)
				tree.trunkMesh.setMatrixAt(tree.trunkIdx, tmpM2)
				tree.trunkMesh.instanceMatrix.needsUpdate = true

				for (let i = tree.leafStart; i < tree.leafEnd; i++) {
					if (tree.leafSet.hidden[i]) continue
					relP.set(
						tree.leafSet.positions[i * 3] - tree.worldPos.x,
						tree.leafSet.positions[i * 3 + 1] - tree.worldPos.y,
						tree.leafSet.positions[i * 3 + 2] - tree.worldPos.z,
					)
					relP.applyQuaternion(wobbleQ).add(tree.worldPos)
					readStoredQuat(tree.leafSet, i)
					combinedQ.copy(wobbleQ).multiply(storedQ)
					tmpS.setScalar(tree.leafSet.scales[i])
					tmpM.compose(relP, combinedQ, tmpS)
					tree.leafSet.mesh.setMatrixAt(i, tmpM)
				}
				tree.leafSet.mesh.instanceMatrix.needsUpdate = true
			}
		},
		chop(pos: THREE.Vector3, range: number): boolean {
			let bestIdx = -1
			let bestDist = range
			for (let i = 0; i < trees.length; i++) {
				const t = trees[i]
				if (!t.alive) continue
				const d = Math.hypot(t.worldPos.x - pos.x, t.worldPos.z - pos.z)
				if (d < bestDist) {
					bestDist = d
					bestIdx = i
				}
			}
			if (bestIdx === -1) return false
			const tree = trees[bestIdx]
			tree.hits++

			if (tree.hits >= MAX_HITS) {
				tree.alive = false
				tree.trunkMesh.setMatrixAt(tree.trunkIdx, zeroMat)
				tree.trunkMesh.instanceMatrix.needsUpdate = true
				hideDeadTreeLeaves(tree)
				const ci = colliders.indexOf(tree.collider)
				if (ci !== -1) colliders.splice(ci, 1)
			} else {
				const dx = tree.worldPos.x - pos.x
				const dz = tree.worldPos.z - pos.z
				const len = Math.hypot(dx, dz) || 1
				tree.wobbleAxis.set(dz / len, 0, -dx / len)
				tree.wobbleStart = currentTime
			}

			return true
		},
		setLeavesPerTree(newCount: number): void {
			currentLeavesPerTree = newCount
			rebuildAllLeafSets()
		},
		setLeafPalette(palette: LeafPalette): void {
			currentPalette = { ...currentPalette, ...palette }
			rebuildAllLeafSets()
		},
		setLeafLighting(on: boolean): void {
			currentLighting = on
			rebuildAllLeafSets()
		},
	}

	function rebuildAllLeafSets(): void {
		for (const set of leafSetByVariant.values()) {
			scene.remove(set.mesh)
			set.mesh.geometry.dispose()
		}
		leafSetByVariant.clear()

		for (let k = 0; k < variantCount; k++) {
			const positionsK = byVariant[k]
			if (positionsK.length === 0) continue
			const { leafSet, leavesPerTreeActual } = buildLeavesForVariant(
				k,
				positionsK,
				currentLeavesPerTree,
			)
			leafSetByVariant.set(k, leafSet)

			for (const tree of trees) {
				if (tree.variantIdx !== k) continue
				tree.leafSet = leafSet
				tree.leafStart = tree.idxInVariant * leavesPerTreeActual
				tree.leafEnd = Math.min(tree.leafStart + leavesPerTreeActual, leafSet.mesh.count)
				if (!tree.alive) hideDeadTreeLeaves(tree)
			}
		}
	}
}
