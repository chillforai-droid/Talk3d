import * as THREE from 'three';
import type { StageObjectPlacement, StageObjectType } from '../types/talk3d';
import { getStageObjectPreset } from '../config/storyPresets';

type DisposableRes = { dispose: () => void };

export interface StageObjectBuildHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  steering?: THREE.Object3D;
  flame?: THREE.Object3D;
  dispose: () => void;
}

function makeCharpaiCanvasTex(track: <T extends DisposableRes>(r: T) => T): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#B47B44';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#E5B887';
  ctx.lineWidth = 8;
  for (let i = -256; i < 512; i += 28) {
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
  for (let i = -256; i < 512; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i + 6, 0);
    ctx.lineTo(i + 262, 256);
    ctx.stroke();
  }
  const tex = track(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.2);
  return tex;
}

function makeQuiltCanvasTex(hexColor: string, track: <T extends DisposableRes>(r: T) => T): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = hexColor || '#DB2777';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      if (((x + y) / 32) % 2 === 0) ctx.fillRect(x + 4, y + 4, 24, 24);
    }
  }
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 236, 236);
  const tex = track(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addWheel(
  parent: THREE.Object3D,
  radius: number,
  width: number,
  x: number,
  y: number,
  z: number,
  rubberMat: THREE.Material,
  rimMat: THREE.Material,
  spokeMat: THREE.Material,
  track: <T extends DisposableRes>(r: T) => T,
  detailed = true
): THREE.Group {
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(x, y, z);

  const tire = new THREE.Mesh(
    track(new THREE.TorusGeometry(radius * 0.78, radius * 0.24, 12, 24)),
    rubberMat
  );
  tire.rotation.y = Math.PI / 2;
  tire.scale.set(1, 1, width / Math.max(0.06, radius * 0.45));
  wheelPivot.add(tire);

  const rim = new THREE.Mesh(
    track(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.65, 16)),
    rimMat
  );
  rim.rotation.z = Math.PI / 2;
  wheelPivot.add(rim);

  const hub = new THREE.Mesh(
    track(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.9, 12)),
    spokeMat
  );
  hub.rotation.z = Math.PI / 2;
  wheelPivot.add(hub);

  if (detailed) {
    const spokeGeo = track(new THREE.BoxGeometry(width * 0.22, radius * 1.06, radius * 0.09));
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(spokeGeo, spokeMat);
      sp.rotation.x = (i / 4) * Math.PI;
      wheelPivot.add(sp);
    }
  }

  parent.add(wheelPivot);
  return wheelPivot;
}

/**
 * Builds composite multi-part procedural 3D vehicles (Bike, Scooter, Car, Tractor, Auto, Bicycle)
 * and home/village objects (Chair, Sofa, Table, Bed/Palang, Charpai, TV, Fridge, Chulha, Cupboard,
 * Lamp, Tree, Water Pots, Tea Bench, Bucket). Every model pivots at bottom-center (y = 0).
 */
export function buildStageObject3D(
  type: StageObjectType,
  colorHex?: string
): StageObjectBuildHandle {
  const preset = getStageObjectPreset(type);
  const mainHex = colorHex || preset.defaultColor;

  const disposables: DisposableRes[] = [];
  const track = <T extends DisposableRes>(r: T): T => {
    disposables.push(r);
    return r;
  };

  const group = new THREE.Group();
  group.name = `StageObj_${type}`;
  group.userData.stageObjectType = type;

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Object3D[] = [];
  let steering: THREE.Object3D | undefined;
  let flame: THREE.Object3D | undefined;

  // Shared PBR Materials
  const primaryMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(mainHex),
      roughness: 0.34,
      metalness: preset.isVehicle ? 0.32 : 0.05,
      clearcoat: preset.isVehicle ? 0.65 : 0.0,
      clearcoatRoughness: 0.22,
    })
  );
  const darkRubberMat = track(
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.05 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.18, metalness: 0.9 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.68 })
  );
  const seatLeatherMat = track(
    new THREE.MeshStandardMaterial({ color: 0x271912, roughness: 0.68, metalness: 0.04 })
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.72, metalness: 0.04 })
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4b2a14, roughness: 0.64, metalness: 0.06 })
  );
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.56,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    })
  );
  const taillightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    })
  );
  const fabricCushionMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(mainHex),
      roughness: 0.85,
      metalness: 0.02,
      sheen: 0.4,
    })
  );

  // Subtle grounded contact shadow ring under every object
  const shadowCircle = new THREE.Mesh(
    track(new THREE.CircleGeometry(preset.isVehicle ? 1.05 : 0.72, 24)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      })
    )
  );
  shadowCircle.rotation.x = -Math.PI / 2;
  shadowCircle.position.y = 0.008;
  group.add(shadowCircle);

  switch (type) {
    case 'bike': {
      // Rear & front wheels
      wheels.push(addWheel(group, 0.34, 0.13, 0, 0.34, -0.68, darkRubberMat, chromeMat, darkMetalMat, track));
      wheels.push(addWheel(group, 0.34, 0.12, 0, 0.34, 0.72, darkRubberMat, chromeMat, darkMetalMat, track));
      // Chassis & engine block
      const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.28, 0.92)), darkMetalMat);
      frame.position.set(0, 0.56, -0.02);
      bodyGroup.add(frame);
      const engine = new THREE.Mesh(track(new THREE.CylinderGeometry(0.17, 0.17, 0.28, 12)), chromeMat);
      engine.rotation.z = Math.PI / 2;
      engine.position.set(0, 0.44, 0.08);
      bodyGroup.add(engine);
      // Fuel tank
      const tank = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.16, 0.34, 8, 14)), primaryMat);
      tank.rotation.x = Math.PI / 2 - 0.12;
      tank.position.set(0, 0.86, 0.16);
      bodyGroup.add(tank);
      // Seat
      const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.1, 0.62)), seatLeatherMat);
      seat.position.set(0, 0.76, -0.34);
      bodyGroup.add(seat);
      // Front forks
      const forkGeo = track(new THREE.CylinderGeometry(0.025, 0.022, 0.72, 8));
      for (const sx of [-0.09, 0.09]) {
        const fork = new THREE.Mesh(forkGeo, chromeMat);
        fork.position.set(sx, 0.64, 0.6);
        fork.rotation.x = -0.34;
        bodyGroup.add(fork);
      }
      // Handlebar
      const handleGroup = new THREE.Group();
      handleGroup.position.set(0, 0.96, 0.46);
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.68, 10)), chromeMat);
      bar.rotation.z = Math.PI / 2;
      handleGroup.add(bar);
      for (const sx of [-0.31, 0.31]) {
        const grip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10)), darkRubberMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(sx, 0, 0);
        handleGroup.add(grip);
      }
      bodyGroup.add(handleGroup);
      steering = handleGroup;
      // Headlight & exhaust & taillight
      const lamp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.1, 0.12, 14)), headlightMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(0, 0.88, 0.66);
      bodyGroup.add(lamp);
      const exhaust = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.048, 0.82, 10)), chromeMat);
      exhaust.rotation.x = Math.PI / 2 - 0.1;
      exhaust.position.set(0.18, 0.34, -0.36);
      bodyGroup.add(exhaust);
      const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.07, 0.06)), taillightMat);
      tail.position.set(0, 0.72, -0.78);
      bodyGroup.add(tail);
      break;
    }

    case 'scooter': {
      wheels.push(addWheel(group, 0.24, 0.11, 0, 0.24, -0.58, darkRubberMat, chromeMat, darkMetalMat, track, false));
      wheels.push(addWheel(group, 0.24, 0.11, 0, 0.24, 0.6, darkRubberMat, chromeMat, darkMetalMat, track, false));
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.1, 0.82)), darkMetalMat);
      deck.position.set(0, 0.28, 0.05);
      bodyGroup.add(deck);
      const rearBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.42, 0.66)), primaryMat);
      rearBody.position.set(0, 0.5, -0.42);
      bodyGroup.add(rearBody);
      const frontApron = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.72, 0.24)), primaryMat);
      frontApron.position.set(0, 0.64, 0.52);
      frontApron.rotation.x = -0.18;
      bodyGroup.add(frontApron);
      const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.12, 0.62)), seatLeatherMat);
      seat.position.set(0, 0.74, -0.35);
      bodyGroup.add(seat);
      const handleGroup = new THREE.Group();
      handleGroup.position.set(0, 1.0, 0.42);
      const cowl = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.14, 0.18)), primaryMat);
      handleGroup.add(cowl);
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.66, 8)), chromeMat);
      bar.rotation.z = Math.PI / 2;
      handleGroup.add(bar);
      const hl = new THREE.Mesh(track(new THREE.CircleGeometry(0.09, 14)), headlightMat);
      hl.position.set(0, 0, 0.095);
      handleGroup.add(hl);
      bodyGroup.add(handleGroup);
      steering = handleGroup;
      const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.08, 0.06)), taillightMat);
      tail.position.set(0, 0.64, -0.76);
      bodyGroup.add(tail);
      break;
    }

    case 'car': {
      shadowCircle.scale.set(1.45, 1.7, 1);
      // 4 wheels
      for (const sx of [-0.74, 0.74]) {
        wheels.push(addWheel(group, 0.32, 0.22, sx, 0.32, 0.88, darkRubberMat, chromeMat, darkMetalMat, track));
        wheels.push(addWheel(group, 0.32, 0.22, sx, 0.32, -0.88, darkRubberMat, chromeMat, darkMetalMat, track));
      }
      // Lower chassis & fenders
      const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.46, 2.82)), primaryMat);
      chassis.position.set(0, 0.54, 0);
      bodyGroup.add(chassis);
      // Tall open-side cartoon roof cabin so seated driver's head stays 100% clear & visible
      const roof = new THREE.Mesh(track(new THREE.BoxGeometry(1.34, 0.1, 1.56)), primaryMat);
      roof.position.set(0, 1.82, -0.18);
      bodyGroup.add(roof);
      const pillarGeo = track(new THREE.BoxGeometry(0.08, 1.06, 0.08));
      for (const [px, pz] of [
        [-0.62, 0.52],
        [0.62, 0.52],
        [-0.62, -0.92],
        [0.62, -0.92],
      ]) {
        const pillar = new THREE.Mesh(pillarGeo, primaryMat);
        pillar.position.set(px, 1.29, pz);
        if (pz > 0) pillar.rotation.x = -0.16;
        bodyGroup.add(pillar);
      }
      // Front tinted windshield
      const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(1.2, 0.92)), glassMat);
      windshield.position.set(0, 1.32, 0.58);
      windshield.rotation.x = -0.16;
      bodyGroup.add(windshield);
      // Rear window
      const rearGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(1.2, 0.88)), glassMat);
      rearGlass.position.set(0, 1.32, -0.92);
      rearGlass.rotation.y = Math.PI;
      bodyGroup.add(rearGlass);
      // Interior seats + steering wheel
      const bench = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.18, 0.72)), seatLeatherMat);
      bench.position.set(0, 0.48, -0.08);
      bodyGroup.add(bench);
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(-0.24, 0.96, 0.4);
      const sw = new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.026, 8, 18)), darkRubberMat);
      sw.rotation.x = 0.5;
      wheelGroup.add(sw);
      bodyGroup.add(wheelGroup);
      steering = wheelGroup;
      // Bumpers, grille, headlights, taillights
      const frontBumper = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.16, 0.16)), darkMetalMat);
      frontBumper.position.set(0, 0.36, 1.38);
      bodyGroup.add(frontBumper);
      const rearBumper = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.16, 0.16)), darkMetalMat);
      rearBumper.position.set(0, 0.36, -1.38);
      bodyGroup.add(rearBumper);
      for (const sx of [-0.46, 0.46]) {
        const hl = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.16, 0.08)), headlightMat);
        hl.position.set(sx, 0.64, 1.38);
        bodyGroup.add(hl);
        const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.14, 0.08)), taillightMat);
        tl.position.set(sx, 0.64, -1.38);
        bodyGroup.add(tl);
      }
      break;
    }

    case 'tractor': {
      shadowCircle.scale.set(1.35, 1.5, 1);
      // Giant lugged rear wheels + smaller front wheels
      for (const sx of [-0.74, 0.74]) {
        wheels.push(addWheel(group, 0.62, 0.34, sx, 0.62, -0.58, darkRubberMat, primaryMat, darkMetalMat, track));
        wheels.push(addWheel(group, 0.32, 0.18, sx * 0.74, 0.32, 0.92, darkRubberMat, chromeMat, darkMetalMat, track));
      }
      // Engine chassis & hood
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.34, 1.85)), darkMetalMat);
      base.position.set(0, 0.56, 0.05);
      bodyGroup.add(base);
      const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.54, 1.18)), primaryMat);
      hood.position.set(0, 0.96, 0.46);
      bodyGroup.add(hood);
      // Front radiator grille
      const grille = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.42, 0.08)), darkMetalMat);
      grille.position.set(0, 0.94, 1.06);
      bodyGroup.add(grille);
      // Headlights
      for (const sx of [-0.42, 0.42]) {
        const hl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.08, 0.12, 12)), headlightMat);
        hl.rotation.x = Math.PI / 2;
        hl.position.set(sx, 1.02, 0.96);
        bodyGroup.add(hl);
      }
      // Vertical exhaust silencer pipe
      const exhaust = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 10)), darkMetalMat);
      exhaust.position.set(0.28, 1.56, 0.62);
      bodyGroup.add(exhaust);
      // Rear fenders
      for (const sx of [-0.66, 0.66]) {
        const fender = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.1, 0.92)), primaryMat);
        fender.position.set(sx, 1.24, -0.58);
        bodyGroup.add(fender);
      }
      // Raised driver seat & steering column
      const seatBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.12, 0.42)), seatLeatherMat);
      seatBase.position.set(0, 1.02, -0.44);
      bodyGroup.add(seatBase);
      const seatBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.34, 0.1)), seatLeatherMat);
      seatBack.position.set(0, 1.2, -0.62);
      bodyGroup.add(seatBack);
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.04, 0.62, 10)), darkMetalMat);
      col.position.set(0, 1.2, 0.06);
      col.rotation.x = -0.3;
      bodyGroup.add(col);
      const swGroup = new THREE.Group();
      swGroup.position.set(0, 1.48, 0.04);
      const sw = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.028, 8, 18)), darkRubberMat);
      sw.rotation.x = 0.72;
      swGroup.add(sw);
      bodyGroup.add(swGroup);
      steering = swGroup;
      break;
    }

    case 'auto-rickshaw': {
      shadowCircle.scale.set(1.2, 1.35, 1);
      // 3 wheels (1 front, 2 rear)
      wheels.push(addWheel(group, 0.25, 0.14, 0, 0.25, 0.88, darkRubberMat, chromeMat, darkMetalMat, track, false));
      wheels.push(addWheel(group, 0.25, 0.16, -0.62, 0.25, -0.68, darkRubberMat, chromeMat, darkMetalMat, track, false));
      wheels.push(addWheel(group, 0.25, 0.16, 0.62, 0.25, -0.68, darkRubberMat, chromeMat, darkMetalMat, track, false));
      const greenMat = track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42, metalness: 0.22 }));
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.28, 1.9)), greenMat);
      base.position.set(0, 0.42, -0.04);
      bodyGroup.add(base);
      const frontCowl = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.56, 0.32)), greenMat);
      frontCowl.position.set(0, 0.66, 0.82);
      bodyGroup.add(frontCowl);
      const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.12, 1.72)), primaryMat);
      canopy.position.set(0, 1.94, -0.06);
      bodyGroup.add(canopy);
      for (const [px, pz] of [
        [-0.56, 0.68],
        [0.56, 0.68],
        [-0.56, -0.84],
        [0.56, -0.84],
      ]) {
        const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 1.44, 8)), darkMetalMat);
        p.position.set(px, 1.22, pz);
        bodyGroup.add(p);
      }
      const ws = new THREE.Mesh(track(new THREE.PlaneGeometry(1.06, 0.8)), glassMat);
      ws.position.set(0, 1.36, 0.72);
      bodyGroup.add(ws);
      const driverSeat = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.12, 0.36)), seatLeatherMat);
      driverSeat.position.set(0, 0.62, 0.24);
      bodyGroup.add(driverSeat);
      const autoHandle = new THREE.Group();
      autoHandle.position.set(0, 0.96, 0.68);
      const ahBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 8)), chromeMat);
      ahBar.rotation.z = Math.PI / 2;
      autoHandle.add(ahBar);
      bodyGroup.add(autoHandle);
      steering = autoHandle;
      const seat = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.14, 0.48)), seatLeatherMat);
      seat.position.set(0, 0.64, -0.58);
      bodyGroup.add(seat);
      const hl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.1, 0.1, 12)), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(0, 0.7, 1.0);
      bodyGroup.add(hl);
      break;
    }

    case 'bicycle': {
      wheels.push(addWheel(group, 0.36, 0.06, 0, 0.36, -0.62, darkRubberMat, chromeMat, chromeMat, track));
      wheels.push(addWheel(group, 0.36, 0.06, 0, 0.36, 0.64, darkRubberMat, chromeMat, chromeMat, track));
      const tubeGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 0.92, 8));
      const topBar = new THREE.Mesh(tubeGeo, primaryMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(0, 0.82, 0.02);
      bodyGroup.add(topBar);
      const downBar = new THREE.Mesh(tubeGeo, primaryMat);
      downBar.rotation.x = 0.78;
      downBar.position.set(0, 0.56, 0.16);
      bodyGroup.add(downBar);
      const seatPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8)), chromeMat);
      seatPost.position.set(0, 0.68, -0.22);
      bodyGroup.add(seatPost);
      const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.07, 0.28)), seatLeatherMat);
      saddle.position.set(0, 0.96, -0.22);
      bodyGroup.add(saddle);
      const handleGroup = new THREE.Group();
      handleGroup.position.set(0, 1.0, 0.44);
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.58, 8)), chromeMat);
      bar.rotation.z = Math.PI / 2;
      handleGroup.add(bar);
      bodyGroup.add(handleGroup);
      steering = handleGroup;
      // Front wicker basket
      const basket = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.32, 0.22, 0.22)),
        track(new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.9 }))
      );
      basket.position.set(0, 0.9, 0.62);
      bodyGroup.add(basket);
      break;
    }

    case 'chair': {
      const legGeo = track(new THREE.BoxGeometry(0.07, 0.48, 0.07));
      for (const [lx, lz] of [
        [-0.26, -0.24],
        [0.26, -0.24],
        [-0.26, 0.24],
        [0.26, 0.24],
      ]) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(lx, 0.24, lz);
        bodyGroup.add(leg);
      }
      const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.09, 0.58)), woodMat);
      seat.position.set(0, 0.48, 0);
      bodyGroup.add(seat);
      const cushion = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.06, 0.52)), fabricCushionMat);
      cushion.position.set(0, 0.55, 0.01);
      bodyGroup.add(cushion);
      const backrest = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.58, 0.07)), woodMat);
      backrest.position.set(0, 0.82, -0.25);
      bodyGroup.add(backrest);
      break;
    }

    case 'sofa': {
      shadowCircle.scale.set(1.5, 1.0, 1);
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.36, 0.82)), fabricCushionMat);
      base.position.set(0, 0.28, 0);
      bodyGroup.add(base);
      const back = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.58, 0.22)), fabricCushionMat);
      back.position.set(0, 0.68, -0.32);
      bodyGroup.add(back);
      for (const sx of [-0.82, 0.82]) {
        const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.52, 0.82)), fabricCushionMat);
        arm.position.set(sx, 0.46, 0);
        bodyGroup.add(arm);
      }
      const pillowMat = track(new THREE.MeshPhysicalMaterial({ color: 0xfef08a, roughness: 0.9, sheen: 0.4 }));
      for (const sx of [-0.56, 0.56]) {
        const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.28, 0.1)), pillowMat);
        p.position.set(sx, 0.62, -0.14);
        p.rotation.z = sx < 0 ? 0.18 : -0.18;
        bodyGroup.add(p);
      }
      for (const [lx, lz] of [
        [-0.76, -0.3],
        [0.76, -0.3],
        [-0.76, 0.3],
        [0.76, 0.3],
      ]) {
        const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.03, 0.12, 8)), darkWoodMat);
        leg.position.set(lx, 0.06, lz);
        bodyGroup.add(leg);
      }
      break;
    }

    case 'table': {
      shadowCircle.scale.set(1.35, 1.0, 1);
      const top = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.08, 0.88)), woodMat);
      top.position.set(0, 0.72, 0);
      bodyGroup.add(top);
      const legGeo = track(new THREE.BoxGeometry(0.08, 0.7, 0.08));
      for (const [lx, lz] of [
        [-0.6, -0.34],
        [0.6, -0.34],
        [-0.6, 0.34],
        [0.6, 0.34],
      ]) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(lx, 0.35, lz);
        bodyGroup.add(leg);
      }
      break;
    }

    case 'charpai': {
      shadowCircle.scale.set(1.55, 1.05, 1);
      const ropeTex = makeCharpaiCanvasTex(track);
      const ropeMat = track(new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.92 }));
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(1.72, 0.08, 0.96)), ropeMat);
      deck.position.set(0, 0.44, 0);
      bodyGroup.add(deck);
      const railZ = track(new THREE.CylinderGeometry(0.045, 0.045, 1.82, 10));
      for (const rz of [-0.48, 0.48]) {
        const r = new THREE.Mesh(railZ, darkWoodMat);
        r.rotation.z = Math.PI / 2;
        r.position.set(0, 0.44, rz);
        bodyGroup.add(r);
      }
      const legGeo = track(new THREE.CylinderGeometry(0.052, 0.04, 0.5, 10));
      for (const [lx, lz] of [
        [-0.84, -0.46],
        [0.84, -0.46],
        [-0.84, 0.46],
        [0.84, 0.46],
      ]) {
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(lx, 0.25, lz);
        bodyGroup.add(leg);
      }
      break;
    }

    case 'bed-palang': {
      shadowCircle.scale.set(1.65, 1.15, 1);
      const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.34, 1.24)), darkWoodMat);
      frame.position.set(0, 0.28, 0);
      bodyGroup.add(frame);
      const headboard = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.92, 0.1)), woodMat);
      headboard.position.set(0, 0.62, -0.58);
      bodyGroup.add(headboard);
      const quiltTex = makeQuiltCanvasTex(mainHex, track);
      const mattress = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.74, 0.18, 1.1)),
        track(new THREE.MeshStandardMaterial({ map: quiltTex, roughness: 0.88 }))
      );
      mattress.position.set(0, 0.52, 0.02);
      bodyGroup.add(mattress);
      const pillowMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
      for (const sx of [-0.46, 0.46]) {
        const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.14, 0.3)), pillowMat);
        p.position.set(sx, 0.66, -0.34);
        bodyGroup.add(p);
      }
      break;
    }

    case 'tv-set': {
      const stand = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.52, 0.42)), darkWoodMat);
      stand.position.set(0, 0.26, 0);
      bodyGroup.add(stand);
      const neck = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.16, 0.1)), darkMetalMat);
      neck.position.set(0, 0.6, 0);
      bodyGroup.add(neck);
      const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.68, 0.07)), darkMetalMat);
      frame.position.set(0, 0.98, 0);
      bodyGroup.add(frame);
      const screen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1.06, 0.58)),
        track(
          new THREE.MeshStandardMaterial({
            color: 0x0f172a,
            emissive: 0x1d4ed8,
            emissiveIntensity: 0.38,
            roughness: 0.12,
          })
        )
      );
      screen.position.set(0, 0.98, 0.04);
      bodyGroup.add(screen);
      break;
    }

    case 'fridge': {
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 1.68, 0.68)), primaryMat);
      body.position.set(0, 0.84, 0);
      bodyGroup.add(body);
      const divider = new THREE.Mesh(track(new THREE.BoxGeometry(0.78, 0.025, 0.04)), darkMetalMat);
      divider.position.set(0, 1.12, 0.34);
      bodyGroup.add(divider);
      for (const hy of [1.34, 0.82]) {
        const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.28, 0.06)), chromeMat);
        handle.position.set(-0.26, hy, 0.36);
        bodyGroup.add(handle);
      }
      break;
    }

    case 'chulha-stove': {
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.32, 0.56)), primaryMat);
      base.position.set(0, 0.16, 0);
      bodyGroup.add(base);
      const flameGroup = new THREE.Group();
      flameGroup.position.set(0, 0.38, 0);
      const f = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.11, 0.22, 10)),
        track(new THREE.MeshBasicMaterial({ color: 0xf97316 }))
      );
      flameGroup.add(f);
      bodyGroup.add(flameGroup);
      flame = flameGroup;
      const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.22, 0.26, 16)), darkMetalMat);
      pot.position.set(0, 0.48, 0);
      bodyGroup.add(pot);
      break;
    }

    case 'cupboard': {
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 1.78, 0.52)), primaryMat);
      body.position.set(0, 0.89, 0);
      bodyGroup.add(body);
      const seam = new THREE.Mesh(track(new THREE.BoxGeometry(0.025, 1.72, 0.03)), darkWoodMat);
      seam.position.set(0, 0.89, 0.26);
      bodyGroup.add(seam);
      for (const hx of [-0.1, 0.1]) {
        const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.035, 10, 10)), chromeMat);
        knob.position.set(hx, 0.92, 0.28);
        bodyGroup.add(knob);
      }
      break;
    }

    case 'lamp': {
      const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16)), darkMetalMat);
      base.position.set(0, 0.03, 0);
      bodyGroup.add(base);
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 1.48, 10)), chromeMat);
      pole.position.set(0, 0.78, 0);
      bodyGroup.add(pole);
      const shade = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.18, 0.3, 0.34, 18, 1, true)),
        track(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(mainHex),
            emissive: 0xfde047,
            emissiveIntensity: 0.45,
            side: THREE.DoubleSide,
            roughness: 0.7,
          })
        )
      );
      shade.position.set(0, 1.54, 0);
      bodyGroup.add(shade);
      break;
    }

    case 'tree': {
      shadowCircle.scale.set(1.4, 1.4, 1);
      const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.22, 1.65, 10)), darkWoodMat);
      trunk.position.set(0, 0.82, 0);
      bodyGroup.add(trunk);
      const leafMat1 = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(mainHex), roughness: 0.88 }));
      const leafMat2 = track(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(mainHex).offsetHSL(0.02, 0.05, 0.08),
          roughness: 0.84,
        })
      );
      for (const [lx, ly, lz, r, mat] of [
        [0, 2.05, 0, 0.78, leafMat1],
        [-0.48, 1.82, 0.22, 0.56, leafMat2],
        [0.48, 1.86, -0.18, 0.58, leafMat2],
        [0.12, 2.48, -0.08, 0.5, leafMat1],
      ] as const) {
        const canopy = new THREE.Mesh(track(new THREE.DodecahedronGeometry(r, 1)), mat);
        canopy.position.set(lx, ly, lz);
        bodyGroup.add(canopy);
      }
      break;
    }

    case 'well-pot': {
      const stand = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.22, 0.46)), woodMat);
      stand.position.set(0, 0.11, 0);
      bodyGroup.add(stand);
      const potMat = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(mainHex), roughness: 0.78 }));
      for (const [px, r] of [
        [-0.22, 0.2],
        [0.24, 0.17],
      ] as const) {
        const belly = new THREE.Mesh(track(new THREE.SphereGeometry(r, 16, 14)), potMat);
        belly.position.set(px, 0.22 + r, 0);
        bodyGroup.add(belly);
        const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(r * 0.45, r * 0.35, 0.1, 14)), potMat);
        neck.position.set(px, 0.22 + r * 2, 0);
        bodyGroup.add(neck);
      }
      break;
    }

    case 'stool-box': {
      shadowCircle.scale.set(1.3, 0.8, 1);
      const bench = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 0.08, 0.46)), woodMat);
      bench.position.set(0, 0.46, 0);
      bodyGroup.add(bench);
      const legGeo = track(new THREE.BoxGeometry(0.08, 0.44, 0.38));
      for (const lx of [-0.52, 0.52]) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(lx, 0.22, 0);
        bodyGroup.add(leg);
      }
      break;
    }

    case 'bucket': {
      const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.16, 0.38, 16)), primaryMat);
      body.position.set(0, 0.19, 0);
      bodyGroup.add(body);
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.22, 0.015, 8, 20)), chromeMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, 0.38, 0);
      bodyGroup.add(rim);
      const handle = new THREE.Mesh(track(new THREE.TorusGeometry(0.21, 0.012, 8, 18, Math.PI)), chromeMat);
      handle.position.set(0, 0.38, 0);
      bodyGroup.add(handle);
      break;
    }
  }

  return {
    group,
    bodyGroup,
    wheels,
    steering,
    flame,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

/**
 * Computes world-space seat position and scale for a character mounted onto a StageObjectPlacement.
 * Supports optional user fine-tune offsets (offsetX, offsetY, offsetZ) and custom scale.
 */
export function computeMountedSeatTransform(
  obj: StageObjectPlacement,
  placement?: { offsetX?: number; offsetY?: number; offsetZ?: number; scale?: number } | null
): {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
} {
  const preset = getStageObjectPreset(obj.type);
  const s = obj.scale || 1;
  const sin = Math.sin(obj.rotationY);
  const cos = Math.cos(obj.rotationY);
  const lx = (preset.seatOffset.x + (placement?.offsetX ?? 0)) * s;
  const ly = (preset.seatOffset.y + (placement?.offsetY ?? 0)) * s;
  const lz = (preset.seatOffset.z + (placement?.offsetZ ?? 0)) * s;
  const riderScale = (preset.seatScale ?? 0.9) * s * (placement?.scale ?? 1);
  return {
    x: obj.x + lx * cos + lz * sin,
    y: ly,
    z: obj.z - lx * sin + lz * cos,
    rotY: obj.rotationY,
    scale: Math.max(0.35, Math.min(2.0, riderScale)),
  };
}

export interface StageObjectsManager {
  group: THREE.Group;
  sync: (placements: StageObjectPlacement[], selectedId: string | null) => void;
  update: (timeSec: number, placements: StageObjectPlacement[]) => void;
  getPickableGroups: () => THREE.Group[];
  dispose: () => void;
}

export function createStageObjectsManager(parent: THREE.Object3D): StageObjectsManager {
  const group = new THREE.Group();
  group.name = 'StageObjectsManager';
  parent.add(group);

  const entries = new Map<
    string,
    { type: StageObjectType; color: string; handle: StageObjectBuildHandle }
  >();

  const ringGeo = new THREE.RingGeometry(0.75, 0.88, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff4d3d,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(ringGeo, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.02;
  selectionRing.visible = false;
  group.add(selectionRing);

  const sync = (placements: StageObjectPlacement[], selectedId: string | null) => {
    const aliveIds = new Set(placements.map((p) => p.id));

    for (const [id, entry] of entries.entries()) {
      if (!aliveIds.has(id)) {
        group.remove(entry.handle.group);
        entry.handle.dispose();
        entries.delete(id);
      }
    }

    let foundSelected = false;
    for (const p of placements) {
      const color = p.color || getStageObjectPreset(p.type).defaultColor;
      let entry = entries.get(p.id);
      if (!entry || entry.type !== p.type || entry.color !== color) {
        if (entry) {
          group.remove(entry.handle.group);
          entry.handle.dispose();
        }
        const handle = buildStageObject3D(p.type, color);
        handle.group.userData.stageObjectId = p.id;
        group.add(handle.group);
        entry = { type: p.type, color, handle };
        entries.set(p.id, entry);
      }
      entry.handle.group.position.set(p.x, 0, p.z);
      entry.handle.group.rotation.y = p.rotationY;
      entry.handle.group.scale.setScalar(Math.max(0.45, Math.min(2.0, p.scale || 1)));

      if (selectedId && p.id === selectedId) {
        foundSelected = true;
        selectionRing.visible = true;
        selectionRing.position.set(p.x, 0.025, p.z);
        selectionRing.scale.setScalar(Math.max(0.7, (p.scale || 1) * (getStageObjectPreset(p.type).isVehicle ? 1.35 : 0.95)));
      }
    }

    if (!foundSelected) {
      selectionRing.visible = false;
    }
  };

  const update = (timeSec: number, placements: StageObjectPlacement[]) => {
    for (const p of placements) {
      const entry = entries.get(p.id);
      if (!entry) continue;
      const h = entry.handle;
      if (p.driving) {
        const wheelSpeed = p.type === 'tractor' ? 5.5 : p.type === 'bicycle' ? 7.2 : 11.5;
        for (const w of h.wheels) {
          w.rotation.x = timeSec * wheelSpeed;
        }
        h.bodyGroup.position.y = Math.sin(timeSec * 24) * 0.014 + Math.sin(timeSec * 6.5) * 0.012;
        if (h.steering) {
          h.steering.rotation.z = Math.sin(timeSec * 2.1) * 0.08;
        }
      } else {
        h.bodyGroup.position.y = 0;
        if (h.steering) h.steering.rotation.z = 0;
      }
      if (h.flame) {
        h.flame.scale.set(
          1 + Math.sin(timeSec * 18) * 0.14,
          0.92 + Math.cos(timeSec * 22) * 0.22,
          1
        );
      }
    }
  };

  const getPickableGroups = (): THREE.Group[] => {
    const list: THREE.Group[] = [];
    for (const entry of entries.values()) {
      list.push(entry.handle.group);
    }
    return list;
  };

  const dispose = () => {
    for (const entry of entries.values()) {
      group.remove(entry.handle.group);
      entry.handle.dispose();
    }
    entries.clear();
    ringGeo.dispose();
    ringMat.dispose();
    parent.remove(group);
  };

  return { group, sync, update, getPickableGroups, dispose };
}
