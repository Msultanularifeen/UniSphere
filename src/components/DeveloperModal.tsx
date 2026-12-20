import React, { useEffect, useState } from 'react';
import { CheckCircle2, GraduationCap, MessageCircle, Send, X } from 'lucide-react';
import { api } from '../lib/api';
import { DEVELOPER_INFO, safeImageUrl } from '../types/models';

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
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About the Developer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
        {/* Banner */}
        <div className="relative h-28 bg-gradient-to-br from-slate-950 via-blue-900 to-sky-700 p-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-sm"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile */}
        <div className="px-6 pb-6 -mt-12 space-y-4">
          <div className="flex flex-col items-center text-center">
            <div className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-bold text-2xl flex items-center justify-center ring-4 ring-white dark:ring-slate-900 shadow-lg">
              {safePhoto && !imgErr ? (
                <img
                  src={safePhoto}
                  alt={DEVELOPER_INFO.name}
                  onError={() => setImgErr(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{DEVELOPER_INFO.initials}</span>
              )}
            </div>

            <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-white leading-tight">
              {DEVELOPER_INFO.name}
            </h2>
            <p className="text-xs font-semibold text-blue-700 dark:text-sky-400 mt-1">
              {DEVELOPER_INFO.tagline}
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200">
              <GraduationCap className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              <span>
                {DEVELOPER_INFO.department} · Batch {DEVELOPER_INFO.batch}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              Built UniSphere so university students can safely keep memories, watch full-length
              videos, and stay connected with classmates in one place.
            </p>
          </div>

          {isSignedIn ? (
            isAdmin ? (
              <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 p-4 text-center text-xs text-blue-900 dark:text-blue-200">
                Student and visitor messages sent from this card appear directly inside your{' '}
                <strong>Chats</strong> inbox.
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenChatWithDeveloper?.();
                  onClose();
                }}
                className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <MessageCircle className="w-4 h-4" />
                Message Developer in Chat
              </button>
            )
          ) : (
            <form
              onSubmit={handleGuestSend}
              className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800"
            >
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                Send a message directly to the in-app chat
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="h-10 px-3 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <input
                  type="text"
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                  placeholder="Roll ID (optional)"
                  className="h-10 px-3 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
                />
              </div>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Mobile number or email (so I can reply)"
                className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
              />
              <textarea
                rows={2}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your question, feedback, or suggestion..."
                className="w-full p-3 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl resize-none"
              />
              {error && (
                <p className="text-[11px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
              {sentText && (
                <div className="flex items-start gap-2 text-[11px] text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{sentText}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={sending}
                className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
