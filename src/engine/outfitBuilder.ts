import * as THREE from 'three';
import type { RealOutfitId } from '../types/talk3d';

type DisposableResource = THREE.BufferGeometry | THREE.Material | THREE.Texture;

export interface RealOutfitAttachOptions {
  outfitId: RealOutfitId;
  bodyPivot: THREE.Group;
  torsoScaleX?: number;
  torsoScaleY?: number;
  torsoScaleZ?: number;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  castShadow?: boolean;
  track: <T extends DisposableResource>(res: T) => T;
}

function makeFabricTexture(
  baseHex: string,
  stripeHex: string,
  mode: 'zari' | 'plaid' | 'denim' | 'floral',
  track: <T extends DisposableResource>(res: T) => T
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  if (mode === 'plaid') {
    ctx.strokeStyle = stripeHex;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 6;
    for (let i = 16; i < 128; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(128, i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (mode === 'zari') {
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 96, 128, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let x = 6; x < 128; x += 16) {
      ctx.beginPath();
      ctx.arc(x, 105, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'denim') {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 128; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y + 12);
      ctx.stroke();
    }
  } else if (mode === 'floral') {
    ctx.fillStyle = stripeHex;
    for (let y = 18; y < 128; y += 32) {
      for (let x = 18; x < 128; x += 32) {
        ctx.beginPath();
        ctx.arc(x + ((y / 32) % 2) * 12, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return track(tex);
}

/**
 * Attaches genuine layered 3D garment meshes onto `bodyPivot` (positioned cleanly
 * over the rig's torso and waist). Compatible with `characterRig`, `fiveStarsRig`,
 * and `imageTo3dRig`.
 */
export function attachRealOutfit3D(opts: RealOutfitAttachOptions): THREE.Group | null {
  const {
    outfitId,
    bodyPivot,
    torsoScaleX = 1.0,
    torsoScaleY = 1.0,
    torsoScaleZ = 0.78,
    primaryColor = '#2563EB',
    secondaryColor = '#F8FAFC',
    accentColor = '#F59E0B',
    castShadow = true,
    track,
  } = opts;

  if (!outfitId || outfitId === 'default') return null;

  const outfitGroup = new THREE.Group();
  outfitGroup.name = `RealOutfit_${outfitId}`;
  outfitGroup.scale.set(torsoScaleX, torsoScaleY, torsoScaleZ / 0.78);
  bodyPivot.add(outfitGroup);

  const matPrimary = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(primaryColor),
      roughness: 0.62,
      metalness: 0.04,
      sheen: 0.28,
      sheenColor: new THREE.Color(accentColor),
    })
  );
  const matSecondary = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(secondaryColor),
      roughness: 0.56,
      metalness: 0.06,
      sheen: 0.25,
    })
  );
  const matGold = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.28,
      metalness: 0.78,
    })
  );
  const matSilver = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.85,
    })
  );
  const matLeather = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b1e0a,
      roughness: 0.45,
      metalness: 0.14,
    })
  );
  const matWhite = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.58,
      metalness: 0.02,
    })
  );

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1]
  ) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = castShadow;
    m.receiveShadow = castShadow;
    outfitGroup.add(m);
    return m;
  };

  switch (outfitId) {
    case 'kurta-pajama': {
      // Lower long kurta hem skirt
      const skirtProfile = [
        new THREE.Vector2(0.49, -0.22),
        new THREE.Vector2(0.47, -0.02),
        new THREE.Vector2(0.45, 0.16),
      ];
      addMesh(new THREE.LatheGeometry(skirtProfile, 24), matPrimary, [0, 0, 0], [0, 0, 0], [1, 1, 0.78]);

      // Mandarin kurta collar
      addMesh(new THREE.CylinderGeometry(0.195, 0.215, 0.11, 22), matPrimary, [0, 1.0, 0.01]);

      // Nehru Jacket Vest panels
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.CylinderGeometry(
            0.47,
            0.49,
            0.88,
            18,
            1,
            false,
            side < 0 ? 0.36 : -Math.PI + 0.36,
            Math.PI * 0.74
          ),
          matSecondary,
          [side * 0.055, 0.49, 0.02],
          [0, 0, 0],
          [1.02, 1.0, 0.82]
        );
      }
      // Front Nehru buttons & pocket square
      for (let b = 0; b < 4; b++) {
        addMesh(
          new THREE.CylinderGeometry(0.023, 0.023, 0.02, 14),
          matGold,
          [0.03, 0.84 - b * 0.15, 0.39],
          [Math.PI / 2, 0, 0]
        );
      }
      addMesh(new THREE.BoxGeometry(0.13, 0.022, 0.025), matGold, [0.22, 0.73, 0.37], [0, 0.3, 0]);
      addMesh(
        new THREE.ConeGeometry(0.05, 0.08, 4),
        matWhite,
        [0.22, 0.77, 0.37],
        [0.1, 0.4, -0.15],
        [1.1, 0.9, 0.35]
      );
      break;
    }

    case 'saree-drape': {
      const zariTex = makeFabricTexture(primaryColor, secondaryColor, 'zari', track);
      const sareeMat = track(
        new THREE.MeshPhysicalMaterial({
          map: zariTex,
          roughness: 0.42,
          metalness: 0.12,
          sheen: 0.75,
          sheenColor: new THREE.Color(secondaryColor),
        })
      );
      // Full-length pleated saree skirt down to ankles
      const sareeProfile = [
        new THREE.Vector2(0.45, -0.5),
        new THREE.Vector2(0.44, -0.24),
        new THREE.Vector2(0.42, 0.02),
        new THREE.Vector2(0.39, 0.24),
      ];
      addMesh(new THREE.LatheGeometry(sareeProfile, 28), sareeMat, [0, 0, 0], [0, 0, 0], [1, 1, 0.78]);
      // Golden zari waist & hem borders
      addMesh(
        new THREE.TorusGeometry(0.42, 0.022, 10, 28),
        matGold,
        [0, 0.18, 0],
        [Math.PI / 2, 0, 0],
        [1, 0.78, 1]
      );
      addMesh(
        new THREE.TorusGeometry(0.45, 0.024, 10, 28),
        matGold,
        [0, -0.47, 0],
        [Math.PI / 2, 0, 0],
        [1, 0.78, 1]
      );
      // Draped diagonal pallu sweeping over left shoulder
      const palluCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.35, 0.04, -0.27),
        new THREE.Vector3(-0.36, 0.68, -0.21),
        new THREE.Vector3(-0.27, 1.0, 0.02),
        new THREE.Vector3(-0.1, 0.72, 0.39),
        new THREE.Vector3(0.18, 0.36, 0.4),
        new THREE.Vector3(0.36, 0.1, 0.28),
      ]);
      addMesh(new THREE.TubeGeometry(palluCurve, 28, 0.095, 10, false), sareeMat, [0, 0, 0], [0, 0, 0], [1.2, 1, 0.42]);
      addMesh(new THREE.TubeGeometry(palluCurve, 28, 0.02, 8, false), matGold, [0.04, -0.02, 0.03]);
      addMesh(new THREE.SphereGeometry(0.03, 12, 10), matGold, [-0.26, 0.94, 0.22]);
      break;
    }

    case 'lehenga-choli': {
      const lehengaProfile = [
        new THREE.Vector2(0.72, -0.5),
        new THREE.Vector2(0.62, -0.25),
        new THREE.Vector2(0.48, 0.0),
        new THREE.Vector2(0.38, 0.22),
      ];
      addMesh(new THREE.LatheGeometry(lehengaProfile, 30), matPrimary, [0, 0, 0], [0, 0, 0], [1, 1, 0.8]);
      // Dual golden embroidery rings on lehenga flare
      addMesh(
        new THREE.TorusGeometry(0.71, 0.028, 10, 30),
        matGold,
        [0, -0.47, 0],
        [Math.PI / 2, 0, 0],
        [1, 0.8, 1]
      );
      addMesh(
        new THREE.TorusGeometry(0.385, 0.025, 10, 26),
        matGold,
        [0, 0.21, 0],
        [Math.PI / 2, 0, 0],
        [1, 0.8, 1]
      );
      // Festive net dupatta across arms & left shoulder
      const dupCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.34, 0.05, -0.25),
        new THREE.Vector3(-0.34, 0.72, -0.2),
        new THREE.Vector3(-0.27, 0.99, 0.02),
        new THREE.Vector3(-0.08, 0.65, 0.4),
        new THREE.Vector3(0.32, 0.26, 0.35),
      ]);
      addMesh(new THREE.TubeGeometry(dupCurve, 26, 0.072, 10, false), matSecondary, [0, 0, 0], [0, 0, 0], [1.18, 1, 0.42]);
      break;
    }

    case 'sherwani': {
      // Royal long coat skirt
      const coatProfile = [
        new THREE.Vector2(0.51, -0.28),
        new THREE.Vector2(0.49, -0.02),
        new THREE.Vector2(0.46, 0.22),
        new THREE.Vector2(0.47, 0.6),
        new THREE.Vector2(0.44, 0.86),
        new THREE.Vector2(0.28, 0.99),
      ];
      addMesh(new THREE.LatheGeometry(coatProfile, 26), matPrimary, [0, 0, 0], [0, 0, 0], [1.03, 1.0, 0.81]);
      // Golden mandarin collar & center placket piping
      addMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.13, 22), matGold, [0, 1.01, 0.01]);
      addMesh(new THREE.BoxGeometry(0.05, 1.05, 0.03), matGold, [0, 0.42, 0.4]);
      for (let b = 0; b < 5; b++) {
        addMesh(
          new THREE.CylinderGeometry(0.024, 0.024, 0.022, 14),
          matGold,
          [0, 0.86 - b * 0.16, 0.41],
          [Math.PI / 2, 0, 0]
        );
      }
      // Velvet royal stole over both shoulders
      for (const side of [-1, 1] as const) {
        const stoleCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.22, -0.04, 0.39),
          new THREE.Vector3(side * 0.27, 0.65, 0.36),
          new THREE.Vector3(side * 0.28, 1.02, 0.01),
          new THREE.Vector3(side * 0.25, 0.64, -0.32),
          new THREE.Vector3(side * 0.2, 0.12, -0.3),
        ]);
        addMesh(new THREE.TubeGeometry(stoleCurve, 22, 0.088, 10, false), matSecondary, [0, 0, 0], [0, 0, 0], [1.15, 1, 0.44]);
      }
      break;
    }

    case 'denim-hoodie': {
      const denimTex = makeFabricTexture(primaryColor, '#93C5FD', 'denim', track);
      const denimMat = track(
        new THREE.MeshStandardMaterial({ map: denimTex, roughness: 0.72, metalness: 0.05 })
      );
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.CylinderGeometry(
            0.47,
            0.49,
            0.88,
            18,
            1,
            false,
            side < 0 ? 0.42 : -Math.PI + 0.42,
            Math.PI * 0.72
          ),
          denimMat,
          [side * 0.06, 0.49, 0.02],
          [0, 0, 0],
          [1.04, 1.0, 0.82]
        );
        // Chest flap pocket + metal rivet button
        addMesh(new THREE.BoxGeometry(0.14, 0.13, 0.04), denimMat, [side * 0.21, 0.67, 0.36]);
        addMesh(new THREE.SphereGeometry(0.018, 10, 8), matSilver, [side * 0.21, 0.71, 0.39]);
        // Hoodie drawstring cord
        addMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), matSecondary, [side * 0.09, 0.76, 0.37], [0, 0, side * 0.06]);
        addMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.045, 8), matSilver, [side * 0.1, 0.59, 0.37]);
      }
      // Hoodie collar cowl behind neck
      addMesh(
        new THREE.TorusGeometry(0.28, 0.095, 12, 24, Math.PI * 1.18),
        matSecondary,
        [0, 0.98, -0.09],
        [Math.PI / 2 + 0.32, 0, Math.PI * 0.92]
      );
      break;
    }

    case 'business-suit': {
      // Crisp shirt center triangle & collar tabs
      addMesh(new THREE.BoxGeometry(0.18, 0.48, 0.04), matSecondary, [0, 0.76, 0.36]);
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.ConeGeometry(0.07, 0.13, 4),
          matSecondary,
          [side * 0.12, 0.96, 0.25],
          [0.45, 0, side * 0.65],
          [1, 1, 0.35]
        );
        // Suit jacket front panels + lapels
        addMesh(
          new THREE.CylinderGeometry(
            0.47,
            0.49,
            0.88,
            18,
            1,
            false,
            side < 0 ? 0.34 : -Math.PI + 0.34,
            Math.PI * 0.74
          ),
          matPrimary,
          [side * 0.055, 0.49, 0.02],
          [0, 0, 0],
          [1.03, 1.0, 0.82]
        );
        addMesh(
          new THREE.BoxGeometry(0.09, 0.46, 0.03),
          matPrimary,
          [side * 0.12, 0.74, 0.38],
          [0, 0, -side * 0.22]
        );
      }
      // Silk necktie knot & blade
      const tieMat = track(
        new THREE.MeshStandardMaterial({ color: new THREE.Color(accentColor), roughness: 0.35, metalness: 0.12 })
      );
      addMesh(new THREE.SphereGeometry(0.042, 12, 10), tieMat, [0, 0.93, 0.34]);
      addMesh(new THREE.ConeGeometry(0.055, 0.44, 4), tieMat, [0, 0.72, 0.37], [Math.PI, 0, 0], [1, 1, 0.3]);
      // Blazer buttons & belt buckle
      addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 14), matSilver, [0, 0.48, 0.4], [Math.PI / 2, 0, 0]);
      addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 14), matSilver, [0, 0.32, 0.4], [Math.PI / 2, 0, 0]);
      break;
    }

    case 'police-uniform': {
      // Shoulder epaulettes + golden stars
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.BoxGeometry(0.18, 0.032, 0.09),
          matPrimary,
          [side * 0.32, 0.94, 0.01],
          [0, 0, -side * 0.22]
        );
        for (let s = 0; s < 3; s++) {
          addMesh(
            new THREE.OctahedronGeometry(0.022, 0),
            matGold,
            [side * (0.26 + s * 0.045), 0.96 - s * 0.008, 0.01]
          );
        }
        // Chest uniform flap pockets
        addMesh(new THREE.BoxGeometry(0.14, 0.15, 0.04), matPrimary, [side * 0.2, 0.67, 0.355]);
        addMesh(new THREE.BoxGeometry(0.145, 0.045, 0.048), matPrimary, [side * 0.2, 0.73, 0.365]);
        addMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12), matGold, [side * 0.2, 0.71, 0.39], [Math.PI / 2, 0, 0]);
      }
      // Shirt collar + whistle lanyard cord
      addMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.11, 22), matPrimary, [0, 1.0, 0.01]);
      // Sam Browne Leather Waist Belt + Cross-Chest Strap + Brass Buckle
      addMesh(new THREE.CylinderGeometry(0.49, 0.49, 0.085, 26), matLeather, [0, 0.16, 0], [0, 0, 0], [1, 1, 0.79]);
      addMesh(new THREE.BoxGeometry(0.11, 0.09, 0.035), matGold, [0, 0.16, 0.39]);
      const crossCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3, 0.18, 0.36),
        new THREE.Vector3(0.02, 0.62, 0.39),
        new THREE.Vector3(0.32, 0.95, 0.02),
        new THREE.Vector3(0.12, 0.58, -0.34),
        new THREE.Vector3(-0.24, 0.18, -0.34),
      ]);
      addMesh(new THREE.TubeGeometry(crossCurve, 22, 0.035, 8, false), matLeather);
      // Chest badge plate
      addMesh(new THREE.BoxGeometry(0.12, 0.042, 0.025), matSilver, [-0.2, 0.78, 0.365]);
      break;
    }

    case 'doctor-coat': {
      // Crisp white medical coat open front panels + lower lab coat skirt
      const coatSkirt = [
        new THREE.Vector2(0.5, -0.26),
        new THREE.Vector2(0.48, 0.02),
        new THREE.Vector2(0.46, 0.24),
      ];
      addMesh(new THREE.LatheGeometry(coatSkirt, 24), matWhite, [0, 0, 0], [0, 0, 0], [1.02, 1, 0.8]);
      // Inner blue scrubs shirt V
      addMesh(new THREE.BoxGeometry(0.16, 0.44, 0.04), matSecondary, [0, 0.75, 0.36]);
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.CylinderGeometry(
            0.47,
            0.49,
            0.88,
            18,
            1,
            false,
            side < 0 ? 0.35 : -Math.PI + 0.35,
            Math.PI * 0.74
          ),
          matWhite,
          [side * 0.055, 0.49, 0.02],
          [0, 0, 0],
          [1.04, 1.0, 0.82]
        );
        // Lapel & lower hip pocket
        addMesh(new THREE.BoxGeometry(0.085, 0.4, 0.03), matWhite, [side * 0.12, 0.74, 0.38], [0, 0, -side * 0.2]);
        addMesh(new THREE.BoxGeometry(0.16, 0.18, 0.04), matWhite, [side * 0.23, 0.3, 0.37]);
      }
      // 3D Stethoscope around neck + chestpiece diaphragm!
      const stethMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.22 }));
      const stethCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22, 0.56, 0.39),
        new THREE.Vector3(-0.24, 0.92, 0.25),
        new THREE.Vector3(0, 1.04, -0.18),
        new THREE.Vector3(0.24, 0.92, 0.25),
        new THREE.Vector3(0.18, 0.5, 0.41),
      ]);
      addMesh(new THREE.TubeGeometry(stethCurve, 26, 0.024, 8, false), stethMat);
      addMesh(new THREE.CylinderGeometry(0.052, 0.052, 0.024, 18), matSilver, [0.18, 0.48, 0.42], [Math.PI / 2, 0, 0]);
      break;
    }

    case 'sports-jersey': {
      // Athletic contrast V-collar + twin shoulder stripes + team crest + waistband
      addMesh(
        new THREE.TorusGeometry(0.23, 0.048, 12, 26),
        matSecondary,
        [0, 0.97, 0.02],
        [Math.PI / 2 + 0.12, 0, 0]
      );
      for (const side of [-1, 1] as const) {
        addMesh(
          new THREE.BoxGeometry(0.22, 0.042, 0.08),
          matSecondary,
          [side * 0.33, 0.9, 0.02],
          [0, 0, -side * 0.24]
        );
      }
      // Bold chest athletic stripe + crest
      addMesh(
        new THREE.CylinderGeometry(0.475, 0.495, 0.16, 24),
        matSecondary,
        [0, 0.58, 0],
        [0, 0, 0],
        [1.01, 1, 0.8]
      );
      addMesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.024, 16),
        matGold,
        [0.2, 0.76, 0.37],
        [Math.PI / 2, 0, 0]
      );
      break;
    }

    case 'farmer-dhoti': {
      // Wrapped white traditional dhoti down to ankles + kurta placket
      const dhotiProfile = [
        new THREE.Vector2(0.44, -0.46),
        new THREE.Vector2(0.45, -0.2),
        new THREE.Vector2(0.46, 0.05),
        new THREE.Vector2(0.44, 0.2),
      ];
      addMesh(new THREE.LatheGeometry(dhotiProfile, 26), matWhite, [0, 0, 0], [0, 0, 0], [1, 1, 0.79]);
      addMesh(
        new THREE.TorusGeometry(0.44, 0.036, 10, 26),
        matWhite,
        [0, 0.16, 0],
        [Math.PI / 2, 0, 0],
        [1, 0.79, 1]
      );
      // Kurta front placket & buttons
      addMesh(new THREE.BoxGeometry(0.06, 0.36, 0.03), matWhite, [0, 0.8, 0.37]);
      for (let b = 0; b < 3; b++) {
        addMesh(new THREE.SphereGeometry(0.018, 10, 8), matSilver, [0, 0.9 - b * 0.08, 0.39]);
      }
      // Checkered cotton Gamcha towel slung over left shoulder
      const gamchaTex = makeFabricTexture('#F8FAFC', secondaryColor, 'plaid', track);
      const gamchaMat = track(
        new THREE.MeshStandardMaterial({ map: gamchaTex, roughness: 0.84, metalness: 0.02 })
      );
      const gamchaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22, 0.22, 0.39),
        new THREE.Vector3(-0.27, 0.68, 0.35),
        new THREE.Vector3(-0.28, 1.02, 0.01),
        new THREE.Vector3(-0.25, 0.68, -0.32),
        new THREE.Vector3(-0.2, 0.28, -0.3),
      ]);
      addMesh(new THREE.TubeGeometry(gamchaCurve, 22, 0.085, 10, false), gamchaMat, [0, 0, 0], [0, 0, 0], [1.18, 1, 0.4]);
      break;
    }

    default:
      break;
  }

  return outfitGroup;
}
