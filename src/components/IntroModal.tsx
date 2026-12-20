import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Heart,
  Home,
  Lock,
  MessageCircle,
  Play,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DEVELOPER_INFO, safeImageUrl } from '../types/models';
import { UniSphereLogo } from './UniSphereLogo';

interface IntroModalProps {
  onDone: () => void;
  developerPhotoURL?: string;
  developerName?: string;
  onContactDeveloper?: () => void;
}

const SLIDE_COUNT = 4;

export function IntroModal({
  onDone,
  developerPhotoURL = '',
  developerName = DEVELOPER_INFO.name,
  onContactDeveloper,
}: IntroModalProps) {
  const [step, setStep] = useState(0);
  const [imgErr, setImgErr] = useState(false);

  const safeDevPhoto = safeImageUrl(developerPhotoURL);
  const isLast = step === SLIDE_COUNT - 1;

  // Reset image error if photo URL updates
  useEffect(() => {
    setImgErr(false);
  }, [developerPhotoURL]);

  // Allow keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      if (e.key === 'ArrowRight') setStep((s) => Math.min(SLIDE_COUNT - 1, s + 1));
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to UniSphere"
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[28px] shadow-2xl">
        {/* High-Contrast Animated Stage */}
        <div className="relative h-72 sm:h-80 bg-gradient-to-br from-slate-950 via-blue-950 to-sky-900 flex items-center justify-center overflow-hidden p-6 select-none">
          {/* Ambient drifting glow orbs */}
          <div className="absolute -top-12 -left-12 w-44 h-44 rounded-full bg-blue-500/25 blur-3xl animate-float-slow" />
          <div
            className="absolute -bottom-12 -right-12 w-48 h-48 rounded-full bg-cyan-400/20 blur-3xl animate-float-slow"
            style={{ animationDelay: '1.2s' }}
          />

          <button
            type="button"
            onClick={onDone}
            className="absolute top-4 right-4 z-20 px-3.5 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-full backdrop-blur-sm transition-colors"
          >
            Skip
          </button>

          {/* SLIDE 0: Animated Brand + Developer Portrait */}
          {step === 0 && (
            <div key="s0" className="relative z-10 flex flex-col items-center gap-5 animate-intro-up">
              <div className="relative flex items-center justify-center">
                <div className="w-32 h-32 rounded-full border border-dashed border-sky-300/45 animate-spin-slow" />
                <div className="absolute">
                  <UniSphereLogo size={68} animated />
                </div>
              </div>

              <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-white/12 border border-white/20 backdrop-blur-md">
                {safeDevPhoto && !imgErr ? (
                  <img
                    src={safeDevPhoto}
                    alt={developerName}
                    referrerPolicy="no-referrer"
                    onError={() => setImgErr(true)}
                    className="w-9 h-9 rounded-full object-cover border-2 border-white/80 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white text-xs font-bold flex items-center justify-center border-2 border-white/80 shrink-0">
                    {DEVELOPER_INFO.initials}
                  </div>
                )}
                <div className="text-left">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-sky-200 leading-none">
                    Creator &amp; Dev
                  </p>
                  <p className="text-xs font-bold text-white leading-tight mt-0.5">
                    {developerName}
                  </p>
                  <p className="text-[10px] text-sky-100/90 leading-tight">
                    {DEVELOPER_INFO.department} · Batch {DEVELOPER_INFO.batch}
                  </p>
                </div>
              </div>
              {onContactDeveloper && (
                <button
                  type="button"
                  onClick={() => {
                    onDone();
                    onContactDeveloper();
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-emerald-500/90 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Contact Developer
                </button>
              )}
            </div>
          )}

          {/* SLIDE 1: Visual Moving Privacy Lanes */}
          {step === 1 && (
            <div key="s1" className="relative z-10 w-full max-w-[310px] space-y-3.5 animate-intro-up">
              {/* Boys Lane */}
              <div className="flex items-center gap-2.5">
                <span className="w-16 text-right text-xs font-bold text-sky-200 shrink-0">
                  Boys
                </span>
                <div className="relative flex-1 h-9 rounded-full bg-white/10 border border-sky-300/30 overflow-hidden flex items-center">
                  <div className="w-24 h-6 rounded-full bg-blue-500 text-white text-[10px] font-bold flex items-center justify-center gap-1 shadow-md animate-stream-right">
                    <Lock className="w-3 h-3" />
                    Boys
                  </div>
                </div>
                <span className="w-14 text-[10px] font-bold text-sky-200 shrink-0">
                  Boys Only
                </span>
              </div>

              {/* Girls Lane */}
              <div className="flex items-center gap-2.5">
                <span className="w-16 text-right text-xs font-bold text-rose-200 shrink-0">
                  Girls
                </span>
                <div className="relative flex-1 h-9 rounded-full bg-white/10 border border-rose-300/30 overflow-hidden flex items-center">
                  <div
                    className="w-24 h-6 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center gap-1 shadow-md animate-stream-right"
                    style={{ animationDelay: '0.55s' }}
                  >
                    <Lock className="w-3 h-3" />
                    Girls
                  </div>
                </div>
                <span className="w-14 text-[10px] font-bold text-rose-200 shrink-0">
                  Girls Only
                </span>
              </div>

              {/* Collective Lane */}
              <div className="flex items-center gap-2.5">
                <span className="w-16 text-right text-xs font-bold text-emerald-200 shrink-0">
                  Shared
                </span>
                <div className="relative flex-1 h-9 rounded-full bg-white/10 border border-emerald-300/35 overflow-hidden flex items-center">
                  <div
                    className="w-24 h-6 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center gap-1 shadow-md animate-stream-right"
                    style={{ animationDelay: '1.1s' }}
                  >
                    <Users className="w-3 h-3" />
                    Both
                  </div>
                </div>
                <span className="w-14 text-[10px] font-bold text-emerald-200 shrink-0">
                  All Feeds
                </span>
              </div>

              <div className="pt-2 flex justify-center">
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-300/40 text-emerald-100 text-xs font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  <span>Protected by unique Roll ID</span>
                </div>
              </div>
            </div>
          )}

          {/* SLIDE 2: Animated Live App Trio (Feed / Video / Chat) */}
          {step === 2 && (
            <div key="s2" className="relative z-10 grid grid-cols-3 gap-3 w-full max-w-[330px] animate-intro-up">
              {/* Mini Feed Card */}
              <div className="bg-white/12 border border-white/20 rounded-2xl p-2.5 flex flex-col items-center gap-2 animate-float-slow">
                <div className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center text-white">
                  <Home className="w-4 h-4" />
                </div>
                <div className="w-full h-14 rounded-lg bg-gradient-to-br from-sky-300/40 to-blue-600/50 relative overflow-hidden">
                  <Heart className="w-4 h-4 text-rose-300 fill-rose-400 absolute bottom-1.5 right-1.5 animate-pulse" />
                </div>
                <span className="text-[11px] font-bold text-white">Batch Feed</span>
              </div>

              {/* Mini Video Card */}
              <div
                className="bg-white/12 border border-white/20 rounded-2xl p-2.5 flex flex-col items-center gap-2 animate-float-slow"
                style={{ animationDelay: '0.4s' }}
              >
                <div className="w-8 h-8 rounded-xl bg-rose-500 flex items-center justify-center text-white">
                  <Play className="w-4 h-4 fill-white" />
                </div>
                <div className="w-full h-14 rounded-lg bg-black/50 flex items-end justify-center gap-1 p-2">
                  {[0.1, 0.25, 0.4, 0.15, 0.35].map((delay, i) => (
                    <span
                      key={i}
                      className="w-1.5 h-8 rounded-full bg-rose-400 animate-wave-bar"
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-bold text-white">Autoplay</span>
              </div>

              {/* Mini Chat Card */}
              <div
                className="bg-white/12 border border-white/20 rounded-2xl p-2.5 flex flex-col items-center gap-2 animate-float-slow"
                style={{ animationDelay: '0.8s' }}
              >
                <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center text-white">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div className="w-full h-14 rounded-lg bg-emerald-950/50 p-1.5 flex flex-col justify-center gap-1.5">
                  <div className="w-4/5 h-3.5 rounded-full bg-white/85 animate-pop-bubble" />
                  <div
                    className="w-3/4 h-3.5 rounded-full bg-emerald-400 self-end animate-pop-bubble"
                    style={{ animationDelay: '0.8s' }}
                  />
                </div>
                <span className="text-[11px] font-bold text-white">Live Chat</span>
              </div>
            </div>
          )}

          {/* SLIDE 3: Ready Checkmark + Theme Visual */}
          {step === 3 && (
            <div key="s3" className="relative z-10 flex flex-col items-center gap-4 animate-intro-up">
              <div className="w-24 h-24 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg">
                  <Check className="w-9 h-9 text-white stroke-[3]" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-xs font-bold shadow">
                  Light Mode
                </span>
                <span className="px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-bold border border-white/25">
                  Dark Mode
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Crisp, Short, High-Contrast Caption Area */}
        <div key={`txt-${step}`} className="px-6 pt-6 pb-6 text-center animate-intro-up">
          {step === 0 && (
            <>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Welcome to UniSphere
              </h2>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-1.5">
                University photos, videos &amp; chat — all in one.
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                You are safe here
              </h2>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-1.5">
                Boys see Boys · Girls see Girls · Shared in both.
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Swipe, watch &amp; chat
              </h2>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-1.5">
                Your batch comes first on every department feed.
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Ready to jump in
              </h2>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-1.5">
                Pick any video size — no upload limits.
              </p>
            </>
          )}

          {/* Progress Pills */}
          <div className="flex items-center justify-center gap-2 my-5">
            {Array.from({ length: SLIDE_COUNT }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setStep(idx)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  idx === step
                    ? 'w-8 bg-blue-700 dark:bg-sky-400'
                    : 'w-2 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2.5">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="h-12 px-5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? onDone() : setStep((s) => s + 1))}
              className="flex-1 h-12 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors shadow-sm"
            >
              {isLast ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Enter UniSphere</span>
                </>
              ) : (
                <>
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
