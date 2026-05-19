import * as THREE from "three"
import { MeshBasicNodeMaterial } from "three/webgpu"
import {
	Fn,
	positionLocal,
	uniform,
	attribute,
	vec2,
	vec3,
	vec4,
	float,
	mix,
	uv,
	smoothstep,
	sin,
	cos,
	atan,
	length,
	step,
	mx_noise_float,
} from "three/tsl"
import type { UniformRef } from "../temp/leafMaterial"

interface FlowerOptions {
	gridSize?: number
	spacing?: number
	density?: number
	flowerSize?: number
}

export interface FlowerSystem {
	mesh: THREE.InstancedMesh
	update(time: number): void
	setPlayerPosition(x: number, z: number): void
	dispose(): void
}

function buildFlowerQuad(size: number): THREE.BufferGeometry {
	const geo = new THREE.BufferGeometry()
	const s = size
	// Quad horizontal posé au sol, centré sur l'origine.
	const positions = new Float32Array([
		-s, 0, -s,
		 s, 0, -s,
		 s, 0,  s,
		-s, 0,  s,
	])
	const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
	geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2))
	geo.setIndex([0, 1, 2, 0, 2, 3])
	return geo
}

export function spawnFlowers(scene: THREE.Scene, opts: FlowerOptions = {}): FlowerSystem {
	const gridSize = opts.gridSize ?? 60
	const spacing = opts.spacing ?? 0.6
	const density = opts.density ?? 0.18
	const flowerSize = opts.flowerSize ?? 0.22

	const geo = buildFlowerQuad(flowerSize)

	const material = new MeshBasicNodeMaterial({
		side: THREE.DoubleSide,
		transparent: true,
		depthWrite: false,
	})

	const uTime = uniform(0)
	const uPlayerCell = uniform(new THREE.Vector2(0, 0))

	material.positionNode = Fn(() => {
		const iCell = attribute("iCell", "vec2") as unknown as {
			x: ReturnType<typeof float>
			y: ReturnType<typeof float>
		}
		const playerCell = uPlayerCell as unknown as {
			x: ReturnType<typeof float>
			y: ReturnType<typeof float>
		}
		const absCellX = playerCell.x.add(iCell.x)
		const absCellZ = playerCell.y.add(iCell.y)

		// Jitter intra-cellule pour casser la grille.
		const jitX = mx_noise_float(vec3(absCellX, absCellZ, float(11.7))).mul(spacing * 0.4)
		const jitZ = mx_noise_float(vec3(absCellX, absCellZ, float(29.3))).mul(spacing * 0.4)
		const worldX = absCellX.mul(float(spacing)).add(jitX)
		const worldZ = absCellZ.mul(float(spacing)).add(jitZ)

		// Présence : seules les cellules dont le hash dépasse le seuil ont une fleur.
		// mx_noise_float ∈ [-1,1] → seuil = 1 - 2·density.
		const presence = mx_noise_float(vec3(absCellX.mul(0.8), absCellZ.mul(0.8), float(5.1)))
		const visible = step(float(1 - 2 * density), presence)

		// Variations par cellule : rotation aléatoire + scale 0.7..1.3.
		const rotStatic = mx_noise_float(vec3(absCellX, absCellZ, float(41.7))).mul(float(Math.PI))
		// Petite oscillation pour le vent : ±0.08 rad autour de l'angle de base.
		const rotWind = mx_noise_float(
			vec3(absCellX.mul(0.25), absCellZ.mul(0.25), uTime.mul(0.4)),
		).mul(0.08)
		const rot = rotStatic.add(rotWind)
		const cR = cos(rot)
		const sR = sin(rot)

		const scaleVar = mx_noise_float(vec3(absCellX, absCellZ, float(53.2))).mul(0.3).add(float(1))
		const scl = scaleVar.mul(visible)

		const rotX = positionLocal.x.mul(cR).sub(positionLocal.z.mul(sR)).mul(scl)
		const rotZ = positionLocal.x.mul(sR).add(positionLocal.z.mul(cR)).mul(scl)

		// Position posée juste au-dessus du sol pour éviter le z-fighting avec le tapis d'herbe.
		return vec3(worldX.add(rotX), float(0.02), worldZ.add(rotZ))
	})()

	// Palette des fleurs : centre jaune + 5 teintes de pétales.
	const cWhite = vec3(1.0, 0.98, 0.95)
	const cYellow = vec3(1.0, 0.82, 0.28)
	const cPink = vec3(1.0, 0.62, 0.78)
	const cRed = vec3(0.95, 0.35, 0.35)
	const cPurple = vec3(0.78, 0.58, 0.92)
	const cCenter = vec3(0.95, 0.75, 0.18)

	material.colorNode = Fn(() => {
		// Silhouette en courbe rose r = a + b·cos(5θ) → 5 pétales.
		const u = uv()
		const p = u.sub(vec2(0.5, 0.5))
		const r = length(p)
		const isCenter = step(r, float(0.09))

		// Couleur du pétale piochée par hash de cellule sur 5 paliers.
		const iCell = attribute("iCell", "vec2") as unknown as {
			x: ReturnType<typeof float>
			y: ReturnType<typeof float>
		}
		const playerCell = uPlayerCell as unknown as {
			x: ReturnType<typeof float>
			y: ReturnType<typeof float>
		}
		const absCellX = playerCell.x.add(iCell.x)
		const absCellZ = playerCell.y.add(iCell.y)
		const h = mx_noise_float(vec3(absCellX, absCellZ, float(99.1))).mul(0.5).add(0.5)

		const petalColor = mix(
			mix(
				mix(
					mix(cWhite, cYellow, step(float(0.2), h)),
					cPink,
					step(float(0.4), h),
				),
				cRed,
				step(float(0.6), h),
			),
			cPurple,
			step(float(0.8), h),
		)

		const finalColor = mix(petalColor, cCenter, isCenter)
		return vec4(finalColor, float(1))
	})()

	material.opacityNode = Fn(() => {
		const u = uv()
		const p = u.sub(vec2(0.5, 0.5))
		const r = length(p)
		const theta = atan(p.y, p.x)
		const petalR = float(0.32).add(float(0.14).mul(cos(theta.mul(5))))
		// Bord adouci sur ~0.04 UV pour éviter l'aliasing.
		return smoothstep(petalR, petalR.sub(float(0.04)), r)
	})()

	const count = gridSize * gridSize
	const mesh = new THREE.InstancedMesh(geo, material, count)
	mesh.frustumCulled = false

	const iCellArray = new Float32Array(count * 2)
	const HALF = gridSize / 2
	const ident = new THREE.Matrix4()
	let idx = 0
	for (let gz = 0; gz < gridSize; gz++) {
		for (let gx = 0; gx < gridSize; gx++) {
			iCellArray[idx * 2] = gx - HALF
			iCellArray[idx * 2 + 1] = gz - HALF
			mesh.setMatrixAt(idx, ident)
			idx++
		}
	}
	mesh.instanceMatrix.needsUpdate = true
	geo.setAttribute("iCell", new THREE.InstancedBufferAttribute(iCellArray, 2))
	scene.add(mesh)

	const uTimeRef: UniformRef<number> = uTime
	const uPlayerCellRef = uPlayerCell as unknown as { value: THREE.Vector2 }

	return {
		mesh,
		update(time: number) {
			uTimeRef.value = time
		},
		setPlayerPosition(x: number, z: number) {
			uPlayerCellRef.value.set(Math.floor(x / spacing), Math.floor(z / spacing))
		},
		dispose() {
			scene.remove(mesh)
			geo.dispose()
			material.dispose()
		},
	}
}
