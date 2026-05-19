import * as THREE from "three"
import { WebGPURenderer } from "three/webgpu"
import {
	makeCamera,
	makeCameraRig,
	updateCameraOnResize,
	FreeCameraController,
} from "./systems/camera"
import {
	initInput,
	inputAxis,
	isSprinting,
	isCameraLeft,
	isCameraRight,
	consumeAttack,
	consumeFreeCamToggle,
	getRawKeys,
} from "./systems/input"
import { BillboardSprite } from "./player/sprite"
import { collidesAt } from "./systems/collision"
import { spawnTrees } from "./world/trees"
import { spawnGrass } from "./world/grass"
import { spawnFlowers } from "./world/flowers"
import { createMinimap } from "./systems/minimap"
import GUI from "lil-gui"
import type { Collider } from "./types"

// ── Scene ─────────────────────────────────────────────────────────────────────
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8d8e8)
scene.fog = new THREE.Fog(0xa8d8e8, 30, 80)

const renderer = new WebGPURenderer({ antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
document.getElementById("app")!.appendChild(renderer.domElement)
await renderer.init()

// ── Lights ────────────────────────────────────────────────────────────────────
scene.add(new THREE.AmbientLight(0xffffff, 1.5))

const sun = new THREE.DirectionalLight(0xfff4d6, 1.5)
sun.position.set(18, 21, 11)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 })
sun.shadow.bias = -0.0002
scene.add(sun)
scene.add(new THREE.HemisphereLight(0x88ccff, 0x88aa66, 0.5))

// ── Sol ───────────────────────────────────────────────────────────────────────
const ground = new THREE.Mesh(
	new THREE.PlaneGeometry(200, 200),
	new THREE.MeshStandardMaterial({ color: 0x6fbf73, roughness: 1.0 }),
)
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)

// ── Camera ────────────────────────────────────────────────────────────────────
const camera = makeCamera()
const rig = makeCameraRig()
const freeCam = new FreeCameraController()
let freeCamMode = false
let activeCamera: THREE.Camera = camera

window.addEventListener("resize", () => {
	updateCameraOnResize(camera)
	freeCam.onResize()
	renderer.setSize(window.innerWidth, window.innerHeight)
})

// ── Input & Joueur ────────────────────────────────────────────────────────────
initInput(() => {})

const sprite = new BillboardSprite()
scene.add(sprite.group)

// ── Collisions ────────────────────────────────────────────────────────────────
const colliders: Collider[] = []
const debugGroup = new THREE.Group()
scene.add(debugGroup)
debugGroup.visible = false

// ── Arbres ────────────────────────────────────────────────────────────────────
const trees = spawnTrees(scene, camera, {
	count: 25,
	spawnRadius: 30,
	minSpacing: 6,
	variants: 5,
	leavesPerTree: 1500,
	scale: 2.2,
	sunDir: sun.position.clone(),
	colliders,
	debugGroup,
})

// ── Herbe ─────────────────────────────────────────────────────────────────────
const grassParams = { gridSize: 220 }
let grass = spawnGrass(scene, { gridSize: grassParams.gridSize })

// ── Fleurs ────────────────────────────────────────────────────────────────────
const flowerParams = { gridSize: 60, density: 0.18 }
let flowers = spawnFlowers(scene, {
	gridSize: flowerParams.gridSize,
	density: flowerParams.density,
})

// ── Minimap + Boussole ────────────────────────────────────────────────────────
const minimap = createMinimap({ colliders })

// ── GUI Feuillage ─────────────────────────────────────────────────────────────
const PRESETS = {
	Été: { dark: "#1a3d0a", mid: "#3a7d1e", lit: "#8fcc44" },
	Automne: { dark: "#5a1e08", mid: "#c4651a", lit: "#f0c14b" },
	Hiver: { dark: "#5c708a", mid: "#a8c0d6", lit: "#eef4fb" },
	Cerisier: { dark: "#7a2a4f", mid: "#e07eb1", lit: "#ffe1ec" },
}


const leafParams = {
	leavesPerTree: 1500,
	dark: PRESETS["Été"].dark,
	mid: PRESETS["Été"].mid,
	lit: PRESETS["Été"].lit,
	preset: "Été",
	lighting: true,
}

const gui = new GUI({ title: "Feuillage" })
gui.add(leafParams, "leavesPerTree", 50, 5000, 25)
	.name("feuilles / arbre")
	.onFinishChange((v: number) => trees.setLeavesPerTree(v))

gui.add(leafParams, "lighting")
	.name("éclairage")
	.onChange((v: boolean) => trees.setLeafLighting(v))

const palFolder = gui.addFolder("Palette")
const applyPalette = () =>
	trees.setLeafPalette({ dark: leafParams.dark, mid: leafParams.mid, lit: leafParams.lit })
palFolder.addColor(leafParams, "dark").name("foncé").onChange(applyPalette)
palFolder.addColor(leafParams, "mid").name("moyen").onChange(applyPalette)
palFolder.addColor(leafParams, "lit").name("clair").onChange(applyPalette)
palFolder
	.add(leafParams, "preset", Object.keys(PRESETS))
	.name("preset")
	.onChange((name: keyof typeof PRESETS) => {
		const p = PRESETS[name]
		leafParams.dark = p.dark
		leafParams.mid = p.mid
		leafParams.lit = p.lit
		palFolder.controllers.forEach((c) => c.updateDisplay())
		applyPalette()
	})

// ── GUI Herbe ─────────────────────────────────────────────────────────────────
const grassFolder = gui.addFolder("Herbe")
grassFolder
	.add(grassParams, "gridSize", 20, 240, 2)
	.name("taille du pool (N × N)")
	.onFinishChange((v: number) => {
		grass.dispose()
		grass = spawnGrass(scene, { gridSize: v })
		grass.setPlayerPosition(sprite.group.position.x, sprite.group.position.z)
	})

// ── GUI Fleurs ────────────────────────────────────────────────────────────────
const flowersFolder = gui.addFolder("Fleurs")
const rebuildFlowers = () => {
	flowers.dispose()
	flowers = spawnFlowers(scene, {
		gridSize: flowerParams.gridSize,
		density: flowerParams.density,
	})
	flowers.setPlayerPosition(sprite.group.position.x, sprite.group.position.z)
}
flowersFolder
	.add(flowerParams, "gridSize", 20, 120, 2)
	.name("taille du pool (N × N)")
	.onFinishChange(rebuildFlowers)
flowersFolder
	.add(flowerParams, "density", 0, 0.5, 0.01)
	.name("densité")
	.onFinishChange(rebuildFlowers)

// ── GUI Joueur ────────────────────────────────────────────────────────────────
const playerFolder = gui.addFolder("Joueur")
playerFolder
	.add(sprite.group.position, "y", -2, 5, 0.01)
	.name("position Y")
	.listen()

// ── Boucle de jeu ─────────────────────────────────────────────────────────────
const timer = new THREE.Timer()
timer.connect(document)

function updateHUD(isFreeCam: boolean): void {
	const hud = document.getElementById("hud")!
	if (isFreeCam) {
		hud.innerHTML = `
			<b>Caméra libre</b> · <b>Tab</b> pour quitter<br/>
			<b>ZQSD / ↑↓←→</b> · déplacement<br/>
			<b>Espace / C</b> · monter / descendre<br/>
			<b>Shift</b> · vitesse rapide<br/>
			<small>Clic pour capturer la souris · Échap pour libérer</small>
		`
	} else {
		hud.innerHTML = `
			<b>ZQSD / ↑↓←→</b> · déplacement<br/>
			<b>Shift</b> · courir<br/>
			<b>A / E</b> · rotation caméra<br/>
			<small>(F1 : hitboxes · <b>Tab</b> : caméra libre)</small>
		`
	}
}

function update(dt: number): void {
	if (consumeFreeCamToggle()) {
		freeCamMode = !freeCamMode
		if (freeCamMode) {
			scene.fog = new THREE.Fog(0xa8d8e8, 80, 300)
			freeCam.activate(renderer.domElement, rig)
			activeCamera = freeCam.camera
		} else {
			scene.fog = new THREE.Fog(0xa8d8e8, 30, 80)
			freeCam.deactivate()
			activeCamera = camera
		}
		updateHUD(freeCamMode)
	}

	if (freeCamMode) {
		consumeAttack()
		freeCam.update(dt, getRawKeys())
		return
	}

	const { ix, iz } = inputAxis()
	const az = rig.azimuth
	const forward = new THREE.Vector3(-Math.cos(az), 0, -Math.sin(az))
	const right = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az))

	let mx = right.x * ix + forward.x * iz
	let mz = right.z * ix + forward.z * iz
	const len = Math.hypot(mx, mz)

	if (len > 0) {
		const speed = isSprinting() ? 6 : 3.5
		mx = (mx / len) * speed * dt
		mz = (mz / len) * speed * dt

		const px = sprite.group.position.x
		const pz = sprite.group.position.z
		if (!collidesAt(px + mx, pz, colliders)) sprite.group.position.x += mx
		if (!collidesAt(sprite.group.position.x, pz + mz, colliders)) sprite.group.position.z += mz

		grass.recordFootprint(sprite.group.position.x, sprite.group.position.z)

		const targetAngle = Math.atan2(mx, mz)
		let diff = targetAngle - sprite.facing
		while (diff > Math.PI) diff -= Math.PI * 2
		while (diff < -Math.PI) diff += Math.PI * 2
		sprite.facing += diff * Math.min(1, 12 * dt)
	}

	if (consumeAttack()) {
		sprite.triggerAttack()
		const px = sprite.group.position.x
		const pz = sprite.group.position.z
		const reach = 2.5
		const cx = px + Math.sin(sprite.facing) * reach * 0.5
		const cz = pz + Math.cos(sprite.facing) * reach * 0.5
		trees.chop(new THREE.Vector3(cx, 0, cz), reach)
	}

	if (isCameraLeft()) rig.azimuth -= 1.5 * dt
	if (isCameraRight()) rig.azimuth += 1.5 * dt

	rig.target.lerp(sprite.group.position, Math.min(1, 8 * dt))
	rig.update(camera)
	sprite.update(camera, len > 0, dt)

	minimap.update(sprite.group.position.x, sprite.group.position.z, sprite.facing, rig.azimuth)
}

function animate(): void {
	timer.update()
	const dt = Math.min(timer.getDelta(), 0.1)
	trees.update(timer.getElapsed())
	grass.update(timer.getElapsed())
	grass.setPlayerPosition(sprite.group.position.x, sprite.group.position.z)
	grass.decayTrail(dt)
	flowers.update(timer.getElapsed())
	flowers.setPlayerPosition(sprite.group.position.x, sprite.group.position.z)
	update(dt)
	renderer.render(scene, activeCamera)
	requestAnimationFrame(animate)
}

document.getElementById("loading")!.style.display = "none"
document.getElementById("hud")!.style.display = "block"
minimap.show()
updateHUD(false)
animate()
