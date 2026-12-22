import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const SRC_GLB = path.join(ROOT, 'donky new.glb');
const OUT_GLB = path.join(ROOT, 'public/models/donkey.glb');
const TMP_RAW_JPG = '/tmp/donkey_src_raw.jpg';
const TMP_OPT_JPG = '/tmp/donkey_src_1024.jpg';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function pad4(buf, padByte = 0x00) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem, padByte)]);
}

function main() {
  if (!fs.existsSync(SRC_GLB)) {
    throw new Error(`Missing source file: ${SRC_GLB}`);
  }

  const src = fs.readFileSync(SRC_GLB);
  const magic = src.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('Invalid GLB header');

  const jsonLen = src.readUInt32LE(12);
  const gltf = JSON.parse(src.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = src.readUInt32LE(binStart - 4);
  const srcBin = src.subarray(binStart, binStart + binLen);

  const mesh = gltf.meshes[0];
  const prim = mesh.primitives[0];

  const getViewBuf = (accIdx) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    return { acc, buf: Buffer.from(srcBin.subarray(start, start + bv.byteLength - (acc.byteOffset || 0))) };
  };

  const posInfo = getViewBuf(prim.attributes.POSITION);
  const normInfo = getViewBuf(prim.attributes.NORMAL);
  const uvInfo = getViewBuf(prim.attributes.TEXCOORD_0);
  const idxInfo = getViewBuf(prim.indices);
  const vertCount = posInfo.acc.count;

  // Extract & optimize texture (4096x4096 3.2MB -> 1024x1024 crisp JPEG ~220KB)
  const imgInfo = gltf.images[0];
  const imgBv = gltf.bufferViews[imgInfo.bufferView];
  const rawImgBuf = srcBin.subarray(imgBv.byteOffset || 0, (imgBv.byteOffset || 0) + imgBv.byteLength);
  fs.writeFileSync(TMP_RAW_JPG, rawImgBuf);
  try {
    execFileSync('convert', [TMP_RAW_JPG, '-resize', '1024x1024', '-quality', '86', '-strip', TMP_OPT_JPG]);
  } catch {
    execFileSync('ffmpeg', ['-y', '-i', TMP_RAW_JPG, '-vf', 'scale=1024:1024', '-q:v', '4', TMP_OPT_JPG]);
  }
  const optImgBuf = fs.readFileSync(TMP_OPT_JPG);

  // Anatomical joint definitions (world/model coordinates, Y-up, facing +Z, +X = character LEFT)
  const BONES = [
    { name: 'Hips',          parent: -1, pos: [ 0.000, 0.340,  0.000] }, // 0
    { name: 'Spine',         parent:  0, pos: [ 0.000, 0.440,  0.000] }, // 1
    { name: 'Chest',         parent:  1, pos: [ 0.000, 0.520,  0.008] }, // 2
    { name: 'Neck',          parent:  2, pos: [ 0.000, 0.595,  0.025] }, // 3
    { name: 'Head',          parent:  3, pos: [ 0.000, 0.720,  0.060] }, // 4
    { name: 'Jaw',           parent:  4, pos: [ 0.000, 0.672,  0.145] }, // 5
    { name: 'Ear_L',         parent:  4, pos: [ 0.095, 0.890,  0.080] }, // 6
    { name: 'Ear_R',         parent:  4, pos: [-0.095, 0.890,  0.080] }, // 7
    { name: 'Tail',          parent:  0, pos: [ 0.000, 0.300, -0.105] }, // 8
    { name: 'LeftUpperArm',  parent:  2, pos: [ 0.130, 0.545,  0.005] }, // 9
    { name: 'LeftForearm',   parent:  9, pos: [ 0.250, 0.548,  0.004] }, // 10
    { name: 'LeftHand',      parent: 10, pos: [ 0.350, 0.545,  0.010] }, // 11
    { name: 'RightUpperArm', parent:  2, pos: [-0.130, 0.545,  0.005] }, // 12
    { name: 'RightForearm',  parent: 12, pos: [-0.250, 0.548,  0.004] }, // 13
    { name: 'RightHand',     parent: 13, pos: [-0.350, 0.545,  0.010] }, // 14
    { name: 'RightFinger',   parent: 14, pos: [-0.415, 0.545,  0.014] }, // 15
    { name: 'LeftUpperLeg',  parent:  0, pos: [ 0.075, 0.330,  0.005] }, // 16
    { name: 'LeftLowerLeg',  parent: 16, pos: [ 0.078, 0.170,  0.005] }, // 17
    { name: 'LeftFoot',      parent: 17, pos: [ 0.088, 0.045,  0.025] }, // 18
    { name: 'RightUpperLeg', parent:  0, pos: [-0.075, 0.330,  0.005] }, // 19
    { name: 'RightLowerLeg', parent: 19, pos: [-0.078, 0.170,  0.005] }, // 20
    { name: 'RightFoot',     parent: 20, pos: [-0.088, 0.045,  0.025] }, // 21
  ];

  // Build JOINTS_0 (UNSIGNED_BYTE VEC4) and WEIGHTS_0 (FLOAT VEC4) with smooth anatomical blending
  const jointsBuf = Buffer.alloc(vertCount * 4);
  const weightsBuf = Buffer.alloc(vertCount * 16);

  const B_HIPS = 0;
  const B_SPINE = 1;
  const B_CHEST = 2;
  const B_NECK = 3;
  const B_HEAD = 4;
  const B_JAW = 5;
  const B_EAR_L = 6;
  const B_EAR_R = 7;
  const B_TAIL = 8;
  const B_LUA = 9;
  const B_LFA = 10;
  const B_LH = 11;
  const B_RUA = 12;
  const B_RFA = 13;
  const B_RH = 14;
  const B_LUL = 16;
  const B_LLL = 17;
  const B_LF = 18;
  const B_RUL = 19;
  const B_RLL = 20;
  const B_RF = 21;

  for (let i = 0; i < vertCount; i++) {
    const x = posInfo.buf.readFloatLE(i * 12);
    const y = posInfo.buf.readFloatLE(i * 12 + 4);
    const z = posInfo.buf.readFloatLE(i * 12 + 8);
    const ax = Math.abs(x);

    const wMap = new Map();
    const addW = (b, w) => {
      if (w <= 0.0001) return;
      wMap.set(b, (wMap.get(b) || 0) + w);
    };

    // 1. Tail region (sticks cleanly backward behind pelvis)
    const isTail = smoothstep(-0.10, -0.15, z) * (1 - smoothstep(0.32, 0.37, y)) * (1 - smoothstep(0.09, 0.14, ax));
    if (isTail > 0.001) {
      addW(B_TAIL, isTail);
    }

    // 2. Arms (T-pose horizontal arms around y=0.545, |x| > 0.115)
    const armYMask = smoothstep(0.47, 0.50, y) * (1 - smoothstep(0.59, 0.62, y));
    const armXMask = smoothstep(0.105, 0.155, ax);
    const armWeight = armYMask * armXMask * (1 - isTail);
    if (armWeight > 0.001) {
      const isLeft = x >= 0;
      const ua = isLeft ? B_LUA : B_RUA;
      const fa = isLeft ? B_LFA : B_RFA;
      const hd = isLeft ? B_LH : B_RH;
      const tForearm = smoothstep(0.22, 0.28, ax);
      const tHand = smoothstep(0.325, 0.37, ax);
      const wUA = (1 - tForearm);
      const wFA = tForearm * (1 - tHand);
      const wH = tHand;
      addW(ua, armWeight * wUA);
      addW(fa, armWeight * wFA);
      addW(hd, armWeight * wH);
    }

    // 3. Remaining body (torso / legs / neck / head / jaw / ears)
    const bodyWeight = Math.max(0, 1 - isTail - armWeight);
    if (bodyWeight > 0.001) {
      if (y < 0.345) {
        // Legs (left vs right smoothly blended near midline at crotch y~0.33)
        const rightBlend = smoothstep(-0.028, 0.028, x); // 1 = left (+X), 0 = right (-X)
        const hipBlend = smoothstep(0.29, 0.345, y);
        const legWeight = bodyWeight * (1 - hipBlend * 0.5);
        const pelvisWeight = bodyWeight - legWeight;
        addW(B_HIPS, pelvisWeight);

        const kneeT = smoothstep(0.14, 0.20, y); // 1 = upper leg, 0 = lower leg
        const footT = smoothstep(0.03, 0.075, y); // 1 = lower leg, 0 = foot

        const wUL = kneeT;
        const wLL = (1 - kneeT) * footT;
        const wF = (1 - kneeT) * (1 - footT);

        addW(B_LUL, legWeight * rightBlend * wUL);
        addW(B_LLL, legWeight * rightBlend * wLL);
        addW(B_LF,  legWeight * rightBlend * wF);

        addW(B_RUL, legWeight * (1 - rightBlend) * wUL);
        addW(B_RLL, legWeight * (1 - rightBlend) * wLL);
        addW(B_RF,  legWeight * (1 - rightBlend) * wF);
      } else if (y < 0.575) {
        // Pelvis -> Spine -> Chest
        const tSpine = smoothstep(0.36, 0.45, y);
        const tChest = smoothstep(0.46, 0.54, y);
        addW(B_HIPS, bodyWeight * (1 - tSpine));
        addW(B_SPINE, bodyWeight * tSpine * (1 - tChest));
        addW(B_CHEST, bodyWeight * tChest);
      } else {
        // Neck -> Head + Jaw + Ears
        const tHead = smoothstep(0.575, 0.65, y);
        const neckW = bodyWeight * (1 - tHead);
        const headTotal = bodyWeight * tHead;
        addW(B_NECK, neckW * 0.85);
        addW(B_CHEST, neckW * 0.15);

        // Tall ears above y = 0.89
        const earBase = smoothstep(0.875, 0.925, y) * smoothstep(0.055, 0.11, ax);
        const earW = headTotal * earBase;
        if (earW > 0.001) {
          addW(x >= 0 ? B_EAR_L : B_EAR_R, earW);
        }

        // Lower jaw / chin on front snout for talking lip-sync
        const jawMaskZ = smoothstep(0.115, 0.195, z);
        const jawMaskTop = 1 - smoothstep(0.658, 0.688, y);
        const jawMaskBot = smoothstep(0.585, 0.618, y);
        const jawMaskX = 1 - smoothstep(0.085, 0.125, ax);
        const jawW = (headTotal - earW) * jawMaskZ * jawMaskTop * jawMaskBot * jawMaskX;

        if (jawW > 0.001) {
          addW(B_JAW, jawW);
        }
        addW(B_HEAD, Math.max(0, headTotal - earW - jawW));
      }
    }

    // Pick top 4 weights and normalize strictly to 1.0
    const sorted = Array.from(wMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    let sum = sorted.reduce((s, [, w]) => s + w, 0);
    if (sum <= 0.0001) {
      sorted.length = 0;
      sorted.push([B_HIPS, 1]);
      sum = 1;
    }

    for (let k = 0; k < 4; k++) {
      const pair = sorted[k];
      jointsBuf.writeUInt8(pair ? pair[0] : 0, i * 4 + k);
      weightsBuf.writeFloatLE(pair ? pair[1] / sum : 0, i * 16 + k * 4);
    }
  }

  // Inverse Bind Matrices (identity rotation, pure negative world translation)
  const ibmBuf = Buffer.alloc(BONES.length * 64);
  for (let i = 0; i < BONES.length; i++) {
    const [bx, by, bz] = BONES[i].pos;
    // Column-major 4x4 identity with translation = (-bx, -by, -bz)
    const m = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      -bx, -by, -bz, 1,
    ];
    for (let c = 0; c < 16; c++) {
      ibmBuf.writeFloatLE(m[c], i * 64 + c * 4);
    }
  }

  // Assemble aligned BIN chunk
  const parts = [];
  let cursor = 0;
  const pushPart = (rawBuf) => {
    const padded = pad4(rawBuf, 0x00);
    const offset = cursor;
    const length = rawBuf.length;
    parts.push(padded);
    cursor += padded.length;
    return { byteOffset: offset, byteLength: length };
  };

  const bvPos = pushPart(posInfo.buf);
  const bvNorm = pushPart(normInfo.buf);
  const bvUv = pushPart(uvInfo.buf);
  const bvIdx = pushPart(idxInfo.buf);
  const bvJoints = pushPart(jointsBuf);
  const bvWeights = pushPart(weightsBuf);
  const bvIbm = pushPart(ibmBuf);
  const bvImg = pushPart(optImgBuf);

  const binBuf = Buffer.concat(parts);

  // Node layout:
  // 0: Donkey_Root (empty group containing Hips and the SkinnedMesh)
  // 1: Donkey_Mesh (skinned mesh referencing skin 0)
  // 2..(2 + BONES.length - 1): bone nodes in order
  const boneNodeStart = 2;
  const nodes = [
    { name: 'Donkey_Rig_Tpose', children: [1, boneNodeStart] },
    { name: 'Donkey_SkinnedMesh', mesh: 0, skin: 0 },
  ];

  for (let i = 0; i < BONES.length; i++) {
    const b = BONES[i];
    const children = [];
    for (let j = 0; j < BONES.length; j++) {
      if (BONES[j].parent === i) children.push(boneNodeStart + j);
    }
    const parentPos = b.parent >= 0 ? BONES[b.parent].pos : [0, 0, 0];
    const node = {
      name: b.name,
      translation: [
        +(b.pos[0] - parentPos[0]).toFixed(5),
        +(b.pos[1] - parentPos[1]).toFixed(5),
        +(b.pos[2] - parentPos[2]).toFixed(5),
      ],
    };
    if (children.length > 0) node.children = children;
    nodes.push(node);
  }

  const outGltf = {
    asset: {
      version: '2.0',
      generator: 'TALK3D Donkey Auto-Rigger v1.0',
    },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes,
    skins: [
      {
        name: 'DonkeySkeleton',
        skeleton: boneNodeStart,
        joints: BONES.map((_, i) => boneNodeStart + i),
        inverseBindMatrices: 6,
      },
    ],
    meshes: [
      {
        name: 'DonkeyMesh',
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
              TEXCOORD_0: 2,
              JOINTS_0: 4,
              WEIGHTS_0: 5,
            },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'DonkeyMaterial',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.0,
          roughnessFactor: 0.84,
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ bufferView: 7, mimeType: 'image/jpeg', name: 'DonkeyAlbedo1024' }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertCount,
        type: 'VEC3',
        min: posInfo.acc.min,
        max: posInfo.acc.max,
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: vertCount,
        type: 'VEC3',
      },
      {
        bufferView: 2,
        componentType: 5126,
        count: vertCount,
        type: 'VEC2',
      },
      {
        bufferView: 3,
        componentType: idxInfo.acc.componentType,
        count: idxInfo.acc.count,
        type: 'SCALAR',
      },
      {
        bufferView: 4,
        componentType: 5121,
        count: vertCount,
        type: 'VEC4',
      },
      {
        bufferView: 5,
        componentType: 5126,
        count: vertCount,
        type: 'VEC4',
      },
      {
        bufferView: 6,
        componentType: 5126,
        count: BONES.length,
        type: 'MAT4',
      },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: bvPos.byteOffset, byteLength: bvPos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: bvNorm.byteOffset, byteLength: bvNorm.byteLength, target: 34962 },
      { buffer: 0, byteOffset: bvUv.byteOffset, byteLength: bvUv.byteLength, target: 34962 },
      { buffer: 0, byteOffset: bvIdx.byteOffset, byteLength: bvIdx.byteLength, target: 34963 },
      { buffer: 0, byteOffset: bvJoints.byteOffset, byteLength: bvJoints.byteLength, target: 34962 },
      { buffer: 0, byteOffset: bvWeights.byteOffset, byteLength: bvWeights.byteLength, target: 34962 },
      { buffer: 0, byteOffset: bvIbm.byteOffset, byteLength: bvIbm.byteLength },
      { buffer: 0, byteOffset: bvImg.byteOffset, byteLength: bvImg.byteLength },
    ],
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonBuf = pad4(Buffer.from(JSON.stringify(outGltf), 'utf8'), 0x20);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);          // version 2
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // BIN

  const outBuf = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, outBuf);

  console.log(
    `Rigged donkey.glb written: ${(outBuf.length / 1024).toFixed(1)} KB ` +
    `(vertices=${vertCount}, tris=${Math.floor(idxInfo.acc.count / 3)}, bones=${BONES.length}, ` +
    `texture=${(optImgBuf.length / 1024).toFixed(1)} KB)`
  );
}

main();
