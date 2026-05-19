import * as THREE from "three"
import { MeshBasicNodeMaterial } from "three/webgpu"
import {
	Fn,
	positionLocal,
	cameraPosition,
	uniform,
	uniformArray,
	attribute,
	vec3,
	vec4,
	float,
	sqrt,
	max,
	mix,
	uv,
	min,
	smoothstep,
	pow,
	mx_noise_float,
	Loop,
	If,
} from "three/tsl"
import type { UniformRef } from "../temp/leafMaterial"

interface GrassOptions {
	gridSize?: number
	spacing?: number
	bladeWidth?: number
	bladeHeight?: number
	dark?: string
	lit?: string
}

export interface GrassSystem {
	mesh: THREE.InstancedMesh
	update(time: number): void
	recordFootprint(x: number, z: number): void
	decayTrail(dt: number): void
	setPlayerPosition(x: number, z: number): void
	dispose(): void
}

// Buffer circulaire des empreintes : x = monde X, y = monde Z, z = âge.
// Âge initial = 1 + HOLD·FADE_PER_SEC : tant que age > 1 → compression pleine (hold).
// Au-delà, l'âge décroît dans [0..1] → repousse progressive.
const TRAIL_LEN = 32
const MIN_FP_DIST = 0.25
const FADE_PER_SEC = 1
const TRAIL_HOLD_SEC = 3
const TRAIL_INIT_AGE = 1 + TRAIL_HOLD_SEC * FADE_PER_SEC
const PRESS_RADIUS = 0.6
const PRESS_AMOUNT = 1.5

function buildBladeGeometry(width: number, height: number): THREE.BufferGeometry {
	const geo = new THREE.BufferGeometry()
	const half = width / 2
	// Brin segmenté en hauteur pour permettre une vraie courbure.
	// 5 sommets, 3 triangles : base large → milieu rétréci → pointe.
	const positions = new Float32Array([
		-half,
		0,
		0, // 0 base-gauche
		half,
		0,
		0, // 1 base-droite
		-half * 0.5,
		height * 0.5,
		0, // 2 milieu-gauche
		half * 0.5,
		height * 0.5,
		0, // 3 milieu-droit
		0,
		height,
		0, // 4 pointe
	])
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
	geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4])
	return geo
}

export function spawnGrass(scene: THREE.Scene, opts: GrassOptions = {}): GrassSystem {
	const gridSize = opts.gridSize ?? 220
	const spacing = opts.spacing ?? 0.16
	const bladeWidth = opts.bladeWidth ?? 0.32
	const bladeHeight = opts.bladeHeight ?? 0.32
	const darkColor = new THREE.Color(opts.dark ?? "#4c8536")
	const litColor = new THREE.Color(opts.lit ?? "#85c45a")

	const geo = buildBladeGeometry(bladeWidth, bladeHeight)

	const material = new MeshBasicNodeMaterial({
		side: THREE.DoubleSide,
	})

	// Billboard Y + inclinaison de 60° vers la caméra,
	// comme le sprite du joueur (rotation.x = -PI/3 dans player/sprite.ts).
	const LEAN_SIN = Math.sin(Math.PI / 3)
	const LEAN_COS = Math.cos(Math.PI / 3)
	const uTime = uniform(0)
	// Cellule monde où se trouve le joueur (entiers, snappés au pas de grille).
	const uPlayerCell = uniform(new THREE.Vector2(0, 0))

	// Empreintes : buffer de Vector3 (x = monde X, y = monde Z, z = âge).
	const trail: THREE.Vector3[] = []
	for (let k = 0; k < TRAIL_LEN; k++) trail.push(new THREE.Vector3(0, 0, 0))
	const uTrail = uniformArray(trail, "vec3")

	material.positionNode = Fn(() => {
		// Position monde du brin = (cellule absolue) × pas + jitter par hash de cellule.
		// → couvre toujours une zone autour du joueur, mais chaque cellule garde
		//   son apparence (la position est purement procédurale, pas stockée).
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
		// Jitter déterministe : 2 échantillons de bruit indépendants par cellule.
		const jitX = mx_noise_float(vec3(absCellX, absCellZ, float(17.3))).mul(spacing * 0.45)
		const jitZ = mx_noise_float(vec3(absCellX, absCellZ, float(31.7))).mul(spacing * 0.45)
		const worldX = absCellX.mul(float(spacing)).add(jitX)
		const worldZ = absCellZ.mul(float(spacing)).add(jitZ)

		const dxCam = cameraPosition.x.sub(worldX)
		const dzCam = cameraPosition.z.sub(worldZ)
		const lenCam = max(sqrt(dxCam.mul(dxCam).add(dzCam.mul(dzCam))), float(0.0001))
		const cosT = dzCam.div(lenCam)
		const sinT = dxCam.div(lenCam)
		const billboardX = positionLocal.x.mul(cosT)
		const billboardZ = positionLocal.x.mul(sinT).negate()

		const sx = worldX
		const sz = worldZ

		// Empreintes : pour chaque empreinte active, facteur de compression selon
		// la distance et l'âge. Max sur tout le buffer → la plus marquée gagne.
		// Early-out uniforme par warp : skip si éteinte (z<=0) ou hors rayon
		// (test sur dist² pour éviter le sqrt quand c'est inutile).
		const compression = float(0).toVar()
		Loop(TRAIL_LEN, ({ i }) => {
			const fp = uTrail.element(i) as unknown as {
				x: ReturnType<typeof float>
				y: ReturnType<typeof float>
				z: ReturnType<typeof float>
			}
			const dx = sx.sub(fp.x)
			const dz = sz.sub(fp.y)
			const dist2 = dx.mul(dx).add(dz.mul(dz))
			If(
				fp.z.greaterThan(float(0)).and(dist2.lessThan(float(PRESS_RADIUS * PRESS_RADIUS))),
				() => {
					const dist = sqrt(dist2)
					const ageFactor = min(float(1), fp.z)
					const c = smoothstep(float(PRESS_RADIUS), float(0), dist).mul(ageFactor)
					compression.assign(max(compression, c))
				},
			)
		})
		const heightScale = float(1).sub(compression.mul(float(PRESS_AMOUNT)))

		// Hauteur effective après compression : pilote la mise en forme verticale.
		const effY = positionLocal.y.mul(heightScale)
		const leanX = effY.mul(float(LEAN_SIN)).mul(sinT).negate()
		const leanZ = effY.mul(float(LEAN_SIN)).mul(cosT).negate()
		const leanedY = effY.mul(float(LEAN_COS))

		// Courbure : facteur en puissance pour que le haut se plie plus que le bas.
		const yNorm = max(float(0), effY.div(float(bladeHeight)))
		const bendFactor = pow(yNorm, float(2.2))

		// Vent continu : 2 champs de bruit Perlin 3D indépendants (un par axe).
		// Pas de seuillage → chaque brin se déplace en permanence, dans un sens
		// et une intensité qui varient continûment dans l'espace et le temps.
		const noiseField = (
			fx: number,
			fz: number,
			ft: number,
			ox: number,
			oz: number,
			ot: number,
		) => mx_noise_float(vec3(sx.mul(fx).add(ox), sz.mul(fz).add(oz), uTime.mul(ft).add(ot)))

		const fieldX = noiseField(0.18, 0.18, 0.5, 0, 0, 0)
		const fieldZ = noiseField(0.2, 0.16, 0.55, 17.3, 4.1, 2.7)

		const windX = fieldX.mul(0.9).mul(bendFactor)
		const windZ = fieldZ.mul(0.9).mul(bendFactor)

		// Position finale en MONDE (instance matrix = identité, mesh à l'origine).
		return vec3(
			worldX.add(billboardX).add(leanX).add(windX),
			leanedY,
			worldZ.add(billboardZ).add(leanZ).add(windZ),
		)
	})()

	// Dégradé base → pointe basé sur Y local (0 = base, bladeHeight = pointe).
	const uDark = vec3(darkColor.r, darkColor.g, darkColor.b)
	const uLit = vec3(litColor.r, litColor.g, litColor.b)
	material.colorNode = Fn(() => {
		const tipFactor = max(float(0), positionLocal.y.div(float(bladeHeight)))
		return vec4(mix(uDark, uLit, tipFactor), float(1))
	})()

	const count = gridSize * gridSize
	const mesh = new THREE.InstancedMesh(geo, material, count)
	mesh.frustumCulled = false

	// iCell : offset entier en cellules par rapport au centre de la grille,
	// dans [-N/2, N/2). La position monde est calculée dans le shader.
	const iCellArray = new Float32Array(count * 2)
	const HALF = gridSize / 2
	const ident = new THREE.Matrix4()
	let i = 0
	for (let gz = 0; gz < gridSize; gz++) {
		for (let gx = 0; gx < gridSize; gx++) {
			iCellArray[i * 2] = gx - HALF
			iCellArray[i * 2 + 1] = gz - HALF
			mesh.setMatrixAt(i, ident)
			i++
		}
	}
	mesh.instanceMatrix.needsUpdate = true
	geo.setAttribute("iCell", new THREE.InstancedBufferAttribute(iCellArray, 2))
	scene.add(mesh)

	// Tapis sombre sous l'herbe : couleur la plus foncée du dégradé, assombrie,
	// élargie au-delà du dernier brin avec un fondu doux en bordure extérieure.
	// Suit le joueur (déplacé à chaque setPlayerPosition).
	const groundColor = darkColor.clone().multiplyScalar(0.85)
	const grassHalf = ((gridSize - 1) * spacing) / 2 + spacing * 0.45 + bladeWidth / 2
	const fadeMargin = 2.5
	const groundSize = (grassHalf + fadeMargin) * 2
	const fadeRatio = fadeMargin / groundSize
	const groundMat = new MeshBasicNodeMaterial({
		color: groundColor,
		transparent: true,
		depthWrite: false,
	})
	groundMat.opacityNode = Fn(() => {
		const u = uv()
		const distEdge = min(min(u.x, float(1).sub(u.x)), min(u.y, float(1).sub(u.y)))
		return smoothstep(float(0), float(fadeRatio), distEdge)
	})()
	const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), groundMat)
	groundMesh.rotation.x = -Math.PI / 2
	groundMesh.position.y = 0.01
	groundMesh.renderOrder = -1
	scene.add(groundMesh)

	const uTimeRef: UniformRef<number> = uTime
	const uPlayerCellRef = uPlayerCell as unknown as { value: THREE.Vector2 }
	let trailHead = 0
	let lastFPx = Infinity
	let lastFPz = Infinity

	return {
		mesh,
		update(time: number) {
			uTimeRef.value = time
		},
		recordFootprint(x: number, z: number) {
			const ddx = x - lastFPx
			const ddz = z - lastFPz
			if (ddx * ddx + ddz * ddz < MIN_FP_DIST * MIN_FP_DIST) return
			const slot = trail[trailHead]
			slot.set(x, z, TRAIL_INIT_AGE)
			trailHead = (trailHead + 1) % TRAIL_LEN
			lastFPx = x
			lastFPz = z
		},
		decayTrail(dt: number) {
			const d = dt * FADE_PER_SEC
			for (let k = 0; k < TRAIL_LEN; k++) {
				const age = trail[k].z - d
				trail[k].z = age > 0 ? age : 0
			}
		},
		setPlayerPosition(x: number, z: number) {
			const cx = Math.floor(x / spacing)
			const cz = Math.floor(z / spacing)
			uPlayerCellRef.value.set(cx, cz)
			// Le tapis sombre suit le joueur, snappé sur la grille.
			groundMesh.position.x = cx * spacing
			groundMesh.position.z = cz * spacing
		},
		dispose() {
			scene.remove(mesh)
			scene.remove(groundMesh)
			geo.dispose()
			material.dispose()
			groundMesh.geometry.dispose()
			groundMat.dispose()
		},
	}
}
