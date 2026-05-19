import * as THREE from 'three';

export function makeCamera(): THREE.OrthographicCamera {
  const aspect = window.innerWidth / window.innerHeight;
  const fs = 18;
  const cam = new THREE.OrthographicCamera(
    -fs * aspect / 2, fs * aspect / 2,
    fs / 2, -fs / 2,
    0.1, 200
  );
  return cam;
}

export interface CameraRig {
  target: THREE.Vector3;
  distance: number;
  azimuth: number;
  elevation: number;
  update(cam: THREE.OrthographicCamera): void;
}

export function makeCameraRig(): CameraRig {
  return {
    target: new THREE.Vector3(0, 0, 0),
    distance: 30,
    azimuth: Math.PI / 4,
    elevation: Math.atan(1 / Math.sqrt(2)),
    update(cam) {
      const x = this.target.x + this.distance * Math.cos(this.elevation) * Math.cos(this.azimuth);
      const y = this.target.y + this.distance * Math.sin(this.elevation);
      const z = this.target.z + this.distance * Math.cos(this.elevation) * Math.sin(this.azimuth);
      cam.position.set(x, y, z);
      cam.lookAt(this.target);
    }
  };
}

export function updateCameraOnResize(cam: THREE.OrthographicCamera): void {
  const aspect = window.innerWidth / window.innerHeight;
  const fs = 18;
  cam.left = -fs * aspect / 2;
  cam.right = fs * aspect / 2;
  cam.top = fs / 2;
  cam.bottom = -fs / 2;
  cam.updateProjectionMatrix();
}

export class FreeCameraController {
  readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private pitch = 0;
  private _locked = false;
  private _canvas: HTMLElement | null = null;

  private readonly _onMouseMove = (e: MouseEvent) => {
    if (!this._locked) return;
    this.yaw -= e.movementX * 0.002;
    this.pitch -= e.movementY * 0.002;
    this.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.pitch));
  };

  private readonly _onPointerLockChange = () => {
    this._locked = document.pointerLockElement === this._canvas;
  };

  private readonly _onCanvasClick = () => {
    if (!this._locked && this._canvas) this._canvas.requestPointerLock();
  };

  constructor() {
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);
  }

  activate(canvas: HTMLElement, rig: CameraRig): void {
    this._canvas = canvas;
    this._syncFromRig(rig);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    canvas.addEventListener('click', this._onCanvasClick);
    canvas.requestPointerLock();
  }

  deactivate(): void {
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    if (this._canvas) this._canvas.removeEventListener('click', this._onCanvasClick);
    if (document.pointerLockElement) document.exitPointerLock();
    this._locked = false;
    this._canvas = null;
  }

  get isLocked(): boolean { return this._locked; }

  private _syncFromRig(rig: CameraRig): void {
    const { elevation: el, azimuth: az, distance: d, target } = rig;
    this.camera.position.set(
      target.x + d * Math.cos(el) * Math.cos(az),
      target.y + d * Math.sin(el),
      target.z + d * Math.cos(el) * Math.sin(az),
    );
    const dir = new THREE.Vector3().subVectors(target, this.camera.position).normalize();
    this.pitch = -Math.asin(Math.max(-1, Math.min(1, dir.y)));
    this.yaw = Math.atan2(dir.x, -dir.z);
  }

  update(dt: number, keys: Record<string, boolean>): void {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const speed = (keys['shift'] ? 20 : 10) * dt;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);

    if (keys['z'] || keys['arrowup'])    this.camera.position.addScaledVector(fwd, speed);
    if (keys['s'] || keys['arrowdown'])  this.camera.position.addScaledVector(fwd, -speed);
    if (keys['q'] || keys['arrowleft'])  this.camera.position.addScaledVector(right, -speed);
    if (keys['d'] || keys['arrowright']) this.camera.position.addScaledVector(right, speed);
    if (keys[' '])                        this.camera.position.y += speed;
    if (keys['c'])                        this.camera.position.y -= speed;
  }

  onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
