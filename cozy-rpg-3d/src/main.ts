import * as THREE from "three"
import { makeCamera, makeCameraRig, updateCameraOnResize, FreeCameraController } from "./systems/camera"
import { initInput, inputAxis, isSprinting, isCameraLeft, isCameraRight, consumeAttack, consumeFreeCamToggle, getRawKeys } from "./systems/input"
import { BillboardSprite } from "./player/sprite"
import { collidesAt } from "./systems/collision"
import type { Collider } from "./types"

// ── Scene ─────────────────────────────────────────────────────────────────────
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8d8e8)
scene.fog = new THREE.Fog(0xa8d8e8, 30, 80)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
document.getElementById("app")!.appendChild(renderer.domElement)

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

// ── Boucle de jeu ─────────────────────────────────────────────────────────────
const clock = new THREE.Clock()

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

		const targetAngle = Math.atan2(mx, mz)
		let diff = targetAngle - sprite.facing
		while (diff > Math.PI) diff -= Math.PI * 2
		while (diff < -Math.PI) diff += Math.PI * 2
		sprite.facing += diff * Math.min(1, 12 * dt)
	}

	if (consumeAttack()) sprite.triggerAttack()

	if (isCameraLeft()) rig.azimuth -= 1.5 * dt
	if (isCameraRight()) rig.azimuth += 1.5 * dt

	rig.target.lerp(sprite.group.position, Math.min(1, 8 * dt))
	rig.update(camera)
	sprite.update(camera, len > 0, dt)
}

function animate(): void {
	const dt = Math.min(clock.getDelta(), 0.1)
	update(dt)
	renderer.render(scene, activeCamera)
	requestAnimationFrame(animate)
}

// ── Collisions ────────────────────────────────────────────────────────────────
const colliders: Collider[] = []
const debugGroup = new THREE.Group()
scene.add(debugGroup)
debugGroup.visible = false

document.getElementById("loading")!.style.display = "none"
document.getElementById("hud")!.style.display = "block"
updateHUD(false)
animate()
