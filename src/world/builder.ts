import * as THREE from "three"
import { TileMap, HeightMap, MAP_W, MAP_H, TILE_SIZE } from "../types"
import { addCollider } from "../systems/collision"
import { loadModel } from "../systems/assets"
import { makeBush } from "../props/pine"
import { makeCartoonPine, makeCartoonAutumnTree } from "../props/cartoon-tree"
import type { Collider } from "../types"

const ROCK_MODELS = ["/models/rock-a.glb", "/models/rock-b.glb", "/models/rock-c.glb"]
const GRASS_MODELS = ["/models/grass.glb", "/models/grass-large.glb"]
const FLOWER_MODELS = ["/models/patch-grass.glb", "/models/patch-grass-large.glb"]
const HOUSE_MODEL = "/models/structure.glb"

export const TILE_COLORS: Record<number, number> = {
	0: 0x6fbf73,
	1: 0xe6d4a0,
	2: 0x6fbf73,
	3: 0x6fbf73,
	4: 0x6fbf73,
	5: 0x4a90c4,
	6: 0x6fbf73,
	7: 0x8a8a90,
	8: 0x3a7a22,
	9: 0xc47820,
}

export function tileToWorld(tx: number, ty: number): { x: number; z: number } {
	return { x: tx * TILE_SIZE, z: ty * TILE_SIZE }
}

export function tileHeight(tx: number, ty: number, heightMap: HeightMap): number {
	if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 0
	return heightMap[ty][tx]
}

export function buildGroundMesh(map: TileMap, heightMap: HeightMap): THREE.Mesh {
	const positions: number[] = []
	const colors: number[] = []
	const color = new THREE.Color()
	const stride = MAP_W + 1

	const rawPositions: number[] = []

	function vertexHeight(vx: number, vy: number): number {
		let sum = 0,
			count = 0
		for (const [dx, dy] of [
			[-1, -1],
			[0, -1],
			[-1, 0],
			[0, 0],
		] as [number, number][]) {
			const tx = vx + dx,
				ty = vy + dy
			if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H) {
				sum += heightMap[ty][tx]
				count++
			}
		}
		return count > 0 ? sum / count : 0
	}

	for (let vy = 0; vy <= MAP_H; vy++) {
		for (let vx = 0; vx <= MAP_W; vx++) {
			rawPositions.push(
				vx * TILE_SIZE - TILE_SIZE / 2,
				vertexHeight(vx, vy),
				vy * TILE_SIZE - TILE_SIZE / 2,
			)
		}
	}

	function getPos(vx: number, vy: number): [number, number, number] {
		const i = (vy * stride + vx) * 3
		return [rawPositions[i], rawPositions[i + 1], rawPositions[i + 2]]
	}

	for (let ty = 0; ty < MAP_H; ty++) {
		for (let tx = 0; tx < MAP_W; tx++) {
			const tile = map[ty][tx]
			const colorHex = TILE_COLORS[tile] ?? 0x6fbf73
			color.setHex(colorHex)

			const a = getPos(tx, ty)
			const b = getPos(tx + 1, ty)
			const c = getPos(tx + 1, ty + 1)
			const d = getPos(tx, ty + 1)
			positions.push(...a, ...c, ...b, ...a, ...d, ...c)
			for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b)
		}
	}

	const geo = new THREE.BufferGeometry()
	geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
	geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
	geo.computeVertexNormals()

	const mat = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 1.0,
		flatShading: true,
	})
	const mesh = new THREE.Mesh(geo, mat)
	mesh.receiveShadow = true
	return mesh
}

export async function buildWorld(
	map: TileMap,
	heightMap: HeightMap,
	placementRng: () => number,
	scene: THREE.Scene,
	colliders: Collider[],
	debugGroup: THREE.Group,
): Promise<void> {
	const [rockAssets, grassAssets, flowerAssets, houseAsset] = await Promise.all([
		Promise.all(ROCK_MODELS.map((url) => loadModel(url))),
		Promise.all(GRASS_MODELS.map((url) => loadModel(url))),
		Promise.all(FLOWER_MODELS.map((url) => loadModel(url))),
		loadModel(HOUSE_MODEL),
	])

	for (let ty = 0; ty < MAP_H; ty++) {
		for (let tx = 0; tx < MAP_W; tx++) {
			const t = map[ty][tx]
			const { x, z } = tileToWorld(tx, ty)
			const y = tileHeight(tx, ty, heightMap)

			if (t === 2) {
				const variant = flowerAssets[Math.floor(placementRng() * flowerAssets.length)]
				const mesh = variant.mesh.clone(true)
				mesh.position.set(
					x + (placementRng() - 0.5) * 0.4,
					y,
					z + (placementRng() - 0.5) * 0.4,
				)
				mesh.rotation.y = placementRng() * Math.PI * 2
				scene.add(mesh)
			}

			if (t === 3) {
				const scale = 1.5 + placementRng() * 1.0
				const ox = (placementRng() - 0.5) * TILE_SIZE * 0.8
				const oz = (placementRng() - 0.5) * TILE_SIZE * 0.8
				const pine = makeCartoonPine(placementRng)
				pine.position.set(x + ox, y, z + oz)
				pine.rotation.y = placementRng() * Math.PI * 2
				pine.scale.setScalar(scale)
				scene.add(pine)
				addCollider(
					colliders,
					debugGroup,
					x + ox,
					z + oz,
					0.28 * scale,
					0.28 * scale,
					4.5 * scale,
				)
			}

			if (t === 8) {
				const scale = 1.0 + placementRng() * 0.8
				const ox = (placementRng() - 0.5) * TILE_SIZE * 0.6
				const oz = (placementRng() - 0.5) * TILE_SIZE * 0.6
				const bush = makeBush(placementRng, x + ox, z + oz)
				bush.position.set(x + ox, y, z + oz)
				bush.rotation.y = placementRng() * Math.PI * 2
				bush.scale.setScalar(scale)
				scene.add(bush)
			}

			if (t === 9) {
				const scale = 1.5 + placementRng() * 1.0
				const ox = (placementRng() - 0.5) * TILE_SIZE * 0.8
				const oz = (placementRng() - 0.5) * TILE_SIZE * 0.8
				const tree = makeCartoonAutumnTree(placementRng)
				tree.position.set(x + ox, y, z + oz)
				tree.rotation.y = placementRng() * Math.PI * 2
				tree.scale.setScalar(scale)
				scene.add(tree)
				addCollider(
					colliders,
					debugGroup,
					x + ox,
					z + oz,
					0.28 * scale,
					0.28 * scale,
					4.5 * scale,
				)
			}

			if (t === 4) {
				const above = ty > 0 && map[ty - 1]?.[tx] === 4
				const left = map[ty]?.[tx - 1] === 4
				if (!above && !left) {
					const mesh = houseAsset.mesh.clone(true)
					const size = houseAsset.size
					mesh.position.set(x + TILE_SIZE / 2, 0, z + TILE_SIZE / 2)
					scene.add(mesh)
					addCollider(
						colliders,
						debugGroup,
						x + TILE_SIZE / 2,
						z + TILE_SIZE / 2,
						size.x / 2,
						size.z / 2,
						size.y,
					)
				}
			}

			if (t === 6) {
				const variant = grassAssets[Math.floor(placementRng() * grassAssets.length)]
				const mesh = variant.mesh.clone(true)
				mesh.position.set(
					x + (placementRng() - 0.5) * 0.3,
					y,
					z + (placementRng() - 0.5) * 0.3,
				)
				mesh.rotation.y = placementRng() * Math.PI * 2
				scene.add(mesh)
			}

			if (t === 7) {
				const variant = rockAssets[Math.floor(placementRng() * rockAssets.length)]
				const mesh = variant.mesh.clone(true)
				const size = variant.size
				mesh.position.set(x, y, z)
				mesh.rotation.y = placementRng() * Math.PI * 2
				scene.add(mesh)
				addCollider(colliders, debugGroup, x, z, size.x / 2, size.z / 2, size.y)
			}
		}
	}
}

export function findSafeSpawn(map: TileMap): { tx: number; ty: number } {
	const cx = Math.floor(MAP_W / 2)
	const cy = Math.floor(MAP_H / 2)
	for (let r = 0; r < Math.max(MAP_W, MAP_H); r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
				const tx = cx + dx,
					ty = cy + dy
				if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) continue
				if (map[ty][tx] === 0) return { tx, ty }
			}
		}
	}
	return { tx: cx, ty: cy }
}
