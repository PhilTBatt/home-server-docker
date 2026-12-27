import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

type Brush = OffscreenCanvasRenderingContext2D;

export function createDice(seed: number): () => number {
  let at = seed >>> 0;
  return () => {
    at = (at + 0x6d2b79f5) >>> 0;
    let one = Math.imul(at ^ (at >>> 15), 1 | at);
    one = (one + Math.imul(one ^ (one >>> 7), 61 | one)) ^ one;
    return ((one ^ (one >>> 14)) >>> 0) / 4294967296;
  };
}

function painted(wide: number, high: number, sharp: number, draw: (brush: Brush, wide: number, high: number) => void, repeat = false): Texture {
  const canvas = new OffscreenCanvas(wide, high);
  const brush = canvas.getContext("2d") as Brush;
  draw(brush, wide, high);
  const made = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  made.colorSpace = SRGBColorSpace;
  made.anisotropy = sharp;
  made.minFilter = LinearMipmapLinearFilter;
  if (repeat) made.wrapS = made.wrapT = RepeatWrapping;
  return made;
}

function speckle(brush: Brush, wide: number, high: number, dice: () => number, much: number): void {
  const picture = brush.getImageData(0, 0, wide, high);
  for (let i = 0; i < picture.data.length; i += 4) {
    const by = (dice() - 0.5) * much;
    for (let k = 0; k < 3; k += 1) picture.data[i + k] = (picture.data[i + k] as number) + by;
  }
  brush.putImageData(picture, 0, 0);
}

export const boards = (sharp: number): Texture =>
  painted(1024, 1024, sharp, (brush, wide, high) => {
    const dice = createDice(7);
    const tones = ["#b98d5c", "#c1965f", "#ad8150", "#c79f6c", "#b58a56", "#bd9163"];
    const across = wide / 8;
    for (let i = 0; i < 8; i += 1) {
      let y = -dice() * high * 0.6;
      while (y < high) {
        const long = high * (0.55 + dice() * 0.35);
        brush.fillStyle = tones[Math.floor(dice() * tones.length)] as string;
        brush.fillRect(i * across, y, across, long);
        for (let n = 0; n < 26; n += 1) {
          const x = i * across + dice() * across;
          brush.strokeStyle = dice() < 0.5 ? `rgba(88,54,26,${0.05 + dice() * 0.16})` : `rgba(240,210,160,${0.04 + dice() * 0.1})`;
          brush.lineWidth = 0.6 + dice() * 2.2;
          brush.save();
          brush.beginPath();
          brush.rect(i * across, y, across, long);
          brush.clip();
          brush.beginPath();
          brush.moveTo(x, y);
          brush.bezierCurveTo(x + (dice() - 0.5) * 22, y + long * 0.33, x + (dice() - 0.5) * 22, y + long * 0.66, x + (dice() - 0.5) * 10, y + long);
          brush.stroke();
          brush.restore();
        }
        brush.fillStyle = "rgba(46,26,12,0.75)";
        brush.fillRect(i * across, y - 1.2, across, 2.4);
        y += long;
      }
      brush.fillStyle = "rgba(46,26,12,0.7)";
      brush.fillRect(i * across - 1.3, 0, 2.6, high);
    }
    speckle(brush, wide, high, dice, 5);
  }, true);

export const carpet = (sharp: number): Texture =>
  painted(1024, 1408, sharp, (brush, wide, high) => {
    const dice = createDice(21);
    brush.fillStyle = "#c65a3c";
    brush.fillRect(0, 0, wide, high);
    brush.fillStyle = "#f0dcb8";
    brush.fillRect(34, 34, wide - 68, high - 68);
    brush.fillStyle = "#27465a";
    brush.fillRect(58, 58, wide - 116, high - 116);
    const cells = 5;
    const step = (wide - 116) / cells;
    for (let row = 0; row * step < high - 116 - 10; row += 1) {
      for (let i = 0; i < cells; i += 1) {
        const x = 58 + (i + 0.5) * step;
        const y = 58 + (row + 0.5) * step;
        if (y + step / 2 > high - 50) continue;
        const diamond = (size: number, colour: string): void => {
          brush.fillStyle = colour;
          brush.beginPath();
          brush.moveTo(x, y - size);
          brush.lineTo(x + size, y);
          brush.lineTo(x, y + size);
          brush.lineTo(x - size, y);
          brush.fill();
        };
        const warm = (i + row) % 2 === 0;
        diamond(step * 0.47, warm ? "#d9793f" : "#e8b75a");
        diamond(step * 0.33, "#f0dcb8");
        diamond(step * 0.21, warm ? "#27465a" : "#c65a3c");
      }
    }
    const grain = brush.getImageData(0, 0, wide, high);
    for (let y = 0; y < high; y += 1) {
      for (let x = 0; x < wide; x += 1) {
        const at = (y * wide + x) * 4;
        const loop = (((x >> 1) + (y >> 2)) % 2 === 0 ? 5 : -5) + (dice() - 0.5) * 20;
        for (let k = 0; k < 3; k += 1) grain.data[at + k] = (grain.data[at + k] as number) + loop;
      }
    }
    brush.putImageData(grain, 0, 0);
  });

export const plaster = (): Texture =>
  painted(256, 256, 4, (brush, wide, high) => {
    brush.fillStyle = "#f4f4f4";
    brush.fillRect(0, 0, wide, high);
    speckle(brush, wide, high, createDice(3), 12);
  }, true);

export const cloth = (): Texture =>
  painted(256, 256, 4, (brush, wide, high) => {
    const dice = createDice(5);
    const grain = brush.createImageData(wide, high);
    for (let i = 0; i < wide * high; i += 1) {
      const [x, y] = [i % wide, Math.floor(i / wide)];
      const tone = 226 + ((x + y) % 4 < 2 ? 14 : -10) + (dice() - 0.5) * 26;
      grain.data.set([tone, tone, tone, 255], i * 4);
    }
    brush.putImageData(grain, 0, 0);
  }, true);

export const grain = (): Texture =>
  painted(512, 512, 4, (brush, wide, high) => {
    const dice = createDice(11);
    brush.fillStyle = "#f3f0ea";
    brush.fillRect(0, 0, wide, high);
    for (let i = 0; i < 90; i += 1) {
      const y = dice() * high;
      brush.strokeStyle = `rgba(120,92,60,${0.05 + dice() * 0.13})`;
      brush.lineWidth = 0.8 + dice() * 2.4;
      brush.beginPath();
      brush.moveTo(0, y);
      brush.bezierCurveTo(wide / 3, y + (dice() - 0.5) * 18, (wide * 2) / 3, y + (dice() - 0.5) * 18, wide, y);
      brush.stroke();
    }
  }, true);

export const outdoors = (): Texture =>
  painted(512, 512, 4, (brush, wide, high) => {
    const dice = createDice(31);
    const sky = brush.createLinearGradient(0, 0, 0, high);
    sky.addColorStop(0, "#7fb4e6");
    sky.addColorStop(0.55, "#cfe4f4");
    sky.addColorStop(0.78, "#f6ead2");
    brush.fillStyle = sky;
    brush.fillRect(0, 0, wide, high);
    for (let i = 0; i < 26; i += 1) {
      const x = dice() * wide;
      const y = 60 + dice() * 190;
      const r = 24 + dice() * 46;
      const puff = brush.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, "rgba(255,255,255,0.55)");
      puff.addColorStop(1, "rgba(255,255,255,0)");
      brush.fillStyle = puff;
      brush.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const roofs = ["#8b7f86", "#74707e", "#9a8782"];
    for (let i = 0; i < 5; i += 1) {
      const x = i * 118 - 40;
      const top = 372 + (i % 3) * 16;
      brush.fillStyle = roofs[i % 3] as string;
      brush.beginPath();
      brush.moveTo(x, top + 54);
      brush.lineTo(x + 64, top);
      brush.lineTo(x + 128, top + 54);
      brush.fill();
      brush.fillStyle = "#b9a190";
      brush.fillRect(x + 6, top + 54, 116, 120);
      brush.fillStyle = "#8b7f86";
      brush.fillRect(x + 88, top + 2, 14, 32);
    }
    for (let i = 0; i < 90; i += 1) {
      brush.fillStyle = `rgba(${70 + dice() * 50},${112 + dice() * 50},${62 + dice() * 30},0.75)`;
      brush.beginPath();
      brush.arc(430 + (dice() - 0.5) * 130, 330 + (dice() - 0.5) * 190, 8 + dice() * 20, 0, Math.PI * 2);
      brush.fill();
    }
  });

export const pictures = (): Texture =>
  painted(1024, 512, 4, (brush) => {
    brush.fillStyle = "#f3e7d0";
    brush.fillRect(0, 0, 512, 512);
    const bands = ["#f2b35c", "#e8804f", "#b7506a", "#5b4779", "#2b3560"];
    bands.forEach((colour, i) => {
      brush.fillStyle = colour;
      brush.beginPath();
      brush.moveTo(30, 482);
      brush.lineTo(30, 220 + i * 52);
      for (let x = 30; x <= 482; x += 12) brush.lineTo(x, 220 + i * 52 + Math.sin(x / (46 + i * 9) + i * 1.7) * (26 - i * 2));
      brush.lineTo(482, 482);
      brush.fill();
    });
    brush.fillStyle = "#e4573d";
    brush.beginPath();
    brush.arc(330, 138, 58, 0, Math.PI * 2);
    brush.fill();
    brush.fillStyle = "#16324a";
    brush.fillRect(512, 0, 512, 512);
    const dice = createDice(77);
    for (let i = 0; i < 130; i += 1) {
      brush.fillStyle = `rgba(255,246,220,${0.3 + dice() * 0.7})`;
      brush.fillRect(530 + dice() * 476, 20 + dice() * 330, 1.5 + dice() * 2.4, 1.5 + dice() * 2.4);
    }
    brush.strokeStyle = "#f5d547";
    brush.lineWidth = 7;
    for (let i = 0; i < 4; i += 1) {
      brush.beginPath();
      brush.ellipse(768, 236, 62 + i * 42, 26 + i * 17, -0.35, 0, Math.PI * 2);
      brush.stroke();
    }
    brush.fillStyle = "#5fd4f4";
    brush.beginPath();
    brush.arc(768, 236, 40, 0, Math.PI * 2);
    brush.fill();
    brush.fillStyle = "#0c1f30";
    brush.beginPath();
    brush.moveTo(512, 512);
    brush.lineTo(512, 420);
    brush.quadraticCurveTo(680, 360, 800, 430);
    brush.quadraticCurveTo(920, 478, 1024, 402);
    brush.lineTo(1024, 512);
    brush.fill();
  });

export const monitor = (): Texture =>
  painted(512, 288, 4, (brush, wide, high) => {
    const back = brush.createLinearGradient(0, 0, wide, high);
    back.addColorStop(0, "#0e2a47");
    back.addColorStop(0.5, "#1f6d86");
    back.addColorStop(1, "#5ee3b0");
    brush.fillStyle = back;
    brush.fillRect(0, 0, wide, high);
    brush.fillStyle = "rgba(8,12,19,0.82)";
    brush.fillRect(44, 36, 270, 196);
    const dice = createDice(9);
    const inks = ["#5fd4f4", "#f5d547", "#ff9f5a", "#c28fff", "#a9b8ca"];
    for (let row = 0; row < 13; row += 1) {
      let x = 60 + Math.floor(dice() * 3) * 14;
      for (let i = 0; i < 1 + Math.floor(dice() * 4); i += 1) {
        const long = 14 + dice() * 50;
        brush.fillStyle = inks[Math.floor(dice() * inks.length)] as string;
        brush.fillRect(x, 54 + row * 13, long, 5);
        x += long + 7;
        if (x > 280) break;
      }
    }
    brush.fillStyle = "rgba(8,12,19,0.6)";
    brush.fillRect(338, 60, 130, 96);
  });

export const duvet = (): Texture =>
  painted(512, 512, 4, (brush, wide, high) => {
    brush.fillStyle = "#e9e3d6";
    brush.fillRect(0, 0, wide, high);
    const inks = ["#2f5d73", "#d98a4a", "#2f5d73", "#8fb3a8"];
    for (let i = 0; i < 8; i += 1) {
      brush.fillStyle = inks[i % 4] as string;
      brush.fillRect(0, i * 64 + 10, wide, i % 2 === 0 ? 26 : 10);
    }
    speckle(brush, wide, high, createDice(41), 16);
  }, true);
