import * as THREE from 'three';

type DisposableRes = { dispose: () => void };

export interface SceneEnvironment3DHandle {
  group: THREE.Group;
  update: (backgroundId: string, timeSec: number, hideProps?: boolean, isDuet?: boolean) => void;
  dispose: () => void;
}

function makePatternTexture(
  mode: 'charpai-rope' | 'brick' | 'rug' | 'quilt' | 'wood',
  track: <T extends DisposableRes>(r: T) => T
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (mode === 'charpai-rope') {
    ctx.fillStyle = '#B47B44';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#E5B887';
    ctx.lineWidth = 7;
    for (let i = -256; i < 512; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 256, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
    ctx.strokeStyle = '#784A21';
    ctx.lineWidth = 2;
    for (let i = -256; i < 512; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i + 6, 0);
      ctx.lineTo(i + 262, 256);
      ctx.stroke();
    }
  } else if (mode === 'brick') {
    ctx.fillStyle = '#C8B8A2';
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8;
    const rowH = 256 / rows;
    const brickW = 64;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const off = (r % 2) * (brickW * 0.5);
      for (let x = -brickW; x < 256 + brickW; x += brickW) {
        ctx.fillStyle = (r + Math.floor(x / brickW)) % 2 === 0 ? '#A5462B' : '#963A22';
        ctx.fillRect(x + off + 3, y + 3, brickW - 6, rowH - 6);
      }
    }
  } else if (mode === 'rug') {
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, 224, 224);
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, 192, 192);
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.arc(128, 128, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(128, 128, 20, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'quilt') {
    ctx.fillStyle = '#DB2777';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#FBCFE8';
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        if (((x + y) / 32) % 2 === 0) {
          ctx.fillRect(x + 4, y + 4, 24, 24);
        }
      }
    }
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 240);
  } else {
    ctx.fillStyle = '#6D3B19';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 3;
    for (let y = 10; y < 256; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + 6, 170, y - 6, 256, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return track(tex);
}

/**
 * Builds grounded 3D scenic furniture & set pieces inside the WebGL scene
 * (Charpai cot, Wooden Palang bed, Brick Chabutra + Banyan, Green Farm crop rows,
 * Home Interior rug/lamp, Chai Tapri bench/kettle, Classroom board/desk,
 * Mandir diya plinth, Jungle log/rocks, Market crate/awning) all anchored cleanly at y = 0.
 */
export function createSceneEnvironment3D(scene: THREE.Scene): SceneEnvironment3DHandle {
  const root = new THREE.Group();
  root.name = 'SceneEnvironment3D';
  scene.add(root);

  const disposables: DisposableRes[] = [];
  const track = <T extends DisposableRes>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared Textures & Materials
  const woodTex = makePatternTexture('wood', track);
  const ropeTex = makePatternTexture('charpai-rope', track);
  const brickTex = makePatternTexture('brick', track);
  const rugTex = makePatternTexture('rug', track);
  const quiltTex = makePatternTexture('quilt', track);

  const woodMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0.04 }));
  const darkWoodMat = track(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.65, metalness: 0.05 }));
  const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0xb47b38, roughness: 0.68, metalness: 0.03 }));
  const ropeMat = track(new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.86, metalness: 0.02 }));
  const brickMat = track(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88, metalness: 0.02 }));
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82, metalness: 0.04 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.24, metalness: 0.82 }));
  const clayMat = track(new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.84, metalness: 0.02 }));
  const soilMat = track(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.94, metalness: 0.01 }));
  const cropMat = track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75, metalness: 0.02 }));
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78, metalness: 0.02 }));
  const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72, metalness: 0.02 }));
  const quiltMat = track(new THREE.MeshStandardMaterial({ map: quiltTex, roughness: 0.78, metalness: 0.02 }));
  const rugMat = track(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.9, metalness: 0.01 }));
  const glowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );
  const chalkBoardMat = track(new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.88 }));

  const makePart = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1]
  ) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.receiveShadow = true;
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ================= 1. VILLAGE CHARPAI (आँगन चारपाई) =================
  const charpaiGroup = new THREE.Group();
  charpaiGroup.visible = false;
  // Soft courtyard earthen mud floor pad
  makePart(charpaiGroup, new THREE.CylinderGeometry(1.75, 1.8, 0.02, 28), soilMat, [0, 0.01, -0.15]);
  // 4 carved wooden legs at y=0..0.38
  const legPos: Array<[number, number]> = [
    [-0.78, -0.52],
    [0.78, -0.52],
    [-0.78, 0.22],
    [0.78, 0.22],
  ];
  for (const [lx, lz] of legPos) {
    makePart(charpaiGroup, new THREE.CylinderGeometry(0.048, 0.036, 0.38, 12), bambooMat, [lx, 0.19, lz]);
    makePart(charpaiGroup, new THREE.SphereGeometry(0.055, 10, 8), darkWoodMat, [lx, 0.4, lz]);
  }
  // Wooden frame rails
  makePart(charpaiGroup, new THREE.CylinderGeometry(0.036, 0.036, 1.62, 12), bambooMat, [0, 0.37, -0.52], [0, 0, Math.PI / 2]);
  makePart(charpaiGroup, new THREE.CylinderGeometry(0.036, 0.036, 1.62, 12), bambooMat, [0, 0.37, 0.22], [0, 0, Math.PI / 2]);
  makePart(charpaiGroup, new THREE.CylinderGeometry(0.036, 0.036, 0.8, 12), bambooMat, [-0.78, 0.37, -0.15], [Math.PI / 2, 0, 0]);
  makePart(charpaiGroup, new THREE.CylinderGeometry(0.036, 0.036, 0.8, 12), bambooMat, [0.78, 0.37, -0.15], [Math.PI / 2, 0, 0]);
  // Woven jute rope sleeping surface
  makePart(charpaiGroup, new THREE.BoxGeometry(1.5, 0.035, 0.7), ropeMat, [0, 0.365, -0.15]);
  // Decorative side pillow / bolster (Takia) on one end
  makePart(charpaiGroup, new THREE.CylinderGeometry(0.095, 0.095, 0.48, 14), quiltMat, [-0.58, 0.46, -0.16], [Math.PI / 2, 0, 0]);
  root.add(charpaiGroup);

  // ================= 2. BEDROOM PALANG (बिस्तर / पलंग) =================
  const palangGroup = new THREE.Group();
  palangGroup.visible = false;
  makePart(palangGroup, new THREE.BoxGeometry(2.2, 0.018, 1.5), rugMat, [0, 0.009, -0.18]);
  // 4 solid teak bed legs
  for (const [lx, lz] of [
    [-0.86, -0.58],
    [0.86, -0.58],
    [-0.86, 0.24],
    [0.86, 0.24],
  ] as Array<[number, number]>) {
    makePart(palangGroup, new THREE.BoxGeometry(0.09, 0.3, 0.09), darkWoodMat, [lx, 0.15, lz]);
  }
  // Wooden base box
  makePart(palangGroup, new THREE.BoxGeometry(1.82, 0.12, 0.92), woodMat, [0, 0.24, -0.17]);
  // Carved Wooden Headboard behind character!
  makePart(palangGroup, new THREE.BoxGeometry(1.86, 0.78, 0.08), darkWoodMat, [0, 0.62, -0.61]);
  makePart(palangGroup, new THREE.BoxGeometry(1.64, 0.56, 0.03), woodMat, [0, 0.64, -0.565]);
  // Plump White Mattress
  makePart(palangGroup, new THREE.BoxGeometry(1.72, 0.14, 0.84), creamMat, [0, 0.37, -0.17]);
  // Folded patterned Quilt / Blanket over half bed
  makePart(palangGroup, new THREE.BoxGeometry(1.74, 0.06, 0.48), quiltMat, [0, 0.43, -0.01]);
  // Two plump pillows leaning against headboard
  makePart(palangGroup, new THREE.BoxGeometry(0.46, 0.14, 0.28), creamMat, [-0.42, 0.5, -0.44], [0.22, 0, 0]);
  makePart(palangGroup, new THREE.BoxGeometry(0.46, 0.14, 0.28), creamMat, [0.42, 0.5, -0.44], [0.22, 0, 0]);
  root.add(palangGroup);

  // ================= 3. VILLAGE CHABUTRA (गाँव का चबूतरा) =================
  const chabutraGroup = new THREE.Group();
  chabutraGroup.visible = false;
  // Subtle earthen courtyard pad underneath chabutra
  makePart(chabutraGroup, new THREE.CylinderGeometry(1.7, 1.75, 0.018, 28), soilMat, [0, 0.009, -0.1]);
  // Raised brick chabutra platform (top stone slab sits cleanly at y = 0.39)
  makePart(chabutraGroup, new THREE.BoxGeometry(2.1, 0.34, 1.15), brickMat, [0, 0.17, -0.25]);
  makePart(chabutraGroup, new THREE.BoxGeometry(2.2, 0.06, 1.24), stoneMat, [0, 0.36, -0.25]);
  // Front stone step ledge so seated/standing feet look grounded
  makePart(chabutraGroup, new THREE.BoxGeometry(1.26, 0.12, 0.24), stoneMat, [0, 0.06, 0.43]);
  // Ancient Banyan (Bargad) trunk & foliage on left corner of Chabutra
  makePart(chabutraGroup, new THREE.CylinderGeometry(0.18, 0.28, 1.65, 14), darkWoodMat, [-1.05, 0.82, -0.68]);
  makePart(chabutraGroup, new THREE.SphereGeometry(0.68, 16, 12), leafMat, [-1.05, 1.78, -0.68], [0, 0, 0], [1.3, 0.82, 1.1]);
  // Clay matka water pot sitting on Chabutra corner
  makePart(chabutraGroup, new THREE.SphereGeometry(0.16, 14, 12), clayMat, [0.88, 0.52, -0.42]);
  makePart(chabutraGroup, new THREE.CylinderGeometry(0.08, 0.06, 0.08, 12), clayMat, [0.88, 0.67, -0.42]);
  root.add(chabutraGroup);

  // ================= 4. VILLAGE FARM FIELD (हरा भरा खेत) =================
  const farmGroup = new THREE.Group();
  farmGroup.visible = false;
  const farmStalks: THREE.Mesh[] = [];
  for (let row = -1; row <= 1; row += 2) {
    makePart(farmGroup, new THREE.BoxGeometry(0.45, 0.08, 1.9), soilMat, [row * 0.95, 0.04, -0.2]);
    for (let z = -0.9; z <= 0.5; z += 0.35) {
      const stalk = makePart(
        farmGroup,
        new THREE.ConeGeometry(0.09, 0.58, 7),
        cropMat,
        [row * 0.95, 0.32, z]
      );
      farmStalks.push(stalk);
    }
  }
  // Wooden fence rail in rear
  for (const fx of [-1.25, 0, 1.25]) {
    makePart(farmGroup, new THREE.CylinderGeometry(0.045, 0.05, 0.72, 10), woodMat, [fx, 0.36, -1.05]);
  }
  makePart(farmGroup, new THREE.BoxGeometry(2.7, 0.06, 0.05), woodMat, [0, 0.56, -1.05]);
  makePart(farmGroup, new THREE.BoxGeometry(2.7, 0.06, 0.05), woodMat, [0, 0.32, -1.05]);
  root.add(farmGroup);

  // ================= 5. HOME INTERIOR (घर का कमरा) =================
  const homeGroup = new THREE.Group();
  homeGroup.visible = false;
  makePart(homeGroup, new THREE.BoxGeometry(2.3, 0.015, 1.45), rugMat, [0, 0.008, -0.05]);
  // Wooden side end-table + glowing warm lampshade
  makePart(homeGroup, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 20), woodMat, [-0.9, 0.62, -0.35]);
  makePart(homeGroup, new THREE.CylinderGeometry(0.05, 0.08, 0.62, 12), darkWoodMat, [-0.9, 0.31, -0.35]);
  makePart(homeGroup, new THREE.CylinderGeometry(0.02, 0.05, 0.22, 10), brassMat, [-0.9, 0.75, -0.35]);
  makePart(homeGroup, new THREE.ConeGeometry(0.15, 0.22, 16, 1, true), glowMat, [-0.9, 0.9, -0.35]);
  // Decorative indoor potted plant on right
  makePart(homeGroup, new THREE.CylinderGeometry(0.14, 0.1, 0.24, 14), clayMat, [0.9, 0.12, -0.35]);
  makePart(homeGroup, new THREE.SphereGeometry(0.2, 12, 10), leafMat, [0.9, 0.36, -0.35], [0, 0, 0], [1, 1.2, 1]);
  root.add(homeGroup);

  // ================= 6. CHAI TAPRI / TEA STALL (चाय की टपरी) =================
  const teaStallGroup = new THREE.Group();
  teaStallGroup.visible = false;
  // Wooden seating bench
  makePart(teaStallGroup, new THREE.BoxGeometry(1.42, 0.06, 0.54), woodMat, [0, 0.36, -0.14]);
  for (const bx of [-0.6, 0.6]) {
    makePart(teaStallGroup, new THREE.BoxGeometry(0.08, 0.36, 0.46), darkWoodMat, [bx, 0.18, -0.14]);
  }
  // Tea counter crate & steaming brass kettle on side
  makePart(teaStallGroup, new THREE.BoxGeometry(0.48, 0.68, 0.48), woodMat, [-0.9, 0.34, -0.26]);
  makePart(teaStallGroup, new THREE.SphereGeometry(0.13, 14, 12), brassMat, [-0.88, 0.8, -0.26]);
  makePart(teaStallGroup, new THREE.CylinderGeometry(0.06, 0.05, 0.09, 10), clayMat, [-0.74, 0.72, -0.16]);
  root.add(teaStallGroup);

  // ================= 7. SCHOOL CLASSROOM (क्लासरूम) =================
  const classroomGroup = new THREE.Group();
  classroomGroup.visible = false;
  // Chalkboard stand on left
  makePart(classroomGroup, new THREE.BoxGeometry(0.84, 0.62, 0.05), darkWoodMat, [-0.86, 1.15, -0.65], [0, 0.22, 0]);
  makePart(classroomGroup, new THREE.BoxGeometry(0.76, 0.52, 0.06), chalkBoardMat, [-0.86, 1.15, -0.64], [0, 0.22, 0]);
  makePart(classroomGroup, new THREE.CylinderGeometry(0.03, 0.03, 1.45, 8), darkWoodMat, [-1.12, 0.72, -0.58], [0, 0, -0.08]);
  makePart(classroomGroup, new THREE.CylinderGeometry(0.03, 0.03, 1.45, 8), darkWoodMat, [-0.6, 0.72, -0.74], [0, 0, 0.08]);
  // Student wooden desk on right
  makePart(classroomGroup, new THREE.BoxGeometry(0.56, 0.05, 0.42), woodMat, [0.86, 0.64, -0.22]);
  makePart(classroomGroup, new THREE.BoxGeometry(0.5, 0.64, 0.36), darkWoodMat, [0.86, 0.32, -0.22]);
  root.add(classroomGroup);

  // ================= 8. TEMPLE COURTYARD (मंदिर प्रांगण) =================
  const templeGroup = new THREE.Group();
  templeGroup.visible = false;
  makePart(templeGroup, new THREE.BoxGeometry(2.05, 0.14, 1.25), stoneMat, [0, 0.07, -0.3]);
  const diyaFlames: THREE.Mesh[] = [];
  for (const dx of [-0.9, 0.9]) {
    makePart(templeGroup, new THREE.CylinderGeometry(0.06, 0.14, 0.78, 14), brassMat, [dx, 0.46, -0.28]);
    makePart(templeGroup, new THREE.CylinderGeometry(0.16, 0.08, 0.07, 16), brassMat, [dx, 0.86, -0.28]);
    const flame = makePart(templeGroup, new THREE.ConeGeometry(0.045, 0.12, 10), glowMat, [dx, 0.96, -0.28]);
    diyaFlames.push(flame);
  }
  root.add(templeGroup);

  // ================= 9. JUNGLE RIVERBANK (नदी किनारा) =================
  const jungleGroup = new THREE.Group();
  jungleGroup.visible = false;
  makePart(jungleGroup, new THREE.CylinderGeometry(0.15, 0.18, 1.15, 14), darkWoodMat, [-0.88, 0.16, -0.36], [0.22, 0.2, Math.PI / 2]);
  makePart(jungleGroup, new THREE.DodecahedronGeometry(0.22, 0), stoneMat, [0.88, 0.16, -0.3]);
  makePart(jungleGroup, new THREE.DodecahedronGeometry(0.15, 0), stoneMat, [0.68, 0.11, -0.18]);
  makePart(jungleGroup, new THREE.SphereGeometry(0.28, 12, 10), leafMat, [-0.96, 0.34, -0.55]);
  makePart(jungleGroup, new THREE.SphereGeometry(0.24, 12, 10), cropMat, [0.96, 0.28, -0.52]);
  root.add(jungleGroup);

  // ================= 10. MARKET STREET (बाज़ार गली) =================
  const marketGroup = new THREE.Group();
  marketGroup.visible = false;
  makePart(marketGroup, new THREE.BoxGeometry(0.58, 0.56, 0.5), woodMat, [-0.9, 0.28, -0.26]);
  makePart(marketGroup, new THREE.CylinderGeometry(0.18, 0.14, 0.18, 14), bambooMat, [-0.9, 0.65, -0.26]);
  makePart(marketGroup, new THREE.SphereGeometry(0.1, 10, 8), glowMat, [-0.86, 0.72, -0.22]);
  makePart(marketGroup, new THREE.BoxGeometry(0.42, 0.38, 0.4), bambooMat, [0.88, 0.19, -0.3]);
  root.add(marketGroup);

  // Helper materials for the 10 new seating/lifestyle environments
  const metalDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.72 }));
  const fabricTealMat = track(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.86, metalness: 0.02 }));
  const fabricRedMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.88, metalness: 0.02 }));
  const fabricBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.82, metalness: 0.04 }));
  const leatherDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.52, metalness: 0.08 }));
  const clothWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.84, metalness: 0.01 }));
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.48,
    })
  );
  const neonPinkMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 1.15, roughness: 0.25 })
  );
  const neonCyanMat = track(
    new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 1.15, roughness: 0.25 })
  );
  const coffeeSteamPuffs: THREE.Mesh[] = [];
  const dinnerFlames: THREE.Mesh[] = [];
  const fairyBulbs: THREE.Mesh[] = [];
  const addChairObj = (
    parent: THREE.Group,
    cx: number,
    cz: number,
    rotY: number,
    seatMat: THREE.Material,
    legMat: THREE.Material = darkWoodMat,
    seatY = 0.36
  ): THREE.Group => {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    cg.rotation.y = rotY;
    makePart(cg, new THREE.BoxGeometry(0.46, 0.055, 0.44), seatMat, [0, seatY, 0]);
    makePart(cg, new THREE.BoxGeometry(0.46, 0.44, 0.055), seatMat, [0, seatY + 0.24, -0.2]);
    for (const [lx, lz] of [
      [-0.19, -0.17],
      [0.19, -0.17],
      [-0.19, 0.17],
      [0.19, 0.17],
    ] as Array<[number, number]>) {
      makePart(cg, new THREE.CylinderGeometry(0.025, 0.02, seatY, 8), legMat, [lx, seatY * 0.5, lz]);
    }
    parent.add(cg);
    return cg;
  };

  // Track Solo/Duet switchable groups so Solo mode centers 1 chair/mic/mug cleanly with ZERO empty second seat!
  const duetOnlyGroups: Array<{ sceneId: string; obj: THREE.Object3D }> = [];
  const soloOnlyGroups: Array<{ sceneId: string; obj: THREE.Object3D }> = [];
  const seatPairs: Array<{
    sceneId: string;
    leftChair: THREE.Object3D;
    duetX: number;
    duetZ: number;
    duetRotY: number;
    soloX: number;
    soloZ: number;
    soloRotY: number;
  }> = [];

  // ================= 11. COFFEE SHOP (कॉफ़ी शॉप) =================
  const coffeeShopGroup = new THREE.Group();
  coffeeShopGroup.visible = false;
  makePart(coffeeShopGroup, new THREE.BoxGeometry(2.35, 0.014, 1.55), rugMat, [0, 0.007, -0.1]);
  makePart(coffeeShopGroup, new THREE.CylinderGeometry(0.36, 0.36, 0.045, 24), woodMat, [0, 0.6, 0.12]);
  makePart(coffeeShopGroup, new THREE.CylinderGeometry(0.045, 0.06, 0.58, 12), metalDarkMat, [0, 0.29, 0.12]);
  makePart(coffeeShopGroup, new THREE.CylinderGeometry(0.24, 0.26, 0.03, 18), metalDarkMat, [0, 0.015, 0.12]);
  const coffeeLeftChair = addChairObj(coffeeShopGroup, -0.64, -0.22, 0.32, leatherDarkMat, darkWoodMat, 0.36);
  const coffeeRightChair = addChairObj(coffeeShopGroup, 0.64, -0.22, -0.32, leatherDarkMat, darkWoodMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'coffee-shop', obj: coffeeRightChair });
  seatPairs.push({
    sceneId: 'coffee-shop',
    leftChair: coffeeLeftChair,
    duetX: -0.64,
    duetZ: -0.22,
    duetRotY: 0.32,
    soloX: 0,
    soloZ: -0.22,
    soloRotY: 0,
  });
  const coffeeDuetMugs = new THREE.Group();
  for (const mx of [-0.14, 0.14]) {
    makePart(coffeeDuetMugs, new THREE.CylinderGeometry(0.048, 0.04, 0.09, 12), creamMat, [mx, 0.665, 0.12]);
    const puff = makePart(coffeeDuetMugs, new THREE.SphereGeometry(0.03, 8, 6), clothWhiteMat, [mx, 0.74, 0.12]);
    puff.castShadow = false;
    coffeeSteamPuffs.push(puff);
  }
  coffeeShopGroup.add(coffeeDuetMugs);
  duetOnlyGroups.push({ sceneId: 'coffee-shop', obj: coffeeDuetMugs });
  const coffeeSoloMug = new THREE.Group();
  makePart(coffeeSoloMug, new THREE.CylinderGeometry(0.05, 0.042, 0.092, 12), creamMat, [0, 0.665, 0.12]);
  const soloPuff = makePart(coffeeSoloMug, new THREE.SphereGeometry(0.03, 8, 6), clothWhiteMat, [0, 0.74, 0.12]);
  soloPuff.castShadow = false;
  coffeeSteamPuffs.push(soloPuff);
  coffeeShopGroup.add(coffeeSoloMug);
  soloOnlyGroups.push({ sceneId: 'coffee-shop', obj: coffeeSoloMug });
  root.add(coffeeShopGroup);

  // ================= 12. PODCAST STUDIO (पॉडकास्ट स्टूडियो) =================
  const podcastGroup = new THREE.Group();
  podcastGroup.visible = false;
  makePart(podcastGroup, new THREE.BoxGeometry(1.56, 0.055, 0.48), darkWoodMat, [0, 0.64, 0.26]);
  for (const lx of [-0.71, 0.71]) {
    makePart(podcastGroup, new THREE.BoxGeometry(0.055, 0.64, 0.42), metalDarkMat, [lx, 0.32, 0.26]);
  }
  makePart(podcastGroup, new THREE.BoxGeometry(0.7, 0.024, 0.02), neonPinkMat, [-0.36, 0.61, 0.5]);
  makePart(podcastGroup, new THREE.BoxGeometry(0.7, 0.024, 0.02), neonCyanMat, [0.36, 0.61, 0.5]);
  const podDuetMics = new THREE.Group();
  for (const side of [-1, 1]) {
    makePart(podDuetMics, new THREE.CylinderGeometry(0.013, 0.013, 0.38, 8), metalDarkMat, [side * 0.42, 0.8, 0.28], [0.2, 0, side * 0.38]);
    makePart(podDuetMics, new THREE.CapsuleGeometry(0.03, 0.07, 6, 10), metalDarkMat, [side * 0.29, 0.94, 0.24], [0, 0, Math.PI / 2]);
  }
  podcastGroup.add(podDuetMics);
  duetOnlyGroups.push({ sceneId: 'podcast-studio', obj: podDuetMics });
  const podSoloMic = new THREE.Group();
  makePart(podSoloMic, new THREE.CylinderGeometry(0.014, 0.014, 0.32, 8), metalDarkMat, [0.16, 0.79, 0.28], [0.22, 0, 0.42]);
  makePart(podSoloMic, new THREE.CapsuleGeometry(0.03, 0.075, 6, 10), metalDarkMat, [0.02, 0.92, 0.24], [0, 0, Math.PI / 2]);
  podcastGroup.add(podSoloMic);
  soloOnlyGroups.push({ sceneId: 'podcast-studio', obj: podSoloMic });
  const podLeftChair = addChairObj(podcastGroup, -0.52, -0.26, 0.2, leatherDarkMat, metalDarkMat, 0.36);
  const podRightChair = addChairObj(podcastGroup, 0.52, -0.26, -0.2, leatherDarkMat, metalDarkMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'podcast-studio', obj: podRightChair });
  seatPairs.push({
    sceneId: 'podcast-studio',
    leftChair: podLeftChair,
    duetX: -0.52,
    duetZ: -0.26,
    duetRotY: 0.2,
    soloX: 0,
    soloZ: -0.26,
    soloRotY: 0,
  });
  root.add(podcastGroup);

  // ================= 13. RESTAURANT DINNER (रेस्टोरेंट) =================
  const restaurantGroup = new THREE.Group();
  restaurantGroup.visible = false;
  makePart(restaurantGroup, new THREE.BoxGeometry(2.25, 0.014, 1.5), rugMat, [0, 0.007, -0.1]);
  makePart(restaurantGroup, new THREE.BoxGeometry(0.76, 0.05, 0.54), clothWhiteMat, [0, 0.62, 0.14]);
  makePart(restaurantGroup, new THREE.BoxGeometry(0.8, 0.16, 0.58), fabricRedMat, [0, 0.54, 0.14]);
  makePart(restaurantGroup, new THREE.CylinderGeometry(0.05, 0.065, 0.58, 12), darkWoodMat, [0, 0.29, 0.14]);
  const dinnerDuetPlates = new THREE.Group();
  for (const px of [-0.22, 0.22]) {
    makePart(dinnerDuetPlates, new THREE.CylinderGeometry(0.095, 0.08, 0.02, 16), clothWhiteMat, [px, 0.655, 0.14]);
    makePart(dinnerDuetPlates, new THREE.CylinderGeometry(0.03, 0.024, 0.1, 10), glassMat, [px * 0.68, 0.7, 0.04]);
  }
  restaurantGroup.add(dinnerDuetPlates);
  duetOnlyGroups.push({ sceneId: 'restaurant-dinner', obj: dinnerDuetPlates });
  const dinnerSoloPlate = new THREE.Group();
  makePart(dinnerSoloPlate, new THREE.CylinderGeometry(0.1, 0.085, 0.02, 16), clothWhiteMat, [0, 0.655, 0.06]);
  makePart(dinnerSoloPlate, new THREE.CylinderGeometry(0.03, 0.024, 0.1, 10), glassMat, [0.18, 0.7, 0.06]);
  restaurantGroup.add(dinnerSoloPlate);
  soloOnlyGroups.push({ sceneId: 'restaurant-dinner', obj: dinnerSoloPlate });
  makePart(restaurantGroup, new THREE.CylinderGeometry(0.024, 0.024, 0.11, 10), creamMat, [0, 0.695, 0.24]);
  const rFlame = makePart(restaurantGroup, new THREE.ConeGeometry(0.02, 0.06, 8), glowMat, [0, 0.78, 0.24]);
  dinnerFlames.push(rFlame);
  const restLeftChair = addChairObj(restaurantGroup, -0.64, -0.2, 0.32, fabricRedMat, darkWoodMat, 0.36);
  const restRightChair = addChairObj(restaurantGroup, 0.64, -0.2, -0.32, fabricRedMat, darkWoodMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'restaurant-dinner', obj: restRightChair });
  seatPairs.push({
    sceneId: 'restaurant-dinner',
    leftChair: restLeftChair,
    duetX: -0.64,
    duetZ: -0.2,
    duetRotY: 0.32,
    soloX: 0,
    soloZ: -0.2,
    soloRotY: 0,
  });
  root.add(restaurantGroup);

  // ================= 14. MODERN OFFICE (मॉडर्न ऑफिस) =================
  const officeGroup = new THREE.Group();
  officeGroup.visible = false;
  makePart(officeGroup, new THREE.BoxGeometry(1.54, 0.05, 0.48), woodMat, [0, 0.64, 0.26]);
  makePart(officeGroup, new THREE.BoxGeometry(0.32, 0.62, 0.42), metalDarkMat, [-0.56, 0.31, 0.26]);
  makePart(officeGroup, new THREE.BoxGeometry(0.32, 0.62, 0.42), metalDarkMat, [0.56, 0.31, 0.26]);
  const officeLaptopGrp = new THREE.Group();
  makePart(officeLaptopGrp, new THREE.BoxGeometry(0.28, 0.016, 0.2), metalDarkMat, [0, 0.675, 0.24]);
  makePart(officeLaptopGrp, new THREE.BoxGeometry(0.28, 0.16, 0.014), metalDarkMat, [0, 0.75, 0.34], [-0.22, 0, 0]);
  officeGroup.add(officeLaptopGrp);
  makePart(officeGroup, new THREE.CylinderGeometry(0.042, 0.038, 0.085, 10), creamMat, [0.34, 0.705, 0.24]);
  const officeLeftChair = addChairObj(officeGroup, -0.52, -0.26, 0.2, leatherDarkMat, metalDarkMat, 0.36);
  const officeRightChair = addChairObj(officeGroup, 0.52, -0.26, -0.2, leatherDarkMat, metalDarkMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'modern-office', obj: officeRightChair });
  seatPairs.push({
    sceneId: 'modern-office',
    leftChair: officeLeftChair,
    duetX: -0.52,
    duetZ: -0.26,
    duetRotY: 0.2,
    soloX: 0,
    soloZ: -0.26,
    soloRotY: 0,
  });
  root.add(officeGroup);

  // ================= 15. PARK BENCH (पार्क बेंच) =================
  const parkBenchGroup = new THREE.Group();
  parkBenchGroup.visible = false;
  makePart(parkBenchGroup, new THREE.BoxGeometry(1.44, 0.055, 0.46), woodMat, [0, 0.36, -0.14]);
  makePart(parkBenchGroup, new THREE.BoxGeometry(1.44, 0.36, 0.05), woodMat, [0, 0.64, -0.37]);
  for (const bx of [-0.6, 0.6]) {
    makePart(parkBenchGroup, new THREE.BoxGeometry(0.07, 0.36, 0.4), metalDarkMat, [bx, 0.18, -0.14]);
    makePart(parkBenchGroup, new THREE.BoxGeometry(0.07, 0.42, 0.07), metalDarkMat, [bx, 0.56, -0.37]);
  }
  makePart(parkBenchGroup, new THREE.SphereGeometry(0.28, 12, 10), leafMat, [-1.04, 0.28, -0.38]);
  makePart(parkBenchGroup, new THREE.CylinderGeometry(0.042, 0.06, 1.9, 10), metalDarkMat, [1.06, 0.95, -0.45]);
  makePart(parkBenchGroup, new THREE.SphereGeometry(0.13, 12, 10), glowMat, [1.06, 1.94, -0.45]);
  root.add(parkBenchGroup);

  // ================= 16. LIVING ROOM SOFA (लिविंग रूम सोफा) =================
  const livingSofaGroup = new THREE.Group();
  livingSofaGroup.visible = false;
  makePart(livingSofaGroup, new THREE.BoxGeometry(2.25, 0.015, 1.55), rugMat, [0, 0.008, -0.02]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(1.46, 0.16, 0.58), fabricTealMat, [0, 0.3, -0.22]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(1.46, 0.46, 0.14), fabricTealMat, [0, 0.62, -0.46]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(0.14, 0.34, 0.58), fabricTealMat, [-0.73, 0.44, -0.22]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(0.14, 0.34, 0.58), fabricTealMat, [0.73, 0.44, -0.22]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(0.22, 0.22, 0.08), quiltMat, [-0.5, 0.52, -0.37], [0.2, 0.2, 0]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(0.22, 0.22, 0.08), glowMat, [0.5, 0.52, -0.37], [0.2, -0.2, 0]);
  makePart(livingSofaGroup, new THREE.BoxGeometry(0.82, 0.045, 0.38), woodMat, [0, 0.32, 0.34]);
  for (const [lx, lz] of [
    [-0.34, 0.22],
    [0.34, 0.22],
    [-0.34, 0.46],
    [0.34, 0.46],
  ] as Array<[number, number]>) {
    makePart(livingSofaGroup, new THREE.CylinderGeometry(0.024, 0.024, 0.32, 8), darkWoodMat, [lx, 0.16, lz]);
  }
  root.add(livingSofaGroup);

  // ================= 17. TRAIN SEAT (ट्रेन सीट) =================
  const trainSeatGroup = new THREE.Group();
  trainSeatGroup.visible = false;
  const makeTrainSingleSeat = (cx: number) => {
    const sg = new THREE.Group();
    sg.position.set(cx, 0, -0.16);
    makePart(sg, new THREE.BoxGeometry(0.52, 0.12, 0.52), fabricBlueMat, [0, 0.32, 0]);
    makePart(sg, new THREE.BoxGeometry(0.52, 0.5, 0.1), fabricBlueMat, [0, 0.6, -0.23]);
    makePart(sg, new THREE.BoxGeometry(0.46, 0.26, 0.46), metalDarkMat, [0, 0.13, 0]);
    trainSeatGroup.add(sg);
    return sg;
  };
  const trainLeftSeat = makeTrainSingleSeat(-0.62);
  const trainRightSeat = makeTrainSingleSeat(0.62);
  duetOnlyGroups.push({ sceneId: 'train-seat', obj: trainRightSeat });
  seatPairs.push({
    sceneId: 'train-seat',
    leftChair: trainLeftSeat,
    duetX: -0.62,
    duetZ: -0.16,
    duetRotY: 0,
    soloX: 0,
    soloZ: -0.16,
    soloRotY: 0,
  });
  const trainLedge = new THREE.Group();
  makePart(trainLedge, new THREE.BoxGeometry(0.44, 0.04, 0.26), metalDarkMat, [0, 0.58, -0.28]);
  makePart(trainLedge, new THREE.CylinderGeometry(0.038, 0.034, 0.085, 10), clayMat, [0, 0.64, -0.28]);
  trainSeatGroup.add(trainLedge);
  duetOnlyGroups.push({ sceneId: 'train-seat', obj: trainLedge });
  root.add(trainSeatGroup);

  // ================= 18. DESI DHABA (देसी ढाबा) =================
  const dhabaGroup = new THREE.Group();
  dhabaGroup.visible = false;
  makePart(dhabaGroup, new THREE.BoxGeometry(1.44, 0.06, 0.44), woodMat, [0, 0.36, -0.22]);
  for (const bx of [-0.6, 0.6]) {
    makePart(dhabaGroup, new THREE.BoxGeometry(0.075, 0.36, 0.38), darkWoodMat, [bx, 0.18, -0.22]);
  }
  makePart(dhabaGroup, new THREE.BoxGeometry(1.42, 0.05, 0.44), bambooMat, [0, 0.6, 0.24]);
  for (const tx of [-0.58, 0.58]) {
    makePart(dhabaGroup, new THREE.BoxGeometry(0.07, 0.6, 0.38), darkWoodMat, [tx, 0.3, 0.24]);
  }
  const dhabaDuetThalis = new THREE.Group();
  for (const px of [-0.32, 0.32]) {
    makePart(dhabaDuetThalis, new THREE.CylinderGeometry(0.115, 0.105, 0.018, 16), stoneMat, [px, 0.635, 0.24]);
    makePart(dhabaDuetThalis, new THREE.CylinderGeometry(0.032, 0.028, 0.095, 10), stoneMat, [px * 0.55, 0.675, 0.18]);
  }
  dhabaGroup.add(dhabaDuetThalis);
  duetOnlyGroups.push({ sceneId: 'desi-dhaba', obj: dhabaDuetThalis });
  const dhabaSoloThali = new THREE.Group();
  makePart(dhabaSoloThali, new THREE.CylinderGeometry(0.12, 0.11, 0.018, 16), stoneMat, [0, 0.635, 0.24]);
  makePart(dhabaSoloThali, new THREE.CylinderGeometry(0.032, 0.028, 0.095, 10), stoneMat, [0.22, 0.675, 0.18]);
  dhabaGroup.add(dhabaSoloThali);
  soloOnlyGroups.push({ sceneId: 'desi-dhaba', obj: dhabaSoloThali });
  root.add(dhabaGroup);

  // ================= 19. TALK SHOW (टॉक शो स्टेज) =================
  const talkShowGroup = new THREE.Group();
  talkShowGroup.visible = false;
  makePart(talkShowGroup, new THREE.CylinderGeometry(1.55, 1.6, 0.04, 32), metalDarkMat, [0, 0.02, -0.05]);
  const talkLeftChair = addChairObj(talkShowGroup, -0.64, -0.18, 0.28, fabricBlueMat, brassMat, 0.36);
  const talkRightChair = addChairObj(talkShowGroup, 0.64, -0.18, -0.28, fabricBlueMat, brassMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'talk-show', obj: talkRightChair });
  seatPairs.push({
    sceneId: 'talk-show',
    leftChair: talkLeftChair,
    duetX: -0.64,
    duetZ: -0.18,
    duetRotY: 0.28,
    soloX: 0,
    soloZ: -0.18,
    soloRotY: 0,
  });
  makePart(talkShowGroup, new THREE.CylinderGeometry(0.28, 0.28, 0.03, 20), glassMat, [0, 0.44, 0.14]);
  makePart(talkShowGroup, new THREE.CylinderGeometry(0.048, 0.16, 0.42, 12), brassMat, [0, 0.21, 0.14]);
  root.add(talkShowGroup);

  // ================= 20. ROOFTOP EVENING (रूफ़टॉप शाम) =================
  const rooftopGroup = new THREE.Group();
  rooftopGroup.visible = false;
  makePart(rooftopGroup, new THREE.BoxGeometry(2.5, 0.05, 0.05), metalDarkMat, [0, 0.92, -0.82]);
  for (let rx = -1.2; rx <= 1.2; rx += 0.3) {
    makePart(rooftopGroup, new THREE.CylinderGeometry(0.015, 0.015, 0.92, 6), metalDarkMat, [rx, 0.46, -0.82]);
  }
  for (let i = 0; i < 9; i++) {
    const bx = -1.08 + i * 0.27;
    const bulb = makePart(rooftopGroup, new THREE.SphereGeometry(0.034, 8, 8), glowMat, [bx, 0.87, -0.78]);
    bulb.castShadow = false;
    fairyBulbs.push(bulb);
  }
  makePart(rooftopGroup, new THREE.CylinderGeometry(0.34, 0.34, 0.04, 20), darkWoodMat, [0, 0.58, 0.12]);
  makePart(rooftopGroup, new THREE.CylinderGeometry(0.04, 0.16, 0.56, 12), metalDarkMat, [0, 0.28, 0.12]);
  const roofLeftChair = addChairObj(rooftopGroup, -0.64, -0.2, 0.3, woodMat, metalDarkMat, 0.36);
  const roofRightChair = addChairObj(rooftopGroup, 0.64, -0.2, -0.3, woodMat, metalDarkMat, 0.36);
  duetOnlyGroups.push({ sceneId: 'rooftop-evening', obj: roofRightChair });
  seatPairs.push({
    sceneId: 'rooftop-evening',
    leftChair: roofLeftChair,
    duetX: -0.64,
    duetZ: -0.2,
    duetRotY: 0.3,
    soloX: 0,
    soloZ: -0.2,
    soloRotY: 0,
  });
  root.add(rooftopGroup);

  const sceneMap: Record<string, THREE.Group> = {
    'village-charpai': charpaiGroup,
    'bedroom-palang': palangGroup,
    'village-chabutra': chabutraGroup,
    'village-farm': farmGroup,
    'home-interior': homeGroup,
    'tea-stall': teaStallGroup,
    'school-classroom': classroomGroup,
    'temple-courtyard': templeGroup,
    'jungle-river': jungleGroup,
    'market-street': marketGroup,
    'coffee-shop': coffeeShopGroup,
    'podcast-studio': podcastGroup,
    'restaurant-dinner': restaurantGroup,
    'modern-office': officeGroup,
    'park-bench': parkBenchGroup,
    'living-sofa': livingSofaGroup,
    'train-seat': trainSeatGroup,
    'desi-dhaba': dhabaGroup,
    'talk-show': talkShowGroup,
    'rooftop-evening': rooftopGroup,
  };

  function update(backgroundId: string, timeSec: number, hideProps = false, isDuet = true) {
    Object.entries(sceneMap).forEach(([id, grp]) => {
      grp.visible = !hideProps && id === backgroundId;
    });

    if (!hideProps) {
      duetOnlyGroups.forEach(({ sceneId, obj }) => {
        if (sceneId === backgroundId) obj.visible = isDuet;
      });
      soloOnlyGroups.forEach(({ sceneId, obj }) => {
        if (sceneId === backgroundId) obj.visible = !isDuet;
      });
      seatPairs.forEach((sp) => {
        if (sp.sceneId !== backgroundId) return;
        sp.leftChair.position.set(
          isDuet ? sp.duetX : sp.soloX,
          0,
          isDuet ? sp.duetZ : sp.soloZ
        );
        sp.leftChair.rotation.y = isDuet ? sp.duetRotY : sp.soloRotY;
      });
      if (backgroundId === 'modern-office') {
        officeLaptopGrp.position.x = isDuet ? -0.2 : 0;
      }
    }

    if (!hideProps && backgroundId === 'village-farm') {
      farmStalks.forEach((s, idx) => {
        s.rotation.z = Math.sin(timeSec * 2.1 + idx * 0.6) * 0.08;
      });
    }
    if (!hideProps && backgroundId === 'temple-courtyard') {
      diyaFlames.forEach((f, idx) => {
        const flicker = 0.88 + Math.sin(timeSec * 12 + idx * 2.1) * 0.14;
        f.scale.set(1, flicker, 1);
      });
    }
    if (!hideProps && backgroundId === 'coffee-shop') {
      coffeeSteamPuffs.forEach((p, idx) => {
        const cycle = (timeSec * 0.75 + idx * 0.5) % 1;
        p.position.y = 0.73 + cycle * 0.24;
        p.scale.setScalar(0.55 + cycle * 0.7);
      });
    }
    if (!hideProps && backgroundId === 'restaurant-dinner') {
      dinnerFlames.forEach((f, idx) => {
        const flicker = 0.9 + Math.sin(timeSec * 10 + idx * 1.7) * 0.16;
        f.scale.set(1, flicker, 1);
      });
    }
    if (!hideProps && backgroundId === 'rooftop-evening') {
      fairyBulbs.forEach((b, idx) => {
        const pulse = 0.82 + Math.sin(timeSec * 2.6 + idx * 0.8) * 0.22;
        b.scale.setScalar(pulse);
      });
    }
  }

  function dispose() {
    scene.remove(root);
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore disposed resources
      }
    });
  }

  return { group: root, update, dispose };
}
