import React from 'react';
import {
  Mic,
  Users,
  Footprints,
  Image as ImageIcon,
  Film,
  Flame,
  Sparkles,
  Volume2,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Mail,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface HowToUseViewProps {
  onOpenStudio: () => void;
  onBrowseCharacters: () => void;
  onOpenFaq: () => void;
  onOpenContact: () => void;
}

const GUIDE_STEPS = [
  {
    num: '01',
    icon: Sparkles,
    title: 'अपना 3D मॉडल और असली 3D कपड़े चुनें · Character & Real 3D Outfits',
    summary:
      '26 तैयार 3D मॉडल्स (12 जानवर जैसे मुर्गा, मुर्गी, बकरी, तोता, चूहा, बिल्ली, गाय + 14 इंसान व कार्टून) और 10 असली लेयर्ड 3D कपड़े चुनें।',
    points: [
      'Characters पेज या Studio से मॉडल चुनें—10 लाइव रिएक्शन (Funny, Sad, Laughing, Crying, Angry, Love आदि) तुरंत प्रीव्यू करें।',
      'सब्सक्रिप्शन से Look टैब में 10 असली 3D कपड़े (Kurta-Pajama, Saree, Lehenga, Sherwani, Denim Hoodie, Suit, Police, Doctor, Sports, Farmer Dhoti) पहनाएं।',
      'सर्च बॉक्स में हिंदी या इंग्लिश में नाम लिखकर (जैसे "मुर्गा", "बिल्ली", "Aarav", "Siya") तुरंत मॉडल ढूँढें।',
    ],
  },
  {
    num: '02',
    icon: Users,
    title: '2-मॉडल Duet और AI Text-to-Speech वॉयस · Duet & AI Voice',
    summary:
      'किसी भी दो मॉडल्स को जोड़ें, अपनी आवाज़ रिकॉर्ड करें या Subscriber AI Text-to-Talking Avatar से हिंदी/इंग्लिश में बुलवाएं।',
    points: [
      'Studio में "+ Choose 2nd Model · दूसरा मॉडल चुनें" दबाकर 2-मॉडल कॉमेडी या बहस बनाएं।',
      'Voice में अपनी आवाज़ रिकॉर्ड करें, MP3/WAV अपलोड करें, या Active Subscription में Text to Talking 3D Avatar से सीधे लिखकर बुलवाएं (0 अतिरिक्त क्रेडिट)।',
      'हर डायलॉग पर Voice FX (Normal / Cute / Cartoon / Deep / Chipmunk) चुनें—सही मॉडल के होंठ हिलते हैं और दूसरा रिएक्ट करता है!',
    ],
  },
  {
    num: '03',
    icon: Footprints,
    title: 'गाँव-घर के 3D सीन, चारपाई/पलंग, औजार व एक्शन · 3D Scenes, Tools & Work',
    summary:
      'चबूतरा, खेत, चारपाई, पलंग, चाय की दुकान जैसे 10 रियल 3D बैकग्राउंड में मॉडल को बैठाएं, लेटाएं और हाथ में औजार पकड़ाएं।',
    points: [
      'Scene टैब में गाँव का चबूतरा, खेत, घर का कमरा, चारपाई, बेडरूम पलंग, क्लासरूम, मंदिर और जंगल नदी जैसे 10 3D सीन चुनें (3D फर्नीचर के साथ)।',
      '14 बॉडी एक्शन में Stand, Sit, Sit & Rise, Walk, Run, Dance, Wave, Jump के साथ Dig (खुदाई), Chop (कटाई), Sweep (झाड़ू), Cook (खाना), Bat Swing व Lie/Relax (चारपाई पर लेटना) चुनें।',
      'हाथ में फावड़ा, हँसिया, कुल्हाड़ी, हथौड़ा, झाड़ू, करछुल, क्रिकेट बैट, लाठी, डॉक्टर बैग, पाना, न्यूज़ माइक या चाय कप पकड़ाएं।',
    ],
  },
  {
    num: '04',
    icon: Flame,
    title: '1-Tap वायरल टेम्पलेट्स और Meme SFX · Viral Modes & Sound Effects',
    summary:
      'इंस्टाग्राम रील्स, यूट्यूब शॉर्ट्स और व्हाट्सएप स्टेटस के लिए तुरंत वायरल लुक पाएं।',
    points: [
      'Breaking News (ताज़ा ख़बर LIVE टिकर + माइक), 2-मॉडल कॉमेडी फाइट, Thug Life Swag, Chai Pe Shayari और Viral Sad Status 1 क्लिक में लगाएं।',
      'Audio टैब में Meme SFX (हंसी, Vine Boom, Sad Violin, Drum Roll, Airhorn) जोड़ें और Director टैब से ऑटो कहानी टाइमलाइन बनाएं।',
    ],
  },
  {
    num: '05',
    icon: ImageIcon,
    title: 'अपना खुद का बैकग्राउंड, Photo → 3D और कैप्शन · Photo-to-3D & Captions',
    summary:
      'अपनी फोटो से चलता-बोलता 3D अवतार बनाएं, कस्टम बैकग्राउंड जोड़ें और हिंदी/इंग्लिश कैप्शन लगाएं।',
    points: [
      'Image → 3D टूल (Subscription) में किसी भी इंसान, कार्टून या जानवर की फोटो से Full-Body एनिमेटेड 3D मॉडल बनाएं।',
      'Captions टैब में "Auto-Generate Subtitles" से Bouncing Karaoke सबटाइटल सीधे वीडियो में जोड़ें।',
    ],
  },
  {
    num: '06',
    icon: Film,
    title: 'Subscription प्लान से HD वीडियो एक्सपोर्ट व शेयर करें · Subscribe & Export HD',
    summary:
      'Monthly (₹299/30 दिन) या Yearly (₹2,999/365 दिन) सब्सक्रिप्शन लेकर 9:16, 1:1 या 16:9 HD MP4 डाउनलोड करें।',
    points: [
      'Live 3D प्रीव्यू हमेशा खुला है; HD Video Export, 10 Real 3D Outfits, 10 Scenic Worlds, Hand Tools, AI Voice TTS व Image-to-3D प्लान से अनलॉक होते हैं।',
      'तैयार वीडियो को सीधे WhatsApp, Instagram Reels और YouTube Shorts पर बिना वॉटरमार्क शेयर करें।',
    ],
  },
];

const VIRAL_TIPS = [
  {
    title: 'शुरुआती 2 सेकंड में हुक रखें',
    desc: 'Breaking News टिकर या Shocked रिएक्शन + Vine Boom SFX से वीडियो शुरू करें ताकि लोग स्क्रॉल न करें।',
  },
  {
    title: 'अकेले ही 2-मॉडल कॉमेडी बनाएं',
    desc: 'Model 1 में अपनी नॉर्मल या Deep आवाज़ और Model 2 में Cute/Cartoon आवाज़ लगाकर मज़ेदार बहस बनाएं।',
  },
  {
    title: 'Reels के लिए 9:16 + Karaoke Captions',
    desc: '9:16 वर्टिकल साइज और Bouncing Karaoke सबटाइटल ऑन रखने से बिना आवाज़ के देखने वाले लोग भी पूरा वीडियो देखते हैं।',
  },
  {
    title: 'मोबाइल पर तेज़ एक्सपोर्ट के लिए 720p',
    desc: 'अगर फोन में RAM कम है तो 720p Standard चुनें—यह बहुत तेज़ बनता है और WhatsApp/Reels पर बिल्कुल साफ दिखता है।',
  },
];

export const HowToUseView: React.FC<HowToUseViewProps> = ({
  onOpenStudio,
  onBrowseCharacters,
  onOpenFaq,
  onOpenContact,
}) => {
  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      {/* Header Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold text-[#FF4D3D]">
          {APP_CONFIG.APP_NAME} Complete Guide · पूरा ट्यूटोरियल
        </p>
        <h1
          className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          How to Create Viral 3D Talking &amp; Duet Videos
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          {APP_CONFIG.APP_NAME} से कुछ ही सेकंड में मज़ेदार 3D बोलने वाले कार्टून, जानवरों की कॉमेडी,
          ब्रेकिंग न्यूज़ और 2-मॉडल डुएट वीडियो कैसे बनाएं—यहाँ हर फीचर की आसान स्टेप-बाय-स्टेप गाइड है।
        </p>

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#EA3E2E] sm:w-auto"
          >
            <Mic className="h-4 w-4" />
            Open 3D Studio Now
          </button>
          <button
            type="button"
            onClick={onBrowseCharacters}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50 sm:w-auto dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:hover:bg-[#18223D]"
          >
            Browse All 26 Models
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 6 Step-by-Step Guide Cards */}
      <div className="mt-8 space-y-4">
        {GUIDE_STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <section
              key={step.num}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]"
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#FF4D3D]">
                      STEP {step.num}
                    </span>
                    <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                      {step.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                    {step.summary}
                  </p>
                  <ul className="mt-3.5 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {step.points.map((pt, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Pro Tips for Viral Reels & Shorts */}
      <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white sm:p-7 dark:bg-[#7C3AED] dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <Volume2 className="h-5 w-5 text-[#FF4D3D]" />
          <h2 className="text-lg font-extrabold sm:text-xl">
            Pro Tips to Go Viral · वीडियो वायरल करने के टिप्स
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {VIRAL_TIPS.map((tip) => (
            <div
              key={tip.title}
              className="rounded-xl border border-white/10 bg-white/5 p-4"
            >
              <h3 className="text-sm font-bold text-white">{tip.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{tip.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Help / Next Actions */}
      <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onOpenFaq}
          className="flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-400 dark:border-slate-800/80 dark:bg-[#131B31]"
        >
          <div className="flex items-center gap-3">
            <HelpCircle className="h-5 w-5 shrink-0 text-[#FF4D3D]" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Have Questions? Read FAQ</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">ऑडियो, एक्सपोर्ट और मोबाइल से जुड़े सवाल-जवाब</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={onOpenContact}
          className="flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-400 dark:border-slate-800/80 dark:bg-[#131B31]"
        >
          <div className="flex items-center gap-3">
            <Mail className="h-5 w-5 shrink-0 text-[#FF4D3D]" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Contact Support</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">सीधे chillforai@gmail.com या talk3d.official@gmail.com पर संपर्क करें</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </div>
    </div>
  );
};
