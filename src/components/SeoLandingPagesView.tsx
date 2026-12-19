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
  <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-slate-500">
    <SpaLink page="home" onNavigate={onNavigate} className="font-medium hover:text-slate-900 hover:underline">
      Home
    </SpaLink>
    <span aria-hidden="true">/</span>
    <span className="font-semibold text-slate-900">{currentLabel}</span>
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
  ];
  const links = allLinks.filter((item) => item.page !== current);

  return (
    <section className="mt-10 border-t border-slate-200 pt-8">
      <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
        Explore More {APP_CONFIG.APP_NAME} Features
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {links.map((item) => (
          <SpaLink
            key={item.page}
            page={item.page}
            onNavigate={onNavigate}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-400"
          >
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#FF4D3D]">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          Browser Talking Avatar Creator
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          Create Expressive 3D Talking Avatars With Your Voice in Any Browser
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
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
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Browse All {CHARACTERS.length} 3D Characters
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900">
            {CHARACTERS.length} Built-In 3D Avatars
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Pick from 12 animated animals and 14 human &amp; cartoon characters—dress them in 10
            layered 3D outfits or pair any two models on one stage in 2-Model Duet mode.
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF4D3D] text-white">
            <Subtitles className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900">
            Lip Sync &amp; Optional Auto-Subtitles
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Audio drives 60fps formant lip movement automatically in Hindi, English, and other
            spoken languages, with optional AI-powered subtitle transcription and manual editing.
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:col-span-2 lg:col-span-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Film className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-slate-900">
            Reels, Shorts &amp; YouTube Ready Export
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Export 9:16 vertical, 1:1 square, or 16:9 landscape MP4/WebM videos in 720p or 1080p
            directly on your device with custom photo backgrounds and viral overlays.
          </p>
        </article>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Start With a Ready-Made 3D Talking Avatar
            </h2>
            <p className="mt-1 text-xs text-slate-600">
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
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900">{char.name}</h3>
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                    {char.emotionLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{char.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => onLaunchCharacterInStudio(char)}
                className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
              >
                Animate {char.name} in Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-extrabold text-slate-900">How to Create a Talking Avatar Video</h2>
        <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="text-sm font-bold text-slate-900">1. Choose Character &amp; Reaction</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Select from {CHARACTERS.length} procedural 3D characters and {REACTION_PRESETS.length}{' '}
              live reactions like Funny, Sad, Laughing, Crying, Angry, Love, or Shocked.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="text-sm font-bold text-slate-900">2. Record or Upload Audio</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Speak into your microphone, type text for AI Text-to-Talking Avatar TTS, or upload an
              MP3, WAV, M4A, or WebM track for automatic 60fps lip synchronization.
            </p>
          </li>
          <li className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="text-sm font-bold text-slate-900">3. Customize Scene &amp; Export</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Pick a preset backdrop or upload your own photo, add captions and voice effects, and
              export your video straight to your device.
            </p>
          </li>
        </ol>
        <div className="mt-5 flex flex-wrap gap-3 text-xs font-semibold">
          <SpaLink page="guide" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            Read the Full How-to-Use Guide →
          </SpaLink>
          <SpaLink page="plans" onNavigate={onNavigate} className="text-slate-700 hover:underline">
            View Creator Plans →
          </SpaLink>
          <SpaLink page="faq" onNavigate={onNavigate} className="text-slate-700 hover:underline">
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          WebGL Browser Animation Workspace
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          Browser 3D Character Studio for Solo Clips &amp; 2-Model Duet Videos
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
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
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Step-by-Step Studio Guide
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2.5">
            <Footprints className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold text-slate-900">
              {ACTION_PRESETS.length} Full-Body Character Actions
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Animate any character across standing, sitting on 3D Charpai/Palang/Chabutra, walking,
            running, dancing, waving, jumping, and 6 hand-tool work &amp; relax actions—or schedule
            timeline cues mid-clip.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {ACTION_PRESETS.map((act) => (
              <li
                key={act.id}
                className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2"
              >
                <span className="font-bold text-slate-900">{act.label}</span>
                <span className="ml-1 text-slate-500">· {act.hindiLabel}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold text-slate-900">
              Camera Framing, Props &amp; Scenes
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Control every visual detail of your 3D stage directly in the Studio sidebar:
          </p>
          <div className="mt-3 space-y-3 text-xs text-slate-700">
            <div>
              <h3 className="font-bold text-slate-900">Camera Shots ({CAMERA_SHOT_PRESETS.length})</h3>
              <p className="mt-0.5 text-slate-600">
                {CAMERA_SHOT_PRESETS.map((c) => c.label).join(', ')}
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">3D Props ({PROP_PRESETS.length - 1})</h3>
              <p className="mt-0.5 text-slate-600">
                {PROP_PRESETS.filter((p) => p.id !== 'none')
                  .map((p) => p.label)
                  .join(', ')}
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">
                Backgrounds ({BACKGROUND_PRESETS.length} Presets + Custom Image Upload)
              </h3>
              <p className="mt-0.5 text-slate-600">
                Includes 10 scenic 3D worlds with grounded furniture (Village Chabutra, Farm, Home
                Interior, Charpai, Bedroom Palang, Tea Stall, Classroom, Temple, Jungle River,
                Market Street), studio backdrops, plus PNG/JPG/WEBP photo uploads.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-[#FF4D3D]" />
          <h2 className="text-lg font-extrabold text-slate-900">
            2-Model Duet Mode &amp; {VIRAL_TEMPLATES.length} Ready Scene Templates
          </h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
          Pair any two of the {CHARACTERS.length} built-in 3D characters side by side. Record
          separate dialogue turns for Model 1 (Left) and Model 2 (Right) with distinct voice pitch
          effects, or apply one of {VIRAL_TEMPLATES.length} scene templates that work on any
          selected character:
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {VIRAL_TEMPLATES.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <h3 className="text-sm font-bold text-slate-900">{tpl.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{tpl.tagline}</p>
            </article>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            Try 2-Model Duet in Studio <ArrowRight className="h-3.5 w-3.5" />
          </SpaLink>
          <SpaLink
            page="plans"
            onNavigate={onNavigate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          3D Animal Character Roster
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          {animals.length} 3D Talking Animal Characters Ready for Voice &amp; Duet Videos
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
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
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            View All {CHARACTERS.length} Models (Animals + Humans)
          </SpaLink>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold text-slate-900">
          All {animals.length} Built-In 3D Talking Animals
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {animals.map((animal) => (
            <article
              key={animal.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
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
                      <h3 className="text-sm font-extrabold text-slate-900">{animal.name}</h3>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {animal.emotionLabel}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{animal.description}</p>
              </div>

              <button
                type="button"
                onClick={() => onLaunchCharacterInStudio(animal)}
                className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-800"
              >
                Open {animal.name} in Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-extrabold text-slate-900">
          Mix Animals With Voice Effects &amp; 2-Model Comedy Duets
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
          Pair any two animals—or an animal with a human character—inside the Studio&rsquo;s 2-Model
          Duet workspace. Assign distinct voice effects ({VOICE_EFFECT_PRESETS.map((v) => v.label).join(', ')})
          to separate Left and Right dialogues so a single creator can voice both characters.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold">
          <SpaLink page="ai-lip-sync" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            How 60fps Lip Sync Works →
          </SpaLink>
          <SpaLink page="guide" onNavigate={onNavigate} className="text-slate-700 hover:underline">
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
  const visemes: Array<{ code: string; desc: string }> = [
    { code: 'rest', desc: 'Closed relaxed mouth during silence or pauses' },
    { code: 'AA', desc: 'Wide open vowel articulation for strong open syllables' },
    { code: 'EE', desc: 'Wide horizontal smile shape for high front vowels' },
    { code: 'IH', desc: 'Medium open articulation for short vowels' },
    { code: 'OH', desc: 'Rounded open jaw for mid-back vowel sounds' },
    { code: 'OU', desc: 'Tight rounded lip protrusion for O/U sounds' },
    { code: 'FV', desc: 'Upper-teeth-to-lip contact for F and V fricatives' },
    { code: 'MBP', desc: 'Full lip press for bilabial M, B, and P consonants' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <BreadcrumbBar currentLabel="AI Lip Sync" onNavigate={onNavigate} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
          60fps Browser Audio-to-Viseme Engine
        </p>
        <h1
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          Real-Time 60fps Audio-to-3D Lip Sync for Hindi, English &amp; Any Voice
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
          {APP_CONFIG.APP_NAME} analyzes voice energy and spectral formants directly inside your
          browser via the Web Audio API to drive smooth 3D jaw, lip, and beak animation at 60 frames
          per second—supporting live microphone capture, uploaded MP3/WAV/M4A/WebM audio, and
          optional timed subtitles.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <SpaLink
            page="studio"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Volume2 className="h-4 w-4" />
            Test Lip Sync in Studio
          </SpaLink>
          <SpaLink
            page="ai-talking-avatar"
            onNavigate={onNavigate}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Explore Talking Avatars
          </SpaLink>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-extrabold text-slate-900">
          8 Real-Time 3D Viseme Shapes Driven by Your Audio
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
          Instead of simple on/off jaw flapping, TALK3D computes smoothed weights across 8 speech
          visemes for every frame of your voice recording:
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visemes.map((v) => (
            <div key={v.code} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <h3 className="font-mono-tabular text-sm font-extrabold text-[#FF4D3D]">{v.code}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{v.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-slate-900">
            <Upload className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold">Microphone &amp; Audio File Upload</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Record directly in the browser or import pre-recorded MP3, WAV, M4A, or WebM voice
            clips. Audio decoding and lip-sync timeline analysis run locally on your device.
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-slate-900">
            <Wand2 className="h-5 w-5 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold">Voice Pitch FX + Re-Synced Lip Movement</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Apply {VOICE_EFFECT_PRESETS.map((v) => v.label).join(', ')} voice effects and TALK3D
            automatically recomputes the viseme timeline so lip movement stays aligned with the
            processed audio speed.
          </p>
        </article>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-base font-extrabold text-slate-900">Supported Lip-Sync Workflow</h2>
        <ul className="mt-3 space-y-2 text-xs text-slate-700 sm:text-sm">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Language-agnostic acoustic analysis works across Hindi, Hinglish, English, and regional languages.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Separate Left &amp; Right speaker timeline tracking in 2-Model Duet mode ensures only the active character moves their lips.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
            <span>Optional server-assisted auto-transcription generates editable timed subtitles in Hindi or English.</span>
          </li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-3 text-xs font-bold">
          <SpaLink page="faq" onNavigate={onNavigate} className="text-[#FF4D3D] hover:underline">
            Lip-Sync &amp; Mic Troubleshooting FAQ →
          </SpaLink>
          <SpaLink page="contact" onNavigate={onNavigate} className="text-slate-700 hover:underline">
            Contact Support →
          </SpaLink>
        </div>
      </section>

      <RelatedPagesStrip current="ai-lip-sync" onNavigate={onNavigate} />
    </div>
  );
};

/* =========================================================
   5. REAL 404 NOT FOUND PAGE
   ========================================================= */
export const NotFoundView: React.FC<{
  missingPath: string;
  onNavigate: (page: AppPage) => void;
}> = ({ missingPath, onNavigate }) => {
  return (
    <div className="mx-auto w-full max-w-3xl overflow-x-clip px-4 pt-12 pb-24 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-10">
        <p className="font-mono-tabular text-xs font-extrabold tracking-widest text-[#FF4D3D] uppercase">
          HTTP 404
        </p>
        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Page Not Found
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
          The URL{' '}
          <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono-tabular text-xs text-slate-800">
            {missingPath || '/404'}
          </code>{' '}
          does not exist on {APP_CONFIG.APP_NAME}. Choose a valid destination below.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <SpaLink
            page="home"
            onNavigate={onNavigate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800"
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

        <div className="mt-8 border-t border-slate-100 pt-6">
          <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Popular Pages on {APP_CONFIG.APP_NAME}
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-700">
            <SpaLink page="ai-talking-avatar" onNavigate={onNavigate} className="hover:text-[#FF4D3D] hover:underline">
              AI Talking Avatar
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
