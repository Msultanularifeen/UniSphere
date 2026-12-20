import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  MessageCircle,
  Moon,
  Phone,
  PlaySquare,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { api, type CheckRollResponse } from '../lib/api';
import {
  DEPARTMENTS,
  DEVELOPER_INFO,
  roleLabel,
  safeImageUrl,
  SEMESTERS,
  type AssignableRole,
  type UserProfile,
} from '../types/models';
import { UniSphereLogo } from './UniSphereLogo';

interface AuthGateProps {
  onAuthenticated: (user: UserProfile) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onShowIntro?: () => void;
  onShowDeveloper?: () => void;
  developerPhotoURL?: string;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'setup-admin';

export function AuthGate({
  onAuthenticated,
  theme,
  onToggleTheme,
  onShowIntro,
  onShowDeveloper,
  developerPhotoURL,
}: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [hasAdmin, setHasAdmin] = useState(true);
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [requireAllowlist, setRequireAllowlist] = useState(false);

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [name, setName] = useState('');
  const [department, setDepartment] = useState<string>(DEPARTMENTS[0]);
  const [semester, setSemester] = useState<string>(SEMESTERS[0]);
  const [batch, setBatch] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [selectedRole, setSelectedRole] = useState<AssignableRole>('boy');
  const [resetNote, setResetNote] = useState('');
  const [resetSentMessage, setResetSentMessage] = useState('');

  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarFileId, setAvatarFileId] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [checkingRoll, setCheckingRoll] = useState(false);
  const [rollCheck, setRollCheck] = useState<CheckRollResponse | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .authStatus()
      .then((res) => {
        if (!active) return;
        setHasAdmin(res.hasAdmin);
        setEnvAdminConfigured(res.envAdminConfigured);
        setRequireAllowlist(Boolean(res.requireAllowlist));
        if (!res.hasAdmin && !res.envAdminConfigured) {
          setMode('setup-admin');
          setName(DEVELOPER_INFO.name);
          setDepartment(DEVELOPER_INFO.department);
          setBatch(DEVELOPER_INFO.batch);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleAvatarPick = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick an image file for your profile photo.');
      return;
    }
    setError('');
    setUploadingAvatar(true);
    try {
      const res = await api.uploadAvatar(file);
      setAvatarUrl(res.mediaUrl);
      setAvatarFileId(res.fileId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload profile photo.');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login(phone, password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSentMessage('');
    if (!phone.trim() && !rollNumber.trim()) {
      setError('Enter your registered mobile number or roll number.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.requestReset({
        phone: phone.trim() || undefined,
        rollNumber: rollNumber.trim() || undefined,
        note: resetNote.trim() || undefined,
      });
      setResetSentMessage(
        res.message ||
          'Your reset request was sent to the admin. You will receive a temporary password shortly.'
      );
      setResetNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.bootstrapAdmin({
        name: name.trim() || DEVELOPER_INFO.name,
        phone,
        password,
        rollNumber: rollNumber.trim() || 'ADMIN-01',
        department: department.trim() || DEVELOPER_INFO.department,
        photoURL: avatarUrl || undefined,
        avatarFileId: avatarFileId || undefined,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckRoll = async () => {
    setError('');
    setRollCheck(null);
    if (!rollNumber.trim()) {
      setError('Enter your university roll number first.');
      return;
    }
    setCheckingRoll(true);
    try {
      const res = await api.checkRoll(rollNumber);
      setRollCheck(res);
      if (res.eligible) {
        if (res.expectedName && !name) setName(res.expectedName);
        if (res.department) setDepartment(res.department);
        if (res.semester) setSemester(res.semester);
        if (res.batch && !batch) setBatch(res.batch);
        if (res.role) setSelectedRole(res.role);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify roll number.');
    } finally {
      setCheckingRoll(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!rollCheck?.eligible) {
      setError('Check your roll number first before creating your account.');
      return;
    }
    const roleToUse: AssignableRole =
      rollCheck.fromAllowlist && rollCheck.role ? rollCheck.role : selectedRole;
    setSubmitting(true);
    try {
      const res = await api.register({
        rollNumber: rollCheck.rollNumber || rollNumber,
        name,
        phone,
        password,
        role: roleToUse,
        department,
        semester: roleToUse === 'teacher' ? 'Faculty' : semester,
        batch,
        photoURL: avatarUrl || undefined,
        avatarFileId: avatarFileId || undefined,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5] dark:bg-slate-950 flex flex-col lg:flex-row transition-colors">
      {/* Top-right floating theme & guide buttons */}
      <div className="fixed top-4 right-4 z-30 flex items-center gap-2">
        {onShowIntro && (
          <button
            type="button"
            onClick={onShowIntro}
            title="How UniSphere works"
            className="h-9 px-3 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur hover:bg-white dark:hover:bg-slate-800 shadow-sm"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Guide</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle light or dark theme"
          className="w-9 h-9 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center backdrop-blur hover:bg-white dark:hover:bg-slate-800 shadow-sm"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Desktop Visual Showcase Side */}
      <div className="hidden lg:flex lg:w-7/12 relative bg-slate-950 overflow-hidden flex-col justify-between p-12 text-white">
        <img
          src="/src/assets/images/hero_campus_trip_1797760613699.jpg"
          alt="University students together on campus overlook"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/60" />

        <div className="relative z-10">
          <UniSphereLogo size={42} showWordmark wordmarkClassName="text-white" animated />
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <h1
            className="text-5xl font-bold tracking-tight leading-[1.1]"
            style={{ textWrap: 'balance' }}
          >
            One private university hub for photos, videos, and class chat.
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Built for phones and laptops alike. Share moments from any day at university, watch
            full-length videos without size caps, and chat with your batchmates in real time.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15">
            <div className="space-y-1.5">
              <Users className="w-5 h-5 text-blue-400" />
              <p className="text-sm font-semibold">Batch Feed &amp; Stories</p>
              <p className="text-xs text-slate-300">Same-batch posts rise to the top.</p>
            </div>
            <div className="space-y-1.5">
              <PlaySquare className="w-5 h-5 text-rose-400" />
              <p className="text-sm font-semibold">Full-Quality Videos</p>
              <p className="text-xs text-slate-300">No file-size limit on photos or clips.</p>
            </div>
            <div className="space-y-1.5">
              <MessageCircle className="w-5 h-5 text-emerald-400" />
              <p className="text-sm font-semibold">Live Campus Chat</p>
              <p className="text-xs text-slate-300">Direct messages &amp; group rooms.</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between gap-4 text-xs text-slate-300">
          <span>
            Boys&apos; posts stay in Boys&apos; feed · Girls&apos; posts stay in Girls&apos; feed ·
            Collective is shared with both.
          </span>
          <button
            type="button"
            onClick={onShowDeveloper}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 text-slate-200 hover:text-white font-medium"
          >
            {safeImageUrl(developerPhotoURL || '') ? (
              <img
                src={safeImageUrl(developerPhotoURL || '')}
                alt={DEVELOPER_INFO.name}
                className="w-6 h-6 rounded-full object-cover ring-1 ring-white/40"
              />
            ) : (
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center ring-1 ring-white/30">
                {DEVELOPER_INFO.initials}
              </span>
            )}
            <span>
              {DEVELOPER_INFO.name} · {DEVELOPER_INFO.department} {DEVELOPER_INFO.batch}
            </span>
          </button>
        </div>
      </div>

      {/* Login / Register / Reset Panel (Mobile-First) */}
      <div className="flex-1 flex flex-col justify-center px-4 py-12 sm:px-8 lg:px-14">
        <div className="w-full max-w-md mx-auto">
          {/* Mobile Brand Header */}
          <div className="lg:hidden mb-6 text-center space-y-2">
            <div className="flex justify-center">
              <UniSphereLogo size={50} animated />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              UniSphere
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              University memories, videos &amp; class chat
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
            {/* Mode Switcher */}
            {hasAdmin || envAdminConfigured ? (
              mode !== 'forgot' ? (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className={`h-10 text-sm font-semibold rounded-lg transition-colors ${
                      mode === 'login'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className={`h-10 text-sm font-semibold rounded-lg transition-colors ${
                      mode === 'register'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              ) : (
                <div className="mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              )
            ) : (
              <div className="mb-6">
                <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 text-xs font-semibold mb-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Owner Setup (One-Time Only)</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Claim the sole Admin account
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Only one Admin account exists on UniSphere. Set your mobile number and password
                  now; after setup, this page locks permanently to Sign In &amp; Student Signup.
                </p>
              </div>
            )}

            {/* Shared hidden avatar input */}
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleAvatarPick(e.target.files?.[0] || null)}
              className="hidden"
            />

            {mode === 'setup-admin' ? (
              <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="relative w-14 h-14 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0 flex items-center justify-center text-slate-500 dark:text-slate-300 border-2 border-white dark:border-slate-600 shadow-sm"
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Admin preview" className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Profile photo (optional)
                    </p>
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      {uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Change photo' : 'Upload photo'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={DEVELOPER_INFO.name}
                    className="w-full h-12 px-3.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mobile number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-4" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+92 300 1234567"
                      className="w-full h-12 pl-10 pr-3.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-4" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full h-12 pl-10 pr-11 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1.5 w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Admin ID
                    </label>
                    <input
                      type="text"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="ADMIN-01"
                      className="w-full h-11 px-3 text-sm font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Department
                    </label>
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full h-11 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900"
                    >
                      <option value="Administration">Administration</option>
                      {DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || uploadingAvatar}
                  className="w-full h-12 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {submitting ? 'Setting up admin...' : 'Activate Admin & Enter'}
                </button>
              </form>
            ) : mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">Welcome back</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Sign in with your mobile number and password.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mobile number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-4" />
                    <input
                      type="tel"
                      required
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+92 300 1234567"
                      className="w-full h-12 pl-10 pr-3.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                        setResetSentMessage('');
                      }}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-4" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-12 pl-10 pr-11 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1.5 w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            ) : mode === 'forgot' ? (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Request password reset
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    Enter your registered mobile number or roll number. The admin will be notified
                    immediately and can share a fresh temporary password with you.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mobile number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Roll number (optional if mobile entered)
                  </label>
                  <input
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="CS-2026-014"
                    className="w-full h-11 px-3.5 text-sm font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Short note for admin (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={resetNote}
                    onChange={(e) => setResetNote(e.target.value)}
                    placeholder="e.g., Changed phone or forgot password"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                {resetSentMessage && (
                  <div className="flex items-start gap-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3.5 py-3 text-xs text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{resetSentMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {submitting ? 'Sending request...' : 'Notify Admin'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Join UniSphere
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {requireAllowlist
                      ? 'Verify your approved university roll number to get started.'
                      : 'Enter your unique university roll number to check availability.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    1. University roll number
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={rollNumber}
                      onChange={(e) => {
                        setRollNumber(e.target.value);
                        setRollCheck(null);
                      }}
                      placeholder="CS-2026-014"
                      className="flex-1 h-11 px-3 text-sm font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCheckRoll()}
                      disabled={checkingRoll}
                      className="h-11 px-4 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 disabled:opacity-50 rounded-xl whitespace-nowrap shrink-0"
                    >
                      {checkingRoll ? 'Checking...' : 'Check'}
                    </button>
                  </div>
                </div>

                {rollCheck && !rollCheck.eligible && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 rounded-xl px-3.5 py-2.5">
                    {rollCheck.reason}
                  </p>
                )}

                {rollCheck?.eligible && (
                  <>
                    <div className="flex items-start gap-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        {rollCheck.fromAllowlist && rollCheck.role ? (
                          <>
                            Verified <strong>{rollCheck.rollNumber}</strong> · Group:{' '}
                            <strong>{roleLabel(rollCheck.role)}</strong>
                          </>
                        ) : (
                          <>
                            <strong>{rollCheck.rollNumber}</strong> is available! Complete your
                            profile below.
                          </>
                        )}
                      </span>
                    </div>

                    {/* Profile Photo Upload */}
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="relative w-14 h-14 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0 flex items-center justify-center text-slate-500 dark:text-slate-300 border-2 border-white dark:border-slate-600 shadow-sm"
                      >
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt="Profile preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Camera className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Profile picture (optional)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Helps classmates recognize you in feeds &amp; chat
                        </p>
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={uploadingAvatar}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline mt-0.5"
                        >
                          {uploadingAvatar
                            ? 'Uploading...'
                            : avatarUrl
                              ? 'Change photo'
                              : 'Choose photo'}
                        </button>
                      </div>
                    </div>

                    {/* Group selector when open signup is allowed */}
                    {!rollCheck.fromAllowlist && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Your group
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(['boy', 'girl', 'teacher'] as AssignableRole[]).map((roleOption) => (
                            <button
                              key={roleOption}
                              type="button"
                              onClick={() => setSelectedRole(roleOption)}
                              className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                                selectedRole === roleOption
                                  ? 'bg-blue-700 text-white border-blue-700'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                              }`}
                            >
                              {roleLabel(roleOption)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Full name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full h-11 px-3.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Mobile number (unique, cannot be reused)
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+92 300 1234567"
                        className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                      />
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Department
                        </label>
                        <select
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full h-11 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                        >
                          {department &&
                            !(DEPARTMENTS as readonly string[]).includes(department) && (
                              <option value={department}>{department}</option>
                            )}
                          {DEPARTMENTS.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Batch / Year
                          </label>
                          <input
                            type="text"
                            value={batch}
                            onChange={(e) => setBatch(e.target.value)}
                            placeholder="2026"
                            className="w-full h-11 px-3 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900"
                          />
                        </div>
                        {(rollCheck.fromAllowlist && rollCheck.role
                          ? rollCheck.role
                          : selectedRole) !== 'teacher' ? (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Semester
                            </label>
                            <select
                              value={semester}
                              onChange={(e) => setSemester(e.target.value)}
                              className="w-full h-11 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900"
                            >
                              {semester &&
                                !(SEMESTERS as readonly string[]).includes(semester) && (
                                  <option value={semester}>{semester}</option>
                                )}
                              {SEMESTERS.map((sem) => (
                                <option key={sem} value={sem}>
                                  {sem}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Role
                            </label>
                            <div className="h-11 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center">
                              Faculty / Teacher
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Create password
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          className="w-full h-11 px-3.5 pr-11 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((s) => !s)}
                          aria-label={showPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1 w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || uploadingAvatar}
                      className="w-full h-12 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl transition-colors"
                    >
                      {submitting ? 'Creating account...' : 'Create Account'}
                    </button>
                  </>
                )}

                {error && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}
              </form>
            )}
          </div>

          <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
            Boys&apos; posts stay in Boys&apos; feed · Girls&apos; posts stay in Girls&apos; feed ·
            Collective posts appear in both
          </p>
          <button
            type="button"
            onClick={onShowDeveloper}
            className="mx-auto mt-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-400 transition-colors"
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
              Dev: <strong className="font-semibold">{DEVELOPER_INFO.name}</strong> ({DEVELOPER_INFO.department}{' '}
              {DEVELOPER_INFO.batch}) · Contact
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
