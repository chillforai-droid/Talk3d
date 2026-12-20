import * as THREE from 'three';

/**
 * Vertex-sculpted Pixar-style stylized human head.
 * Oriented facing +Z with UV center (u=0.5, v=0.5) placed cleanly on the face front.
 */
export function createPixarHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.32, 64, 48);
  geo.rotateY(-Math.PI * 0.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    x *= 0.95;
    y *= 1.05;
    z *= 0.95;

    const absX = Math.abs(x);

    if (y > 0.08) {
      const crownT = Math.min(1, (y - 0.08) / 0.26);
      x *= 1 + Math.sin(crownT * Math.PI) * 0.035;
      z *= 1 + (z < 0 ? 0.06 * crownT : 0.01 * crownT);
    }

    // Soft full rounded cheeks
    if (z > 0.0) {
      const cheekY = Math.exp(-Math.pow((y + 0.048) / 0.088, 2));
      const cheekX = Math.exp(-Math.pow((absX - 0.14) / 0.09, 2));
      const cheekZ = Math.max(0, Math.min(1, z / 0.24));
      const bulge = cheekY * cheekX * cheekZ;
      x += Math.sign(x) * bulge * 0.030;
      z += bulge * 0.022;
    }

    // Gentle eye socket recess
    if (z > 0.10) {
      const sockY = Math.exp(-Math.pow((y - 0.038) / 0.075, 2));
      const sockX = Math.exp(-Math.pow((absX - 0.106) / 0.072, 2));
      z -= sockY * sockX * 0.024;
    }

    // Appealing youthful tapered jawline & soft rounded chin
    if (y < -0.05) {
      const jawT = Math.min(1, (-0.05 - y) / 0.29);
      const narrow = 1 - Math.pow(jawT, 1.35) * 0.34;
      x *= narrow;
      if (z > 0) {
        z += Math.sin(jawT * Math.PI * 0.72) * 0.022;
      } else {
        z *= 1 - jawT * 0.22;
      }
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom tapered, sculpted wavy hair lock swept smoothly along a CatmullRomCurve3.
 */
export function createSculptedHairLock(
  points: THREE.Vector3[],
  widthStart: number,
  widthEnd: number,
  thicknessRatio = 0.76,
  tubularSegments = 20,
  radialSegments = 12
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Plush full rounded curl body tapering softly near tip
    const body = Math.sin(Math.pow(t, 0.52) * Math.PI * 0.95);
    const baseRadius = THREE.MathUtils.lerp(widthStart, widthEnd, t);
    const rW = Math.max(0.010, baseRadius * (0.65 + 0.48 * body) * (1 - Math.pow(t, 3.0) * 0.6));
    const rT = Math.max(0.008, rW * thicknessRatio);

    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const vx = p.x + N.x * cosT * rW + B.x * sinT * rT;
      const vy = p.y + N.y * cosT * rW + B.y * sinT * rT;
      const vz = p.z + N.z * cosT * rW + B.z * sinT * rT;

      vertices.push(vx, vy, vz);
      uvs.push(v, t);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stylized tapered curved eyebrow geometry with rounded ends.
 */
export function createEyebrowGeometry(
  length = 0.128,
  height = 0.034,
  depth = 0.025
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-length * 0.5, -0.007, -0.012),
    new THREE.Vector3(-length * 0.12, 0.014, 0.010),
    new THREE.Vector3(length * 0.25, 0.010, 0.008),
    new THREE.Vector3(length * 0.5, -0.009, -0.014),
  ]);

  const tubularSegments = 16;
  const radialSegments = 10;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const taper = Math.sin(t * Math.PI);
    const rH = Math.max(0.005, height * 0.5 * (0.45 + 0.7 * Math.pow(taper, 0.6) * (1.08 - t * 0.26)));
    const rD = Math.max(0.005, depth * 0.5 * (0.48 + 0.62 * taper));

    for (let j = 0; j <= radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const vx = p.x + N.x * Math.cos(theta) * rD + B.x * Math.sin(theta) * rH;
      const vy = p.y + N.y * Math.cos(theta) * rD + B.y * Math.sin(theta) * rH;
      const vz = p.z + N.z * Math.cos(theta) * rD + B.z * Math.sin(theta) * rH;
      vertices.push(vx, vy, vz);
      uvs.push(t, j / radialSegments);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Clean closed D-shaped smile cavity geometry curving smoothly over rounded cheeks.
 */
export function createSmileCavityGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.088, 0.022);
  shape.quadraticCurveTo(0, 0.032, 0.088, 0.022);
  shape.quadraticCurveTo(0.084, -0.068, 0, -0.072);
  shape.quadraticCurveTo(-0.084, -0.068, -0.088, 0.022);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geo.translate(0, 0, -0.01);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 1.45);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createUpperTeethGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.072, 0.021);
  shape.quadraticCurveTo(0, 0.029, 0.072, 0.021);
  shape.quadraticCurveTo(0.066, -0.005, 0, -0.007);
  shape.quadraticCurveTo(-0.066, -0.005, -0.072, 0.021);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 3,
    curveSegments: 20,
  });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 1.45);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createTongueGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.056, -0.044);
  shape.quadraticCurveTo(0, -0.014, 0.056, -0.044);
  shape.quadraticCurveTo(0.048, -0.064, 0, -0.066);
  shape.quadraticCurveTo(-0.048, -0.064, -0.056, -0.044);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.003,
    bevelSegments: 3,
    curveSegments: 16,
  });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 1.45);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight rounded kangaroo pocket matched cleanly outside the hoodie belly radius
 * (gentle curvature, thicker extrusion — ZERO Z-fighting poke-through!).
 */
export function createKangarooPocketGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, 0.068);
  shape.lineTo(0.14, 0.068);
  shape.quadraticCurveTo(0.172, -0.01, 0.19, -0.07);
  shape.quadraticCurveTo(0.19, -0.09, 0.17, -0.09);
  shape.lineTo(-0.17, -0.09);
  shape.quadraticCurveTo(-0.19, -0.09, -0.19, -0.07);
  shape.quadraticCurveTo(-0.172, -0.01, -0.14, 0.068);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 4,
  });
  // Match gentle curve of torso without dipping backward into belly!
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 0.65);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createTorsoGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.245, -0.34),
    new THREE.Vector2(0.275, -0.26),
    new THREE.Vector2(0.265, -0.06),
    new THREE.Vector2(0.295, 0.12),
    new THREE.Vector2(0.325, 0.25),
    new THREE.Vector2(0.275, 0.33),
    new THREE.Vector2(0.155, 0.36),
    new THREE.Vector2(0.0, 0.36),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.scale(1.06, 1.0, 0.80);
  geo.computeVertexNormals();
  return geo;
}

export function createPlinthGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.06, 0.0),
    new THREE.Vector2(1.06, 0.03),
    new THREE.Vector2(1.01, 0.075),
    new THREE.Vector2(0.95, 0.085),
    new THREE.Vector2(0.94, 0.115),
    new THREE.Vector2(0.91, 0.12),
    new THREE.Vector2(0.0, 0.12),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.computeVertexNormals();
  return geo;
}

export function createJhumkaGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.032, 0.012),
    new THREE.Vector2(0.025, 0.028),
    new THREE.Vector2(0.016, 0.042),
    new THREE.Vector2(0.008, 0.052),
    new THREE.Vector2(0.001, 0.055),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return geo;
}

export function createMustacheWingGeometry(isRight: boolean, thick: number): THREE.BufferGeometry {
  const dir = isRight ? 1 : -1;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(dir * 0.0, 0.006, 0.016),
    new THREE.Vector3(dir * 0.042, 0.002, 0.012),
    new THREE.Vector3(dir * 0.085, -0.012, -0.006),
    new THREE.Vector3(dir * 0.118, 0.008, -0.018),
  ]);
  return createSculptedHairLock(curve.points, thick, thick * 0.28, 0.85, 16, 10);
}

export interface HandRig {
  root: THREE.Group;
  fingers: THREE.Group[];
  thumb: THREE.Group;
}

export function createStylizedHand(
  side: 'left' | 'right',
  skinMat: THREE.Material
): HandRig {
  const dir = side === 'right' ? -1 : 1;
  const root = new THREE.Group();

  // Slightly larger welcoming Pixar palm
  const palmGeo = new THREE.SphereGeometry(0.076, 24, 18);
  palmGeo.scale(0.98, 1.08, 0.44);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(0, 0.036, 0);
  palm.castShadow = true;
  root.add(palm);

  const padGeo = new THREE.SphereGeometry(0.044, 16, 12);
  const pad = new THREE.Mesh(padGeo, skinMat);
  pad.position.set(dir * -0.040, 0.016, 0.012);
  root.add(pad);

  const fingerSpecs = [
    { x: dir * -0.042, y: 0.098, len: 0.088, r: 0.0185 }, // index
    { x: dir * -0.014, y: 0.105, len: 0.096, r: 0.019 }, // middle
    { x: dir * 0.015, y: 0.099, len: 0.089, r: 0.018 }, // ring
    { x: dir * 0.044, y: 0.087, len: 0.072, r: 0.016 }, // pinky
  ];

  const fingers: THREE.Group[] = [];
  fingerSpecs.forEach((spec) => {
    const fGroup = new THREE.Group();
    fGroup.position.set(spec.x, spec.y, 0);

    const segGeo = new THREE.CapsuleGeometry(spec.r, spec.len * 0.62, 6, 12);
    const segMesh = new THREE.Mesh(segGeo, skinMat);
    segMesh.position.y = spec.len * 0.42;
    segMesh.castShadow = true;
    fGroup.add(segMesh);

    root.add(fGroup);
    fingers.push(fGroup);
  });

  const thumb = new THREE.Group();
  thumb.position.set(dir * -0.066, 0.036, 0.016);
  const thumbGeo = new THREE.CapsuleGeometry(0.022, 0.050, 6, 12);
  const thumbMesh = new THREE.Mesh(thumbGeo, skinMat);
  thumbMesh.position.set(dir * -0.015, 0.032, 0.008);
  thumbMesh.rotation.z = dir * 0.46;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}
