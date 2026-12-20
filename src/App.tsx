/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Home,
  MessageCircle,
  Moon,
  PlaySquare,
  Plus,
  Search,
  Shield,
  Sun,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { api } from './lib/api';
import {
  DEVELOPER_INFO,
  getAllowedSections,
  roleLabel,
  safeImageUrl,
  sectionLabel,
  type ChatContact,
  type ChatMessage,
  type MemoryPost,
  type PasswordResetRequest,
  type SectionType,
  type UserProfile,
} from './types/models';
import { DeveloperModal } from './components/DeveloperModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { UniSphereLogo } from './components/UniSphereLogo';
import { IntroModal } from './components/IntroModal';
import { UserAvatar } from './components/UserAvatar';
import { StoriesStrip } from './components/StoriesStrip';
import { FeedPostCard } from './components/FeedPostCard';
import { VideosHub } from './components/VideosHub';
import { ChatHub } from './components/ChatHub';
import { ShareToChatModal } from './components/ShareToChatModal';
import { APIProvider } from '@vis.gl/react-google-maps';
import { UploadModal } from './components/UploadModal';
import { MemoryLightbox } from './components/MemoryLightbox';
import { AdminDashboard } from './components/AdminDashboard';
import { ProfileView } from './components/ProfileView';
import { FullscreenImageViewer } from './components/FullscreenImageViewer';
import { MemoryMapModal } from './components/MemoryMapModal';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

type AppTab = 'home' | 'videos' | 'chat' | 'admin' | 'profile';
type FeedScope = 'foryou' | 'samebatch' | 'latest' | SectionType;
type ThemeMode = 'light' | 'dark';

const THEME_KEY = 'unisphere_theme';
const INTRO_KEY = 'unisphere_intro_seen';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function getShouldShowIntro(): boolean {
  try {
    return !localStorage.getItem(INTRO_KEY);
  } catch {
    return false;
  }
}

function UniSphereApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [showIntro, setShowIntro] = useState<boolean>(getShouldShowIntro);
  const [showDeveloper, setShowDeveloper] = useState(false);
  const [developerPhotoURL, setDeveloperPhotoURL] = useState('');
  const [developerUid, setDeveloperUid] = useState('');

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [feedScope, setFeedScope] = useState<FeedScope>('foryou');
  const [searchQuery, setSearchQuery] = useState('');

  const [memories, setMemories] = useState<MemoryPost[]>([]);
  const [loadingMemories, setLoadingMemories] = useState(false);
  const [classmates, setClassmates] = useState<ChatContact[]>([]);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());

  const [incomingChatMsg, setIncomingChatMsg] = useState<ChatMessage | null>(null);
  const [updatedChatMsg, setUpdatedChatMsg] = useState<ChatMessage | null>(null);
  const [deletedChatMsg, setDeletedChatMsg] = useState<{ roomId: string; messageId: string } | null>(
    null
  );
  const [typingEvent, setTypingEvent] = useState<{
    roomId: string;
    uid: string;
    name: string;
    isTyping: boolean;
  } | null>(null);
  const [readEvent, setReadEvent] = useState<{ roomId: string; readerUid: string } | null>(null);
  const [pinnedEvent, setPinnedEvent] = useState<{ roomId: string; pinnedMessageId: string } | null>(
    null
  );
  const [chatTargetRoom, setChatTargetRoom] = useState<string>('');
  const [unreadChats, setUnreadChats] = useState(0);

  const [incomingResetRequest, setIncomingResetRequest] = useState<PasswordResetRequest | null>(
    null
  );
  const [pendingResets, setPendingResets] = useState(0);
  const [toast, setToast] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadVideoOnly, setUploadVideoOnly] = useState(false);
  const [selectedMemory, setSelectedMemory] = useState<MemoryPost | null>(null);
  const [fullscreenPhoto, setFullscreenPhoto] = useState<MemoryPost | null>(null);
  const [mapMemory, setMapMemory] = useState<MemoryPost | null>(null);
  const [shareMemory, setShareMemory] = useState<MemoryPost | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Sync Tailwind dark class + localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const closeIntro = useCallback(() => {
    setShowIntro(false);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(''), 4000);
  }, []);

  // Restore session silently via HttpOnly cookie -> in-memory Bearer token
  useEffect(() => {
    api
      .publicBrand()
      .then((b) => {
        setDeveloperPhotoURL(b.developerPhotoURL || '');
        setDeveloperUid(b.developerUid || '');
      })
      .catch(() => undefined);
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthReady(true));
  }, []);

  // Fetch initial pending reset count for Admin badge
  useEffect(() => {
    if (!user || user.role !== 'admin') {
      setPendingResets(0);
      return;
    }
    api
      .adminOverview()
      .then((res) => {
        const count = (res.resetRequests || []).filter((r) => r.status === 'pending').length;
        setPendingResets(count);
      })
      .catch(() => undefined);
  }, [user]);

  const loadMemories = useCallback(async () => {
    if (!user) return;
    setLoadingMemories(true);
    try {
      const res = await api.listMemories({
        scope: activeTab === 'videos' ? 'videos' : feedScope,
        q: searchQuery,
      });
      setMemories(res.memories);
    } catch (err) {
      console.error('Could not load posts:', err);
    } finally {
      setLoadingMemories(false);
    }
  }, [user, activeTab, feedScope, searchQuery]);

  const loadSidebarContacts = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.chatDirectory();
      setClassmates(res.contacts);
    } catch {
      // ignore sidebar fetch blip
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadMemories();
  }, [user, loadMemories]);

  useEffect(() => {
    if (!user) return;
    void loadSidebarContacts();
  }, [user, loadSidebarContacts]);

  // Real-time Server-Sent Events stream (chat messages, live posts, likes, presence, admin alerts)
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events', { withCredentials: true });

    es.addEventListener('presence', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { onlineUids?: string[] };
        setOnlineUids(new Set(data.onlineUids || []));
      } catch {
        // ignore
      }
    });

    es.addEventListener('memory:created', (ev) => {
      try {
        const created = JSON.parse((ev as MessageEvent).data) as MemoryPost;
        setMemories((prev) => (prev.some((m) => m.id === created.id) ? prev : [created, ...prev]));
      } catch {
        // ignore
      }
    });

    es.addEventListener('memory:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as MemoryPost;
        setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setSelectedMemory((prev) => (prev && prev.id === updated.id ? updated : prev));
      } catch {
        // ignore
      }
    });

    es.addEventListener('memory:deleted', (ev) => {
      try {
        const { id } = JSON.parse((ev as MessageEvent).data) as { id: string };
        setMemories((prev) => prev.filter((m) => m.id !== id));
        setSelectedMemory((prev) => (prev && prev.id === id ? null : prev));
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:message', (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as ChatMessage;
        setIncomingChatMsg(msg);
        if (msg.senderUid !== user.uid) {
          setUnreadChats((c) => c + 1);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:updated', (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as ChatMessage;
        setUpdatedChatMsg(msg);
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:deleted', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          roomId: string;
          messageId: string;
        };
        setDeletedChatMsg(data);
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:typing', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          roomId: string;
          uid: string;
          name: string;
          isTyping: boolean;
        };
        setTypingEvent(data);
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:read', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          roomId: string;
          readerUid: string;
        };
        setReadEvent(data);
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat:pinned', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          roomId: string;
          pinnedMessageId: string;
        };
        setPinnedEvent(data);
      } catch {
        // ignore
      }
    });

    es.addEventListener('admin:dev_message', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          roomId: string;
          senderName: string;
        };
        setUnreadChats((c) => c + 1);
        showToast(`New developer message from ${data.senderName}`);
      } catch {
        // ignore
      }
    });

    es.addEventListener('admin:reset_request', (ev) => {
      try {
        const reqItem = JSON.parse((ev as MessageEvent).data) as PasswordResetRequest;
        setIncomingResetRequest(reqItem);
        setPendingResets((c) => c + 1);
        showToast(`Password reset request from ${reqItem.userName}`);
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
    };
  }, [user, showToast]);

  useEffect(() => {
    if (activeTab === 'chat') {
      setUnreadChats(0);
    }
  }, [activeTab]);

  const handleToggleLike = async (memory: MemoryPost) => {
    const nextLiked = !memory.likedByMe;
    const delta = nextLiked ? 1 : -1;
    const optimistic = {
      ...memory,
      likedByMe: nextLiked,
      likesCount: Math.max(0, memory.likesCount + delta),
    };
    setMemories((prev) => prev.map((m) => (m.id === memory.id ? optimistic : m)));
    setSelectedMemory((prev) => (prev && prev.id === memory.id ? optimistic : prev));

    try {
      const res = await api.toggleLike(memory.id);
      setMemories((prev) => prev.map((m) => (m.id === memory.id ? res.memory : m)));
      setSelectedMemory((prev) => (prev && prev.id === memory.id ? res.memory : prev));
    } catch {
      setMemories((prev) => prev.map((m) => (m.id === memory.id ? memory : m)));
    }
  };

  const handleQuickComment = async (memory: MemoryPost, text: string) => {
    const res = await api.addComment(memory.id, text);
    setMemories((prev) => prev.map((m) => (m.id === memory.id ? res.memory : m)));
    setSelectedMemory((prev) => (prev && prev.id === memory.id ? res.memory : prev));
  };

  const handleDeleteMemory = async (memory: MemoryPost) => {
    await api.deleteMemory(memory.id);
    setMemories((prev) => prev.filter((m) => m.id !== memory.id));
    if (selectedMemory?.id === memory.id) setSelectedMemory(null);
  };

  const handleSignOut = async () => {
    await api.logout();
    setUser(null);
    setMemories([]);
    setClassmates([]);
    setUnreadChats(0);
    setPendingResets(0);
  };

  const allowedSections = useMemo(
    () => (user ? getAllowedSections(user.role) : []),
    [user]
  );

  const videos = useMemo(() => memories.filter((m) => m.mediaType === 'video'), [memories]);

  const myMemories = useMemo(
    () => (user ? memories.filter((m) => m.ownerUid === user.uid) : []),
    [memories, user]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f0f2f5] dark:bg-slate-950 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <UniSphereLogo size={54} animated />
          </div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            Opening UniSphere...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthGate
          theme={theme}
          onToggleTheme={toggleTheme}
          onShowIntro={() => setShowIntro(true)}
          onShowDeveloper={() => setShowDeveloper(true)}
          developerPhotoURL={developerPhotoURL}
          onAuthenticated={(loggedIn) => {
            setUser(loggedIn);
            setActiveTab(loggedIn.role === 'admin' ? 'admin' : 'home');
          }}
        />
        {showIntro && (
          <IntroModal
            onDone={closeIntro}
            developerPhotoURL={developerPhotoURL}
            onContactDeveloper={() => setShowDeveloper(true)}
          />
        )}
        {showDeveloper && (
          <DeveloperModal
            developerPhotoURL={developerPhotoURL}
            isSignedIn={false}
            onClose={() => setShowDeveloper(false)}
          />
        )}
      </>
    );
  }

  const isAdmin = user.role === 'admin';

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: string;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'videos', label: 'Videos', icon: PlaySquare },
    { id: 'chat', label: 'Chats', icon: MessageCircle, badge: unreadChats, badgeTone: 'bg-emerald-600' },
    ...(isAdmin
      ? [
          {
            id: 'admin' as AppTab,
            label: 'Admin',
            icon: Shield,
            badge: pendingResets,
            badgeTone: 'bg-rose-600',
          },
        ]
      : []),
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  const openDirectChat = (roomId: string) => {
    setChatTargetRoom(roomId);
    setActiveTab('chat');
  };

  const openDeveloperChat = async () => {
    const known = classmates.find((c) => c.isDeveloper || c.role === 'admin' || (developerUid && c.uid === developerUid));
    if (known) {
      openDirectChat(known.roomId);
      return;
    }
    try {
      const dir = await api.chatDirectory();
      setClassmates(dir.contacts);
      const dev = dir.contacts.find((c) => c.isDeveloper || c.role === 'admin');
      if (dev) {
        openDirectChat(dev.roomId);
      } else {
        setActiveTab('chat');
      }
    } catch {
      setActiveTab('chat');
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      {/* Google Maps Quota Warning Banner (non-blocking sticky bar) */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Live Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-lg flex items-center gap-2 whitespace-nowrap">
          <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 h-14 transition-colors">
        <div className="max-w-[1400px] h-full mx-auto px-3 sm:px-5 flex items-center justify-between gap-2.5 sm:gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2 shrink-0"
          >
            <UniSphereLogo size={32} />
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white hidden sm:inline">
              UniSphere
            </span>
          </button>

          {/* Search bar */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeTab !== 'home' && activeTab !== 'videos') setActiveTab('home');
              }}
              placeholder="Search posts, department, semester, batch..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-full focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          {/* Desktop Center/Right Nav */}
          <nav className="hidden md:flex items-center gap-1 shrink-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-11 px-3.5 rounded-xl inline-flex items-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full ${
                        item.badgeTone || 'bg-emerald-600'
                      } text-white text-[10px] font-bold flex items-center justify-center tabular-nums`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Upload CTA */}
            <button
              type="button"
              onClick={() => {
                setUploadVideoOnly(false);
                setUploadOpen(true);
              }}
              className="h-9 px-3 sm:px-4 rounded-full bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Post</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="flex-1 w-full max-w-[1400px] mx-auto sm:px-5 sm:py-5 pb-20 md:pb-10">
        {activeTab === 'chat' ? (
          <ChatHub
            currentUser={user}
            onlineUids={onlineUids}
            incomingMessage={incomingChatMsg}
            updatedMessage={updatedChatMsg}
            deletedMessageEvent={deletedChatMsg}
            typingEvent={typingEvent}
            readEvent={readEvent}
            pinnedEvent={pinnedEvent}
            initialRoomId={chatTargetRoom}
          />
        ) : activeTab === 'admin' && isAdmin ? (
          <div className="px-4 sm:px-0 py-4 sm:py-0">
            <AdminDashboard
              currentUser={user}
              incomingResetRequest={incomingResetRequest}
              onPendingResetsChange={setPendingResets}
              onDeveloperPhotoChange={setDeveloperPhotoURL}
              onOpenMemory={setSelectedMemory}
              onDeleteMemory={handleDeleteMemory}
              onDataChanged={() => void loadMemories()}
            />
          </div>
        ) : activeTab === 'profile' ? (
          <ProfileView
            profile={user}
            myMemories={myMemories}
            developerPhotoURL={developerPhotoURL}
            onProfileUpdated={setUser}
            onSignOut={() => void handleSignOut()}
            onShowIntro={() => setShowIntro(true)}
            onShowDeveloper={() => setShowDeveloper(true)}
            onOpenMemory={setSelectedMemory}
            onToggleLike={(m) => void handleToggleLike(m)}
            onQuickComment={handleQuickComment}
            onShareToChat={setShareMemory}
            onDeleteMemory={(m) => void handleDeleteMemory(m)}
          />
        ) : activeTab === 'videos' ? (
          <div className="space-y-4">
            <div className="px-4 sm:px-0 pt-3 sm:pt-0 flex items-center justify-between">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  Videos
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Watch full-length clips shared across your campus sections — no file-size cap.
                </p>
              </div>
            </div>
            <VideosHub
              videos={videos}
              onToggleLike={(m) => void handleToggleLike(m)}
              onOpenComments={setSelectedMemory}
              onOpenLocation={setMapMemory}
              onShareToChat={setShareMemory}
              onUploadVideo={() => {
                setUploadVideoOnly(true);
                setUploadOpen(true);
              }}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Sidebar (Desktop Only) */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-[76px] space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="w-full flex items-center gap-3 text-left"
                >
                  <UserAvatar
                    uid={user.uid}
                    name={user.name}
                    photoURL={user.photoURL}
                    className="w-11 h-11"
                    textClassName="text-sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {user.name}
                    </p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {user.rollNumber} · {roleLabel(user.role)}
                    </p>
                  </div>
                </button>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <button
                    type="button"
                    onClick={() => setFeedScope('foryou')}
                    className={`w-full px-3 py-2 rounded-xl text-left text-sm font-medium ${
                      feedScope === 'foryou'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    For You {user.batch ? `(Batch ${user.batch})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedScope('samebatch')}
                    className={`w-full px-3 py-2 rounded-xl text-left text-sm font-medium ${
                      feedScope === 'samebatch'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    My Batch Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedScope('latest')}
                    className={`w-full px-3 py-2 rounded-xl text-left text-sm font-medium ${
                      feedScope === 'latest'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    Latest Uploads
                  </button>
                  {allowedSections.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setFeedScope(sec)}
                      className={`w-full px-3 py-2 rounded-xl text-left text-sm font-medium ${
                        feedScope === sec
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sectionLabel(sec)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowDeveloper(true)}
                  className="w-full pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 text-left text-[11px] text-slate-400 dark:text-slate-500 hover:opacity-90 transition-opacity"
                >
                  {safeImageUrl(developerPhotoURL) ? (
                    <img
                      src={safeImageUrl(developerPhotoURL)}
                      alt={DEVELOPER_INFO.name}
                      className="w-9 h-9 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {DEVELOPER_INFO.initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[10px]">About &amp; Contact Dev</p>
                    <p className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {DEVELOPER_INFO.name}
                    </p>
                    <p className="text-[10px] text-blue-700 dark:text-sky-400 truncate">
                      {DEVELOPER_INFO.department} · {DEVELOPER_INFO.batch}
                    </p>
                  </div>
                </button>
              </div>
            </aside>

            {/* Center Social Feed */}
            <section className="lg:col-span-6 space-y-3 sm:space-y-4">
              {/* Stories Strip */}
              <StoriesStrip
                currentUser={user}
                memories={memories}
                onAddClick={() => {
                  setUploadVideoOnly(false);
                  setUploadOpen(true);
                }}
                onOpenMemory={setSelectedMemory}
              />

              {/* Quick Composer Bar */}
              <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
                <UserAvatar
                  uid={user.uid}
                  name={user.name}
                  photoURL={user.photoURL}
                  className="w-9 h-9"
                />
                <button
                  type="button"
                  onClick={() => {
                    setUploadVideoOnly(false);
                    setUploadOpen(true);
                  }}
                  className="flex-1 h-10 px-4 text-left text-sm text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-full transition-colors truncate"
                >
                  Share a photo or video, {user.name.split(' ')[0]}...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadVideoOnly(true);
                    setUploadOpen(true);
                  }}
                  aria-label="Upload video"
                  className="w-10 h-10 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0"
                >
                  <PlaySquare className="w-5 h-5" />
                </button>
              </div>

              {/* Feed Filter Chips */}
              <div className="px-3 sm:px-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    ['foryou', user.batch ? `For You · ${user.batch}` : 'For You'],
                    ['latest', 'Latest'],
                    ...allowedSections.map((s) => [s, sectionLabel(s)]),
                  ] as Array<[FeedScope, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFeedScope(key)}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      feedScope === key
                        ? 'bg-blue-700 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Posts Feed */}
              {loadingMemories ? (
                <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 p-6 space-y-3 animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                      <div className="h-2.5 bg-slate-200 dark:bg-slate-800 rounded w-1/4" />
                    </div>
                  </div>
                  <div className="aspect-[4/3] bg-slate-200 dark:bg-slate-800 rounded-xl" />
                </div>
              ) : memories.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 py-14 px-6 text-center">
                  <Camera className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {searchQuery ? 'No matching posts found' : 'No posts yet'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-5">
                    {searchQuery
                      ? 'Try searching a different location, batch, or student name.'
                      : 'Share the first campus photo or video with your batch.'}
                  </p>
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadVideoOnly(false);
                        setUploadOpen(true);
                      }}
                      className="h-10 px-5 rounded-full bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Share first post
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4">
                  {memories.map((memory) => (
                    <FeedPostCard
                      key={memory.id}
                      memory={memory}
                      currentUser={user}
                      onOpen={setSelectedMemory}
                      onOpenFullscreenPhoto={setFullscreenPhoto}
                      onOpenLocation={setMapMemory}
                      onToggleLike={(m) => void handleToggleLike(m)}
                      onQuickComment={handleQuickComment}
                      onShareToChat={setShareMemory}
                      onDelete={(m) => void handleDeleteMemory(m)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Right Sidebar: Quick Chat Contacts (Desktop Only) */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-[76px] space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Quick Chat</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Open all
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openDirectChat('group_collective')}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-emerald-700 text-white flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      Collective Campus Chat
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Everyone in one room
                    </p>
                  </div>
                </button>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-2 space-y-1">
                  {classmates.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2 px-1">
                      Classmates who join your section will show up here for instant messaging.
                    </p>
                  ) : (
                    classmates.slice(0, 8).map((c) => {
                      const online = onlineUids.has(c.uid) || Boolean(c.isOnline);
                      return (
                        <button
                          key={c.uid}
                          type="button"
                          onClick={() => openDirectChat(c.roomId)}
                          className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                        >
                          <div className="relative shrink-0">
                            <UserAvatar
                              uid={c.uid}
                              name={c.name}
                              photoURL={c.photoURL}
                              className="w-8 h-8"
                              textClassName="text-[10px]"
                            />
                            {online && (
                              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {c.name}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {c.batch ? `Batch ${c.batch}` : c.rollNumber}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 pb-safe transition-colors"
      >
        <div
          className={`grid items-center h-14 ${
            navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  active
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`absolute top-1.5 right-[22%] min-w-[16px] h-4 px-1 rounded-full ${
                      item.badgeTone || 'bg-emerald-600'
                    } text-white text-[9px] font-bold flex items-center justify-center tabular-nums`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {uploadOpen && (
        <UploadModal
          currentUser={user}
          videoOnly={uploadVideoOnly}
          onClose={() => setUploadOpen(false)}
          onUploaded={(createdList, clearedSamples) => {
            setMemories((prev) => {
              const withoutSamples = clearedSamples ? prev.filter((m) => !m.isSample) : prev;
              const existingIds = new Set(withoutSamples.map((m) => m.id));
              const fresh = createdList.filter((m) => !existingIds.has(m.id));
              return [...fresh.reverse(), ...withoutSamples];
            });
            if (clearedSamples && clearedSamples > 0) {
              showToast('Your real posts are live — sample posts were automatically cleared.');
            } else if (createdList.length > 1) {
              showToast(`${createdList.length} numbered posts published!`);
            } else {
              showToast('Post published!');
            }
          }}
        />
      )}

      {selectedMemory && (
        <MemoryLightbox
          memory={selectedMemory}
          currentUser={user}
          onClose={() => setSelectedMemory(null)}
          onToggleLike={(m) => void handleToggleLike(m)}
          onShareToChat={setShareMemory}
          onDelete={handleDeleteMemory}
          onOpenLocation={setMapMemory}
          onUpdated={(updated) => {
            setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
            setSelectedMemory(updated);
          }}
        />
      )}

      {fullscreenPhoto && fullscreenPhoto.mediaType !== 'video' && (
        <FullscreenImageViewer
          src={safeImageUrl(fullscreenPhoto.mediaUrl)}
          alt={fullscreenPhoto.title}
          subtitle={`${fullscreenPhoto.ownerName} · ${fullscreenPhoto.location}`}
          onClose={() => setFullscreenPhoto(null)}
        />
      )}

      {mapMemory && (
        <MemoryMapModal
          location={mapMemory.location}
          placeId={mapMemory.locationPlaceId}
          lat={mapMemory.locationLat}
          lng={mapMemory.locationLng}
          title={mapMemory.title}
          onClose={() => setMapMemory(null)}
        />
      )}

      {shareMemory && (
        <ShareToChatModal
          memory={shareMemory}
          onClose={() => setShareMemory(null)}
          onSent={(roomId) => {
            setChatTargetRoom(roomId);
          }}
        />
      )}

      {showIntro && (
        <IntroModal
          onDone={closeIntro}
          developerPhotoURL={developerPhotoURL}
          onContactDeveloper={() => setShowDeveloper(true)}
        />
      )}

      {showDeveloper && (
        <DeveloperModal
          developerPhotoURL={developerPhotoURL}
          isSignedIn
          isAdmin={isAdmin}
          onClose={() => setShowDeveloper(false)}
          onOpenChatWithDeveloper={() => void openDeveloperChat()}
        />
      )}
    </div>
  );
}

export default function App() {
  const inner = (
    <ErrorBoundary>
      <UniSphereApp />
    </ErrorBoundary>
  );

  if (!MAPS_API_KEY) return inner;

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="PK">
      {inner}
    </APIProvider>
  );
}
