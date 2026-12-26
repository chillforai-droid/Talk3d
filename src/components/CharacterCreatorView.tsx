import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Mic,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { CharacterConfig, VisemeWeights } from '../types/talk3d';
import { ExistingModelCustomizer } from './ExistingModelCustomizer';
import { buildGeneratedCharacter } from '../engine/characterGenerator/characterFactory';
import { buildHeroChassisCharacter } from '../engine/characterGenerator/heroChassisBuilder';
import type { TalkingRigHandle } from '../engine/characterRig';
import {
  deleteGeneratedSpec,
  generatedSpecToCharacterConfig,
  loadSavedGeneratedSpecs,
  saveGeneratedSpec,
} from '../engine/characterGenerator/characterStore';
import { analyzeReferenceImageToSpec } from '../engine/characterGenerator/referenceAnalyzer';
import {
  createDefaultCharacterSpec,
  GENERATOR_ANIMAL_LIST,
  type CharacterSpec,
  type CharacterValidationReport,
  type GeneratedRigHandle,
  type GeneratorAccessory,
  type GeneratorBodyShape,
  type GeneratorBottomStyle,
  type GeneratorExpression,
  type GeneratorFaceShape,
  type GeneratorGender,
  type GeneratorGlassesStyle,
  type GeneratorHairStyle,
  type GeneratorHandGesture,
  type GeneratorHeadwear,
  type GeneratorKind,
  type GeneratorOutfitStyle,
  type GeneratorShoeStyle,
} from '../engine/characterGenerator/types';
import { validateGeneratedCharacter } from '../engine/characterGenerator/validator';
import { exportCharacterToGlb } from '../engine/gltfCharacterAdapter';
import { disposeThumbnailRenderer } from '../engine/thumbnailRenderer';
import { createResilientWebGLRenderer, detectSoftwareWebGL } from '../engine/webglDetect';

interface CharacterCreatorViewProps {
  onUseCharacterInStudio: (char: CharacterConfig) => void;
  onSavedCharactersChange?: (specs: CharacterSpec[]) => void;
  initialSpec?: CharacterSpec | null;
  initialCharacterId?: string | null;
  initialMode?: 'existing' | 'create';
  onBack?: () => void;
}

const BODY_SHAPES: Array<{ id: GeneratorBodyShape; label: string }> = [
  { id: 'slim', label: 'Slim' },
  { id: 'average', label: 'Average' },
  { id: 'athletic', label: 'Athletic' },
  { id: 'stocky', label: 'Stocky' },
  { id: 'cute-chibi', label: 'Chibi' },
];

const FACE_SHAPES: Array<{ id: GeneratorFaceShape; label: string }> = [
  { id: 'oval', label: 'Oval' },
  { id: 'round', label: 'Round' },
  { id: 'heart', label: 'Heart' },
  { id: 'square', label: 'Square' },
];

const HAIR_STYLES: Array<{ id: GeneratorHairStyle; label: string }> = [
  { id: 'short-styled', label: 'Short Styled' },
  { id: 'long-flowing', label: 'Long Flowing' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'curly', label: 'Curly' },
  { id: 'bun', label: 'Bun' },
  { id: 'bob', label: 'Bob' },
  { id: 'spiky', label: 'Spiky' },
];

const OUTFIT_STYLES: Array<{ id: GeneratorOutfitStyle; label: string }> = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'shirt', label: 'Shirt' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'kurta', label: 'Kurta' },
  { id: 'croptop', label: 'Crop Top' },
  { id: 'blouse', label: 'Blouse' },
  { id: 'saree', label: 'Saree' },
  { id: 'dress', label: 'Dress' },
  { id: 'none', label: 'None' },
];

const BOTTOM_STYLES: Array<{ id: GeneratorBottomStyle; label: string }> = [
  { id: 'jeans', label: 'Jeans (Zip)' },
  { id: 'pants', label: 'Pants' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'skirt', label: 'Skirt' },
  { id: 'lehenga', label: 'Lehenga' },
  { id: 'saree-drape', label: 'Saree Drape' },
  { id: 'dhoti', label: 'Dhoti' },
  { id: 'none', label: 'None' },
];

const SHOE_STYLES: Array<{ id: GeneratorShoeStyle; label: string }> = [
  { id: 'sneakers', label: 'Sneakers' },
  { id: 'boots', label: 'Boots' },
  { id: 'heels', label: 'Heels' },
  { id: 'sandals', label: 'Sandals' },
];

const GLASSES_STYLES: Array<{ id: GeneratorGlassesStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'round', label: 'Round' },
  { id: 'square', label: 'Square' },
  { id: 'aviator', label: 'Aviator' },
  { id: 'sunglasses', label: 'Shades' },
];

const HEADWEAR_OPTIONS: Array<{ id: GeneratorHeadwear; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'crown', label: 'Crown' },
  { id: 'dupatta', label: 'Dupatta' },
];

const FASHION_PRESETS: Array<{ label: string; gender: GeneratorGender; patch: Partial<CharacterSpec> }> = [
  {
    label: 'Saree Glam',
    gender: 'female',
    patch: {
      gender: 'female',
      hairStyle: 'bun',
      outfitStyle: 'saree',
      outfitColor: '#E11D48',
      outfitAccent: '#FBBF24',
      bottomStyle: 'saree-drape',
      bottomColor: '#E11D48',
      shoeStyle: 'heels',
      shoeColor: '#B45309',
      showEarrings: true,
      showNecklace: true,
      showBindi: true,
      chestSize: 1.12,
      waistSize: 0.88,
      hipSize: 1.12,
    },
  },
  {
    label: 'Royal Lehenga',
    gender: 'female',
    patch: {
      gender: 'female',
      hairStyle: 'long-flowing',
      outfitStyle: 'blouse',
      outfitColor: '#7C3AED',
      outfitAccent: '#FBBF24',
      bottomStyle: 'lehenga',
      bottomColor: '#DB2777',
      shoeStyle: 'heels',
      shoeColor: '#F59E0B',
      showEarrings: true,
      showNecklace: true,
      showBindi: true,
      headwear: 'dupatta',
      chestSize: 1.1,
      waistSize: 0.86,
      hipSize: 1.14,
    },
  },
  {
    label: 'Crop Top + Jeans',
    gender: 'female',
    patch: {
      gender: 'female',
      hairStyle: 'ponytail',
      outfitStyle: 'croptop',
      outfitColor: '#F43F5E',
      outfitAccent: '#F8FAFC',
      bottomStyle: 'jeans',
      bottomColor: '#2B4266',
      shoeStyle: 'sneakers',
      shoeColor: '#F8FAFC',
      glassesStyle: 'sunglasses',
      showEarrings: true,
      showNecklace: false,
      showBindi: false,
      chestSize: 1.08,
      waistSize: 0.84,
      hipSize: 1.08,
    },
  },
  {
    label: 'Skirt Chic',
    gender: 'female',
    patch: {
      gender: 'female',
      hairStyle: 'bob',
      outfitStyle: 'tshirt',
      outfitColor: '#F8FAFC',
      outfitAccent: '#EC4899',
      bottomStyle: 'skirt',
      bottomColor: '#1E293B',
      shoeStyle: 'heels',
      shoeColor: '#18181B',
      glassesStyle: 'round',
      showEarrings: true,
      showWatch: true,
      showBindi: false,
      chestSize: 1.05,
      waistSize: 0.88,
      hipSize: 1.06,
    },
  },
  {
    label: 'Street Hoodie',
    gender: 'male',
    patch: {
      gender: 'male',
      hairStyle: 'short-styled',
      outfitStyle: 'hoodie',
      outfitColor: '#2563EB',
      outfitAccent: '#F8FAFC',
      bottomStyle: 'jeans',
      bottomColor: '#2B4266',
      shoeStyle: 'sneakers',
      shoeColor: '#18181B',
      glassesStyle: 'sunglasses',
      showWatch: true,
      showEarrings: false,
      showBindi: false,
      chestSize: 1.08,
      waistSize: 0.96,
      hipSize: 0.96,
    },
  },
  {
    label: 'Desi Kurta',
    gender: 'male',
    patch: {
      gender: 'male',
      hairStyle: 'short-styled',
      outfitStyle: 'kurta',
      outfitColor: '#D97706',
      outfitAccent: '#FEF3C7',
      bottomStyle: 'dhoti',
      bottomColor: '#F8FAFC',
      shoeStyle: 'sandals',
      shoeColor: '#78350F',
      glassesStyle: 'aviator',
      showWatch: true,
      showEarrings: false,
      showBindi: false,
      chestSize: 1.05,
      waistSize: 1.0,
      hipSize: 1.0,
    },
  },
];

const EXPRESSIONS: Array<{ id: GeneratorExpression; label: string }> = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'surprised', label: 'Surprised' },
];

const HAND_GESTURES: Array<{ id: GeneratorHandGesture; label: string }> = [
  { id: 'rest', label: 'Rest' },
  { id: 'wave', label: 'Wave' },
  { id: 'point', label: 'Point' },
  { id: 'open-palm', label: 'Open Palm' },
  { id: 'thumbs-up', label: 'Thumbs Up' },
  { id: 'talking', label: 'Talking' },
];

const RANDOM_SKIN_TONES = ['#F5D0B5', '#E8B692', '#D49A6A', '#B87A4B', '#8D5524', '#F2C9A5'];
const RANDOM_HAIR_COLORS = ['#1F1614', '#3B2314', '#6B3E26', '#1E293B', '#78350F', '#9A3412'];
const RANDOM_OUTFIT_COLORS = ['#2563EB', '#E11D48', '#059669', '#7C3AED', '#D97706', '#0F766E', '#DC2626'];
const RANDOM_ACCENT_COLORS = ['#F8FAFC', '#FBBF24', '#38BDF8', '#FDA4AF', '#FDE68A'];

type CameraView = 'face' | 'half' | 'full';

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeRandomizedSpec(kind: GeneratorKind): CharacterSpec {
  const base = createDefaultCharacterSpec(kind);
  if (kind === 'animal') {
    const species = pickRandom(GENERATOR_ANIMAL_LIST);
    const outfitStyle = pickRandom<GeneratorOutfitStyle>(['none', 'hoodie', 'kurta', 'jacket']);
    return {
      ...base,
      id: `gen-animal-${Date.now()}`,
      name: `TALK3D ${species.label}`,
      species: species.id,
      bodyShape: pickRandom<GeneratorBodyShape>(['average', 'cute-chibi', 'stocky']),
      furColor: species.defaultFur,
      furSecondaryColor: species.defaultSecondary,
      eyeColor: species.defaultEye,
      outfitStyle,
      outfitColor: pickRandom(RANDOM_OUTFIT_COLORS),
      outfitAccent: pickRandom(RANDOM_ACCENT_COLORS),
      accessory: pickRandom<GeneratorAccessory>(['none', 'glasses', 'cap', 'crown']),
      expression: pickRandom<GeneratorExpression>(['happy', 'neutral', 'surprised']),
      handGesture: pickRandom<GeneratorHandGesture>(['wave', 'talking', 'thumbs-up', 'open-palm']),
    };
  }
  const gender: GeneratorGender = Math.random() > 0.5 ? 'female' : 'male';
  const maleHair: GeneratorHairStyle[] = ['short-styled', 'curly', 'spiky'];
  const femaleHair: GeneratorHairStyle[] = ['long-flowing', 'ponytail', 'bun', 'bob', 'curly'];
  const maleOutfits: GeneratorOutfitStyle[] = ['hoodie', 'kurta', 'shirt', 'jacket'];
  const femaleOutfits: GeneratorOutfitStyle[] = ['saree', 'dress', 'kurta', 'hoodie', 'jacket'];
  return {
    ...base,
    id: `gen-human-${Date.now()}`,
    name: gender === 'female' ? 'TALK3D Aria' : 'TALK3D Rohan',
    gender,
    bodyShape: pickRandom<GeneratorBodyShape>(['slim', 'average', 'athletic', 'cute-chibi']),
    faceShape: pickRandom<GeneratorFaceShape>(['oval', 'round', 'heart', 'square']),
    skinTone: pickRandom(RANDOM_SKIN_TONES),
    hairColor: pickRandom(RANDOM_HAIR_COLORS),
    hairStyle: gender === 'female' ? pickRandom(femaleHair) : pickRandom(maleHair),
    outfitStyle: gender === 'female' ? pickRandom(femaleOutfits) : pickRandom(maleOutfits),
    outfitColor: pickRandom(RANDOM_OUTFIT_COLORS),
    outfitAccent: pickRandom(RANDOM_ACCENT_COLORS),
    accessory: pickRandom<GeneratorAccessory>(['none', 'glasses', 'watch', 'necklace', 'earrings']),
    expression: pickRandom<GeneratorExpression>(['happy', 'neutral', 'surprised']),
    handGesture: pickRandom<GeneratorHandGesture>(['wave', 'talking', 'thumbs-up', 'open-palm']),
  };
}

function buildDemoVisemes(t: number): { visemes: VisemeWeights; energy: number } {
  const phase = (t * 2.4) % 6;
  const energy = 0.45 + Math.abs(Math.sin(t * 7.2)) * 0.5;
  const v: VisemeWeights = {
    rest: 0,
    AA: phase < 1 ? 0.85 : 0,
    EE: phase >= 1 && phase < 2 ? 0.85 : 0,
    IH: phase >= 2 && phase < 3 ? 0.8 : 0,
    OH: phase >= 3 && phase < 4 ? 0.85 : 0,
    OU: phase >= 4 && phase < 5 ? 0.85 : 0,
    FV: phase >= 5 && phase < 5.5 ? 0.8 : 0,
    MBP: phase >= 5.5 ? 0.9 : 0,
  };
  return { visemes: v, energy };
}

export const CharacterCreatorView: React.FC<CharacterCreatorViewProps> = ({
  onUseCharacterInStudio,
  onSavedCharactersChange,
  initialSpec,
  initialCharacterId,
  initialMode = 'existing',
  onBack,
}) => {
  const [creatorMode, setCreatorMode] = useState<'existing' | 'create'>(
    initialSpec ? 'create' : initialMode
  );
  useEffect(() => {
    if (!initialSpec) {
      setCreatorMode(initialMode);
    }
  }, [initialMode, initialSpec]);
  const [spec, setSpec] = useState<CharacterSpec>(() =>
    initialSpec ? initialSpec : { ...createDefaultCharacterSpec('human'), chassis: 'classic-skinned' }
  );
  const [savedSpecs, setSavedSpecs] = useState<CharacterSpec[]>(() => loadSavedGeneratedSpecs());
  const [cameraView, setCameraView] = useState<CameraView>('full');
  const [talkPreview, setTalkPreview] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [qaReport, setQaReport] = useState<CharacterValidationReport | null>(null);
  const [activeTab, setActiveTab] = useState<'identity' | 'style' | 'fit' | 'pose' | 'qa'>('style');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<GeneratedRigHandle | null>(null);
  const heroRigRef = useRef<TalkingRigHandle | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const talkPreviewRef = useRef(talkPreview);
  const expressionRef = useRef(spec.expression);
  const gestureRef = useRef(spec.handGesture);

  useEffect(() => {
    talkPreviewRef.current = talkPreview;
  }, [talkPreview]);

  useEffect(() => {
    expressionRef.current = spec.expression;
    rigRef.current?.applyExpression(spec.expression);
  }, [spec.expression]);

  useEffect(() => {
    gestureRef.current = spec.handGesture;
    rigRef.current?.applyGesture(spec.handGesture, 0, 0.5);
  }, [spec.handGesture]);

  const applyCameraFraming = useCallback((view: CameraView) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    const rig = rigRef.current;
    const heroRig = heroRigRef.current;
    let totalHeight = 1.92;
    let headY = 1.66;
    if (heroRig) {
      heroRig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(heroRig.root);
      if (Number.isFinite(box.max.y) && box.max.y > 0.2) {
        totalHeight = Math.max(1.2, box.max.y - Math.max(0, box.min.y));
        headY = totalHeight * 0.84;
      }
    } else if (rig) {
      rig.root.updateMatrixWorld(true);
      const headPos = new THREE.Vector3();
      rig.bones.head.getWorldPosition(headPos);
      headY = headPos.y;
      const headRadiusApprox = spec.kind === 'animal' ? 0.25 : 0.22;
      const topExtra = spec.kind === 'animal' && spec.species === 'donkey' ? headRadiusApprox * 2.1 : headRadiusApprox * 1.48;
      totalHeight = Math.max(1.4, headY + topExtra);
    }

    const vFovRad = THREE.MathUtils.degToRad(cam.fov);
    if (view === 'face') {
      const dist = Math.max(1.05, Math.min(1.85, (0.48 / Math.tan(vFovRad / 2)) * 0.92));
      cam.position.set(0, headY + 0.04, dist);
      ctrl.target.set(0, headY - 0.02, 0);
    } else if (view === 'half') {
      const centerY = totalHeight * 0.64;
      const halfSpan = totalHeight * 0.34;
      const dist = Math.max(1.9, (halfSpan / Math.tan(vFovRad / 2)) * 1.18);
      cam.position.set(0, centerY + 0.06, dist);
      ctrl.target.set(0, centerY - 0.02, 0);
    } else {
      const centerY = totalHeight * 0.5;
      const halfSpan = totalHeight * 0.5;
      const dist = Math.max(3.65, (halfSpan / Math.tan(vFovRad / 2)) * 1.24);
      cam.position.set(0, centerY + 0.14, dist);
      ctrl.target.set(0, centerY, 0);
    }
    ctrl.update();
  }, [spec.kind, spec.species]);

  // Apply camera framing presets smoothly
  useEffect(() => {
    applyCameraFraming(cameraView);
  }, [cameraView, applyCameraFraming]);

  // Mount Three.js viewport only when in "create" mode so only 1 WebGL context exists at a time
  useEffect(() => {
    if (creatorMode !== 'create') return;
    const container = mountRef.current;
    if (!container) return;

    disposeThumbnailRenderer();

    const width = Math.max(container.clientWidth || 320, 260);
    const height = Math.max(container.clientHeight || 380, 320);

    const renderer = createResilientWebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });

    if (!renderer) {
      setWebglError('3D preview WebGL context is currently unavailable on this device. You can still customize, save, and export characters.');
      return;
    }

    setWebglError(null);
    const isSoftware = detectSoftwareWebGL();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 1.75));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block h-full w-full';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');
    sceneRef.current = scene;

    // Subtle studio floor gradient backdrop
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const floorGeo = new THREE.CircleGeometry(3.8, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.72,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(1.15, 1.2, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#8b5cf6', transparent: true, opacity: 0.38 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.005;
    scene.add(ring);

    // 3-point studio lighting
    scene.add(new THREE.HemisphereLight('#f8fafc', '#334155', 0.95));
    const keyLight = new THREE.DirectionalLight('#fff5e8', 2.0);
    keyLight.position.set(2.4, 3.8, 3.2);
    keyLight.castShadow = !isSoftware;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0004;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#bfdbfe', 0.75);
    fillLight.position.set(-2.6, 1.9, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffedd5', 1.15);
    rimLight.position.set(-1.4, 2.5, -2.8);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 1.12, 4.15);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.75;
    controls.maxDistance = 7.0;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 0.98, 0);
    controls.update();
    controlsRef.current = controls;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context was lost. Tap reload or switch tabs to restore the 3D preview.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const resizeObserver = new ResizeObserver(() => {
      const nw = Math.max(container.clientWidth || 320, 260);
      const nh = Math.max(container.clientHeight || 380, 320);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    let lastTime = 0;

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const dt = Math.min(0.05, Math.max(0.001, t - lastTime));
      lastTime = t;

      const rig = rigRef.current ?? heroRigRef.current;
      if (rig) {
        const speaking = talkPreviewRef.current;
        const { visemes, energy } = speaking
          ? buildDemoVisemes(t)
          : {
              visemes: { rest: 1, AA: 0, EE: 0, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 },
              energy: 0,
            };
        rig.update(
          {
            timeSec: t,
            isSpeaking: speaking,
            energy,
            onsetStrength: speaking ? 0.3 : 0,
            visemes,
            reaction:
              expressionRef.current === 'sad'
                ? 'sad'
                : expressionRef.current === 'angry'
                  ? 'angry'
                  : expressionRef.current === 'surprised'
                    ? 'shocked'
                    : 'funny',
            action: gestureRef.current === 'wave' ? 'wave' : 'stand',
            hideStool: true,
          },
          dt
        );
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      if (heroRigRef.current) {
        scene.remove(heroRigRef.current.root);
        heroRigRef.current.dispose();
        heroRigRef.current = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [creatorMode]);

  // Rebuild generated 3D character whenever ANY geometry/material/fit/accessory spec field changes
  const rebuildKey = [
    spec.id,
    spec.chassis ?? 'classic-skinned',
    spec.kind,
    spec.gender,
    spec.species,
    spec.bodyShape,
    spec.faceShape,
    spec.skinTone,
    spec.furColor,
    spec.furSecondaryColor,
    spec.hairStyle,
    spec.hairColor,
    spec.eyeColor,
    spec.outfitStyle,
    spec.outfitColor,
    spec.outfitAccent,
    spec.bottomStyle ?? 'auto',
    spec.bottomColor ?? '',
    spec.shoeStyle ?? 'sneakers',
    spec.shoeColor ?? '',
    spec.glassesStyle ?? 'none',
    spec.glassesColor ?? '',
    spec.headwear ?? 'none',
    spec.showEarrings ? '1' : '0',
    spec.showNecklace ? '1' : '0',
    spec.showBindi ? '1' : '0',
    spec.showWatch ? '1' : '0',
    spec.chestSize ?? 1,
    spec.waistSize ?? 1,
    spec.hipSize ?? 1,
    spec.shoulderSize ?? 1,
    spec.heightScale ?? 1,
    spec.accessory,
  ].join('|');

  const lastCreateFrameKeyRef = useRef<string>('');
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
      rigRef.current = null;
    }
    if (heroRigRef.current) {
      scene.remove(heroRigRef.current.root);
      heroRigRef.current.dispose();
      heroRigRef.current = null;
    }

    try {
      if (spec.chassis === 'hero-studio') {
        const heroRig = buildHeroChassisCharacter(spec, undefined, detectSoftwareWebGL());
        heroRig.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(heroRig.root);
        if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.005) {
          heroRig.root.position.y -= box.min.y;
        }
        scene.add(heroRig.root);
        heroRigRef.current = heroRig;
      } else {
        const rig = buildGeneratedCharacter(spec, undefined, detectSoftwareWebGL());
        rig.applyExpression(spec.expression);
        rig.applyGesture(spec.handGesture, 0, 0.5);
        scene.add(rig.root);
        rigRef.current = rig;
      }
      setWebglError(null);
    } catch (err) {
      console.error('Failed to build custom character preview:', err);
      setWebglError('कस्टम कैरेक्टर का 3D प्रीव्यू बनाने में दिक्कत आई — कृपया दूसरी स्टाइल या रंग चुनें।');
      return;
    }
    const frameKey = `${spec.id}|${spec.chassis ?? 'classic-skinned'}|${spec.kind}|${spec.species}`;
    if (lastCreateFrameKeyRef.current !== frameKey) {
      lastCreateFrameKeyRef.current = frameKey;
      applyCameraFraming(cameraView);
    }
    setQaReport(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebuildKey, creatorMode]);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const GEOMETRY_CUSTOM_KEYS = new Set<keyof CharacterSpec>([
    'hairStyle',
    'outfitStyle',
    'bottomStyle',
    'shoeStyle',
    'faceShape',
  ]);

  const updateSpec = <K extends keyof CharacterSpec>(key: K, value: CharacterSpec[K]) => {
    setSpec((prev) => {
      const needsCustomRig =
        prev.chassis === 'hero-studio' &&
        (GEOMETRY_CUSTOM_KEYS.has(key) || (key === 'species' && value !== 'panda'));
      if (needsCustomRig) {
        showToast('Full Custom 3D मोड ऑन — अब कपड़े, बाल, पैंट और जूते लाइव बदलेंगे!');
        return { ...prev, [key]: value, chassis: 'classic-skinned' };
      }
      return { ...prev, [key]: value };
    });
  };

  const handleSave = () => {
    const cleanName = spec.name.trim() || (spec.kind === 'animal' ? `TALK3D ${spec.species}` : 'TALK3D Character');
    const saved: CharacterSpec = { ...spec, name: cleanName };
    const next = saveGeneratedSpec(saved);
    setSpec(saved);
    setSavedSpecs(next);
    onSavedCharactersChange?.(next);
    showToast(`Saved "${cleanName}" to your Character Library.`);
  };

  const handleDeleteSaved = (id: string) => {
    const next = deleteGeneratedSpec(id);
    setSavedSpecs(next);
    onSavedCharactersChange?.(next);
    showToast('Removed character from Library.');
  };

  const handleUseInStudio = () => {
    const cleanName = spec.name.trim() || (spec.kind === 'animal' ? `TALK3D ${spec.species}` : 'TALK3D Character');
    const saved: CharacterSpec = { ...spec, name: cleanName };
    const next = saveGeneratedSpec(saved);
    setSavedSpecs(next);
    onSavedCharactersChange?.(next);
    onUseCharacterInStudio(generatedSpecToCharacterConfig(saved));
  };

  const handleRunQa = async (testGlbRoundTrip = false) => {
    setIsValidating(true);
    setActiveTab('qa');
    try {
      const rig = rigRef.current ?? buildGeneratedCharacter(spec, undefined, true);
      const shouldDispose = rig !== rigRef.current;
      const report = await validateGeneratedCharacter(rig, { testGlbRoundTrip });
      setQaReport(report);
      if (shouldDispose) rig.dispose();
    } finally {
      setIsValidating(false);
    }
  };

  const handleExportGlb = async () => {
    setIsExporting(true);
    try {
      const rig = rigRef.current ?? buildGeneratedCharacter(spec, undefined, true);
      const shouldDispose = rig !== rigRef.current;
      const report = await validateGeneratedCharacter(rig, { testGlbRoundTrip: true });
      setQaReport(report);
      const blob = await exportCharacterToGlb(rig.root);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (spec.name || spec.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'talk3d-character';
      a.href = url;
      a.download = `${slug}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (shouldDispose) rig.dispose();
      showToast(`Exported ${slug}.glb (${(blob.size / 1024).toFixed(1)} KB). QA: ${report.summary.passed} PASS.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GLB export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleReferenceUpload = async (file: File) => {
    setIsAnalyzing(true);
    try {
      const derived = await analyzeReferenceImageToSpec(file);
      setSpec(derived);
      showToast('Palette extracted into a real rigged 3D character (no 2D plane).');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not analyze image.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-3 pt-4 pb-24 sm:px-6 lg:px-8 lg:pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                ← Back
              </button>
            )}
            <p className="text-xs font-bold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
              TALK3D Character Ecosystem
            </p>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Character Customizer · कस्टमाइज़ स्टूडियो
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
            Customize top, pants/jeans, colors, glasses, shoes, female fashion &amp; chest/waist/hip fit live in 3D.
          </p>
        </div>

        {creatorMode === 'create' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSpec({ ...makeRandomizedSpec(spec.kind), chassis: spec.chassis ?? 'classic-skinned' })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
              Generate Random
            </button>
            <button
              type="button"
              onClick={() =>
                setSpec({ ...createDefaultCharacterSpec(spec.kind), chassis: spec.chassis ?? 'classic-skinned' })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 dark:border-slate-700 dark:bg-[#18223D] dark:hover:bg-slate-700"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={handleUseInStudio}
              className="t3d-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
            >
              <Mic className="h-3.5 w-3.5" />
              Use in Studio
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher: All Existing Models vs Create New */}
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-[#0E1528]">
        <button
          type="button"
          onClick={() => setCreatorMode('existing')}
          className={`flex-1 rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:flex-none ${
            creatorMode === 'existing'
              ? 'bg-[#7C3AED] text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Customize All Models · सभी मॉडल कस्टमाइज़ करें
        </button>
        <button
          type="button"
          onClick={() => setCreatorMode('create')}
          className={`flex-1 rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:flex-none ${
            creatorMode === 'create'
              ? 'bg-[#7C3AED] text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Create New Custom Character · नया मॉडल बनाएं
        </button>
      </div>

      {statusMessage && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}

      {creatorMode === 'existing' ? (
        <div className="mt-5">
          <ExistingModelCustomizer
            initialCharacterId={initialCharacterId}
            extraCharacters={savedSpecs.map(generatedSpecToCharacterConfig)}
            onUseCharacterInStudio={onUseCharacterInStudio}
          />
        </div>
      ) : (
        <>
      {/* Main Split Workspace */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Live 3D Viewport */}
        <section className="lg:col-span-6 xl:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm dark:border-slate-800/80">
            <div className="relative h-[380px] w-full sm:h-[480px] lg:h-[540px]">
              <div ref={mountRef} className="h-full w-full" />

              {webglError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 p-6 text-center text-white">
                  <Sparkles className="h-8 w-8 text-[#8B5CF6]" />
                  <p className="mt-3 max-w-sm text-sm font-semibold">{webglError}</p>
                </div>
              )}

              {/* Camera Framing Bar */}
              <div className="absolute left-3 top-3 flex items-center gap-1 rounded-xl bg-slate-900/90 p-1">
                {(['face', 'half', 'full'] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setCameraView(view)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold uppercase transition-colors ${
                      cameraView === view
                        ? 'bg-[#7C3AED] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {view}
                  </button>
                ))}
              </div>

              {/* Preview Lip-Sync Toggle */}
              <div className="absolute right-3 top-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTalkPreview((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-colors ${
                    talkPreview ? 'bg-emerald-600 text-white' : 'bg-slate-900/90 text-slate-200'
                  }`}
                >
                  {talkPreview ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  {talkPreview ? 'Lip-Sync On' : 'Lip-Sync Off'}
                </button>
              </div>
            </div>

            {/* Bottom Viewport Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2.5">
              <div className="text-[11px] text-slate-300">
                <span className="font-bold text-white">{spec.name || 'Untitled'}</span> ·{' '}
                {spec.kind === 'animal' ? spec.species.toUpperCase() : spec.gender.toUpperCase()} · 14 Morphs · 5-Finger Rig
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRunQa(true)}
                  disabled={isValidating}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-[11px] font-bold text-white hover:bg-slate-700 disabled:opacity-60"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  {isValidating ? 'Validating...' : 'Run 16-Point QA'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGlb()}
                  disabled={isExporting}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white px-3 text-[11px] font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5 text-[#7C3AED]" />
                  {isExporting ? 'Exporting GLB...' : 'Export GLB'}
                </button>
              </div>
            </div>
          </div>

          {/* Reference Image Palette Extraction */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Reference Image → 3D Style</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Extracts hair, skin/fur &amp; outfit colors into a genuine rigged 3D mesh (never a flat 2D plane).
              </p>
              {spec.referenceNotes && (
                <p className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#0E1528] dark:text-slate-300">
                  {spec.referenceNotes}
                </p>
              )}
            </div>
            <label className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/10 px-4 text-xs font-bold text-[#7C3AED] hover:bg-[#7C3AED] hover:text-white dark:border-[#8B5CF6]/40 dark:bg-[#8B5CF6]/15 dark:text-[#C4B5FD] dark:hover:bg-[#7C3AED] dark:hover:text-white">
              <ImageIcon className="h-4 w-4" />
              {isAnalyzing ? 'Analyzing...' : 'Upload Reference'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleReferenceUpload(file);
                }}
              />
            </label>
          </div>
        </section>

        {/* Right: Controls & QA Panel */}
        <section className="lg:col-span-6 xl:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800/80 dark:bg-[#131B31]">
            {/* Control Tabs */}
            <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0E1528]">
              {(
                [
                  { id: 'identity', label: 'Body' },
                  { id: 'style', label: 'Dress' },
                  { id: 'fit', label: 'Fit & Look' },
                  { id: 'pose', label: 'Pose' },
                  { id: 'qa', label: 'QA' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 text-xs font-bold transition-colors ${
                    activeTab === tab.id
                      ? 'border-b-2 border-[#7C3AED] bg-white text-slate-900 dark:bg-[#131B31] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-[540px] space-y-5 overflow-y-auto p-4">
              {activeTab === 'identity' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Character Name</label>
                    <input
                      type="text"
                      value={spec.name}
                      onChange={(e) => updateSpec('name', e.target.value)}
                      maxLength={32}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#7C3AED] focus:outline-none dark:border-slate-700 dark:bg-[#0E1528] dark:text-white"
                      placeholder="e.g. Aarav Hero or Bhola Donkey"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      3D Model Style · मॉडल का ढाँचा
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {([
                        { id: 'classic-skinned' as const, label: 'Full Custom 3D · सब बदलें' },
                        { id: 'hero-studio' as const, label: 'Hero Preset (Veer/Meera/Panda)' },
                      ]).map((opt) => {
                        const active = (spec.chassis ?? 'classic-skinned') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateSpec('chassis', opt.id)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {(spec.chassis ?? 'classic-skinned') === 'hero-studio'
                        ? spec.kind === 'animal'
                          ? 'Fixed Bobo Panda preset (colors, glasses & jewelry). Picking another species switches to Full Custom 3D.'
                          : spec.gender === 'female'
                            ? 'Fixed Meera Indian Hero preset (colors, glasses & jewelry). Picking another dress/hair switches to Full Custom 3D.'
                            : 'Fixed Veer Hero preset (colors, glasses & jewelry). Picking another dress/hair switches to Full Custom 3D.'
                        : 'Full Custom 3D rig: change hair style, top/dress, bottom/dhoti/lehenga/saree, shoes, face shape & all 9 animals live.'}
                    </p>
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Character Type</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {(['human', 'animal'] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() =>
                            setSpec((prev) => ({
                              ...createDefaultCharacterSpec(kind),
                              chassis: prev.chassis ?? 'classic-skinned',
                              name: prev.name || createDefaultCharacterSpec(kind).name,
                            }))
                          }
                          className={`rounded-xl border px-3 py-2.5 text-xs font-bold capitalize transition-colors ${
                            spec.kind === kind
                              ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {kind === 'human' ? 'Human' : 'Animal (9 Species)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {spec.kind === 'human' ? (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Gender</span>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        {(['male', 'female'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => updateSpec('gender', g)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold capitalize ${
                              spec.gender === g
                                ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Animal Species</span>
                      <div className="mt-1.5 grid grid-cols-3 gap-2">
                        {GENERATOR_ANIMAL_LIST.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() =>
                              setSpec((prev) => {
                                const switchRig = prev.chassis === 'hero-studio' && sp.id !== 'panda';
                                if (switchRig) {
                                  showToast('Full Custom 3D मोड ऑन — सभी 9 जानवर अब लाइव दिखेंगे!');
                                }
                                return {
                                  ...prev,
                                  chassis: switchRig ? 'classic-skinned' : prev.chassis,
                                  species: sp.id,
                                  furColor: sp.defaultFur,
                                  furSecondaryColor: sp.defaultSecondary,
                                  eyeColor: sp.defaultEye,
                                };
                              })
                            }
                            className={`rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition-colors ${
                              spec.species === sp.id
                                ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            <div>{sp.label}</div>
                            <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{sp.hindi}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Body Shape</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {BODY_SHAPES.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => updateSpec('bodyShape', b.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                            spec.bodyShape === b.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Face Shape</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {FACE_SHAPES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateSpec('faceShape', f.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                            spec.faceShape === f.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {spec.kind === 'human' ? (
                      <label className="block">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Skin Tone</span>
                        <input
                          type="color"
                          value={spec.skinTone}
                          onChange={(e) => updateSpec('skinTone', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    ) : (
                      <>
                        <label className="block">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Primary Fur</span>
                          <input
                            type="color"
                            value={spec.furColor}
                            onChange={(e) => updateSpec('furColor', e.target.value)}
                            className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Secondary Fur</span>
                          <input
                            type="color"
                            value={spec.furSecondaryColor}
                            onChange={(e) => updateSpec('furSecondaryColor', e.target.value)}
                            className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                          />
                        </label>
                      </>
                    )}
                    <label className="block">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Eye Iris Color</span>
                      <input
                        type="color"
                        value={spec.eyeColor}
                        onChange={(e) => updateSpec('eyeColor', e.target.value)}
                        className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                      />
                    </label>
                  </div>
                </>
              )}

              {activeTab === 'style' && (
                <>
                  {(spec.chassis ?? 'classic-skinned') === 'hero-studio' && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <span>Hero Preset चालू है — बाल, ड्रेस या पैंट चुनते ही Full Custom 3D ऑन हो जाएगा।</span>
                      <button
                        type="button"
                        onClick={() => updateSpec('chassis', 'classic-skinned')}
                        className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-amber-700"
                      >
                        Full Custom
                      </button>
                    </div>
                  )}

                  {spec.kind === 'human' && (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Quick Fashion Looks · एक टैप ड्रेस
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {FASHION_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setSpec((prev) => {
                                const switchRig = prev.chassis === 'hero-studio';
                                if (switchRig) {
                                  showToast('Full Custom 3D मोड ऑन — ड्रेस और बाल लाइव बदल गए!');
                                }
                                return {
                                  ...prev,
                                  ...preset.patch,
                                  chassis: switchRig ? 'classic-skinned' : prev.chassis,
                                };
                              })
                            }
                            className="rounded-lg border border-[#7C3AED]/35 bg-[#7C3AED]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#7C3AED] hover:bg-[#7C3AED] hover:text-white dark:text-[#C4B5FD]"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {spec.kind === 'human' && (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Hair Style · बाल
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {HAIR_STYLES.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => updateSpec('hairStyle', h.id)}
                            className={`rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                              spec.hairStyle === h.id
                                ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            {h.label}
                          </button>
                        ))}
                      </div>
                      <label className="mt-2.5 block">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Hair Color</span>
                        <input
                          type="color"
                          value={spec.hairColor}
                          onChange={(e) => updateSpec('hairColor', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    </div>
                  )}

                  {/* Independent Top Garment */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Top / Upper Dress · ऊपर का कपड़ा
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {OUTFIT_STYLES.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => updateSpec('outfitStyle', o.id)}
                          className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                            spec.outfitStyle === o.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Top Color</span>
                        <input
                          type="color"
                          value={spec.outfitColor}
                          onChange={(e) => updateSpec('outfitColor', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Border / Accent</span>
                        <input
                          type="color"
                          value={spec.outfitAccent}
                          onChange={(e) => updateSpec('outfitAccent', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Independent Bottom Garment */}
                  {spec.kind === 'human' && (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Bottom / Pants · पैंट / जीन्स / लहंगा
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                        {BOTTOM_STYLES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => updateSpec('bottomStyle', b.id)}
                            className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                              (spec.bottomStyle && spec.bottomStyle !== 'auto'
                                ? spec.bottomStyle
                                : spec.outfitStyle === 'saree'
                                  ? 'saree-drape'
                                  : spec.outfitStyle === 'dress'
                                    ? 'skirt'
                                    : 'pants') === b.id
                                ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                      <label className="mt-2.5 block">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Bottom Color</span>
                        <input
                          type="color"
                          value={spec.bottomColor ?? '#2B4266'}
                          onChange={(e) => updateSpec('bottomColor', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    </div>
                  )}

                  {/* Shoes */}
                  {spec.kind === 'human' && (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Footwear · जूते / हील्स
                      </span>
                      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                        {SHOE_STYLES.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => updateSpec('shoeStyle', s.id)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                              (spec.shoeStyle ?? 'sneakers') === s.id
                                ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                      <label className="mt-2 block">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Shoe Color</span>
                        <input
                          type="color"
                          value={spec.shoeColor ?? '#18181B'}
                          onChange={(e) => updateSpec('shoeColor', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'fit' && (
                <>
                  {/* Body & Female Fashion Fit Sliders */}
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0E1528]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-white">
                        {spec.gender === 'female' && spec.kind === 'human'
                          ? 'Female Figure & Fit · चेस्ट / कमर / हिप्स'
                          : 'Body Proportions · बॉडी फिट'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSpec((prev) => ({
                            ...prev,
                            chestSize: 1,
                            waistSize: 1,
                            hipSize: 1,
                            shoulderSize: 1,
                            heightScale: 1,
                          }))
                        }
                        className="text-[11px] font-semibold text-[#7C3AED] hover:underline dark:text-[#C4B5FD]"
                      >
                        Reset Fit
                      </button>
                    </div>
                    {(
                      [
                        {
                          key: 'chestSize',
                          label: spec.gender === 'female' && spec.kind === 'human' ? 'Chest / Bust · चेस्ट' : 'Chest Width · छाती',
                          min: 0.75,
                          max: 1.45,
                        },
                        { key: 'waistSize', label: 'Waist · कमर', min: 0.72, max: 1.35 },
                        { key: 'hipSize', label: 'Hips · हिप्स', min: 0.78, max: 1.4 },
                        { key: 'shoulderSize', label: 'Shoulders · कंधे', min: 0.82, max: 1.3 },
                        { key: 'heightScale', label: 'Height · लंबाई', min: 0.86, max: 1.18 },
                      ] as const
                    ).map((sl) => {
                      const val = (spec[sl.key] as number | undefined) ?? 1.0;
                      return (
                        <label key={sl.key} className="block">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            <span>{sl.label}</span>
                            <span className="font-mono text-[#7C3AED] dark:text-[#C4B5FD]">{Math.round(val * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={sl.min}
                            max={sl.max}
                            step={0.02}
                            value={val}
                            onChange={(e) => updateSpec(sl.key, Number(e.target.value))}
                            className="mt-1 h-2 w-full cursor-pointer accent-[#7C3AED]"
                          />
                        </label>
                      );
                    })}
                  </div>

                  {/* Independent Glasses / Eyewear */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Glasses / Sunglasses · चश्मा
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                      {GLASSES_STYLES.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => updateSpec('glassesStyle', g.id)}
                          className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                            (spec.glassesStyle ?? 'none') === g.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                    {(spec.glassesStyle ?? 'none') !== 'none' && (
                      <label className="mt-2 block">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Frame Color</span>
                        <input
                          type="color"
                          value={spec.glassesColor ?? '#18181B'}
                          onChange={(e) => updateSpec('glassesColor', e.target.value)}
                          className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-transparent dark:border-slate-700"
                        />
                      </label>
                    )}
                  </div>

                  {/* Stackable Fashion Accessories */}
                  {spec.kind === 'human' && (
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Fashion Jewelry &amp; Extras · एक साथ लगाएं
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        {(
                          [
                            { key: 'showEarrings', label: 'Earrings · झुमके' },
                            { key: 'showNecklace', label: 'Necklace · हार' },
                            { key: 'showBindi', label: 'Bindi · बिंदी' },
                            { key: 'showWatch', label: 'Watch · घड़ी' },
                          ] as const
                        ).map((acc) => {
                          const on = Boolean(spec[acc.key]);
                          return (
                            <button
                              key={acc.key}
                              type="button"
                              onClick={() => updateSpec(acc.key, !on)}
                              className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                                on
                                  ? 'border-[#7C3AED] bg-[#7C3AED]/12 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                              }`}
                            >
                              {on ? '✓ ' : '+ '}
                              {acc.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Headwear */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Headwear / Drape · टोपी / ताज / दुपट्टा
                    </span>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {HEADWEAR_OPTIONS.map((hw) => (
                        <button
                          key={hw.id}
                          type="button"
                          onClick={() => updateSpec('headwear', hw.id)}
                          className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                            (spec.headwear ?? 'none') === hw.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {hw.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'pose' && (
                <>
                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">Facial Expression</span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {EXPRESSIONS.map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => updateSpec('expression', ex.id)}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                            spec.expression === ex.id
                              ? 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Hand Gesture (5 Articulated Fingers)
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {HAND_GESTURES.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => updateSpec('handGesture', g.id)}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                            spec.handGesture === g.id
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-400">
                    <p className="font-bold text-slate-900 dark:text-white">14 Active Morph Targets</p>
                    <p className="mt-1 leading-relaxed">
                      viseme_aa, viseme_E, viseme_I, viseme_O, viseme_U, viseme_FF, viseme_PP,
                      viseme_TH, jawOpen, mouthOpen, mouthClose, mouthSmile, mouthFunnel, mouthPucker
                    </p>
                  </div>
                </>
              )}

              {activeTab === 'qa' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">16-Point Rig QA Report</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tests real geometry, skin weights, bone motion, morph deltas &amp; GLB round-trip.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRunQa(true)}
                      disabled={isValidating}
                      className="rounded-xl bg-[#7C3AED] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60"
                    >
                      {isValidating ? 'Testing...' : 'Re-run All'}
                    </button>
                  </div>

                  {qaReport ? (
                    <>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <div className="text-lg font-extrabold">{qaReport.summary.passed}</div>
                          <div className="text-[10px] font-bold uppercase">Pass</div>
                        </div>
                        <div className="rounded-xl bg-rose-50 p-2.5 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300">
                          <div className="text-lg font-extrabold">{qaReport.summary.failed}</div>
                          <div className="text-[10px] font-bold uppercase">Fail</div>
                        </div>
                        <div className="rounded-xl bg-slate-100 p-2.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <div className="text-lg font-extrabold">{qaReport.summary.notTested}</div>
                          <div className="text-[10px] font-bold uppercase">Not Tested</div>
                        </div>
                      </div>
                      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                        {qaReport.checks.map((chk) => (
                          <li key={chk.id} className="flex items-start justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-white">{chk.label}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">{chk.detail}</div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                chk.status === 'PASS'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                  : chk.status === 'FAIL'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {chk.status === 'PASS' && <CheckCircle2 className="h-3 w-3" />}
                              {chk.status === 'FAIL' && <XCircle className="h-3 w-3" />}
                              {chk.status}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      Click <span className="font-bold text-slate-800 dark:text-slate-200">Run 16-Point QA</span> or{' '}
                      <span className="font-bold text-slate-800 dark:text-slate-200">Export GLB</span> to validate this character.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Saved Generated Characters Shelf */}
      {savedSpecs.length > 0 && (
        <section className="mt-8 border-t border-slate-200 pt-6 dark:border-slate-800/80">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Saved Created Characters ({savedSpecs.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Also available directly inside your TALK3D Character Library &amp; Studio.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {savedSpecs.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800/80 dark:bg-[#131B31]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{item.name}</h3>
                      <p className="text-[11px] text-slate-500 capitalize dark:text-slate-400">
                        {item.kind === 'animal' ? item.species : `${item.gender} human`} · {item.outfitStyle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(item.id)}
                      aria-label={`Delete ${item.name}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSpec(item)}
                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseCharacterInStudio(generatedSpecToCharacterConfig(item))}
                    className="t3d-btn-primary flex-1 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  >
                    Studio
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
};
