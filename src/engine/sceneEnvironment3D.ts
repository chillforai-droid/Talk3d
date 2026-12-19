import * as THREE from 'three';

type DisposableRes = { dispose: () => void };

export interface SceneEnvironment3DHandle {
  group: THREE.Group;
  update: (backgroundId: string, timeSec: number, hideProps?: boolean) => void;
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
  // Raised brick chabutra platform
  makePart(chabutraGroup, new THREE.BoxGeometry(2.1, 0.34, 1.15), brickMat, [0, 0.17, -0.25]);
  makePart(chabutraGroup, new THREE.BoxGeometry(2.2, 0.06, 1.24), stoneMat, [0, 0.36, -0.25]);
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
  makePart(homeGroup, new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20), woodMat, [-1.05, 0.62, -0.35]);
  makePart(homeGroup, new THREE.CylinderGeometry(0.05, 0.08, 0.62, 12), darkWoodMat, [-1.05, 0.31, -0.35]);
  makePart(homeGroup, new THREE.CylinderGeometry(0.02, 0.05, 0.22, 10), brassMat, [-1.05, 0.75, -0.35]);
  makePart(homeGroup, new THREE.ConeGeometry(0.16, 0.22, 16, 1, true), glowMat, [-1.05, 0.9, -0.35]);
  // Decorative indoor potted plant on right
  makePart(homeGroup, new THREE.CylinderGeometry(0.15, 0.11, 0.24, 14), clayMat, [1.05, 0.12, -0.35]);
  makePart(homeGroup, new THREE.SphereGeometry(0.22, 12, 10), leafMat, [1.05, 0.36, -0.35], [0, 0, 0], [1, 1.2, 1]);
  root.add(homeGroup);

  // ================= 6. CHAI TAPRI / TEA STALL (चाय की टपरी) =================
  const teaStallGroup = new THREE.Group();
  teaStallGroup.visible = false;
  // Wooden seating bench
  makePart(teaStallGroup, new THREE.BoxGeometry(1.55, 0.06, 0.56), woodMat, [0, 0.36, -0.14]);
  for (const bx of [-0.66, 0.66]) {
    makePart(teaStallGroup, new THREE.BoxGeometry(0.08, 0.36, 0.48), darkWoodMat, [bx, 0.18, -0.14]);
  }
  // Tea counter crate & steaming brass kettle on side
  makePart(teaStallGroup, new THREE.BoxGeometry(0.56, 0.68, 0.52), woodMat, [-1.06, 0.34, -0.25]);
  makePart(teaStallGroup, new THREE.SphereGeometry(0.14, 14, 12), brassMat, [-1.04, 0.8, -0.25]);
  makePart(teaStallGroup, new THREE.CylinderGeometry(0.06, 0.05, 0.09, 10), clayMat, [-0.88, 0.72, -0.15]);
  root.add(teaStallGroup);

  // ================= 7. SCHOOL CLASSROOM (क्लासरूम) =================
  const classroomGroup = new THREE.Group();
  classroomGroup.visible = false;
  // Chalkboard stand on left
  makePart(classroomGroup, new THREE.BoxGeometry(0.95, 0.68, 0.05), darkWoodMat, [-1.02, 1.15, -0.65], [0, 0.25, 0]);
  makePart(classroomGroup, new THREE.BoxGeometry(0.86, 0.58, 0.06), chalkBoardMat, [-1.02, 1.15, -0.64], [0, 0.25, 0]);
  makePart(classroomGroup, new THREE.CylinderGeometry(0.03, 0.03, 1.45, 8), darkWoodMat, [-1.35, 0.72, -0.58], [0, 0, -0.08]);
  makePart(classroomGroup, new THREE.CylinderGeometry(0.03, 0.03, 1.45, 8), darkWoodMat, [-0.7, 0.72, -0.74], [0, 0, 0.08]);
  // Student wooden desk on right
  makePart(classroomGroup, new THREE.BoxGeometry(0.62, 0.05, 0.44), woodMat, [1.02, 0.64, -0.22]);
  makePart(classroomGroup, new THREE.BoxGeometry(0.56, 0.64, 0.38), darkWoodMat, [1.02, 0.32, -0.22]);
  root.add(classroomGroup);

  // ================= 8. TEMPLE COURTYARD (मंदिर प्रांगण) =================
  const templeGroup = new THREE.Group();
  templeGroup.visible = false;
  makePart(templeGroup, new THREE.BoxGeometry(2.2, 0.14, 1.3), stoneMat, [0, 0.07, -0.3]);
  const diyaFlames: THREE.Mesh[] = [];
  for (const dx of [-1.04, 1.04]) {
    makePart(templeGroup, new THREE.CylinderGeometry(0.06, 0.14, 0.78, 14), brassMat, [dx, 0.46, -0.28]);
    makePart(templeGroup, new THREE.CylinderGeometry(0.18, 0.09, 0.07, 16), brassMat, [dx, 0.86, -0.28]);
    const flame = makePart(templeGroup, new THREE.ConeGeometry(0.045, 0.12, 10), glowMat, [dx, 0.96, -0.28]);
    diyaFlames.push(flame);
  }
  root.add(templeGroup);

  // ================= 9. JUNGLE RIVERBANK (नदी किनारा) =================
  const jungleGroup = new THREE.Group();
  jungleGroup.visible = false;
  makePart(jungleGroup, new THREE.CylinderGeometry(0.16, 0.19, 1.35, 14), darkWoodMat, [-1.02, 0.16, -0.36], [0.22, 0.2, Math.PI / 2]);
  makePart(jungleGroup, new THREE.DodecahedronGeometry(0.24, 0), stoneMat, [1.02, 0.16, -0.3]);
  makePart(jungleGroup, new THREE.DodecahedronGeometry(0.16, 0), stoneMat, [0.78, 0.11, -0.18]);
  makePart(jungleGroup, new THREE.SphereGeometry(0.32, 12, 10), leafMat, [-1.15, 0.36, -0.55]);
  makePart(jungleGroup, new THREE.SphereGeometry(0.28, 12, 10), cropMat, [1.16, 0.3, -0.52]);
  root.add(jungleGroup);

  // ================= 10. MARKET STREET (बाज़ार गली) =================
  const marketGroup = new THREE.Group();
  marketGroup.visible = false;
  makePart(marketGroup, new THREE.BoxGeometry(0.68, 0.56, 0.54), woodMat, [-1.05, 0.28, -0.26]);
  makePart(marketGroup, new THREE.CylinderGeometry(0.2, 0.15, 0.18, 14), bambooMat, [-1.05, 0.65, -0.26]);
  makePart(marketGroup, new THREE.SphereGeometry(0.11, 10, 8), glowMat, [-1.0, 0.72, -0.22]);
  makePart(marketGroup, new THREE.BoxGeometry(0.45, 0.38, 0.42), bambooMat, [1.02, 0.19, -0.3]);
  root.add(marketGroup);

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
  };

  function update(backgroundId: string, timeSec: number, hideProps = false) {
    Object.entries(sceneMap).forEach(([id, grp]) => {
      grp.visible = !hideProps && id === backgroundId;
    });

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
