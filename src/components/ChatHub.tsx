import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  Image as ImageIcon,
  MessageCircle,
  Mic,
  Paperclip,
  Pin,
  Play,
  Pause,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Square,
  Star,
  Trash2,
  Users,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { subscribeRoomUpdates } from '../lib/firebaseBackend';
import {
  DEPARTMENTS,
  DEVELOPER_INFO,
  formatChatTime,
  roleLabel,
  safeImageUrl,
  type ChatContact,
  type ChatGroupRoom,
  type ChatMessage,
  type ChatReplyRef,
  type UserProfile,
} from '../types/models';
import { UserAvatar } from './UserAvatar';

interface ChatHubProps {
  currentUser: UserProfile;
  onlineUids: Set<string>;
  incomingMessage: ChatMessage | null;
  updatedMessage?: ChatMessage | null;
  deletedMessageEvent: { roomId: string; messageId: string } | null;
  typingEvent?: { roomId: string; uid: string; name: string; isTyping: boolean } | null;
  readEvent?: { roomId: string; readerUid: string } | null;
  pinnedEvent?: { roomId: string; pinnedMessageId: string } | null;
  initialRoomId?: string;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];
const COMPOSER_EMOJIS = [
  '😀', '😂', '🥰', '😎', '🤩', '🙌',
  '👍', '❤️', '🔥', '🎉', '🙏', '💯',
  '📚', '🎓', '📷', '🎥', '✨', '😅',
  '🤝', '👌', '💡', '🚀', '☕', '🌟',
];

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function messagePreviewText(msg: ChatMessage | null): string {
  if (!msg) return '';
  if (msg.text) return msg.text;
  if (msg.mediaType === 'image') return 'Photo';
  if (msg.mediaType === 'video') return 'Video';
  if (msg.mediaType === 'audio') return `Voice note${msg.audioDurationSec ? ` (${formatDuration(msg.audioDurationSec)})` : ''}`;
  return '';
}

function VoiceNoteBubble({ src, durationSec, mine }: { src: string; durationSec?: number; mine: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[235px] py-1">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          mine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div className={`h-1.5 rounded-full overflow-hidden ${mine ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'}`}>
          <div
            className={`h-full transition-all duration-100 ${mine ? 'bg-white' : 'bg-emerald-600'}`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className={`flex justify-between text-[10px] tabular-nums ${mine ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
          <span>{playing ? formatDuration(currentTime) : 'Voice note'}</span>
          <span>{duration > 0 ? formatDuration(duration) : '0:00'}</span>
        </div>
      </div>
    </div>
  );
}

export function ChatHub({
  currentUser,
  onlineUids,
  incomingMessage,
  updatedMessage,
  deletedMessageEvent,
  typingEvent,
  readEvent,
  pinnedEvent,
  initialRoomId,
}: ChatHubProps) {
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'contacts'>('chats');
  const [groups, setGroups] = useState<ChatGroupRoom[]>([]);
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [loadingDir, setLoadingDir] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [onlineOnly, setOnlineOnly] = useState(false);

  const [activeRoomId, setActiveRoomId] = useState<string>(initialRoomId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinnedMessageId, setPinnedMessageId] = useState('');
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Thread search / filter
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);

  // Composer & interactive states
  const [draftText, setDraftText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<string>('');
  const [typingUserName, setTypingUserName] = useState('');

  // Attachments & Voice Notes
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState('');
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [zoomMedia, setZoomMedia] = useState<{ url: string; type: 'image' | 'video' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const remoteTypingTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<number | null>(null);
  const recordStartedRef = useRef<number>(0);

  const loadDirectory = async () => {
    setLoadingDir(true);
    try {
      const res = await api.chatDirectory();
      setGroups(res.groups);
      setContacts(res.contacts);
      if (
        !activeRoomId &&
        !initialRoomId &&
        typeof window !== 'undefined' &&
        window.innerWidth >= 1024 &&
        res.groups[0]
      ) {
        setActiveRoomId(res.groups[0].roomId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load chats.');
    } finally {
      setLoadingDir(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
  }, []);

  useEffect(() => {
    if (initialRoomId) {
      setActiveRoomId(initialRoomId);
      setSidebarTab('chats');
    }
  }, [initialRoomId]);

  useEffect(() => {
    if (!activeRoomId) return;
    let active = true;
    setLoadingMsgs(true);
    setError('');
    setReplyTo(null);
    setEditingMsg(null);
    setShowThreadSearch(false);
    setThreadSearch('');
    setStarredOnly(false);
    setActiveMenuMsgId('');
    setTypingUserName('');

    let unsubscribe: () => void = () => {};
    api
      .roomMessages(activeRoomId)
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
        setPinnedMessageId(res.pinnedMessageId || '');
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'auto' }), 50);
        // Mark as read & clear unread badge locally
        void api.markRoomRead(activeRoomId).catch(() => undefined);
        setGroups((prev) =>
          prev.map((g) => (g.roomId === activeRoomId ? { ...g, unreadCount: 0 } : g))
        );
        setContacts((prev) =>
          prev.map((c) => (c.roomId === activeRoomId ? { ...c, unreadCount: 0 } : c))
        );
        unsubscribe = subscribeRoomUpdates(activeRoomId, {
          onMessage: (msg) => {
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
            setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
            if (msg.senderUid !== currentUser.uid) {
              void api.markRoomRead(activeRoomId).catch(() => undefined);
            }
          },
          onMessageUpdated: (msg) => {
            setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
          },
          onMessageDeleted: (msgId) => {
            setMessages((prev) => prev.filter((m) => m.id !== msgId));
          },
          onPinned: (pinnedId) => {
            setPinnedMessageId(pinnedId);
          },
          onTyping: (ev) => {
            if (ev.isTyping) {
              setTypingUserName(ev.name);
              if (remoteTypingTimerRef.current) window.clearTimeout(remoteTypingTimerRef.current);
              remoteTypingTimerRef.current = window.setTimeout(() => setTypingUserName(''), 3200);
            } else {
              setTypingUserName('');
            }
          },
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load messages.');
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeRoomId, currentUser.uid]);

  // Real-time SSE incoming message
  useEffect(() => {
    if (!incomingMessage) return;
    const isCurrentRoom = incomingMessage.roomId === activeRoomId;
    if (isCurrentRoom) {
      setMessages((prev) =>
        prev.some((m) => m.id === incomingMessage.id) ? prev : [...prev, incomingMessage]
      );
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
      if (incomingMessage.senderUid !== currentUser.uid) {
        void api.markRoomRead(activeRoomId).catch(() => undefined);
      }
    }

    const existsInGroups = groups.some((g) => g.roomId === incomingMessage.roomId);
    const existsInContacts = contacts.some((c) => c.roomId === incomingMessage.roomId);
    if (!existsInGroups && !existsInContacts) {
      // Newly created guest support inquiry room -> reload directory
      void loadDirectory();
      return;
    }

    setGroups((prev) =>
      prev.map((g) =>
        g.roomId === incomingMessage.roomId
          ? {
              ...g,
              lastMessage: incomingMessage,
              messageCount: g.messageCount + 1,
              unreadCount:
                !isCurrentRoom && incomingMessage.senderUid !== currentUser.uid
                  ? (g.unreadCount || 0) + 1
                  : g.unreadCount,
            }
          : g
      )
    );
    setContacts((prev) =>
      prev.map((c) =>
        c.roomId === incomingMessage.roomId
          ? {
              ...c,
              lastMessage: incomingMessage,
              messageCount: c.messageCount + 1,
              unreadCount:
                !isCurrentRoom && incomingMessage.senderUid !== currentUser.uid
                  ? (c.unreadCount || 0) + 1
                  : c.unreadCount,
            }
          : c
      )
    );
  }, [incomingMessage, activeRoomId]);

  useEffect(() => {
    if (!updatedMessage) return;
    if (updatedMessage.roomId === activeRoomId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === updatedMessage.id ? updatedMessage : m))
      );
    }
  }, [updatedMessage, activeRoomId]);

  useEffect(() => {
    if (!deletedMessageEvent) return;
    if (deletedMessageEvent.roomId === activeRoomId) {
      setMessages((prev) => prev.filter((m) => m.id !== deletedMessageEvent.messageId));
      if (pinnedMessageId === deletedMessageEvent.messageId) setPinnedMessageId('');
    }
  }, [deletedMessageEvent, activeRoomId, pinnedMessageId]);

  useEffect(() => {
    if (!typingEvent || typingEvent.roomId !== activeRoomId) return;
    if (typingEvent.uid === currentUser.uid) return;
    if (typingEvent.isTyping) {
      setTypingUserName(typingEvent.name);
      if (remoteTypingTimerRef.current) window.clearTimeout(remoteTypingTimerRef.current);
      remoteTypingTimerRef.current = window.setTimeout(() => setTypingUserName(''), 3200);
    } else {
      setTypingUserName('');
    }
  }, [typingEvent, activeRoomId, currentUser.uid]);

  useEffect(() => {
    if (!readEvent || readEvent.roomId !== activeRoomId) return;
    setMessages((prev) =>
      prev.map((m) => {
        const readBy = m.readBy || [];
        if (readBy.includes(readEvent.readerUid)) return m;
        return { ...m, readBy: [...readBy, readEvent.readerUid] };
      })
    );
  }, [readEvent, activeRoomId]);

  useEffect(() => {
    if (!pinnedEvent || pinnedEvent.roomId !== activeRoomId) return;
    setPinnedMessageId(pinnedEvent.pinnedMessageId);
  }, [pinnedEvent, activeRoomId]);

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
      if (recordIntervalRef.current) window.clearInterval(recordIntervalRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, [pendingPreview]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.roomId === activeRoomId) || null,
    [groups, activeRoomId]
  );
  const activeContact = useMemo(
    () => contacts.find((c) => c.roomId === activeRoomId) || null,
    [contacts, activeRoomId]
  );
  const pinnedMessage = useMemo(
    () => messages.find((m) => m.id === pinnedMessageId) || null,
    [messages, pinnedMessageId]
  );

  const developerContact = useMemo(
    () => contacts.find((c) => c.isDeveloper || c.role === 'admin') || null,
    [contacts]
  );

  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) if (c.batch) set.add(c.batch);
    return Array.from(set).sort().reverse();
  }, [contacts]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) => g.title.toLowerCase().includes(q) || g.subtitle.toLowerCase().includes(q)
    );
  }, [groups, search]);

  const recentDmContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.rollNumber.toLowerCase().includes(q) ||
        (c.department || '').toLowerCase().includes(q) ||
        c.batch.toLowerCase().includes(q)
      );
    });
  }, [contacts, search]);

  const directoryContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (onlineOnly && !onlineUids.has(c.uid) && !c.isOnline) return false;
      if (deptFilter !== 'all' && c.department !== deptFilter) return false;
      if (batchFilter !== 'all' && c.batch !== batchFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.rollNumber.toLowerCase().includes(q) ||
        (c.department || '').toLowerCase().includes(q) ||
        (c.semester || '').toLowerCase().includes(q) ||
        c.batch.toLowerCase().includes(q)
      );
    });
  }, [contacts, search, deptFilter, batchFilter, onlineOnly, onlineUids]);

  const visibleMessages = useMemo(() => {
    let list = messages;
    if (starredOnly) {
      list = list.filter((m) => (m.starredBy || []).includes(currentUser.uid));
    }
    const q = threadSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [messages, starredOnly, threadSearch, currentUser.uid]);

  const handleDraftChange = (val: string) => {
    setDraftText(val);
    if (!activeRoomId || activeGroup?.kind === 'support') return;
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    void api.sendTyping(activeRoomId, Boolean(val.trim()));
    typingTimerRef.current = window.setTimeout(() => {
      void api.sendTyping(activeRoomId, false);
    }, 1800);
  };

  const handleSelectFile = (file: File | null) => {
    if (!file) return;
    const lower = (file.name || '').toLowerCase();
    const isMedia =
      file.type.startsWith('image/') ||
      file.type.startsWith('video/') ||
      file.type.startsWith('audio/') ||
      /\.(mp4|mov|webm|mkv|avi|m4v|3gp|jpg|jpeg|png|webp|gif|heic|mp3|m4a|wav|ogg)$/.test(lower);
    if (!isMedia) {
      setError('Attach any photo, video, or audio file.');
      return;
    }
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingFile(file);
    setPendingPreview(URL.createObjectURL(file));
    setError('');
  };

  const clearPendingFile = () => {
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingFile(null);
    setPendingPreview('');
    setUploadPercent(null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomId) return;
    const text = draftText.trim();
    if (!text && !pendingFile) return;

    setSending(true);
    setError('');
    setShowEmojiPicker(false);
    try {
      if (editingMsg) {
        const res = await api.editMessage(activeRoomId, editingMsg.id, text);
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
        setEditingMsg(null);
        setDraftText('');
        return;
      }

      let mediaUrl = '';
      let mediaFileId = '';
      let mediaType: 'image' | 'video' | 'audio' | '' = '';

      if (pendingFile) {
        setUploadPercent(0);
        const uploaded = await api.uploadMedia(pendingFile, 'chat', activeRoomId, (pct) =>
          setUploadPercent(pct)
        );
        mediaUrl = uploaded.mediaUrl;
        mediaFileId = uploaded.fileId;
        mediaType = uploaded.mediaType;
      }

      const res = await api.sendMessage(activeRoomId, {
        text,
        mediaUrl,
        mediaFileId,
        mediaType,
        replyTo: replyTo || undefined,
      });

      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setDraftText('');
      setReplyTo(null);
      clearPendingFile();
      void api.sendTyping(activeRoomId, false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
      setUploadPercent(null);
    }
  };

  const startVoiceRecord = async () => {
    if (!activeRoomId || sending || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Voice recording is not supported on this browser.');
      return;
    }
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStartedRef.current = Date.now();
      setRecordingSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordIntervalRef.current) window.clearInterval(recordIntervalRef.current);
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartedRef.current) / 1000));
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 300) {
          setIsRecording(false);
          return;
        }
        const ext = (recorder.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: recorder.mimeType || 'audio/webm',
        });
        setSending(true);
        setUploadPercent(0);
        try {
          const uploaded = await api.uploadMedia(voiceFile, 'chat', activeRoomId, (pct) =>
            setUploadPercent(pct)
          );
          const res = await api.sendMessage(activeRoomId, {
            mediaUrl: uploaded.mediaUrl,
            mediaFileId: uploaded.fileId,
            mediaType: 'audio',
            audioDurationSec: durationSec,
            replyTo: replyTo || undefined,
          });
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
          setReplyTo(null);
          setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not send voice note.');
        } finally {
          setSending(false);
          setUploadPercent(null);
          setIsRecording(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      recordIntervalRef.current = window.setInterval(() => {
        setRecordingSec(Math.floor((Date.now() - recordStartedRef.current) / 1000));
      }, 250);
    } catch {
      setError('Microphone permission denied. Allow mic access to send voice notes.');
    }
  };

  const stopVoiceRecord = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecord = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      recordChunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
    if (recordIntervalRef.current) window.clearInterval(recordIntervalRef.current);
    setIsRecording(false);
  };

  const handleReact = async (msg: ChatMessage, emoji: string) => {
    setActiveMenuMsgId('');
    try {
      const res = await api.reactToMessage(msg.roomId, msg.id, emoji);
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.message : m)));
    } catch {
      // ignore
    }
  };

  const handleStar = async (msg: ChatMessage) => {
    setActiveMenuMsgId('');
    try {
      const res = await api.starMessage(msg.roomId, msg.id);
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.message : m)));
    } catch {
      // ignore
    }
  };

  const handlePin = async (msg: ChatMessage) => {
    setActiveMenuMsgId('');
    try {
      const res = await api.pinMessage(msg.roomId, msg.id);
      setPinnedMessageId(res.pinnedMessageId);
    } catch {
      // ignore
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    setActiveMenuMsgId('');
    try {
      await navigator.clipboard.writeText(msg.text || messagePreviewText(msg));
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(''), 1600);
    } catch {
      // ignore
    }
  };

  const handleDeleteMsg = async (msg: ChatMessage) => {
    setActiveMenuMsgId('');
    try {
      await api.deleteMessage(msg.roomId, msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message.');
    }
  };

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-emerald-400');
      setTimeout(() => el.classList.remove('ring-2', 'ring-emerald-400'), 1400);
    }
  };

  const showListOnMobile = !activeRoomId;

  return (
    <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 overflow-hidden h-[calc(100dvh-128px)] sm:h-[calc(100dvh-112px)] min-h-[500px] flex transition-colors">
      {/* Left Sidebar: Chats + Full Contacts List */}
      <aside
        className={`${
          showListOnMobile ? 'flex' : 'hidden'
        } lg:flex flex-col w-full lg:w-[355px] border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0`}
      >
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Messages</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {contacts.filter((c) => onlineUids.has(c.uid) || c.isOnline).length} online
            </span>
          </div>

          {/* Chats / Contacts Segmented Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSidebarTab('chats')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                sidebarTab === 'chats'
                  ? 'bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Chats
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('contacts')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                sidebarTab === 'contacts'
                  ? 'bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Contacts ({contacts.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                sidebarTab === 'chats'
                  ? 'Search chats or messages...'
                  : 'Search name, roll, dept, semester...'
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-full focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          {sidebarTab === 'contacts' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-8 px-2 text-[11px] bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Departments</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="h-8 px-2 text-[11px] bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Batches</option>
                  {availableBatches.map((b) => (
                    <option key={b} value={b}>
                      Batch {b}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setOnlineOnly((v) => !v)}
                className={`h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors ${
                  onlineOnly
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {onlineOnly ? 'Showing Online Only' : 'Filter Online Only'}
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loadingDir ? (
            <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
              Loading conversations...
            </p>
          ) : sidebarTab === 'chats' ? (
            <>
              {/* Contact Developer Shortcut */}
              {developerContact && currentUser.role !== 'admin' && (
                <button
                  type="button"
                  onClick={() => setActiveRoomId(developerContact.roomId)}
                  className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left border-b border-blue-100 dark:border-blue-900/40 transition-colors ${
                    activeRoomId === developerContact.roomId
                      ? 'bg-blue-50 dark:bg-blue-950/60'
                      : 'bg-blue-50/50 dark:bg-blue-950/25 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                  }`}
                >
                  <UserAvatar
                    uid={developerContact.uid}
                    name={developerContact.name}
                    photoURL={developerContact.photoURL}
                    className="w-10 h-10 ring-2 ring-blue-500/40"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-bold text-blue-900 dark:text-sky-300 truncate">
                        {DEVELOPER_INFO.name}
                      </p>
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                    </div>
                    <p className="text-[11px] text-blue-700/80 dark:text-sky-400/80 truncate">
                      Developer · {DEVELOPER_INFO.department} {DEVELOPER_INFO.batch}
                    </p>
                  </div>
                </button>
              )}

              {/* Group Rooms & Guest Inquiries */}
              <div className="px-3.5 pt-3 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Rooms &amp; Inbox
              </div>
              {filteredGroups.map((g) => {
                const active = g.roomId === activeRoomId;
                const isSupport = g.kind === 'support';
                return (
                  <button
                    key={g.roomId}
                    type="button"
                    onClick={() => setActiveRoomId(g.roomId)}
                    className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors border-b border-slate-50 dark:border-slate-800/60 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 ${
                        isSupport ? 'bg-blue-700' : 'bg-emerald-700'
                      }`}
                    >
                      {isSupport ? <MessageCircle className="w-5 h-5" /> : <Users className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {g.title}
                        </p>
                        {g.lastMessage && (
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {formatChatTime(g.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {g.lastMessage ? messagePreviewText(g.lastMessage) : g.subtitle}
                        </p>
                        {g.unreadCount && g.unreadCount > 0 ? (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                            {g.unreadCount}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Direct Messages */}
              <div className="px-3.5 pt-4 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Direct Messages
              </div>
              {recentDmContacts.length === 0 ? (
                <p className="px-4 py-6 text-xs text-slate-500 dark:text-slate-400">
                  No classmates match your search yet.
                </p>
              ) : (
                recentDmContacts.map((c) => {
                  const active = c.roomId === activeRoomId;
                  const online = onlineUids.has(c.uid) || Boolean(c.isOnline);
                  return (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => setActiveRoomId(c.roomId)}
                      className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors border-b border-slate-50 dark:border-slate-800/60 ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <UserAvatar
                          uid={c.uid}
                          name={c.name}
                          photoURL={c.photoURL}
                          className="w-11 h-11"
                        />
                        {online && (
                          <span
                            title="Online now"
                            className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          {c.lastMessage && (
                            <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                              {formatChatTime(c.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {c.lastMessage
                              ? messagePreviewText(c.lastMessage)
                              : `${c.department || c.rollNumber}${c.batch ? ` · ${c.batch}` : ''}`}
                          </p>
                          {c.unreadCount && c.unreadCount > 0 ? (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                              {c.unreadCount}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </>
          ) : (
            /* Full Contacts Directory Tab */
            <div className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {directoryContacts.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No contacts match these filters.
                </p>
              ) : (
                directoryContacts.map((c) => {
                  const online = onlineUids.has(c.uid) || Boolean(c.isOnline);
                  return (
                    <div
                      key={c.uid}
                      className="px-3.5 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="relative shrink-0">
                        <UserAvatar
                          uid={c.uid}
                          name={c.name}
                          photoURL={c.photoURL}
                          className="w-11 h-11"
                        />
                        {online && (
                          <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          {c.isDeveloper && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-sky-300 shrink-0">
                              Dev
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {c.department || roleLabel(c.role)}
                          {c.semester ? ` · ${c.semester}` : ''}
                          {c.batch ? ` · ${c.batch}` : ''}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400 truncate">
                          {c.rollNumber}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRoomId(c.roomId);
                          setSidebarTab('chats');
                        }}
                        className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
                      >
                        Chat
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Active Conversation Thread */}
      <section
        className={`${
          activeRoomId ? 'flex' : 'hidden'
        } lg:flex flex-col flex-1 min-w-0 bg-[#efeae2] dark:bg-[#0b141a]`}
      >
        {!activeRoomId ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-600 dark:text-slate-400">
            <MessageCircle className="w-11 h-11 text-emerald-700/50 dark:text-emerald-400/50 mb-3" />
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200">
              Select a chat or contact
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              Send text, voice notes, replies, reactions, and full-size photos or videos in real
              time.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="px-3 sm:px-4 h-14 bg-white dark:bg-[#111b21] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveRoomId('')}
                  aria-label="Back to chats"
                  className="lg:hidden w-9 h-9 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {activeGroup ? (
                  <>
                    <div
                      className={`w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0 ${
                        activeGroup.kind === 'support' ? 'bg-blue-700' : 'bg-emerald-700'
                      }`}
                    >
                      {activeGroup.kind === 'support' ? (
                        <MessageCircle className="w-4 h-4" />
                      ) : (
                        <Users className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {activeGroup.title}
                      </p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                        {typingUserName
                          ? `${typingUserName} is typing...`
                          : activeGroup.subtitle}
                      </p>
                    </div>
                  </>
                ) : activeContact ? (
                  <>
                    <div className="relative shrink-0">
                      <UserAvatar
                        uid={activeContact.uid}
                        name={activeContact.name}
                        photoURL={activeContact.photoURL}
                        className="w-9 h-9"
                      />
                      {onlineUids.has(activeContact.uid) && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#111b21]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                        {activeContact.name}
                        {activeContact.isDeveloper && (
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {typingUserName ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            typing...
                          </span>
                        ) : (
                          <>
                            {onlineUids.has(activeContact.uid) ? 'Online · ' : ''}
                            {activeContact.department || activeContact.rollNumber}
                            {activeContact.batch ? ` · ${activeContact.batch}` : ''}
                          </>
                        )}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Conversation</p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title="Starred messages"
                  onClick={() => setStarredOnly((v) => !v)}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    starredOnly
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Star className={`w-4 h-4 ${starredOnly ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  title="Search in chat"
                  onClick={() => {
                    setShowThreadSearch((v) => !v);
                    setThreadSearch('');
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    showThreadSearch
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* In-chat Search Bar */}
            {showThreadSearch && (
              <div className="px-4 py-2 bg-white dark:bg-[#111b21] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="search"
                  autoFocus
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder="Find text in this conversation..."
                  className="flex-1 text-xs bg-transparent text-slate-900 dark:text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowThreadSearch(false);
                    setThreadSearch('');
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Pinned Message Banner */}
            {pinnedMessage && (
              <div className="px-4 py-2 bg-emerald-50/95 dark:bg-[#182229] border-b border-emerald-200/70 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => scrollToMessage(pinnedMessage.id)}
                  className="flex items-center gap-2 min-w-0 text-left flex-1"
                >
                  <Pin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400">
                      Pinned · {pinnedMessage.senderName}
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                      {messagePreviewText(pinnedMessage)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Unpin message"
                  onClick={() => void handlePin(pinnedMessage)}
                  className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Messages Scroll Area */}
            <div
              className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2"
              onClick={() => {
                if (activeMenuMsgId) setActiveMenuMsgId('');
              }}
            >
              {loadingMsgs ? (
                <p className="text-center text-xs text-slate-600 dark:text-slate-400 py-8">
                  Loading messages...
                </p>
              ) : visibleMessages.length === 0 ? (
                <div className="text-center py-10">
                  <span className="inline-block bg-white/85 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 text-xs px-4 py-2 rounded-xl shadow-sm">
                    {starredOnly
                      ? 'No starred messages in this chat yet.'
                      : threadSearch
                        ? 'No matching messages found.'
                        : 'Say hello or send a voice note, photo, or full-size video.'}
                  </span>
                </div>
              ) : (
                visibleMessages.map((msg, idx) => {
                  const mine = msg.senderUid === currentUser.uid;
                  const canDelete = mine || currentUser.role === 'admin';
                  const src = safeImageUrl(msg.mediaUrl);
                  const prevMsg = visibleMessages[idx - 1];
                  const dateLabel = formatDateDivider(msg.createdAt);
                  const showDateDivider =
                    !prevMsg || formatDateDivider(prevMsg.createdAt) !== dateLabel;
                  const isStarred = (msg.starredBy || []).includes(currentUser.uid);
                  const isReadByOther =
                    mine && (msg.readBy || []).some((uid) => uid !== currentUser.uid);
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(
                    ([, uids]) => uids.length > 0
                  );
                  const menuOpen = activeMenuMsgId === msg.id;

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && dateLabel && (
                        <div className="flex justify-center py-2">
                          <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[10px] font-semibold text-slate-600 dark:text-slate-300 shadow-sm">
                            {dateLabel}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        {!mine && activeGroup && (
                          <UserAvatar
                            uid={msg.senderUid}
                            name={msg.senderName}
                            photoURL={msg.senderPhotoURL}
                            className="w-7 h-7 mb-0.5"
                            textClassName="text-[10px]"
                          />
                        )}
                        <div className={`relative max-w-[85%] sm:max-w-[70%] group`}>
                          {/* Hover / Tap Quick Actions */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`mb-1 flex items-center gap-1 ${
                              mine ? 'justify-end' : 'justify-start'
                            } ${menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}
                          >
                            <button
                              type="button"
                              title="Reply"
                              onClick={() =>
                                setReplyTo({
                                  id: msg.id,
                                  senderName: msg.senderName,
                                  text: messagePreviewText(msg).slice(0, 120),
                                  mediaType: msg.mediaType,
                                })
                              }
                              className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-emerald-600 shadow-sm"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="React"
                              onClick={() => setActiveMenuMsgId(menuOpen ? '' : msg.id)}
                              className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-amber-500 shadow-sm"
                            >
                              <Smile className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title={isStarred ? 'Unstar' : 'Star'}
                              onClick={() => void handleStar(msg)}
                              className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-amber-500 shadow-sm"
                            >
                              <Star className={`w-3 h-3 ${isStarred ? 'fill-amber-500 text-amber-500' : ''}`} />
                            </button>
                            <button
                              type="button"
                              title="Copy"
                              onClick={() => void handleCopy(msg)}
                              className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-sm"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Pin"
                              onClick={() => void handlePin(msg)}
                              className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-sm"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                            {mine && msg.text && !msg.isGuestInquiry && (
                              <button
                                type="button"
                                title="Edit"
                                onClick={() => {
                                  setEditingMsg(msg);
                                  setDraftText(msg.text);
                                  setReplyTo(null);
                                }}
                                className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-sm"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                title="Delete"
                                onClick={() => void handleDeleteMsg(msg)}
                                className="w-6 h-6 rounded-full bg-white/90 dark:bg-[#202c33] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-red-600 shadow-sm"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {/* Quick Reaction Picker Bar */}
                          {menuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`mb-1 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-lg ${
                                mine ? 'float-right clear-both' : ''
                              }`}
                            >
                              {QUICK_REACTIONS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => void handleReact(msg, em)}
                                  className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-base flex items-center justify-center transition-transform hover:scale-110"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Bubble */}
                          <div
                            id={`msg-${msg.id}`}
                            onDoubleClick={() =>
                              setReplyTo({
                                id: msg.id,
                                senderName: msg.senderName,
                                text: messagePreviewText(msg).slice(0, 120),
                                mediaType: msg.mediaType,
                              })
                            }
                            className={`clear-both rounded-2xl px-3 py-2 shadow-sm transition-shadow ${
                              mine
                                ? 'bg-emerald-600 dark:bg-[#005c4b] text-white rounded-br-sm'
                                : 'bg-white dark:bg-[#202c33] text-slate-900 dark:text-slate-100 rounded-bl-sm'
                            }`}
                          >
                            {!mine && activeGroup && (
                              <p className="text-[11px] font-semibold text-blue-700 dark:text-sky-400 mb-0.5">
                                {msg.senderName}{' '}
                                <span className="font-mono font-normal text-slate-400">
                                  {msg.senderRoll}
                                </span>
                              </p>
                            )}

                            {/* Reply Quote Snippet */}
                            {msg.replyTo && (
                              <button
                                type="button"
                                onClick={() => scrollToMessage(msg.replyTo!.id)}
                                className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-lg border-l-4 ${
                                  mine
                                    ? 'bg-black/15 border-emerald-200 text-emerald-50'
                                    : 'bg-slate-100 dark:bg-black/25 border-emerald-600 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <p className="text-[10px] font-bold truncate">
                                  {msg.replyTo.senderName}
                                </p>
                                <p className="text-[11px] opacity-90 truncate">
                                  {msg.replyTo.text || msg.replyTo.mediaType}
                                </p>
                              </button>
                            )}

                            {src && msg.mediaType === 'audio' ? (
                              <VoiceNoteBubble
                                src={src}
                                durationSec={msg.audioDurationSec}
                                mine={mine}
                              />
                            ) : src ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomMedia({
                                    url: src,
                                    type: msg.mediaType === 'video' ? 'video' : 'image',
                                  })
                                }
                                className="relative block w-full rounded-xl overflow-hidden mb-1.5 bg-black/10"
                              >
                                {msg.mediaType === 'video' ? (
                                  <>
                                    <video
                                      src={src}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="max-h-60 w-full object-cover"
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                                      <span className="w-11 h-11 rounded-full bg-black/65 text-white flex items-center justify-center">
                                        <Play className="w-5 h-5 fill-white ml-0.5" />
                                      </span>
                                    </span>
                                  </>
                                ) : (
                                  <img
                                    src={src}
                                    alt="Shared in chat"
                                    referrerPolicy="no-referrer"
                                    className="max-h-64 w-full object-cover"
                                  />
                                )}
                              </button>
                            ) : null}

                            {msg.text && (
                              <p className="text-sm leading-snug whitespace-pre-wrap break-words">
                                {msg.text}
                              </p>
                            )}

                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                                mine ? 'text-emerald-100' : 'text-slate-400'
                              }`}
                            >
                              {isStarred && <Star className="w-2.5 h-2.5 fill-current text-amber-300" />}
                              {msg.editedAt && <span className="italic">edited</span>}
                              <span>{formatChatTime(msg.createdAt)}</span>
                              {mine && (
                                <CheckCheck
                                  className={`w-3.5 h-3.5 ${
                                    isReadByOther ? 'text-sky-300' : 'opacity-75'
                                  }`}
                                />
                              )}
                            </div>
                          </div>

                          {/* Reaction Badges */}
                          {reactionEntries.length > 0 && (
                            <div
                              className={`mt-1 flex flex-wrap gap-1 ${
                                mine ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              {reactionEntries.map(([emoji, uids]) => {
                                const mineReacted = uids.includes(currentUser.uid);
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReact(msg, emoji)}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border shadow-sm transition-colors ${
                                      mineReacted
                                        ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-white dark:bg-[#202c33] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    <span>{emoji}</span>
                                    <span className="text-[10px] font-semibold tabular-nums">
                                      {uids.length}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Reply / Edit Bar */}
            {(replyTo || editingMsg) && (
              <div className="px-4 py-2 bg-white dark:bg-[#111b21] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0 border-l-4 border-emerald-600 pl-2.5">
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {editingMsg ? editingMsg.text : replyTo?.text || replyTo?.mediaType}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setEditingMsg(null);
                    if (editingMsg) setDraftText('');
                  }}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Pending Attachment Preview + Chunk Upload Progress */}
            {pendingPreview && (
              <div className="px-4 py-2 bg-white dark:bg-[#111b21] border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {pendingFile?.type.startsWith('video/') ||
                    /\.(mp4|mov|webm|mkv|avi|3gp|m4v)$/i.test(pendingFile?.name || '') ? (
                      <div className="w-14 h-12 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                        <VideoIcon className="w-5 h-5" />
                      </div>
                    ) : pendingFile?.type.startsWith('audio/') ? (
                      <div className="w-14 h-12 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                        <Mic className="w-5 h-5" />
                      </div>
                    ) : (
                      <img
                        src={pendingPreview}
                        alt="Attachment preview"
                        className="w-14 h-12 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                        Ready: <strong>{pendingFile?.name}</strong>
                      </p>
                      {pendingFile && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {(pendingFile.size / (1024 * 1024)).toFixed(1)} MB · Chunked upload
                        </p>
                      )}
                    </div>
                  </div>
                  {!sending && (
                    <button
                      type="button"
                      onClick={clearPendingFile}
                      aria-label="Remove attachment"
                      className="p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {uploadPercent !== null && (
              <div className="px-4 py-1.5 bg-white dark:bg-[#111b21] border-t border-slate-100 dark:border-slate-800 space-y-1">
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-150"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {uploadPercent < 100 ? `Uploading securely... ${uploadPercent}%` : 'Finishing...'}
                </p>
              </div>
            )}

            {error && (
              <p className="px-4 py-1.5 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-t border-red-200 dark:border-red-900">
                {error}
              </p>
            )}

            {/* Quick Emoji Picker */}
            {showEmojiPicker && (
              <div className="px-3 py-2 bg-white dark:bg-[#111b21] border-t border-slate-200 dark:border-slate-800 grid grid-cols-8 sm:grid-cols-12 gap-1">
                {COMPOSER_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setDraftText((d) => `${d}${em}`)}
                    className="h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-lg flex items-center justify-center"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Composer */}
            {isRecording ? (
              <div className="p-2.5 sm:p-3 bg-white dark:bg-[#111b21] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={cancelVoiceRecord}
                  className="h-10 px-3 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-mono text-sm font-semibold tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  <span>Recording {formatDuration(recordingSec)}</span>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceRecord}
                  aria-label="Stop and send voice note"
                  className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shrink-0"
                >
                  <Square className="w-4 h-4 fill-white" />
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSend}
                className="p-2.5 sm:p-3 bg-white dark:bg-[#111b21] border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 sm:gap-2 shrink-0"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*"
                  onChange={(e) => {
                    handleSelectFile(e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  aria-label="Emoji picker"
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach photo, video, or audio"
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  {pendingFile ? <ImageIcon className="w-5 h-5 text-emerald-600" /> : <Paperclip className="w-5 h-5" />}
                </button>
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 h-11 px-4 text-sm bg-slate-100 dark:bg-[#2a3942] text-slate-900 dark:text-white rounded-full focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-600 outline-none"
                />
                {draftText.trim() || pendingFile || editingMsg ? (
                  <button
                    type="submit"
                    disabled={sending || (!draftText.trim() && !pendingFile)}
                    aria-label="Send message"
                    className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void startVoiceRecord()}
                    aria-label="Record voice note"
                    className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                )}
              </form>
            )}
          </>
        )}
      </section>

      {/* Media Zoom Viewer */}
      {zoomMedia && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomMedia(null)}
        >
          <button
            type="button"
            onClick={() => setZoomMedia(null)}
            aria-label="Close preview"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          {zoomMedia.type === 'video' ? (
            <video
              src={zoomMedia.url}
              controls
              autoPlay
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] max-w-full rounded-xl"
            />
          ) : (
            <img
              src={zoomMedia.url}
              alt="Full preview"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] max-w-full rounded-xl object-contain"
            />
          )}
        </div>
      )}
    </div>
  );
}
