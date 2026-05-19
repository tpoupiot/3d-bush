import * as THREE from "three"
import type { Collider } from "../types"

const WORLD_RADIUS = 22
const CARDINAL_RADIUS = 86

interface MinimapOptions {
	colliders: Collider[]
}

export interface Minimap {
	update(playerX: number, playerZ: number, playerFacing: number, cameraAzimuth: number): void
	show(): void
}

interface CardinalEntry {
	el: HTMLElement
	baseAngle: number
}

const CARDINAL_ANGLES: Record<string, number> = {
	N: 0,
	E: Math.PI / 2,
	S: Math.PI,
	O: -Math.PI / 2,
}

export function createMinimap(opts: MinimapOptions): Minimap {
	const wrap = document.getElementById("minimap-wrap") as HTMLElement
	const canvas = document.getElementById("minimap-canvas") as HTMLCanvasElement
	const ring = document.getElementById("compass-ring") as HTMLElement
	const ctx = canvas.getContext("2d")!

	const dpr = Math.min(window.devicePixelRatio || 1, 2)
	const cssSize = 140
	canvas.width = cssSize * dpr
	canvas.height = cssSize * dpr
	ctx.scale(dpr, dpr)

	const cx = cssSize / 2
	const cy = cssSize / 2
	const pxPerUnit = cssSize / 2 / WORLD_RADIUS

	const cardinals: CardinalEntry[] = []
	ring.querySelectorAll<HTMLElement>(".cardinal").forEach((el) => {
		const dir = el.dataset.dir
		if (!dir || !(dir in CARDINAL_ANGLES)) return
		cardinals.push({ el, baseAngle: CARDINAL_ANGLES[dir] })
	})

	const colliderCenter = new THREE.Vector3()
	let initialAzimuth: number | null = null

	function draw(playerX: number, playerZ: number, playerFacing: number): void {
		ctx.clearRect(0, 0, cssSize, cssSize)

		ctx.fillStyle = "#6fbf73"
		ctx.fillRect(0, 0, cssSize, cssSize)

		ctx.strokeStyle = "rgba(255, 255, 255, 0.18)"
		ctx.lineWidth = 1
		ctx.beginPath()
		ctx.arc(cx, cy, cssSize / 2 - 3, 0, Math.PI * 2)
		ctx.stroke()

		ctx.fillStyle = "#3d6b2f"
		for (const c of opts.colliders) {
			c.box.getCenter(colliderCenter)
			const dx = colliderCenter.x - playerX
			const dz = colliderCenter.z - playerZ
			const dist = Math.hypot(dx, dz)
			if (dist > WORLD_RADIUS) continue
			const px = cx + dx * pxPerUnit
			const py = cy + dz * pxPerUnit
			ctx.beginPath()
			ctx.arc(px, py, 2.5, 0, Math.PI * 2)
			ctx.fill()
		}

		const dirX = Math.sin(playerFacing)
		const dirY = Math.cos(playerFacing)
		const tipX = cx + dirX * 7
		const tipY = cy + dirY * 7
		const baseLX = cx + (-dirY) * 4 - dirX * 3
		const baseLY = cy + dirX * 4 - dirY * 3
		const baseRX = cx + dirY * 4 - dirX * 3
		const baseRY = cy + (-dirX) * 4 - dirY * 3

		ctx.fillStyle = "#ffd86b"
		ctx.strokeStyle = "rgba(0, 0, 0, 0.7)"
		ctx.lineWidth = 1.5
		ctx.beginPath()
		ctx.moveTo(tipX, tipY)
		ctx.lineTo(baseLX, baseLY)
		ctx.lineTo(baseRX, baseRY)
		ctx.closePath()
		ctx.fill()
		ctx.stroke()
	}

	function updateCardinals(cameraAzimuth: number): void {
		if (initialAzimuth === null) initialAzimuth = cameraAzimuth
		const ringRot = initialAzimuth - cameraAzimuth
		for (const { el, baseAngle } of cardinals) {
			const a = baseAngle + ringRot
			const x = Math.sin(a) * CARDINAL_RADIUS
			const y = -Math.cos(a) * CARDINAL_RADIUS
			el.style.transform = `translate(${x}px, ${y}px)`
		}
	}

	return {
		update(playerX, playerZ, playerFacing, cameraAzimuth) {
			draw(playerX, playerZ, playerFacing)
			updateCardinals(cameraAzimuth)
		},
		show() {
			wrap.style.display = "block"
		},
	}
}
