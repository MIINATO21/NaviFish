import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createWoodPlankTexture(baseHex = '#8b5e3c', darkHex = '#59381f', repeatX = 3, repeatY = 3): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  const planks = 8;
  const plankH = 512 / planks;
  for (let p = 0; p < planks; p++) {
    const y = p * plankH;
    // Slight color variation per plank
    const shade = (p % 3 - 1) * 10;
    ctx.fillStyle = shade > 0 ? 'rgba(255,235,205,0.07)' : 'rgba(20,10,0,0.08)';
    ctx.fillRect(0, y, 512, plankH);

    // Wood grain streaks
    ctx.strokeStyle = 'rgba(40,20,5,0.13)';
    ctx.lineWidth = 1.5;
    for (let g = 0; g < 14; g++) {
      ctx.beginPath();
      const gy = y + 4 + (g / 14) * (plankH - 8);
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + Math.sin(p + g) * 4, 340, gy - Math.cos(p + g) * 4, 512, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = darkHex;
    ctx.fillRect(0, y, 512, 3);

    // Joint nail line
    const jointX = ((p * 173 + 90) % 420) + 40;
    ctx.fillRect(jointX, y, 2.5, plankH);
    ctx.fillStyle = 'rgba(25,15,10,0.55)';
    ctx.beginPath();
    ctx.arc(jointX - 6, y + plankH * 0.28, 2.2, 0, Math.PI * 2);
    ctx.arc(jointX - 6, y + plankH * 0.72, 2.2, 0, Math.PI * 2);
    ctx.arc(jointX + 8, y + plankH * 0.28, 2.2, 0, Math.PI * 2);
    ctx.arc(jointX + 8, y + plankH * 0.72, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMariniereTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#1e3a8a';
  const stripes = 12;
  const step = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillRect(0, i * step + step * 0.42, 256, step * 0.45);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNetMeshTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.5;

  const step = 32;
  for (let i = -256; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStoneWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#d6d3d1';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 10;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = (r % 2) * -35;
    while (x < 512) {
      const w = 68 + ((r * 37 + x * 13) % 34);
      const tone = 195 + ((r * 19 + x) % 36);
      ctx.fillStyle = `rgb(${tone}, ${tone - 4}, ${tone - 10})`;
      ctx.fillRect(x + 2, y + 2, w - 4, rowH - 4);
      ctx.strokeStyle = 'rgba(87,83,78,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, w - 4, rowH - 4);
      x += w;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoofTileTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 8;
  const rw = 256 / cols;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * rw + (r % 2) * (rw * 0.5);
      const y = r * rh;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#c2410c' : '#9a3412';
      ctx.beginPath();
      ctx.arc(x, y + rh * 0.5, rw * 0.52, 0, Math.PI, false);
      ctx.fill();
      ctx.strokeStyle = 'rgba(45,15,5,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignBannerTexture(
  title: string,
  subtitle: string,
  bgColor = '#0f2942',
  borderColor = '#fbbf24'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px Outfit, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = borderColor;
  ctx.font = 'bold 24px Inter, sans-serif';
  ctx.fillText(subtitle, 256, 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
