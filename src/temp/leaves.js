import * as THREE from "three"

const DEFAULT_PALETTE = { lit: "#8fcc44", mid: "#3a7d1e", dark: "#1a3d0a" }

export function buildLeaves({ clusters, treePositions, leavesPerTree, camera, lightDir, material, palette, lighting }) {
	const pal = palette ?? DEFAULT_PALETTE
	const colorLit  = new THREE.Color(pal.lit  ?? DEFAULT_PALETTE.lit)
	const colorMid  = new THREE.Color(pal.mid  ?? DEFAULT_PALETTE.mid)
	const colorDark = new THREE.Color(pal.dark ?? DEFAULT_PALETTE.dark)
	const lightingOn = lighting !== false
	const flatColors = [colorDark, colorMid, colorLit]

	function gradientColor(t, out) {
		if (t < 0.5) out.copy(colorDark).lerp(colorMid, t * 2)
		else out.copy(colorMid).lerp(colorLit, (t - 0.5) * 2)
		return out
	}

	const treeCount = treePositions.length

	// Pondération des clusters par surface (r²) — calculée avant l'alloc pour dimensionner exactement le buffer
	const totalWeight = clusters.reduce((s, c) => s + c.r * c.r, 0)
	clusters.forEach((c) => {
		c.count = Math.round((leavesPerTree * c.r * c.r) / totalWeight)
	})
	const leavesPerTreeActual = clusters.reduce((s, c) => s + c.count, 0)
	const totalLeaves = treeCount * leavesPerTreeActual

	const leafGeo = new THREE.PlaneGeometry(0.55, 0.55)
	const leaves = new THREE.InstancedMesh(leafGeo, material, totalLeaves)

	// Position (x, z) du tronc par feuille : permet d'échantillonner le bruit
	// du vent par arbre plutôt que par feuille.
	const iTrunkXZ = new Float32Array(totalLeaves * 2)

	const tmpColor = new THREE.Color()
	const leafPos  = new THREE.Vector3()
	const dummy    = new THREE.Object3D()

	const qFromZTo = new THREE.Quaternion()
	const qRoll = new THREE.Quaternion()
	const outwardVec = new THREE.Vector3()
	const LEAF_CONE_COS = 0.85

	let leafIdx = 0
	for (let ti = 0; ti < treeCount; ti++) {
		const treePos = treePositions[ti]
		const trunkX = treePos.x
		const trunkZ = treePos.z

		for (const cluster of clusters) {
			const worldCenter = new THREE.Vector3(
				treePos.x + cluster.cx,
				treePos.y + cluster.cy,
				treePos.z + cluster.cz,
			)
			const r = cluster.r

			for (let i = 0; i < cluster.count; i++) {
				let x, y, z, d
				do {
					x = Math.random() * 2 - 1
					y = Math.random() * 2 - 1
					z = Math.random() * 2 - 1
					d = x * x + y * y + z * z
				} while (d > 1)

				const radiusBias = 0.2 + Math.random() * 0.65
				const norm = Math.sqrt(d) || 0.001
				const nx = (x / norm) * radiusBias + (Math.random() - 0.5) * 0.1
				const ny = (y / norm) * radiusBias + (Math.random() - 0.5) * 0.1
				const nz = (z / norm) * radiusBias + (Math.random() - 0.5) * 0.1

				leafPos.set(
					worldCenter.x + nx * r,
					worldCenter.y + ny * r,
					worldCenter.z + nz * r,
				)

				iTrunkXZ[leafIdx * 2] = trunkX
				iTrunkXZ[leafIdx * 2 + 1] = trunkZ

				// Masquer les feuilles trop proches du sol
				if (leafPos.y < 1.5) {
					dummy.position.set(0, -999, 0)
					dummy.scale.setScalar(0.001)
					dummy.updateMatrix()
					leaves.setMatrixAt(leafIdx, dummy.matrix)
					leafIdx++
					continue
				}

				dummy.position.copy(leafPos)

				const onorm = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
				const ox = nx / onorm, oy = ny / onorm, oz = nz / onorm

				const u = Math.random()
				const cosT = 1 - u * (1 - LEAF_CONE_COS)
				const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT))
				const phi = Math.random() * Math.PI * 2
				const lx = sinT * Math.cos(phi), ly = sinT * Math.sin(phi), lz = cosT

				const sign = oz >= 0 ? 1 : -1
				const a = -1 / (sign + oz)
				const bF = ox * oy * a
				const tx = 1 + sign * ox * ox * a, ty = sign * bF,            tz = -sign * ox
				const bx = bF,                     by = sign + oy * oy * a,   bz = -oy

				const wx = lx * tx + ly * bx + lz * ox
				const wy = lx * ty + ly * by + lz * oy
				const wz = lx * tz + ly * bz + lz * oz

				qFromZTo.set(-wy, wx, 0, 1 + wz)
				if (qFromZTo.lengthSq() < 1e-6) qFromZTo.set(1, 0, 0, 0)
				else qFromZTo.normalize()

				qRoll.setFromAxisAngle(outwardVec.set(0, 0, 1), Math.random() * Math.PI * 2)
				dummy.quaternion.multiplyQuaternions(qFromZTo, qRoll)

				const closeness = 1 - Math.min(1, Math.sqrt(nx * nx + ny * ny + nz * nz))
				const sc = 0.5 + 0.9 * closeness + (Math.random() - 0.5) * 0.2
				dummy.scale.setScalar(Math.max(0.3, sc))
				dummy.updateMatrix()
				leaves.setMatrixAt(leafIdx, dummy.matrix)

				if (lightingOn) {
					const dot = leafPos.clone().sub(worldCenter).normalize().dot(lightDir)
					let t = Math.pow((dot + 1) * 0.5, 1.3) + (Math.random() - 0.5) * 0.12
					t = Math.max(0, Math.min(1, t))
					gradientColor(t, tmpColor)
				} else {
					tmpColor.copy(flatColors[(Math.random() * 3) | 0])
				}
				leaves.setColorAt(leafIdx, tmpColor)

				leafIdx++
			}
		}
	}

	leaves.count = leafIdx
	leaves.instanceMatrix.needsUpdate = true
	if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true

	leafGeo.setAttribute("iTrunkXZ", new THREE.InstancedBufferAttribute(iTrunkXZ, 2))

	return leaves
}
