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
    title: 'अपना 3D मॉडल चुनें · Choose Your 3D Character',
    summary:
      '20 तैयार 3D मॉडल्स (12 जानवर जैसे मुर्गा, मुर्गी, बकरी, तोता, चूहा, बिल्ली, गाय, कुत्ता, बंदर, शेर, हाथी, मेंढक + 8 इंसान) में से कोई भी चुनें।',
    points: [
      'Characters पेज या Studio के ऊपर वाले बार से किसी भी मॉडल पर टैप करें।',
      '10 लाइव रिएक्शन (Funny, Sad, Laughing, Crying, Angry, Love, Shocked, Scared, Party, Sleepy) तुरंत 3D में बदलते हैं।',
      'आप सर्च बॉक्स में हिंदी या इंग्लिश में नाम लिखकर (जैसे "मुर्गा", "बिल्ली", "गाय") तुरंत मॉडल ढूँढ सकते हैं।',
    ],
  },
  {
    num: '02',
    icon: Users,
    title: '2-मॉडल Duet और अलग-अलग डायलॉग · Two Characters & Separate Dialogues',
    summary:
      'किसी भी मॉडल को किसी दूसरे मॉडल के साथ जोड़ें और दोनों के अलग-अलग डायलॉग रिकॉर्ड करें।',
    points: [
      'Studio में "+ Choose 2nd Model · दूसरा मॉडल चुनें" बटन दबाएं (या Home कार्ड पर "+ Duet" दबाएं) और अपना मनपसंद 2nd मॉडल चुनें।',
      'Voice सेक्शन में "अलग-अलग डायलॉग" चुनकर पहले "Record Left 1" से पहले मॉडल का डायलॉग रिकॉर्ड करें, फिर "Record Right 2" से दूसरे मॉडल का जवाब रिकॉर्ड करें।',
      'अकेले ही दोनों आवाज़ें अलग बनाने के लिए हर डायलॉग पर Voice FX (Normal / Cute / Cartoon / Deep / Chipmunk) चुनें—आप क्रम ऊपर-नीचे भी कर सकते हैं।',
      'वीडियो में बिल्कुल उसी मॉडल के होंठ हिलेंगे जिसका डायलॉग चल रहा होगा, जबकि दूसरा मॉडल उसकी तरफ देखकर रिएक्ट करेगा!',
    ],
  },
  {
    num: '03',
    icon: Footprints,
    title: 'बॉडी एक्शन, कैमरा शॉट और 3D प्रॉप्स · Actions, Camera & Props',
    summary:
      'अपने मॉडल को बैठाएं, उठाएं, चलाएं, दौड़ाएं, नचाएं और मज़ेदार 3D प्रॉप्स पहनाएं।',
    points: [
      'Body Action से Stand, Sit (3D स्टूल पर बैठना), Sit & Rise (बैठना-उठना), Walk, Run, Dance, Wave और Jump चुनें।',
      'Duet Mode में आप Left 1 और Right 2 दोनों के एक्शन, रिएक्शन और 3D प्रॉप्स अलग-अलग सेट कर सकते हैं।',
      '3D Props में Thug Life चश्मा, राजा का ताज, कैप, Breaking News माइक और चाय का कप किसी भी मॉडल पर 1 क्लिक में लगाएं।',
      'Camera Shot में Medium, Close-Up, Full Body या Dynamic Auto-Zoom चुनें।',
    ],
  },
  {
    num: '04',
    icon: Flame,
    title: '1-Tap वायरल टेम्पलेट्स और Meme SFX · Viral Modes & Sound Effects',
    summary:
      'इंस्टाग्राम रील्स, यूट्यूब शॉर्ट्स और व्हाट्सएप स्टेटस के लिए तुरंत वायरल लुक पाएं।',
    points: [
      'Breaking News (ताज़ा ख़बर LIVE टिकर + माइक), 2-मॉडल कॉमेडी फाइट, Thug Life Swag, Chai Pe Shayari और Viral Sad Status—ये सभी आपके चुने हुए किसी भी मॉडल पर काम करते हैं।',
      'Audio टैब में जाकर Meme SFX (हंसी, Vine Boom, Sad Violin, Drum Roll, Airhorn) लाइव बजाएं और टाइमलाइन में जोड़ें।',
      'Director टैब में 1-Tap Auto-Director Presets (Walk → Sit → Rise, Comedy Zoom, Dance Party) से पूरा सीन अपने आप एनिमेट कराएं।',
    ],
  },
  {
    num: '05',
    icon: ImageIcon,
    title: 'अपना खुद का बैकग्राउंड और कैप्शन लगाएं · Custom Photo & Karaoke Subtitles',
    summary:
      'अपने कमरे, गाँव, न्यूज़ स्टूडियो या किसी भी फोटो को 3D मॉडल के पीछे बैकग्राउंड बनाएं।',
    points: [
      'Scene टैब में "Upload Background Image" से अपनी कोई भी PNG/JPG/WEBP फोटो अपलोड करें और Fill Screen, Fit Full Photo, Depth Blur व Dimness एडजस्ट करें।',
      'Captions टैब में "Auto-Generate Subtitles" से हिंदी/इंग्लिश सबटाइटल बनाएं या खुद लिखें—Bouncing Karaoke और Bold Reel स्टाइल वीडियो में सीधे जुड़ते हैं।',
    ],
  },
  {
    num: '06',
    icon: Film,
    title: 'HD वीडियो एक्सपोर्ट और शेयर करें · Export & Share Video',
    summary:
      '9:16 (Reels/Shorts/Status), 1:1 (Square) या 16:9 (YouTube) में MP4/WebM वीडियो डाउनलोड करें।',
    points: [
      'Export टैब में Aspect Ratio (9:16, 1:1 या 16:9) और Quality (720p या 1080p Full HD) चुनें।',
      '"Generate Video" दबाएं—पूरा 3D वीडियो, लिप-सिंक, बैकग्राउंड, म्यूज़िक, Meme SFX, टिकर और सबटाइटल एक साथ आपके डिवाइस पर सेव होने के लिए तैयार हो जाएंगे।',
      'तैयार होने के बाद "Download" या "Share Video" दबाकर सीधे WhatsApp, Instagram Reels या YouTube Shorts पर पोस्ट करें।',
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
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold text-[#FF4D3D]">
          {APP_CONFIG.APP_NAME} Complete Guide · पूरा ट्यूटोरियल
        </p>
        <h1
          className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          How to Create Viral 3D Talking &amp; Duet Videos
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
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
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50 sm:w-auto"
          >
            Browse All 20 Models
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
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#FF4D3D]">
                      STEP {step.num}
                    </span>
                    <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                      {step.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {step.summary}
                  </p>
                  <ul className="mt-3.5 space-y-2 border-t border-slate-100 pt-3">
                    {step.points.map((pt, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 sm:text-sm"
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
      <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white sm:p-7">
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
          className="flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-400"
        >
          <div className="flex items-center gap-3">
            <HelpCircle className="h-5 w-5 shrink-0 text-[#FF4D3D]" />
            <div>
              <p className="text-sm font-bold text-slate-900">Have Questions? Read FAQ</p>
              <p className="text-xs text-slate-500">ऑडियो, एक्सपोर्ट और मोबाइल से जुड़े सवाल-जवाब</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={onOpenContact}
          className="flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-400"
        >
          <div className="flex items-center gap-3">
            <Mail className="h-5 w-5 shrink-0 text-[#FF4D3D]" />
            <div>
              <p className="text-sm font-bold text-slate-900">Contact Support</p>
              <p className="text-xs text-slate-500">सीधे chillforai@gmail.com पर संपर्क करें</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </div>
    </div>
  );
};
