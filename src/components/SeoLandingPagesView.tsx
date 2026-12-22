import React from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Film,
  Footprints,
  Home,
  Layers,
  Mic,
  MessageSquareText,
  Scale,
  Sparkles,
  Subtitles,
  Upload,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  ACTION_PRESETS,
  APP_CONFIG,
  BACKGROUND_PRESETS,
  CAMERA_SHOT_PRESETS,
  CHARACTERS,
  PROP_PRESETS,
  REACTION_PRESETS,
  VIRAL_TEMPLATES,
  VOICE_EFFECT_PRESETS,
} from '../config/appConfig';
import { getPathForPage, type AppPage } from '../config/seoConfig';
import type { CharacterConfig } from '../types/talk3d';
import {
  AiLipSyncDemoSection,
  LipSyncPipelineTimeline,
} from './AiLipSyncDemoSection';
import {
  AI_LIP_SYNC_FAQS,
  LIP_SYNC_PRODUCTION_VISEMES,
  type DemoMouthShapeId,
} from '../config/lipSyncDemoConfig';

interface SeoPageCommonProps {
  onNavigate: (page: AppPage) => void;
  onLaunchCharacterInStudio: (char: CharacterConfig) => void;
}

const SpaLink: React.FC<{
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  className?: string;
  children: React.ReactNode;
}> = ({ page, onNavigate, className, children }) => {
  const href = getPathForPage(page);
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(page);
      }}
      className={className}
    >
      {children}
    </a>
  );
};

const BreadcrumbBar: React.FC<{
  currentLabel: string;
  onNavigate: (page: AppPage) => void;
}> = ({ currentLabel, onNavigate }) => (
  <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
    <SpaLink page="home" onNavigate={onNavigate} className="font-medium hover:text-slate-900 hover:underline dark:hover:text-white">
      Home
    </SpaLink>
    <span aria-hidden="true">/</span>
    <span className="font-semibold text-slate-900 dark:text-white">{currentLabel}</span>
  </nav>
);

const RelatedPagesStrip: React.FC<{
  current: AppPage;
  onNavigate: (page: AppPage) => void;
}> = ({ current, onNavigate }) => {
  const allLinks: Array<{ page: AppPage; title: string; desc: string }> = [
    {
      page: 'ai-talking-avatar',
      title: 'AI Talking Avatar',
      desc: `Animate ${CHARACTERS.length} 3D avatars with voice, AI TTS or uploaded audio`,
    },
    {
      page: 'text-to-talking-avatar',
      title: 'Text to Talking Avatar',
      desc: 'Type Hindi or English scripts for AI voiceover & 60fps lip sync',
    },
    {
      page: 'story',
      title: '3D Story Mode',
      desc: 'Multi-scene cartoon stories with bikes, cars, tractors & sets',
    },
    {
      page: '3d-character-studio',
      title: '3D Character Studio',
      desc: `${ACTION_PRESETS.length} actions, 10 outfits, 10 3D worlds & hand tools`,
    },
    {
      page: 'talking-animal-characters',
      title: 'Talking Animal Characters',
      desc: '12 procedural 3D animals ready for comedy & stories',
    },
    {
      page: 'ai-lip-sync',
      title: 'Real-Time 3D Lip Sync',
      desc: '60fps formant viseme mapping in Hindi, English & more',
    },
    {
      page: 'comparisons',
      title: 'TALK3D Comparisons',
      desc: 'Honest side-by-side comparison with avatar & cartoon makers',
    },
  ];
  const links = allLinks.filter((item) => item.page !== current).slice(0, 6);

  return (
    <section className="mt-10 border-t border-slate-200 pt-8 dark:border-slate-800/80">
      <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
        Explore More {APP_CONFIG.APP_NAME} Features
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((item) => (
          <SpaLink
            key={item.page}
            page={item.page}
            onNavigate={onNavigate}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-400 dark:border-slate-800/80 dark:bg-[#131B31]"
          >
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#FF4D3D] dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.desc}</p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#FF4D3D]">
              Explore <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </SpaLink>
        ))}
      </div>
    </section>
  );
};

/* =========================================================
   1. /ai-talking-avatar
   ========================================================= */
export const AiTalkingAvatarView: React.FC<SeoPageCommonProps> = ({
  onNavigate,
  onLaunchCharacterInStudio,
}) => {
  const featured = CHARACTERS.filter((c) => c.featured).slice(0, 6);

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="AI Talking Avatar" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          Browser Talking Avatar Creator
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Create Expressive 3D Talking Avatars With Your Voice in Any Browser
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          {APP_CONFIG.APP_NAME} lets creators turn microphone voice, uploaded audio, or AI
          Text-to-Speech into lip-synced 3D talking avatar videos with 10 real outfits and 10
          scenic 3D worlds. Preview any model right away and subscribe (₹299/month or
          ₹2,999/year) to unlock full Studio tools and HD exports.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#EA3E2E]"
          >
            <Mic className="h-4 w-4" />
            Open Talking Avatar Studio
          </SpaLink>
          <SpaLink
            page="home"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            Browse All {CHARACTERS.length} 3D Characters
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
            {CHARACTERS.length} Built-In 3D Avatars
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Pick from 12 animated animals and 14 human &amp; cartoon characters—dress them in 10
            layered 3D outfits or pair any two models on one stage in 2-Model Duet mode.
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF4D3D] text-white">
            <Subtitles className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
            Lip Sync &amp; Optional Auto-Subtitles
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Audio drives 60fps formant lip movement automatically in Hindi, English, and other
            spoken languages, with optional AI-powered subtitle transcription and manual editing.
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:col-span-2 lg:col-span-1 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
            <Film className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
            Reels, Shorts &amp; YouTube Ready Export
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Export 9:16 vertical, 1:1 square, or 16:9 landscape MP4/WebM videos in 720p or 1080p
            directly on your device with custom photo backgrounds and viral overlays.
          </p>
        </article>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Start With a Ready-Made 3D Talking Avatar
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Select any character below to launch directly in the TALK3D browser studio.
            </p>
          </div>
          <SpaLink
            page="talking-animal-characters"
            onNavigate={onNavigate}
            className="text-xs font-bold text-[#FF4D3D] hover:underline"
          >
            View all 12 animal avatars →
          </SpaLink>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((char) => (
            <div
              key={char.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-[#0E1528]/70"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{char.name}</h3>
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200 dark:bg-[#131B31] dark:text-slate-300 dark:border-slate-800/80">
                    {char.emotionLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{char.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => onLaunchCharacterInStudio(char)}
                className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                Animate {char.name} in Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">How to Create a Talking Avatar Video</h2>
        <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">1. Choose Character &amp; Reaction</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Select from {CHARACTERS.length} procedural 3D characters and {REACTION_PRESETS.length}{' '}
              live reactions like Funny, Sad, Laughing, Crying, Angry, Love, or Shocked.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">2. Record or Upload Audio</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Speak into your microphone, type text for AI Text-to-Talking Avatar TTS, or upload an
              MP3, WAV, M4A, or WebM track for automatic 60fps lip synchronization.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">3. Customize Scene &amp; Export</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Pick a preset backdrop or upload your own photo, add captions and voice effects, and
              export your video straight to your device.
            </p>
          </li>
        </ol>
        <div className="mt-5 flex flex-wrap gap-3 text-xs font-semibold">
          <SpaLink page="guide" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            Read the Full How-to-Use Guide →
          </SpaLink>
          <SpaLink page="plans" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            View Creator Plans →
          </SpaLink>
          <SpaLink page="faq" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            Common Questions (FAQ) →
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="ai-talking-avatar" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   2. /3d-character-studio
   ========================================================= */
export const CharacterStudioSeoView: React.FC<SeoPageCommonProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="3D Character Studio" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          WebGL Browser Animation Workspace
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Browser 3D Character Studio for Solo Clips &amp; 2-Model Duet Videos
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Direct procedural 3D characters directly inside your web browser with full-body actions,
          live facial reactions, dynamic camera shots, 3D props, custom photo backgrounds, viral
          templates, and 2-model separate-dialogue recording.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Sparkles className="h-4 w-4" />
            Launch 3D Studio Now
          </SpaLink>
          <SpaLink
            page="guide"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            Step-by-Step Studio Guide
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex items-center gap-2.5">
            <Footprints className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {ACTION_PRESETS.length} Full-Body Character Actions
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Animate any character across standing, sitting on 3D Charpai/Palang/Chabutra, walking,
            running, dancing, waving, jumping, and 6 hand-tool work &amp; relax actions—or schedule
            timeline cues mid-clip.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {ACTION_PRESETS.map((act) => (
              <li
                key={act.id}
                className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-[#0E1528]"
              >
                <span className="font-bold text-slate-900 dark:text-white">{act.label}</span>
                <span className="ml-1 text-slate-500 dark:text-slate-400">· {act.hindiLabel}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Camera Framing, Props &amp; Scenes
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Control every visual detail of your 3D stage directly in the Studio sidebar:
          </p>
          <div className="mt-3 space-y-3 text-xs text-slate-700 dark:text-slate-200">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">Camera Shots ({CAMERA_SHOT_PRESETS.length})</h3>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                {CAMERA_SHOT_PRESETS.map((c) => c.label).join(', ')}
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">3D Props ({PROP_PRESETS.length - 1})</h3>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                {PROP_PRESETS.filter((p) => p.id !== 'none')
                  .map((p) => p.label)
                  .join(', ')}
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                Backgrounds ({BACKGROUND_PRESETS.length} Presets + Custom Image Upload)
              </h3>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Includes 10 scenic 3D worlds with grounded furniture (Village Chabutra, Farm, Home
                Interior, Charpai, Bedroom Palang, Tea Stall, Classroom, Temple, Jungle River,
                Market Street), studio backdrops, plus PNG/JPG/WEBP photo uploads.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-[#FF4D3D]" />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            2-Model Duet Mode &amp; {VIRAL_TEMPLATES.length} Ready Scene Templates
          </h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
          Pair any two of the {CHARACTERS.length} built-in 3D characters side by side. Record
          separate dialogue turns for Model 1 (Left) and Model 2 (Right) with distinct voice pitch
          effects, or apply one of {VIRAL_TEMPLATES.length} scene templates that work on any
          selected character:
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {VIRAL_TEMPLATES.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]/70"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tpl.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{tpl.tagline}</p>
            </article>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            Try 2-Model Duet in Studio <ArrowRight className="h-3.5 w-3.5" />
          </SpaLink>
          <SpaLink
            page="plans"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            Compare Preview &amp; Paid Subscription Plans
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="3d-character-studio" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   3. /talking-animal-characters
   ========================================================= */
export const TalkingAnimalCharactersView: React.FC<SeoPageCommonProps> = ({
  onNavigate,
  onLaunchCharacterInStudio,
}) => {
  const animals = CHARACTERS.filter((c) => c.speciesGroup === 'animal');

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="Talking Animal Characters" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          3D Animal Character Roster
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          {animals.length} 3D Talking Animal Characters Ready for Voice &amp; Duet Videos
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Choose from {animals.length} custom-built procedural 3D animals—each with articulated
          beaks or jaws, expressive eyes, 10 live reactions, {ACTION_PRESETS.length} full-body &amp;
          work actions, and 60fps audio-synced lip movement. Tap any animal to open it straight
          inside the TALK3D Studio.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Mic className="h-4 w-4" />
            Record With an Animal Character
          </SpaLink>
          <SpaLink
            page="home"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            View All {CHARACTERS.length} Models (Animals + Humans)
          </SpaLink>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          All {animals.length} Built-In 3D Talking Animals
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {animals.map((animal) => (
            <article
              key={animal.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                      style={{ backgroundColor: animal.accentColor }}
                      aria-hidden="true"
                    >
                      {animal.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{animal.name}</h3>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {animal.emotionLabel}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{animal.description}</p>
              </div>

              <button
                type="button"
                onClick={() => onLaunchCharacterInStudio(animal)}
                className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                Open {animal.name} in Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Mix Animals With Voice Effects &amp; 2-Model Comedy Duets
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
          Pair any two animals—or an animal with a human character—inside the Studio&rsquo;s 2-Model
          Duet workspace. Assign distinct voice effects ({VOICE_EFFECT_PRESETS.map((v) => v.label).join(', ')})
          to separate Left and Right dialogues so a single creator can voice both characters.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold">
          <SpaLink page="ai-lip-sync" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            How 60fps Lip Sync Works →
          </SpaLink>
          <SpaLink page="guide" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            2-Model Duet Step-by-Step Guide →
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="talking-animal-characters" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   4. /ai-lip-sync
   ========================================================= */
export const AiLipSyncSeoView: React.FC<SeoPageCommonProps> = ({ onNavigate }) => {
  const [externalMouthSelect, setExternalMouthSelect] = React.useState<{
    id: DemoMouthShapeId;
    tick: number;
  } | null>(null);
  const [pipelineStep, setPipelineStep] = React.useState(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setPipelineStep((prev) => (prev + 1) % 5);
    }, 2400);
    return () => window.clearInterval(id);
  }, []);

  const audioFormats = [
    { name: 'MP3', desc: 'Compact voiceovers, dialogues, and songs exported from phone or desktop recorders.' },
    { name: 'WAV', desc: 'Uncompressed high-clarity audio for crisp formant detection and timing.' },
    { name: 'M4A / AAC', desc: 'Default iPhone Voice Memos and modern Android recorder format.' },
    { name: 'WebM / OGG', desc: 'Browser-recorded voice tracks and lightweight web audio clips.' },
    { name: 'Live Microphone', desc: 'Record straight inside your browser in TALK3D Studio with permission.' },
    { name: 'AI Text-to-Speech', desc: 'Generate Hindi, Hinglish, or English dialogue voices inside Studio & Story Mode.' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="AI Lip Sync" onNavigate={onNavigate} />

      {/* HERO */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          60fps Browser Audio-to-Viseme Engine
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Real-Time 3D Lip Sync Online – Make Your Avatar Talk
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Explore how {APP_CONFIG.APP_NAME} animates 3D jaw, lip, eyebrow, and facial motion with
          smooth transitions directly in your browser. Try the interactive 3D preview below—no
          login needed—or launch TALK3D Studio to drive real voice recordings, uploaded audio, or
          AI Text-to-Speech.
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Volume2 className="h-4 w-4" />
            Try Real Lip Sync
          </SpaLink>
          <SpaLink
            page="plans"
            onNavigate={onNavigate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            View Subscription Plans
          </SpaLink>
        </div>
      </section>

      {/* SECTION: INTERACTIVE 3D DEMO */}
      <section id="interactive-demo" className="mt-8">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
          Try Our Interactive 3D Lip Sync Demo
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Play the automatic silent talking sequence, switch between 6 facial expressions, click
          any of the 8 mouth shapes, or test an optional on-device audio-reactive preview.
        </p>
        <AiLipSyncDemoSection externalMouthSelect={externalMouthSelect} />
      </section>

      {/* SECTION: ANIMATED 5-STEP WORKFLOW */}
      <section className="mt-10 rounded-3xl border border-indigo-900/40 bg-gradient-to-br from-[#080C1E] via-[#0F1738] to-[#1D123D] p-5 text-white sm:p-7">
        <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
          How Audio-to-3D Lip Sync Works
        </h2>
        <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-300 sm:text-sm">
          In production inside TALK3D Studio, your audio clip stays in your browser while Web Audio
          API runs a 1024-point FFT analysis to turn volume and frequency bands into smoothed 3D
          mouth animations at 60fps.
        </p>
        <LipSyncPipelineTimeline
          activeStep={pipelineStep}
          onSelectStep={setPipelineStep}
        />
      </section>

      {/* SECTION: 8 TECHNICAL VISEMES */}
      <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
          Explore Different 3D Mouth Shapes
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
          Instead of simple on/off jaw flapping, TALK3D&rsquo;s production lip-sync engine computes
          smoothed weights across 8 speech visemes for every frame. Click any shape mapped to the
          preview to jump the 3D avatar directly to it:
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LIP_SYNC_PRODUCTION_VISEMES.map((v) => {
            const clickable = Boolean(v.demoShape);
            return (
              <button
                key={v.code}
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (v.demoShape) {
                    setExternalMouthSelect({ id: v.demoShape, tick: Date.now() });
                  }
                }}
                className={`flex flex-col rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-left transition-colors dark:border-slate-800/80 dark:bg-[#0E1528]/80 ${
                  clickable ? 'hover:border-[#FF4D3D] hover:bg-white cursor-pointer dark:hover:bg-[#18223D]' : 'cursor-default'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono-tabular text-sm font-extrabold text-[#FF4D3D]">
                    {v.code}
                  </span>
                  {clickable && (
                    <span className="text-[10px] font-semibold text-indigo-600">Preview →</span>
                  )}
                </div>
                <h3 className="mt-1 text-xs font-bold text-slate-900 dark:text-white">{v.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{v.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION: CONNECT DEMO TO REAL TALK3D PRODUCT */}
      <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
          Create Talking 3D Avatar Videos with TALK3D
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          The interactive demo above is an educational preview showcasing facial motion and mouth
          shapes. Real talking-avatar video production—combining 32 3D characters, 10 real outfits,
          10 scenic 3D worlds, Story Mode vehicles, voice pitch effects, timed subtitles, and HD
          MP4 export—runs inside TALK3D Studio using standard account and subscription checks.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Mic className="h-4 w-4 shrink-0" />
            Try Real Lip Sync
          </SpaLink>
          <SpaLink
            page="home"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            <Users className="h-4 w-4 shrink-0" />
            Create Your Talking Avatar
          </SpaLink>
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-white dark:hover:bg-[#18223D]"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
            Open TALK3D Studio
          </SpaLink>
          <SpaLink
            page="plans"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-white dark:hover:bg-[#18223D]"
          >
            <ArrowRight className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
            View Subscription Plans
          </SpaLink>
        </div>

        <ul className="mt-5 grid grid-cols-1 gap-2 text-xs text-slate-700 sm:grid-cols-3 sm:text-sm dark:text-slate-200">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Language-agnostic acoustic analysis works across Hindi, Hinglish, English, and more.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Apply {VOICE_EFFECT_PRESETS.map((v) => v.label).join(', ')} effects with automatic re-sync.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Separate Left &amp; Right timelines in 2-Model Duet mode keep the right avatar talking.</span>
          </li>
        </ul>
      </section>

      {/* SECTION: SUPPORTED AUDIO FORMATS */}
      <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2">
          <Upload className="h-5 w-5 text-[#FF4D3D]" />
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            Supported Audio Formats
          </h2>
        </div>
        <p className="mt-1.5 text-xs text-slate-600 sm:text-sm dark:text-slate-300">
          Audio decoding and lip-sync analysis run locally inside your browser—choose the input
          method that fits your workflow:
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {audioFormats.map((fmt) => (
            <article key={fmt.name} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{fmt.name}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{fmt.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* SECTION: FAQ */}
      <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
          Frequently Asked Questions
        </h2>
        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {AI_LIP_SYNC_FAQS.map((item) => (
            <details key={item.q} className="group py-3.5 first:pt-0 last:pb-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-slate-900 dark:text-white">
                <span>{item.q}</span>
                <span className="shrink-0 text-lg font-medium text-[#FF4D3D] transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-2 pr-6 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                {item.a}
              </p>
            </details>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs font-bold dark:border-slate-800">
          <SpaLink page="faq" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            General TALK3D FAQ →
          </SpaLink>
          <SpaLink page="image-to-3d" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            Image-to-3D Auto-Rigging →
          </SpaLink>
          <SpaLink page="contact" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            Contact Support →
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="ai-lip-sync" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   5. /text-to-talking-avatar
   ========================================================= */
export const TextToTalkingAvatarView: React.FC<SeoPageCommonProps> = ({
  onNavigate,
  onLaunchCharacterInStudio,
}) => {
  const starCast = CHARACTERS.filter((c) =>
    ['aarav', 'siya', 'bablu', 'dadaji', 'rudra', 'raja-rooster'].includes(c.id)
  );
  const castToShow = starCast.length >= 3 ? starCast : CHARACTERS.slice(0, 6);

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="Text to Talking Avatar" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          Hindi, Hinglish &amp; English AI Voiceover
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Text to Talking 3D Avatar With Hindi &amp; English AI Voices
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Skip studio microphones and complicated timeline editors. Type any dialogue in Hindi,
          Hinglish, or English, select a voice style, and {APP_CONFIG.APP_NAME} generates synced
          speech and 60fps 3D lip animation across {CHARACTERS.length} cartoon, animal, and human
          avatars inside your browser.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white transition-colors hover:bg-[#EA3E2E]"
          >
            <MessageSquareText className="h-4 w-4" />
            Generate AI Voice in Studio
          </SpaLink>
          <SpaLink
            page="story"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            <Film className="h-4 w-4" />
            Try Multi-Scene Story Mode
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          3-Step Text-to-Talking-Avatar Workflow
        </h2>
        <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">1. Write Your Dialogue</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Type comedy lines, village moral stories, explainer hooks, or festival wishes in
              Hindi (Devanagari), Hinglish, or English directly inside Studio or Story Mode.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">2. Pick Voice &amp; Reaction</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Choose an AI voice persona, layer pitch effects (Cartoon, Cute Kid, Deep Bass,
              Chipmunk), and pair it with live expressions like Laughing, Shocked, Angry, or Sad.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">3. Sync &amp; Export HD Video</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {APP_CONFIG.APP_NAME} maps speech formants to 8 real-time 3D visemes at 60fps. Add
              subtitles, choose 9:16 Reels or 16:9 YouTube framing, and export HD MP4 video.
            </p>
          </li>
        </ol>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Built for Indian Storytellers &amp; Shorts Creators
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Unlike corporate presenter tools built around office suits and slide decks, TALK3D
            gives you culturally familiar characters (Aarav, Siya, Bablu, Dadaji, Rudra), talking
            animals, village Chabutra and Farm sets, Charpai, Palang, and drivable vehicles.
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Flexible Voice Input: AI TTS, Mic, or MP3
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Mix generated AI dialogue with your own microphone recordings or uploaded MP3/WAV/M4A
            audio inside the same project—ideal for 2-character comedy duets where each speaker
            needs a distinct tone.
          </p>
        </article>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Pick a 3D Character for Your Script
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {castToShow.map((char) => (
            <div
              key={char.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-[#0E1528]/70"
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{char.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{char.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => onLaunchCharacterInStudio(char)}
                className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                Script {char.name} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-4 text-xs font-bold">
          <SpaLink page="ai-talking-avatar" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            Explore AI Talking Avatars →
          </SpaLink>
          <SpaLink page="plans" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            See Subscription Plans (₹299/mo) →
          </SpaLink>
          <SpaLink page="faq" onNavigate={onNavigate} className="text-slate-700 hover:underline dark:text-slate-200">
            Hindi &amp; English TTS FAQ →
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="text-to-talking-avatar" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   6. /comparisons
   ========================================================= */
interface CompetitorRow {
  name: string;
  primaryFocus: string;
  pricingNote: string;
  hindiScenes: string;
  storyVehicles: string;
  lipSyncMode: string;
  bestFor: string;
}

const COMPARISON_ROWS: CompetitorRow[] = [
  {
    name: 'TALK3D (talk3d.online)',
    primaryFocus: '3D cartoon & animal talking avatar stories',
    pricingNote: '₹299/mo or ₹2,999/yr INR (live preview available)',
    hindiScenes: 'Yes — Indian cartoon cast, village Chabutra, Farm, Charpai & Palang',
    storyVehicles: 'Yes — Drag & drop bike, car, tractor, auto & furniture',
    lipSyncMode: '60fps Web Audio formant visemes in browser',
    bestFor: 'Indian creators, Reels/Shorts comedy skits & 3D stories',
  },
  {
    name: 'HeyGen',
    primaryFocus: 'Photorealistic AI presenter & video translation',
    pricingNote: 'Free tier; paid plans billed in USD (see heygen.com)',
    hindiScenes: 'Corporate studio presenters; multilingual dubbing',
    storyVehicles: 'No drivable 3D village/vehicle story stage',
    lipSyncMode: 'Cloud video generation',
    bestFor: 'Corporate training, marketing & translated spokespersons',
  },
  {
    name: 'Synthesia',
    primaryFocus: 'Enterprise AI avatar training videos',
    pricingNote: 'Free trial/tier; paid plans billed in USD (see synthesia.io)',
    hindiScenes: 'Office presenters; supports Hindi TTS voices',
    storyVehicles: 'No 3D cartoon characters or vehicles',
    lipSyncMode: 'Cloud video rendering',
    bestFor: 'Enterprise L&D, internal comms & slide presentations',
  },
  {
    name: 'D-ID',
    primaryFocus: 'Photo-to-talking-head & real-time agents',
    pricingNote: 'Trial available; credit plans in USD (see d-id.com)',
    hindiScenes: 'Single talking portrait/head focus',
    storyVehicles: 'No multi-character 3D scenes or vehicles',
    lipSyncMode: 'Cloud neural animation',
    bestFor: 'Talking portrait demos & interactive web agents',
  },
  {
    name: 'Vidnoz AI',
    primaryFocus: 'AI avatar templates & talking photo tools',
    pricingNote: 'Free tier with limits; paid tiers in USD (see vidnoz.com)',
    hindiScenes: 'Template-based presenters & photo talkers',
    storyVehicles: 'No interactive 3D world or vehicle fitting',
    lipSyncMode: 'Cloud template rendering',
    bestFor: 'Quick template marketing & explainer clips',
  },
  {
    name: 'Mango AI',
    primaryFocus: 'Talking photos, pets & cartoon avatar clips',
    pricingNote: 'Free trial; paid plans in USD (see mangoanimate.com)',
    hindiScenes: 'General talking photo/pet templates',
    storyVehicles: 'No drivable 3D tractor/bike/car scenes',
    lipSyncMode: 'Cloud rendering',
    bestFor: 'Simple talking photo or pet greeting clips',
  },
  {
    name: 'Krikey AI',
    primaryFocus: '3D character animation & text-to-motion',
    pricingNote: 'Free tier; paid plans in USD (see krikey.ai)',
    hindiScenes: 'General stylized 3D avatars & custom backgrounds',
    storyVehicles: 'No built-in Indian village furniture/vehicle story kit',
    lipSyncMode: '3D motion & lip-sync export',
    bestFor: 'General 3D character dance & motion clips',
  },
  {
    name: 'Adobe Express (Animate from Audio)',
    primaryFocus: '2D cartoon audio animation (free starter)',
    pricingNote: 'Free Animate from Audio tool; broader suite paid',
    hindiScenes: '2D cartoon characters; static backgrounds',
    storyVehicles: 'No 3D rigging, multi-scene stories or vehicles',
    lipSyncMode: 'Automated 2D audio mouth animation',
    bestFor: 'Quick 2D voiceover clips with zero setup',
  },
];

export const ComparisonsView: React.FC<SeoPageCommonProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="Comparisons" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          Honest Tool Comparison
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          TALK3D vs Talking Avatar &amp; Cartoon Video Makers
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Different avatar platforms serve very different workflows. Use this factual side-by-side
          comparison to choose the right tool—whether you need a corporate spokesperson video or an
          interactive 3D cartoon story studio built for Hindi and global short-form creators.
        </p>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2">
          <Scale className="h-5 w-5 text-[#FF4D3D]" />
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Side-by-Side Feature &amp; Use-Case Comparison
          </h2>
        </div>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Competitor pricing and feature tiers change frequently—check each vendor&rsquo;s official
          website for current plans.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white">
                <th className="px-3 py-3 font-extrabold">Platform</th>
                <th className="px-3 py-3 font-extrabold">Primary Focus</th>
                <th className="px-3 py-3 font-extrabold">Pricing Model</th>
                <th className="px-3 py-3 font-extrabold">Indian / Village 3D Scenes</th>
                <th className="px-3 py-3 font-extrabold">Story Mode Vehicles</th>
                <th className="px-3 py-3 font-extrabold">Best For</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {COMPARISON_ROWS.map((row, idx) => (
                <tr
                  key={row.name}
                  className={idx === 0 ? 'bg-[#FF4D3D]/[0.04]' : 'hover:bg-slate-50/70'}
                >
                  <td className="px-3 py-3 font-extrabold text-slate-900 dark:text-white">{row.name}</td>
                  <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{row.primaryFocus}</td>
                  <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{row.pricingNote}</td>
                  <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{row.hindiScenes}</td>
                  <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{row.storyVehicles}</td>
                  <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{row.bestFor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">When to Choose TALK3D</h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <span>You create Hindi, Hinglish, or global 3D cartoon comedy skits, talking animal Reels, or moral stories.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <span>You want drivable bikes, cars, tractors, auto-rickshaws, village Chabutra, Charpai, and Palang scenes directly in your browser.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <span>You prefer simple INR pricing (₹299/month or ₹2,999/year) with instant 60fps browser lip sync.</span>
            </li>
          </ul>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">When Another Tool Fits Better</h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>Choose <strong>HeyGen</strong> or <strong>Synthesia</strong> if you need photorealistic corporate presenters for enterprise training slides.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>Choose <strong>D-ID</strong> if your main use case is a live photorealistic portrait chatbot embedded on a website.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>Choose <strong>Adobe Express</strong> if you only want a quick free 2D character reacting to a single short voice clip.</span>
            </li>
          </ul>
        </article>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:flex sm:items-center sm:justify-between sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Ready to test TALK3D in your browser?
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Preview all {CHARACTERS.length} 3D characters live, then unlock Studio, Story Mode, and
            HD export with a Creator Subscription.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
          <SpaLink
            page="story"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white hover:bg-[#EA3E2E]"
          >
            Open Story Mode <ArrowRight className="h-3.5 w-3.5" />
          </SpaLink>
          <SpaLink
            page="plans"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            View Plans
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="comparisons" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   7. REAL 404 NOT FOUND PAGE
   ========================================================= */
export const NotFoundView: React.FC<{
  missingPath: string;
  onNavigate: (page: AppPage) => void;
}> = ({ missingPath, onNavigate }) => {
  return (
    <div className="mx-auto w-full max-w-3xl overflow-x-clip px-4 pt-12 pb-24 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-10 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="font-mono-tabular text-xs font-extrabold tracking-widest text-[#FF4D3D] uppercase">
          HTTP 404
        </p>
        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          Page Not Found
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          The URL{' '}
          <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono-tabular text-xs text-slate-800 dark:bg-[#18223D] dark:text-slate-100">
            {missingPath || '/404'}
          </code>{' '}
          does not exist on {APP_CONFIG.APP_NAME}. Choose a valid destination below.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <SpaLink
            page="home"
            onNavigate={onNavigate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            <Home className="h-4 w-4" />
            Go to Homepage
          </SpaLink>
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Mic className="h-4 w-4" />
            Open Voice Studio
          </SpaLink>
        </div>

        <div className="mt-8 border-t border-slate-100 pt-6 dark:border-slate-800">
          <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Popular Pages on {APP_CONFIG.APP_NAME}
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <SpaLink page="ai-talking-avatar" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              AI Talking Avatar
            </SpaLink>
            <SpaLink page="text-to-talking-avatar" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              Text to Talking Avatar
            </SpaLink>
            <SpaLink page="story" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              Story Mode
            </SpaLink>
            <SpaLink page="motion-mimic" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              Video to 3D Motion
            </SpaLink>
            <SpaLink page="3d-character-studio" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              3D Character Studio
            </SpaLink>
            <SpaLink page="talking-animal-characters" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              Talking Animal Characters
            </SpaLink>
            <SpaLink page="ai-lip-sync" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              AI Lip Sync
            </SpaLink>
            <SpaLink page="comparisons" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              Comparisons
            </SpaLink>
            <SpaLink page="guide" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              How to Use
            </SpaLink>
            <SpaLink page="faq" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              FAQ
            </SpaLink>
          </div>
        </div>
      </section>
    </div>
  );
};
