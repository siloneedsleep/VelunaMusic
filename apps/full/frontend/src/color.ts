export interface AmbientPalette {
  a: string;
  b: string;
  c: string;
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return "56, 189, 248";
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

export function defaultPaletteForAccent(accentHex: string): AmbientPalette {
  const rgb = hexToRgbString(accentHex);
  return {
    a: `rgba(${rgb}, 0.24)`,
    b: `rgba(37, 99, 235, 0.16)`,
    c: `rgba(${rgb}, 0.10)`,
  };
}

function hashColor(seed: string): [number, number, number] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = Math.abs(h) % 360;
  const s = 0.62;
  const l = 0.52;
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
      const [r, g, b] = hashColor(seed || artworkUrl);
      const rgb = hexToRgbString(accentHex);
      resolve({
        a: `rgba(${r}, ${g}, ${b}, 0.28)`,
        b: `rgba(${rgb}, 0.18)`,
        c: `rgba(${Math.round(r * 0.7)}, ${Math.round(g * 0.8)}, ${Math.min(255, b + 30)}, 0.14)`,
      });
    };
    const timer = window.setTimeout(fallback, 2400);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) return fallback();
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, c2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (sat > 0.25 && max > 45 && max < 240) {
            r1 += r; g1 += g; b1 += b; c1++;
          } else if (max > 30) {
            r2 += r; g2 += g; b2 += b; c2++;
          }
        }
        if (c1 > 4) {
          const ar = Math.round(r1 / c1);
          const ag = Math.round(g1 / c1);
          const ab = Math.round(b1 / c1);
          const br = c2 > 4 ? Math.round(r2 / c2) : Math.max(20, ar - 35);
          const bg = c2 > 4 ? Math.round(g2 / c2) : Math.max(25, ag - 20);
          const bb = c2 > 4 ? Math.round(b2 / c2) : Math.min(255, ab + 40);
          resolve({
            a: `rgba(${ar}, ${ag}, ${ab}, 0.30)`,
            b: `rgba(${br}, ${bg}, ${bb}, 0.20)`,
            c: `rgba(${ar}, ${ag}, ${ab}, 0.14)`,
          });
          return;
        }
        fallback();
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
