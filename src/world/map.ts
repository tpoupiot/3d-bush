import { MAP_W, MAP_H, TileMap, HeightMap, TileType } from '../types';
import { mulberry32, SimplexNoise } from './noise';

export interface GeneratedMap {
  map: TileMap;
  heightMap: HeightMap;
  placementRng: () => number;
}

export function generateMap(): GeneratedMap {
  const seed = Math.floor(Math.random() * 1e9);
  const noiseRng = mulberry32(seed);
  const placementRng = mulberry32(seed ^ 0x9e3779b9);

  const elevationNoise = new SimplexNoise(noiseRng);
  const moistureNoise = new SimplexNoise(noiseRng);
  const forestNoise = new SimplexNoise(noiseRng);
  const autumnNoise = new SimplexNoise(noiseRng);

  const map: TileMap = [];
  const heightMap: HeightMap = [];

  const elevScale = 0.06;
  const moistScale = 0.12;
  const forestScale = 0.02;
  const waterLevel = -0.25;
  const beachLevel = -0.18;
  const stoneLevel = 0.55;

  for (let y = 0; y < MAP_H; y++) {
    const row: TileType[] = [];
    const hRow: number[] = [];

    for (let x = 0; x < MAP_W; x++) {
      const e = elevationNoise.fbm2D(x * elevScale, y * elevScale, 4, 0.5, 2.0);
      const m = moistureNoise.fbm2D((x + 1000) * moistScale, (y + 1000) * moistScale, 3, 0.5, 2.0);
      const f = forestNoise.fbm2D((x + 500) * forestScale, (y + 500) * forestScale, 3, 0.6, 2.0);
      const a = autumnNoise.fbm2D((x + 2000) * 0.04, (y + 2000) * 0.04, 2, 0.5, 2.0);

      let tile: TileType;
      if (e < waterLevel)       tile = 0;
      else if (e < beachLevel)  tile = 0;
      else if (e > stoneLevel)  tile = 7;
      else {
        const r = placementRng();
        const treeProbability = f > 0.1 ? 0.90 : f > -0.1 ? 0.30 : 0.03;
        if (r < treeProbability) {
          // Arbres automnaux dans les zones à fort indice automnal
          tile = (a > 0.35) ? 9 : 3;
        } else {
          const r2 = (r - treeProbability) / (1 - treeProbability);
          if (m > 0.0 && r2 < 0.12)               tile = 2;
          else if (m < -0.1 && r2 < 0.16)         tile = 6;
          else if (f > 0.0 && r2 < 0.20)          tile = 8; // buissons aux lisières
          else                                     tile = 0;
        }
      }
      row.push(tile);

      const baseHeight = (e < beachLevel) ? 0
        : (tile === 7) ? 0.35
        : Math.max(0, e * 0.4);
      hRow.push(baseHeight);
    }

    map.push(row);
    heightMap.push(hRow);
  }

  placeHouses(map, heightMap, placementRng);

  return { map, heightMap, placementRng };
}

function placeHouses(map: TileMap, heightMap: HeightMap, rng: () => number): void {
  const houseCount = 3 + Math.floor(rng() * 3);
  const placed: { x: number; y: number }[] = [];
  let attempts = 0;

  while (placed.length < houseCount && attempts < 500) {
    attempts++;
    const hx = 2 + Math.floor(rng() * (MAP_W - 4));
    const hy = 2 + Math.floor(rng() * (MAP_H - 4));

    let ok = true;
    for (let dy = 0; dy < 2 && ok; dy++)
      for (let dx = 0; dx < 2 && ok; dx++)
        if (![0, 2, 3, 6].includes(map[hy + dy][hx + dx])) ok = false;
    if (!ok) continue;

    const tooClose = placed.some(p => Math.abs(p.x - hx) < 6 && Math.abs(p.y - hy) < 6);
    if (tooClose) continue;

    placed.push({ x: hx, y: hy });

    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++)
        map[hy + dy][hx + dx] = 4;

    for (let dy = -1; dy < 3; dy++) {
      for (let dx = -1; dx < 3; dx++) {
        const nx = hx + dx, ny = hy + dy;
        if (nx >= 0 && nx < MAP_W && ny >= 0 && ny < MAP_H)
          heightMap[ny][nx] = 0;
      }
    }

    if (hy + 2 < MAP_H)
      for (let dx = 0; dx < 2; dx++)
        if (map[hy + 2][hx + dx] === 3) map[hy + 2][hx + dx] = 0;
  }
}
