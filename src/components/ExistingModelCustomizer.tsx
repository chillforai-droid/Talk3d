import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Palette,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CharacterAppearanceOverride,
  CharacterConfig,
  ReactionType,
  RealOutfitId,
  VisemeWeights,
} from '../types/talk3d';
import {
  applyAppearanceOverride,
  CHARACTERS,
  REAL_OUTFIT_PRESETS,
  WARDROBE_HAIR_SWATCHES,
  WARDROBE_OUTFIT_SWATCHES,
  WARDROBE_SKIN_SWATCHES,
} from '../config/appConfig';
import { buildTalkingCharacter, type TalkingRigHandle } from '../engine/characterRig';
import {
  clearModelAppearanceOverride,
  loadSavedAppearanceOverrides,
  saveModelAppearanceOverride,
} from '../engine/characterGenerator/characterStore';
import { disposeThumbnailRenderer } from '../engine/thumbnailRenderer';
import { createResilientWebGLRenderer, detectSoftwareWebGL } from '../engine/webglDetect';

interface ExistingModelCustomizerProps {
  onUseCharacterInStudio: (char: CharacterConfig) => void;
  initialCharacterId?: string | null;
  extraCharacters?: CharacterConfig[];
}

const BOTTOM_SWATCHES = ['#2B4266', '#1E293B', '#18181B', '#475569', '#7F1D1D', '#14532D', '#92400E', '#F8FAFC'];
const SHOE_SWATCHES = ['#18181B', '#F8FAFC', '#7C2D12', '#DC2626', '#2563EB', '#F59E0B', '#0F766E', '#64748B'];
const EYE_SWATCHES = ['#522914', '#1E293B', '#0284C7', '#15803D', '#7C3AED', '#B45309'];
const GLASSES_SWATCHES = ['#111827', '#D4AF37', '#DC2626', '#2563EB', '#F8FAFC', '#7C3AED'];

const GLASSES_OPTIONS: Array<{ id: NonNullable<CharacterAppearanceOverride['glassesStyle']>; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'round', label: 'Round' },
  { id: 'square', label: 'Square' },
  { id: 'aviator', label: 'Aviator' },
  { id: 'sunglasses', label: 'Shades' },
];

const HEADWEAR_OPTIONS: Array<{ id: NonNullable<CharacterAppearanceOverride['headwear']>; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'crown', label: 'Crown' },
  { id: 'dupatta', label: 'Dupatta' },
];

const REACTION_OPTIONS: Array<{ id: ReactionType; label: string }> = [
  { id: 'funny', label: 'Funny' },
  { id: 'laughing', label: 'Laugh' },
  { id: 'love', label: 'Love' },
  { id: 'angry', label: 'Angry' },
  { id: 'sad', label: 'Sad' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'party', label: 'Party' },
];

const STYLE_PRESETS: Array<{ label: string; patch: CharacterAppearanceOverride }> = [
  {
    label: 'Swag Shades',
    patch: { glassesStyle: 'sunglasses', glassesColor: '#111827', headwear: 'cap', showWatch: true },
  },
  {
    label: 'Royal Look',
    patch: { headwear: 'crown', showNecklace: true, glassesStyle: 'aviator', glassesColor: '#D4AF37' },
  },
  {
    label: 'Desi Glam',
    patch: { showEarrings: true, showNecklace: true, showBindi: true, headwear: 'dupatta', outfitColor: '#E11D48', outfitAccent: '#FBBF24' },
  },
  {
    label: 'Denim Pop',
    patch: { outfitColor: '#2563EB', outfitAccent: '#F59E0B', bottomColor: '#1E3A5F', shoeColor: '#F8FAFC', glassesStyle: 'square' },
  },
];

function demoVisemes(t: number): { visemes: VisemeWeights; energy: number } {
  const phase = (t * 2.4) % 6;
  const energy = 0.45 + Math.abs(Math.sin(t * 7.2)) * 0.45;
  return {
    energy,
    visemes: {
      rest: 0,
      AA: phase < 1 ? 0.8 : 0,
      EE: phase >= 1 && phase < 2 ? 0.8 : 0,
      IH: phase >= 2 && phase < 3 ? 0.75 : 0,
      OH: phase >= 3 && phase < 4 ? 0.8 : 0,
      OU: phase >= 4 && phase < 5 ? 0.75 : 0,
      FV: phase >= 5 && phase < 5.5 ? 0.7 : 0,
      MBP: phase >= 5.5 ? 0.85 : 0,
    },
  };
}

export const ExistingModelCustomizer: React.FC<ExistingModelCustomizerProps> = ({
  onUseCharacterInStudio,
  initialCharacterId,
  extraCharacters = [],
}) => {
  const catalog = useMemo(() => {
    const seen = new Set<string>();
    const list: CharacterConfig[] = [];
    for (const c of [...extraCharacters, ...CHARACTERS]) {
      if (c.customRig || seen.has(c.id)) continue;
      seen.add(c.id);
      list.push(c);
    }
    return list;
  }, [extraCharacters]);

  const [savedOverrides, setSavedOverrides] = useState<Record<string, CharacterAppearanceOverride>>(
    () => loadSavedAppearanceOverrides()
  );
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialCharacterId && catalog.some((c) => c.id === initialCharacterId)) {
      return initialCharacterId;
    }
    return catalog[0]?.id ?? 'veer-hero';
  });
  const [filterGroup, setFilterGroup] = useState<'all' | 'human' | 'animal'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'colors' | 'look' | 'fit'>('colors');
  const [reaction, setReaction] = useState<ReactionType>('funny');
  const [talkPreview, setTalkPreview] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const baseChar = useMemo(
    () => catalog.find((c) => c.id === selectedId) ?? catalog[0],
    [catalog, selectedId]
  );

  const lastSelectedIdRef = useRef<string>(selectedId);
  const lastFramedCharIdRef = useRef<string | null>(null);
  const [draftOverride, setDraftOverride] = useState<CharacterAppearanceOverride>(
    () => savedOverrides[selectedId] ?? {}
  );

  // Sync selected model when initialCharacterId prop changes from parent (e.g. clicking Customize on a specific card)
  useEffect(() => {
    if (
      initialCharacterId &&
      initialCharacterId !== selectedId &&
      catalog.some((c) => c.id === initialCharacterId)
    ) {
      setSelectedId(initialCharacterId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCharacterId]);

  // Only reset draftOverride when switching to a DIFFERENT model — never wipe unsaved edits on save/re-render
  useEffect(() => {
    if (lastSelectedIdRef.current === selectedId) return;
    lastSelectedIdRef.current = selectedId;
    setDraftOverride(savedOverrides[selectedId] ?? {});
    if (baseChar?.defaultReaction) {
      setReaction(baseChar.defaultReaction);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const customizedChar = useMemo(
    () => applyAppearanceOverride(baseChar, draftOverride),
    [baseChar, draftOverride]
  );

  // Smoothly debounce live 3D rig rebuilds during continuous slider/color dragging (instant on model change)
  const [previewChar, setPreviewChar] = useState<CharacterConfig>(customizedChar);
  useEffect(() => {
    if (previewChar.id !== customizedChar.id) {
      setPreviewChar(customizedChar);
      return;
    }
    const timer = window.setTimeout(() => {
      setPreviewChar(customizedChar);
    }, 75);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customizedChar]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((c) => {
      if (filterGroup === 'human' && c.speciesGroup === 'animal') return false;
      if (filterGroup === 'animal' && c.speciesGroup !== 'animal') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.emotionLabel.toLowerCase().includes(q) ||
        (c.searchKeywords ?? []).some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [catalog, filterGroup, searchQuery]);

  const updatePatch = (patch: Partial<CharacterAppearanceOverride>) => {
    setDraftOverride((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    const next = saveModelAppearanceOverride(baseChar.id, draftOverride);
    setSavedOverrides(next);
    setStatusMessage(`${baseChar.name} का नया लुक सेव हो गया!`);
    window.setTimeout(() => setStatusMessage(null), 2600);
  };

  const handleReset = () => {
    const next = clearModelAppearanceOverride(baseChar.id);
    setSavedOverrides(next);
    setDraftOverride({});
    setStatusMessage(`${baseChar.name} डिफ़ॉल्ट लुक पर वापस आ गया`);
    window.setTimeout(() => setStatusMessage(null), 2400);
  };

  const handleUseInStudio = () => {
    const next = saveModelAppearanceOverride(baseChar.id, draftOverride);
    setSavedOverrides(next);
    onUseCharacterInStudio(customizedChar);
  };

  // Three.js Viewport
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rigRef = useRef<TalkingRigHandle | null>(null);
  const isSoftwareRef = useRef(false);
  const reactionRef = useRef<ReactionType>(reaction);
  const talkPreviewRef = useRef<boolean>(talkPreview);

  useEffect(() => {
    reactionRef.current = reaction;
  }, [reaction]);
  useEffect(() => {
    talkPreviewRef.current = talkPreview;
  }, [talkPreview]);

  const frameCamera = useCallback((mode: 'full' | 'face') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (mode === 'face') {
      cam.position.set(0, 1.48, 1.75);
      ctrl.target.set(0, 1.38, 0);
    } else {
      cam.position.set(0, 1.15, 3.65);
      ctrl.target.set(0, 0.96, 0);
    }
    ctrl.update();
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    disposeThumbnailRenderer();
    const width = Math.max(container.clientWidth || 320, 260);
    const height = Math.max(container.clientHeight || 360, 300);

    const renderer = createResilientWebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });
    if (!renderer) {
      setWebglError('3D प्रीव्यू अभी उपलब्ध नहीं है, पर आप फिर भी कस्टमाइज़ करके सेव कर सकते हैं।');
      return;
    }

    setWebglError(null);
    const isSoftware = detectSoftwareWebGL();
    isSoftwareRef.current = isSoftware;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 1.75));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block h-full w-full';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 1.15, 3.65);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.96, 0);
    controls.minDistance = 1.1;
    controls.maxDistance = 6.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
    controlsRef.current = controls;

    // 3-point soft studio lighting
    scene.add(new THREE.HemisphereLight('#f8fafc', '#1e293b', 1.15));
    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    keyLight.position.set(2.8, 4.4, 3.6);
    keyLight.castShadow = !isSoftware;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.95);
    rimLight.position.set(-2.6, 2.5, -2.4);
    scene.add(rimLight);

    const floorGeo = new THREE.CircleGeometry(2.6, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.78,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    scene.add(floor);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth || 320, 240);
      const h = Math.max(container.clientHeight || 340, 280);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let rafId = 0;
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const rig = rigRef.current;
      if (rig) {
        const speaking = talkPreviewRef.current;
        const { visemes, energy } = speaking
          ? demoVisemes(elapsed)
          : {
              energy: 0,
              visemes: { rest: 1, AA: 0, EE: 0, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 },
            };
        rig.update(
          {
            timeSec: elapsed,
            isSpeaking: speaking,
            energy,
            onsetStrength: speaking ? 0.25 : 0,
            visemes,
            reaction: reactionRef.current,
            action: 'stand',
            prop: 'none',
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
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Rebuild 3D rig whenever model or customization changes (safe try/catch + preserve Face/Full zoom while editing)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !previewChar) return;
    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
      rigRef.current = null;
    }
    let nextRig: TalkingRigHandle;
    try {
      nextRig = buildTalkingCharacter(previewChar, isSoftwareRef.current);
      setWebglError(null);
    } catch (err) {
      console.error('Failed to build customized character rig:', err);
      setWebglError('इस मॉडल का 3D प्रीव्यू लोड नहीं हो पाया — कृपया दूसरा रंग/मॉडल चुनें।');
      return;
    }
    // Ensure rig sits flush on studio floor
    nextRig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(nextRig.root);
    if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.005) {
      nextRig.root.position.y -= box.min.y;
    }
    scene.add(nextRig.root);
    rigRef.current = nextRig;

    // Auto-frame camera ONLY when switching to a different character so Face zoom stays locked while editing!
    if (lastFramedCharIdRef.current !== previewChar.id) {
      lastFramedCharIdRef.current = previewChar.id;
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (cam && ctrl) {
        nextRig.root.updateMatrixWorld(true);
        const framed = new THREE.Box3().setFromObject(nextRig.root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        framed.getSize(size);
        framed.getCenter(center);
        const h = Math.max(1.2, Math.min(size.y, 3.8));
        const dist = Math.max(2.9, h * 1.95);
        cam.position.set(0, center.y + h * 0.08, dist);
        ctrl.target.set(0, center.y, 0);
        ctrl.update();
      }
    }
  }, [previewChar]);

  const isHuman = baseChar.speciesGroup !== 'animal';
  const isClassicHuman =
    isHuman &&
    !baseChar.generatedSpec &&
    !['veer', 'meera', 'krishna', 'shiva', 'hanuman', 'ganesha', 'ram', 'school-kid', 'doctor', 'boss', 'aunty', 'robot', 'santa', 'fox', 'doom'].includes(baseChar.archetype) &&
    !baseChar.archetype.startsWith('studio-');

  return (
    <div className="space-y-4">
      {/* Model Selector Bar */}
      <div className="rounded-3xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#131B31]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-1.5">
            {(['all', 'human', 'animal'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setFilterGroup(g)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  filterGroup === g
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {g === 'all' ? `All (${catalog.length})` : g === 'human' ? 'Humans · इंसान' : 'Animals · जानवर'}
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[160px] max-w-[240px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search model (Veer, Panda, Lion...)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#7C3AED] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {filteredCatalog.map((c) => {
            const active = c.id === baseChar.id;
            const hasSaved = Boolean(savedOverrides[c.id] && Object.keys(savedOverrides[c.id]).length > 0);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`shrink-0 rounded-2xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-[#7C3AED] bg-violet-50 shadow-sm dark:bg-violet-950/50'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-xs"
                    style={{ backgroundColor: savedOverrides[c.id]?.outfitColor ?? c.outfitColor }}
                  />
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">{c.name}</span>
                  {hasSaved && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500" title="Customized" />
                  )}
                </div>
                <p className="mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {c.speciesGroup === 'animal' ? 'Animal' : 'Human'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: 3D Preview + Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Live 3D Stage */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-[#0f172a] shadow-lg dark:border-slate-800">
            <div ref={mountRef} className="h-[360px] w-full sm:h-[420px]" />
            {webglError && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center text-xs font-bold text-slate-200">
                {webglError}
              </div>
            )}
            <div className="pointer-events-none absolute left-3 top-3 rounded-xl bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
              <p className="text-xs font-extrabold text-white">{baseChar.name}</p>
              <p className="text-[10px] font-semibold text-violet-300">
                {isHuman ? 'Full Body + Wearables' : 'Animal + Colors & Wearables'}
              </p>
            </div>
            <div className="absolute right-3 top-3 flex gap-1.5">
              <button
                type="button"
                onClick={() => frameCamera('face')}
                className="rounded-xl bg-slate-950/75 px-2.5 py-1.5 text-[10px] font-extrabold text-white backdrop-blur-md hover:bg-slate-800"
              >
                Face
              </button>
              <button
                type="button"
                onClick={() => frameCamera('full')}
                className="rounded-xl bg-slate-950/75 px-2.5 py-1.5 text-[10px] font-extrabold text-white backdrop-blur-md hover:bg-slate-800"
              >
                Full
              </button>
              <button
                type="button"
                onClick={() => setTalkPreview((v) => !v)}
                className="flex items-center gap-1 rounded-xl bg-slate-950/75 px-2.5 py-1.5 text-[10px] font-extrabold text-white backdrop-blur-md hover:bg-slate-800"
              >
                {talkPreview ? <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                Talk
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 bg-slate-950/70 px-3 py-2">
              {REACTION_OPTIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReaction(r.id)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold transition ${
                    reaction === r.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {statusMessage && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-xs font-extrabold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {statusMessage}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-800 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <Save className="h-4 w-4 text-emerald-500" /> Save Look
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-800 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <RotateCcw className="h-4 w-4 text-amber-500" /> Reset
            </button>
            <button
              type="button"
              onClick={handleUseInStudio}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-3 text-xs font-extrabold text-white shadow-md hover:opacity-95"
            >
              <Sparkles className="h-4 w-4" /> Use in Studio
            </button>
          </div>
        </div>

        {/* Right: Controls Panel */}
        <div className="lg:col-span-6 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#131B31]">
          <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setActiveTab('colors')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'colors'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500'
              }`}
            >
              <Palette className="h-3.5 w-3.5" /> Colors
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('look')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'look'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Glasses &amp; Look
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('fit')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'fit'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" /> Fit &amp; Body
            </button>
          </div>

          {activeTab === 'colors' && (
            <div className="space-y-4 max-h-[430px] overflow-y-auto pr-1">
              {isClassicHuman && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Real 3D Dress Preset · कपड़े बदलें
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {REAL_OUTFIT_PRESETS.map((preset) => {
                      const active = (draftOverride.realOutfitId ?? baseChar.realOutfitId ?? 'default') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updatePatch({
                              realOutfitId: preset.id as RealOutfitId,
                              outfitColor: preset.id === 'default' ? undefined : preset.primaryColor,
                              outfitAccent: preset.id === 'default' ? undefined : preset.secondaryColor,
                            })
                          }
                          className={`rounded-xl border px-2.5 py-2 text-left text-[11px] font-extrabold transition ${
                            active
                              ? 'border-[#7C3AED] bg-violet-50 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200'
                              : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <ColorRow
                label={isHuman ? 'Top / Jacket / Dress Color' : 'Scarf / Accessory Color'}
                value={draftOverride.outfitColor ?? baseChar.outfitColor}
                swatches={WARDROBE_OUTFIT_SWATCHES}
                onChange={(hex) => updatePatch({ outfitColor: hex })}
              />
              <ColorRow
                label="Accent / Trim Color"
                value={draftOverride.outfitAccent ?? baseChar.outfitAccent}
                swatches={WARDROBE_OUTFIT_SWATCHES}
                onChange={(hex) => updatePatch({ outfitAccent: hex })}
              />
              <ColorRow
                label={isHuman ? 'Pants / Jeans / Bottom Color' : 'Bag / Secondary Accent'}
                value={draftOverride.bottomColor ?? '#2B4266'}
                swatches={BOTTOM_SWATCHES}
                onChange={(hex) => updatePatch({ bottomColor: hex })}
              />
              {isHuman && (
                <ColorRow
                  label="Shoes / Footwear Color"
                  value={draftOverride.shoeColor ?? '#334155'}
                  swatches={SHOE_SWATCHES}
                  onChange={(hex) => updatePatch({ shoeColor: hex })}
                />
              )}
              <ColorRow
                label={isHuman ? 'Skin Tone' : 'Body / Main Fur Color'}
                value={draftOverride.skinColor ?? baseChar.skinColor}
                swatches={WARDROBE_SKIN_SWATCHES}
                onChange={(hex) => updatePatch({ skinColor: hex })}
              />
              <ColorRow
                label={isHuman ? 'Hair Color' : 'Ears / Patches / Secondary Fur'}
                value={draftOverride.hairColor ?? baseChar.hairColor}
                swatches={WARDROBE_HAIR_SWATCHES}
                onChange={(hex) => updatePatch({ hairColor: hex })}
              />
              <ColorRow
                label="Eye Color"
                value={draftOverride.eyeColor ?? baseChar.eyeColor}
                swatches={EYE_SWATCHES}
                onChange={(hex) => updatePatch({ eyeColor: hex })}
              />
            </div>
          )}

          {activeTab === 'look' && (
            <div className="space-y-4">
              <div>
                <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  1-Tap Style Presets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => updatePatch(p.patch)}
                      className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-[11px] font-extrabold text-violet-800 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Glasses / चश्मा
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {GLASSES_OPTIONS.map((g) => {
                    const active = (draftOverride.glassesStyle ?? (draftOverride.hasGlasses ? 'round' : 'none')) === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => updatePatch({ glassesStyle: g.id, hasGlasses: g.id !== 'none' })}
                        className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? 'bg-[#7C3AED] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
                {(draftOverride.glassesStyle ?? (draftOverride.hasGlasses ? 'round' : 'none')) !== 'none' && (
                  <div className="mt-2.5">
                    <ColorRow
                      label="Glasses Frame Color"
                      value={draftOverride.glassesColor ?? '#111827'}
                      swatches={GLASSES_SWATCHES}
                      onChange={(hex) => updatePatch({ glassesColor: hex })}
                    />
                  </div>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Headwear · कैप / ताज / दुपट्टा
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {HEADWEAR_OPTIONS.map((h) => {
                    const active = (draftOverride.headwear ?? 'none') === h.id;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => updatePatch({ headwear: h.id })}
                        className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? 'bg-[#7C3AED] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {h.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Jewelry &amp; Extras · एक साथ कई पहनें
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'showEarrings' as const, label: 'Earrings · झुमके' },
                    { key: 'showNecklace' as const, label: 'Necklace · हार' },
                    { key: 'showBindi' as const, label: 'Bindi · बिंदी' },
                    { key: 'showWatch' as const, label: 'Watch · घड़ी', disabled: !isHuman },
                  ].map((item) => {
                    const checked = Boolean(draftOverride[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => updatePatch({ [item.key]: !checked })}
                        className={`rounded-2xl border px-3 py-2.5 text-xs font-extrabold transition disabled:opacity-40 ${
                          checked
                            ? 'border-pink-500 bg-pink-50 text-pink-700 dark:bg-pink-950/60 dark:text-pink-200'
                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'fit' && (
            <div className="space-y-4">
              <p className="rounded-2xl bg-violet-50 px-3 py-2 text-[11px] font-semibold text-violet-800 dark:bg-violet-950/50 dark:text-violet-200">
                स्लाइडर हिलाते ही 3D मॉडल की बॉडी, चेस्ट/बस्ट, कमर, कंधे और लंबाई लाइव बदलेगी।
              </p>
              <FitSlider
                label="Chest / Bust Size · चेस्ट घटाना-बढ़ाना"
                value={draftOverride.chestSize ?? 1}
                min={0.72}
                max={1.45}
                onChange={(v) => updatePatch({ chestSize: v })}
              />
              <FitSlider
                label="Waist Size · कमर"
                value={draftOverride.waistSize ?? 1}
                min={0.72}
                max={1.35}
                onChange={(v) => updatePatch({ waistSize: v })}
              />
              <FitSlider
                label="Hips Size · हिप्स"
                value={draftOverride.hipSize ?? 1}
                min={0.76}
                max={1.38}
                onChange={(v) => updatePatch({ hipSize: v })}
              />
              <FitSlider
                label="Shoulder Width · कंधे"
                value={draftOverride.shoulderSize ?? 1}
                min={0.8}
                max={1.3}
                onChange={(v) => updatePatch({ shoulderSize: v })}
              />
              <FitSlider
                label="Height Scale · लंबाई"
                value={draftOverride.heightScale ?? 1}
                min={0.84}
                max={1.22}
                onChange={(v) => updatePatch({ heightScale: v })}
              />
              <FitSlider
                label="Head Size · सिर का साइज़"
                value={draftOverride.headScale ?? 1}
                min={0.8}
                max={1.28}
                onChange={(v) => updatePatch({ headScale: v })}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ColorRowProps {
  label: string;
  value: string;
  swatches: string[];
  onChange: (hex: string) => void;
}

const ColorRow: React.FC<ColorRowProps> = ({ label, value, swatches, onChange }) => (
  <div>
    <div className="mb-1.5 flex items-center justify-between">
      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">{label}</label>
      <span className="font-mono text-[10px] font-bold text-slate-400">{value.toUpperCase()}</span>
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#7C3AED'}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-9 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5 dark:border-slate-700"
      />
      {swatches.map((hex) => (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          aria-label={`${label} ${hex}`}
          className={`h-6 w-6 rounded-full border-2 transition ${
            value.toUpperCase() === hex.toUpperCase()
              ? 'scale-110 border-[#7C3AED] ring-2 ring-violet-300'
              : 'border-white/70 dark:border-slate-700'
          }`}
          style={{ backgroundColor: hex }}
        />
      ))}
    </div>
  </div>
);

interface FitSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}

const FitSlider: React.FC<FitSliderProps> = ({ label, value, min, max, onChange }) => (
  <div>
    <div className="mb-1 flex items-center justify-between text-xs font-extrabold text-slate-700 dark:text-slate-200">
      <span>{label}</span>
      <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        {Math.round(value * 100)}%
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={0.02}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-[#7C3AED] dark:bg-slate-700"
    />
  </div>
);
