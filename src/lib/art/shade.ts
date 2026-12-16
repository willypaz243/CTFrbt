/** Tone of each cell: nothing, cast shadow, dark, body or highlight. */
export const EMPTY = 0;
export const SHADOW = 1;
export const DARK = 2;
export const BODY = 3;
export const LIGHT = 4;

const SHADOW_OFFSET = 3;
const MAX_HEIGHT = 9;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** How far each filled cell is from the outline. */
function distanceToEdge(filled: Uint8Array, size: number): Float32Array {
  const dist = Float32Array.from(filled, (f) => (f ? Infinity : 0));
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= size || y >= size ? 0 : dist[y * size + x];
  const relax = (x: number, y: number, dir: 1 | -1) => {
    const i = y * size + x;
    if (!dist[i]) return;
    dist[i] = Math.min(
      dist[i],
      at(x - dir, y) + 1,
      at(x, y - dir) + 1,
      at(x - dir, y - dir) + 1.4,
      at(x + dir, y - dir) + 1.4,
    );
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) relax(x, y, 1);
  for (let y = size - 1; y >= 0; y--)
    for (let x = size - 1; x >= 0; x--) relax(x, y, -1);
  return dist;
}

/**
 * Gives volume to a flat silhouette: it rises away from its outline, is lit
 * from the top left and ends up in a few tones, dithered.
 */
export function shade(filled: Uint8Array, size: number): Uint8Array {
  let height = distanceToEdge(filled, size).map(
    (d) => Math.sqrt(Math.min(d, MAX_HEIGHT)) * 2.1,
  );
  for (let pass = 0; pass < 2; pass++) {
    const from = height;
    height = from.map((h, i) => {
      const near = (j: number) => from[j] ?? 0;
      const around =
        near(i - 1) + near(i + 1) + near(i - size) + near(i + size);
      return (h * 2 + around) / 6;
    });
  }

  const tones = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!filled[i]) {
        const casts =
          x >= SHADOW_OFFSET &&
          y >= SHADOW_OFFSET &&
          filled[i - SHADOW_OFFSET * size - SHADOW_OFFSET];
        if (casts && (x + y) % 2) tones[i] = SHADOW;
        continue;
      }
      const dx = (height[i + 1] ?? 0) - (height[i - 1] ?? 0);
      const dy = (height[i + size] ?? 0) - (height[i - size] ?? 0);
      const facing =
        (0.93 + dx * 0.55 + dy * 0.65) / Math.sqrt(dx * dx + dy * dy + 2.25);
      const light = facing * 0.75 + 0.2 * (1 - y / size) + 0.08;
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      const level = light * 2.5 + threshold - 0.5;
      tones[i] = level > 1.75 ? LIGHT : level > 0.75 ? BODY : DARK;
    }
  }
  return tones;
}

/** CSS colors for each tone, all derived from one `#rrggbb`. */
export function toneColors(hex: string): string[] {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (target: number, amount: number) =>
    `rgb(${rgb.map((v) => Math.round(v + (target - v) * amount)).join(" ")})`;
  return ["transparent", mix(8, 0.8), mix(8, 0.55), hex, mix(255, 0.78)];
}
