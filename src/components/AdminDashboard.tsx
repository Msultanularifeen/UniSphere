import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Copy,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  DEPARTMENTS,
  formatRelativeTime,
  formatShortDate,
  roleLabel,
  safeImageUrl,
  sectionLabel,
  SEMESTERS,
  type AllowlistEntry,
  type AppSettings,
  type AssignableRole,
  type MemoryPost,
  type PasswordResetRequest,
  type SectionType,
  type UserProfile,
} from '../types/models';
import { UserAvatar } from './UserAvatar';

interface AdminDashboardProps {
  currentUser: UserProfile;
  incomingResetRequest?: PasswordResetRequest | null;
  onPendingResetsChange?: (count: number) => void;
  onDeveloperPhotoChange?: (url: string) => void;
  onOpenMemory: (memory: MemoryPost) => void;
  onDeleteMemory: (memory: MemoryPost) => Promise<void>;
  onDataChanged: () => void;
}

type AdminTab = 'overview' | 'resets' | 'allowlist' | 'profiles' | 'moderation';

interface IssuedCredential {
  userName: string;
  phone: string;
  tempPassword: string;
}

export function AdminDashboard({
  currentUser,
  incomingResetRequest,
  onPendingResetsChange,
  onDeveloperPhotoChange,
  onOpenMemory,
  onDeleteMemory,
  onDataChanged,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [allowlist, setAllowlist] = useState<AllowlistEntry[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [memories, setMemories] = useState<MemoryPost[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [settings, setSettings] = useState<AppSettings>({ requireAllowlist: false });
  const [totalMessages, setTotalMessages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // One-time temporary password display modal
  const [issuedCred, setIssuedCred] = useState<IssuedCredential | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);
  const [resettingKey, setResettingKey] = useState('');

  // Settings saving & developer photo upload
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingDevPhoto, setUploadingDevPhoto] = useState(false);
  const devPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Single allowlist form
  const [newRoll, setNewRoll] = useState('');
  const [newRole, setNewRole] = useState<AssignableRole>('boy');
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState<string>(DEPARTMENTS[0]);
  const [newSemester, setNewSemester] = useState<string>(SEMESTERS[0]);
  const [newBatch, setNewBatch] = useState('');
  const [savingRoll, setSavingRoll] = useState(false);

  // Bulk import
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkDefaultRole, setBulkDefaultRole] = useState<AssignableRole>('boy');
  const [importingBulk, setImportingBulk] = useState(false);

  // Filters
  const [allowSearch, setAllowSearch] = useState('');
  const [allowRoleFilter, setAllowRoleFilter] = useState<'all' | AssignableRole>('all');
  const [profileSearch, setProfileSearch] = useState('');
  const [selectedProfile, setSelectedProfile] = useState<UserProfile | null>(null);
  const [modSearch, setModSearch] = useState('');
  const [modSection, setModSection] = useState<'all' | SectionType>('all');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminOverview();
      setAllowlist(res.allowlist);
      setProfiles(res.profiles);
      setMemories(res.memories);
      setResetRequests(res.resetRequests || []);
      setSettings(res.settings || { requireAllowlist: false });
      setTotalMessages(res.totalMessages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  // Append incoming SSE reset requests in real time
  useEffect(() => {
    if (!incomingResetRequest) return;
    setResetRequests((prev) => {
      if (prev.some((r) => r.id === incomingResetRequest.id)) return prev;
      return [incomingResetRequest, ...prev];
    });
  }, [incomingResetRequest]);

  const pendingResets = useMemo(
    () => resetRequests.filter((r) => r.status === 'pending').length,
    [resetRequests]
  );

  useEffect(() => {
    onPendingResetsChange?.(pendingResets);
  }, [pendingResets, onPendingResetsChange]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 3500);
  };

  const handleToggleAllowlist = async () => {
    setSavingSettings(true);
    setError('');
    try {
      const next = !settings.requireAllowlist;
      const res = await api.updateAdminSettings({ requireAllowlist: next });
      setSettings(res.settings);
      flash(
        res.settings.requireAllowlist
          ? 'Only pre-approved roll numbers can register now.'
          : 'Open signup enabled — anyone with a unique roll & phone can join.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update setting.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDevPhotoUpload = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file for your developer photo.');
      return;
    }
    setUploadingDevPhoto(true);
    setError('');
    try {
      const uploaded = await api.uploadAvatar(file);
      const res = await api.updateAdminSettings({
        developerPhotoURL: uploaded.mediaUrl,
        developerAvatarFileId: uploaded.fileId,
      });
      setSettings(res.settings);
      onDeveloperPhotoChange?.(res.settings.developerPhotoURL || '');
      flash('Developer photo updated across intro and credits.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update developer photo.');
    } finally {
      setUploadingDevPhoto(false);
      if (devPhotoInputRef.current) devPhotoInputRef.current.value = '';
    }
  };

  const handleRemoveDevPhoto = async () => {
    setUploadingDevPhoto(true);
    setError('');
    try {
      const res = await api.updateAdminSettings({ developerPhotoURL: '' });
      setSettings(res.settings);
      onDeveloperPhotoChange?.('');
      flash('Developer photo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove developer photo.');
    } finally {
      setUploadingDevPhoto(false);
    }
  };

  const handleResolveReset = async (reqItem: PasswordResetRequest) => {
    setResettingKey(reqItem.id);
    setError('');
    try {
      const res = await api.resolveResetRequest(reqItem.id);
      setResetRequests((prev) =>
        prev.map((r) => (r.id === reqItem.id ? res.request : r))
      );
      setIssuedCred({
        userName: res.userName,
        phone: res.phone,
        tempPassword: res.tempPassword,
      });
      setCopiedCred(false);
      flash(`Temporary password ready for ${res.userName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setResettingKey('');
    }
  };

  const handleDismissReset = async (reqItem: PasswordResetRequest) => {
    try {
      await api.dismissResetRequest(reqItem.id);
      setResetRequests((prev) =>
        prev.map((r) => (r.id === reqItem.id ? { ...r, status: 'dismissed' } : r))
      );
      flash(`Dismissed request from ${reqItem.userName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss request.');
    }
  };

  const handleResetUserPassword = async (prof: UserProfile) => {
    setResettingKey(prof.uid);
    setError('');
    try {
      const res = await api.adminResetUserPassword(prof.uid);
      setIssuedCred({
        userName: res.userName,
        phone: res.phone,
        tempPassword: res.tempPassword,
      });
      setCopiedCred(false);
      flash(`New temporary password issued for ${res.userName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setResettingKey('');
    }
  };

  const handleCopyTempPass = async () => {
    if (!issuedCred) return;
    try {
      const digits = issuedCred.phone.replace(/\D/g, '');
      await navigator.clipboard.writeText(
        digits
          ? `p_${digits}@users.unisphere.app`
          : issuedCred.phone || issuedCred.userName
      );
      setCopiedCred(true);
      setTimeout(() => setCopiedCred(false), 2500);
    } catch {
      // Fallback: user can copy manually from box
    }
  };

  const handleAddRoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRoll(true);
    setError('');
    try {
      const res = await api.addAllowlist({
        rollNumber: newRoll,
        role: newRole,
        expectedName: newName,
        department: newDept,
        semester: newRole === 'teacher' ? 'Faculty' : newSemester,
        batch: newBatch,
      });
      setAllowlist((prev) => [res.entry, ...prev]);
      setNewRoll('');
      setNewName('');
      setNewBatch('');
      flash(`Added ${res.entry.rollNumber} (${roleLabel(res.entry.role)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add roll number.');
    } finally {
      setSavingRoll(false);
    }
  };

  const handleBulkImport = async () => {
    setImportingBulk(true);
    setError('');
    try {
      const res = await api.bulkAllowlist(bulkText, bulkDefaultRole);
      setAllowlist((prev) => [...res.added, ...prev]);
      setBulkText('');
      setShowBulk(false);
      flash(`Imported ${res.added.length} roll numbers.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImportingBulk(false);
    }
  };

  const handleDeleteRoll = async (entry: AllowlistEntry) => {
    try {
      await api.deleteAllowlist(entry.normalizedRoll);
      setAllowlist((prev) => prev.filter((a) => a.normalizedRoll !== entry.normalizedRoll));
      flash(`Removed ${entry.rollNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove roll.');
    }
  };

  const handleReleaseRoll = async (entry: AllowlistEntry) => {
    try {
      const res = await api.releaseAllowlist(entry.normalizedRoll);
      setAllowlist((prev) =>
        prev.map((a) => (a.normalizedRoll === entry.normalizedRoll ? res.entry : a))
      );
      flash(`Released ${entry.rollNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to release lock.');
    }
  };

  const handleDeleteUser = async (prof: UserProfile) => {
    try {
      await api.deleteUser(prof.uid);
      setProfiles((prev) => prev.filter((p) => p.uid !== prof.uid));
      setSelectedProfile(null);
      onDataChanged();
      flash(`Removed account ${prof.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete user.');
    }
  };

  const handleDeletePost = async (m: MemoryPost) => {
    await onDeleteMemory(m);
    setMemories((prev) => prev.filter((item) => item.id !== m.id));
    flash(`Deleted "${m.title}".`);
  };

  const filteredAllowlist = useMemo(() => {
    const q = allowSearch.trim().toLowerCase();
    return allowlist.filter((item) => {
      if (allowRoleFilter !== 'all' && item.role !== allowRoleFilter) return false;
      if (!q) return true;
      return (
        item.rollNumber.toLowerCase().includes(q) ||
        item.expectedName.toLowerCase().includes(q) ||
        item.batch.toLowerCase().includes(q)
      );
    });
  }, [allowlist, allowSearch, allowRoleFilter]);

  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.rollNumber.toLowerCase().includes(q) ||
        (p.phone || '').includes(q) ||
        p.batch.toLowerCase().includes(q)
    );
  }, [profiles, profileSearch]);

  const filteredMod = useMemo(() => {
    const q = modSearch.trim().toLowerCase();
    return memories.filter((m) => {
      if (modSection !== 'all' && m.section !== modSection) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q) ||
        m.ownerName.toLowerCase().includes(q) ||
        m.ownerRoll.toLowerCase().includes(q)
      );
    });
  }, [memories, modSearch, modSection]);

  const boys = profiles.filter((p) => p.role === 'boy').length;
  const girls = profiles.filter((p) => p.role === 'girl').length;
  const teachers = profiles.filter((p) => p.role === 'teacher').length;
  const claimedCount = allowlist.filter((a) => a.claimed).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Admin Dashboard</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Sole owner control panel for student profiles, password reset notifications, roll
            rules, and moderation.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          {(
            [
              ['overview', 'Overview'],
              ['resets', 'Reset Requests'],
              ['allowlist', 'Roll Allowlist'],
              ['profiles', 'Profiles'],
              ['moderation', 'Moderation'],
            ] as Array<[AdminTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`relative px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === key
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{label}</span>
              {key === 'resets' && pendingResets > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {pendingResets}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 text-sm text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-2.5">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <p className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}

      {/* One-time issued temporary password card */}
      {issuedCred && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                <KeyRound className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Password reset instructions
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIssuedCred(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              For security, UniSphere never stores plain passwords. To set a new password for{' '}
              <strong>{issuedCred.userName}</strong>, open{' '}
              <strong>Firebase Console → Authentication → Users</strong>, find their account below,
              and update their password there.
            </p>

            <div className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-500 dark:text-slate-400">Mobile</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {issuedCred.phone || 'Not provided'}
                </span>
              </div>
              {issuedCred.phone.replace(/\D/g, '') && (
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Auth Email</span>
                  <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400 select-all break-all">
                    p_{issuedCred.phone.replace(/\D/g, '')}@users.unisphere.app
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {issuedCred.tempPassword}
                </span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyTempPass()}
                className="flex-1 h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                {copiedCred ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedCred ? 'Copied!' : 'Copy Auth email'}
              </button>
              <button
                type="button"
                onClick={() => setIssuedCred(null)}
                className="h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading admin panel...</p>
      ) : tab === 'overview' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Members</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {profiles.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {boys} boys · {girls} girls · {teachers} teachers
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Reset Requests
              </p>
              <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {pendingResets}
              </p>
              <button
                type="button"
                onClick={() => setTab('resets')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline mt-1"
              >
                {pendingResets > 0 ? 'Review pending requests' : 'All caught up'}
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Posts</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {memories.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {memories.filter((m) => m.mediaType === 'video').length} videos ·{' '}
                {memories.filter((m) => m.mediaType === 'image').length} photos
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Chat Messages
              </p>
              <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {totalMessages}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Across rooms &amp; DMs
              </p>
            </div>
          </div>

          {/* Signup Policy Toggle */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Signup access mode
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {settings.requireAllowlist
                  ? 'Strict mode: only roll numbers added in Roll Allowlist can sign up.'
                  : 'Open signup: everyone can register with a unique roll number, unique phone, and profile picture.'}
              </p>
            </div>
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleToggleAllowlist()}
              className={`h-11 px-5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                settings.requireAllowlist
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {savingSettings
                ? 'Saving...'
                : settings.requireAllowlist
                  ? 'Allowlist Only (On)'
                  : 'Open Signup (Active)'}
            </button>
          </div>

          {/* Developer Photo & Branding */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative w-16 h-16 rounded-full overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center font-bold text-lg shrink-0 ring-2 ring-slate-200 dark:ring-slate-700">
                {safeImageUrl(settings.developerPhotoURL || '') ? (
                  <img
                    src={safeImageUrl(settings.developerPhotoURL || '')}
                    alt="Muhammad Sultan Ul Arifeen"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>MS</span>
                )}
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Developer photo &amp; branding
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Shown beside <strong className="text-slate-900 dark:text-white">Muhammad Sultan Ul Arifeen</strong> (BS Physics · Batch 2024) in the intro, Contact Developer card, and credits.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={devPhotoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleDevPhotoUpload(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingDevPhoto}
                onClick={() => devPhotoInputRef.current?.click()}
                className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                {uploadingDevPhoto
                  ? 'Uploading...'
                  : settings.developerPhotoURL
                    ? 'Change photo'
                    : 'Upload photo'}
              </button>
              {settings.developerPhotoURL && (
                <button
                  type="button"
                  disabled={uploadingDevPhoto}
                  onClick={() => void handleRemoveDevPhoto()}
                  className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-sm text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-semibold text-slate-900 dark:text-white">Auto-clearing sample posts</p>
            <p>
              Sample posts fill the feed only while no real student uploads exist. The moment any
              student or teacher uploads a real photo or video, all sample items are automatically
              deleted.
            </p>
            <p className="text-xs text-slate-500 pt-1 tabular-nums">
              Allowlist claimed: {claimedCount}/{allowlist.length} · Passwords stored securely with
              salted scrypt hashes.
            </p>
          </div>
        </div>
      ) : tab === 'resets' ? (
        <div className="space-y-4">
          {resetRequests.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-14 text-center">
              <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No password reset requests yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                When a student clicks &ldquo;Forgot password?&rdquo;, you&apos;ll receive an instant
                alert right here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {resetRequests.map((reqItem) => {
                const isPending = reqItem.status === 'pending';
                return (
                  <div
                    key={reqItem.id}
                    className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isPending
                        ? 'border-rose-200 dark:border-rose-900/70'
                        : 'border-slate-200 dark:border-slate-800 opacity-75'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {reqItem.userName}
                        </p>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                            isPending
                              ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              : reqItem.status === 'resolved'
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {reqItem.status}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                        {reqItem.rollNumber} · {reqItem.phone} ·{' '}
                        {formatRelativeTime(reqItem.createdAt)}
                      </p>
                      {reqItem.note && (
                        <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-1.5 mt-1">
                          &ldquo;{reqItem.note}&rdquo;
                        </p>
                      )}
                    </div>

                    {isPending && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={resettingKey === reqItem.id}
                          onClick={() => void handleResolveReset(reqItem)}
                          className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {resettingKey === reqItem.id ? 'Generating...' : 'Reset & Share Password'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDismissReset(reqItem)}
                          className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'allowlist' ? (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Add approved roll number
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pre-assigned roll numbers lock a user&apos;s group automatically on signup.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulk((v) => !v)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                {showBulk ? 'Hide bulk import' : 'Bulk paste import'}
              </button>
            </div>

            {showBulk ? (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  One per line:{' '}
                  <span className="font-mono">ROLL, boy|girl|teacher, Name, Dept, Batch</span>
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Default group:</span>
                  <select
                    value={bulkDefaultRole}
                    onChange={(e) => setBulkDefaultRole(e.target.value as AssignableRole)}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="boy">Boy</option>
                    <option value="girl">Girl</option>
                    <option value="teacher">Teacher</option>
                  </select>
                </div>
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={
                    'CS-2026-001, boy, Hamza Tariq, CS, 2026\nCS-2026-002, girl, Ayesha Khan, CS, 2026'
                  }
                  className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <button
                  type="button"
                  disabled={importingBulk || !bulkText.trim()}
                  onClick={() => void handleBulkImport()}
                  className="h-10 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl"
                >
                  {importingBulk ? 'Importing...' : 'Import list'}
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleAddRoll}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <input
                  type="text"
                  required
                  value={newRoll}
                  onChange={(e) => setNewRoll(e.target.value)}
                  placeholder="Roll (CS-2026-014)"
                  className="h-10 px-3 text-sm font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AssignableRole)}
                  className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="boy">Boy</option>
                  <option value="girl">Girl</option>
                  <option value="teacher">Teacher</option>
                </select>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name (optional)"
                  className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <select
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                  className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
                {newRole === 'teacher' ? (
                  <div className="h-10 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center">
                    Faculty / Teacher
                  </div>
                ) : (
                  <select
                    value={newSemester}
                    onChange={(e) => setNewSemester(e.target.value)}
                    className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {SEMESTERS.map((sem) => (
                      <option key={sem} value={sem}>
                        {sem}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={newBatch}
                  onChange={(e) => setNewBatch(e.target.value)}
                  placeholder="Batch (2026)"
                  className="h-10 px-3 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={savingRoll}
                  className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg lg:col-span-2"
                >
                  <Plus className="w-4 h-4" />
                  Add Roll Number
                </button>
              </form>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 items-center justify-between">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="search"
                value={allowSearch}
                onChange={(e) => setAllowSearch(e.target.value)}
                placeholder="Search roll number or name..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <select
              value={allowRoleFilter}
              onChange={(e) => setAllowRoleFilter(e.target.value as 'all' | AssignableRole)}
              className="h-10 px-3 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All groups</option>
              <option value="boy">Boys</option>
              <option value="girl">Girls</option>
              <option value="teacher">Teachers</option>
            </select>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Roll Number</th>
                  <th className="py-3 px-4">Group</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAllowlist.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      No roll numbers added yet.
                    </td>
                  </tr>
                ) : (
                  filteredAllowlist.map((entry) => (
                    <tr key={entry.normalizedRoll}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {entry.rollNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {roleLabel(entry.role)}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {entry.expectedName || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {entry.batch || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {entry.claimed ? 'Claimed' : 'Available'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {entry.claimed ? (
                          <button
                            type="button"
                            onClick={() => void handleReleaseRoll(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-md"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            Release
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRoll(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'profiles' ? (
        <div className="space-y-5">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="search"
              value={profileSearch}
              onChange={(e) => setProfileSearch(e.target.value)}
              placeholder="Search name, roll, phone, or batch..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          {filteredProfiles.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 text-center">
              <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No profiles found.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProfiles.map((prof) => {
                const count = memories.filter((m) => m.ownerUid === prof.uid).length;
                return (
                  <button
                    key={prof.uid}
                    type="button"
                    onClick={() => setSelectedProfile(prof)}
                    className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-2xl p-4 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        uid={prof.uid}
                        name={prof.name}
                        photoURL={prof.photoURL}
                        className="w-11 h-11"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {prof.name}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {prof.rollNumber} · {roleLabel(prof.role)}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums truncate">
                      {prof.department || '—'}
                      {prof.semester ? ` · ${prof.semester}` : ''} · Batch {prof.batch || '—'} ·{' '}
                      {count} uploads
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {selectedProfile && (
            <div
              className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedProfile(null);
              }}
            >
              <div className="w-full max-w-2xl max-h-[86vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      uid={selectedProfile.uid}
                      name={selectedProfile.name}
                      photoURL={selectedProfile.photoURL}
                      className="w-12 h-12"
                    />
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                        {selectedProfile.name}
                      </h3>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                        {selectedProfile.rollNumber} · {roleLabel(selectedProfile.role)} ·{' '}
                        {selectedProfile.phone}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedProfile(null)}
                    className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4">
                  <div className="grid grid-cols-3 gap-3 text-sm pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Department</p>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {selectedProfile.department || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Semester</p>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {selectedProfile.semester || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Batch</p>
                      <p className="font-mono font-medium text-slate-900 dark:text-white">
                        {selectedProfile.batch || '—'}
                      </p>
                    </div>
                  </div>

                  {selectedProfile.uid !== currentUser.uid && (
                    <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-blue-900 dark:text-blue-200">
                        Need to help this member get back in? Issue a one-time temporary password
                        to share privately.
                      </p>
                      <button
                        type="button"
                        disabled={resettingKey === selectedProfile.uid}
                        onClick={() => void handleResetUserPassword(selectedProfile)}
                        className="h-9 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {resettingKey === selectedProfile.uid
                          ? 'Generating...'
                          : 'Reset & Share Password'}
                      </button>
                    </div>
                  )}

                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                      Uploads ({memories.filter((m) => m.ownerUid === selectedProfile.uid).length})
                    </p>
                    <div className="space-y-2">
                      {memories
                        .filter((m) => m.ownerUid === selectedProfile.uid)
                        .map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center gap-3 border border-slate-200 dark:border-slate-800 rounded-xl p-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProfile(null);
                                onOpenMemory(m);
                              }}
                              className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0"
                            >
                              {m.mediaType === 'video' ? (
                                <video
                                  src={safeImageUrl(m.mediaUrl)}
                                  muted
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <img
                                  src={safeImageUrl(m.mediaUrl)}
                                  alt={m.title}
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {m.title}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {sectionLabel(m.section)} · {formatShortDate(m.eventDate)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(m)}
                              className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>

                  {selectedProfile.uid !== currentUser.uid && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(selectedProfile)}
                        className="px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-950 rounded-lg"
                      >
                        Delete student account
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2.5 items-center justify-between">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="search"
                value={modSearch}
                onChange={(e) => setModSearch(e.target.value)}
                placeholder="Search title, location, uploader..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <select
              value={modSection}
              onChange={(e) => setModSection(e.target.value as 'all' | SectionType)}
              className="h-10 px-3 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All sections</option>
              <option value="collective">Collective</option>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
            </select>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Post</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Uploader</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMod.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      <Camera className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto mb-1" />
                      No uploads found.
                    </td>
                  </tr>
                ) : (
                  filteredMod.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenMemory(m)}
                          className="flex items-center gap-3 text-left"
                        >
                          <div className="w-14 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                            {m.mediaType === 'video' ? (
                              <video
                                src={safeImageUrl(m.mediaUrl)}
                                muted
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <img
                                src={safeImageUrl(m.mediaUrl)}
                                alt={m.title}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
                              {m.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                              {m.location}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {sectionLabel(m.section)}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-slate-900 dark:text-white">{m.ownerName}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {m.ownerRoll}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatShortDate(m.eventDate)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
