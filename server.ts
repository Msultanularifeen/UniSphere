import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';

const execFileAsync = promisify(execFile);
dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const MEDIA_COOKIE_NAME = 'us_session';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const ENV_ADMIN_PHONE = normalizePhone(process.env.ADMIN_PHONE || '');
const ENV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, '.data');
const DB_PATH = path.resolve(DATA_DIR, 'unisphere-db.json');
const UPLOAD_DIR = path.resolve(ROOT_DIR, 'uploads');

export type UserRole = 'boy' | 'girl' | 'teacher' | 'admin';
export type AssignableRole = 'boy' | 'girl' | 'teacher';
export type SectionType = 'boys' | 'girls' | 'collective';
export type MediaType = 'image' | 'video' | 'audio';

const DEVELOPER_NAME = 'Muhammad Sultan Ul Arifeen';
const DEVELOPER_DEPARTMENT = 'BS Physics';
const DEVELOPER_BATCH = '2024';

interface UserRecord {
  uid: string;
  name: string;
  rollNumber: string;
  normalizedRoll: string;
  phone: string;
  normalizedPhone: string;
  department: string;
  batch: string;
  semester?: string;
  role: UserRole;
  photoURL: string;
  avatarFileId: string;
  passwordHash: string;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface PublicUser {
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

interface AllowlistRecord {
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

interface CommentRecord {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerRoll: string;
  ownerRole: UserRole;
  ownerPhotoURL: string;
  text: string;
  createdAt: string;
}

interface MemoryRecord {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerRoll: string;
  ownerRole: UserRole;
  ownerBatch: string;
  ownerDepartment: string;
  ownerSemester?: string;
  ownerPhotoURL: string;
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
  likes: string[];
  comments: CommentRecord[];
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ChatReplyRef {
  id: string;
  senderName: string;
  text: string;
  mediaType?: MediaType | '';
}

interface ChatMessage {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderRoll: string;
  senderRole: UserRole;
  senderPhotoURL: string;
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

interface SupportRoomMeta {
  roomId: string;
  guestName: string;
  guestContact: string;
  guestRoll: string;
  createdAt: string;
  updatedAt: string;
}

interface PasswordResetRequest {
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

interface AppSettings {
  requireAllowlist: boolean;
  developerPhotoURL?: string;
}

interface MediaIndexRecord {
  fileId: string;
  ownerUid: string;
  section: SectionType | 'chat' | 'avatar';
  roomId?: string;
  mimeType: string;
  ext: string;
  mediaType: MediaType;
  size: number;
  createdAt: string;
}

interface AppDatabase {
  users: Record<string, UserRecord>;
  allowlist: Record<string, AllowlistRecord>;
  memories: Record<string, MemoryRecord>;
  messages: Record<string, ChatMessage[]>;
  media: Record<string, MediaIndexRecord>;
  resetRequests: PasswordResetRequest[];
  supportRooms: Record<string, SupportRoomMeta>;
  pinnedMessages: Record<string, string>;
  settings: AppSettings;
}

const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
};

const VIDEO_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/m4v': '.m4v',
  'video/x-m4v': '.m4v',
  'video/mp4v-es': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'video/mkv': '.mkv',
  'video/3gpp': '.3gp',
  'video/3gpp2': '.3g2',
  'video/x-msvideo': '.avi',
  'video/avi': '.avi',
  'video/ogg': '.ogv',
  'video/mpeg': '.mpeg',
  'video/mp2t': '.ts',
  'video/x-flv': '.flv',
  'video/x-ms-wmv': '.wmv',
};

const AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/opus': '.opus',
  'audio/3gpp': '.3gp',
};

const MIME_TO_EXT: Record<string, string> = {
  ...IMAGE_MIME_TO_EXT,
  ...VIDEO_MIME_TO_EXT,
  ...AUDIO_MIME_TO_EXT,
};

const EXT_TO_INFO: Record<string, { mime: string; mediaType: MediaType }> = {
  '.jpg': { mime: 'image/jpeg', mediaType: 'image' },
  '.jpeg': { mime: 'image/jpeg', mediaType: 'image' },
  '.png': { mime: 'image/png', mediaType: 'image' },
  '.webp': { mime: 'image/webp', mediaType: 'image' },
  '.gif': { mime: 'image/gif', mediaType: 'image' },
  '.heic': { mime: 'image/heic', mediaType: 'image' },
  '.heif': { mime: 'image/heif', mediaType: 'image' },
  '.avif': { mime: 'image/avif', mediaType: 'image' },
  '.bmp': { mime: 'image/bmp', mediaType: 'image' },
  '.mp4': { mime: 'video/mp4', mediaType: 'video' },
  '.m4v': { mime: 'video/mp4', mediaType: 'video' },
  '.webm': { mime: 'video/webm', mediaType: 'video' },
  '.mov': { mime: 'video/quicktime', mediaType: 'video' },
  '.mkv': { mime: 'video/x-matroska', mediaType: 'video' },
  '.3gp': { mime: 'video/3gpp', mediaType: 'video' },
  '.3g2': { mime: 'video/3gpp2', mediaType: 'video' },
  '.avi': { mime: 'video/x-msvideo', mediaType: 'video' },
  '.ogv': { mime: 'video/ogg', mediaType: 'video' },
  '.mpeg': { mime: 'video/mpeg', mediaType: 'video' },
  '.mpg': { mime: 'video/mpeg', mediaType: 'video' },
  '.ts': { mime: 'video/mp2t', mediaType: 'video' },
  '.flv': { mime: 'video/x-flv', mediaType: 'video' },
  '.wmv': { mime: 'video/x-ms-wmv', mediaType: 'video' },
  '.mp3': { mime: 'audio/mpeg', mediaType: 'audio' },
  '.m4a': { mime: 'audio/mp4', mediaType: 'audio' },
  '.aac': { mime: 'audio/aac', mediaType: 'audio' },
  '.wav': { mime: 'audio/wav', mediaType: 'audio' },
  '.ogg': { mime: 'audio/ogg', mediaType: 'audio' },
  '.opus': { mime: 'audio/opus', mediaType: 'audio' },
};

function resolveMediaMeta(mimeRaw: string, filenameRaw: string): { ext: string; mimeType: string; mediaType: MediaType } | null {
  const mime = String(mimeRaw || '').split(';')[0].trim().toLowerCase();
  const extFromName = path.extname(String(filenameRaw || '')).toLowerCase();

  if (mime.startsWith('audio/')) {
    return { ext: AUDIO_MIME_TO_EXT[mime] || extFromName || '.webm', mimeType: mime, mediaType: 'audio' };
  }
  if (mime.startsWith('image/')) {
    return { ext: IMAGE_MIME_TO_EXT[mime] || extFromName || '.jpg', mimeType: mime, mediaType: 'image' };
  }
  if (mime.startsWith('video/')) {
    return { ext: VIDEO_MIME_TO_EXT[mime] || extFromName || '.mp4', mimeType: mime, mediaType: 'video' };
  }
  if (extFromName && EXT_TO_INFO[extFromName]) {
    const info = EXT_TO_INFO[extFromName];
    return { ext: extFromName, mimeType: info.mime, mediaType: info.mediaType };
  }
  return null;
}

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const ROLL_PATTERN = /^[A-Z0-9_-]{2,32}$/;
const PHONE_PATTERN = /^[0-9]{7,20}$/;
const VALID_SECTIONS = new Set<SectionType>(['boys', 'girls', 'collective']);
const VALID_ASSIGNABLE_ROLES = new Set<AssignableRole>(['boy', 'girl', 'teacher']);

function normalizeRoll(input: string): string {
  return String(input || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '');
}

function normalizePhone(input: string): string {
  return String(input || '').replace(/\D/g, '');
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function safeResolveUpload(filename: string): string {
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload path');
  }
  return resolved;
}

function buildSampleMemories(): Record<string, MemoryRecord> {
  const now = new Date().toISOString();
  const samples: Array<Omit<MemoryRecord, 'likes' | 'comments' | 'createdAt' | 'updatedAt' | 'isSample'>> = [
    {
      id: 'sample_collective_bonfire',
      ownerUid: 'sample_u1',
      ownerName: 'Usman Tariq',
      ownerRoll: 'CS-2026-011',
      ownerRole: 'boy',
      ownerBatch: '2026',
      ownerDepartment: 'Computer Science',
      ownerPhotoURL: '',
      section: 'collective',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/trip_collective_bonfire_1797760611909.jpg',
      mediaFileId: '',
      title: 'Evening Bonfire & Acoustic Night',
      caption: 'One of those calm nights where everyone sang along after finals wrapped up.',
      location: 'Pine Valley Campsite',
      eventDate: '2026-10-18T19:30',
      eventYear: '2026',
    },
    {
      id: 'sample_collective_overlook',
      ownerUid: 'sample_u2',
      ownerName: 'Bilal Ahmed',
      ownerRoll: 'SE-2026-004',
      ownerRole: 'boy',
      ownerBatch: '2026',
      ownerDepartment: 'Software Engineering',
      ownerSemester: 'Semester 4',
      ownerPhotoURL: '',
      section: 'collective',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/hero_campus_trip_1797760613699.jpg',
      mediaFileId: '',
      title: 'Golden Hour at the Ridge Deck',
      caption: 'Cameras lined up right before sunset — still my favorite campus shot this year.',
      location: 'Upper Valley Overlook',
      eventDate: '2026-11-02T17:15',
      eventYear: '2026',
    },
    {
      id: 'sample_collective_coast',
      ownerUid: 'sample_u3',
      ownerName: 'Hira Siddiqui',
      ownerRoll: 'CS-2025-029',
      ownerRole: 'girl',
      ownerBatch: '2025',
      ownerDepartment: 'Computer Science',
      ownerSemester: 'Semester 6',
      ownerPhotoURL: '',
      section: 'collective',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/trip_coastal_road_1797760613366.jpg',
      mediaFileId: '',
      title: 'Sunrise Stop on the Coast Highway',
      caption: 'Caught the sea mist lifting over the cliffs during our early morning stop.',
      location: 'Coastal Highway Lookout',
      eventDate: '2026-08-12T06:45',
      eventYear: '2026',
    },
    {
      id: 'sample_boys_ridge',
      ownerUid: 'sample_u4',
      ownerName: 'Zain Raza',
      ownerRoll: 'CS-2026-019',
      ownerRole: 'boy',
      ownerBatch: '2026',
      ownerDepartment: 'Computer Science',
      ownerSemester: 'Semester 4',
      ownerPhotoURL: '',
      section: 'boys',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/trip_boys_summit_1797760612893.jpg',
      mediaFileId: '',
      title: 'Morning Hike Above the Clouds',
      caption: 'Early 5am wake-up paid off once we reached the upper pine ridge.',
      location: 'Northern Pass Trail',
      eventDate: '2026-09-22T07:15',
      eventYear: '2026',
    },
    {
      id: 'sample_girls_garden',
      ownerUid: 'sample_u5',
      ownerName: 'Ayesha Khan',
      ownerRoll: 'CS-2026-042',
      ownerRole: 'girl',
      ownerBatch: '2026',
      ownerDepartment: 'Computer Science',
      ownerSemester: 'Semester 4',
      ownerPhotoURL: '',
      section: 'girls',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/trip_girls_garden_1797760613473.jpg',
      mediaFileId: '',
      title: 'Autumn Courtyard Walk',
      caption: 'Coffee break and sketchbook photos beneath the golden arches between lectures.',
      location: 'University Heritage Courtyard',
      eventDate: '2026-11-05T14:20',
      eventYear: '2026',
    },
  ];
  const map: Record<string, MemoryRecord> = {};
  for (const s of samples) {
    map[s.id] = {
      ...s,
      likes: [],
      comments: [],
      isSample: true,
      createdAt: now,
      updatedAt: now,
    };
  }
  return map;
}

function emptyDb(): AppDatabase {
  return {
    users: {},
    allowlist: {},
    memories: buildSampleMemories(),
    messages: {},
    media: {},
    resetRequests: [],
    supportRooms: {},
    pinnedMessages: {},
    settings: {
      requireAllowlist: false, // Open registration enabled by default with unique roll + phone lock
      developerPhotoURL: '',
    },
  };
}

let dbCache: AppDatabase | null = null;

function loadDb(): AppDatabase {
  if (dbCache) return dbCache;
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    dbCache = emptyDb();
    saveDb(dbCache);
    return dbCache;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    const memories = parsed.memories && typeof parsed.memories === 'object' ? parsed.memories : {};
    const hasReal = Object.values(memories).some((m) => !m.isSample);
    dbCache = {
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      allowlist: parsed.allowlist && typeof parsed.allowlist === 'object' ? parsed.allowlist : {},
      memories: Object.keys(memories).length === 0 && !hasReal ? buildSampleMemories() : memories,
      messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
      media: parsed.media && typeof parsed.media === 'object' ? parsed.media : {},
      resetRequests: Array.isArray(parsed.resetRequests) ? parsed.resetRequests : [],
      supportRooms: parsed.supportRooms && typeof parsed.supportRooms === 'object' ? parsed.supportRooms : {},
      pinnedMessages: parsed.pinnedMessages && typeof parsed.pinnedMessages === 'object' ? parsed.pinnedMessages : {},
      settings: parsed.settings && typeof parsed.settings === 'object'
        ? {
            requireAllowlist: Boolean(parsed.settings.requireAllowlist),
            developerPhotoURL: typeof parsed.settings.developerPhotoURL === 'string' &&
              parsed.settings.developerPhotoURL.startsWith('/api/media/')
              ? parsed.settings.developerPhotoURL
              : '',
          }
        : { requireAllowlist: false, developerPhotoURL: '' },
    };
    return dbCache;
  } catch {
    dbCache = emptyDb();
    return dbCache;
  }
}

function saveDb(db: AppDatabase) {
  ensureDirs();
  dbCache = db;
  const tmpPath = path.resolve(DATA_DIR, `db-${crypto.randomBytes(6).toString('hex')}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) throw new Error('Invalid DB path');
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) =>
    Array.from(crypto.randomBytes(len), (b) => chars[b % chars.length]).join('');
  return `Uni-${pick(4)}-${pick(4)}`;
}

function signSessionToken(uid: string): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function signMediaToken(uid: string): string {
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ uid, scope: 'media', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`media:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyMediaToken(token: string | undefined): { uid: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`media:${payload}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      scope?: string;
      exp?: number;
    };
    if (!parsed.uid || parsed.scope !== 'media' || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

function verifySessionToken(token: string | undefined): { uid: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

function setSessionCookie(res: Response, token: string) {
  res.cookie(MEDIA_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(MEDIA_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function toPublicUser(u: UserRecord, includePrivate = false, isOnline = false): PublicUser {
  const out: PublicUser = {
    uid: u.uid,
    name: u.name,
    rollNumber: u.rollNumber,
    normalizedRoll: u.normalizedRoll,
    department: u.department,
    batch: u.batch,
    semester: u.semester || '',
    role: u.role,
    photoURL: u.photoURL || '',
    mustChangePassword: Boolean(u.mustChangePassword),
    isOnline,
    createdAt: u.createdAt,
  };
  if (includePrivate) out.phone = u.phone;
  return out;
}

function canViewSection(role: UserRole, section: SectionType): boolean {
  if (role === 'admin' || role === 'teacher') return true;
  if (section === 'collective') return true;
  if (section === 'boys' && role === 'boy') return true;
  if (section === 'girls' && role === 'girl') return true;
  return false;
}

function canChatWith(a: UserRole, b: UserRole): boolean {
  if (a === 'admin' || b === 'admin') return true;
  if (a === 'teacher' || b === 'teacher') return true;
  return a === b;
}

function makeDmRoomId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

function normalizeBatchKey(batch: string): string {
  return String(batch || 'general').trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'general';
}

function canAccessRoom(user: UserRecord, roomId: string, db: AppDatabase): boolean {
  if (user.role === 'admin') return true;
  if (roomId === 'group_collective') return true;
  if (roomId === 'group_boys') return user.role === 'boy' || user.role === 'teacher';
  if (roomId === 'group_girls') return user.role === 'girl' || user.role === 'teacher';
  if (roomId.startsWith('batch_')) {
    const parts = roomId.split('_');
    const sec = parts[parts.length - 1];
    const roomBatch = parts.slice(1, parts.length - 1).join('_');
    if (user.role === 'teacher') return true;
    if (normalizeBatchKey(user.batch) !== roomBatch) return false;
    if (sec === 'collective') return true;
    if (sec === 'boys') return user.role === 'boy';
    if (sec === 'girls') return user.role === 'girl';
    return false;
  }
  if (roomId.startsWith('dm_')) {
    const otherUid = Object.keys(db.users).find(
      (id) => id !== user.uid && makeDmRoomId(user.uid, id) === roomId
    );
    if (!otherUid) return false;
    return canChatWith(user.role, db.users[otherUid].role);
  }
  return false;
}

function getAuthenticatedUser(req: Request, allowCookieFallback = false): UserRecord | null {
  const db = loadDb();
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (allowCookieFallback) {
    token = req.cookies?.[MEDIA_COOKIE_NAME];
  }
  const verified = verifySessionToken(token);
  if (!verified) return null;
  return db.users[verified.uid] || null;
}

function requireAuth(req: Request, res: Response, allowCookieFallback = false): UserRecord | null {
  const user = getAuthenticatedUser(req, allowCookieFallback);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return null;
  }
  return user;
}

function hasValidOrigin(req: Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!origin) return false;
  const normalizedOrigin = origin.replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.has(normalizedOrigin)) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function sanitizeMemoryForUser(m: MemoryRecord, viewer: UserRecord) {
  const isSameBatch =
    Boolean(viewer.batch) &&
    Boolean(m.ownerBatch) &&
    normalizeBatchKey(viewer.batch) === normalizeBatchKey(m.ownerBatch);
  const isSameDept =
    Boolean(viewer.department) &&
    Boolean(m.ownerDepartment) &&
    viewer.department.trim().toLowerCase() === m.ownerDepartment.trim().toLowerCase();

  return {
    id: m.id,
    ownerUid: m.ownerUid,
    ownerName: m.ownerName,
    ownerRoll: m.ownerRoll,
    ownerRole: m.ownerRole,
    ownerBatch: m.ownerBatch,
    ownerDepartment: m.ownerDepartment,
    ownerSemester: m.ownerSemester || '',
    ownerPhotoURL: m.ownerPhotoURL || '',
    section: m.section,
    mediaType: m.mediaType,
    mediaUrl: m.mediaUrl,
    mediaFileId: m.mediaFileId,
    title: m.title,
    caption: m.caption,
    location: m.location,
    ...(m.locationPlaceId ? { locationPlaceId: m.locationPlaceId } : {}),
    ...(typeof m.locationLat === 'number' ? { locationLat: m.locationLat } : {}),
    ...(typeof m.locationLng === 'number' ? { locationLng: m.locationLng } : {}),
    eventDate: m.eventDate,
    eventYear: m.eventYear,
    likesCount: m.likes.length,
    likedByMe: m.likes.includes(viewer.uid),
    commentsCount: m.comments.length,
    comments: m.comments,
    isSameBatch,
    isSameDept,
    isSameSemester:
      Boolean(viewer.semester) &&
      Boolean(m.ownerSemester) &&
      viewer.semester === m.ownerSemester,
    isSample: Boolean(m.isSample),
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

function getEnvOrDbHasAdmin(db: AppDatabase): boolean {
  if (ENV_ADMIN_PHONE && ENV_ADMIN_PASSWORD) return true;
  return Object.values(db.users).some((u) => u.role === 'admin');
}

// --- Real-Time SSE Hub ---
interface SseClient {
  id: string;
  uid: string;
  role: UserRole;
  res: Response;
}

const sseClients = new Set<SseClient>();

function isUserOnline(uid: string): boolean {
  for (const c of sseClients) {
    if (c.uid === uid) return true;
  }
  return false;
}

function sendSse(client: SseClient, event: string, data: unknown) {
  try {
    client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    sseClients.delete(client);
  }
}

function broadcastPresence() {
  const onlineUids = Array.from(new Set(Array.from(sseClients, (c) => c.uid)));
  for (const client of sseClients) {
    sendSse(client, 'presence', { onlineUids });
  }
}

function broadcastAdminNotification(event: string, payload: unknown) {
  for (const client of sseClients) {
    if (client.role === 'admin') {
      sendSse(client, event, payload);
    }
  }
}

function broadcastMemoryEvent(event: string, memory: MemoryRecord, deletedId?: string) {
  const db = loadDb();
  for (const client of sseClients) {
    const user = db.users[client.uid];
    if (!user) continue;
    if (!canViewSection(user.role, memory.section)) continue;
    if (deletedId) {
      sendSse(client, event, { id: deletedId });
    } else {
      sendSse(client, event, sanitizeMemoryForUser(memory, user));
    }
  }
}

function broadcastDeletedIdToAll(id: string) {
  for (const client of sseClients) {
    sendSse(client, 'memory:deleted', { id });
  }
}

function broadcastRoomEvent(event: string, roomId: string, payload: unknown) {
  const db = loadDb();
  for (const client of sseClients) {
    const user = db.users[client.uid];
    if (!user) continue;
    if (!canAccessRoom(user, roomId, db)) continue;
    sendSse(client, event, payload);
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

// Disk-streaming Multer storage: supports ANY size and ANY length image, video, or audio!
const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureDirs();
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const resolved = resolveMediaMeta(file.mimetype, file.originalname);
    const ext = resolved?.ext || path.extname(file.originalname || '').toLowerCase() || '.bin';
    const fileId = crypto.randomUUID().replace(/-/g, '');
    cb(null, `${fileId}${ext}`);
  },
});

const uploadAnyMedia = multer({
  storage: diskStorage,
  fileFilter: (_req, file, cb) => {
    if (!resolveMediaMeta(file.mimetype, file.originalname)) {
      cb(new Error('Unsupported file format. Please select a photo, video, or audio file.'));
      return;
    }
    cb(null, true);
  },
});

const uploadAvatarOnly = multer({
  storage: diskStorage,
  fileFilter: (_req, file, cb) => {
    const meta = resolveMediaMeta(file.mimetype, file.originalname);
    if (!meta || meta.mediaType !== 'image') {
      cb(new Error('Profile picture must be a valid image (JPG, PNG, WebP, GIF, HEIC, AVIF).'));
      return;
    }
    cb(null, true);
  },
});

// Active chunked upload sessions (avoids 32MB single-request proxy limits on Cloud Run/mobile!)
interface ChunkUploadSession {
  uploadId: string;
  fileId: string;
  ownerUid: string;
  section: SectionType | 'chat' | 'avatar';
  roomId?: string;
  mimeType: string;
  ext: string;
  mediaType: MediaType;
  totalChunks: number;
  receivedChunks: Set<number>;
  tempDir: string;
  createdAt: number;
}

const chunkSessions = new Map<string, ChunkUploadSession>();
const CHUNK_ROOT = path.resolve(DATA_DIR, 'chunks');

function cleanupOldChunkSessions() {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, sess] of chunkSessions.entries()) {
    if (sess.createdAt < cutoff) {
      try {
        fs.rmSync(sess.tempDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      chunkSessions.delete(id);
    }
  }
}

const chunkUploadMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

function deleteDiskMedia(fileId: string, db: AppDatabase) {
  if (!fileId) return;
  const rec = db.media[fileId];
  if (!rec) return;
  try {
    const p = safeResolveUpload(`${rec.fileId}${rec.ext}`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore disk cleanup error
  }
  delete db.media[fileId];
}

// Optimize uploaded videos so browsers play immediately (moves MP4 moov atom to start,
// and transcodes uncommon mobile codecs like HEVC/MKV/AVI/3GP into H.264/AAC MP4).
async function optimizeUploadedVideo(
  fileId: string,
  currentPath: string,
  currentExt: string
): Promise<{ path: string; ext: string; mimeType: string; size: number }> {
  const fallbackStat = fs.statSync(currentPath);
  const fallback = {
    path: currentPath,
    ext: currentExt,
    mimeType: EXT_TO_INFO[currentExt]?.mime || 'video/mp4',
    size: fallbackStat.size,
  };

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'stream=codec_type,codec_name,pix_fmt',
        '-of', 'json',
        currentPath,
      ],
      { timeout: 15000 }
    );
    const parsed = JSON.parse(stdout || '{}') as {
      streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }>;
    };
    const streams = parsed.streams || [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const vCodec = (videoStream?.codec_name || '').toLowerCase();
    const pixFmt = (videoStream?.pix_fmt || '').toLowerCase();
    const aCodec = (audioStream?.codec_name || '').toLowerCase();
    const isWebAudio = !audioStream || aCodec === 'aac' || aCodec === 'mp3' || aCodec === 'opus';
    const isWebH264 = vCodec === 'h264' && (pixFmt === '' || pixFmt === 'yuv420p' || pixFmt === 'yuvj420p');
    const isWebMp4Container = currentExt === '.mp4' || currentExt === '.m4v' || currentExt === '.mov';

    if (currentExt === '.webm' && (vCodec === 'vp8' || vCodec === 'vp9' || vCodec === 'av1')) {
      return fallback;
    }

    const outPath = safeResolveUpload(`${fileId}.web.mp4`);
    const finalPath = safeResolveUpload(`${fileId}.mp4`);

    if (isWebH264 && isWebAudio && isWebMp4Container) {
      // Lossless & super fast (<1s): just relocate moov atom to byte 0 for instant streaming!
      await execFileAsync(
        'ffmpeg',
        ['-y', '-v', 'error', '-i', currentPath, '-c', 'copy', '-movflags', '+faststart', outPath],
        { timeout: 120000 }
      );
    } else {
      // Transcode incompatible mobile/desktop codecs to universally playable H.264/AAC MP4
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-v', 'error',
          '-i', currentPath,
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          outPath,
        ],
        { timeout: 600000 }
      );
    }

    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
      if (currentPath !== finalPath && fs.existsSync(currentPath)) {
        fs.unlinkSync(currentPath);
      }
      fs.renameSync(outPath, finalPath);
      return {
        path: finalPath,
        ext: '.mp4',
        mimeType: 'video/mp4',
        size: fs.statSync(finalPath).size,
      };
    }
  } catch {
    const outPath = path.resolve(UPLOAD_DIR, `${fileId}.web.mp4`);
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // ignore
    }
  }
  return fallback;
}

async function startServer() {
  ensureDirs();
  loadDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));

  // CORS support for split deployments (e.g., frontend on Vercel + backend on Render/Railway/Cloud Run)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = String(req.headers.origin || '').replace(/\/+$/, '');
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, Range'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'unisphere' });
  });

  // --- Public Brand & Developer Contact Endpoints ---
  app.get('/api/public/brand', (_req: Request, res: Response) => {
    const db = loadDb();
    const adminUser = Object.values(db.users).find((u) => u.role === 'admin');
    res.json({
      developerName: DEVELOPER_NAME,
      developerDepartment: DEVELOPER_DEPARTMENT,
      developerBatch: DEVELOPER_BATCH,
      developerPhotoURL: db.settings.developerPhotoURL || adminUser?.photoURL || '',
      developerUid: adminUser?.uid || '',
      requireAllowlist: Boolean(db.settings.requireAllowlist),
    });
  });

  // Guest / Visitor message to developer -> delivered straight into Admin's in-app Chat!
  app.post('/api/public/contact-developer', (req: Request, res: Response) => {
    const db = loadDb();
    const senderName = String(req.body?.name || '').trim().slice(0, 80);
    const contact = String(req.body?.contact || '').trim().slice(0, 80);
    const roll = String(req.body?.rollNumber || '').trim().toUpperCase().slice(0, 32);
    const text = String(req.body?.message || '').trim().slice(0, 1500);

    if (senderName.length < 2) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (text.length < 2) {
      res.status(400).json({ error: 'Please write a short message for the developer.' });
      return;
    }

    const keySeed = (contact || roll || senderName).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'guest';
    const hash = crypto.createHash('sha256').update(keySeed).digest('hex').slice(0, 10);
    const roomId = `support_${hash}`;
    const now = new Date().toISOString();

    if (!db.supportRooms[roomId]) {
      db.supportRooms[roomId] = {
        roomId,
        guestName: senderName,
        guestContact: contact,
        guestRoll: roll,
        createdAt: now,
        updatedAt: now,
      };
    } else {
      db.supportRooms[roomId].guestName = senderName;
      if (contact) db.supportRooms[roomId].guestContact = contact;
      if (roll) db.supportRooms[roomId].guestRoll = roll;
      db.supportRooms[roomId].updatedAt = now;
    }

    const message: ChatMessage = {
      id: generateId('msg'),
      roomId,
      senderUid: `guest_${hash}`,
      senderName: `${senderName}${roll ? ` (${roll})` : ''}`,
      senderRoll: roll || contact || 'VISITOR',
      senderRole: 'boy',
      senderPhotoURL: '',
      text: contact ? `${text}\n\nContact: ${contact}` : text,
      mediaUrl: '',
      mediaFileId: '',
      mediaType: '',
      readBy: [`guest_${hash}`],
      isGuestInquiry: true,
      createdAt: now,
    };

    if (!db.messages[roomId]) db.messages[roomId] = [];
    db.messages[roomId].push(message);
    if (db.messages[roomId].length > 500) db.messages[roomId] = db.messages[roomId].slice(-500);
    saveDb(db);
    broadcastAdminNotification('chat:message', message);
    broadcastAdminNotification('admin:dev_message', {
      roomId,
      senderName,
      preview: text.slice(0, 80),
    });

    res.status(201).json({
      ok: true,
      message: `Your message was sent directly to ${DEVELOPER_NAME}'s in-app chat inbox!`,
    });
  });

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const db = loadDb();
    res.json({
      hasAdmin: getEnvOrDbHasAdmin(db),
      envAdminConfigured: Boolean(ENV_ADMIN_PHONE && ENV_ADMIN_PASSWORD),
      requireAllowlist: Boolean(db.settings.requireAllowlist),
      developerPhotoURL: db.settings.developerPhotoURL || '',
    });
  });

  // Sole admin bootstrap (strictly locks once claimed — no one else can ever become admin)
  app.post('/api/auth/bootstrap-admin', (req: Request, res: Response) => {
    const db = loadDb();
    if (getEnvOrDbHasAdmin(db)) {
      res.status(403).json({ error: 'The sole administrator account has already been claimed.' });
      return;
    }
    const name = String(req.body?.name || DEVELOPER_NAME).trim();
    const phoneRaw = String(req.body?.phone || '').trim();
    const phone = normalizePhone(phoneRaw);
    const password = String(req.body?.password || '');
    const rollRaw = String(req.body?.rollNumber || 'ADMIN-01').trim();
    const normRoll = normalizeRoll(rollRaw || 'ADMIN-01');
    const photoURL = String(req.body?.photoURL || '').trim();
    const avatarFileId = String(req.body?.avatarFileId || '').trim();

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Enter your full name (2 to 100 characters).' });
      return;
    }
    if (!PHONE_PATTERN.test(phone)) {
      res.status(400).json({ error: 'Enter a valid mobile number (7 to 20 digits).' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const uid = generateId('usr');
    const now = new Date().toISOString();
    const user: UserRecord = {
      uid,
      name,
      rollNumber: normRoll,
      normalizedRoll: normRoll,
      phone: phoneRaw,
      normalizedPhone: phone,
      department: String(req.body?.department || DEVELOPER_DEPARTMENT).trim().slice(0, 80),
      batch: String(req.body?.batch || DEVELOPER_BATCH).trim().slice(0, 20),
      semester: String(req.body?.semester || 'Admin & Developer').trim().slice(0, 40),
      role: 'admin',
      photoURL: photoURL.startsWith('/api/media/') ? photoURL : '',
      avatarFileId: avatarFileId || '',
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };
    db.users[uid] = user;
    saveDb(db);

    const token = signSessionToken(uid);
    const mediaToken = signMediaToken(uid);
    setSessionCookie(res, token);
    res.status(201).json({ token, mediaToken, user: toPublicUser(user, true, true) });
  });

  app.post('/api/auth/check-roll', (req: Request, res: Response) => {
    const db = loadDb();
    const normRoll = normalizeRoll(String(req.body?.rollNumber || ''));
    if (!ROLL_PATTERN.test(normRoll)) {
      res.json({ eligible: false, reason: 'Enter a valid university roll number.' });
      return;
    }
    const alreadyUser = Object.values(db.users).some((u) => u.normalizedRoll === normRoll);
    if (alreadyUser) {
      res.json({
        eligible: false,
        reason: 'This roll number is already registered and cannot be reused.',
      });
      return;
    }
    const entry = db.allowlist[normRoll];
    if (entry) {
      if (entry.claimed) {
        res.json({
          eligible: false,
          reason: 'This roll number is already registered and cannot be reused.',
        });
        return;
      }
      res.json({
        eligible: true,
        fromAllowlist: true,
        rollNumber: entry.rollNumber,
        role: entry.role,
        expectedName: entry.expectedName,
        department: entry.department,
        batch: entry.batch,
        semester: entry.semester || '',
      });
      return;
    }
    if (db.settings.requireAllowlist) {
      res.json({
        eligible: false,
        reason: 'This roll number is not pre-approved yet. Ask the administrator to add it.',
      });
      return;
    }
    res.json({
      eligible: true,
      fromAllowlist: false,
      rollNumber: normRoll,
    });
  });

  // Upload avatar image (works during signup before user account is created, or when signed in)
  app.post(
    '/api/media/avatar',
    (req: Request, res: Response, next: NextFunction) => {
      uploadAvatarOnly.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image.' });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Choose an image file.' });
        return;
      }
      const db = loadDb();
      const caller = getAuthenticatedUser(req, true);
      const ext = path.extname(file.filename) || IMAGE_MIME_TO_EXT[file.mimetype] || '.jpg';
      const fileId = path.basename(file.filename, ext);
      db.media[fileId] = {
        fileId,
        ownerUid: caller ? caller.uid : 'pending_signup',
        section: 'avatar',
        mimeType: file.mimetype,
        ext,
        mediaType: 'image',
        size: file.size,
        createdAt: new Date().toISOString(),
      };
      saveDb(db);
      res.status(201).json({ fileId, mediaUrl: `/api/media/${fileId}` });
    }
  );

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const db = loadDb();
    const rawRoll = String(req.body?.rollNumber || '').trim();
    const normRoll = normalizeRoll(rawRoll);
    const name = String(req.body?.name || '').trim();
    const phoneRaw = String(req.body?.phone || '').trim();
    const normPhone = normalizePhone(phoneRaw);
    const password = String(req.body?.password || '');
    const department = String(req.body?.department || '').trim().slice(0, 80);
    const batch = String(req.body?.batch || '').trim().slice(0, 20);
    const semester = String(req.body?.semester || '').trim().slice(0, 40);
    const requestedRole = String(req.body?.role || '').toLowerCase() as AssignableRole;
    const photoURL = String(req.body?.photoURL || '').trim();
    const avatarFileId = String(req.body?.avatarFileId || '').trim();

    if (!ROLL_PATTERN.test(normRoll)) {
      res.status(400).json({ error: 'Enter a valid university roll number.' });
      return;
    }
    if (Object.values(db.users).some((u) => u.normalizedRoll === normRoll)) {
      res.status(409).json({ error: 'This roll number is already registered.' });
      return;
    }
    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Enter your full name (2 to 100 characters).' });
      return;
    }
    if (!PHONE_PATTERN.test(normPhone)) {
      res.status(400).json({ error: 'Enter a valid mobile number (7 to 20 digits).' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const phoneTaken = Object.values(db.users).some((u) => u.normalizedPhone === normPhone);
    if (phoneTaken || (ENV_ADMIN_PHONE && normPhone === ENV_ADMIN_PHONE)) {
      res.status(409).json({ error: 'This mobile number is already registered and cannot be reused.' });
      return;
    }

    const allowEntry = db.allowlist[normRoll];
    let assignedRole: AssignableRole;
    if (allowEntry) {
      if (allowEntry.claimed) {
        res.status(409).json({ error: 'This roll number has already been used.' });
        return;
      }
      assignedRole = allowEntry.role; // Strictly enforced from allowlist
    } else if (db.settings.requireAllowlist) {
      res.status(403).json({ error: 'This roll number is not pre-approved by the administrator.' });
      return;
    } else {
      if (!VALID_ASSIGNABLE_ROLES.has(requestedRole)) {
        res.status(400).json({ error: 'Select your group (Boy, Girl, or Teacher).' });
        return;
      }
      assignedRole = requestedRole; // Never allows 'admin'
    }

    const uid = generateId('usr');
    const now = new Date().toISOString();
    const user: UserRecord = {
      uid,
      name,
      rollNumber: allowEntry ? allowEntry.rollNumber : rawRoll.toUpperCase().slice(0, 32),
      normalizedRoll: normRoll,
      phone: phoneRaw,
      normalizedPhone: normPhone,
      department: department || allowEntry?.department || '',
      batch: batch || allowEntry?.batch || '',
      semester: assignedRole === 'teacher' ? (semester || 'Faculty') : (semester || allowEntry?.semester || ''),
      role: assignedRole,
      photoURL: photoURL.startsWith('/api/media/') ? photoURL : '',
      avatarFileId: avatarFileId && db.media[avatarFileId] ? avatarFileId : '',
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };

    if (user.avatarFileId && db.media[user.avatarFileId]) {
      db.media[user.avatarFileId].ownerUid = uid;
    }
    if (allowEntry) {
      allowEntry.claimed = true;
      allowEntry.claimedByUid = uid;
      allowEntry.updatedAt = now;
    }
    db.users[uid] = user;
    saveDb(db);

    const token = signSessionToken(uid);
    const mediaToken = signMediaToken(uid);
    setSessionCookie(res, token);
    res.status(201).json({ token, mediaToken, user: toPublicUser(user, true, true) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const db = loadDb();
    const phoneRaw = String(req.body?.phone || '').trim();
    const normPhone = normalizePhone(phoneRaw);
    const password = String(req.body?.password || '');

    if (!PHONE_PATTERN.test(normPhone) || !password) {
      res.status(400).json({ error: 'Enter your registered mobile number and password.' });
      return;
    }

    if (
      ENV_ADMIN_PHONE &&
      ENV_ADMIN_PASSWORD &&
      timingSafeTextEqual(normPhone, ENV_ADMIN_PHONE) &&
      timingSafeTextEqual(password, ENV_ADMIN_PASSWORD)
    ) {
      let envAdmin = Object.values(db.users).find((u) => u.role === 'admin');
      if (!envAdmin) {
        const uid = generateId('usr');
        const now = new Date().toISOString();
        envAdmin = {
          uid,
          name: DEVELOPER_NAME,
          rollNumber: 'ADMIN-01',
          normalizedRoll: 'ADMIN-01',
          phone: phoneRaw,
          normalizedPhone: ENV_ADMIN_PHONE,
          department: DEVELOPER_DEPARTMENT,
          batch: DEVELOPER_BATCH,
          semester: 'Admin & Developer',
          role: 'admin',
          photoURL: '',
          avatarFileId: '',
          passwordHash: hashPassword(password),
          createdAt: now,
          updatedAt: now,
        };
        db.users[uid] = envAdmin;
        saveDb(db);
      }
      const token = signSessionToken(envAdmin.uid);
      const mediaToken = signMediaToken(envAdmin.uid);
      setSessionCookie(res, token);
      res.json({ token, mediaToken, user: toPublicUser(envAdmin, true, true) });
      return;
    }

    const user = Object.values(db.users).find((u) => u.normalizedPhone === normPhone);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect mobile number or password.' });
      return;
    }

    const token = signSessionToken(user.uid);
    const mediaToken = signMediaToken(user.uid);
    setSessionCookie(res, token);
    res.json({ token, mediaToken, user: toPublicUser(user, true, true) });
  });

  // Password reset request -> notifies Admin immediately via SSE!
  app.post('/api/auth/request-reset', (req: Request, res: Response) => {
    const db = loadDb();
    const normPhone = normalizePhone(String(req.body?.phone || ''));
    const normRoll = normalizeRoll(String(req.body?.rollNumber || ''));
    const note = String(req.body?.note || '').trim().slice(0, 200);

    if (!PHONE_PATTERN.test(normPhone) && !ROLL_PATTERN.test(normRoll)) {
      res.status(400).json({ error: 'Enter your registered mobile number or roll number.' });
      return;
    }

    const user = Object.values(db.users).find(
      (u) =>
        (normPhone && u.normalizedPhone === normPhone) ||
        (normRoll && u.normalizedRoll === normRoll)
    );
    if (!user) {
      // Friendly response without leaking existence of accounts
      res.json({
        ok: true,
        message: 'If your account matches, the administrator has been notified to send you a fresh password.',
      });
      return;
    }
    if (user.role === 'admin') {
      res.status(400).json({
        error: 'Admin password must be updated in server settings (ADMIN_PASSWORD secret).',
      });
      return;
    }

    const requestItem: PasswordResetRequest = {
      id: generateId('rst'),
      userUid: user.uid,
      userName: user.name,
      rollNumber: user.rollNumber,
      phone: user.phone,
      note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.resetRequests.unshift(requestItem);
    if (db.resetRequests.length > 100) db.resetRequests = db.resetRequests.slice(0, 100);
    saveDb(db);
    broadcastAdminNotification('admin:reset_request', requestItem);

    res.status(201).json({
      ok: true,
      message: 'Your reset request has been sent to the administrator. They will share a new password with you soon.',
    });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req, true);
    if (!user) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const token = signSessionToken(user.uid);
    const mediaToken = signMediaToken(user.uid);
    setSessionCookie(res, token);
    res.json({ token, mediaToken, user: toPublicUser(user, true, isUserOnline(user.uid)) });
  });

  app.patch('/api/users/me', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const name = String(req.body?.name ?? user.name).trim();
    const department = String(req.body?.department ?? user.department).trim().slice(0, 80);
    const batch = String(req.body?.batch ?? user.batch).trim().slice(0, 20);
    const semester = String(req.body?.semester ?? user.semester ?? '').trim().slice(0, 40);
    const photoURL = req.body?.photoURL !== undefined ? String(req.body.photoURL).trim() : user.photoURL;
    const avatarFileId = req.body?.avatarFileId !== undefined ? String(req.body.avatarFileId).trim() : user.avatarFileId;

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Name must be 2 to 100 characters.' });
      return;
    }

    user.name = name;
    user.department = department;
    user.batch = batch;
    user.semester = semester;
    if (photoURL.startsWith('/api/media/') || photoURL === '') {
      user.photoURL = photoURL;
    }
    if (avatarFileId && db.media[avatarFileId]) {
      db.media[avatarFileId].ownerUid = user.uid;
      user.avatarFileId = avatarFileId;
    }
    user.updatedAt = new Date().toISOString();
    db.users[user.uid] = user;
    saveDb(db);
    res.json({ user: toPublicUser(user, true, isUserOnline(user.uid)) });
  });

  app.post('/api/users/me/change-password', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();
    db.users[user.uid] = user;
    saveDb(db);
    res.json({ ok: true, user: toPublicUser(user, true, isUserOnline(user.uid)) });
  });

  // --- Real-Time SSE Events ---
  app.get('/api/events', (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req, true);
    if (!user) {
      res.status(401).end();
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client: SseClient = {
      id: generateId('sse'),
      uid: user.uid,
      role: user.role,
      res,
    };
    sseClients.add(client);
    sendSse(client, 'connected', { uid: user.uid });
    broadcastPresence();

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(client);
      broadcastPresence();
    });
  });

  // --- Chunked Unlimited Upload API (bypasses proxy 32MB caps cleanly!) ---
  app.post('/api/media/upload/init', (req: Request, res: Response) => {
    cleanupOldChunkSessions();
    if (!hasValidOrigin(req)) {
      res.status(403).json({ error: 'Request origin rejected.' });
      return;
    }
    const user = requireAuth(req, res, true);
    if (!user) return;
    const db = loadDb();

    const sectionRaw = String(req.body?.section || '').toLowerCase();
    const roomId = String(req.body?.roomId || '').trim();
    const fileName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || '').trim();
    const totalChunks = Math.max(1, Math.min(20000, Number(req.body?.totalChunks || 1)));

    const meta = resolveMediaMeta(mimeType, fileName);
    if (!meta) {
      res.status(400).json({ error: 'Unsupported file format. Choose a photo, video, or audio file.' });
      return;
    }

    let targetSection: SectionType | 'chat' | 'avatar';
    if (sectionRaw === 'avatar') {
      targetSection = 'avatar';
    } else if (sectionRaw === 'chat') {
      if (!roomId || !canAccessRoom(user, roomId, db)) {
        res.status(403).json({ error: 'You cannot share media in that chat.' });
        return;
      }
      targetSection = 'chat';
    } else {
      const sec = sectionRaw as SectionType;
      if (!VALID_SECTIONS.has(sec) || !canViewSection(user.role, sec)) {
        res.status(403).json({ error: 'You are not allowed to upload to that section.' });
        return;
      }
      targetSection = sec;
    }

    const uploadId = crypto.randomUUID().replace(/-/g, '');
    const fileId = crypto.randomUUID().replace(/-/g, '');
    const tempDir = path.resolve(CHUNK_ROOT, uploadId);
    fs.mkdirSync(tempDir, { recursive: true });

    chunkSessions.set(uploadId, {
      uploadId,
      fileId,
      ownerUid: user.uid,
      section: targetSection,
      roomId: targetSection === 'chat' ? roomId : undefined,
      mimeType: meta.mimeType,
      ext: meta.ext,
      mediaType: meta.mediaType,
      totalChunks,
      receivedChunks: new Set<number>(),
      tempDir,
      createdAt: Date.now(),
    });

    res.status(201).json({ uploadId, fileId, mediaType: meta.mediaType });
  });

  app.post(
    '/api/media/upload/chunk',
    (req: Request, res: Response, next: NextFunction) => {
      if (!hasValidOrigin(req)) {
        res.status(403).json({ error: 'Request origin rejected.' });
        return;
      }
      chunkUploadMulter.single('chunk')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Chunk upload failed.' });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const user = requireAuth(req, res, true);
      if (!user) return;
      const uploadId = String(req.body?.uploadId || '');
      const index = Number(req.body?.index);
      const sess = chunkSessions.get(uploadId);
      if (!sess || sess.ownerUid !== user.uid) {
        res.status(404).json({ error: 'Upload session expired. Please try again.' });
        return;
      }
      if (!Number.isInteger(index) || index < 0 || index >= sess.totalChunks) {
        res.status(400).json({ error: 'Invalid chunk index.' });
        return;
      }
      if (!req.file?.buffer) {
        res.status(400).json({ error: 'Missing chunk data.' });
        return;
      }
      const chunkPath = path.resolve(sess.tempDir, `part-${index}`);
      fs.writeFileSync(chunkPath, req.file.buffer);
      sess.receivedChunks.add(index);
      res.json({ ok: true, index, received: sess.receivedChunks.size, total: sess.totalChunks });
    }
  );

  app.post('/api/media/upload/complete', async (req: Request, res: Response) => {
    const user = requireAuth(req, res, true);
    if (!user) return;
    const uploadId = String(req.body?.uploadId || '');
    const sess = chunkSessions.get(uploadId);
    if (!sess || sess.ownerUid !== user.uid) {
      res.status(404).json({ error: 'Upload session not found or expired.' });
      return;
    }
    if (sess.receivedChunks.size !== sess.totalChunks) {
      res.status(400).json({
        error: `Upload incomplete (${sess.receivedChunks.size}/${sess.totalChunks} chunks received).`,
      });
      return;
    }

    ensureDirs();
    const outPath = safeResolveUpload(`${sess.fileId}${sess.ext}`);
    try {
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(outPath);
        out.on('error', reject);
        out.on('finish', () => resolve());
        let idx = 0;
        const appendNext = () => {
          if (idx >= sess.totalChunks) {
            out.end();
            return;
          }
          const partPath = path.resolve(sess.tempDir, `part-${idx}`);
          idx += 1;
          const rs = fs.createReadStream(partPath);
          rs.on('error', (err) => {
            out.destroy();
            reject(err);
          });
          rs.on('end', appendNext);
          rs.pipe(out, { end: false });
        };
        appendNext();
      });

      let finalExt = sess.ext;
      let finalMime = sess.mimeType;
      let finalSize = fs.statSync(outPath).size;

      if (sess.mediaType === 'video') {
        const optimized = await optimizeUploadedVideo(sess.fileId, outPath, sess.ext);
        finalExt = optimized.ext;
        finalMime = optimized.mimeType;
        finalSize = optimized.size;
      }

      const db = loadDb();
      const rec: MediaIndexRecord = {
        fileId: sess.fileId,
        ownerUid: user.uid,
        section: sess.section,
        ...(sess.roomId ? { roomId: sess.roomId } : {}),
        mimeType: finalMime,
        ext: finalExt,
        mediaType: sess.mediaType,
        size: finalSize,
        createdAt: new Date().toISOString(),
      };
      db.media[sess.fileId] = rec;
      saveDb(db);

      res.status(201).json({
        fileId: rec.fileId,
        mediaUrl: `/api/media/${rec.fileId}`,
        mediaType: rec.mediaType,
        size: rec.size,
      });
    } catch (err) {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to finalize uploaded file.',
      });
    } finally {
      chunkSessions.delete(uploadId);
      try {
        fs.rmSync(sess.tempDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  // --- Direct Single-Shot Media Upload (kept for compatibility / small files) ---
  app.post(
    '/api/media/upload',
    (req: Request, res: Response, next: NextFunction) => {
      if (!hasValidOrigin(req)) {
        res.status(403).json({ error: 'Request origin rejected.' });
        return;
      }
      uploadAnyMedia.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const user = requireAuth(req, res, true);
      if (!user) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        return;
      }
      const db = loadDb();
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Select a photo, video, or audio file to upload.' });
        return;
      }

      const sectionRaw = String(req.body?.section || '').toLowerCase();
      const roomId = String(req.body?.roomId || '').trim();
      let targetSection: SectionType | 'chat' | 'avatar';

      if (sectionRaw === 'avatar') {
        targetSection = 'avatar';
      } else if (sectionRaw === 'chat') {
        if (!roomId || !canAccessRoom(user, roomId, db)) {
          if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
          res.status(403).json({ error: 'You cannot share media in that chat.' });
          return;
        }
        targetSection = 'chat';
      } else {
        const sec = sectionRaw as SectionType;
        if (!VALID_SECTIONS.has(sec) || !canViewSection(user.role, sec)) {
          if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
          res.status(403).json({ error: 'You are not allowed to upload to that section.' });
          return;
        }
        targetSection = sec;
      }

      const meta = resolveMediaMeta(file.mimetype, file.originalname);
      const ext = path.extname(file.filename) || meta?.ext || '.bin';
      const fileId = path.basename(file.filename, ext);
      const mediaType: MediaType = meta?.mediaType || (file.mimetype.startsWith('image/') ? 'image' : file.mimetype.startsWith('audio/') ? 'audio' : 'video');

      const rec: MediaIndexRecord = {
        fileId,
        ownerUid: user.uid,
        section: targetSection,
        ...(targetSection === 'chat' ? { roomId } : {}),
        mimeType: meta?.mimeType || file.mimetype,
        ext,
        mediaType,
        size: file.size,
        createdAt: new Date().toISOString(),
      };
      db.media[fileId] = rec;
      saveDb(db);

      res.status(201).json({
        fileId,
        mediaUrl: `/api/media/${fileId}`,
        mediaType: rec.mediaType,
        size: rec.size,
      });
    }
  );

  app.get('/api/media/:fileId', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!FILE_ID_PATTERN.test(fileId)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }
    const db = loadDb();
    const record = db.media[fileId];
    if (!record) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    // Avatars may be viewed during signup preview or by signed-in members
    if (record.section !== 'avatar') {
      let user = getAuthenticatedUser(req, true);
      if (!user && typeof req.query.mt === 'string') {
        const verifiedMt = verifyMediaToken(req.query.mt);
        if (verifiedMt) user = db.users[verifiedMt.uid] || null;
      }
      if (!user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (record.section === 'chat') {
        if (!record.roomId || !canAccessRoom(user, record.roomId, db)) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
      } else if (!canViewSection(user.role, record.section)) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
    }

    let filePath: string;
    try {
      filePath = safeResolveUpload(`${record.fileId}${record.ext}`);
    } catch {
      res.status(400).json({ error: 'Invalid file reference.' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File no longer available.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    if (total === 0) {
      res.status(404).json({ error: 'Media file is empty.' });
      return;
    }

    const servedMime =
      record.mediaType === 'video' && (record.ext === '.mov' || record.ext === '.m4v')
        ? 'video/mp4'
        : record.mimeType;

    res.setHeader('Content-Type', servedMime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Accept-Ranges', 'bytes');

    const streamFile = (start?: number, end?: number) => {
      const rs =
        start !== undefined && end !== undefined
          ? fs.createReadStream(filePath, { start, end })
          : fs.createReadStream(filePath);
      rs.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      req.on('close', () => {
        rs.destroy();
      });
      rs.pipe(res);
    };

    const range = req.headers.range;
    if (range && (record.mediaType === 'video' || record.mediaType === 'audio')) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const maxChunk = 4 * 1024 * 1024; // 4 MB range cap for instant playback & smooth seeking
        const requestedEnd = match[2] ? Number(match[2]) : Math.min(start + maxChunk - 1, total - 1);
        const end = Math.min(requestedEnd, total - 1);
        if (start >= total || start > end || !Number.isFinite(start) || !Number.isFinite(end)) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', end - start + 1);
        streamFile(start, end);
        return;
      }
    }

    res.setHeader('Content-Length', total);
    streamFile();
  });

  // --- Social Feed / Moments Endpoints ---
  app.get('/api/memories', (req: Request, res: Response) => {
    const user = requireAuth(req, res, false);
    if (!user) return;
    const db = loadDb();
    const scope = String(req.query.scope || 'foryou').toLowerCase();
    const mediaTypeFilter = String(req.query.mediaType || 'all').toLowerCase();
    const search = String(req.query.q || '').trim().toLowerCase();

    let items = Object.values(db.memories).filter((m) => canViewSection(user.role, m.section));

    if (scope === 'collective' || scope === 'boys' || scope === 'girls') {
      items = items.filter((m) => m.section === scope);
    } else if (scope === 'videos') {
      items = items.filter((m) => m.mediaType === 'video');
    } else if (scope === 'samebatch') {
      items = items.filter(
        (m) => Boolean(user.batch) && normalizeBatchKey(m.ownerBatch) === normalizeBatchKey(user.batch)
      );
    }

    if (mediaTypeFilter === 'image' || mediaTypeFilter === 'video') {
      items = items.filter((m) => m.mediaType === mediaTypeFilter);
    }

    if (search) {
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(search) ||
          m.location.toLowerCase().includes(search) ||
          m.caption.toLowerCase().includes(search) ||
          m.ownerName.toLowerCase().includes(search) ||
          m.ownerRoll.toLowerCase().includes(search) ||
          m.ownerBatch.toLowerCase().includes(search) ||
          (m.ownerDepartment || '').toLowerCase().includes(search) ||
          (m.ownerSemester || '').toLowerCase().includes(search) ||
          m.eventYear.includes(search)
      );
    }

    const mapped = items.map((m) => sanitizeMemoryForUser(m, user));

    if (scope === 'foryou') {
      mapped.sort((a, b) => {
        const scoreA =
          (a.isSameBatch ? 120 : 0) +
          (a.isSameDept ? 45 : 0) +
          (a.isSameSemester ? 25 : 0) +
          (a.section === 'collective' ? 18 : 15) +
          Math.min(30, a.likesCount * 2 + a.commentsCount * 3);
        const scoreB =
          (b.isSameBatch ? 120 : 0) +
          (b.isSameDept ? 45 : 0) +
          (b.isSameSemester ? 25 : 0) +
          (b.section === 'collective' ? 18 : 15) +
          Math.min(30, b.likesCount * 2 + b.commentsCount * 3);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.eventDate.localeCompare(a.eventDate);
      });
    } else {
      mapped.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    }

    res.json({ memories: mapped });
  });

  app.post('/api/memories', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();

    const section = String(req.body?.section || '').toLowerCase() as SectionType;
    const mediaType = String(req.body?.mediaType || '').toLowerCase() as MediaType;
    const mediaUrl = String(req.body?.mediaUrl || '').trim();
    const mediaFileId = String(req.body?.mediaFileId || '').trim();
    const title = String(req.body?.title || '').trim();
    const caption = String(req.body?.caption || '').trim().slice(0, 2000);
    const location = String(req.body?.location || '').trim();
    const locationPlaceId = String(req.body?.locationPlaceId || '').trim().slice(0, 128);
    const latRaw = Number(req.body?.locationLat);
    const lngRaw = Number(req.body?.locationLng);
    const hasCoords =
      Number.isFinite(latRaw) &&
      Number.isFinite(lngRaw) &&
      latRaw >= -90 &&
      latRaw <= 90 &&
      lngRaw >= -180 &&
      lngRaw <= 180;
    const eventDate = String(req.body?.eventDate || new Date().toISOString().slice(0, 16)).trim();
    const eventYear = eventDate.slice(0, 4).match(/^[0-9]{4}$/)
      ? eventDate.slice(0, 4)
      : String(new Date().getFullYear());

    if (!VALID_SECTIONS.has(section) || !canViewSection(user.role, section)) {
      res.status(403).json({ error: 'You cannot post to that section.' });
      return;
    }
    if (mediaType !== 'image' && mediaType !== 'video') {
      res.status(400).json({ error: 'Invalid media type.' });
      return;
    }
    if (!mediaUrl.startsWith('/api/media/') && !mediaUrl.startsWith('/src/assets/images/')) {
      res.status(400).json({ error: 'Invalid media URL.' });
      return;
    }
    if (title.length < 2 || title.length > 140) {
      res.status(400).json({ error: 'Enter a title (2 to 140 characters).' });
      return;
    }
    if (location.length < 2 || location.length > 180) {
      res.status(400).json({ error: 'Enter a location (2 to 180 characters).' });
      return;
    }

    // Automatically purge sample/dummy data the moment real student content is uploaded!
    const sampleIds = Object.values(db.memories)
      .filter((m) => m.isSample)
      .map((m) => m.id);
    for (const sid of sampleIds) {
      delete db.memories[sid];
      broadcastDeletedIdToAll(sid);
    }

    const now = new Date().toISOString();
    const memory: MemoryRecord = {
      id: generateId('mem'),
      ownerUid: user.uid,
      ownerName: user.name,
      ownerRoll: user.rollNumber,
      ownerRole: user.role,
      ownerBatch: user.batch,
      ownerDepartment: user.department,
      ownerSemester: user.semester || '',
      ownerPhotoURL: user.photoURL || '',
      section,
      mediaType,
      mediaUrl,
      mediaFileId,
      title,
      caption,
      location,
      ...(locationPlaceId ? { locationPlaceId } : {}),
      ...(hasCoords ? { locationLat: latRaw, locationLng: lngRaw } : {}),
      eventDate,
      eventYear,
      likes: [],
      comments: [],
      isSample: false,
      createdAt: now,
      updatedAt: now,
    };

    db.memories[memory.id] = memory;
    saveDb(db);
    broadcastMemoryEvent('memory:created', memory);
    res.status(201).json({ memory: sanitizeMemoryForUser(memory, user), clearedSamples: sampleIds.length });
  });

  app.patch('/api/memories/:id', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const memory = db.memories[String(req.params.id)];
    if (!memory) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (user.role !== 'admin' && memory.ownerUid !== user.uid) {
      res.status(403).json({ error: 'Only the uploader or admin can edit this post.' });
      return;
    }
    const title = String(req.body?.title ?? memory.title).trim();
    const location = String(req.body?.location ?? memory.location).trim();
    const caption = String(req.body?.caption ?? memory.caption).trim().slice(0, 2000);
    const eventDate = String(req.body?.eventDate ?? memory.eventDate).trim();
    if (title.length < 2 || location.length < 2) {
      res.status(400).json({ error: 'Title and location are required.' });
      return;
    }
    memory.title = title.slice(0, 140);
    memory.location = location.slice(0, 180);
    if (typeof req.body?.locationPlaceId === 'string') {
      memory.locationPlaceId = req.body.locationPlaceId.trim().slice(0, 128);
    }
    if (
      typeof req.body?.locationLat === 'number' &&
      typeof req.body?.locationLng === 'number' &&
      Number.isFinite(req.body.locationLat) &&
      Number.isFinite(req.body.locationLng)
    ) {
      memory.locationLat = req.body.locationLat;
      memory.locationLng = req.body.locationLng;
    }
    memory.caption = caption;
    memory.eventDate = eventDate.slice(0, 40);
    memory.eventYear = memory.eventDate.slice(0, 4).match(/^[0-9]{4}$/)
      ? memory.eventDate.slice(0, 4)
      : memory.eventYear;
    memory.updatedAt = new Date().toISOString();
    saveDb(db);
    broadcastMemoryEvent('memory:updated', memory);
    res.json({ memory: sanitizeMemoryForUser(memory, user) });
  });

  app.delete('/api/memories/:id', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const id = String(req.params.id);
    const memory = db.memories[id];
    if (!memory) {
      res.json({ ok: true });
      return;
    }
    if (user.role !== 'admin' && memory.ownerUid !== user.uid) {
      res.status(403).json({ error: 'Only the uploader or admin can delete this post.' });
      return;
    }
    deleteDiskMedia(memory.mediaFileId, db);
    delete db.memories[id];
    saveDb(db);
    broadcastMemoryEvent('memory:deleted', memory, id);
    res.json({ ok: true });
  });

  app.post('/api/memories/:id/like', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const memory = db.memories[String(req.params.id)];
    if (!memory || !canViewSection(user.role, memory.section)) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const idx = memory.likes.indexOf(user.uid);
    if (idx >= 0) memory.likes.splice(idx, 1);
    else memory.likes.push(user.uid);
    memory.updatedAt = new Date().toISOString();
    saveDb(db);
    broadcastMemoryEvent('memory:updated', memory);
    res.json({ memory: sanitizeMemoryForUser(memory, user) });
  });

  app.post('/api/memories/:id/comments', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const memory = db.memories[String(req.params.id)];
    if (!memory || !canViewSection(user.role, memory.section)) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const text = String(req.body?.text || '').trim().slice(0, 500);
    if (!text) {
      res.status(400).json({ error: 'Enter a comment.' });
      return;
    }
    const comment: CommentRecord = {
      id: generateId('cmt'),
      ownerUid: user.uid,
      ownerName: user.name,
      ownerRoll: user.rollNumber,
      ownerRole: user.role,
      ownerPhotoURL: user.photoURL || '',
      text,
      createdAt: new Date().toISOString(),
    };
    memory.comments.push(comment);
    memory.updatedAt = new Date().toISOString();
    saveDb(db);
    broadcastMemoryEvent('memory:updated', memory);
    res.status(201).json({ comment, memory: sanitizeMemoryForUser(memory, user) });
  });

  app.delete('/api/memories/:id/comments/:commentId', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const memory = db.memories[String(req.params.id)];
    if (!memory) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const commentId = String(req.params.commentId);
    const comment = memory.comments.find((c) => c.id === commentId);
    if (!comment) {
      res.json({ ok: true });
      return;
    }
    if (user.role !== 'admin' && comment.ownerUid !== user.uid) {
      res.status(403).json({ error: 'Only the author or admin can delete this comment.' });
      return;
    }
    memory.comments = memory.comments.filter((c) => c.id !== commentId);
    memory.updatedAt = new Date().toISOString();
    saveDb(db);
    broadcastMemoryEvent('memory:updated', memory);
    res.json({ memory: sanitizeMemoryForUser(memory, user) });
  });

  // --- WhatsApp-Style Chat Endpoints ---
  app.get('/api/chat/directory', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();

    const countUnread = (roomId: string) => {
      const list = db.messages[roomId] || [];
      return list.filter(
        (m) => m.senderUid !== user.uid && !(m.readBy || []).includes(user.uid)
      ).length;
    };

    const contacts = Object.values(db.users)
      .filter((u) => u.uid !== user.uid && canChatWith(user.role, u.role))
      .map((u) => {
        const roomId = makeDmRoomId(user.uid, u.uid);
        const list = db.messages[roomId] || [];
        return {
          ...toPublicUser(u, false, isUserOnline(u.uid)),
          roomId,
          isDeveloper: u.role === 'admin',
          lastMessage: list[list.length - 1] || null,
          messageCount: list.length,
          unreadCount: countUnread(roomId),
        };
      })
      .sort((a, b) => {
        const aTime = a.lastMessage?.createdAt || '';
        const bTime = b.lastMessage?.createdAt || '';
        if (aTime !== bTime) return bTime.localeCompare(aTime);
        if (Boolean(b.isDeveloper) !== Boolean(a.isDeveloper)) return b.isDeveloper ? 1 : -1;
        const aSameBatch = normalizeBatchKey(a.batch) === normalizeBatchKey(user.batch) ? 1 : 0;
        const bSameBatch = normalizeBatchKey(b.batch) === normalizeBatchKey(user.batch) ? 1 : 0;
        if (bSameBatch !== aSameBatch) return bSameBatch - aSameBatch;
        return a.name.localeCompare(b.name);
      });

    const batchKey = normalizeBatchKey(user.batch);
    const groups: Array<{
      roomId: string;
      title: string;
      subtitle: string;
      kind: 'collective' | 'section' | 'batch' | 'support';
    }> = [
      {
        roomId: 'group_collective',
        title: 'Collective Campus Chat',
        subtitle: 'Shared room for all students & teachers',
        kind: 'collective',
      },
    ];
    if (user.role === 'boy' || user.role === 'teacher' || user.role === 'admin') {
      groups.push({
        roomId: 'group_boys',
        title: 'Boys Chat',
        subtitle: 'Private boys community room',
        kind: 'section',
      });
    }
    if (user.role === 'girl' || user.role === 'teacher' || user.role === 'admin') {
      groups.push({
        roomId: 'group_girls',
        title: 'Girls Chat',
        subtitle: 'Private girls community room',
        kind: 'section',
      });
    }
    if (user.batch && user.role !== 'admin') {
      const sec = user.role === 'girl' ? 'girls' : user.role === 'boy' ? 'boys' : 'collective';
      groups.unshift({
        roomId: `batch_${batchKey}_${sec}`,
        title: `Batch ${user.batch} Lounge`,
        subtitle: sec === 'collective' ? 'Your batch room' : `Batch ${user.batch} (${sec})`,
        kind: 'batch',
      });
    }

    // Show guest developer-inquiry rooms strictly to the Admin/Developer
    if (user.role === 'admin') {
      const supportList = Object.values(db.supportRooms || {}).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      for (const s of supportList) {
        groups.unshift({
          roomId: s.roomId,
          title: `${s.guestName}${s.guestRoll ? ` (${s.guestRoll})` : ''}`,
          subtitle: s.guestContact ? `Developer inquiry · ${s.guestContact}` : 'Developer inquiry (Guest)',
          kind: 'support',
        });
      }
    }

    res.json({
      groups: groups.map((g) => {
        const list = db.messages[g.roomId] || [];
        return {
          ...g,
          lastMessage: list[list.length - 1] || null,
          messageCount: list.length,
          unreadCount: countUnread(g.roomId),
          pinnedMessageId: db.pinnedMessages?.[g.roomId] || '',
        };
      }),
      contacts,
    });
  });

  app.get('/api/chat/rooms/:roomId/messages', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'You cannot access this chat.' });
      return;
    }
    res.json({
      messages: (db.messages[roomId] || []).slice(-250),
      pinnedMessageId: db.pinnedMessages?.[roomId] || '',
    });
  });

  app.post('/api/chat/rooms/:roomId/messages', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'You cannot message this chat.' });
      return;
    }
    const text = String(req.body?.text || '').trim().slice(0, 1500);
    const mediaUrl = String(req.body?.mediaUrl || '').trim();
    const mediaFileId = String(req.body?.mediaFileId || '').trim();
    const mediaTypeRaw = String(req.body?.mediaType || '').trim();
    const mediaType: MediaType | '' =
      mediaTypeRaw === 'image' || mediaTypeRaw === 'video' || mediaTypeRaw === 'audio'
        ? mediaTypeRaw
        : '';
    const audioDurationSec = Number.isFinite(Number(req.body?.audioDurationSec))
      ? Math.max(0, Math.round(Number(req.body.audioDurationSec)))
      : undefined;

    let replyTo: ChatReplyRef | null = null;
    if (req.body?.replyTo && typeof req.body.replyTo === 'object' && req.body.replyTo.id) {
      const targetMsg = (db.messages[roomId] || []).find((m) => m.id === String(req.body.replyTo.id));
      if (targetMsg) {
        replyTo = {
          id: targetMsg.id,
          senderName: targetMsg.senderName,
          text: targetMsg.text.slice(0, 140),
          mediaType: targetMsg.mediaType,
        };
      }
    }

    if (!text && !mediaUrl) {
      res.status(400).json({ error: 'Type a message or attach media.' });
      return;
    }
    if (mediaUrl && !mediaUrl.startsWith('/api/media/') && !mediaUrl.startsWith('/src/assets/images/')) {
      res.status(400).json({ error: 'Invalid shared media URL.' });
      return;
    }
    if (mediaUrl.startsWith('/api/media/')) {
      const refFileId = mediaUrl.slice('/api/media/'.length).trim();
      const mediaRec = db.media[refFileId];
      if (!mediaRec) {
        res.status(404).json({ error: 'Referenced media was not found.' });
        return;
      }
      if (mediaRec.section === 'chat') {
        if (!mediaRec.roomId || !canAccessRoom(user, mediaRec.roomId, db)) {
          res.status(403).json({ error: 'You cannot share that private chat media.' });
          return;
        }
      } else if (mediaRec.section !== 'avatar' && !canViewSection(user.role, mediaRec.section)) {
        res.status(403).json({ error: 'You cannot share media from a restricted section.' });
        return;
      }
    }

    const message: ChatMessage = {
      id: generateId('msg'),
      roomId,
      senderUid: user.uid,
      senderName: user.name,
      senderRoll: user.rollNumber,
      senderRole: user.role,
      senderPhotoURL: user.photoURL || '',
      text,
      mediaUrl,
      mediaFileId,
      mediaType,
      ...(audioDurationSec !== undefined ? { audioDurationSec } : {}),
      ...(replyTo ? { replyTo } : {}),
      reactions: {},
      readBy: [user.uid],
      starredBy: [],
      createdAt: new Date().toISOString(),
    };
    if (!db.messages[roomId]) db.messages[roomId] = [];
    db.messages[roomId].push(message);
    if (db.messages[roomId].length > 500) db.messages[roomId] = db.messages[roomId].slice(-500);
    saveDb(db);
    broadcastRoomEvent('chat:message', roomId, message);
    res.status(201).json({ message });
  });

  app.patch('/api/chat/rooms/:roomId/messages/:messageId', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    const messageId = String(req.params.messageId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const list = db.messages[roomId] || [];
    const target = list.find((m) => m.id === messageId);
    if (!target) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (target.senderUid !== user.uid) {
      res.status(403).json({ error: 'Only the sender can edit this message.' });
      return;
    }
    const text = String(req.body?.text || '').trim().slice(0, 1500);
    if (!text && !target.mediaUrl) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    target.text = text;
    target.editedAt = new Date().toISOString();
    saveDb(db);
    broadcastRoomEvent('chat:updated', roomId, target);
    res.json({ message: target });
  });

  app.post('/api/chat/rooms/:roomId/messages/:messageId/react', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    const messageId = String(req.params.messageId || '');
    const emoji = String(req.body?.emoji || '').trim().slice(0, 8);
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!emoji) {
      res.status(400).json({ error: 'Pick a reaction.' });
      return;
    }
    const target = (db.messages[roomId] || []).find((m) => m.id === messageId);
    if (!target) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (!target.reactions) target.reactions = {};
    const existing = target.reactions[emoji] || [];
    const idx = existing.indexOf(user.uid);
    if (idx >= 0) {
      existing.splice(idx, 1);
      if (existing.length === 0) delete target.reactions[emoji];
      else target.reactions[emoji] = existing;
    } else {
      target.reactions[emoji] = [...existing, user.uid];
    }
    saveDb(db);
    broadcastRoomEvent('chat:updated', roomId, target);
    res.json({ message: target });
  });

  app.post('/api/chat/rooms/:roomId/messages/:messageId/star', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    const messageId = String(req.params.messageId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const target = (db.messages[roomId] || []).find((m) => m.id === messageId);
    if (!target) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (!target.starredBy) target.starredBy = [];
    const idx = target.starredBy.indexOf(user.uid);
    if (idx >= 0) target.starredBy.splice(idx, 1);
    else target.starredBy.push(user.uid);
    saveDb(db);
    res.json({ message: target });
  });

  app.post('/api/chat/rooms/:roomId/pin', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    const messageId = String(req.body?.messageId || '').trim();
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!db.pinnedMessages) db.pinnedMessages = {};
    if (!messageId || db.pinnedMessages[roomId] === messageId) {
      delete db.pinnedMessages[roomId];
    } else {
      db.pinnedMessages[roomId] = messageId;
    }
    saveDb(db);
    broadcastRoomEvent('chat:pinned', roomId, { roomId, pinnedMessageId: db.pinnedMessages[roomId] || '' });
    res.json({ pinnedMessageId: db.pinnedMessages[roomId] || '' });
  });

  app.post('/api/chat/rooms/:roomId/read', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const list = db.messages[roomId] || [];
    let changed = false;
    for (const m of list) {
      if (!m.readBy) m.readBy = [];
      if (!m.readBy.includes(user.uid)) {
        m.readBy.push(user.uid);
        changed = true;
      }
    }
    if (changed) {
      saveDb(db);
      broadcastRoomEvent('chat:read', roomId, { roomId, readerUid: user.uid });
    }
    res.json({ ok: true });
  });

  app.post('/api/chat/rooms/:roomId/typing', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).end();
      return;
    }
    broadcastRoomEvent('chat:typing', roomId, {
      roomId,
      uid: user.uid,
      name: user.name,
      isTyping: Boolean(req.body?.isTyping),
    });
    res.json({ ok: true });
  });

  app.delete('/api/chat/rooms/:roomId/messages/:messageId', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = loadDb();
    const roomId = String(req.params.roomId || '');
    const messageId = String(req.params.messageId || '');
    if (!canAccessRoom(user, roomId, db)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const list = db.messages[roomId] || [];
    const target = list.find((m) => m.id === messageId);
    if (!target) {
      res.json({ ok: true });
      return;
    }
    if (user.role !== 'admin' && target.senderUid !== user.uid) {
      res.status(403).json({ error: 'Only the sender or admin can delete this message.' });
      return;
    }
    if (target.mediaFileId) deleteDiskMedia(target.mediaFileId, db);
    db.messages[roomId] = list.filter((m) => m.id !== messageId);
    if (db.pinnedMessages?.[roomId] === messageId) delete db.pinnedMessages[roomId];
    saveDb(db);
    broadcastRoomEvent('chat:deleted', roomId, { roomId, messageId });
    res.json({ ok: true });
  });

  // --- Admin Endpoints (Sole Admin Only) ---
  app.get('/api/admin/overview', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    res.json({
      allowlist: Object.values(db.allowlist).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      profiles: Object.values(db.users)
        .map((u) => toPublicUser(u, true, isUserOnline(u.uid)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      memories: Object.values(db.memories)
        .map((m) => sanitizeMemoryForUser(m, user))
        .sort((a, b) => b.eventDate.localeCompare(a.eventDate)),
      resetRequests: db.resetRequests,
      settings: db.settings,
      totalMessages: Object.values(db.messages).reduce((acc, arr) => acc + arr.length, 0),
    });
  });

  app.patch('/api/admin/settings', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    if (typeof req.body?.requireAllowlist === 'boolean') {
      db.settings.requireAllowlist = req.body.requireAllowlist;
    }
    if (req.body?.developerPhotoURL !== undefined) {
      const nextUrl = String(req.body.developerPhotoURL || '').trim();
      if (nextUrl === '' || nextUrl.startsWith('/api/media/')) {
        db.settings.developerPhotoURL = nextUrl;
      }
    }
    if (req.body?.developerAvatarFileId && db.media[String(req.body.developerAvatarFileId)]) {
      db.media[String(req.body.developerAvatarFileId)].ownerUid = user.uid;
    }
    saveDb(db);
    res.json({ settings: db.settings });
  });

  app.post('/api/admin/reset-requests/:id/resolve', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const item = db.resetRequests.find((r) => r.id === String(req.params.id));
    if (!item) {
      res.status(404).json({ error: 'Reset request not found.' });
      return;
    }
    const target = db.users[item.userUid];
    if (!target) {
      res.status(404).json({ error: 'User account no longer exists.' });
      return;
    }
    const customPass = String(req.body?.tempPassword || '').trim();
    const tempPassword = customPass.length >= 6 ? customPass : generateTempPassword();
    target.passwordHash = hashPassword(tempPassword);
    target.mustChangePassword = true;
    target.updatedAt = new Date().toISOString();
    item.status = 'resolved';
    item.resolvedAt = new Date().toISOString();
    saveDb(db);

    res.json({ request: item, tempPassword, userName: target.name, phone: target.phone });
  });

  app.post('/api/admin/reset-requests/:id/dismiss', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const item = db.resetRequests.find((r) => r.id === String(req.params.id));
    if (item) {
      item.status = 'dismissed';
      item.resolvedAt = new Date().toISOString();
      saveDb(db);
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/users/:uid/reset-password', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const target = db.users[String(req.params.uid)];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const customPass = String(req.body?.tempPassword || '').trim();
    const tempPassword = customPass.length >= 6 ? customPass : generateTempPassword();
    target.passwordHash = hashPassword(tempPassword);
    target.mustChangePassword = true;
    target.updatedAt = new Date().toISOString();
    // Resolve any pending requests for this user
    for (const r of db.resetRequests) {
      if (r.userUid === target.uid && r.status === 'pending') {
        r.status = 'resolved';
        r.resolvedAt = new Date().toISOString();
      }
    }
    saveDb(db);
    res.json({ tempPassword, userName: target.name, phone: target.phone });
  });

  app.post('/api/admin/allowlist', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const rawRoll = String(req.body?.rollNumber || '').trim();
    const normalizedRoll = normalizeRoll(rawRoll);
    const role = String(req.body?.role || '').toLowerCase() as AssignableRole;
    if (!ROLL_PATTERN.test(normalizedRoll)) {
      res.status(400).json({ error: 'Enter a valid roll number.' });
      return;
    }
    if (!VALID_ASSIGNABLE_ROLES.has(role)) {
      res.status(400).json({ error: 'Group must be boy, girl, or teacher.' });
      return;
    }
    if (db.allowlist[normalizedRoll]) {
      res.status(409).json({ error: `${normalizedRoll} is already listed.` });
      return;
    }
    const now = new Date().toISOString();
    const entry: AllowlistRecord = {
      rollNumber: rawRoll.toUpperCase().slice(0, 32),
      normalizedRoll,
      expectedName: String(req.body?.expectedName || '').trim().slice(0, 100),
      department: String(req.body?.department || '').trim().slice(0, 80),
      batch: String(req.body?.batch || '').trim().slice(0, 20),
      semester: String(req.body?.semester || '').trim().slice(0, 40),
      role,
      claimed: false,
      claimedByUid: '',
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.allowlist[normalizedRoll] = entry;
    saveDb(db);
    res.status(201).json({ entry });
  });

  app.post('/api/admin/allowlist/bulk', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const text = String(req.body?.text || '');
    const defaultRoleRaw = String(req.body?.defaultRole || 'boy').toLowerCase() as AssignableRole;
    const defaultRole: AssignableRole = VALID_ASSIGNABLE_ROLES.has(defaultRoleRaw) ? defaultRoleRaw : 'boy';
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 200);
    const added: AllowlistRecord[] = [];
    const now = new Date().toISOString();
    for (const line of lines) {
      const parts = line.split(',').map((p) => p.trim());
      const rawRoll = parts[0] || '';
      const normRoll = normalizeRoll(rawRoll);
      if (!ROLL_PATTERN.test(normRoll) || db.allowlist[normRoll]) continue;
      const rawRole = (parts[1] || '').toLowerCase();
      const role: AssignableRole =
        rawRole === 'girl' || rawRole === 'female'
          ? 'girl'
          : rawRole === 'teacher' || rawRole === 'faculty'
            ? 'teacher'
            : rawRole === 'boy' || rawRole === 'male'
              ? 'boy'
              : defaultRole;
      const entry: AllowlistRecord = {
        rollNumber: rawRoll.toUpperCase().slice(0, 32),
        normalizedRoll: normRoll,
        expectedName: (parts[2] || '').slice(0, 100),
        department: (parts[3] || '').slice(0, 80),
        batch: (parts[4] || '').slice(0, 20),
        role,
        claimed: false,
        claimedByUid: '',
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      };
      db.allowlist[normRoll] = entry;
      added.push(entry);
    }
    if (added.length > 0) saveDb(db);
    res.status(201).json({ added });
  });

  app.delete('/api/admin/allowlist/:normalizedRoll', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    delete db.allowlist[normalizeRoll(String(req.params.normalizedRoll))];
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/admin/allowlist/:normalizedRoll/release', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const db = loadDb();
    const entry = db.allowlist[normalizeRoll(String(req.params.normalizedRoll))];
    if (!entry) {
      res.status(404).json({ error: 'Roll number not found.' });
      return;
    }
    entry.claimed = false;
    entry.claimedByUid = '';
    entry.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ entry });
  });

  app.delete('/api/admin/users/:uid', (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user || user.role !== 'admin') {
      if (user) res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const targetUid = String(req.params.uid);
    if (targetUid === user.uid) {
      res.status(400).json({ error: 'You cannot delete your own admin account.' });
      return;
    }
    const db = loadDb();
    const target = db.users[targetUid];
    if (target) {
      if (target.avatarFileId) deleteDiskMedia(target.avatarFileId, db);
      if (db.allowlist[target.normalizedRoll]) {
        db.allowlist[target.normalizedRoll].claimed = false;
        db.allowlist[target.normalizedRoll].claimedByUid = '';
        db.allowlist[target.normalizedRoll].updatedAt = new Date().toISOString();
      }
      delete db.users[targetUid];
      saveDb(db);
    }
    res.json({ ok: true });
  });

  // Guarantee JSON errors for API routes (never return HTML pages to fetch/XHR)
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(500).json({ error: message });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UniSphere server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UniSphere server:', err);
  process.exit(1);
});
