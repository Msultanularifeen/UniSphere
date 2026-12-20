import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, HelpCircle, KeyRound, LogOut } from 'lucide-react';
import { api } from '../lib/api';
import {
  DEPARTMENTS,
  DEVELOPER_INFO,
  roleLabel,
  safeImageUrl,
  SEMESTERS,
  type MemoryPost,
  type UserProfile,
} from '../types/models';
import { FeedPostCard } from './FeedPostCard';
import { UserAvatar } from './UserAvatar';

interface ProfileViewProps {
  profile: UserProfile;
  myMemories: MemoryPost[];
  developerPhotoURL?: string;
  onProfileUpdated: (next: UserProfile) => void;
  onSignOut: () => void;
  onShowIntro: () => void;
  onShowDeveloper?: () => void;
  onOpenMemory: (memory: MemoryPost) => void;
  onToggleLike: (memory: MemoryPost) => void;
  onQuickComment: (memory: MemoryPost, text: string) => Promise<void>;
  onShareToChat: (memory: MemoryPost) => void;
  onDeleteMemory: (memory: MemoryPost) => void;
}

export function ProfileView({
  profile,
  myMemories,
  developerPhotoURL,
  onProfileUpdated,
  onSignOut,
  onShowIntro,
  onShowDeveloper,
  onOpenMemory,
  onToggleLike,
  onQuickComment,
  onShareToChat,
  onDeleteMemory,
}: ProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [department, setDepartment] = useState(profile.department || DEPARTMENTS[0]);
  const [semester, setSemester] = useState(
    profile.semester || (profile.role === 'teacher' ? 'Faculty' : SEMESTERS[0])
  );
  const [batch, setBatch] = useState(profile.batch);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const res = await api.updateProfile({
        name,
        department,
        semester: profile.role === 'teacher' ? 'Faculty' : semester,
        batch,
      });
      onProfileUpdated(res.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Please choose an image file.');
      return;
    }
    setAvatarError('');
    setUploadingAvatar(true);
    try {
      const uploaded = await api.uploadAvatar(file);
      const updated = await api.updateProfile({
        photoURL: uploaded.mediaUrl,
        avatarFileId: uploaded.fileId,
      });
      onProfileUpdated(updated.user);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Could not update profile photo.');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassErr('');
    setPassMsg('');
    if (newPassword.length < 6) {
      setPassErr('New password must be at least 6 characters.');
      return;
    }
    setChangingPass(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      onProfileUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg('Your password has been updated.');
      setTimeout(() => setPassMsg(''), 3500);
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {profile.mustChangePassword && (
        <div className="mx-4 sm:mx-0 flex items-start gap-3 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            You signed in with a temporary password. Please set your own private password in the
            <strong> Change Password</strong> section below.
          </span>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <UserAvatar
                uid={profile.uid}
                name={profile.name}
                photoURL={profile.photoURL}
                className="w-16 h-16 ring-2 ring-slate-100 dark:ring-slate-800"
                textClassName="text-xl"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Change profile photo"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-blue-700 hover:bg-blue-800 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarChange(e.target.files?.[0] || null)}
                className="hidden"
              />
            </div>

            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{profile.name}</h1>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                {profile.rollNumber} · {roleLabel(profile.role)}
                {profile.department ? ` · ${profile.department}` : ''}
                {profile.semester ? ` · ${profile.semester}` : ''}
                {profile.batch ? ` · Batch ${profile.batch}` : ''}
              </p>
              {profile.phone && (
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {profile.phone}
                </p>
              )}
              {uploadingAvatar && (
                <p className="text-[11px] text-blue-700 dark:text-blue-400 mt-0.5">
                  Uploading photo...
                </p>
              )}
              {avatarError && (
                <p className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">{avatarError}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onShowIntro}
              className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl"
            >
              <HelpCircle className="w-4 h-4" />
              Replay Guide
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSave}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Display name"
            className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
          />
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
          >
            {department && !(DEPARTMENTS as readonly string[]).includes(department) && (
              <option value={department}>{department}</option>
            )}
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
          {profile.role === 'teacher' || profile.role === 'admin' ? (
            <div className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center">
              {profile.role === 'admin' ? 'Admin' : 'Faculty / Teacher'}
            </div>
          ) : (
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
            >
              {semester && !(SEMESTERS as readonly string[]).includes(semester) && (
                <option value={semester}>{semester}</option>
              )}
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              placeholder="Batch (2026)"
              className="flex-1 min-w-0 h-10 px-3 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
            />
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl whitespace-nowrap"
            >
              {saved ? <Check className="w-4 h-4" /> : saving ? '...' : 'Save'}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Change Password</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (6+ chars)"
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl"
            />
            <button
              type="submit"
              disabled={changingPass}
              className="h-10 px-4 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 disabled:opacity-50 rounded-xl"
            >
              {changingPass ? 'Updating...' : 'Update password'}
            </button>
          </div>
          {passMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">{passMsg}</p>
          )}
          {passErr && <p className="text-xs text-red-600 dark:text-red-400">{passErr}</p>}
        </form>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white px-4 sm:px-0 tabular-nums">
          Your posts ({myMemories.length})
        </h2>
        {myMemories.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            You haven&apos;t shared any posts yet.
          </div>
        ) : (
          myMemories.map((m) => (
            <FeedPostCard
              key={m.id}
              memory={m}
              currentUser={profile}
              onOpen={onOpenMemory}
              onToggleLike={onToggleLike}
              onQuickComment={onQuickComment}
              onShareToChat={onShareToChat}
              onDelete={onDeleteMemory}
            />
          ))
        )}
      </div>

      <button
        type="button"
        onClick={onShowDeveloper}
        className="mx-auto flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-400 pb-4 transition-colors"
      >
        {safeImageUrl(developerPhotoURL || '') ? (
          <img
            src={safeImageUrl(developerPhotoURL || '')}
            alt={DEVELOPER_INFO.name}
            className="w-5 h-5 rounded-full object-cover ring-1 ring-slate-300 dark:ring-slate-700"
          />
        ) : (
          <span className="w-5 h-5 rounded-full bg-blue-700 text-white text-[9px] font-bold flex items-center justify-center">
            {DEVELOPER_INFO.initials}
          </span>
        )}
        <span>
          Developer: <strong>{DEVELOPER_INFO.name}</strong> ({DEVELOPER_INFO.department} · Batch{' '}
          {DEVELOPER_INFO.batch}) · Contact
        </span>
      </button>
    </div>
  );
}
