import * as THREE from "three"
import { MeshBasicNodeMaterial } from "three/webgpu"
import {
	Fn,
	uniform,
	positionLocal,
	attribute,
	vec3,
	float,
	mx_noise_float,
} from "three/tsl"

export function createLeafMaterial(texture) {
	const uTime = uniform(0)

	const material = new MeshBasicNodeMaterial({
		map: texture,
		transparent: true,
		alphaTest: 0.9,
		side: THREE.DoubleSide,
	})

	material.positionNode = Fn(() => {
		// Mêmes fréquences/offsets/vitesses que dans world/grass.ts.
		// On échantillonne le bruit à la position du tronc (attribut d'instance) :
		// toutes les feuilles d'un arbre oscillent en bloc, et le bruit ne dépend
		// que de l'instance — pas du sommet de la feuille.
		const trunk = attribute("iTrunkXZ", "vec2")
		const sx = trunk.x
		const sz = trunk.y

		const noiseField = (fx, fz, ft, ox, oz, ot) =>
			mx_noise_float(
				vec3(sx.mul(fx).add(ox), sz.mul(fz).add(oz), uTime.mul(ft).add(ot)),
			)

		const fieldX = noiseField(0.18, 0.18, 0.5, 0, 0, 0)
		const fieldZ = noiseField(0.20, 0.16, 0.55, 17.3, 4.1, 2.7)

		// Amplitude plus modérée que pour les brins (feuilles sans base fixe).
		// Compensée pour 1 octave (×1.285, comme grass.ts : 0.7 → 0.9).
		const windAmp = float(0.19)
		const offset = vec3(fieldX.mul(windAmp), float(0), fieldZ.mul(windAmp))

		return positionLocal.add(offset)
	})()

	return { material, uTime }
}
