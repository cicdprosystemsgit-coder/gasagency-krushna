"use client";

import { useEffect, useRef, useState } from "react";

export type CylinderVariantId = "domestic" | "commercial" | "mini" | "uv";

interface LandingHeroWebGLStudioProps {
  variant: CylinderVariantId;
  resetCounter: number;
  autoRotate: boolean;
}

interface ParsedPrimitive {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  baseColor: [number, number, number];
  metallic: number;
  roughness: number;
  materialIndex: number;
}

interface GltfPrimitiveJson {
  attributes: { POSITION: number; NORMAL: number; TEXCOORD_0: number };
  indices: number;
  material: number;
}

interface GltfJson {
  accessors: Array<{
    bufferView: number;
    componentType: number;
    count: number;
    type: string;
    byteOffset?: number;
  }>;
  bufferViews: Array<{
    buffer: number;
    byteOffset?: number;
    byteLength: number;
  }>;
  meshes: Array<{ primitives: GltfPrimitiveJson[] }>;
  materials?: Array<{
    pbrMetallicRoughness?: {
      baseColorFactor?: [number, number, number, number];
      metallicFactor?: number;
      roughnessFactor?: number;
    };
  }>;
}

function parseGlbBuffer(arrayBuffer: ArrayBuffer): ParsedPrimitive[] {
  const view = new DataView(arrayBuffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error("Invalid GLB magic header");
  }

  let offset = 12;
  let gltfJson: GltfJson | null = null;
  let binChunk: ArrayBuffer | null = null;

  while (offset < arrayBuffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;

    if (chunkType === 0x4e4f534a) {
      const jsonBytes = new Uint8Array(arrayBuffer, dataStart, chunkLength);
      gltfJson = JSON.parse(new TextDecoder().decode(jsonBytes)) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      binChunk = arrayBuffer.slice(dataStart, dataStart + chunkLength);
    }
    offset = dataStart + chunkLength;
  }

  if (!gltfJson || !binChunk) {
    throw new Error("Incomplete GLB chunks");
  }

  const readAccessor = <T extends Float32Array | Uint16Array>(
    accessorIdx: number,
    ArrayCtor: { new (buf: ArrayBuffer, byteOffset: number, len: number): T }
  ): T => {
    const acc = gltfJson!.accessors[accessorIdx];
    const bv = gltfJson!.bufferViews[acc.bufferView];
    const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const stride =
      acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
    return new ArrayCtor(binChunk!, byteOffset, acc.count * stride);
  };

  const primitives = gltfJson.meshes[0]?.primitives ?? [];
  return primitives.map((prim) => {
    const mat = gltfJson!.materials?.[prim.material]?.pbrMetallicRoughness;
    const base = mat?.baseColorFactor ?? [0.2, 0.45, 0.9, 1];
    return {
      positions: readAccessor(prim.attributes.POSITION, Float32Array),
      normals: readAccessor(prim.attributes.NORMAL, Float32Array),
      uvs: readAccessor(prim.attributes.TEXCOORD_0, Float32Array),
      indices: readAccessor(prim.indices, Uint16Array),
      baseColor: [base[0], base[1], base[2]],
      metallic: mat?.metallicFactor ?? 0.25,
      roughness: mat?.roughnessFactor ?? 0.3,
      materialIndex: prim.material,
    };
  });
}

function createPerspective(fovyRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovyRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function createViewMatrix(yaw: number, pitch: number, dist: number): {
  view: Float32Array;
  camPos: [number, number, number];
} {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);

  // Orbit view: T(0, 0.04, -dist) * Rx(pitch) * Ry(yaw)
  const r00 = cy;
  const r01 = 0;
  const r02 = -sy;

  const r10 = sx * sy;
  const r11 = cx;
  const r12 = sx * cy;

  const r20 = cx * sy;
  const r21 = -sx;
  const r22 = cx * cy;

  const tx = 0;
  const ty = 0.04;
  const tz = -dist;

  // Inverse of T * R maps camera origin (0,0,0) in view space back to world:
  // camWorld = R^T * (-t)
  const camPos: [number, number, number] = [
    -(r00 * tx + r10 * ty + r20 * tz),
    -(r01 * tx + r11 * ty + r21 * tz),
    -(r02 * tx + r12 * ty + r22 * tz),
  ];

  const view = new Float32Array([
    r00, r10, r20, 0,
    r01, r11, r21, 0,
    r02, r12, r22, 0,
    tx, ty, tz, 1,
  ]);

  return { view, camPos };
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uScaleOffset;
uniform float uFloatY;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec2 vUv;

void main() {
  vec3 pos = aPosition;
  // Smooth height / girth scaling anchored around base y = -0.66 for hero body parts
  if (pos.y > -0.665) {
    pos.y = -0.66 + (pos.y + 0.66) * uScaleOffset.y;
  }
  pos.x *= uScaleOffset.x;
  pos.z *= uScaleOffset.z;
  pos.y += uFloatY;

  vec3 norm = normalize(aNormal / max(uScaleOffset, vec3(0.01)));
  vWorldPos = pos;
  vWorldNormal = norm;
  vUv = aUv;
  gl_Position = uProj * uView * vec4(pos, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec2 vUv;

uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform float uMetallic;
uniform float uRoughness;
uniform float uUvGrid;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);

  vec3 albedo = uBaseColor;

  if (uUvGrid > 0.5) {
    // /uv-workflow & /blender-modeler quad grid + seam overlay
    vec2 checker = floor(vUv * vec2(24.0, 14.0));
    float parity = mod(checker.x + checker.y, 2.0);
    vec2 gridDist = abs(fract(vUv * vec2(24.0, 14.0)) - 0.5);
    float wire = smoothstep(0.42, 0.48, max(gridDist.x, gridDist.y));
    vec3 checkBase = mix(albedo * 0.68, albedo * 1.15 + vec3(0.12), parity);
    albedo = mix(checkBase, vec3(0.92, 0.96, 1.0), wire * 0.72);
  }

  // 3-Point Studio Lighting (Key, Cool Fill, Rim)
  vec3 keyDir = normalize(vec3(2.2, 3.2, 2.6));
  vec3 fillDir = normalize(vec3(-2.6, 1.4, 1.6));
  vec3 rimDir = normalize(vec3(-0.3, 2.1, -3.0));

  float ndotlKey = max(dot(N, keyDir), 0.0);
  float ndotlFill = max(dot(N, fillDir), 0.0);
  float ndotlRim = max(dot(N, rimDir), 0.0);

  // Specular highlights (studio softbox reflection)
  vec3 Hkey = normalize(keyDir + V);
  vec3 Hrim = normalize(rimDir + V);
  float shininess = mix(110.0, 18.0, clamp(uRoughness, 0.05, 0.95));
  float specKey = pow(max(dot(N, Hkey), 0.0), shininess) * mix(0.45, 1.15, uMetallic);
  float specRim = pow(max(dot(N, Hrim), 0.0), 28.0) * 0.55;

  // Fresnel edge gleam
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);

  // Hemisphere studio environment bounce
  vec3 hemi = mix(vec3(0.22, 0.27, 0.36), vec3(0.88, 0.93, 1.0), 0.5 + 0.5 * N.y);

  vec3 diffuse = albedo * (hemi * 0.42 + ndotlKey * vec3(1.05, 1.02, 0.98) * 0.88 + ndotlFill * vec3(0.46, 0.65, 0.98) * 0.42);
  vec3 specColor = mix(vec3(1.0), albedo + vec3(0.25), uMetallic);
  vec3 specular = specColor * (specKey + specRim) + vec3(0.45, 0.68, 1.0) * fresnel * (0.28 + 0.32 * uMetallic);

  vec3 color = diffuse + specular;
  // Soft filmic tone map
  color = color / (color + vec3(0.62));
  color = pow(color, vec3(1.0 / 2.2));
  fragColor = vec4(color, 1.0);
}
`;

export function LandingHeroWebGLStudio({
  variant,
  resetCounter,
  autoRotate,
}: LandingHeroWebGLStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  const variantRef = useRef(variant);
  const autoRotateRef = useRef(autoRotate);
  useEffect(() => {
    variantRef.current = variant;
  }, [variant]);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const cameraRef = useRef({
    yaw: 0.42,
    pitch: 0.22,
    velYaw: 0,
    velPitch: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    cameraRef.current.yaw = 0.42;
    cameraRef.current.pitch = 0.22;
    cameraRef.current.velYaw = 0;
    cameraRef.current.velPitch = 0;
  }, [resetCounter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });

    if (!gl) {
      Promise.resolve().then(() => setFallbackActive(true));
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      Promise.resolve().then(() => setFallbackActive(true));
      return;
    }

    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      Promise.resolve().then(() => setFallbackActive(true));
      return;
    }

    const uProj = gl.getUniformLocation(prog, "uProj");
    const uView = gl.getUniformLocation(prog, "uView");
    const uCameraPos = gl.getUniformLocation(prog, "uCameraPos");
    const uBaseColor = gl.getUniformLocation(prog, "uBaseColor");
    const uMetallic = gl.getUniformLocation(prog, "uMetallic");
    const uRoughness = gl.getUniformLocation(prog, "uRoughness");
    const uScaleOffset = gl.getUniformLocation(prog, "uScaleOffset");
    const uFloatY = gl.getUniformLocation(prog, "uFloatY");
    const uUvGrid = gl.getUniformLocation(prog, "uUvGrid");

    interface GpuPrim {
      vao: WebGLVertexArrayObject;
      count: number;
      baseColor: [number, number, number];
      metallic: number;
      roughness: number;
      materialIndex: number;
    }
    const gpuPrims: GpuPrim[] = [];

    const resize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    const startTime = performance.now();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    fetch("/models/gasagency-diorama.glb")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch GLB");
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled) return;
        const parsed = parseGlbBuffer(buf);

        for (const prim of parsed) {
          const vao = gl.createVertexArray()!;
          gl.bindVertexArray(vao);

          const posBuf = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, prim.positions, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

          const normBuf = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
          gl.bufferData(gl.ARRAY_BUFFER, prim.normals, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

          const uvBuf = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
          gl.bufferData(gl.ARRAY_BUFFER, prim.uvs, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

          const idxBuf = gl.createBuffer()!;
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, prim.indices, gl.STATIC_DRAW);

          gpuPrims.push({
            vao,
            count: prim.indices.length,
            baseColor: prim.baseColor,
            metallic: prim.metallic,
            roughness: prim.roughness,
            materialIndex: prim.materialIndex,
          });
        }

        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);

        const render = (now: number) => {
          if (cancelled) return;
          resize();

          const cam = cameraRef.current;
          if (!cam.dragging) {
            if (!reducedMotion && autoRotateRef.current) {
              cam.yaw += 0.0045;
            }
            cam.yaw += cam.velYaw;
            cam.pitch = Math.max(-0.22, Math.min(0.65, cam.pitch + cam.velPitch));
            cam.velYaw *= 0.92;
            cam.velPitch *= 0.92;
          }

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.useProgram(prog);

          const aspect = canvas.width / Math.max(1, canvas.height);
          const proj = createPerspective(0.62, aspect, 0.1, 30);
          const { view, camPos } = createViewMatrix(cam.yaw, cam.pitch, 2.75);

          gl.uniformMatrix4fv(uProj, false, proj);
          gl.uniformMatrix4fv(uView, false, view);
          gl.uniform3fv(uCameraPos, camPos);

          const mode = variantRef.current;
          const elapsed = (now - startTime) * 0.001;
          const idleFloat = reducedMotion ? 0 : Math.sin(elapsed * 1.45) * 0.012;

          for (const gp of gpuPrims) {
            let color: [number, number, number] = gp.baseColor;
            let sx = 1;
            let sy = 1;
            let sz = 1;
            let floatY = 0;

            if (gp.materialIndex === 1 || gp.materialIndex === 2 || gp.materialIndex === 3) {
              // Hero cylinder, collar & brass valve
              floatY = idleFloat;
              if (mode === "commercial") {
                sx = 1.07;
                sy = 1.15;
                sz = 1.07;
                if (gp.materialIndex === 1) color = [0.09, 0.25, 0.68];
              } else if (mode === "mini") {
                sx = 0.88;
                sy = 0.78;
                sz = 0.88;
                if (gp.materialIndex === 1) color = [0.04, 0.56, 0.92];
              }
            } else if (gp.materialIndex === 4) {
              // Companion chibi mini cylinder
              floatY = reducedMotion ? 0 : Math.cos(elapsed * 1.45) * 0.01;
            }

            gl.uniform3f(uBaseColor, color[0], color[1], color[2]);
            gl.uniform1f(uMetallic, gp.metallic);
            gl.uniform1f(uRoughness, gp.roughness);
            gl.uniform3f(uScaleOffset, sx, sy, sz);
            gl.uniform1f(uFloatY, floatY);
            gl.uniform1f(uUvGrid, mode === "uv" ? 1.0 : 0.0);

            gl.bindVertexArray(gp.vao);
            gl.drawElements(gl.TRIANGLES, gp.count, gl.UNSIGNED_SHORT, 0);
          }

          rafId = window.requestAnimationFrame(render);
        };

        rafId = window.requestAnimationFrame(render);
      })
      .catch(() => {
        if (!cancelled) setFallbackActive(true);
      });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  if (fallbackActive) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#EFF5FF] dark:bg-[#0B1222]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/landing/chapters/hero-studio-fallback.jpg"
          alt="GasAgency Pro Indian Depot 3D Showcase"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-label="Interactive 3D LPG cylinder diorama—drag to orbit"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        cameraRef.current.dragging = true;
        cameraRef.current.lastX = e.clientX;
        cameraRef.current.lastY = e.clientY;
        cameraRef.current.velYaw = 0;
        cameraRef.current.velPitch = 0;
      }}
      onPointerMove={(e) => {
        if (!cameraRef.current.dragging) return;
        const dx = e.clientX - cameraRef.current.lastX;
        const dy = e.clientY - cameraRef.current.lastY;
        cameraRef.current.lastX = e.clientX;
        cameraRef.current.lastY = e.clientY;
        cameraRef.current.yaw += dx * 0.011;
        cameraRef.current.pitch = Math.max(
          -0.22,
          Math.min(0.65, cameraRef.current.pitch + dy * 0.008)
        );
        cameraRef.current.velYaw = dx * 0.0025;
        cameraRef.current.velPitch = dy * 0.0018;
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        cameraRef.current.dragging = false;
      }}
      onPointerCancel={() => {
        cameraRef.current.dragging = false;
      }}
      className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
    />
  );
}

