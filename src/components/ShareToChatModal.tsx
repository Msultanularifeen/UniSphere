import React, { useEffect, useState } from 'react';
import { Check, Send, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import {
  roleLabel,
  type ChatContact,
  type ChatGroupRoom,
  type MemoryPost,
} from '../types/models';
import { UserAvatar } from './UserAvatar';

interface ShareToChatModalProps {
  memory: MemoryPost;
  onClose: () => void;
  onSent: (roomId: string) => void;
}

export function ShareToChatModal({ memory, onClose, onSent }: ShareToChatModalProps) {
  const [groups, setGroups] = useState<ChatGroupRoom[]>([]);
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [sendingRoom, setSendingRoom] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    api
      .chatDirectory()
      .then((res) => {
        setGroups(res.groups);
        setContacts(res.contacts);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load chats.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSendToRoom = async (roomId: string) => {
    setSendingRoom(roomId);
    setError('');
    try {
      await api.sendMessage(roomId, {
        text: `${memory.title} — ${memory.location}`,
        mediaUrl: memory.mediaUrl,
        mediaFileId: '',
        mediaType: memory.mediaType,
      });
      setSentTo((prev) => new Set(prev).add(roomId));
      onSent(roomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share.');
    } finally {
      setSendingRoom('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl max-h-[82dvh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Send to chat</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
              {memory.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
          {error && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 rounded-lg px-3 py-2 mb-2">
              {error}
            </p>
          )}
          {loading ? (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-8">
              Loading chats...
            </p>
          ) : (
            <>
              <p className="px-2 pt-1 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Campus Rooms
              </p>
              {groups.map((g) => {
                const isSent = sentTo.has(g.roomId);
                return (
                  <div
                    key={g.roomId}
                    className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-emerald-700 text-white flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {g.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {g.subtitle}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSent || sendingRoom === g.roomId}
                      onClick={() => void handleSendToRoom(g.roomId)}
                      className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                        isSent
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {isSent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                      {isSent ? 'Sent' : 'Send'}
                    </button>
                  </div>
                );
              })}

              {contacts.length > 0 && (
                <>
                  <p className="px-2 pt-3 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Classmates
                  </p>
                  {contacts.map((c) => {
                    const isSent = sentTo.has(c.roomId);
                    return (
                      <div
                        key={c.uid}
                        className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            uid={c.uid}
                            name={c.name}
                            photoURL={c.photoURL}
                            className="w-10 h-10"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {c.rollNumber} · {roleLabel(c.role)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isSent || sendingRoom === c.roomId}
                          onClick={() => void handleSendToRoom(c.roomId)}
                          className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                            isSent
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {isSent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                          {isSent ? 'Sent' : 'Send'}
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
