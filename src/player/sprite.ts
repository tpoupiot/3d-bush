import * as THREE from "three"

const IDLE_FRAMES = 7
const WALK_FRAMES = 2
const ATTACK_FRAMES = 2
const IDLE_FPS = 8

function loadTex(url: string, frames: number): THREE.Texture {
	const t = new THREE.TextureLoader().load(url)
	t.magFilter = THREE.NearestFilter
	t.minFilter = THREE.NearestFilter
	t.colorSpace = THREE.SRGBColorSpace
	t.repeat.set(1 / frames, 1)
	return t
}

const idleTexBase = loadTex("/char.png", IDLE_FRAMES)
const walkTexBase = loadTex("/char-walking.png", WALK_FRAMES)
const attackTexBase = loadTex("/char-attacking.png", ATTACK_FRAMES)

export class BillboardSprite {
	readonly group: THREE.Group
	facing = 0

	private mesh: THREE.Mesh
	private mat: THREE.MeshBasicMaterial
	private idleTex: THREE.Texture
	private walkTex: THREE.Texture
	private attackTex: THREE.Texture
	private baseY: number
	private elapsed = 0
	private frame = 0
	private walkCycle = 0
	private wasMoving = false
	private attackTimer = 0

	constructor() {
		this.idleTex = idleTexBase
		this.walkTex = walkTexBase
		this.attackTex = attackTexBase

		this.mat = new THREE.MeshBasicMaterial({
			map: this.idleTex,
			transparent: true,
			alphaTest: 0.1,
			side: THREE.DoubleSide,
		})
		this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0625, 1.1), this.mat)
		this.baseY = 0.3
		this.mesh.position.y = this.baseY
		this.mesh.castShadow = true
		this.mesh.rotation.order = "YXZ"
		this.mesh.rotation.x = -(Math.PI / 3)
		this.group = new THREE.Group()
		this.group.add(this.mesh)
	}

	update(camera: THREE.Camera, moving: boolean, dt: number): void {
		// Billboard : le plan regarde toujours la caméra (rotation Y uniquement, sprite reste vertical)
		const camPos = new THREE.Vector3()
		camera.getWorldPosition(camPos)
		const spritePos = new THREE.Vector3()
		this.group.getWorldPosition(spritePos)
		const camYaw = Math.atan2(camPos.x - spritePos.x, camPos.z - spritePos.z)
		this.mesh.rotation.y = camYaw

		// Flip gauche/droite + phase initiale du walkCycle
		const lateral = Math.sin(this.facing - camYaw)
		if (moving) {
			if (Math.abs(lateral) > 0.2) this.mesh.scale.x = lateral > 0 ? 1 : -1

			// Au démarrage du mouvement, caler la phase et le frame selon la direction
			if (!this.wasMoving) {
				this.walkCycle = Math.PI
				this.walkTex.offset.x = 1 / WALK_FRAMES
			}
		}
		this.wasMoving = moving

		if (!moving) {
			// Idle : char.png, 7 frames
			this.mat.map = this.idleTex
			this.elapsed += dt
			if (this.elapsed >= 1 / IDLE_FPS) {
				this.elapsed -= 1 / IDLE_FPS
				this.frame = (this.frame + 1) % IDLE_FRAMES
				this.idleTex.offset.x = this.frame / IDLE_FRAMES
			}
			this.walkCycle = 0
			this.mesh.position.y = this.baseY
			this.mesh.rotation.z = 0
		} else {
			// Marche : char-walk.png, 2 frames calés sur la rotation
			this.mat.map = this.walkTex
			this.walkCycle += dt * 10
			this.mesh.position.y = this.baseY + 0.05 + Math.abs(Math.sin(this.walkCycle)) * 0.08
			const rotDir = lateral > 0 ? 1 : -1
			this.mesh.rotation.z = rotDir * Math.sin(this.walkCycle) * 0.12
			const frame = Math.floor((this.walkCycle / Math.PI) % WALK_FRAMES)
			this.walkTex.offset.x = frame / WALK_FRAMES
		}

		if (this.attackTimer > 0) {
			this.attackTimer -= dt
			this.mat.map = this.attackTex
			const frame = Math.min(
				ATTACK_FRAMES - 1,
				Math.floor(((0.25 - this.attackTimer) / 0.25) * ATTACK_FRAMES),
			)
			this.attackTex.offset.x = frame / ATTACK_FRAMES
			this.mesh.rotation.z = 0
		}

		this.mat.needsUpdate = true
	}

	triggerAttack(): void {
		this.attackTimer = 0.25
	}
}
