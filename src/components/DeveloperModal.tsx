import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { DEFAULT_LOCATION_TEXT, DEVELOPER_INFO, safeImageUrl } from '../types/models';

interface DeveloperModalProps {
  developerPhotoURL?: string;
  isSignedIn: boolean;
  isAdmin?: boolean;
  onClose: () => void;
  onOpenChatWithDeveloper?: () => void;
}

export function DeveloperModal({
  developerPhotoURL = '',
  isSignedIn,
  isAdmin = false,
  onClose,
  onOpenChatWithDeveloper,
}: DeveloperModalProps) {
  const [name, setName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentText, setSentText] = useState('');
  const [error, setError] = useState('');
  const [imgErr, setImgErr] = useState(false);

  const safePhoto = safeImageUrl(developerPhotoURL);

  useEffect(() => {
    setImgErr(false);
  }, [developerPhotoURL]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleGuestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSentText('');
    setSending(true);
    try {
      const res = await api.contactDeveloper({
        name: name.trim(),
        rollNumber: rollNumber.trim() || undefined,
        contact: contact.trim() || undefined,
        message: message.trim(),
      });
      setSentText(res.message);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About the Developer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] max-h-[92dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl">
        {/* Top Bar with subtle architectural pattern */}
        <div className="relative px-6 pt-5 pb-14 bg-slate-900 text-white overflow-hidden">
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.12] pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id="dev-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path
                  d="M 24 0 L 0 0 0 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.75"
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#dev-grid)" />
          </svg>
          <div className="relative flex items-center justify-between gap-3">
            <p className="text-xs font-medium tracking-wide text-slate-300">
              Creator &amp; Lead Developer
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Portrait & Identity */}
        <div className="px-6 pb-6 -mt-10 relative">
          <div className="flex items-end gap-4">
            <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-800 text-white font-bold text-2xl flex items-center justify-center ring-4 ring-white dark:ring-slate-900 shadow-lg shrink-0">
              {safePhoto && !imgErr ? (
                <img
                  src={safePhoto}
                  alt={DEVELOPER_INFO.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErr(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="tracking-tight">{DEVELOPER_INFO.initials}</span>
              )}
            </div>
            <div className="pb-1 min-w-0">
              <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
                UniSphere
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {DEVELOPER_INFO.department} · Batch {DEVELOPER_INFO.batch}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <h2 className="text-[22px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              {DEVELOPER_INFO.name}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Designed and built UniSphere so students can share batch moments, watch full-length
              campus videos, and stay connected safely in one place.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5 pt-1">
              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
              <span>{DEFAULT_LOCATION_TEXT}</span>
            </p>
          </div>

          {/* Quiet hairline summary row — zero candy pills */}
          <div className="mt-5 py-3.5 border-y border-slate-200 dark:border-slate-800 grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 text-center">
            <div className="px-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Batch Feed</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Section private
              </p>
            </div>
            <div className="px-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Video Hub</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Any size clip
              </p>
            </div>
            <div className="px-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Live Chat</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Instant rooms
              </p>
            </div>
          </div>

          {/* Action / Inquiry */}
          <div className="mt-5">
            {isSignedIn ? (
              isAdmin ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Messages submitted from this card by visitors and students appear directly inside
                  your <strong>Chats</strong> inbox. You can update your portrait anytime from the{' '}
                  <strong>Admin Dashboard</strong>.
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onOpenChatWithDeveloper?.();
                    onClose();
                  }}
                  className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Message {DEVELOPER_INFO.shortName.split(' ')[0]} in Chat
                </button>
              )
            ) : (
              <form onSubmit={handleGuestSend} className="space-y-3">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Send a direct message
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:border-blue-600 outline-none"
                  />
                  <input
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="Roll ID (optional)"
                    className="h-10 px-3 text-sm font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:border-blue-600 outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Mobile number or email for a reply"
                  className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:border-blue-600 outline-none"
                />
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Questions, feedback, or suggestions..."
                  className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl resize-none focus:border-blue-600 outline-none"
                />
                {error && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}
                {sentText && (
                  <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{sentText}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending...' : 'Send message'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
