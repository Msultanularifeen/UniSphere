export type UserRole = 'boy' | 'girl' | 'teacher' | 'admin';
export type AssignableRole = 'boy' | 'girl' | 'teacher';
export type SectionType = 'boys' | 'girls' | 'collective';
export type MediaType = 'image' | 'video' | 'audio';

export const DEVELOPER_INFO = {
  name: 'Muhammad Sultan Ul Arifeen',
  department: 'BS Physics',
  batch: '2024',
  shortName: 'Sultan Ul Arifeen',
  initials: 'MS',
  tagline: 'Creator & Lead Developer · UniSphere',
} as const;

export const DEFAULT_LOCATION_TEXT = 'F.G. Science Degree College for Men, Wah Cantt';

export const ROLL_PATTERN = /^[A-Z0-9_-]{2,32}$/;
export const PHONE_PATTERN = /^[0-9]{7,20}$/;

export const DEPARTMENTS: string[] = [
  'Computer Science',
  'BS Physics',
  'Software Engineering',
  'Information Technology',
  'Data Science',
  'Artificial Intelligence',
  'Cyber Security',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Business Administration (BBA)',
  'Mathematics',
  'Chemistry',
  'English',
  'Economics',
  'Biology',
  'Pharmacy',
  'Law',
  'Other',
];

export const SEMESTERS: string[] = [
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
  'Graduate / Alumni',
];

export interface UserProfile {
  uid: string;
  name: string;
  rollNumber: string;
  normalizedRoll: string;
  department: string;
  batch: string;
  semester?: string;
  role: UserRole;
  photoURL: string;
  mustChangePassword?: boolean;
  isOnline?: boolean;
  createdAt: string;
  phone?: string;
}

export interface AllowlistEntry {
  rollNumber: string;
  normalizedRoll: string;
  expectedName: string;
  department: string;
  batch: string;
  semester?: string;
  role: AssignableRole;
  claimed: boolean;
  claimedByUid: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PasswordResetRequest {
  id: string;
  userUid: string;
  userName: string;
  rollNumber: string;
  phone: string;
  note: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
  resolvedAt?: string;
}

export interface AppSettings {
  requireAllowlist: boolean;
  developerPhotoURL?: string;
}

export interface MemoryComment {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerRoll: string;
  ownerRole: UserRole;
  ownerPhotoURL?: string;
  text: string;
  createdAt: string;
}

export interface MemoryPost {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerRoll: string;
  ownerRole: UserRole;
  ownerBatch: string;
  ownerDepartment: string;
  ownerSemester?: string;
  ownerPhotoURL?: string;
  section: SectionType;
  mediaType: MediaType;
  mediaUrl: string;
  mediaFileId: string;
  title: string;
  caption: string;
  location: string;
  locationPlaceId?: string;
  locationLat?: number;
  locationLng?: number;
  eventDate: string;
  eventYear: string;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
  comments: MemoryComment[];
  isSameBatch?: boolean;
  isSameDept?: boolean;
  isSameSemester?: boolean;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatReplyRef {
  id: string;
  senderName: string;
  text: string;
  mediaType?: MediaType | '';
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderRoll: string;
  senderRole: UserRole;
  senderPhotoURL?: string;
  text: string;
  mediaUrl: string;
  mediaFileId: string;
  mediaType: MediaType | '';
  audioDurationSec?: number;
  replyTo?: ChatReplyRef | null;
  reactions?: Record<string, string[]>;
  readBy?: string[];
  starredBy?: string[];
  editedAt?: string;
  isGuestInquiry?: boolean;
  createdAt: string;
}

export interface ChatGroupRoom {
  roomId: string;
  title: string;
  subtitle: string;
  kind: 'collective' | 'section' | 'batch' | 'support';
  lastMessage: ChatMessage | null;
  messageCount: number;
  unreadCount?: number;
  pinnedMessageId?: string;
}

export interface ChatContact extends UserProfile {
  roomId: string;
  lastMessage: ChatMessage | null;
  messageCount: number;
  unreadCount?: number;
  isDeveloper?: boolean;
}

export function normalizeRoll(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function normalizePhone(input: string): string {
  return input.replace(/\D/g, '');
}

export function roleLabel(role: UserRole): string {
  switch (role) {
    case 'boy':
      return 'Boy';
    case 'girl':
      return 'Girl';
    case 'teacher':
      return 'Teacher';
    case 'admin':
      return 'Admin';
  }
}

export function sectionLabel(section: SectionType): string {
  switch (section) {
    case 'boys':
      return 'Boys';
    case 'girls':
      return 'Girls';
    case 'collective':
      return 'Collective';
  }
}

export function getAllowedSections(role: UserRole): SectionType[] {
  if (role === 'admin' || role === 'teacher') return ['collective', 'boys', 'girls'];
  if (role === 'boy') return ['collective', 'boys'];
  if (role === 'girl') return ['collective', 'girls'];
  return ['collective'];
}

export function formatRelativeTime(isoOrDate: string): string {
  if (!isoOrDate) return '';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60 && diffSec >= 0) return 'Just now';
  if (diffSec < 3600 && diffSec >= 0) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400 && diffSec >= 0) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800 && diffSec >= 0) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatEventTimestamp(eventDate: string): string {
  if (!eventDate) return 'Date not set';
  const parsed = new Date(eventDate);
  if (Number.isNaN(parsed.getTime())) return eventDate;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(eventDate.includes('T') ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export function formatShortDate(eventDate: string): string {
  if (!eventDate) return '';
  const parsed = new Date(eventDate);
  if (Number.isNaN(parsed.getTime())) return eventDate;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatChatTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

let activeMediaToken: string | null = null;
const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function setActiveMediaToken(token: string | null) {
  activeMediaToken = token;
}

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

export function safeImageUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('/api/media/')) {
    const base = apiUrl(url);
    if (activeMediaToken && !base.includes('mt=')) {
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}mt=${encodeURIComponent(activeMediaToken)}`;
    }
    return base;
  }
  if (
    url.startsWith('/src/assets/images/') ||
    url.startsWith('https://') ||
    url.startsWith('blob:')
  ) {
    return url;
  }
  return '';
}

const AVATAR_BG = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-cyan-700',
  'bg-slate-700',
];

export function avatarColorClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_BG[hash % AVATAR_BG.length];
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
