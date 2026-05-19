const keys: Record<string, boolean> = {}
let attackPending = false
let freeCamTogglePending = false

export function initInput(onToggleDebug: () => void): void {
	window.addEventListener("keydown", (e) => {
		keys[e.key.toLowerCase()] = true
		if (e.key === "F1") {
			e.preventDefault()
			onToggleDebug()
		}
		if (e.key === "Tab") {
			e.preventDefault()
			freeCamTogglePending = true
		}
		if (e.key === " ") {
			e.preventDefault()
		}
	})
	window.addEventListener("keyup", (e) => {
		keys[e.key.toLowerCase()] = false
	})
	window.addEventListener("mousedown", (e) => {
		if (e.button === 0) attackPending = true
	})
}

export function consumeAttack(): boolean {
	if (attackPending) { attackPending = false; return true }
	return false
}

export function consumeFreeCamToggle(): boolean {
	if (freeCamTogglePending) { freeCamTogglePending = false; return true }
	return false
}

export function getRawKeys(): Record<string, boolean> {
	return keys
}

export function isDown(key: string): boolean {
	return keys[key] === true
}

export function inputAxis(): { ix: number; iz: number } {
	let ix = 0,
		iz = 0
	if (isDown("arrowleft") || isDown("q")) ix += 1
	if (isDown("arrowright") || isDown("d")) ix -= 1
	if (isDown("arrowup") || isDown("z")) iz += 1
	if (isDown("arrowdown") || isDown("s")) iz -= 1
	return { ix, iz }
}

export function isSprinting(): boolean {
	return isDown("shift")
}

export function isCameraLeft(): boolean {
	return isDown("a")
}
export function isCameraRight(): boolean {
	return isDown("e")
}
