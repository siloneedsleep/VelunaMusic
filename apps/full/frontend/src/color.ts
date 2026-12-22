export type RGB = [number, number, number];

export interface AmbientPalette {
  a: string;
  b: string;
  c: string;
  colors: [RGB, RGB, RGB, RGB, RGB];
}

export function hexToRgbTuple(hex: string): RGB {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [56, 189, 248];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function hexToRgbString(hex: string): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `${r}, ${g}, ${b}`;
}

export function defaultPaletteForAccent(accentHex: string): AmbientPalette {
  const [r, g, b] = hexToRgbTuple(accentHex);
  const deep: RGB = [Math.round(r * 0.25), Math.round(g * 0.28), Math.round(b * 0.42)];
  const mid: RGB = [Math.round(r * 0.55), Math.round(g * 0.58), Math.min(255, Math.round(b * 0.78 + 20))];
  const warm: RGB = [Math.min(255, Math.round(r * 0.4 + 18)), Math.round(g * 0.45 + 14), Math.min(255, Math.round(b * 0.65 + 24))];
  const base: RGB = [8, 10, 16];
  return {
    a: `rgba(${r}, ${g}, ${b}, 0.26)`,
    b: `rgba(37, 99, 235, 0.18)`,
    c: `rgba(${r}, ${g}, ${b}, 0.11)`,
    colors: [[r, g, b], mid, warm, deep, base],
  };
}

function hashColor(seed: string, offset = 0): RGB {
  let h = 2166136261 ^ offset;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = (Math.abs(h) + offset * 47) % 360;
  const s = 0.64;
  const l = 0.46;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export async function extractAmbientPalette(
  artworkUrl: string | null | undefined,
  seed: string,
  accentHex: string
): Promise<AmbientPalette> {
  if (!artworkUrl) {
    return defaultPaletteForAccent(accentHex);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const fallback = () => {
      const c1 = hashColor(seed || artworkUrl, 0);
      const c2 = hashColor(seed || artworkUrl, 1);
      const c3 = hexToRgbTuple(accentHex);
      const c4: RGB = [Math.round(c1[0] * 0.45), Math.round(c1[1] * 0.45), Math.round(c1[2] * 0.55)];
      const c5: RGB = [7, 9, 14];
      resolve({
        a: `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, 0.30)`,
        b: `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, 0.22)`,
        c: `rgba(${c3[0]}, ${c3[1]}, ${c3[2]}, 0.14)`,
        colors: [c1, c2, c3, c4, c5],
      });
    };
    const timer = window.setTimeout(fallback, 2200);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext("2d");
        if (!ctx) return fallback();
        ctx.drawImage(img, 0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;

        // Quantize into 4 spatial quadrants + vibrant bucket for rich Apple Music mesh gradients
        const buckets: Array<{ r: number; g: number; b: number; w: number }> = [
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
        ];
        let vr = 0, vg = 0, vb = 0, vw = 0;

        for (let y = 0; y < 32; y++) {
          for (let x = 0; x < 32; x++) {
            const idx = (y * 32 + x) * 4;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (max + min) / 510;
            const weight = 0.25 + sat * 2.2 * (1 - Math.abs(lum - 0.5));
            const q = (y < 16 ? 0 : 2) + (x < 16 ? 0 : 1);
            buckets[q].r += r * weight;
            buckets[q].g += g * weight;
            buckets[q].b += b * weight;
            buckets[q].w += weight;
            if (sat > 0.28 && max > 50 && max < 245) {
              vr += r * sat;
              vg += g * sat;
              vb += b * sat;
              vw += sat;
            }
          }
        }

        const avg = (bkt: { r: number; g: number; b: number; w: number }, fb: RGB): RGB =>
          bkt.w > 0.5
            ? [
                Math.min(240, Math.max(14, Math.round(bkt.r / bkt.w))),
                Math.min(240, Math.max(14, Math.round(bkt.g / bkt.w))),
                Math.min(240, Math.max(16, Math.round(bkt.b / bkt.w))),
              ]
            : fb;

        const accentRgb = hexToRgbTuple(accentHex);
        const vibrant: RGB =
          vw > 2
            ? [Math.round(vr / vw), Math.round(vg / vw), Math.round(vb / vw)]
            : avg(buckets[0], accentRgb);

        const c1 = vibrant;
        const c2 = avg(buckets[1], accentRgb);
        const c3 = avg(buckets[2], c1);
        const c4 = avg(buckets[3], [Math.round(c1[0] * 0.4), Math.round(c1[1] * 0.45), Math.round(c1[2] * 0.55)]);
        const c5: RGB = [7, 9, 14];

        resolve({
          a: `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, 0.32)`,
          b: `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, 0.22)`,
          c: `rgba(${c3[0]}, ${c3[1]}, ${c3[2]}, 0.16)`,
          colors: [c1, c2, c3, c4, c5],
        });
      } catch {
        fallback();
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      fallback();
    };
    img.src = artworkUrl;
  });
}
