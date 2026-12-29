import fs from "node:fs";
import path from "node:path";

/**
 * Generates a modern commercial LPG Cylinder Delivery Truck GLB:
 *   public/models/bolero-pickup.glb
 *
 * Key guarantees:
 * - Preserves Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR hierarchy centered on each axle
 *   for concentric rolling + steering without gimbal wobble.
 * - Preserves cargo bed top at y = 0.665 across z = [-2.22, -0.14], x = [-0.86, 0.86]
 *   so 4x 14.2kg + 2x 19kg cylinders lock cleanly at y = 0.67.
 * - Multi-section beveled cab & sloped aero hood, flared wheel arches, LED DRLs,
 *   roof safety beacon bar, open steel LPG safety cage & reflective hazard stripes.
 */

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function createMeshBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  function pushTri(a, b, c, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1]) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const [nx, ny, nz] = normalize3(
      uy * vz - uz * vy,
      uz * vx - ux * vz,
      ux * vy - uy * vx
    );
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(...uvA, ...uvB, ...uvC);
    indices.push(base, base + 1, base + 2);
  }

  function addQuad(p0, p1, p2, p3) {
    pushTri(p0, p1, p2, [0, 0], [1, 0], [1, 1]);
    pushTri(p0, p2, p3, [0, 0], [1, 1], [0, 1]);
  }

  // Oriented box
  function addBox(center, half, rot = [0, 0, 0]) {
    const [cx, cy, cz] = center;
    const [hx, hy, hz] = half;
    const [rx, ry, rz] = rot;
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);

    const transform = ([x, y, z]) => {
      // X -> Y -> Z
      const y1 = y * cosX - z * sinX;
      const z1 = y * sinX + z * cosX;
      const x2 = x * cosY + z1 * sinY;
      const z2 = -x * sinY + z1 * cosY;
      const x3 = x2 * cosZ - y1 * sinZ;
      const y3 = x2 * sinZ + y1 * cosZ;
      return [cx + x3, cy + y3, cz + z2];
    };

    const p = [
      transform([-hx, -hy, hz]),
      transform([hx, -hy, hz]),
      transform([hx, hy, hz]),
      transform([-hx, hy, hz]),
      transform([-hx, -hy, -hz]),
      transform([hx, -hy, -hz]),
      transform([hx, hy, -hz]),
      transform([-hx, hy, -hz]),
    ];

    addQuad(p[0], p[1], p[2], p[3]); // +Z front
    addQuad(p[5], p[4], p[7], p[6]); // -Z back
    addQuad(p[1], p[5], p[6], p[2]); // +X right
    addQuad(p[4], p[0], p[3], p[7]); // -X left
    addQuad(p[3], p[2], p[6], p[7]); // +Y top
    addQuad(p[4], p[5], p[1], p[0]); // -Y bottom
  }

  /**
   * Extrudes a 2D profile in the (z, y) plane along X from -halfWidth to +halfWidth
   * with optional top/front taper (chamfer) so cab & hood have sleek automotive lines.
   */
  function addExtrudedProfileZY(profileZY, halfWidth, bevel = 0.04) {
    const n = profileZY.length;
    const xOuter = halfWidth;
    const xInner = Math.max(0.01, halfWidth - bevel);

    // Compute centroid for slight inset on outer chamfer ring
    let cy = 0, cz = 0;
    for (const [z, y] of profileZY) {
      cz += z;
      cy += y;
    }
    cz /= n;
    cy /= n;

    const insetProfile = profileZY.map(([z, y]) => {
      const dz = z - cz;
      const dy = y - cy;
      const len = Math.hypot(dz, dy) || 1;
      const factor = Math.max(0.85, (len - bevel * 0.75) / len);
      return [cz + dz * factor, cy + dy * factor];
    });

    // Side faces (+X and -X)
    for (let i = 1; i < n - 1; i++) {
      const p0 = insetProfile[0];
      const p1 = insetProfile[i];
      const p2 = insetProfile[i + 1];
      pushTri([xOuter, p0[1], p0[0]], [xOuter, p2[1], p2[0]], [xOuter, p1[1], p1[0]]);
      pushTri([-xOuter, p0[1], p0[0]], [-xOuter, p1[1], p1[0]], [-xOuter, p2[1], p2[0]]);
    }

    // Perimeter + bevel rings
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const [z0, y0] = profileZY[i];
      const [z1, y1] = profileZY[next];
      const [iz0, iy0] = insetProfile[i];
      const [iz1, iy1] = insetProfile[next];

      // Center body bridge between +xInner and -xInner (outward winding)
      addQuad([xInner, y0, z0], [xInner, y1, z1], [-xInner, y1, z1], [-xInner, y0, z0]);

      if (bevel > 0.001) {
        // Right bevel (+xOuter -> +xInner)
        addQuad([xOuter, iy0, iz0], [xOuter, iy1, iz1], [xInner, y1, z1], [xInner, y0, z0]);
        // Left bevel (-xInner -> -xOuter)
        addQuad([-xInner, y0, z0], [-xInner, y1, z1], [-xOuter, iy1, iz1], [-xOuter, iy0, iz0]);
      }
    }
  }

  /**
   * Builds a smooth wheel tyre profile around X axis (centered at origin [0,0,0]).
   */
  function addLatheAlongX(profileRX, segments = 36) {
    const base = positions.length / 3;
    const cols = segments + 1;
    const rows = profileRX.length;

    const ringNormals = profileRX.map(([r, x], i) => {
      const prev = profileRX[Math.max(0, i - 1)];
      const next = profileRX[Math.min(rows - 1, i + 1)];
      const dr = next[0] - prev[0];
      const dx = next[1] - prev[1];
      const [nr, nx] = normalize3(dx, -dr, 0);
      return [nr, nx, r, x];
    });

    for (let i = 0; i < rows; i++) {
      const [nr, nx, r, x] = ringNormals[i];
      const v = i / (rows - 1);
      for (let j = 0; j < cols; j++) {
        const u = j / segments;
        const theta = u * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        positions.push(x, r * sinT, r * cosT);
        const [nnx, nny, nnz] = normalize3(nx, nr * sinT, nr * cosT);
        normals.push(nnx, nny, nnz);
        uvs.push(u, v);
      }
    }

    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < segments; j++) {
        const a = base + i * cols + j;
        const b = base + i * cols + (j + 1);
        const c = base + (i + 1) * cols + j;
        const d = base + (i + 1) * cols + (j + 1);
        indices.push(a, d, b);
        indices.push(a, c, d);
      }
    }
  }

  return { addBox, addExtrudedProfileZY, addLatheAlongX, positions, normals, uvs, indices };
}

function createWheelChildren(prefix, isLeft, pushMeshNode) {
  const sideSign = isLeft ? -1 : 1;

  // Smooth radial tyre with curved shoulder + sidewall contour (36 segments)
  const tireBuilder = createMeshBuilder();
  tireBuilder.addLatheAlongX(
    [
      [0.195, -0.112],
      [0.24, -0.118],
      [0.305, -0.114],
      [0.335, -0.092],
      [0.34, -0.05],
      [0.34, 0.05],
      [0.335, 0.092],
      [0.305, 0.114],
      [0.24, 0.118],
      [0.195, 0.112],
    ],
    36
  );
  // 12 raised radial tread lugs so wheel spin is unmistakably crisp at every speed
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const r = 0.341;
    tireBuilder.addBox([0, Math.sin(a) * r, Math.cos(a) * r], [0.095, 0.012, 0.022], [-a, 0, 0]);
  }
  const tireIdx = pushMeshNode(`${prefix}_Tire`, tireBuilder, "MAT_Rubber");

  // Machined alloy outer rim barrel + 6 sporty twin-bar spokes
  const rimBuilder = createMeshBuilder();
  rimBuilder.addLatheAlongX(
    [
      [0.18, -0.095],
      [0.205, -0.095],
      [0.205, 0.095],
      [0.18, 0.095],
    ],
    32
  );
  const outerFace = sideSign * 0.088;
  for (let s = 0; s < 6; s++) {
    const ang = (s / 6) * Math.PI * 2;
    const midR = 0.115;
    rimBuilder.addBox(
      [outerFace, Math.sin(ang) * midR, Math.cos(ang) * midR],
      [0.018, 0.072, 0.016],
      [-ang, 0, 0]
    );
  }
  const rimIdx = pushMeshNode(`${prefix}_Rim`, rimBuilder, "MAT_Alloy");

  // Center lug hub cap (chrome/agency blue center accent, ascending X for outward normals)
  const hubBuilder = createMeshBuilder();
  const hubProfile = isLeft
    ? [
        [0.001, -0.125],
        [0.048, -0.125],
        [0.068, -0.118],
        [0.068, -0.06],
        [0.001, -0.06],
      ]
    : [
        [0.001, 0.06],
        [0.068, 0.06],
        [0.068, 0.118],
        [0.048, 0.125],
        [0.001, 0.125],
      ];
  hubBuilder.addLatheAlongX(hubProfile, 20);
  const hubIdx = pushMeshNode(`${prefix}_Hub`, hubBuilder, "MAT_Chrome");

  // Inner dark brake rotor + red caliper block
  const discBuilder = createMeshBuilder();
  discBuilder.addBox([sideSign * 0.02, 0, 0], [0.012, 0.15, 0.15]);
  const discIdx = pushMeshNode(`${prefix}_Disc`, discBuilder, "MAT_ChassisBlack");

  return [tireIdx, rimIdx, hubIdx, discIdx];
}

function buildModernDeliveryTruckGlb() {
  const materials = [
    { name: "MAT_PaintWhite", pbrMetallicRoughness: { baseColorFactor: [0.95, 0.96, 0.98, 1], metallicFactor: 0.22, roughnessFactor: 0.28 } },
    { name: "MAT_AgencyBlue", pbrMetallicRoughness: { baseColorFactor: [0.09, 0.38, 0.88, 1], metallicFactor: 0.35, roughnessFactor: 0.28 } },
    { name: "MAT_SafetyOrange", pbrMetallicRoughness: { baseColorFactor: [0.96, 0.42, 0.08, 1], metallicFactor: 0.15, roughnessFactor: 0.35 }, emissiveFactor: [0.12, 0.04, 0.0] },
    { name: "MAT_ChassisBlack", pbrMetallicRoughness: { baseColorFactor: [0.11, 0.13, 0.16, 1], metallicFactor: 0.35, roughnessFactor: 0.62 } },
    { name: "MAT_BedSteel", pbrMetallicRoughness: { baseColorFactor: [0.24, 0.28, 0.34, 1], metallicFactor: 0.62, roughnessFactor: 0.42 } },
    { name: "MAT_Chrome", pbrMetallicRoughness: { baseColorFactor: [0.85, 0.88, 0.92, 1], metallicFactor: 0.92, roughnessFactor: 0.16 } },
    { name: "MAT_Alloy", pbrMetallicRoughness: { baseColorFactor: [0.76, 0.80, 0.86, 1], metallicFactor: 0.86, roughnessFactor: 0.22 } },
    { name: "MAT_Glass", pbrMetallicRoughness: { baseColorFactor: [0.10, 0.18, 0.28, 0.86], metallicFactor: 0.15, roughnessFactor: 0.08 } },
    { name: "MAT_Headlight", pbrMetallicRoughness: { baseColorFactor: [0.98, 0.99, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.1 }, emissiveFactor: [0.95, 0.98, 1.0] },
    { name: "MAT_AmberBeacon", pbrMetallicRoughness: { baseColorFactor: [1.0, 0.68, 0.12, 1], metallicFactor: 0.1, roughnessFactor: 0.18 }, emissiveFactor: [0.95, 0.55, 0.05] },
    { name: "MAT_Tail", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.14, 0.16, 1], metallicFactor: 0.15, roughnessFactor: 0.2 }, emissiveFactor: [0.75, 0.08, 0.08] },
    { name: "MAT_Rubber", pbrMetallicRoughness: { baseColorFactor: [0.09, 0.10, 0.12, 1], metallicFactor: 0.05, roughnessFactor: 0.84 } },
    { name: "MAT_PlateYellow", pbrMetallicRoughness: { baseColorFactor: [0.96, 0.78, 0.14, 1], metallicFactor: 0.1, roughnessFactor: 0.4 } },
  ];

  const matMap = Object.fromEntries(materials.map((m, idx) => [m.name, idx]));
  const meshes = [];
  const nodes = [];
  const rootChildren = [];

  const binaryChunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];

  function appendBuffer(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    binaryChunks.push(raw);
    if (pad > 0) binaryChunks.push(Buffer.alloc(pad));
    byteOffset += raw.length + pad;
    return viewIndex;
  }

  function computeMinMaxVec3(arr) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      if (arr[i] < min[0]) min[0] = arr[i];
      if (arr[i + 1] < min[1]) min[1] = arr[i + 1];
      if (arr[i + 2] < min[2]) min[2] = arr[i + 2];
      if (arr[i] > max[0]) max[0] = arr[i];
      if (arr[i + 1] > max[1]) max[1] = arr[i + 1];
      if (arr[i + 2] > max[2]) max[2] = arr[i + 2];
    }
    return { min, max };
  }

  function pushMesh(builder, matName) {
    const posArr = new Float32Array(builder.positions);
    const normArr = new Float32Array(builder.normals);
    const uvArr = new Float32Array(builder.uvs);
    const idxArr = new Uint32Array(builder.indices);

    const posView = appendBuffer(posArr, 34962);
    const normView = appendBuffer(normArr, 34962);
    const uvView = appendBuffer(uvArr, 34962);
    const idxView = appendBuffer(idxArr, 34963);

    const { min, max } = computeMinMaxVec3(posArr);

    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: posArr.length / 3, type: "VEC3", min, max });
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count: normArr.length / 3, type: "VEC3" });
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count: uvArr.length / 2, type: "VEC2" });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5125, count: idxArr.length, type: "SCALAR" });

    const meshIdx = meshes.length;
    meshes.push({
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
          indices: idxAcc,
          material: matMap[matName],
        },
      ],
    });
    return meshIdx;
  }

  function pushMeshNode(name, builder, matName, translation) {
    const mesh = pushMesh(builder, matName);
    const idx = nodes.length;
    nodes.push({ name, mesh, ...(translation ? { translation } : {}) });
    return idx;
  }

  // ── 1. Sculpted Modern Aerodynamic Cab Shell (Extruded ZY profile with beveled edges)
  const cabShell = createMeshBuilder();
  // Smooth forward-cab commercial profile (raked windshield + sloped aero hood)
  cabShell.addExtrudedProfileZY(
    [
      [-0.08, 0.44],
      [2.02, 0.44],
      [2.12, 0.58],
      [2.08, 0.88],
      [1.82, 1.06],
      [1.30, 1.18],
      [0.88, 1.82],
      [0.62, 1.92],
      [-0.04, 1.92],
      [-0.10, 1.84],
    ],
    0.84,
    0.055
  );
  rootChildren.push(pushMeshNode("Cab_AeroShell", cabShell, "MAT_PaintWhite"));

  // Lower rocker + dual-tone agency blue lower door band + flared fender arches
  const blueLivery = createMeshBuilder();
  blueLivery.addBox([0, 0.56, 0.55], [0.855, 0.11, 0.62]); // Lower door trim stripe
  blueLivery.addBox([0, 1.88, 0.30], [0.76, 0.045, 0.42]); // Roof accent aero stripe
  blueLivery.addBox([0, 0.78, -1.18], [0.885, 0.065, 1.04]); // Cargo bed lower agency stripe
  blueLivery.addBox([0, 1.08, 1.98], [0.36, 0.035, 0.04]); // Front hood emblem bar
  rootChildren.push(pushMeshNode("Body_BlueLivery", blueLivery, "MAT_AgencyBlue"));

  // Hazardous LPG Safety Orange accents (cage header, reflective corner bumpers & side stripes)
  const safetyOrange = createMeshBuilder();
  safetyOrange.addBox([0, 1.56, -0.14], [0.84, 0.065, 0.045]); // Headboard top caution bar
  safetyOrange.addBox([0.87, 0.70, -1.18], [0.015, 0.025, 0.98]); // Side caution stripe R
  safetyOrange.addBox([-0.87, 0.70, -1.18], [0.015, 0.025, 0.98]); // Side caution stripe L
  safetyOrange.addBox([0, 0.72, -2.23], [0.82, 0.035, 0.02]); // Tailgate caution bar
  rootChildren.push(pushMeshNode("Safety_OrangeAccents", safetyOrange, "MAT_SafetyOrange"));

  // Panoramic Tinted Glass (Windshield, Side Windows, Rear Cab Window)
  const glass = createMeshBuilder();
  // Raked front windshield plane aligned cleanly with cab nose slope
  glass.addBox([0, 1.49, 1.11], [0.74, 0.34, 0.03], [-0.57, 0, 0]);
  // Left & right side cab door windows
  glass.addBox([-0.835, 1.48, 0.44], [0.02, 0.25, 0.40]);
  glass.addBox([0.835, 1.48, 0.44], [0.02, 0.25, 0.40]);
  // Rear cab bulkhead inspection window
  glass.addBox([0, 1.52, -0.095], [0.58, 0.22, 0.02]);
  rootChildren.push(pushMeshNode("Cab_Glass", glass, "MAT_Glass"));

  // Chassis, Wheel Arches, Front Bumper, Honeycomb Grille, Step Bars & Mirrors
  const chassis = createMeshBuilder();
  // Twin heavy longitudinal frame rails
  chassis.addBox([-0.44, 0.42, -0.25], [0.07, 0.08, 1.95]);
  chassis.addBox([0.44, 0.42, -0.25], [0.07, 0.08, 1.95]);
  // Under-bed CNG/tool utility locker
  chassis.addBox([-0.68, 0.42, -0.62], [0.16, 0.14, 0.36]);
  chassis.addBox([0.68, 0.42, -0.62], [0.16, 0.14, 0.36]);
  // Modern sculpted front bumper + air dam
  chassis.addBox([0, 0.41, 2.09], [0.87, 0.13, 0.13]);
  // Front honeycomb grille surround
  chassis.addBox([0, 0.74, 2.09], [0.64, 0.14, 0.05]);
  // Side boarding foot steps
  chassis.addBox([-0.88, 0.35, 0.48], [0.07, 0.03, 0.42]);
  chassis.addBox([0.88, 0.35, 0.48], [0.07, 0.03, 0.42]);
  // Black wheel-arch fender flares (4 corners)
  for (const [fx, fz] of [[-0.85, 1.32], [0.85, 1.32], [-0.85, -1.38], [0.85, -1.38]]) {
    chassis.addBox([fx, 0.72, fz], [0.05, 0.04, 0.32]);
    chassis.addBox([fx, 0.56, fz + 0.34], [0.05, 0.16, 0.04], [0.45, 0, 0]);
    chassis.addBox([fx, 0.56, fz - 0.34], [0.05, 0.16, 0.04], [-0.45, 0, 0]);
  }
  // Wing mirrors + arms
  chassis.addBox([-0.96, 1.34, 0.80], [0.08, 0.025, 0.025]);
  chassis.addBox([0.96, 1.34, 0.80], [0.08, 0.025, 0.025]);
  chassis.addBox([-1.04, 1.36, 0.76], [0.04, 0.11, 0.07]);
  chassis.addBox([1.04, 1.36, 0.76], [0.04, 0.11, 0.07]);
  // Rear bumper & mudflaps
  chassis.addBox([0, 0.39, -2.24], [0.87, 0.08, 0.09]);
  chassis.addBox([-0.79, 0.24, -1.80], [0.14, 0.14, 0.015]);
  chassis.addBox([0.79, 0.24, -1.80], [0.14, 0.14, 0.015]);
  rootChildren.push(pushMeshNode("Chassis_Black", chassis, "MAT_ChassisBlack"));

  // Cargo Floor & Open Steel LPG Cylinder Safety Cage (Floor top at y = 0.665!)
  const cargo = createMeshBuilder();
  cargo.addBox([0, 0.615, -1.18], [0.87, 0.05, 1.05]); // Floor top y = 0.615 + 0.05 = 0.665
  // Low side skirt walls (y = 0.66 to 0.86)
  cargo.addBox([-0.85, 0.77, -1.18], [0.035, 0.11, 1.05]);
  cargo.addBox([0.85, 0.77, -1.18], [0.035, 0.11, 1.05]);
  // Rear tailgate (y = 0.66 to 0.88)
  cargo.addBox([0, 0.77, -2.21], [0.87, 0.11, 0.035]);
  // Protective front headboard behind cab (steel posts + horizontal bars)
  cargo.addBox([-0.83, 1.18, -0.14], [0.035, 0.44, 0.035]);
  cargo.addBox([0.83, 1.18, -0.14], [0.035, 0.44, 0.035]);
  for (const hy of [1.02, 1.24, 1.46]) {
    cargo.addBox([0, hy, -0.14], [0.84, 0.025, 0.025]);
  }
  rootChildren.push(pushMeshNode("Cargo_SteelDeck", cargo, "MAT_BedSteel"));

  // Tubular Chrome LPG Side Safety Guard Rails (keeps all 6 cylinders visibly framed!)
  const safetyCage = createMeshBuilder();
  // Vertical corner & middle cage posts along both sides
  for (const x of [-0.85, 0.85]) {
    for (const z of [-0.66, -1.20, -1.72, -2.20]) {
      safetyCage.addBox([x, 1.08, z], [0.022, 0.23, 0.022]);
    }
    // Dual horizontal stainless safety rails per side
    safetyCage.addBox([x, 1.05, -1.18], [0.022, 0.022, 1.04]);
    safetyCage.addBox([x, 1.29, -1.18], [0.022, 0.022, 1.04]);
  }
  // Silver front skid plate & grille chrome bars
  safetyCage.addBox([0, 0.30, 2.09], [0.52, 0.06, 0.05]);
  safetyCage.addBox([0, 0.78, 2.11], [0.58, 0.015, 0.02]);
  safetyCage.addBox([0, 0.70, 2.11], [0.58, 0.015, 0.02]);
  rootChildren.push(pushMeshNode("Safety_ChromeCage", safetyCage, "MAT_Chrome"));

  // Modern LED DRL Headlights + Bumper Fog Lamps
  const headlights = createMeshBuilder();
  headlights.addBox([-0.64, 0.76, 2.09], [0.16, 0.065, 0.03]);
  headlights.addBox([0.64, 0.76, 2.09], [0.16, 0.065, 0.03]);
  headlights.addBox([-0.64, 0.42, 2.15], [0.09, 0.04, 0.02]);
  headlights.addBox([0.64, 0.42, 2.15], [0.09, 0.04, 0.02]);
  rootChildren.push(pushMeshNode("Headlights_LED", headlights, "MAT_Headlight"));

  // Roof Amber Safety Strobe Lightbar + Side Amber Marker Lamps
  const beacons = createMeshBuilder();
  beacons.addBox([0, 1.96, 0.46], [0.44, 0.04, 0.11]);
  beacons.addBox([-0.87, 0.76, -0.40], [0.015, 0.025, 0.05]);
  beacons.addBox([0.87, 0.76, -0.40], [0.015, 0.025, 0.05]);
  beacons.addBox([-0.87, 0.76, -1.96], [0.015, 0.025, 0.05]);
  beacons.addBox([0.87, 0.76, -1.96], [0.015, 0.025, 0.05]);
  rootChildren.push(pushMeshNode("Roof_SafetyBeacon", beacons, "MAT_AmberBeacon"));

  // LED Tail & Brake Light Clusters
  const taillights = createMeshBuilder();
  taillights.addBox([-0.74, 0.62, -2.235], [0.11, 0.055, 0.02]);
  taillights.addBox([0.74, 0.62, -2.235], [0.11, 0.055, 0.02]);
  taillights.addBox([0, 1.88, -0.12], [0.22, 0.025, 0.02]); // High-mount stop lamp
  rootChildren.push(pushMeshNode("Taillights_LED", taillights, "MAT_Tail"));

  // Commercial Yellow Number Plates (Front & Rear)
  const plates = createMeshBuilder();
  plates.addBox([0, 0.42, 2.165], [0.24, 0.06, 0.01]);
  plates.addBox([0, 0.42, -2.29], [0.24, 0.06, 0.01]);
  rootChildren.push(pushMeshNode("Plates_Yellow", plates, "MAT_PlateYellow"));

  // ── 2. 4 Concentric Wheels Centered at Axle Origin (0,0,0) ───────────────────
  const wheelSpecs = [
    { name: "Wheel_FL", pos: [-0.82, 0.34, 1.32], left: true },
    { name: "Wheel_FR", pos: [0.82, 0.34, 1.32], left: false },
    { name: "Wheel_RL", pos: [-0.82, 0.34, -1.38], left: true },
    { name: "Wheel_RR", pos: [0.82, 0.34, -1.38], left: false },
  ];

  for (const w of wheelSpecs) {
    const childNodes = createWheelChildren(w.name, w.left, pushMeshNode);
    const parentIdx = nodes.length;
    nodes.push({
      name: w.name,
      translation: w.pos,
      children: childNodes,
    });
    rootChildren.push(parentIdx);
  }

  // Root node
  const rootNodeIdx = nodes.length;
  nodes.push({
    name: "BoleroPickup_Root",
    children: rootChildren,
  });

  const binBuffer = Buffer.concat(binaryChunks);
  const gltf = {
    asset: { version: "2.0", generator: "GasAgency Pro Delivery Truck Builder" },
    scene: 0,
    scenes: [{ nodes: [rootNodeIdx] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuffer.length }],
  };

  const jsonStr = JSON.stringify(gltf);
  const jsonPad = (4 - (Buffer.byteLength(jsonStr) % 4)) % 4;
  const jsonChunk = Buffer.concat([Buffer.from(jsonStr, "utf8"), Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binBuffer]);
}

const outPath = path.resolve(process.cwd(), "public/models/bolero-pickup.glb");
const glb = buildModernDeliveryTruckGlb();
fs.writeFileSync(outPath, glb);
console.log(`Generated modern LPG delivery truck GLB: ${outPath} (${(glb.length / 1024).toFixed(1)} KB)`);
