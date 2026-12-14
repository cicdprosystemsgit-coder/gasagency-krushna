import * as THREE from "three";

export interface TownPbrTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  tileMap: THREE.CanvasTexture;
  tileBump: THREE.CanvasTexture;
  turfMap: THREE.CanvasTexture;
}

function makeSeededNoiseCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, size);
  return canvas;
}

function configureRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 8;
  return tex;
}

export function createTownPbrTextures(): TownPbrTextures {
  // 1. Realistic Smart-City Dark Asphalt Albedo + Fine Aggregate Bump
  const asphaltCanvas = makeSeededNoiseCanvas(256, (ctx, s) => {
    ctx.fillStyle = "#1e2430";
    ctx.fillRect(0, 0, s, s);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 6500; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const v = Math.floor(24 + rand() * 32);
      ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    // Subtle wheel sheen lanes
    const grad = ctx.createLinearGradient(0, 0, s, 0);
    grad.addColorStop(0, "rgba(15,23,42,0.22)");
    grad.addColorStop(0.28, "rgba(51,65,85,0.12)");
    grad.addColorStop(0.5, "rgba(15,23,42,0.18)");
    grad.addColorStop(0.72, "rgba(51,65,85,0.12)");
    grad.addColorStop(1, "rgba(15,23,42,0.22)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
  });

  const asphaltBumpCanvas = makeSeededNoiseCanvas(256, (ctx, s) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, s, s);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 5500; i++) {
      const g = Math.floor(85 + rand() * 90);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(rand() * s, rand() * s, 2, 2);
    }
  });

  // 2. Architectural Concrete Paver Grid (Basalt + Light Expansion Joints)
  const tileCanvas = makeSeededNoiseCanvas(256, (ctx, s) => {
    ctx.fillStyle = "#2b3342";
    ctx.fillRect(0, 0, s, s);
    let seed = 9001;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3200; i++) {
      const g = Math.floor(38 + rand() * 24);
      ctx.fillStyle = `rgb(${g},${g + 7},${g + 16})`;
      ctx.fillRect(rand() * s, rand() * s, 2, 2);
    }
    ctx.strokeStyle = "rgba(15,23,42,0.65)";
    ctx.lineWidth = 3;
    const step = s / 4;
    for (let k = 0; k <= s; k += step) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, k);
      ctx.lineTo(s, k);
      ctx.stroke();
    }
  });

  const tileBumpCanvas = makeSeededNoiseCanvas(256, (ctx, s) => {
    ctx.fillStyle = "#c8c8c8";
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = "#353535";
    ctx.lineWidth = 4;
    const step = s / 4;
    for (let k = 0; k <= s; k += step) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, k);
      ctx.lineTo(s, k);
      ctx.stroke();
    }
  });

  // 3. Natural Architectural Lawn Grain (Rich Deep Olive-Slate Turf, zero toy-green)
  const turfCanvas = makeSeededNoiseCanvas(256, (ctx, s) => {
    ctx.fillStyle = "#3f5f4e";
    ctx.fillRect(0, 0, s, s);
    let seed = 777;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4500; i++) {
      const r = Math.floor(52 + rand() * 26);
      const g = Math.floor(82 + rand() * 32);
      const b = Math.floor(66 + rand() * 24);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(rand() * s, rand() * s, 2, 2);
    }
  });

  return {
    asphaltMap: configureRepeatTexture(asphaltCanvas, 1, 20, true),
    asphaltBump: configureRepeatTexture(asphaltBumpCanvas, 1, 20, false),
    tileMap: configureRepeatTexture(tileCanvas, 12, 12, true),
    tileBump: configureRepeatTexture(tileBumpCanvas, 12, 12, false),
    turfMap: configureRepeatTexture(turfCanvas, 10, 10, true),
  };
}

export function addFuturisticStreetLight(
  parent: THREE.Group,
  x: number,
  z: number,
  faceX: number,
  faceZ: number
) {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);
  lamp.rotation.y = Math.atan2(faceX - x, faceZ - z);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.82,
    roughness: 0.25,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), metalMat);
  base.position.y = 0.11;
  base.castShadow = true;
  lamp.add(base);

  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.25, 0.12), metalMat);
  pole.position.y = 1.65;
  pole.castShadow = true;
  lamp.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.95), metalMat);
  arm.position.set(0, 3.25, 0.44);
  arm.rotation.x = -0.08;
  lamp.add(arm);

  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.04, 0.54),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      roughness: 0.1,
    })
  );
  ledStrip.position.set(0, 3.20, 0.62);
  lamp.add(ledStrip);

  parent.add(lamp);
}

export interface HoloRoundaboutRig {
  group: THREE.Group;
  holoRing: THREE.Mesh;
  coreCrystal: THREE.Mesh;
}

export function createHoloRoundaboutPylon(): HoloRoundaboutRig {
  const group = new THREE.Group();

  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.24,
  });
  const titanium = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.18,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.28, 24), gunmetal);
  base.position.y = 0.28;
  base.castShadow = true;
  group.add(base);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 0.16, 24), titanium);
  collar.position.y = 0.48;
  collar.castShadow = true;
  group.add(collar);

  const coreCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      metalness: 0.3,
      roughness: 0.1,
    })
  );
  coreCrystal.position.y = 1.05;
  group.add(coreCrystal);

  const holoRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.025, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.85,
    })
  );
  holoRing.position.y = 1.05;
  holoRing.rotation.x = Math.PI / 2.4;
  group.add(holoRing);

  return { group, holoRing, coreCrystal };
}

export function createHoloWaypointBeacon(): THREE.Group {
  const group = new THREE.Group();

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(1.22, 1.38, 48),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  outerRing.rotation.x = -Math.PI / 2;
  group.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.02, 48),
    new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
    })
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.005;
  group.add(innerRing);

  group.position.y = 0.048;
  return group;
}

