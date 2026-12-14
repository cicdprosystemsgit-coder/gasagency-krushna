import fs from "node:fs";
import path from "node:path";

/**
 * Generates a valid GLTF 2.0 binary (.glb) diorama featuring:
 * - Chamfered studio turntable pedestal
 * - Lathe-contoured 14.2kg hero LPG cylinder with foot ring & curved dome
 * - Top protective collar shroud + 3 support stays
 * - Center brass regulator valve assembly
 * - Companion miniature 5kg chibi-proportioned cylinder
 */

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function createPrimitiveBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  function addLathe(profile, segments = 48, offset = [0, 0, 0], scale = [1, 1, 1]) {
    const baseVertex = positions.length / 3;
    const cols = segments + 1;
    const rows = profile.length;

    // Compute smooth per-profile-ring normals from adjacent profile slopes
    const ringNormals = profile.map(([r, y], i) => {
      const prev = profile[Math.max(0, i - 1)];
      const next = profile[Math.min(rows - 1, i + 1)];
      const dr = next[0] - prev[0];
      const dy = next[1] - prev[1];
      // Outward radial normal is perpendicular to tangent (dr, dy) -> (dy, -dr)
      const [nr, ny] = normalize3(dy, -dr, 0);
      return [nr, ny, r, y];
    });

    for (let i = 0; i < rows; i++) {
      const [nr, ny, r, y] = ringNormals[i];
      const vCoord = i / (rows - 1);
      for (let j = 0; j < cols; j++) {
        const uCoord = j / segments;
        const theta = uCoord * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);

        positions.push(
          offset[0] + r * scale[0] * sinT,
          offset[1] + y * scale[1],
          offset[2] + r * scale[2] * cosT
        );

        const [nx, nny, nz] = normalize3(
          (nr * sinT) / scale[0],
          ny / scale[1],
          (nr * cosT) / scale[2]
        );
        normals.push(nx, nny, nz);
        uvs.push(uCoord, vCoord);
      }
    }

    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < segments; j++) {
        const a = baseVertex + i * cols + j;
        const b = baseVertex + i * cols + (j + 1);
        const c = baseVertex + (i + 1) * cols + j;
        const d = baseVertex + (i + 1) * cols + (j + 1);

        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }
  }

  function addBox(center, halfSize, angleY = 0) {
    const baseVertex = positions.length / 3;
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);

    const rot = ([x, y, z]) => [
      center[0] + x * cosY + z * sinY,
      center[1] + y,
      center[2] - x * sinY + z * cosY,
    ];
    const rotN = ([nx, ny, nz]) => [
      nx * cosY + nz * sinY,
      ny,
      -nx * sinY + nz * cosY,
    ];

    const [hx, hy, hz] = halfSize;
    const faces = [
      { n: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], corners: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], corners: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], corners: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], corners: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];

    const faceUVs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    faces.forEach((face, fIdx) => {
      const start = baseVertex + fIdx * 4;
      const [nx, ny, nz] = rotN(face.n);
      face.corners.forEach((corner, cIdx) => {
        const [px, py, pz] = rot(corner);
        positions.push(px, py, pz);
        normals.push(nx, ny, nz);
        uvs.push(faceUVs[cIdx][0], faceUVs[cIdx][1]);
      });
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    });
  }

  return { addLathe, addBox, positions, normals, uvs, indices };
}

function cylinderBodyProfile(radius = 0.42) {
  // Smooth closed lathe profile from bottom interior -> foot skirt -> lower dome -> body -> top shoulder -> neck bung
  return [
    [0.001, -0.66],
    [0.24, -0.66],
    [0.31, -0.66],
    [0.32, -0.58],
    [0.29, -0.51],
    [radius * 0.84, -0.45],
    [radius * 0.96, -0.36],
    [radius, -0.22],
    [radius, 0.16],
    [radius * 0.96, 0.30],
    [radius * 0.82, 0.39],
    [radius * 0.56, 0.45],
    [0.10, 0.47],
    [0.09, 0.51],
    [0.001, 0.51],
  ];
}

function collarRingProfile() {
  // Protective hollow steel guard ring around top valve
  return [
    [0.20, 0.56],
    [0.23, 0.56],
    [0.24, 0.58],
    [0.24, 0.67],
    [0.22, 0.69],
    [0.19, 0.69],
    [0.18, 0.67],
    [0.18, 0.58],
    [0.20, 0.56],
  ];
}

function valveProfile() {
  return [
    [0.001, 0.50],
    [0.048, 0.50],
    [0.048, 0.55],
    [0.068, 0.56],
    [0.068, 0.59],
    [0.032, 0.60],
    [0.032, 0.625],
    [0.075, 0.63],
    [0.075, 0.655],
    [0.001, 0.66],
  ];
}

function pedestalProfile() {
  return [
    [0.001, -0.78],
    [0.98, -0.78],
    [1.02, -0.75],
    [1.02, -0.69],
    [0.97, -0.66],
    [0.001, -0.66],
  ];
}

function buildGlb() {
  // Primitive 0: Slate Turntable Pedestal
  const ped = createPrimitiveBuilder();
  ped.addLathe(pedestalProfile(), 64);

  // Primitive 1: Hero 14.2kg LPG Cylinder Body
  const heroBody = createPrimitiveBuilder();
  heroBody.addLathe(cylinderBodyProfile(0.42), 56, [0.12, 0, 0.04]);

  // Primitive 2: Protective Guard Ring + 3 Support Stays
  const collar = createPrimitiveBuilder();
  collar.addLathe(collarRingProfile(), 48, [0.12, 0, 0.04]);
  for (let k = 0; k < 3; k++) {
    const ang = (k * Math.PI * 2) / 3 + 0.3;
    const rad = 0.21;
    collar.addBox(
      [0.12 + rad * Math.sin(ang), 0.51, 0.04 + rad * Math.cos(ang)],
      [0.018, 0.075, 0.025],
      ang
    );
  }

  // Primitive 3: Brass Top Valve
  const valve = createPrimitiveBuilder();
  valve.addLathe(valveProfile(), 32, [0.12, 0, 0.04]);

  // Primitive 4: Chibi 5kg Mini Companion Cylinder + Guard Collar + Mini Valve
  const miniBody = createPrimitiveBuilder();
  miniBody.addLathe(cylinderBodyProfile(0.39), 44, [-0.52, -0.17, 0.22], [0.64, 0.74, 0.64]);
  miniBody.addLathe(collarRingProfile(), 32, [-0.52, -0.17, 0.22], [0.64, 0.74, 0.64]);
  miniBody.addLathe(valveProfile(), 24, [-0.52, -0.17, 0.22], [0.64, 0.74, 0.64]);

  const builders = [
    { name: "Pedestal", builder: ped, material: 0 },
    { name: "HeroCylinder", builder: heroBody, material: 1 },
    { name: "HeroCollar", builder: collar, material: 2 },
    { name: "BrassValve", builder: valve, material: 3 },
    { name: "MiniCompanion", builder: miniBody, material: 4 },
  ];

  // Pack all typed arrays into single binary buffer with 4-byte alignment
  const binaryChunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const primitives = [];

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

  for (const item of builders) {
    const posArr = new Float32Array(item.builder.positions);
    const normArr = new Float32Array(item.builder.normals);
    const uvArr = new Float32Array(item.builder.uvs);
    const idxArr = new Uint16Array(item.builder.indices);

    const posView = appendBuffer(posArr, 34962);
    const normView = appendBuffer(normArr, 34962);
    const uvView = appendBuffer(uvArr, 34962);
    const idxView = appendBuffer(idxArr, 34963);

    const { min, max } = computeMinMaxVec3(posArr);
    const vertCount = posArr.length / 3;

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: vertCount,
      type: "VEC3",
      min,
      max,
    });

    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: vertCount,
      type: "VEC3",
    });

    const uvAcc = accessors.length;
    accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: vertCount,
      type: "VEC2",
    });

    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123,
      count: idxArr.length,
      type: "SCALAR",
    });

    primitives.push({
      attributes: {
        POSITION: posAcc,
        NORMAL: normAcc,
        TEXCOORD_0: uvAcc,
      },
      indices: idxAcc,
      material: item.material,
    });
  }

  const binBuffer = Buffer.concat(binaryChunks);

  const gltfJson = {
    asset: {
      version: "2.0",
      generator: "GasAgency Pro Procedural GLB Studio",
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "GasAgencyCylinderDiorama" }],
    meshes: [{ name: "DioramaMesh", primitives }],
    materials: [
      {
        name: "SlatePedestal",
        pbrMetallicRoughness: {
          baseColorFactor: [0.11, 0.16, 0.24, 1.0],
          metallicFactor: 0.25,
          roughnessFactor: 0.45,
        },
      },
      {
        name: "CylinderEnamelRoyalBlue",
        pbrMetallicRoughness: {
          baseColorFactor: [0.145, 0.388, 0.922, 1.0],
          metallicFactor: 0.22,
          roughnessFactor: 0.28,
        },
      },
      {
        name: "CollarBrushedSteel",
        pbrMetallicRoughness: {
          baseColorFactor: [0.82, 0.87, 0.94, 1.0],
          metallicFactor: 0.72,
          roughnessFactor: 0.24,
        },
      },
      {
        name: "BrassValve",
        pbrMetallicRoughness: {
          baseColorFactor: [0.96, 0.62, 0.043, 1.0],
          metallicFactor: 0.85,
          roughnessFactor: 0.22,
        },
      },
      {
        name: "MiniCylinderSky",
        pbrMetallicRoughness: {
          baseColorFactor: [0.055, 0.647, 0.914, 1.0],
          metallicFactor: 0.18,
          roughnessFactor: 0.32,
        },
      },
    ],
    buffers: [{ byteLength: binBuffer.length }],
    bufferViews,
    accessors,
  };

  const jsonText = JSON.stringify(gltfJson);
  const rawJsonBuf = Buffer.from(jsonText, "utf8");
  const jsonPad = (4 - (rawJsonBuf.length % 4)) % 4;
  const jsonChunkBuf = Buffer.concat([rawJsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunkBuf.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunkBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  const finalGlb = Buffer.concat([header, jsonHeader, jsonChunkBuf, binHeader, binBuffer]);
  const outPath = path.join(process.cwd(), "public", "models", "gasagency-diorama.glb");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, finalGlb);
  console.log(`Generated ${outPath} (${finalGlb.length} bytes, ${primitives.length} primitives)`);
}

buildGlb();

