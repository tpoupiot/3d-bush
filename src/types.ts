import * as THREE from 'three';

export const TILE_SIZE = 2;
export const MAP_W = 60;
export const MAP_H = 60;

// 0=herbe 1=sable 2=fleur 3=arbre 4=maison 5=eau 6=haute-herbe 7=pierre 8=buisson 9=arbre automnal
export type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type TileMap = TileType[][];
export type HeightMap = number[][];

export const SOLID_TILES = new Set<TileType>([3, 4, 7, 9]);

export interface Prop {
  mesh: THREE.Object3D;
  /** emprise au sol pour la hitbox, ou null si déco */
  footprint: { w: number; d: number } | null;
}

export interface Collider {
  box: THREE.Box3;
}
