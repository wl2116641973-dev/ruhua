// Coordinates are in the framed painting, after any centre crop, before print scaling.
interface Placement {
  file: string;
  x: number;
  y: number;
  height: number;
  // Registration points on the transparent plate, as fractions of its height.
  leftHeel: [number, number];
  rightHeel: [number, number];
  shadow: string;
  slope: number;
  cast: number;
  reflection: string;
  foreground?: string;
}

const placements: Record<string, Placement> = {
  'water-lilies': {
    file: 'traveler-water-lilies.png',
    x: 526, y: 193, height: 144,
    leftHeel: [.235, .979], rightHeel: [.342, .963],
    shadow: '#363360', cast: .09, slope: -.025, reflection: '#95cbb9',
    // Preserve the near upright and the broken lip of the deck in Monet's own paint.
    foreground: 'M571 58 L588 58 L588 181 L604 188 L604 212 L459 212 L459 197 Q511 194 547 194 L566 193 L573 187 L574 145 L573 134 L575 114 L573 105 L574 91 Z',
  },
  'starry-night': {
    file: 'traveler-starry-night.png',
    x: 46, y: 465, height: 107,
    leftHeel: [.226, .981], rightHeel: [.341, .977],
    shadow: '#050c28', cast: -.11, slope: -.23, reflection: '#527fc9',
  },
};

export interface PostcardTraveler {
  placement: Placement;
  plate: HTMLCanvasElement;
}

// Decode once per visit, before the dialog opens. A toggle never waits for I/O.
export async function prepareTraveler(id: string): Promise<PostcardTraveler | undefined> {
  const placement = placements[id];
  if (!placement) return;
  const image = new Image();
  image.src = new URL('./assets/' + placement.file, document.baseURI).href;
  try {
    await image.decode();
    return { placement, plate: glaze(image, placement) };
  } catch {
    // A damaged local installation can still print the painting alone.
    return;
  }
}

function glaze(image: HTMLImageElement, p: Placement) {
  // Glaze only the figure, allowing a little of the actual canvas to show through.
  const plate = document.createElement('canvas');
  plate.width = image.naturalWidth;
  plate.height = image.naturalHeight;
  const paint = plate.getContext('2d')!;
  paint.drawImage(image, 0, 0);
  paint.globalCompositeOperation = 'source-atop';
  const bounce = paint.createLinearGradient(0, 0, 0, plate.height);
  bounce.addColorStop(0, p.reflection + '10');
  bounce.addColorStop(.72, p.reflection + '25');
  bounce.addColorStop(1, p.reflection + '08');
  paint.fillStyle = bounce;
  paint.fillRect(0, 0, plate.width, plate.height);
  // Keep a fine, repeatable canvas tooth even at print size.
  const pixels = paint.getImageData(0, 0, plate.width, plate.height);
  const rgba = pixels.data;
  let seed = 1899;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = (seed >>> 27) - 15.5;
    rgba[i] += grain;
    rgba[i + 1] += grain;
    rgba[i + 2] += grain;
  }
  paint.putImageData(pixels, 0, 0);
  return plate;
}

export function drawPostcardTraveler(ctx: CanvasRenderingContext2D, traveler: PostcardTraveler) {
  const { plate, placement: p } = traveler;
  const h = p.height;
  const [lx, ly] = p.leftHeel, [rx, ry] = p.rightHeel;
  const x = p.x - h * (lx + rx) / 2, y = p.y - h * ly;
  const w = h * plate.width / plate.height;
  ctx.save();
  if (p.foreground) {
    const visible = new Path2D(p.foreground);
    visible.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.clip(visible, 'evenodd');
  }

  // Broad reflected shadow follows the surface. Two denser pools anchor the soles.
  function shade(cx: number, cy: number, width: number, depth: number, strength: number) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.slope);
    ctx.scale(width, depth);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, p.shadow);
    gradient.addColorStop(1, p.shadow + '00');
    ctx.globalAlpha = strength;
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shade(p.x + h * p.cast, p.y + h * p.cast * p.slope - 1, h * .32, h * .052, .63);
  for (const [u, v] of [p.leftHeel, p.rightHeel]) {
    shade(x + h * u, y + h * v - 1, h * .085, h * .024, .92);
  }

  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = .94;
  ctx.drawImage(plate, x, y, w, h);

  // Broken flecks of cool light on the edge of the cast shadow, along the grain.
  ctx.translate(p.x, p.y);
  ctx.rotate(p.slope);
  ctx.scale(h / 120, h / 120);
  ctx.fillStyle = p.reflection;
  ctx.globalAlpha = .52;
  ctx.fill(new Path2D('M-27 2 Q-21 0 -15 1 L-21 2 Z M-14 2 L-6 1 L-10 2.5 Z M6 3 L21 1 L15 3 Z M22 1 L28 0 L23 2 Z'));
  ctx.restore();
}
