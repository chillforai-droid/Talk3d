import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from '../characterRig';
import { hasCustomSeatFurniture } from '../../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from '../actionAnimator';
import { createCharacterProps } from '../propBuilder';
import { createUniversalReactionVfx } from '../reactionVfx';
import { buildCharacterRig, type CharacterRig } from './characterBuilder';
import { STUDIO_ARCHETYPE_TO_PRESET, type CharacterPresetId, type StudioArchetype } from './types';
import { applyUniversalCustomization } from '../universalCustomizer';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from '../naturalSpeechMotion';

interface EmotionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  mouthScaleX: number;
  mouthScaleY: number;
  mouthPosY: number;
  mouthRotZ: number;
  cavityOpen: boolean;
  teethVisible: boolean;
  tongueVisible: boolean;
  closedFlipY: number;
}

const DEFAULT_BROW_Y = 0.145;
const DEFAULT_MOUTH_Y = -0.145;

const REACTION_POSES: Record<ReactionType | 'neutral', EmotionPose> = {
  neutral: {
    upperLid: -0.92,
    lowerLid: 0.44,
    browYL: DEFAULT_BROW_Y,
    browYR: DEFAULT_BROW_Y,
    browRotZL: 0.02,
    browRotZR: -0.02,
    headTiltX: 0,
    headTiltZ: 0,
    mouthScaleX: 0.92,
    mouthScaleY: 0.72,
    mouthPosY: DEFAULT_MOUTH_Y,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1,
  },
  funny: {
    upperLid: -1.02,
    lowerLid: 0.34,
    browYL: DEFAULT_BROW_Y + 0.018,
    browYR: DEFAULT_BROW_Y + 0.026,
    browRotZL: -0.08,
    browRotZR: 0.06,
    headTiltX: -0.04,
    headTiltZ: 0.06,
    mouthScaleX: 1.08,
    mouthScaleY: 1.0,
    mouthPosY: DEFAULT_MOUTH_Y + 0.008,
    mouthRotZ: 0.04,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1,
  },
  laughing: {
    upperLid: -0.12,
    lowerLid: 0.18,
    browYL: DEFAULT_BROW_Y + 0.028,
    browYR: DEFAULT_BROW_Y + 0.028,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.1,
    headTiltZ: 0.04,
    mouthScaleX: 1.18,
    mouthScaleY: 1.15,
    mouthPosY: DEFAULT_MOUTH_Y + 0.01,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1,
  },
  love: {
    upperLid: -0.82,
    lowerLid: 0.32,
    browYL: DEFAULT_BROW_Y + 0.015,
    browYR: DEFAULT_BROW_Y + 0.015,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: 0.04,
    headTiltZ: 0.1,
    mouthScaleX: 1.0,
    mouthScaleY: 0.85,
    mouthPosY: DEFAULT_MOUTH_Y + 0.006,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1.15,
  },
  party: {
    upperLid: -1.04,
    lowerLid: 0.32,
    browYL: DEFAULT_BROW_Y + 0.028,
    browYR: DEFAULT_BROW_Y + 0.028,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: -0.04,
    headTiltZ: 0.05,
    mouthScaleX: 1.12,
    mouthScaleY: 1.05,
    mouthPosY: DEFAULT_MOUTH_Y + 0.008,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1,
  },
  shocked: {
    upperLid: -1.26,
    lowerLid: 0.54,
    browYL: DEFAULT_BROW_Y + 0.048,
    browYR: DEFAULT_BROW_Y + 0.048,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.06,
    headTiltZ: 0,
    mouthScaleX: 0.72,
    mouthScaleY: 1.25,
    mouthPosY: DEFAULT_MOUTH_Y - 0.01,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -0.4,
  },
  scared: {
    upperLid: -1.2,
    lowerLid: 0.52,
    browYL: DEFAULT_BROW_Y + 0.036,
    browYR: DEFAULT_BROW_Y + 0.036,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.08,
    headTiltZ: -0.03,
    mouthScaleX: 0.8,
    mouthScaleY: 1.05,
    mouthPosY: DEFAULT_MOUTH_Y - 0.014,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -0.8,
  },
  angry: {
    upperLid: -0.62,
    lowerLid: 0.26,
    browYL: DEFAULT_BROW_Y - 0.02,
    browYR: DEFAULT_BROW_Y - 0.02,
    browRotZL: -0.32,
    browRotZR: 0.32,
    headTiltX: 0.1,
    headTiltZ: 0,
    mouthScaleX: 0.94,
    mouthScaleY: 0.75,
    mouthPosY: DEFAULT_MOUTH_Y - 0.012,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -1.1,
  },
  sad: {
    upperLid: -0.68,
    lowerLid: 0.38,
    browYL: DEFAULT_BROW_Y + 0.016,
    browYR: DEFAULT_BROW_Y + 0.016,
    browRotZL: 0.28,
    browRotZR: -0.28,
    headTiltX: 0.12,
    headTiltZ: -0.06,
    mouthScaleX: 0.85,
    mouthScaleY: 0.55,
    mouthPosY: DEFAULT_MOUTH_Y - 0.018,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: -1.15,
  },
  crying: {
    upperLid: -0.45,
    lowerLid: 0.22,
    browYL: DEFAULT_BROW_Y + 0.022,
    browYR: DEFAULT_BROW_Y + 0.022,
    browRotZL: 0.32,
    browRotZR: -0.32,
    headTiltX: 0.14,
    headTiltZ: 0.02,
    mouthScaleX: 0.9,
    mouthScaleY: 0.95,
    mouthPosY: DEFAULT_MOUTH_Y - 0.02,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: -1.2,
  },
  sleepy: {
    upperLid: -0.28,
    lowerLid: 0.28,
    browYL: DEFAULT_BROW_Y - 0.006,
    browYR: DEFAULT_BROW_Y - 0.006,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: 0.15,
    headTiltZ: 0.08,
    mouthScaleX: 0.65,
    mouthScaleY: 0.65,
    mouthPosY: DEFAULT_MOUTH_Y - 0.008,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 0.4,
  },
};

const ZERO_VISEMES: VisemeWeights = {
  rest: 1,
  AA: 0,
  EE: 0,
  IH: 0,
  OH: 0,
  OU: 0,
  FV: 0,
  MBP: 0,
};

/**
 * Adapts the reused Talk3d-Charector-Studio rig (https://github.com/chillforai-droid/Talk3d-Charector-Studio)
 * into TALK3D's TalkingRigHandle interface so all 6 official Style Guide characters support:
 * - Real-time lip-sync visemes (AA/EE/IH/OH/OU/FV/MBP)
 * - All 10 TALK3D reaction expressions + VFX (hearts, tears, steam, sparks, confetti, Zzz)
 * - Full body actions (stand/sit/walk/run/dance/wave/jump/drive/work-*) + Motion Mimic override
 * - Props, Studio stool, eye tracking, natural auto blinking, and clean grounding at y=0
 */
export function buildStudioCharacterRig(
  config: CharacterConfig,
  isSoftwareGl = false
): TalkingRigHandle {
  const archetype = (config.archetype ?? 'studio-host') as StudioArchetype;
  const preset: CharacterPresetId = STUDIO_ARCHETYPE_TO_PRESET[archetype] ?? 'host';
  const maxAnisotropy = isSoftwareGl ? 1 : 4;

  const root = new THREE.Group();
  root.name = `talk3d_studio_${preset}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0;
  root.add(bodyPivot);

  const rig: CharacterRig = buildCharacterRig(maxAnisotropy);
  rig.applyPreset(preset);
  // Slight scale match so head sits identically with TALK3D studio cameras & Story Mode vehicles
  rig.root.scale.setScalar(0.95);
  bodyPivot.add(rig.root);

  // Subtle grounded contact shadow beneath shoes at y=0
  const shadowGeo = new THREE.CircleGeometry(0.46, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050816,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  root.add(shadowMesh);

  // Studio stool for Sit / Sit & Rise actions
  const disposables: Array<{ dispose: () => void }> = [];
  const stool = createStudioStool(root, disposables, config.outfitAccent, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  // Attach hand props / wearables right onto the right hand & head
  const props = createCharacterProps({
    headPivot: rig.headGroup,
    bodyPivot,
    rightHandPivot: rig.rightHand.root,
    leftHandPivot: rig.leftHand.root,
    isAnimal: false,
    eyeY: 0.04,
    eyeZ: 0.34,
    crownY: 0.32,
    headScale: 0.72,
    handScale: 0.65,
  });

  // Reaction VFX (hearts, tears, steam, sparks, confetti, Zzz)
  const vfx = createUniversalReactionVfx(rig.headGroup, disposables, {
    eyeOffsetX: 0.12,
    eyeY: 0.01,
    faceZ: 0.33,
    orbitRadius: 0.48,
    veinPos: [0.16, 0.2, 0.3],
  });

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const studioOv = config.appearanceOverride;
  if (studioOv?.skinColor) {
    rig.skinMat.map = null;
    rig.skinMat.color.set(studioOv.skinColor);
    rig.skinBodyMat.color.set(studioOv.skinColor);
  }
  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: rig.headGroup,
      bodyPivot,
      torsoGroup: rig.torsoGroup,
      leftHandPivot: rig.leftHand.root,
      rightHandPivot: rig.rightHand.root,
      eyeY: 0.04,
      eyeZ: 0.34,
      crownY: 0.32,
      headScale: 0.72,
      earX: 0.25,
      neckY: 0.44,
      neckZ: 0.05,
      outfitMats: [rig.torsoMat, rig.sleeveMat],
      accentMats: [rig.cuffMat],
      bottomMats: [rig.pantsMat],
      shoeMats: [rig.shoeAccentMat],
      skinMats: [rig.skinMat, rig.skinBodyMat],
      hairMats: [rig.hairMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(10);
  const mixer = new THREE.AnimationMixer(root);
  let headMorphMesh: THREE.Mesh | null = null;
  rig.headGroup.traverse((obj) => {
    if (!headMorphMesh && obj instanceof THREE.Mesh) {
      headMorphMesh = obj;
    }
  });
  let blinkTimer = 1.6 + Math.random() * 2.2;
  let blinkPhase = 0;

  // Store signature rest arm poses matching the TALK3D 3D Character Style Guide reference
  const getSignatureArms = (t: number, speaking: boolean, energy: number) => {
    const beat = speaking ? Math.sin(t * 4.8) * (0.06 + energy * 0.1) : Math.sin(t * 1.4) * 0.025;
    let lShX = 0.06;
    let lShY = 0;
    let lShZ = 0.14;
    let lElX = -0.22;
    let rShX = 0.06;
    let rShY = 0;
    let rShZ = -0.14;
    let rElX = -0.22;
    let rHandRotX = Math.PI;
    let rHandRotY = 0;
    let rHandRotZ = 0;
    let rCurl = 0.25;
    let rIndexStraight = false;
    let rThumbUp = false;

    if (preset === 'host') {
      rShX = -0.78 + beat;
      rShY = -0.12;
      rShZ = -0.16;
      rElX = -0.52 + beat * 0.4;
      rHandRotX = Math.PI * 0.56;
      rCurl = 0.16;
      lElX = -0.28 + beat * 0.35;
    } else if (preset === 'comedy') {
      rShX = -0.74 + beat;
      rShY = -0.14;
      rShZ = -0.24;
      rElX = -1.1;
      rHandRotX = Math.PI * 0.95;
      rHandRotZ = -Math.PI * 0.5;
      rCurl = 0.95;
      rThumbUp = true;
      lShZ = 0.2;
      lElX = -0.35;
    } else if (preset === 'teacher') {
      rShX = -0.88 + beat * 0.8;
      rShY = -0.1;
      rShZ = -0.22;
      rElX = -1.28;
      rCurl = 0.95;
      rIndexStraight = true;
      lElX = -0.28;
    } else if (preset === 'indian') {
      rShX = -0.4 + beat * 0.5;
      rShZ = -0.22;
      rElX = -0.74;
      rHandRotX = Math.PI * 0.82;
      rHandRotZ = Math.PI * 0.8;
      rCurl = 0.15;
      lShX = -0.14;
      lShZ = 0.2;
      lElX = -0.36;
    } else if (preset === 'cop') {
      rShX = -0.08;
      rShZ = -0.28;
      rElX = -0.62;
      lShX = -0.08;
      lShZ = 0.28;
      lElX = -0.62;
      rCurl = 0.65;
    } else if (preset === 'mythology') {
      rShX = -0.52 + beat * 0.4;
      rShZ = -0.22;
      rElX = -0.9;
      rHandRotY = Math.PI;
      rCurl = 0.05;
      lShZ = 0.18;
      lElX = -0.28;
    }
    return {
      lShX,
      lShY,
      lShZ,
      lElX,
      rShX,
      rShY,
      rShZ,
      rElX,
      rHandRotX,
      rHandRotY,
      rHandRotZ,
      rCurl,
      rIndexStraight,
      rThumbUp,
    };
  };

  return {
    root,
    mixer,
    headMorphMesh: (headMorphMesh ?? new THREE.Mesh()),
    update(state: TalkingAnimationState, dt: number) {
      const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
      const t = state.timeSec;
      const energy = THREE.MathUtils.clamp(state.energy, 0, 1);
      const vis = state.visemes ?? ZERO_VISEMES;
      const activeAction: ActionType = state.action ?? 'stand';
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'funny';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      // Update action pose & Motion Mimic override
      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });

      const sm = updateNaturalSpeechMotion(speechMotion, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality:
          preset === 'mythology'
            ? 'divine'
            : preset === 'indian'
              ? 'graceful'
              : preset === 'comedy'
                ? 'lively'
                : 'calm',
        hasCustomMotion,
        hasRightProp: Boolean(state.prop && state.prop !== 'none'),
        seedOffset: 10.3,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      // Reset bodyPivot cleanly each frame (zero cumulative spin/drift)
      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        ap.bodyRotZ + sm.bodySwayZ
      );

      // Stool visibility
      const stoolScale = state.hideStool ? 0 : ap.stoolScale;
      stool.visible = stoolScale > 0.02 && !hasCustomSeatFurniture(undefined);
      stool.scale.setScalar(Math.max(0.0001, stoolScale));

      // Gentle breathing on torso
      const breath = Math.sin(t * 2.15) * 0.012 + sm.breathBoost;
      rig.torsoGroup.scale.set(
        (1 + breath * 0.35) * customFit.torsoX,
        (1 + breath * 0.5) * customFit.torsoY,
        (1 + breath * 0.55) * customFit.torsoZ
      );

      // Head rotation & gaze tracking
      const pose = REACTION_POSES[activeReaction] ?? REACTION_POSES.neutral;
      if (hasCustomMotion) {
        rig.headGroup.rotation.set(
          ap.headAddX,
          ap.headAddY + (state.lookAtYaw ?? 0),
          ap.headAddZ
        );
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + Math.sin(t * 0.72) * 0.025 + sm.headYaw;
        const headPitch = pose.headTiltX + sm.headPitch + Math.sin(t * 1.3) * 0.012 + ap.headAddX;
        const headRoll = pose.headTiltZ + Math.sin(t * 0.9) * 0.014 + sm.headRoll + ap.headAddZ;
        rig.headGroup.rotation.y = THREE.MathUtils.damp(rig.headGroup.rotation.y, headYaw, 8, safeDt);
        rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, headPitch, 8, safeDt);
        rig.headGroup.rotation.z = THREE.MathUtils.damp(rig.headGroup.rotation.z, headRoll, 8, safeDt);
      }

      // Natural auto blink
      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase <= 0) {
        blinkPhase = 0.16;
        blinkTimer = 2.4 + Math.random() * 2.6;
      }
      let blinkWeight = 0;
      if (blinkPhase > 0) {
        blinkPhase -= safeDt;
        const p = 1 - Math.max(0, blinkPhase / 0.16);
        blinkWeight = Math.sin(p * Math.PI);
      }

      // Eyelids & Eyebrows
      const closedLid = 0.02;
      const k = 12;
      rig.leftUpperLid.rotation.x = THREE.MathUtils.damp(
        rig.leftUpperLid.rotation.x,
        THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, closedLid, blinkWeight),
        20,
        safeDt
      );
      rig.rightUpperLid.rotation.x = THREE.MathUtils.damp(
        rig.rightUpperLid.rotation.x,
        THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, closedLid, blinkWeight),
        20,
        safeDt
      );
      rig.leftLowerLid.rotation.x = THREE.MathUtils.damp(
        rig.leftLowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.22, 0.15, blinkWeight),
        20,
        safeDt
      );
      rig.rightLowerLid.rotation.x = THREE.MathUtils.damp(
        rig.rightLowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.22, 0.15, blinkWeight),
        20,
        safeDt
      );

      // Subtle eye tracking saccades
      const gazeX = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.45 + sm.gazeYaw, -0.24, 0.24);
      rig.leftEyePivot.rotation.set(sm.gazePitch, gazeX, 0);
      rig.rightEyePivot.rotation.set(sm.gazePitch, gazeX, 0);

      // Expressive eyebrows lifted dynamically with speaking energy & word beats
      rig.leftBrow.position.y = THREE.MathUtils.damp(rig.leftBrow.position.y, pose.browYL + sm.browLift + sm.browAsym * 0.016, k, safeDt);
      rig.rightBrow.position.y = THREE.MathUtils.damp(rig.rightBrow.position.y, pose.browYR + sm.browLift - sm.browAsym * 0.016, k, safeDt);
      rig.leftBrow.rotation.z = THREE.MathUtils.damp(rig.leftBrow.rotation.z, pose.browRotZL + sm.browAsym * 0.4, k, safeDt);
      rig.rightBrow.rotation.z = THREE.MathUtils.damp(rig.rightBrow.rotation.z, pose.browRotZR + sm.browAsym * 0.4, k, safeDt);

      // Real-time Viseme Lip-Sync mapped directly onto curved D-mouth cavity + teeth + tongue
      const jawOpen = THREE.MathUtils.clamp(
        vis.AA * 1.05 + vis.OH * 0.85 + vis.EE * 0.45 + vis.IH * 0.35 + vis.OU * 0.55 + (state.isSpeaking ? energy * 0.25 : 0),
        0,
        1.25
      );
      const smileSpread = THREE.MathUtils.clamp(
        vis.EE * 0.28 + vis.IH * 0.18 - vis.OH * 0.2 - vis.OU * 0.32 - vis.MBP * 0.25,
        -0.38,
        0.35
      );
      const showOpenMouth = pose.cavityOpen || (state.isSpeaking && jawOpen > 0.11);
      rig.mouthCavityGroup.visible = showOpenMouth;
      rig.closedMouthLine.visible = !showOpenMouth;
      rig.mouthGroup.position.y = THREE.MathUtils.damp(rig.mouthGroup.position.y, pose.mouthPosY, k, safeDt);
      rig.mouthGroup.rotation.z = THREE.MathUtils.damp(rig.mouthGroup.rotation.z, pose.mouthRotZ, k, safeDt);

      if (showOpenMouth) {
        const sX = THREE.MathUtils.clamp(pose.mouthScaleX + smileSpread, 0.48, 1.32);
        const sY = THREE.MathUtils.clamp(
          (pose.cavityOpen ? Math.max(pose.mouthScaleY, jawOpen * 1.05) : jawOpen * 1.15),
          0.24,
          1.35
        );
        rig.mouthCavityGroup.scale.x = THREE.MathUtils.damp(rig.mouthCavityGroup.scale.x, sX, 18, safeDt);
        rig.mouthCavityGroup.scale.y = THREE.MathUtils.damp(rig.mouthCavityGroup.scale.y, sY, 18, safeDt);
        rig.upperTeethMesh.visible = pose.teethVisible || jawOpen > 0.22;
        rig.tongueMesh.visible = pose.tongueVisible || jawOpen > 0.38;
      } else {
        rig.closedMouthLine.scale.set(pose.mouthScaleX, pose.closedFlipY, 1.0);
      }

      // Arms & hands: blend signature Style Guide pose + natural phrase gestures with action/Motion Mimic overrides
      const sig = getSignatureArms(t, state.isSpeaking, energy);
      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);

      const targetLShX = THREE.MathUtils.lerp(sig.lShX + sm.leftShoulderAddX, ap.leftArmAddX, armBlend);
      const targetLShZ = THREE.MathUtils.lerp(sig.lShZ + sm.leftShoulderAddZ, ap.leftArmAddZ, armBlend);
      const targetLElX = THREE.MathUtils.lerp(sig.lElX + sm.leftElbowAddX, (ap.leftElbowAddX ?? 0) - 0.35, armBlend);
      const targetRShX = THREE.MathUtils.lerp(sig.rShX + sm.rightShoulderAddX, ap.rightArmAddX, armBlend);
      const targetRShZ = THREE.MathUtils.lerp(sig.rShZ + sm.rightShoulderAddZ, ap.rightArmAddZ, armBlend);
      const targetRElX = THREE.MathUtils.lerp(sig.rElX + sm.rightElbowAddX, (ap.rightElbowAddX ?? 0) - 0.35, armBlend);

      const armK = hasCustomMotion ? 16 : 8.5;
      rig.leftShoulder.rotation.x = THREE.MathUtils.damp(rig.leftShoulder.rotation.x, targetLShX, armK, safeDt);
      rig.leftShoulder.rotation.y = THREE.MathUtils.damp(rig.leftShoulder.rotation.y, (sig.lShY + sm.leftShoulderAddY) * (1 - armBlend), armK, safeDt);
      rig.leftShoulder.rotation.z = THREE.MathUtils.damp(rig.leftShoulder.rotation.z, targetLShZ, armK, safeDt);
      rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, targetLElX, armK, safeDt);
      rig.leftElbow.rotation.z = THREE.MathUtils.damp(rig.leftElbow.rotation.z, sm.leftElbowAddZ * (1 - armBlend), armK, safeDt);
      rig.leftHand.root.rotation.x = THREE.MathUtils.damp(rig.leftHand.root.rotation.x, Math.PI + sm.leftWristAddX * (1 - armBlend), armK, safeDt);
      rig.leftHand.root.rotation.z = THREE.MathUtils.damp(rig.leftHand.root.rotation.z, sm.leftWristAddZ * (1 - armBlend), armK, safeDt);

      rig.rightShoulder.rotation.x = THREE.MathUtils.damp(rig.rightShoulder.rotation.x, targetRShX, armK, safeDt);
      rig.rightShoulder.rotation.y = THREE.MathUtils.damp(rig.rightShoulder.rotation.y, (sig.rShY + sm.rightShoulderAddY) * (1 - armBlend), armK, safeDt);
      rig.rightShoulder.rotation.z = THREE.MathUtils.damp(rig.rightShoulder.rotation.z, targetRShZ, armK, safeDt);
      rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, targetRElX, armK, safeDt);
      rig.rightElbow.rotation.z = THREE.MathUtils.damp(rig.rightElbow.rotation.z, sm.rightElbowAddZ * (1 - armBlend), armK, safeDt);

      rig.rightHand.root.rotation.x = THREE.MathUtils.damp(rig.rightHand.root.rotation.x, sig.rHandRotX + sm.rightWristAddX * (1 - armBlend), armK, safeDt);
      rig.rightHand.root.rotation.y = THREE.MathUtils.damp(rig.rightHand.root.rotation.y, sig.rHandRotY, armK, safeDt);
      rig.rightHand.root.rotation.z = THREE.MathUtils.damp(rig.rightHand.root.rotation.z, sig.rHandRotZ + sm.rightWristAddZ * (1 - armBlend), armK, safeDt);
      rig.rightHand.fingers.forEach((f, idx) => {
        const curl = sig.rIndexStraight && idx === 0 ? 0.02 : THREE.MathUtils.clamp((sig.rCurl + sm.fingerCurlDelta * 0.5) * 1.38, 0.04, 1.45);
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, curl, 12, safeDt);
      });
      rig.rightHand.thumb.rotation.z = THREE.MathUtils.damp(
        rig.rightHand.thumb.rotation.z,
        sig.rThumbUp ? -0.45 : -0.15 - sig.rCurl * 0.4,
        12,
        safeDt
      );

      // Update props & reaction VFX
      props.update(state.prop ?? 'none', t, energy);
      vfx.update(activeReaction, t, energy, state.onsetStrength ?? 0);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      props.dispose();
      rig.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          // Ignore already disposed
        }
      });
    },
  };
}
