"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  addFuturisticStreetLight,
  createHoloRoundaboutPylon,
  createHoloWaypointBeacon,
  createTownPbrTextures,
  type TownPbrTextures,
} from "./pbrTownMaterials";

export type GameStageId =
  | "office_briefing"
  | "godown_arrive"
  | "godown_load"
  | "fuel_stop"
  | "domestic_arrive"
  | "domestic_pay"
  | "apartment_drop"
  | "hotel_arrive"
  | "hotel_gst"
  | "office_settle"
  | "godown_unload";

export type GamePaymentMode = "upi" | "cash";
export type GameB2BPaymentMode = "gst_upi" | "udhari";
export type GameCameraMode = "follow" | "overview";

export interface DriveKeyState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface GameTelemetry {
  filledDomestic: number;
  filledCommercial: number;
  emptyInTruck: number;
  deliveredCount: number;
  collectedRupees: number;
  satisfactionLabel: string;
  ledgerStatus: string;
  shiftTime: string;
  shiftPhase: "Morning" | "Midday" | "Evening";
  erpEvent: string;
  isTransit: boolean;
  activeZoneName: string;
  targetDistanceM: number;
  zoneReached: boolean;
  completedStepsCount: number;
}

interface LandingHero3DGameProps {
  stage: GameStageId;
  paymentMode: GamePaymentMode;
  b2bPaymentMode: GameB2BPaymentMode;
  autoPlay: boolean;
  freeDrive: boolean;
  cameraMode: GameCameraMode;
  resetCounter: number;
  manualActionCounter: number;
  driveKeysRef: React.MutableRefObject<DriveKeyState>;
  onStageAdvance?: () => void;
  onZoneJump?: (stage: GameStageId) => void;
  onTelemetryChange?: (telemetry: GameTelemetry) => void;
}

// Wide 22m x 22m clockwise futuristic town avenue loop
const ROAD_POINTS = [
  new THREE.Vector3(0.0, 0, 7.6),     // 0.00 Agency Office Stop
  new THREE.Vector3(-6.2, 0, 6.4),
  new THREE.Vector3(-8.4, 0, 1.2),    // ~0.20 Godown Depot Stop
  new THREE.Vector3(-7.6, 0, -4.0),
  new THREE.Vector3(-5.8, 0, -6.8),   // ~0.36 CNG Fuel Pump Stop
  new THREE.Vector3(1.0, 0, -8.0),    // ~0.54 Domestic Villa Stop
  new THREE.Vector3(6.8, 0, -5.8),    // ~0.70 Skyline Apartments Stop
  new THREE.Vector3(7.8, 0, 0.2),
  new THREE.Vector3(7.4, 0, 3.2),     // ~0.85 Spice Route Hotel Stop
  new THREE.Vector3(5.6, 0, 6.8),
];

const OFFICE_T = 0.0;
const GODOWN_T = 0.205;
const FUEL_T = 0.38;
const DOMESTIC_T = 0.54;
const APARTMENT_T = 0.695;
const HOTEL_T = 0.855;

const ZONE_CENTERS: Array<{ name: string; x: number; z: number }> = [
  { name: "Agency Office Hub", x: 0.0, z: 7.6 },
  { name: "LPG Godown Depot", x: -8.4, z: 1.2 },
  { name: "CNG Fleet Station", x: -5.8, z: -6.8 },
  { name: "Sharma Domestic Villa", x: 1.0, z: -8.0 },
  { name: "Skyline Apartments", x: 6.8, z: -5.8 },
  { name: "Spice Route Hotel B2B", x: 7.4, z: 3.2 },
];

// 6 flatbed slots: 4x 14.2kg Domestic + 2x 19kg Commercial
const TRUCK_DOM_SLOTS: Array<[number, number, number]> = [
  [-0.38, 0.67, -0.58],
  [0.38, 0.67, -0.58],
  [-0.38, 0.67, -1.06],
  [0.38, 0.67, -1.06],
];

const TRUCK_COMM_SLOTS: Array<[number, number, number]> = [
  [-0.38, 0.67, -1.56],
  [0.38, 0.67, -1.56],
];

const TRUCK_EMPTY_SLOTS: Array<[number, number, number]> = [
  ...TRUCK_DOM_SLOTS,
  ...TRUCK_COMM_SLOTS,
];

const GODOWN_DOM_SLOTS: Array<[number, number, number]> = [
  [-1.25, 0.28, -1.35],
  [-0.65, 0.28, -1.35],
  [-0.05, 0.28, -1.35],
  [0.55, 0.28, -1.35],
];

const GODOWN_COMM_SLOTS: Array<[number, number, number]> = [
  [1.15, 0.28, -1.35],
  [1.70, 0.28, -1.35],
];

function wrapT(val: number): number {
  const m = val % 1;
  return m < 0 ? m + 1 : m;
}

function shortestDeltaT(fromT: number, toT: number): number {
  let d = wrapT(toT - fromT);
  if (d > 0.5) d -= 1.0;
  return d;
}

function enableShadows(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (mat && mat.isMeshStandardMaterial) {
        mat.envMapIntensity = 1.4;
      }
    }
  });
}

// Strict Y-layering prevents road flickering / Z-fighting at all angles:
// Base top 0.00 -> Tile top 0.02 -> Turf top 0.04 -> Curb y=0.065 -> Asphalt y=0.090 -> Lane markings y=0.106
function createRoadRibbonMesh(
  curve: THREE.CatmullRomCurve3,
  roadWidth: number,
  pbr: TownPbrTextures
): THREE.Group {
  const group = new THREE.Group();
  const segments = 190;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(roadWidth * 0.5);

    positions.push(pt.x - side.x, 0.090, pt.z - side.z);
    positions.push(pt.x + side.x, 0.090, pt.z + side.z);
    uvs.push(0, t * 28, 1, t * 28);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    map: pbr.asphaltMap,
    bumpMap: pbr.asphaltBump,
    bumpScale: 0.032,
    roughness: 0.72,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Raised concrete shoulder curb (y = 0.065, completely separated below asphalt y=0.090)
  const borderGeo = new THREE.BufferGeometry();
  const bPositions: number[] = [];
  const bIndices: number[] = [];
  const borderWidth = roadWidth + 0.50;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(borderWidth * 0.5);
    bPositions.push(pt.x - side.x, 0.065, pt.z - side.z);
    bPositions.push(pt.x + side.x, 0.065, pt.z + side.z);
    if (i < segments) {
      const base = i * 2;
      bIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  borderGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPositions, 3));
  borderGeo.setIndex(bIndices);
  borderGeo.computeVertexNormals();
  const borderMesh = new THREE.Mesh(
    borderGeo,
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.35,
      roughness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  );
  borderMesh.receiveShadow = true;
  group.add(borderMesh);

  // Lane center dashes cleanly raised at y = 0.106 (zero Z-fighting)
  const dashGeo = new THREE.BoxGeometry(0.11, 0.012, 0.62);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });
  for (let i = 0; i < 52; i++) {
    const t = i / 52;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.position.set(pt.x, 0.106, pt.z);
    dash.rotation.y = Math.atan2(tan.x, tan.z);
    group.add(dash);
  }

  // Zebra crosswalks at Office & Villa
  const stripeGeo = new THREE.BoxGeometry(0.18, 0.012, 2.0);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  for (const cwT of [0.05, 0.49]) {
    const pt = curve.getPointAt(cwT);
    const tan = curve.getTangentAt(cwT).normalize();
    const yaw = Math.atan2(tan.x, tan.z);
    for (let s = -2; s <= 2; s++) {
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(pt.x + tan.x * (s * 0.34), 0.107, pt.z + tan.z * (s * 0.34));
      stripe.rotation.y = yaw + Math.PI / 2;
      group.add(stripe);
    }
  }

  return group;
}

function addStylizedTree(parent: THREE.Group, x: number, z: number, scale = 1.0) {
  const tree = new THREE.Group();
  tree.position.set(x, 0.04, z);
  tree.scale.setScalar(scale);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.85 })
  );
  trunk.position.y = 0.45;
  trunk.castShadow = true;
  tree.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
  const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 0), leafMat);
  c1.position.y = 1.25;
  c1.castShadow = true;
  tree.add(c1);

  const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.40, 0), leafMat);
  c2.position.set(0.22, 1.58, 0.1);
  c2.castShadow = true;
  tree.add(c2);

  parent.add(tree);
}

function addTrafficCone(parent: THREE.Group, x: number, z: number) {
  const cone = new THREE.Group();
  cone.position.set(x, 0.04, z);
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.04, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
  );
  base.position.y = 0.02;
  cone.add(base);

  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
  );
  body.position.y = 0.23;
  body.castShadow = true;
  cone.add(body);
  parent.add(cone);
}

function createStarMarker(): THREE.Group {
  const group = new THREE.Group();
  const starGeo = new THREE.OctahedronGeometry(0.24, 0);
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    roughness: 0.2,
    metalness: 0.4,
  });
  for (let i = -1; i <= 1; i++) {
    const s = new THREE.Mesh(starGeo, starMat);
    s.position.set(i * 0.52, i === 0 ? 0.14 : 0, 0);
    s.scale.set(1, 1.35, 0.45);
    group.add(s);
  }
  return group;
}

function createBadgeSprite(text: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 70;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Frosted obsidian glass pill
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.beginPath();
    ctx.roundRect(8, 10, 304, 50, 25);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Accent dot
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(34, 35, 7, 0, Math.PI * 2);
    ctx.fill();

    // Crisp label
    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 52, 36);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.72, 1);
  return sprite;
}

function animateLimbs(
  charRoot: THREE.Object3D | null,
  prefix: string,
  t: number,
  options: { walk?: number; raiseRight?: number; raiseBoth?: number; headNod?: number }
) {
  if (!charRoot) return;
  const armL = charRoot.getObjectByName(`${prefix}_Arm_L`);
  const armR = charRoot.getObjectByName(`${prefix}_Arm_R`);
  const legL = charRoot.getObjectByName(`${prefix}_Leg_L`);
  const legR = charRoot.getObjectByName(`${prefix}_Leg_R`);
  const head = charRoot.getObjectByName(`${prefix}_Head`);

  const walkAmp = options.walk ?? 0;
  const swing = Math.sin(t * 9) * 0.55 * walkAmp;
  const armRaiseBoth = options.raiseBoth ?? 0;
  const armRaiseR = options.raiseRight ?? 0;

  if (legL) legL.rotation.x = swing;
  if (legR) legR.rotation.x = -swing;
  if (armL) armL.rotation.x = armRaiseBoth > 0 ? -armRaiseBoth : -swing * 0.85;
  if (armR) {
    armR.rotation.x =
      armRaiseBoth > 0
        ? -armRaiseBoth
        : armRaiseR > 0
          ? -armRaiseR
          : swing * 0.85;
  }
  if (head) head.rotation.x = (options.headNod ?? 0) * Math.sin(t * 6);
}

function getStageTargetInfo(s: GameStageId): { targetT: number; holdSec: number; waypoint: THREE.Vector3 } {
  switch (s) {
    case "office_briefing":
      return { targetT: OFFICE_T, holdSec: 3.4, waypoint: new THREE.Vector3(0.0, 0.115, 7.6) };
    case "godown_arrive":
      return { targetT: GODOWN_T, holdSec: 2.6, waypoint: new THREE.Vector3(-8.4, 0.115, 1.2) };
    case "godown_load":
      return { targetT: GODOWN_T, holdSec: 4.2, waypoint: new THREE.Vector3(-8.4, 0.115, 1.2) };
    case "fuel_stop":
      return { targetT: FUEL_T, holdSec: 3.5, waypoint: new THREE.Vector3(-5.8, 0.115, -6.8) };
    case "domestic_arrive":
      return { targetT: DOMESTIC_T, holdSec: 2.8, waypoint: new THREE.Vector3(1.0, 0.115, -8.0) };
    case "domestic_pay":
      return { targetT: DOMESTIC_T, holdSec: 3.6, waypoint: new THREE.Vector3(1.0, 0.115, -8.0) };
    case "apartment_drop":
      return { targetT: APARTMENT_T, holdSec: 3.6, waypoint: new THREE.Vector3(6.8, 0.115, -5.8) };
    case "hotel_arrive":
      return { targetT: HOTEL_T, holdSec: 2.8, waypoint: new THREE.Vector3(7.4, 0.115, 3.2) };
    case "hotel_gst":
      return { targetT: HOTEL_T, holdSec: 3.6, waypoint: new THREE.Vector3(7.4, 0.115, 3.2) };
    case "office_settle":
      return { targetT: OFFICE_T, holdSec: 4.0, waypoint: new THREE.Vector3(0.0, 0.115, 7.6) };
    case "godown_unload":
      return { targetT: GODOWN_T, holdSec: 4.2, waypoint: new THREE.Vector3(-8.4, 0.115, 1.2) };
  }
}

export function LandingHero3DGame({
  stage,
  paymentMode,
  b2bPaymentMode,
  autoPlay,
  freeDrive,
  cameraMode,
  resetCounter,
  manualActionCounter,
  driveKeysRef,
  onStageAdvance,
  onZoneJump,
  onTelemetryChange,
}: LandingHero3DGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [hoveredZoneLabel, setHoveredZoneLabel] = useState<string | null>(null);

  const stageRef = useRef<GameStageId>(stage);
  const paymentRef = useRef<GamePaymentMode>(paymentMode);
  const b2bPaymentRef = useRef<GameB2BPaymentMode>(b2bPaymentMode);
  const autoPlayRef = useRef<boolean>(autoPlay);
  const freeDriveRef = useRef<boolean>(freeDrive);
  const cameraModeRef = useRef<GameCameraMode>(cameraMode);
  const advanceCbRef = useRef(onStageAdvance);
  const zoneJumpCbRef = useRef(onZoneJump);
  const telemetryCbRef = useRef(onTelemetryChange);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    paymentRef.current = paymentMode;
  }, [paymentMode]);

  useEffect(() => {
    b2bPaymentRef.current = b2bPaymentMode;
  }, [b2bPaymentMode]);

  useEffect(() => {
    autoPlayRef.current = autoPlay;
  }, [autoPlay]);

  useEffect(() => {
    freeDriveRef.current = freeDrive;
  }, [freeDrive]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    advanceCbRef.current = onStageAdvance;
    zoneJumpCbRef.current = onZoneJump;
    telemetryCbRef.current = onTelemetryChange;
  }, [onStageAdvance, onZoneJump, onTelemetryChange]);

  const resetTriggerRef = useRef(0);
  useEffect(() => {
    resetTriggerRef.current = resetCounter;
  }, [resetCounter]);

  const manualActionRef = useRef(0);
  useEffect(() => {
    manualActionRef.current = manualActionCounter;
  }, [manualActionCounter]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      queueMicrotask(() => setLoadState("error"));
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const pbrTextures = createTownPbrTextures();

    const syncThemeBackground = () => {
      const isDark = document.documentElement.classList.contains("dark");
      scene.background = new THREE.Color(isDark ? 0x0b1326 : 0xeff5ff);
      scene.fog = new THREE.Fog(isDark ? 0x0b1326 : 0xeff5ff, 34, 72);
    };
    syncThemeBackground();

    const themeObserver = new MutationObserver(syncThemeBackground);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 640) / (container.clientHeight || 420),
      0.1,
      140
    );
    camera.position.set(4.5, 3.8, 2.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4.2;
    controls.maxDistance = 40;
    controls.maxPolarAngle = Math.PI * 0.45;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.enablePan = false;
    controls.target.set(0.2, 1.2, 8.6);

    let userInteracting = false;
    let cameraHoldUntilMs = 0;
    const onControlStart = () => {
      userInteracting = true;
    };
    const onControlEnd = () => {
      userInteracting = false;
      cameraHoldUntilMs = performance.now() + 3000;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 1.42);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.95);
    sun.position.set(16, 26, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    fillLight.position.set(-14, 10, -14);
    scene.add(fillLight);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Cleanly separated vertical terrain layers (ZERO Z-fighting!)
    const baseSlab = new THREE.Mesh(
      new THREE.CylinderGeometry(19.0, 19.5, 0.70, 72),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.38 })
    );
    baseSlab.position.y = -0.35; // top = 0.00
    baseSlab.receiveShadow = true;
    worldGroup.add(baseSlab);

    const tileApron = new THREE.Mesh(
      new THREE.CylinderGeometry(18.6, 18.6, 0.02, 72),
      new THREE.MeshStandardMaterial({
        map: pbrTextures.tileMap,
        bumpMap: pbrTextures.tileBump,
        bumpScale: 0.025,
        roughness: 0.68,
        metalness: 0.12,
      })
    );
    tileApron.position.y = 0.01; // top = 0.02
    tileApron.receiveShadow = true;
    worldGroup.add(tileApron);

    const parkLawn = new THREE.Mesh(
      new THREE.CylinderGeometry(17.2, 17.2, 0.02, 72),
      new THREE.MeshStandardMaterial({
        map: pbrTextures.turfMap,
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    parkLawn.position.y = 0.03; // top = 0.04
    parkLawn.receiveShadow = true;
    worldGroup.add(parkLawn);

    // Central Smart Plaza with Rotating Holo-Pylon Monument
    const plazaRim = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 3.0, 0.14, 40),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.25 })
    );
    plazaRim.position.y = 0.09;
    plazaRim.receiveShadow = true;
    worldGroup.add(plazaRim);

    const plazaDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.4, 0.16, 40),
      new THREE.MeshStandardMaterial({
        map: pbrTextures.tileMap,
        bumpMap: pbrTextures.tileBump,
        bumpScale: 0.02,
        roughness: 0.55,
        metalness: 0.2,
      })
    );
    plazaDeck.position.y = 0.10;
    plazaDeck.receiveShadow = true;
    worldGroup.add(plazaDeck);

    const holoPylon = createHoloRoundaboutPylon();
    worldGroup.add(holoPylon.group);

    // Closed road loop + crosswalks with strictly separated Y layers
    const curve = new THREE.CatmullRomCurve3(ROAD_POINTS, true, "catmullrom", 0.45);
    worldGroup.add(createRoadRibbonMesh(curve, 2.6, pbrTextures));

    // Futuristic LED Streetlights along inner/outer safe perimeter
    addFuturisticStreetLight(worldGroup, -5.8, 4.2, -6.2, 6.4);
    addFuturisticStreetLight(worldGroup, -5.8, -3.8, -7.6, -4.0);
    addFuturisticStreetLight(worldGroup, 4.6, -5.4, 6.8, -5.8);
    addFuturisticStreetLight(worldGroup, 5.2, 4.4, 7.4, 3.2);

    // Traffic safety cones around Godown & Fuel bays
    addTrafficCone(worldGroup, -10.2, -1.6);
    addTrafficCone(worldGroup, -10.2, 2.8);
    addTrafficCone(worldGroup, -7.8, -5.8);

    // Outer perimeter trees ONLY (zero sightline obstruction)
    addStylizedTree(worldGroup, -15.6, -2.5, 1.08);
    addStylizedTree(worldGroup, -14.8, 7.2, 0.98);
    addStylizedTree(worldGroup, -7.2, 13.8, 1.04);
    addStylizedTree(worldGroup, 7.8, 13.2, 0.98);
    addStylizedTree(worldGroup, 14.8, -9.2, 1.08);
    addStylizedTree(worldGroup, -3.5, -14.8, 1.0);

    // Station Badges across all 6 stops
    const godownLabel = createBadgeSprite("1. GODOWN DEPOT", "#3b82f6");
    godownLabel.position.set(-12.2, 4.35, 0.2);
    godownLabel.userData = { zoneStage: "godown_load" as GameStageId, zoneTitle: "Godown Depot" };
    worldGroup.add(godownLabel);

    const fuelLabel = createBadgeSprite("2. CNG FUEL PUMP", "#10b981");
    fuelLabel.position.set(-9.4, 4.15, -8.8);
    fuelLabel.userData = { zoneStage: "fuel_stop" as GameStageId, zoneTitle: "CNG Fuel Pump" };
    worldGroup.add(fuelLabel);

    const domesticLabel = createBadgeSprite("3. DOMESTIC VILLA", "#0ea5e9");
    domesticLabel.position.set(1.2, 4.15, -11.8);
    domesticLabel.userData = { zoneStage: "domestic_pay" as GameStageId, zoneTitle: "Sharma Villa" };
    worldGroup.add(domesticLabel);

    const aptLabel = createBadgeSprite("4. APARTMENTS (3x)", "#6366f1");
    aptLabel.position.set(11.4, 6.05, -6.2);
    aptLabel.userData = { zoneStage: "apartment_drop" as GameStageId, zoneTitle: "Skyline Apartments" };
    worldGroup.add(aptLabel);

    const hotelLabel = createBadgeSprite("5. HOTEL B2B (19kg)", "#f59e0b");
    hotelLabel.position.set(11.4, 4.35, 2.2);
    hotelLabel.userData = { zoneStage: "hotel_gst" as GameStageId, zoneTitle: "Spice Route Hotel" };
    worldGroup.add(hotelLabel);

    const officeLabel = createBadgeSprite("6. AGENCY OFFICE", "#38bdf8");
    officeLabel.position.set(0.0, 4.25, 11.4);
    officeLabel.userData = { zoneStage: "office_settle" as GameStageId, zoneTitle: "Agency Office" };
    worldGroup.add(officeLabel);

    const clickableZones: THREE.Object3D[] = [
      godownLabel,
      fuelLabel,
      domesticLabel,
      aptLabel,
      hotelLabel,
      officeLabel,
    ];

    const satisfactionStars = createStarMarker();
    satisfactionStars.position.set(8.8, 2.45, 2.0);
    satisfactionStars.visible = false;
    worldGroup.add(satisfactionStars);

    const waypointRing = createHoloWaypointBeacon();
    worldGroup.add(waypointRing);

    // Tall translucent target beacon + floating direction pointer for Free Drive 11-step missions
    const beaconBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.05, 3.6, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beaconBeam.position.y = 1.8;
    beaconBeam.visible = false;
    waypointRing.add(beaconBeam);

    const guideArrow = new THREE.Group();
    const arrowCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.56, 12),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    );
    arrowCone.rotation.x = Math.PI / 2;
    guideArrow.add(arrowCone);
    guideArrow.visible = false;
    worldGroup.add(guideArrow);

    let truckRoot: THREE.Object3D | null = null;
    let truckWheels: THREE.Object3D[] = [];
    let godownShutter: THREE.Object3D | null = null;
    let deliveryBoy: THREE.Object3D | null = null;
    let managerChar: THREE.Object3D | null = null;
    let customerChar: THREE.Object3D | null = null;
    let aptResidentChar: THREE.Object3D | null = null;
    let hotelChefChar: THREE.Object3D | null = null;
    let cashProp: THREE.Object3D | null = null;
    let upiProp: THREE.Object3D | null = null;
    let gstProp: THREE.Object3D | null = null;

    const truckDomCyls: THREE.Object3D[] = [];
    const truckCommCyls: THREE.Object3D[] = [];
    const truckEmptyCyls: THREE.Object3D[] = [];
    const dockDomCyls: THREE.Object3D[] = [];
    const dockCommCyls: THREE.Object3D[] = [];
    const dockEmptyCyls: THREE.Object3D[] = [];

    let domPorchEmpty: THREE.Object3D | null = null;
    let domPorchFilled: THREE.Object3D | null = null;
    let aptPorchFilled: THREE.Object3D | null = null;
    let hotelPorchEmpty: THREE.Object3D | null = null;
    let hotelPorchFilled: THREE.Object3D | null = null;
    let carriedBlue: THREE.Object3D | null = null;
    let carriedComm: THREE.Object3D | null = null;
    let carriedEmpty: THREE.Object3D | null = null;
    let headlightMat: THREE.MeshBasicMaterial | null = null;
    let headlightBeamMat: THREE.MeshBasicMaterial | null = null;
    let taillightMat: THREE.MeshBasicMaterial | null = null;
    let truckChassisPitch = 0;
    let truckChassisRoll = 0;
    const popScaleProgress = new WeakMap<THREE.Object3D, number>();
    const prevVisibleState = new WeakMap<THREE.Object3D, boolean>();

    const loader = new GLTFLoader();

    Promise.all([
      loader.loadAsync("/models/bolero-pickup.glb"),
      loader.loadAsync("/models/char-delivery-boy.glb"),
      loader.loadAsync("/models/char-manager.glb"),
      loader.loadAsync("/models/char-customer.glb"),
      loader.loadAsync("/models/char-hotel-chef.glb"),
      loader.loadAsync("/models/cyl-filled.glb"),
      loader.loadAsync("/models/cyl-commercial-19kg.glb"),
      loader.loadAsync("/models/cyl-empty.glb"),
      loader.loadAsync("/models/bldg-godown.glb"),
      loader.loadAsync("/models/bldg-fuel.glb"),
      loader.loadAsync("/models/bldg-house.glb"),
      loader.loadAsync("/models/bldg-apartments.glb"),
      loader.loadAsync("/models/bldg-hotel.glb"),
      loader.loadAsync("/models/bldg-office.glb"),
      loader.loadAsync("/models/prop-cash.glb"),
      loader.loadAsync("/models/prop-upi.glb"),
      loader.loadAsync("/models/prop-gst.glb"),
      loader.loadAsync("/models/prop-scooter.glb"),
      loader.loadAsync("/models/prop-plant-truck.glb"),
    ])
      .then(([
        truckGltf,
        dbGltf,
        mgrGltf,
        custGltf,
        chefGltf,
        cylFillGltf,
        cylCommGltf,
        cylEmptyGltf,
        gdGltf,
        fuelGltf,
        houseGltf,
        aptGltf,
        hotelGltf,
        officeGltf,
        cashGltf,
        upiGltf,
        gstGltf,
        scooterGltf,
        plantTruckGltf,
      ]) => {
        if (disposed) return;

        // 1. Place 6 Futuristic Architectural Zones (tagged for click-to-dispatch)
        const godown = gdGltf.scene;
        godown.position.set(-12.2, 0.02, 0.2);
        godown.rotation.y = Math.PI / 2;
        godown.userData = { zoneStage: "godown_load" as GameStageId, zoneTitle: "Godown Depot" };
        enableShadows(godown);
        worldGroup.add(godown);
        godownShutter = godown.getObjectByName("Godown_Shutter") ?? null;

        // Parked Plant Refill Truck adjacent to Godown bay
        const plantTruck = plantTruckGltf.scene;
        plantTruck.position.set(-12.4, 0.02, 5.2);
        plantTruck.rotation.y = Math.PI / 2;
        plantTruck.scale.setScalar(0.86);
        enableShadows(plantTruck);
        worldGroup.add(plantTruck);

        // CNG Fuel Station
        const fuelStation = fuelGltf.scene;
        fuelStation.position.set(-9.4, 0.02, -8.8);
        fuelStation.rotation.y = Math.atan2(3.6, 2.0);
        fuelStation.userData = { zoneStage: "fuel_stop" as GameStageId, zoneTitle: "CNG Fuel Pump" };
        enableShadows(fuelStation);
        worldGroup.add(fuelStation);

        // Domestic Villa
        const house = houseGltf.scene;
        house.position.set(1.2, 0.02, -11.8);
        house.rotation.y = 0;
        house.userData = { zoneStage: "domestic_pay" as GameStageId, zoneTitle: "Sharma Villa" };
        enableShadows(house);
        worldGroup.add(house);

        // Apartments Tower
        const apartments = aptGltf.scene;
        apartments.position.set(11.4, 0.02, -6.2);
        apartments.rotation.y = -Math.PI * 0.42;
        apartments.userData = { zoneStage: "apartment_drop" as GameStageId, zoneTitle: "Skyline Apartments" };
        enableShadows(apartments);
        worldGroup.add(apartments);

        // Commercial Hotel
        const hotel = hotelGltf.scene;
        hotel.position.set(11.4, 0.02, 2.0);
        hotel.rotation.y = -Math.PI / 2;
        hotel.userData = { zoneStage: "hotel_gst" as GameStageId, zoneTitle: "Spice Route Hotel" };
        enableShadows(hotel);
        worldGroup.add(hotel);

        // Agency Office
        const office = officeGltf.scene;
        office.position.set(0.0, 0.02, 11.4);
        office.rotation.y = Math.PI;
        office.userData = { zoneStage: "office_settle" as GameStageId, zoneTitle: "Agency Office" };
        enableShadows(office);
        worldGroup.add(office);

        clickableZones.push(godown, fuelStation, house, apartments, hotel, office);

        // Parked Street Scooter by Domestic Villa
        const scooter = scooterGltf.scene;
        scooter.position.set(4.2, 0.02, -10.3);
        scooter.rotation.y = Math.PI * 0.16;
        enableShadows(scooter);
        worldGroup.add(scooter);

        // 2. Modern LPG Delivery Truck Setup + Dynamic Headlights/Taillights
        truckRoot = truckGltf.scene;
        truckRoot.scale.setScalar(0.84);
        truckRoot.rotation.order = "YXZ";
        enableShadows(truckRoot);
        worldGroup.add(truckRoot);

        headlightMat = new THREE.MeshBasicMaterial({
          color: 0xfef3c7,
          transparent: true,
          opacity: 0.45,
        });
        headlightBeamMat = new THREE.MeshBasicMaterial({
          color: 0xfde68a,
          transparent: true,
          opacity: 0.06,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        taillightMat = new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.4,
        });

        for (const sideX of [-0.54, 0.54]) {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.06), headlightMat);
          hl.position.set(sideX, 0.62, 1.98);
          truckRoot.add(hl);

          const beam = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 16, 1, true), headlightBeamMat);
          beam.rotation.x = -Math.PI / 2 + 0.08;
          beam.position.set(sideX, 0.48, 3.25);
          truckRoot.add(beam);

          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.05), taillightMat);
          tl.position.set(sideX, 0.56, -2.02);
          truckRoot.add(tl);
        }

        truckWheels = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]
          .map((n) => truckRoot?.getObjectByName(n))
          .filter((x): x is THREE.Object3D => Boolean(x));
        // Apply steering yaw (Y) before axle spin (X) so front wheels never wobble when turning
        truckWheels.forEach((w) => {
          w.rotation.order = "YXZ";
        });

        TRUCK_DOM_SLOTS.forEach(([x, y, z]) => {
          const fc = cylFillGltf.scene.clone(true);
          fc.position.set(x, y, z);
          fc.visible = false;
          enableShadows(fc);
          truckRoot!.add(fc);
          truckDomCyls.push(fc);
        });

        TRUCK_COMM_SLOTS.forEach(([x, y, z]) => {
          const cc = cylCommGltf.scene.clone(true);
          cc.position.set(x, y, z);
          cc.visible = false;
          enableShadows(cc);
          truckRoot!.add(cc);
          truckCommCyls.push(cc);
        });

        TRUCK_EMPTY_SLOTS.forEach(([x, y, z]) => {
          const ec = cylEmptyGltf.scene.clone(true);
          ec.position.set(x, y, z);
          ec.visible = false;
          enableShadows(ec);
          truckRoot!.add(ec);
          truckEmptyCyls.push(ec);
        });

        GODOWN_DOM_SLOTS.forEach(([x, y, z]) => {
          const fc = cylFillGltf.scene.clone(true);
          fc.position.set(x, y, z);
          enableShadows(fc);
          godown.add(fc);
          dockDomCyls.push(fc);

          const ec = cylEmptyGltf.scene.clone(true);
          ec.position.set(x, y, z + 0.65);
          ec.visible = false;
          enableShadows(ec);
          godown.add(ec);
          dockEmptyCyls.push(ec);
        });

        GODOWN_COMM_SLOTS.forEach(([x, y, z]) => {
          const cc = cylCommGltf.scene.clone(true);
          cc.position.set(x, y, z);
          enableShadows(cc);
          godown.add(cc);
          dockCommCyls.push(cc);

          const ec = cylEmptyGltf.scene.clone(true);
          ec.position.set(x, y, z + 0.65);
          ec.visible = false;
          enableShadows(ec);
          godown.add(ec);
          dockEmptyCyls.push(ec);
        });

        // Customer Drop Swap Cylinders
        domPorchEmpty = cylEmptyGltf.scene.clone(true);
        domPorchEmpty.position.set(0.2, 0.26, -9.6);
        enableShadows(domPorchEmpty);
        worldGroup.add(domPorchEmpty);

        domPorchFilled = cylFillGltf.scene.clone(true);
        domPorchFilled.position.set(0.2, 0.26, -9.6);
        domPorchFilled.visible = false;
        enableShadows(domPorchFilled);
        worldGroup.add(domPorchFilled);

        aptPorchFilled = cylFillGltf.scene.clone(true);
        aptPorchFilled.position.set(9.1, 0.28, -5.8);
        aptPorchFilled.visible = false;
        enableShadows(aptPorchFilled);
        worldGroup.add(aptPorchFilled);

        hotelPorchEmpty = cylEmptyGltf.scene.clone(true);
        hotelPorchEmpty.position.set(9.4, 0.28, 0.6);
        enableShadows(hotelPorchEmpty);
        worldGroup.add(hotelPorchEmpty);

        hotelPorchFilled = cylCommGltf.scene.clone(true);
        hotelPorchFilled.position.set(9.4, 0.28, 0.6);
        hotelPorchFilled.visible = false;
        enableShadows(hotelPorchFilled);
        worldGroup.add(hotelPorchFilled);

        // 3. Articulated Characters
        deliveryBoy = dbGltf.scene;
        deliveryBoy.scale.setScalar(0.95);
        enableShadows(deliveryBoy);
        worldGroup.add(deliveryBoy);

        carriedBlue = cylFillGltf.scene.clone(true);
        carriedBlue.position.set(0, 0.85, 0.46);
        carriedBlue.visible = false;
        enableShadows(carriedBlue);
        deliveryBoy.add(carriedBlue);

        carriedComm = cylCommGltf.scene.clone(true);
        carriedComm.position.set(0, 0.85, 0.46);
        carriedComm.visible = false;
        enableShadows(carriedComm);
        deliveryBoy.add(carriedComm);

        carriedEmpty = cylEmptyGltf.scene.clone(true);
        carriedEmpty.position.set(0, 0.85, 0.46);
        carriedEmpty.visible = false;
        enableShadows(carriedEmpty);
        deliveryBoy.add(carriedEmpty);

        managerChar = mgrGltf.scene;
        managerChar.scale.setScalar(0.96);
        managerChar.position.set(0.35, 0.26, 9.6);
        managerChar.rotation.y = Math.PI;
        enableShadows(managerChar);
        worldGroup.add(managerChar);

        customerChar = custGltf.scene;
        customerChar.scale.setScalar(0.95);
        customerChar.position.set(1.05, 0.26, -9.6);
        customerChar.rotation.y = 0;
        enableShadows(customerChar);
        worldGroup.add(customerChar);

        aptResidentChar = custGltf.scene.clone(true);
        aptResidentChar.scale.setScalar(0.95);
        aptResidentChar.position.set(9.2, 0.28, -4.9);
        aptResidentChar.rotation.y = -Math.PI * 0.42;
        enableShadows(aptResidentChar);
        worldGroup.add(aptResidentChar);

        hotelChefChar = chefGltf.scene;
        hotelChefChar.scale.setScalar(0.96);
        hotelChefChar.position.set(9.4, 0.28, 1.45);
        hotelChefChar.rotation.y = -Math.PI / 2;
        enableShadows(hotelChefChar);
        worldGroup.add(hotelChefChar);

        // 4. Floating Interactive Props
        cashProp = cashGltf.scene;
        cashProp.scale.setScalar(1.38);
        cashProp.visible = false;
        worldGroup.add(cashProp);

        upiProp = upiGltf.scene;
        upiProp.scale.setScalar(1.48);
        upiProp.visible = false;
        worldGroup.add(upiProp);

        gstProp = gstGltf.scene;
        gstProp.scale.setScalar(1.45);
        gstProp.visible = false;
        worldGroup.add(gstProp);

        setLoadState("ready");
      })
      .catch((err) => {
        console.error("3D Delivery Game asset load failed:", err);
        if (!disposed) setLoadState("error");
      });

    // Simulation + Free-Drive 11-Step Mission state
    const WHEEL_WORLD_RADIUS = 0.34 * 0.84;
    let truckT = OFFICE_T;
    let freeX = 0.0;
    let freeZ = 7.6;
    let freeYaw = -Math.PI / 2;
    let freeSpeed = 0;
    const prevTruckPos = new THREE.Vector3(0.0, 0, 7.6);

    let stageClock = 0;
    let prevStage: GameStageId = stageRef.current;
    let prevFreeDrive = freeDriveRef.current;
    let lastResetSeen = resetTriggerRef.current;
    let lastManualActionSeen = manualActionRef.current;
    let prevCameraMode = cameraModeRef.current;
    let wheelAngle = 0;
    let lastTelemetryKey = "";
    let currentDayProgress = 0;
    let hoveredZoneName: string | null = null;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownClient = { x: 0, y: 0 };

    const findZoneUserData = (
      obj: THREE.Object3D | null
    ): { zoneStage: GameStageId; zoneTitle: string } | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur.userData?.zoneStage) {
          return {
            zoneStage: cur.userData.zoneStage as GameStageId,
            zoneTitle: String(cur.userData.zoneTitle || "Station"),
          };
        }
        cur = cur.parent;
      }
      return null;
    };

    const getPointerHitZone = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableZones, true);
      for (const h of hits) {
        const meta = findZoneUserData(h.object);
        if (meta) return meta;
      }
      return null;
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      pointerDownClient = { x: e.clientX, y: e.clientY };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (userInteracting) {
        if (hoveredZoneName !== null) {
          hoveredZoneName = null;
          setHoveredZoneLabel(null);
        }
        return;
      }
      const hit = getPointerHitZone(e.clientX, e.clientY);
      const nextLabel = hit ? hit.zoneTitle : null;
      if (nextLabel !== hoveredZoneName) {
        hoveredZoneName = nextLabel;
        setHoveredZoneLabel(nextLabel);
      }
    };

    const onCanvasPointerLeave = () => {
      if (hoveredZoneName !== null) {
        hoveredZoneName = null;
        setHoveredZoneLabel(null);
      }
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(
        e.clientX - pointerDownClient.x,
        e.clientY - pointerDownClient.y
      );
      if (moveDist > 6) return;
      const hit = getPointerHitZone(e.clientX, e.clientY);
      if (hit) {
        cameraHoldUntilMs = 0;
        zoneJumpCbRef.current?.(hit.zoneStage);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onCanvasPointerDown);
    renderer.domElement.addEventListener("pointermove", onCanvasPointerMove);
    renderer.domElement.addEventListener("pointerleave", onCanvasPointerLeave);
    renderer.domElement.addEventListener("pointerup", onCanvasPointerUp);

    // Per-stage hand-control progress inside Free Drive
    let freeZoneReached = true;
    let freeZoneClock = 0;
    let freeSkipCooldown = 0;
    let manualAdvanceRequested = false;

    const STAGE_ORDER: GameStageId[] = [
      "office_briefing",
      "godown_arrive",
      "godown_load",
      "fuel_stop",
      "domestic_arrive",
      "domestic_pay",
      "apartment_drop",
      "hotel_arrive",
      "hotel_gst",
      "office_settle",
      "godown_unload",
    ];

    const isActionStage = (s: GameStageId) =>
      s === "office_briefing" ||
      s === "godown_load" ||
      s === "domestic_pay" ||
      s === "hotel_gst";

    const desiredTarget = new THREE.Vector3(0.2, 1.2, 8.6);
    const desiredCamPos = new THREE.Vector3(4.5, 3.8, 2.4);

    const startTimeMs = performance.now();
    let prevTimeMs = startTimeMs;

    const emitTelemetry = (next: GameTelemetry) => {
      const k = `${next.filledDomestic}|${next.filledCommercial}|${next.emptyInTruck}|${next.deliveredCount}|${next.collectedRupees}|${next.satisfactionLabel}|${next.ledgerStatus}|${next.shiftTime}|${next.shiftPhase}|${next.erpEvent}|${next.isTransit}|${next.activeZoneName}|${next.targetDistanceM}|${next.zoneReached}|${next.completedStepsCount}`;
      if (k !== lastTelemetryKey) {
        lastTelemetryKey = k;
        telemetryCbRef.current?.(next);
      }
    };

    const applySpringPop = (obj: THREE.Object3D | null, visible: boolean, dt: number) => {
      if (!obj) return;
      const wasVisible = prevVisibleState.get(obj) ?? false;
      prevVisibleState.set(obj, visible);
      obj.visible = visible;
      if (!visible) {
        popScaleProgress.delete(obj);
        return;
      }
      if (!wasVisible) {
        popScaleProgress.set(obj, 0.01);
        obj.scale.setScalar(0.18);
        return;
      }
      const p = popScaleProgress.get(obj);
      if (p !== undefined && p < 1) {
        const nextP = Math.min(1, p + dt * 4.4);
        popScaleProgress.set(obj, nextP);
        // Overshoot spring curve (0.18 -> 1.12 -> 1.0)
        const s =
          nextP < 0.65
            ? THREE.MathUtils.lerp(0.18, 1.12, nextP / 0.65)
            : THREE.MathUtils.lerp(1.12, 1.0, (nextP - 0.65) / 0.35);
        obj.scale.setScalar(s);
      } else if (Math.abs(obj.scale.x - 1) > 0.01) {
        obj.scale.setScalar(1);
      }
    };

    const lightMorningBg = new THREE.Color(0xeef5ff);
    const lightMiddayBg = new THREE.Color(0xf3f7ff);
    const lightDuskBg = new THREE.Color(0xfff1e6);
    const darkMorningBg = new THREE.Color(0x0b1326);
    const darkMiddayBg = new THREE.Color(0x0d172e);
    const darkDuskBg = new THREE.Color(0x13162b);
    const sunMorningCol = new THREE.Color(0xfff2d6);
    const sunMiddayCol = new THREE.Color(0xfffdf5);
    const sunDuskCol = new THREE.Color(0xffb878);
    const tmpColor = new THREE.Color();

    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      const nowMs = performance.now();
      const dt = Math.min((nowMs - prevTimeMs) / 1000, 0.05);
      prevTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;
      const activeStage = stageRef.current;

      if (resetTriggerRef.current !== lastResetSeen) {
        lastResetSeen = resetTriggerRef.current;
        cameraHoldUntilMs = 0;
      }

      if (manualActionRef.current !== lastManualActionSeen) {
        lastManualActionSeen = manualActionRef.current;
        manualAdvanceRequested = true;
      }

      if (cameraModeRef.current !== prevCameraMode) {
        prevCameraMode = cameraModeRef.current;
        cameraHoldUntilMs = 0;
      }

      if (freeDriveRef.current !== prevFreeDrive) {
        prevFreeDrive = freeDriveRef.current;
        cameraHoldUntilMs = 0;
        const p = curve.getPointAt(truckT);
        const tan = curve.getTangentAt(truckT);
        freeX = p.x;
        freeZ = p.z;
        freeYaw = Math.atan2(tan.x, tan.z);
        freeSpeed = 0;
        prevTruckPos.set(freeX, 0, freeZ);
        freeZoneReached = isActionStage(activeStage);
        freeZoneClock = 0;
        freeSkipCooldown = 0.6;
      }

      if (activeStage !== prevStage) {
        const prevIdx = STAGE_ORDER.indexOf(prevStage);
        const nextIdx = STAGE_ORDER.indexOf(activeStage);
        prevStage = activeStage;
        stageClock = 0;
        cameraHoldUntilMs = 0;
        freeZoneClock = 0;
        freeSkipCooldown = 0.7;

        const { targetT } = getStageTargetInfo(activeStage);
        // When stepping manually in Free Drive via bottom pill bar (>1 jump or replay to step 1), place truck at route origin of that step
        if (freeDriveRef.current && (nextIdx === 0 || Math.abs(nextIdx - prevIdx) > 1)) {
          const jumpT = nextIdx === 0 ? OFFICE_T : targetT;
          const p = curve.getPointAt(jumpT);
          const tan = curve.getTangentAt(jumpT);
          freeX = p.x;
          freeZ = p.z;
          freeYaw = Math.atan2(tan.x, tan.z);
          freeSpeed = 0;
          prevTruckPos.set(freeX, 0, freeZ);
          freeZoneReached = true;
        } else {
          freeZoneReached = isActionStage(activeStage);
        }
      } else {
        stageClock += dt;
      }

      if (freeSkipCooldown > 0) freeSkipCooldown = Math.max(0, freeSkipCooldown - dt);

      const { targetT, holdSec, waypoint } = getStageTargetInfo(activeStage);

      waypointRing.position.copy(waypoint);
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.08;
      waypointRing.scale.set(pulse, 1, pulse);
      beaconBeam.visible = freeDriveRef.current;

      holoPylon.coreCrystal.rotation.y = elapsed * 1.1;
      holoPylon.coreCrystal.position.y = 1.05 + Math.sin(elapsed * 2.4) * 0.07;
      holoPylon.holoRing.rotation.z = elapsed * 0.8;

      let truckPt = new THREE.Vector3();
      let truckTan = new THREE.Vector3(0, 0, 1);
      let truckYaw = 0;
      let isDriving = false;

      if (freeDriveRef.current) {
        const keys = driveKeysRef.current;
        const accel = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
        const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);

        if (accel !== 0) {
          freeSpeed = THREE.MathUtils.clamp(freeSpeed + accel * 14 * dt, -6.0, 9.5);
        } else {
          freeSpeed *= Math.pow(0.08, dt);
          if (Math.abs(freeSpeed) < 0.05) freeSpeed = 0;
        }

        if (Math.abs(freeSpeed) > 0.15 && steer !== 0) {
          const dirSign = freeSpeed >= 0 ? 1 : -1;
          freeYaw += steer * dirSign * 2.2 * dt;
        }

        freeX += Math.sin(freeYaw) * freeSpeed * dt;
        freeZ += Math.cos(freeYaw) * freeSpeed * dt;

        // Keep inside circular town boundary
        const radial = Math.hypot(freeX, freeZ);
        if (radial > 15.8) {
          freeX *= 15.8 / radial;
          freeZ *= 15.8 / radial;
        }

        truckPt.set(freeX, 0, freeZ);
        truckTan.set(Math.sin(freeYaw), 0, Math.cos(freeYaw)).normalize();
        truckYaw = freeYaw;
        isDriving = Math.abs(freeSpeed) > 0.25;

        // Seamless 1:1 ground-matched tyre rotation + steering angle
        const fl = truckWheels[0];
        const fr = truckWheels[1];
        if (fl) fl.rotation.y = THREE.MathUtils.lerp(fl.rotation.y, steer * 0.42, dt * 10);
        if (fr) fr.rotation.y = THREE.MathUtils.lerp(fr.rotation.y, steer * 0.42, dt * 10);
      } else {
        const fl = truckWheels[0];
        const fr = truckWheels[1];
        if (fl) fl.rotation.y = THREE.MathUtils.lerp(fl.rotation.y, 0, dt * 10);
        if (fr) fr.rotation.y = THREE.MathUtils.lerp(fr.rotation.y, 0, dt * 10);

        const deltaT = shortestDeltaT(truckT, targetT);
        if (Math.abs(deltaT) > 0.004) {
          const speedT = 0.165;
          const dir = deltaT > 0 ? 1 : -1;
          const step = Math.min(Math.abs(deltaT), speedT * dt) * dir;
          truckT = wrapT(truckT + step);
          isDriving = Math.abs(step) > 0.0005;
        }

        if (autoPlayRef.current && !isDriving && stageClock >= holdSec) {
          stageClock = 0;
          advanceCbRef.current?.();
        }

        truckPt = curve.getPointAt(truckT);
        truckTan = curve.getTangentAt(truckT).normalize();
        truckYaw = Math.atan2(truckTan.x, truckTan.z);
      }

      // Compute exact signed forward travel distance -> seamless zero-slip wheel spin in ALL modes
      const signedMoveDist = truckPt.clone().sub(prevTruckPos).dot(truckTan);
      if (Math.abs(signedMoveDist) < 2.5) {
        wheelAngle += signedMoveDist / WHEEL_WORLD_RADIUS;
      }
      prevTruckPos.copy(truckPt);

      const truckSide = new THREE.Vector3(-truckTan.z, 0, truckTan.x).normalize();

      if (truckRoot) {
        // Keep tyres strictly planted on asphalt y = 0.09 + realistic suspension pitch & roll
        const targetPitch = freeDriveRef.current
          ? (driveKeysRef.current.up ? -0.025 : driveKeysRef.current.down ? 0.032 : 0)
          : isDriving
            ? -0.016
            : 0;
        const targetRoll = freeDriveRef.current
          ? ((driveKeysRef.current.left ? 1 : 0) - (driveKeysRef.current.right ? 1 : 0)) *
            (Math.abs(freeSpeed) > 1 ? 0.032 : 0)
          : 0;
        truckChassisPitch = THREE.MathUtils.lerp(truckChassisPitch, targetPitch, dt * 8);
        truckChassisRoll = THREE.MathUtils.lerp(truckChassisRoll, targetRoll, dt * 8);

        truckRoot.position.set(truckPt.x, 0.09, truckPt.z);
        truckRoot.rotation.set(truckChassisPitch, truckYaw, truckChassisRoll);
        truckWheels.forEach((w) => {
          w.rotation.x = wheelAngle;
        });
      }

      // Dynamic Time-of-Shift lighting progression (Morning -> Midday -> Golden Dusk)
      const stageNorm = STAGE_ORDER.indexOf(activeStage) / (STAGE_ORDER.length - 1);
      currentDayProgress = THREE.MathUtils.lerp(currentDayProgress, stageNorm, dt * 2.2);
      const isDarkDoc = document.documentElement.classList.contains("dark");
      const bgTarget = isDarkDoc
        ? currentDayProgress < 0.55
          ? tmpColor.copy(darkMorningBg).lerp(darkMiddayBg, currentDayProgress / 0.55)
          : tmpColor.copy(darkMiddayBg).lerp(darkDuskBg, (currentDayProgress - 0.55) / 0.45)
        : currentDayProgress < 0.55
          ? tmpColor.copy(lightMorningBg).lerp(lightMiddayBg, currentDayProgress / 0.55)
          : tmpColor.copy(lightMiddayBg).lerp(lightDuskBg, (currentDayProgress - 0.55) / 0.45);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(bgTarget, dt * 3);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.lerp(bgTarget, dt * 3);
      }
      sun.position.set(
        THREE.MathUtils.lerp(18, -14, currentDayProgress),
        THREE.MathUtils.lerp(20, 14, Math.abs(currentDayProgress - 0.45)) + 8,
        THREE.MathUtils.lerp(14, -8, currentDayProgress)
      );
      if (currentDayProgress < 0.5) {
        sun.color.copy(sunMorningCol).lerp(sunMiddayCol, currentDayProgress * 2);
      } else {
        sun.color.copy(sunMiddayCol).lerp(sunDuskCol, (currentDayProgress - 0.5) * 2);
      }
      sun.intensity = THREE.MathUtils.lerp(1.85, 1.55, Math.max(0, currentDayProgress - 0.65) * 2.8);
      hemi.intensity = THREE.MathUtils.lerp(1.42, 1.18, Math.max(0, currentDayProgress - 0.65) * 2.8);

      const duskFactor = Math.max(0, (currentDayProgress - 0.55) / 0.45);
      if (headlightMat) {
        headlightMat.opacity = isDarkDoc ? 0.85 : 0.35 + duskFactor * 0.55;
      }
      if (headlightBeamMat) {
        headlightBeamMat.opacity = (isDarkDoc ? 0.14 : 0.03 + duskFactor * 0.12) * (isDriving ? 1.25 : 0.85);
      }
      if (taillightMat) {
        const isBraking = (freeDriveRef.current && driveKeysRef.current.down) || !isDriving;
        taillightMat.opacity = isBraking ? 0.92 : 0.42;
      }

      // Evaluate 11-step Free-Drive proximity & seamless task completion
      const distToTarget = Math.hypot(truckPt.x - waypoint.x, truckPt.z - waypoint.z);

      if (freeDriveRef.current) {
        guideArrow.visible = distToTarget > 3.6;
        if (guideArrow.visible) {
          guideArrow.position.set(truckPt.x, 2.35 + Math.sin(elapsed * 4) * 0.06, truckPt.z);
          guideArrow.rotation.y = Math.atan2(waypoint.x - truckPt.x, waypoint.z - truckPt.z);
        }

        if (manualAdvanceRequested) {
          manualAdvanceRequested = false;
          // If user clicks Complete/Space while far from a drive destination, snap cleanly to that zone and complete/advance
          if (!freeZoneReached && distToTarget > 3.6) {
            const tp = curve.getPointAt(targetT);
            const tt = curve.getTangentAt(targetT);
            freeX = tp.x;
            freeZ = tp.z;
            freeYaw = Math.atan2(tt.x, tt.z);
            freeSpeed = 0;
            prevTruckPos.set(freeX, 0, freeZ);
            freeZoneReached = true;
            freeZoneClock = 0;
          } else {
            advanceCbRef.current?.();
          }
        } else if (!freeZoneReached && distToTarget < 3.6 && freeSkipCooldown <= 0) {
          freeZoneReached = true;
          freeZoneClock = 0;
          // Immediate arrival stages auto-advance cleanly into their bay interaction stage
          if (
            activeStage === "godown_arrive" ||
            activeStage === "domestic_arrive" ||
            activeStage === "hotel_arrive"
          ) {
            advanceCbRef.current?.();
          }
        } else if (freeZoneReached) {
          freeZoneClock += dt;
          // Driving out toward next stop seamlessly completes & advances the current station task
          const readyToDepart =
            activeStage === "godown_load"
              ? freeZoneClock >= 1.5
              : activeStage === "godown_unload"
                ? false
                : freeZoneClock >= 0.8;
          if (readyToDepart && distToTarget > 4.6 && freeSkipCooldown <= 0) {
            advanceCbRef.current?.();
          }
        }
      } else {
        guideArrow.visible = false;
      }

      const taskReadyInZone = freeDriveRef.current ? freeZoneReached : !isDriving;

      // Compute nearest town zone for Free Drive status
      let nearestZone = "On Town Avenue";
      let bestDist = 4.6;
      for (const z of ZONE_CENTERS) {
        const d = Math.hypot(truckPt.x - z.x, truckPt.z - z.z);
        if (d < bestDist) {
          bestDist = d;
          nearestZone = z.name;
        }
      }

      if (godownShutter) {
        const distToGodown = Math.abs(shortestDeltaT(truckT, GODOWN_T));
        const shouldOpen =
          activeStage === "godown_load" ||
          (activeStage === "godown_unload" && taskReadyInZone) ||
          (activeStage === "godown_arrive" && (freeDriveRef.current ? distToTarget < 3.6 : distToGodown < 0.05)) ||
          (freeDriveRef.current && nearestZone === "LPG Godown Depot");
        const targetScaleY = shouldOpen ? 0.12 : 1.0;
        godownShutter.scale.y = THREE.MathUtils.lerp(godownShutter.scale.y, targetScaleY, dt * 5);
      }

      let domTruckCount = 0;
      let commTruckCount = 0;
      let emptyTruckCount = 0;
      let dockDomVis = 4;
      let dockCommVis = 2;
      let dockEmptyVis = 0;
      let delivered = 0;
      let rupees = 0;
      let satText = "Gate Pass Issued";
      let ledgerText = "Manifest: 4 Dom + 2 Comm";
      let domEmptyPorch = true;
      let domFillPorch = false;
      let aptFillPorch = false;
      let hotEmptyPorch = true;
      let hotFillPorch = false;

      const dbPos = new THREE.Vector3(truckPt.x, 0, truckPt.z);
      let dbYaw = truckYaw;
      let dbVisible = false;
      let dbWalk = 0;
      let dbRaiseBoth = 0;
      let dbRaiseR = 0;
      let mgrRaiseR = 0;
      let mgrNod = 0;
      let custWave = 0;
      let custNod = 0;
      let aptWave = 0;
      let chefWave = 0;
      let chefNod = 0;

      const activeClock = freeDriveRef.current ? freeZoneClock : stageClock;
      const distLabel = `${Math.max(0, Math.round(distToTarget))}m`;

      if (activeStage === "office_briefing") {
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(0.35, 0.26, 8.7);
          dbYaw = 0;
          dbRaiseR = 0.45 + Math.sin(elapsed * 3) * 0.1;
          mgrNod = 0.22;
          if (gstProp) {
            gstProp.visible = true;
            gstProp.position.set(0.35, 1.32 + Math.sin(elapsed * 3) * 0.04, 9.15);
            gstProp.rotation.y = Math.sin(elapsed * 1.6) * 0.3;
          }
        }
        satText = taskReadyInZone ? "Gate Pass Ready" : "Returning to Office";
        ledgerText = taskReadyInZone
          ? "Manifest: 4 Dom + 2 Comm"
          : freeDriveRef.current
            ? `Drive to Office (${distLabel})`
            : "Driving back for next shift...";
      } else if (activeStage === "godown_arrive") {
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(-9.8, 0.04, 0.8);
          dbYaw = -Math.PI / 2;
          dbRaiseR = 0.65 + Math.sin(elapsed * 4) * 0.12;
        }
        satText = taskReadyInZone ? "Arrived at Godown" : "En Route: Godown";
        ledgerText = taskReadyInZone
          ? "Shutter Open — Ready to Load"
          : freeDriveRef.current
            ? `Drive to Godown (${distLabel})`
            : "Driving LPG Truck to Godown...";
      } else if (activeStage === "godown_load") {
        const stepLoad = Math.min(6, Math.floor(activeClock / 0.45) + 1);
        domTruckCount = Math.min(4, stepLoad);
        commTruckCount = Math.max(0, stepLoad - 4);
        dockDomVis = Math.max(0, 4 - domTruckCount);
        dockCommVis = Math.max(0, 2 - commTruckCount);
        dbVisible = true;
        const shuttle = (Math.sin(elapsed * 4.5) + 1) * 0.5;
        const pickupPoint = new THREE.Vector3(-10.1, 0.04, 0.2);
        const truckRear = new THREE.Vector3(truckPt.x - truckTan.x * 1.4, 0.04, truckPt.z - truckTan.z * 1.4);
        dbPos.lerpVectors(pickupPoint, truckRear, shuttle);
        dbYaw = Math.atan2(truckRear.x - pickupPoint.x, truckRear.z - pickupPoint.z) + (shuttle > 0.5 ? 0 : Math.PI);
        dbWalk = 1;
        dbRaiseBoth = 1.05;
        if (stepLoad <= 4 && carriedBlue) carriedBlue.visible = shuttle < 0.68;
        if (stepLoad > 4 && carriedComm) carriedComm.visible = shuttle < 0.68;
        satText = stepLoad >= 6 ? "6/6 Cylinders Loaded" : "Loading Bay Active";
        ledgerText = `Loaded ${domTruckCount} Dom + ${commTruckCount} Comm`;
      } else if (activeStage === "fuel_stop") {
        domTruckCount = 4;
        commTruckCount = 2;
        dockDomVis = 0;
        dockCommVis = 0;
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(-7.6, 0.04, -7.8);
          dbYaw = -Math.PI * 0.7;
          dbRaiseR = 0.85;
          if (upiProp) {
            upiProp.visible = true;
            upiProp.position.set(-7.9, 1.32 + Math.sin(elapsed * 3) * 0.05, -8.1);
            upiProp.rotation.y = elapsed * 1.5;
          }
        }
        satText = taskReadyInZone ? "Fuel Receipt ₹1,200" : "Heading to CNG Pump";
        ledgerText = taskReadyInZone
          ? "Diesel Expense Logged"
          : freeDriveRef.current
            ? `Drive to CNG Pump (${distLabel})`
            : "Driving to Fleet CNG Station...";
      } else if (activeStage === "domestic_arrive") {
        domTruckCount = 4;
        commTruckCount = 2;
        dockDomVis = 0;
        dockCommVis = 0;
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(0.9, 0.26, -8.8);
          dbYaw = Math.PI;
          dbRaiseR = 0.72 + Math.sin(elapsed * 4) * 0.14;
          custNod = 0.2;
        }
        satText = taskReadyInZone ? "Customer Greeting Vikram" : "En Route: Sharma Villa";
        ledgerText = taskReadyInZone
          ? "At Sharma Villa Porch"
          : freeDriveRef.current
            ? `Drive to Sharma Villa (${distLabel})`
            : "Heading to Domestic Home...";
      } else if (activeStage === "domestic_pay") {
        domTruckCount = 3;
        commTruckCount = 2;
        emptyTruckCount = 1;
        dockDomVis = 0;
        dockCommVis = 0;
        delivered = 1;
        rupees = 915;
        domEmptyPorch = false;
        domFillPorch = true;
        dbVisible = true;
        dbPos.set(1.05, 0.26, -8.75);
        dbYaw = Math.PI;
        dbRaiseR = 0.95;
        custWave = 1.6 + Math.sin(elapsed * 6) * 0.25;
        custNod = 0.3;
        satisfactionStars.visible = true;
        satisfactionStars.position.set(1.05, 2.35 + Math.sin(elapsed * 3.5) * 0.1, -9.6);
        satisfactionStars.rotation.y = elapsed * 1.2;
        if (cashProp && upiProp) {
          const midY = 1.25 + Math.sin(elapsed * 4) * 0.06;
          cashProp.visible = paymentRef.current === "cash";
          upiProp.visible = paymentRef.current === "upi";
          cashProp.position.set(1.05, midY, -9.2);
          cashProp.rotation.y = elapsed * 1.8;
          upiProp.position.set(1.05, midY, -9.2);
          upiProp.rotation.y = Math.sin(elapsed * 2) * 0.2;
        }
        satText = "5.0 ★ Home Happy";
        ledgerText = paymentRef.current === "upi" ? "UPI QR ₹915 Synced" : "Cash ₹915 Collected";
      } else if (activeStage === "apartment_drop") {
        dockDomVis = 0;
        dockCommVis = 0;
        domEmptyPorch = false;
        domFillPorch = true;
        if (taskReadyInZone) {
          domTruckCount = 0;
          commTruckCount = 2;
          emptyTruckCount = 4;
          delivered = 4;
          rupees = 3660;
          aptFillPorch = true;
          dbVisible = true;
          dbPos.set(8.2, 0.28, -5.0);
          dbYaw = Math.PI * 0.45;
          dbRaiseR = 1.1;
          aptWave = 1.7 + Math.sin(elapsed * 6) * 0.25;
          if (upiProp) {
            upiProp.visible = true;
            upiProp.position.set(8.7, 1.32 + Math.sin(elapsed * 3) * 0.05, -4.95);
            upiProp.rotation.y = elapsed * 1.4;
          }
          satText = "3x Flat Order Done";
          ledgerText = "4/6 Drops (₹3,660)";
        } else {
          domTruckCount = 3;
          commTruckCount = 2;
          emptyTruckCount = 1;
          delivered = 1;
          rupees = 915;
          satText = "En Route: Apartments";
          ledgerText = freeDriveRef.current ? `Drive to Apartments (${distLabel})` : "Heading to Skyline Apts...";
        }
      } else if (activeStage === "hotel_arrive") {
        domTruckCount = 0;
        commTruckCount = 2;
        emptyTruckCount = 4;
        dockDomVis = 0;
        dockCommVis = 0;
        delivered = 4;
        rupees = 3660;
        domEmptyPorch = false;
        domFillPorch = true;
        aptFillPorch = true;
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(8.5, 0.04, 1.45);
          dbYaw = Math.PI / 2;
          dbRaiseR = 0.72 + Math.sin(elapsed * 4) * 0.14;
          chefNod = 0.22;
        }
        satText = taskReadyInZone ? "Hotel Chef Ready" : "Heading to Hotel B2B";
        ledgerText = taskReadyInZone
          ? "2x 19kg Commercial Ready"
          : freeDriveRef.current
            ? `Drive to Hotel B2B (${distLabel})`
            : "Driving to Spice Route Hotel...";
      } else if (activeStage === "hotel_gst") {
        emptyTruckCount = 6;
        dockDomVis = 0;
        dockCommVis = 0;
        delivered = 6;
        rupees = 7340;
        domEmptyPorch = false;
        domFillPorch = true;
        aptFillPorch = true;
        hotEmptyPorch = false;
        hotFillPorch = true;
        dbVisible = true;
        dbPos.set(8.5, 0.04, 1.45);
        dbYaw = Math.PI / 2;
        dbRaiseR = 1.65 + Math.sin(elapsed * 6) * 0.2;
        chefNod = 0.28;
        chefWave = 1.75 + Math.sin(elapsed * 6) * 0.3;
        satisfactionStars.visible = true;
        satisfactionStars.position.set(9.4, 2.45 + Math.sin(elapsed * 3.5) * 0.12, 1.45);
        satisfactionStars.rotation.y = elapsed * 1.2;
        if (upiProp && gstProp) {
          const midY = 1.28 + Math.sin(elapsed * 4) * 0.06;
          upiProp.visible = b2bPaymentRef.current === "gst_upi";
          gstProp.visible = b2bPaymentRef.current === "udhari";
          upiProp.position.set(8.95, midY, 1.45);
          upiProp.rotation.y = -Math.PI / 2 + Math.sin(elapsed * 2) * 0.2;
          gstProp.position.set(8.95, midY, 1.45);
          gstProp.rotation.y = -Math.PI / 2 + elapsed * 1.4;
        }
        satText = "5.0 ★ All 6 Satisfied";
        ledgerText = b2bPaymentRef.current === "gst_upi" ? "GST Paid ₹3,680 (₹7,340)" : "B2B Udhari Logged";
      } else if (activeStage === "office_settle") {
        emptyTruckCount = 6;
        dockDomVis = 0;
        dockCommVis = 0;
        delivered = 6;
        rupees = 7340;
        domEmptyPorch = false;
        domFillPorch = true;
        aptFillPorch = true;
        hotEmptyPorch = false;
        hotFillPorch = true;
        if (taskReadyInZone) {
          dbVisible = true;
          dbPos.set(0.35, 0.26, 8.7);
          dbYaw = 0;
          dbRaiseR = 1.05;
          mgrRaiseR = 0.95;
          mgrNod = 0.25;
          if (cashProp) {
            cashProp.visible = true;
            cashProp.position.set(0.35, 1.32 + Math.sin(elapsed * 4) * 0.05, 9.15);
            cashProp.rotation.y = elapsed * 1.4;
          }
        }
        satText = taskReadyInZone ? "0 Variance Settled" : "5.0 ★ Return Office";
        ledgerText = taskReadyInZone
          ? "₹7,340 Settled + Fuel Slip"
          : freeDriveRef.current
            ? `Drive to Agency Office (${distLabel})`
            : "Returning to Office...";
      } else if (activeStage === "godown_unload") {
        const unloadProg = !taskReadyInZone ? 0 : Math.min(6, Math.floor(activeClock / 0.45) + 1);
        emptyTruckCount = Math.max(0, 6 - unloadProg);
        dockDomVis = 0;
        dockCommVis = 0;
        dockEmptyVis = unloadProg;
        delivered = 6;
        rupees = 7340;
        domEmptyPorch = false;
        domFillPorch = true;
        aptFillPorch = true;
        hotEmptyPorch = false;
        hotFillPorch = true;
        if (taskReadyInZone) {
          dbVisible = true;
          const dockPt = new THREE.Vector3(-10.1, 0.04, 0.2);
          const truckRear = new THREE.Vector3(truckPt.x - truckTan.x * 1.4, 0.04, truckPt.z - truckTan.z * 1.4);
          const shuttle = (Math.sin(elapsed * 4.5) + 1) * 0.5;
          dbPos.lerpVectors(truckRear, dockPt, shuttle);
          dbYaw = Math.atan2(dockPt.x - truckRear.x, dockPt.z - truckRear.z);
          dbWalk = 1;
          dbRaiseBoth = 0.95;
          if (carriedEmpty) carriedEmpty.visible = unloadProg < 6 && shuttle < 0.72;
        }
        satText = emptyTruckCount === 0 ? "11/11 Tasks Completed!" : "Unloading Return Bay";
        ledgerText = !taskReadyInZone
          ? freeDriveRef.current
            ? `Drive to Return Bay (${distLabel})`
            : "Driving to Godown Return Bay..."
          : emptyTruckCount === 0
            ? "Vehicle Empty • 0 Variance"
            : `Unloading Empties (${dockEmptyVis}/6)`;
      }

      if (activeStage !== "godown_load") {
        if (carriedBlue) carriedBlue.visible = false;
        if (carriedComm) carriedComm.visible = false;
      }
      if (activeStage !== "godown_unload" && carriedEmpty) carriedEmpty.visible = false;
      if (activeStage !== "domestic_pay" && activeStage !== "hotel_gst") {
        satisfactionStars.visible = false;
      }
      if (
        activeStage !== "fuel_stop" &&
        activeStage !== "domestic_pay" &&
        activeStage !== "apartment_drop" &&
        activeStage !== "hotel_gst"
      ) {
        if (upiProp) upiProp.visible = false;
      }
      if (activeStage !== "domestic_pay" && activeStage !== "office_settle") {
        if (cashProp) cashProp.visible = false;
      }
      if (activeStage !== "office_briefing" && activeStage !== "hotel_gst") {
        if (gstProp) gstProp.visible = false;
      }

      truckDomCyls.forEach((c, idx) => {
        applySpringPop(c, idx < domTruckCount, dt);
      });
      truckCommCyls.forEach((c, idx) => {
        applySpringPop(c, idx < commTruckCount, dt);
      });
      truckEmptyCyls.forEach((c, idx) => {
        const occupiedFilled = domTruckCount + commTruckCount;
        applySpringPop(c, idx >= occupiedFilled && idx < occupiedFilled + emptyTruckCount, dt);
      });

      dockDomCyls.forEach((c, idx) => {
        c.visible = idx < dockDomVis;
      });
      dockCommCyls.forEach((c, idx) => {
        c.visible = idx < dockCommVis;
      });
      dockEmptyCyls.forEach((c, idx) => {
        applySpringPop(c, idx < dockEmptyVis, dt);
      });

      applySpringPop(domPorchEmpty, domEmptyPorch, dt);
      applySpringPop(domPorchFilled, domFillPorch, dt);
      applySpringPop(aptPorchFilled, aptFillPorch, dt);
      applySpringPop(hotelPorchEmpty, hotEmptyPorch, dt);
      applySpringPop(hotelPorchFilled, hotFillPorch, dt);

      if (deliveryBoy) {
        deliveryBoy.visible = dbVisible;
        deliveryBoy.position.copy(dbPos);
        deliveryBoy.rotation.y = dbYaw;
        animateLimbs(deliveryBoy, "Char_DeliveryBoy", elapsed, {
          walk: dbWalk,
          raiseBoth: dbRaiseBoth,
          raiseRight: dbRaiseR,
        });
      }
      animateLimbs(managerChar, "Char_Manager", elapsed, { raiseRight: mgrRaiseR, headNod: mgrNod });
      animateLimbs(customerChar, "Char_Customer", elapsed, { raiseRight: custWave, headNod: custNod });
      animateLimbs(aptResidentChar, "Char_Customer", elapsed, { raiseRight: aptWave });
      animateLimbs(hotelChefChar, "Char_HotelChef", elapsed, { raiseRight: chefWave, headNod: chefNod });

      // Clear unobstructed cinematic camera framing for every single stop + chase camera
      if (cameraModeRef.current === "follow") {
        if (freeDriveRef.current || isDriving) {
          desiredTarget.set(
            truckPt.x + truckTan.x * 1.4,
            1.1,
            truckPt.z + truckTan.z * 1.4
          );
          desiredCamPos.set(
            truckPt.x - truckTan.x * 5.8 + truckSide.x * 2.9,
            4.0,
            truckPt.z - truckTan.z * 5.8 + truckSide.z * 2.9
          );
        } else if (activeStage === "office_briefing" || activeStage === "office_settle") {
          desiredTarget.set(0.3, 1.2, 8.8);
          desiredCamPos.set(4.4, 3.6, 2.8);
        } else if (
          activeStage === "godown_arrive" ||
          activeStage === "godown_load" ||
          activeStage === "godown_unload"
        ) {
          desiredTarget.set(-9.5, 1.25, 0.5);
          desiredCamPos.set(-3.2, 3.8, 5.2);
        } else if (activeStage === "fuel_stop") {
          desiredTarget.set(-7.6, 1.35, -7.6);
          desiredCamPos.set(-2.4, 3.5, -2.6);
        } else if (activeStage === "domestic_arrive" || activeStage === "domestic_pay") {
          desiredTarget.set(1.1, 1.2, -9.6);
          desiredCamPos.set(-2.4, 3.3, -4.0);
        } else if (activeStage === "apartment_drop") {
          desiredTarget.set(9.2, 1.8, -5.6);
          desiredCamPos.set(3.4, 4.1, -1.2);
        } else {
          desiredTarget.set(9.2, 1.3, 1.6);
          desiredCamPos.set(3.6, 3.4, -1.8);
        }
      } else {
        desiredTarget.set(0, 1.0, 0);
        desiredCamPos.set(17.5, 14.2, 19.5);
      }

      if (!userInteracting && nowMs > cameraHoldUntilMs) {
        const camLerp = Math.min(1, dt * 3.4);
        controls.target.lerp(desiredTarget, camLerp);
        camera.position.lerp(desiredCamPos, camLerp);
      }

      const activeStageIdx = STAGE_ORDER.indexOf(activeStage);
      const completedStepsCount =
        activeStage === "godown_unload" && taskReadyInZone && emptyTruckCount === 0
          ? 11
          : activeStageIdx;

      const SHIFT_CLOCK_MAP: Record<GameStageId, { time: string; phase: "Morning" | "Midday" | "Evening"; erp: string }> = {
        office_briefing: { time: "07:15 AM", phase: "Morning", erp: "Runsheet #RS-108 Assigned" },
        godown_arrive: { time: "07:35 AM", phase: "Morning", erp: "Godown Gate Pass Scanned" },
        godown_load: { time: "07:50 AM", phase: "Morning", erp: "Godown Stock -4 Dom / -2 Comm" },
        fuel_stop: { time: "08:20 AM", phase: "Morning", erp: "Diesel Voucher ₹1,200 Synced" },
        domestic_arrive: { time: "09:45 AM", phase: "Midday", erp: "Route Geofence Verified" },
        domestic_pay: {
          time: "10:05 AM",
          phase: "Midday",
          erp: paymentRef.current === "upi" ? "UPI Settlement +₹915" : "Cash Drawer +₹915",
        },
        apartment_drop: { time: "12:15 PM", phase: "Midday", erp: "Bulk Receipt +₹2,745 Posted" },
        hotel_arrive: { time: "02:30 PM", phase: "Midday", erp: "Commercial Bay Check-In" },
        hotel_gst: {
          time: "03:05 PM",
          phase: "Midday",
          erp: b2bPaymentRef.current === "gst_upi" ? "GST Invoice #INV-409 Paid ₹3,680" : "B2B Udhari Ledger +₹3,680",
        },
        office_settle: { time: "05:30 PM", phase: "Evening", erp: "Cash Denomination Closed (0 Variance)" },
        godown_unload: { time: "06:10 PM", phase: "Evening", erp: "6 Empties Logged • Shift Locked" },
      };
      const meta = SHIFT_CLOCK_MAP[activeStage];

      emitTelemetry({
        filledDomestic: domTruckCount,
        filledCommercial: commTruckCount,
        emptyInTruck: emptyTruckCount,
        deliveredCount: delivered,
        collectedRupees: rupees,
        satisfactionLabel: satText,
        ledgerStatus: ledgerText,
        shiftTime: meta.time,
        shiftPhase: meta.phase,
        erpEvent: meta.erp,
        isTransit: isDriving,
        activeZoneName: nearestZone,
        targetDistanceM: Math.round(distToTarget),
        zoneReached: taskReadyInZone,
        completedStepsCount,
      });

      controls.update();
      renderer.render(scene, camera);
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);
    window.addEventListener("resize", handleResize);

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener("pointerdown", onCanvasPointerDown);
      renderer.domElement.removeEventListener("pointermove", onCanvasPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onCanvasPointerLeave);
      renderer.domElement.removeEventListener("pointerup", onCanvasPointerUp);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      resizeObs.disconnect();
      window.removeEventListener("resize", handleResize);
      themeObserver.disconnect();
      controls.dispose();
      envRT.dispose();
      pmrem.dispose();
      Object.values(pbrTextures).forEach((tex) => tex.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [driveKeysRef]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        className={`w-full h-full touch-pan-y ${
          hoveredZoneLabel ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
        }`}
        aria-label="Interactive 3D LPG Delivery Simulation"
      />
      {hoveredZoneLabel && loadState === "ready" && (
        <div className="pointer-events-none absolute top-13 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-slate-950/85 text-white border border-white/15 backdrop-blur-md text-[11px] font-medium shadow-md">
          Click to dispatch truck → <span className="font-semibold text-sky-300">{hoveredZoneLabel}</span>
        </div>
      )}
      {loadState === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/85 dark:bg-[#0B1326]/85 backdrop-blur-xs text-slate-600 dark:text-slate-300 text-xs font-medium gap-2">
          <span className="w-6 h-6 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          <span>Loading 6-Zone Futuristic PBR Town &amp; Fleet...</span>
        </div>
      )}
      {loadState === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-[#0B1326] text-slate-600 dark:text-slate-300 text-xs">
          3D WebGL preview is unavailable on this browser context. Use the mission controls below to inspect the daily workflow.
        </div>
      )}
    </div>
  );
}
