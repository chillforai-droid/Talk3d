import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import type { VisemeName } from '../types/talk3d';

const VISEME_MORPH_ALIASES: Record<VisemeName, string[]> = {
  rest: [],
  AA: ['viseme_aa', 'viseme_AA', 'jawOpen', 'mouthOpen', 'A', 'aa'],
  EE: ['viseme_E', 'viseme_EE', 'mouthSmile', 'E', 'ee'],
  IH: ['viseme_I', 'viseme_IH', 'I', 'ih'],
  OH: ['viseme_O', 'viseme_OH', 'mouthFunnel', 'O', 'oh'],
  OU: ['viseme_U', 'viseme_OU', 'mouthPucker', 'U', 'ou'],
  FV: ['viseme_FF', 'viseme_FV', 'mouthLowerDownLeft', 'F', 'fv'],
  MBP: ['viseme_PP', 'viseme_MBP', 'mouthClose', 'mouthPressLeft', 'M', 'mbp'],
};

/**
 * Loads an external GLB/GLTF 3D character model and binds ReadyPlayerMe / ARKit /
 * Oculus viseme blendshapes to TALK3D's real-time lip-sync engine.
 */
export async function loadCustomGlbCharacter(url: string): Promise<TalkingRigHandle> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = 'CustomGlbCharacter';
  const model = gltf.scene;

  // Auto-normalize scale & center on ground plane (y = 0)
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 2.1 / maxDim;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.add(model);

  const morphMeshes: THREE.Mesh[] = [];
  let headBone: THREE.Object3D | null = null;

  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        morphMeshes.push(mesh);
      }
    }
    if (!headBone && /head/i.test(obj.name)) {
      headBone = obj;
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  if (gltf.animations && gltf.animations.length > 0) {
    mixer.clipAction(gltf.animations[0]).play();
  }

  const dummyHead = morphMeshes[0] ?? new THREE.Mesh();

  function update(state: TalkingAnimationState, rawDt: number) {
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
    mixer.update(dt);

    const active = state.isSpeaking;
    const visemes = state.visemes;

    for (const mesh of morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (!dict || !influences) continue;

      (Object.keys(VISEME_MORPH_ALIASES) as VisemeName[]).forEach((vKey) => {
        if (vKey === 'rest') return;
        const targetVal = active ? visemes[vKey] : 0;
        for (const alias of VISEME_MORPH_ALIASES[vKey]) {
          const idx = dict[alias];
          if (typeof idx === 'number') {
            influences[idx] = THREE.MathUtils.damp(influences[idx], targetVal, 20, dt);
          }
        }
      });
    }

    if (headBone) {
      headBone.rotation.y = Math.sin(state.timeSec * 1.1) * 0.08;
      headBone.rotation.x = active ? Math.sin(state.timeSec * 5.2) * state.energy * 0.08 : 0;
    }
  }

  function dispose() {
    mixer.stopAllAction();
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }

  return {
    root,
    mixer,
    headMorphMesh: dummyHead,
    update,
    dispose,
  };
}

/**
 * Exports any procedural TALK3D character group into a standard binary .glb asset
 * so characters are genuinely portable GLB models.
 */
export function exportCharacterToGlb(group: THREE.Object3D): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          const json = JSON.stringify(result);
          resolve(new Blob([json], { type: 'model/gltf+json' }));
        }
      },
      (error) => reject(error),
      { binary: true }
    );
  });
}
