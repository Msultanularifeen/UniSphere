import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage';
import {
  DEVELOPER_INFO,
  PHONE_PATTERN,
  ROLL_PATTERN,
  normalizePhone,
  normalizeRoll,
  type AllowlistEntry,
  type AppSettings,
  type AssignableRole,
  type ChatContact,
  type ChatGroupRoom,
  type ChatMessage,
  type ChatReplyRef,
  type MediaType,
  type MemoryComment,
  type MemoryPost,
  type PasswordResetRequest,
  type SectionType,
  type UserProfile,
  type UserRole,
} from '../types/models';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';

// In-memory store for avatars selected before Firebase Auth signup completes
const pendingAvatars = new Map<string, File>();

function randomId(prefix = ''): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return prefix ? `${prefix}_${token}` : token;
}

function phoneToSyntheticEmail(phone: string): string {
  const norm = normalizePhone(phone);
  return `p_${norm}@users.unisphere.app`;
}

function normalizeBatchKey(batch: string): string {
  return String(batch || 'general').trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'general';
}

function makeDmRoomId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

function canChatWith(a: UserRole, b: UserRole): boolean {
  if (a === 'admin' || b === 'admin') return true;
  if (a === 'teacher' || b === 'teacher') return true;
  return a === b;
}

function canViewSection(role: UserRole, section: SectionType): boolean {
  if (role === 'admin' || role === 'teacher') return true;
  if (section === 'collective') return true;
  if (section === 'boys' && role === 'boy') return true;
  if (section === 'girls' && role === 'girl') return true;
  return false;
}

function tsToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  const maybeTs = value as Partial<Timestamp>;
  if (typeof maybeTs.toDate === 'function') {
    return maybeTs.toDate().toISOString();
  }
  return new Date().toISOString();
}

function fileExtFromNameOrType(file: File): string {
  const fromName = (file.name || '').split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && fromName.length <= 8) return `.${fromName}`;
  if (file.type === 'image/png') return '.png';
  if (file.type === 'image/webp') return '.webp';
  if (file.type === 'image/gif') return '.gif';
  if (file.type === 'video/webm') return '.webm';
  if (file.type === 'video/quicktime') return '.mov';
  if (file.type.startsWith('audio/')) return '.webm';
  if (file.type.startsWith('video/')) return '.mp4';
  return '.jpg';
}

function detectMediaType(file: File): MediaType {
  const lower = (file.name || '').toLowerCase();
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|opus|ogg)$/.test(lower)) {
    return 'audio';
  }
  if (
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|avi|m4v|3gp|3g2|ogv|mpeg|mpg|ts|flv|wmv)$/.test(lower)
  ) {
    return 'video';
  }
  return 'image';
}

function friendlyAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect mobile number or password.';
    case 'auth/email-already-in-use':
      return 'An account with this mobile number already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/operation-not-allowed':
      return 'Enable Email/Password sign-in in Firebase Console (Authentication → Sign-in method).';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    case 'auth/unauthorized-domain':
      return 'Add your Vercel domain in Firebase Console (Authentication → Settings → Authorized domains).';
    default:
      return error instanceof Error ? error.message : 'Authentication failed.';
  }
}

function friendlyStorageError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  if (code === 'storage/unauthorized') {
    return 'Upload blocked by Firebase Storage rules. Enable Storage and allow authenticated uploads in Firebase Console.';
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return 'Firebase Storage bucket is not set up yet. Click Get Started under Storage in Firebase Console.';
  }
  if (code === 'storage/canceled') {
    return 'Upload was canceled.';
  }
  return error instanceof Error ? error.message : 'Could not upload file to cloud storage.';
}

async function uploadFileToStorage(
  file: File,
  folder: string,
  onProgress?: (percent: number) => void
): Promise<{ fileId: string; mediaUrl: string; mediaType: MediaType; size: number }> {
  const uid = auth.currentUser?.uid || 'anon';
  const ext = fileExtFromNameOrType(file);
  const fileId = `${folder}/${uid}_${randomId('m')}${ext}`;
  const mediaType = detectMediaType(file);
  const contentType =
    file.type ||
    (mediaType === 'video' ? 'video/mp4' : mediaType === 'audio' ? 'audio/webm' : 'image/jpeg');

  try {
    const sRef = storageRef(storage, fileId);
    const task = uploadBytesResumable(sRef, file, { contentType });

    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          if (onProgress && snap.totalBytes > 0) {
            onProgress(Math.min(99, Math.round((snap.bytesTransferred / snap.totalBytes) * 100)));
          }
        },
        (err) => reject(err),
        () => resolve()
      );
    });

    const mediaUrl = await getDownloadURL(sRef);
    onProgress?.(100);
    return { fileId, mediaUrl, mediaType, size: file.size };
  } catch (err) {
    throw new Error(friendlyStorageError(err));
  }
}

async function resolvePendingAvatar(
  photoURL?: string,
  avatarFileId?: string
): Promise<{ photoURL: string; avatarFileId: string }> {
  if (avatarFileId && avatarFileId.startsWith('pending_')) {
    const file = pendingAvatars.get(avatarFileId);
    if (file) {
      pendingAvatars.delete(avatarFileId);
      try {
        const uploaded = await uploadFileToStorage(file, 'avatars');
        return { photoURL: uploaded.mediaUrl, avatarFileId: uploaded.fileId };
      } catch (err) {
        console.warn('Avatar upload skipped:', err);
        return { photoURL: '', avatarFileId: '' };
      }
    }
    return { photoURL: '', avatarFileId: '' };
  }
  const cleanUrl = photoURL && photoURL.startsWith('https://') ? photoURL : '';
  return { photoURL: cleanUrl, avatarFileId: avatarFileId || '' };
}

// Client-side starter memories displayed ONLY while Firestore has zero real memories.
// As soon as anyone posts a real photo or video, these disappear automatically without wasting DB writes!
function buildClientSampleMemories(viewer: UserProfile): MemoryPost[] {
  const now = new Date().toISOString();
  const base: Array<{
    id: string;
    ownerUid: string;
    ownerName: string;
    ownerRoll: string;
    ownerRole: UserRole;
    ownerBatch: string;
    ownerDepartment: string;
    ownerSemester?: string;
    section: SectionType;
    mediaUrl: string;
    title: string;
    caption: string;
    location: string;
    eventDate: string;
    eventYear: string;
  }> = [
    {
      id: 'sample_collective_bonfire',
      ownerUid: 'sample_u1',
      ownerName: 'Usman Tariq',
      ownerRoll: 'CS-2026-011',
      ownerRole: 'boy',
      ownerBatch: '2026',
      ownerDepartment: 'Computer Science',
      section: 'collective',
      mediaUrl: '/src/assets/images/trip_collective_bonfire_1797760611909.jpg',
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
      section: 'collective',
      mediaUrl: '/src/assets/images/hero_campus_trip_1797760613699.jpg',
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
      section: 'collective',
      mediaUrl: '/src/assets/images/trip_coastal_road_1797760613366.jpg',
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
      section: 'boys',
      mediaUrl: '/src/assets/images/trip_boys_summit_1797760612893.jpg',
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
      section: 'girls',
      mediaUrl: '/src/assets/images/trip_girls_garden_1797760613473.jpg',
      title: 'Autumn Courtyard Walk',
      caption: 'Coffee break and sketchbook photos beneath the golden arches between lectures.',
      location: 'University Heritage Courtyard',
      eventDate: '2026-11-05T14:20',
      eventYear: '2026',
    },
  ];

  return base
    .filter((m) => canViewSection(viewer.role, m.section))
    .map((m) => ({
      ...m,
      ownerPhotoURL: '',
      mediaType: 'image' as const,
      mediaFileId: '',
      likesCount: 0,
      likedByMe: false,
      commentsCount: 0,
      comments: [],
      isSameBatch:
        Boolean(viewer.batch) &&
        normalizeBatchKey(viewer.batch) === normalizeBatchKey(m.ownerBatch),
      isSameDept:
        Boolean(viewer.department) &&
        viewer.department.trim().toLowerCase() === m.ownerDepartment.trim().toLowerCase(),
      isSameSemester: Boolean(viewer.semester && m.ownerSemester && viewer.semester === m.ownerSemester),
      isSample: true,
      createdAt: now,
      updatedAt: now,
    }));
}

function mapUserDoc(data: Record<string, unknown>, phone?: string): UserProfile {
  return {
    uid: String(data.uid || ''),
    name: String(data.name || ''),
    rollNumber: String(data.rollNumber || ''),
    normalizedRoll: String(data.normalizedRoll || ''),
    department: String(data.department || ''),
    batch: String(data.batch || ''),
    semester: String(data.semester || ''),
    role: (data.role as UserRole) || 'boy',
    photoURL: String(data.photoURL || ''),
    mustChangePassword: Boolean(data.mustChangePassword),
    isOnline: Boolean(data.isOnline),
    createdAt: tsToIso(data.createdAt),
    ...(phone ? { phone } : {}),
  };
}

function mapAllowlistDoc(data: Record<string, unknown>): AllowlistEntry {
  return {
    rollNumber: String(data.rollNumber || ''),
    normalizedRoll: String(data.normalizedRoll || ''),
    expectedName: String(data.expectedName || ''),
    department: String(data.department || ''),
    batch: String(data.batch || ''),
    semester: String(data.semester || ''),
    role: (data.role as AssignableRole) || 'boy',
    claimed: Boolean(data.claimed),
    claimedByUid: String(data.claimedByUid || ''),
    createdByUid: String(data.createdByUid || ''),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapMemoryDoc(
  data: Record<string, unknown>,
  viewer: UserProfile,
  likedByMe = false,
  comments: MemoryComment[] = []
): MemoryPost {
  const ownerBatch = String(data.ownerBatch || '');
  const ownerDepartment = String(data.ownerDepartment || '');
  const ownerSemester = String(data.ownerSemester || '');

  return {
    id: String(data.id || ''),
    ownerUid: String(data.ownerUid || ''),
    ownerName: String(data.ownerName || ''),
    ownerRoll: String(data.ownerRoll || ''),
    ownerRole: (data.ownerRole as UserRole) || 'boy',
    ownerBatch,
    ownerDepartment,
    ownerSemester,
    ownerPhotoURL: String(data.ownerPhotoURL || ''),
    section: (data.section as SectionType) || 'collective',
    mediaType: (data.mediaType as MediaType) || 'image',
    mediaUrl: String(data.mediaUrl || ''),
    mediaFileId: String(data.mediaFileId || ''),
    title: String(data.title || ''),
    caption: String(data.caption || ''),
    location: String(data.location || ''),
    locationPlaceId: data.locationPlaceId ? String(data.locationPlaceId) : undefined,
    locationLat: typeof data.locationLat === 'number' ? data.locationLat : undefined,
    locationLng: typeof data.locationLng === 'number' ? data.locationLng : undefined,
    eventDate: String(data.eventDate || ''),
    eventYear: String(data.eventYear || '2026'),
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    likedByMe,
    commentsCount: typeof data.commentsCount === 'number' ? data.commentsCount : comments.length,
    comments,
    isSameBatch:
      Boolean(viewer.batch) &&
      Boolean(ownerBatch) &&
      normalizeBatchKey(viewer.batch) === normalizeBatchKey(ownerBatch),
    isSameDept:
      Boolean(viewer.department) &&
      Boolean(ownerDepartment) &&
      viewer.department.trim().toLowerCase() === ownerDepartment.trim().toLowerCase(),
    isSameSemester: Boolean(viewer.semester && ownerSemester && viewer.semester === ownerSemester),
    isSample: Boolean(data.isSample),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapChatMessageDoc(data: Record<string, unknown>): ChatMessage {
  return {
    id: String(data.id || ''),
    roomId: String(data.roomId || ''),
    senderUid: String(data.senderUid || ''),
    senderName: String(data.senderName || ''),
    senderRoll: String(data.senderRoll || ''),
    senderRole: (data.senderRole as UserRole) || 'boy',
    senderPhotoURL: String(data.senderPhotoURL || ''),
    text: String(data.text || ''),
    mediaUrl: String(data.mediaUrl || ''),
    mediaFileId: String(data.mediaFileId || ''),
    mediaType: (data.mediaType as MediaType | '') || '',
    audioDurationSec: typeof data.audioDurationSec === 'number' ? data.audioDurationSec : undefined,
    replyTo: (data.replyTo as ChatReplyRef | null) || null,
    reactions: (data.reactions as Record<string, string[]>) || {},
    readBy: Array.isArray(data.readBy) ? (data.readBy as string[]) : [],
    starredBy: Array.isArray(data.starredBy) ? (data.starredBy as string[]) : [],
    editedAt: data.editedAt ? String(data.editedAt) : undefined,
    isGuestInquiry: Boolean(data.isGuestInquiry),
    createdAt: tsToIso(data.createdAt),
  };
}

function rankMemories(items: MemoryPost[], scope: string, q: string): MemoryPost[] {
  const queryText = q.trim().toLowerCase();
  const filtered = items.filter((m) => {
    if (scope === 'videos' && m.mediaType !== 'video') return false;
    if (scope === 'boys' && m.section !== 'boys') return false;
    if (scope === 'girls' && m.section !== 'girls') return false;
    if (scope === 'collective' && m.section !== 'collective') return false;
    if (scope === 'samebatch' && !m.isSameBatch) return false;
    if (!queryText) return true;
    return (
      m.title.toLowerCase().includes(queryText) ||
      m.caption.toLowerCase().includes(queryText) ||
      m.location.toLowerCase().includes(queryText) ||
      m.ownerName.toLowerCase().includes(queryText) ||
      m.ownerDepartment.toLowerCase().includes(queryText) ||
      m.ownerBatch.toLowerCase().includes(queryText)
    );
  });

  if (scope === 'latest') {
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return filtered.sort((a, b) => {
    const score = (m: MemoryPost) =>
      (m.isSameBatch ? 40 : 0) + (m.isSameDept ? 20 : 0) + (m.isSameSemester ? 10 : 0);
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

let cachedUser: UserProfile | null = null;

async function fetchCurrentProfile(fbUser?: FirebaseUser | null): Promise<UserProfile> {
  const current = fbUser ?? auth.currentUser;
  if (!current) {
    throw new Error('Please sign in to continue.');
  }
  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', current.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${current.uid}`);
  }
  if (!userSnap.exists()) {
    throw new Error('Account profile not found. Please sign up first.');
  }
  let phone = '';
  try {
    const secretSnap = await getDoc(doc(db, 'userSecrets', current.uid));
    if (secretSnap.exists()) {
      phone = String(secretSnap.data().phone || '');
    }
  } catch {
    // non-fatal
  }
  const profile = mapUserDoc(userSnap.data(), phone);
  cachedUser = profile;
  return profile;
}

async function fetchBrandDoc(): Promise<{
  developerName: string;
  developerDepartment: string;
  developerBatch: string;
  developerPhotoURL: string;
  developerUid: string;
  hasAdmin: boolean;
  requireAllowlist: boolean;
}> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'brand'));
    if (!snap.exists()) {
      return {
        developerName: DEVELOPER_INFO.name,
        developerDepartment: DEVELOPER_INFO.department,
        developerBatch: DEVELOPER_INFO.batch,
        developerPhotoURL: '',
        developerUid: '',
        hasAdmin: false,
        requireAllowlist: false,
      };
    }
    const d = snap.data();
    return {
      developerName: String(d.developerName || DEVELOPER_INFO.name),
      developerDepartment: String(d.developerDepartment || DEVELOPER_INFO.department),
      developerBatch: String(d.developerBatch || DEVELOPER_INFO.batch),
      developerPhotoURL: String(d.developerPhotoURL || ''),
      developerUid: String(d.developerUid || ''),
      hasAdmin: Boolean(d.hasAdmin),
      requireAllowlist: Boolean(d.requireAllowlist),
    };
  } catch {
    return {
      developerName: DEVELOPER_INFO.name,
      developerDepartment: DEVELOPER_INFO.department,
      developerBatch: DEVELOPER_INFO.batch,
      developerPhotoURL: '',
      developerUid: '',
      hasAdmin: false,
      requireAllowlist: false,
    };
  }
}

async function ensureRoomExists(
  roomId: string,
  user: UserProfile
): Promise<void> {
  const ref = doc(db, 'rooms', roomId);
  const snap = await getDoc(ref);
  if (snap.exists()) return;

  let kind: 'collective' | 'section' | 'batch' | 'dm' | 'support' = 'collective';
  let section: 'boys' | 'girls' | 'collective' | 'dm' | 'support' = 'collective';
  let batchKey = '';
  let title = 'All Campus Lounge';
  let participantUids: string[] = [];

  if (roomId === 'group_boys') {
    kind = 'section';
    section = 'boys';
    title = 'Boys Lounge';
  } else if (roomId === 'group_girls') {
    kind = 'section';
    section = 'girls';
    title = 'Girls Lounge';
  } else if (roomId.startsWith('batch_')) {
    kind = 'batch';
    const parts = roomId.split('_');
    const sec = parts[parts.length - 1];
    batchKey = parts.slice(1, parts.length - 1).join('_');
    section = sec === 'boys' ? 'boys' : sec === 'girls' ? 'girls' : 'collective';
    title = `Batch ${batchKey.toUpperCase()} · ${sec}`;
  } else if (roomId.startsWith('dm_')) {
    kind = 'dm';
    section = 'dm';
    const raw = roomId.slice(3);
    const parts = raw.split('_');
    if (parts.length === 2) {
      participantUids = parts;
    } else {
      participantUids = [user.uid];
    }
    title = 'Direct Message';
  } else if (roomId.startsWith('support_')) {
    kind = 'support';
    section = 'support';
    title = 'Developer Inquiry';
  }

  try {
    await setDoc(ref, {
      roomId,
      kind,
      title,
      section,
      batchKey,
      participantUids,
      pinnedMessageId: '',
      lastMessageText: '',
      lastMessageSenderUid: '',
      lastMessageSenderName: '',
      lastMessageType: '',
      messageCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}`);
  }
}

async function fetchMemoryWithDetails(memoryId: string, viewer: UserProfile): Promise<MemoryPost> {
  const mSnap = await getDoc(doc(db, 'memories', memoryId));
  if (!mSnap.exists()) throw new Error('Post not found.');

  let likedByMe = false;
  try {
    const likeSnap = await getDoc(doc(db, 'memories', memoryId, 'likes', viewer.uid));
    likedByMe = likeSnap.exists();
  } catch {
    likedByMe = false;
  }

  let comments: MemoryComment[] = [];
  try {
    const cSnap = await getDocs(
      query(collection(db, 'memories', memoryId, 'comments'), orderBy('createdAt', 'asc'), limit(100))
    );
    comments = cSnap.docs.map((d) => {
      const cd = d.data();
      return {
        id: String(cd.id || d.id),
        ownerUid: String(cd.ownerUid || ''),
        ownerName: String(cd.ownerName || ''),
        ownerRoll: String(cd.ownerRoll || ''),
        ownerRole: (cd.ownerRole as UserRole) || 'boy',
        ownerPhotoURL: String(cd.ownerPhotoURL || ''),
        text: String(cd.text || ''),
        createdAt: tsToIso(cd.createdAt),
      };
    });
  } catch {
    comments = [];
  }

  return mapMemoryDoc(mSnap.data(), viewer, likedByMe, comments);
}

// --- Real-time Subscriptions ---

export function subscribeAuthUser(
  callback: (user: UserProfile | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      cachedUser = null;
      callback(null);
      return;
    }
    try {
      const profile = await fetchCurrentProfile(fbUser);
      callback(profile);
    } catch {
      cachedUser = null;
      callback(null);
    }
  });
}

export function subscribeOnlineUsers(
  user: UserProfile,
  onChange: (onlineUids: Set<string>) => void
): Unsubscribe {
  const usersRef = collection(db, 'users');
  const q =
    user.role === 'admin' || user.role === 'teacher'
      ? query(usersRef, limit(200))
      : query(usersRef, where('role', 'in', [user.role, 'teacher', 'admin']), limit(200));

  return onSnapshot(
    q,
    (snap) => {
      const online = new Set<string>();
      for (const docSnap of snap.docs) {
        if (docSnap.data().isOnline) online.add(docSnap.id);
      }
      onChange(online);
    },
    (err) => {
      console.warn('Presence listener error:', err);
    }
  );
}

export function subscribePendingResets(
  onCount: (count: number) => void,
  onNewRequest?: (req: PasswordResetRequest) => void
): Unsubscribe {
  const seenIds = new Set<string>();
  let initialized = false;
  const q = query(
    collection(db, 'resetRequests'),
    where('status', '==', 'pending'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onCount(snap.size);
      for (const d of snap.docs) {
        if (!seenIds.has(d.id)) {
          seenIds.add(d.id);
          if (initialized && onNewRequest) {
            const raw = d.data();
            onNewRequest({
              id: String(raw.id || d.id),
              userUid: String(raw.userUid || ''),
              userName: String(raw.userName || ''),
              rollNumber: String(raw.rollNumber || ''),
              phone: String(raw.phone || ''),
              note: String(raw.note || ''),
              status: 'pending',
              createdAt: tsToIso(raw.createdAt),
            });
          }
        }
      }
      initialized = true;
    },
    (err) => {
      console.warn('Reset request listener error:', err);
    }
  );
}

export function subscribeRoomUpdates(
  roomId: string,
  callbacks: {
    onMessage: (msg: ChatMessage) => void;
    onMessageUpdated: (msg: ChatMessage) => void;
    onMessageDeleted: (messageId: string) => void;
    onPinned: (pinnedMessageId: string) => void;
    onTyping: (event: { uid: string; name: string; isTyping: boolean }) => void;
  }
): () => void {
  if (!roomId || roomId.startsWith('support_')) return () => undefined;

  const unsubs: Unsubscribe[] = [];

  const msgQuery = query(
    collection(db, 'rooms', roomId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  let initialMsgs = true;
  unsubs.push(
    onSnapshot(
      msgQuery,
      (snap) => {
        for (const change of snap.docChanges()) {
          const msg = mapChatMessageDoc(change.doc.data());
          if (change.type === 'added') {
            if (!initialMsgs) callbacks.onMessage(msg);
          } else if (change.type === 'modified') {
            callbacks.onMessageUpdated(msg);
          } else if (change.type === 'removed') {
            callbacks.onMessageDeleted(change.doc.id);
          }
        }
        initialMsgs = false;
      },
      () => undefined
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'rooms', roomId),
      (snap) => {
        if (snap.exists()) {
          callbacks.onPinned(String(snap.data().pinnedMessageId || ''));
        }
      },
      () => undefined
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'rooms', roomId, 'typing'),
      (snap) => {
        const myUid = auth.currentUser?.uid;
        for (const change of snap.docChanges()) {
          const d = change.doc.data();
          const uid = String(d.uid || change.doc.id);
          if (uid === myUid) continue;
          callbacks.onTyping({
            uid,
            name: String(d.name || 'Someone'),
            isTyping: change.type !== 'removed' && Boolean(d.isTyping),
          });
        }
      },
      () => undefined
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function setPresenceOnline(isOnline: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

// --- API Surface Matching src/lib/api.ts ---

export const firebaseApi = {
  publicBrand: async () => {
    return fetchBrandDoc();
  },

  contactDeveloper: async (payload: {
    name: string;
    contact?: string;
    rollNumber?: string;
    message: string;
  }) => {
    const cleanName = payload.name.trim().slice(0, 100);
    const cleanMsg = payload.message.trim().slice(0, 1500);
    if (!cleanName || !cleanMsg) {
      throw new Error('Please enter your name and message.');
    }
    const id = randomId('inq');
    const contactKey = (payload.contact || cleanName).trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || id;
    const roomId = `support_${contactKey}`;
    try {
      await setDoc(doc(db, 'supportInquiries', id), {
        id,
        roomId,
        guestName: cleanName,
        guestContact: (payload.contact || '').trim().slice(0, 150),
        guestRoll: (payload.rollNumber || '').trim().toUpperCase().slice(0, 32),
        text: cleanMsg,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `supportInquiries/${id}`);
    }
    return {
      ok: true,
      message: 'Message delivered directly to Muhammad Sultan Ul Arifeen’s in-app Chats inbox.',
    };
  },

  authStatus: async () => {
    const brand = await fetchBrandDoc();
    return {
      hasAdmin: brand.hasAdmin,
      envAdminConfigured: false,
      requireAllowlist: brand.requireAllowlist,
      developerPhotoURL: brand.developerPhotoURL || '',
    };
  },

  me: async () => {
    const user = await fetchCurrentProfile();
    return { token: 'firebase', user };
  },

  login: async (phone: string, password: string) => {
    const normPhone = normalizePhone(phone);
    if (!PHONE_PATTERN.test(normPhone)) {
      throw new Error('Enter a valid mobile number (digits only, 7–20 digits).');
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, phoneToSyntheticEmail(normPhone), password);
      const user = await fetchCurrentProfile(cred.user);
      void setPresenceOnline(true);
      return { token: 'firebase', user };
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  },

  bootstrapAdmin: async (payload: {
    name: string;
    phone: string;
    password: string;
    rollNumber?: string;
    department?: string;
    photoURL?: string;
    avatarFileId?: string;
  }) => {
    const normPhone = normalizePhone(payload.phone);
    if (!PHONE_PATTERN.test(normPhone)) {
      throw new Error('Enter a valid mobile number (7–20 digits).');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new Error('Admin password must be at least 6 characters.');
    }
    const cleanRoll = normalizeRoll(payload.rollNumber || 'ADMIN-01');
    const cleanName = (payload.name || DEVELOPER_INFO.name).trim().slice(0, 100);
    const cleanDept = (payload.department || DEVELOPER_INFO.department).trim().slice(0, 80);

    let cred;
    try {
      cred = await createUserWithEmailAndPassword(
        auth,
        phoneToSyntheticEmail(normPhone),
        payload.password
      );
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }

    const uid = cred.user.uid;
    try {
      const resolvedAvatar = await resolvePendingAvatar(payload.photoURL, payload.avatarFileId);
      const batch = writeBatch(db);
      batch.set(doc(db, 'settings', 'adminLock'), {
        uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'admins', uid), {
        uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'settings', 'brand'), {
        developerName: DEVELOPER_INFO.name,
        developerDepartment: DEVELOPER_INFO.department,
        developerBatch: DEVELOPER_INFO.batch,
        developerPhotoURL: resolvedAvatar.photoURL,
        developerUid: uid,
        hasAdmin: true,
        requireAllowlist: false,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'rollLocks', cleanRoll), {
        uid,
        normalizedRoll: cleanRoll,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'phoneLocks', normPhone), {
        uid,
        normalizedPhone: normPhone,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid), {
        uid,
        name: cleanName,
        rollNumber: cleanRoll,
        normalizedRoll: cleanRoll,
        department: cleanDept,
        batch: DEVELOPER_INFO.batch,
        semester: 'Admin',
        role: 'admin',
        photoURL: resolvedAvatar.photoURL,
        mustChangePassword: false,
        isOnline: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'userSecrets', uid), {
        uid,
        email: phoneToSyntheticEmail(normPhone),
        phone: payload.phone.trim(),
        normalizedPhone: normPhone,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      const user = await fetchCurrentProfile(cred.user);
      return { token: 'firebase', user };
    } catch (err) {
      await deleteUser(cred.user).catch(() => undefined);
      await signOut(auth).catch(() => undefined);
      throw new Error(
        err instanceof Error && err.message.includes('permission')
          ? 'Admin account has already been created. Please sign in instead.'
          : err instanceof Error
            ? err.message
            : 'Could not complete admin setup.'
      );
    }
  },

  checkRoll: async (rollNumber: string) => {
    const normalizedRoll = normalizeRoll(rollNumber);
    if (!ROLL_PATTERN.test(normalizedRoll)) {
      return {
        eligible: false,
        reason: 'Use 2–32 letters, numbers, dashes, or underscores for your roll number.',
      };
    }
    const brand = await fetchBrandDoc();
    if (auth.currentUser) {
      try {
        const lockSnap = await getDoc(doc(db, 'rollLocks', normalizedRoll));
        if (lockSnap.exists()) {
          return {
            eligible: false,
            reason: 'This roll number is already registered.',
          };
        }
        const allowSnap = await getDoc(doc(db, 'allowlist', normalizedRoll));
        if (allowSnap.exists()) {
          const entry = mapAllowlistDoc(allowSnap.data());
          if (entry.claimed) {
            return { eligible: false, reason: 'This roll number has already been claimed.' };
          }
          return {
            eligible: true,
            fromAllowlist: true,
            rollNumber: entry.rollNumber,
            role: entry.role,
            expectedName: entry.expectedName,
            department: entry.department,
            batch: entry.batch,
            semester: entry.semester,
          };
        }
        if (brand.requireAllowlist) {
          return {
            eligible: false,
            reason: 'Your roll number is not yet approved on the allowlist. Contact the admin.',
          };
        }
      } catch {
        // Fallback below
      }
    }
    return {
      eligible: true,
      fromAllowlist: false,
      rollNumber: normalizedRoll,
      reason: brand.requireAllowlist
        ? 'Allowlist verification will complete when you submit.'
        : undefined,
    };
  },

  uploadAvatar: async (file: File) => {
    if (!auth.currentUser) {
      const id = randomId('pending');
      pendingAvatars.set(id, file);
      return { fileId: id, mediaUrl: URL.createObjectURL(file) };
    }
    const uploaded = await uploadFileToStorage(file, 'avatars');
    return { fileId: uploaded.fileId, mediaUrl: uploaded.mediaUrl };
  },

  register: async (payload: {
    rollNumber: string;
    name: string;
    phone: string;
    password: string;
    role: AssignableRole;
    department?: string;
    batch?: string;
    semester?: string;
    photoURL?: string;
    avatarFileId?: string;
  }) => {
    const normalizedRoll = normalizeRoll(payload.rollNumber);
    const normPhone = normalizePhone(payload.phone);
    const cleanName = payload.name.trim().slice(0, 100);
    if (!ROLL_PATTERN.test(normalizedRoll)) {
      throw new Error('Enter a valid roll number.');
    }
    if (!PHONE_PATTERN.test(normPhone)) {
      throw new Error('Enter a valid mobile number (7–20 digits).');
    }
    if (cleanName.length < 2) {
      throw new Error('Enter your full name.');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    let cred;
    try {
      cred = await createUserWithEmailAndPassword(
        auth,
        phoneToSyntheticEmail(normPhone),
        payload.password
      );
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }

    const uid = cred.user.uid;
    try {
      const brand = await fetchBrandDoc();
      const lockSnap = await getDoc(doc(db, 'rollLocks', normalizedRoll));
      if (lockSnap.exists()) {
        throw new Error('This roll number is already registered.');
      }

      const allowRef = doc(db, 'allowlist', normalizedRoll);
      const allowSnap = await getDoc(allowRef);
      let finalRole: AssignableRole = payload.role;
      let shouldClaimAllowlist = false;

      if (allowSnap.exists()) {
        const entry = mapAllowlistDoc(allowSnap.data());
        if (entry.claimed) {
          throw new Error('This roll number has already been claimed.');
        }
        finalRole = entry.role;
        shouldClaimAllowlist = true;
      } else if (brand.requireAllowlist) {
        throw new Error('Your roll number is not approved yet. Contact the admin.');
      }

      const resolvedAvatar = await resolvePendingAvatar(payload.photoURL, payload.avatarFileId);
      const batch = writeBatch(db);
      batch.set(doc(db, 'rollLocks', normalizedRoll), {
        uid,
        normalizedRoll,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'phoneLocks', normPhone), {
        uid,
        normalizedPhone: normPhone,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid), {
        uid,
        name: cleanName,
        rollNumber: normalizedRoll,
        normalizedRoll,
        department: (payload.department || '').trim().slice(0, 80),
        batch: (payload.batch || '').trim().slice(0, 20),
        semester: (finalRole === 'teacher' ? 'Faculty' : payload.semester || '').trim().slice(0, 40),
        role: finalRole,
        photoURL: resolvedAvatar.photoURL,
        mustChangePassword: false,
        isOnline: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'userSecrets', uid), {
        uid,
        email: phoneToSyntheticEmail(normPhone),
        phone: payload.phone.trim(),
        normalizedPhone: normPhone,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (shouldClaimAllowlist) {
        batch.update(allowRef, {
          claimed: true,
          claimedByUid: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const user = await fetchCurrentProfile(cred.user);
      return { token: 'firebase', user };
    } catch (err) {
      await deleteUser(cred.user).catch(() => undefined);
      await signOut(auth).catch(() => undefined);
      throw err instanceof Error ? err : new Error('Could not create account.');
    }
  },

  requestReset: async (payload: { phone?: string; rollNumber?: string; note?: string }) => {
    const id = randomId('rst');
    const cleanPhone = (payload.phone || '').trim().slice(0, 25);
    const cleanRoll = (payload.rollNumber || '').trim().toUpperCase().slice(0, 32);
    const cleanNote = (payload.note || '').trim().slice(0, 500);
    if (!cleanPhone && !cleanRoll) {
      throw new Error('Enter your registered mobile number or roll number.');
    }
    try {
      await setDoc(doc(db, 'resetRequests', id), {
        id,
        userUid: '',
        userName: cleanRoll || cleanPhone || 'Student',
        rollNumber: cleanRoll,
        phone: cleanPhone,
        note: cleanNote,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `resetRequests/${id}`);
    }
    return {
      ok: true,
      message: 'Your reset request was sent to the admin dashboard. They will help you regain access shortly.',
    };
  },

  logout: async () => {
    await setPresenceOnline(false);
    cachedUser = null;
    await signOut(auth);
  },

  updateProfile: async (payload: {
    name?: string;
    department?: string;
    batch?: string;
    semester?: string;
    photoURL?: string;
    avatarFileId?: string;
  }) => {
    const current = cachedUser || (await fetchCurrentProfile());
    const resolved =
      payload.photoURL !== undefined || payload.avatarFileId
        ? await resolvePendingAvatar(payload.photoURL, payload.avatarFileId)
        : null;

    const updates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (payload.name !== undefined && payload.name.trim().length >= 2) {
      updates.name = payload.name.trim().slice(0, 100);
    }
    if (payload.department !== undefined) {
      updates.department = payload.department.trim().slice(0, 80);
    }
    if (payload.batch !== undefined) {
      updates.batch = payload.batch.trim().slice(0, 20);
    }
    if (payload.semester !== undefined) {
      updates.semester = payload.semester.trim().slice(0, 40);
    }
    if (resolved !== null) {
      updates.photoURL = resolved.photoURL;
    }

    try {
      await updateDoc(doc(db, 'users', current.uid), updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${current.uid}`);
    }
    const user = await fetchCurrentProfile();
    return { user };
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) throw new Error('Please sign in first.');
    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    try {
      const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, cred);
      await updatePassword(fbUser, newPassword);
      await updateDoc(doc(db, 'users', fbUser.uid), {
        mustChangePassword: false,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
    const user = await fetchCurrentProfile();
    return { ok: true, user };
  },

  uploadMedia: async (
    file: File,
    section: SectionType | 'chat' | 'avatar',
    roomId?: string,
    onProgress?: (percent: number) => void
  ) => {
    const folder = section === 'chat' && roomId ? `chat/${roomId}` : section;
    return uploadFileToStorage(file, folder, onProgress);
  },

  listMemories: async (params: { scope?: string; mediaType?: string; q?: string } = {}) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const allowedSections: SectionType[] =
      viewer.role === 'admin' || viewer.role === 'teacher'
        ? ['collective', 'boys', 'girls']
        : viewer.role === 'boy'
          ? ['collective', 'boys']
          : ['collective', 'girls'];

    const memoriesRef = collection(db, 'memories');
    const qRef =
      viewer.role === 'admin' || viewer.role === 'teacher'
        ? query(memoriesRef, orderBy('createdAt', 'desc'), limit(100))
        : query(memoriesRef, where('section', 'in', allowedSections), limit(100));

    let snap;
    try {
      snap = await getDocs(qRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'memories');
    }

    if (snap.empty) {
      const samples = buildClientSampleMemories(viewer);
      return { memories: rankMemories(samples, params.scope || 'foryou', params.q || '') };
    }

    const posts = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        let likedByMe = false;
        try {
          const likeSnap = await getDoc(doc(db, 'memories', d.id, 'likes', viewer.uid));
          likedByMe = likeSnap.exists();
        } catch {
          likedByMe = false;
        }
        let comments: MemoryComment[] = [];
        if ((data.commentsCount || 0) > 0) {
          try {
            const cSnap = await getDocs(
              query(
                collection(db, 'memories', d.id, 'comments'),
                orderBy('createdAt', 'asc'),
                limit(25)
              )
            );
            comments = cSnap.docs.map((cd) => {
              const raw = cd.data();
              return {
                id: String(raw.id || cd.id),
                ownerUid: String(raw.ownerUid || ''),
                ownerName: String(raw.ownerName || ''),
                ownerRoll: String(raw.ownerRoll || ''),
                ownerRole: (raw.ownerRole as UserRole) || 'boy',
                ownerPhotoURL: String(raw.ownerPhotoURL || ''),
                text: String(raw.text || ''),
                createdAt: tsToIso(raw.createdAt),
              };
            });
          } catch {
            comments = [];
          }
        }
        return mapMemoryDoc(data, viewer, likedByMe, comments);
      })
    );

    const nonSample = posts.filter((p) => !p.isSample);
    const active = nonSample.length > 0 ? nonSample : posts;
    return { memories: rankMemories(active, params.scope || 'foryou', params.q || '') };
  },

  createMemory: async (payload: {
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
  }) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const id = randomId('mem');
    const yearMatch = (payload.eventDate || '').match(/(\d{4})/);
    const eventYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());

    const docData: Record<string, unknown> = {
      id,
      ownerUid: viewer.uid,
      ownerName: viewer.name,
      ownerRoll: viewer.rollNumber,
      ownerRole: viewer.role,
      ownerBatch: viewer.batch || '',
      ownerDepartment: viewer.department || '',
      ownerSemester: viewer.semester || '',
      ownerPhotoURL: viewer.photoURL || '',
      section: payload.section,
      mediaType: payload.mediaType,
      mediaUrl: payload.mediaUrl,
      mediaFileId: payload.mediaFileId || '',
      title: payload.title.trim().slice(0, 160),
      caption: payload.caption.trim().slice(0, 2000),
      location: payload.location.trim().slice(0, 240),
      eventDate: payload.eventDate || new Date().toISOString().slice(0, 16),
      eventYear,
      likesCount: 0,
      commentsCount: 0,
      isSample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.locationPlaceId) docData.locationPlaceId = payload.locationPlaceId.slice(0, 200);
    if (typeof payload.locationLat === 'number') docData.locationLat = payload.locationLat;
    if (typeof payload.locationLng === 'number') docData.locationLng = payload.locationLng;

    try {
      await setDoc(doc(db, 'memories', id), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memories/${id}`);
    }
    const created = await fetchMemoryWithDetails(id, viewer);
    return { memory: created, clearedSamples: 0 };
  },

  updateMemory: async (
    id: string,
    payload: {
      title: string;
      location: string;
      locationPlaceId?: string;
      locationLat?: number;
      locationLng?: number;
      eventDate: string;
      caption: string;
    }
  ) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const yearMatch = (payload.eventDate || '').match(/(\d{4})/);
    const eventYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
    const updates: Record<string, unknown> = {
      title: payload.title.trim().slice(0, 160),
      location: payload.location.trim().slice(0, 240),
      caption: payload.caption.trim().slice(0, 2000),
      eventDate: payload.eventDate,
      eventYear,
      updatedAt: serverTimestamp(),
    };
    if (payload.locationPlaceId) updates.locationPlaceId = payload.locationPlaceId.slice(0, 200);
    if (typeof payload.locationLat === 'number') updates.locationLat = payload.locationLat;
    if (typeof payload.locationLng === 'number') updates.locationLng = payload.locationLng;
    try {
      await updateDoc(doc(db, 'memories', id), updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memories/${id}`);
    }
    const updated = await fetchMemoryWithDetails(id, viewer);
    return { memory: updated };
  },

  deleteMemory: async (id: string) => {
    if (id.startsWith('sample_')) return { ok: true };
    let fileId = '';
    try {
      const snap = await getDoc(doc(db, 'memories', id));
      if (snap.exists()) fileId = String(snap.data().mediaFileId || '');
      await deleteDoc(doc(db, 'memories', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `memories/${id}`);
    }
    if (fileId) {
      await deleteObject(storageRef(storage, fileId)).catch(() => undefined);
    }
    return { ok: true };
  },

  toggleLike: async (id: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    if (id.startsWith('sample_')) {
      const sample = buildClientSampleMemories(viewer).find((m) => m.id === id);
      if (!sample) throw new Error('Sample post not found.');
      return { memory: { ...sample, likedByMe: true, likesCount: 1 } };
    }
    const memRef = doc(db, 'memories', id);
    const likeRef = doc(db, 'memories', id, 'likes', viewer.uid);
    try {
      const [memSnap, likeSnap] = await Promise.all([getDoc(memRef), getDoc(likeRef)]);
      if (!memSnap.exists()) throw new Error('Post not found.');
      const currentLikes = Number(memSnap.data().likesCount || 0);
      const batch = writeBatch(db);
      if (likeSnap.exists()) {
        batch.delete(likeRef);
        batch.update(memRef, {
          likesCount: Math.max(0, currentLikes - 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(likeRef, { uid: viewer.uid, createdAt: serverTimestamp() });
        batch.update(memRef, {
          likesCount: currentLikes + 1,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memories/${id}/likes/${viewer.uid}`);
    }
    const memory = await fetchMemoryWithDetails(id, viewer);
    return { memory };
  },

  addComment: async (id: string, text: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const cleanText = text.trim().slice(0, 500);
    if (!cleanText) throw new Error('Write a comment first.');
    if (id.startsWith('sample_')) {
      throw new Error('Upload the first real post to start commenting!');
    }
    const commentId = randomId('cmt');
    const memRef = doc(db, 'memories', id);
    const commentRef = doc(db, 'memories', id, 'comments', commentId);
    try {
      const memSnap = await getDoc(memRef);
      if (!memSnap.exists()) throw new Error('Post not found.');
      const currentCount = Number(memSnap.data().commentsCount || 0);
      const batch = writeBatch(db);
      batch.set(commentRef, {
        id: commentId,
        ownerUid: viewer.uid,
        ownerName: viewer.name,
        ownerRoll: viewer.rollNumber,
        ownerRole: viewer.role,
        ownerPhotoURL: viewer.photoURL || '',
        text: cleanText,
        createdAt: serverTimestamp(),
      });
      batch.update(memRef, {
        commentsCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memories/${id}/comments/${commentId}`);
    }
    const memory = await fetchMemoryWithDetails(id, viewer);
    const comment = memory.comments.find((c) => c.id === commentId) || {
      id: commentId,
      ownerUid: viewer.uid,
      ownerName: viewer.name,
      ownerRoll: viewer.rollNumber,
      ownerRole: viewer.role,
      ownerPhotoURL: viewer.photoURL || '',
      text: cleanText,
      createdAt: new Date().toISOString(),
    };
    return { comment, memory };
  },

  deleteComment: async (id: string, commentId: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const memRef = doc(db, 'memories', id);
    const commentRef = doc(db, 'memories', id, 'comments', commentId);
    try {
      const memSnap = await getDoc(memRef);
      const currentCount = memSnap.exists() ? Number(memSnap.data().commentsCount || 0) : 1;
      const batch = writeBatch(db);
      batch.delete(commentRef);
      batch.update(memRef, {
        commentsCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `memories/${id}/comments/${commentId}`);
    }
    const memory = await fetchMemoryWithDetails(id, viewer);
    return { memory };
  },

  // --- Chat ---

  chatDirectory: async () => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const brand = await fetchBrandDoc();

    const usersRef = collection(db, 'users');
    const qUsers =
      viewer.role === 'admin' || viewer.role === 'teacher'
        ? query(usersRef, limit(200))
        : query(usersRef, where('role', 'in', [viewer.role, 'teacher', 'admin']), limit(200));

    let usersSnap;
    try {
      usersSnap = await getDocs(qUsers);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }

    const groupDefs: Array<{
      roomId: string;
      title: string;
      subtitle: string;
      kind: 'collective' | 'section' | 'batch' | 'support';
    }> = [
      {
        roomId: 'group_collective',
        title: 'All Campus Lounge',
        subtitle: 'Everyone across departments & batches',
        kind: 'collective',
      },
    ];
    if (viewer.role === 'boy' || viewer.role === 'teacher' || viewer.role === 'admin') {
      groupDefs.push({
        roomId: 'group_boys',
        title: 'Boys Lounge',
        subtitle: 'Boys & faculty across all batches',
        kind: 'section',
      });
    }
    if (viewer.role === 'girl' || viewer.role === 'teacher' || viewer.role === 'admin') {
      groupDefs.push({
        roomId: 'group_girls',
        title: 'Girls Lounge',
        subtitle: 'Girls & faculty across all batches',
        kind: 'section',
      });
    }
    if (viewer.batch) {
      const bKey = normalizeBatchKey(viewer.batch);
      groupDefs.push({
        roomId: `batch_${bKey}_collective`,
        title: `Batch ${viewer.batch} Group`,
        subtitle: 'Your batch classmates',
        kind: 'batch',
      });
    }

    const groups: ChatGroupRoom[] = await Promise.all(
      groupDefs.map(async (g) => {
        try {
          const snap = await getDoc(doc(db, 'rooms', g.roomId));
          if (snap.exists()) {
            const d = snap.data();
            const lastText = String(d.lastMessageText || '');
            return {
              ...g,
              messageCount: Number(d.messageCount || 0),
              pinnedMessageId: String(d.pinnedMessageId || ''),
              lastMessage: lastText
                ? {
                    id: 'last',
                    roomId: g.roomId,
                    senderUid: String(d.lastMessageSenderUid || ''),
                    senderName: String(d.lastMessageSenderName || ''),
                    senderRoll: '',
                    senderRole: 'boy',
                    text: lastText,
                    mediaUrl: '',
                    mediaFileId: '',
                    mediaType: (d.lastMessageType as MediaType | '') || '',
                    createdAt: tsToIso(d.updatedAt),
                  }
                : null,
            };
          }
        } catch {
          // room not initialized yet
        }
        return { ...g, messageCount: 0, lastMessage: null };
      })
    );

    // Merge guest Contact Developer inquiries for Admin
    if (viewer.role === 'admin') {
      try {
        const inqSnap = await getDocs(
          query(collection(db, 'supportInquiries'), orderBy('createdAt', 'desc'), limit(50))
        );
        const byRoom = new Map<
          string,
          { name: string; contact: string; count: number; lastText: string; lastAt: string }
        >();
        for (const d of inqSnap.docs) {
          const raw = d.data();
          const rId = String(raw.roomId || `support_${d.id}`);
          const prev = byRoom.get(rId);
          const createdAt = tsToIso(raw.createdAt);
          if (!prev) {
            byRoom.set(rId, {
              name: String(raw.guestName || 'Visitor'),
              contact: String(raw.guestContact || raw.guestRoll || ''),
              count: 1,
              lastText: String(raw.text || ''),
              lastAt: createdAt,
            });
          } else {
            prev.count += 1;
          }
        }
        for (const [rId, info] of byRoom.entries()) {
          groups.unshift({
            roomId: rId,
            title: `${info.name} (Developer Msg)`,
            subtitle: info.contact || 'Guest inquiry from About Developer',
            kind: 'support',
            messageCount: info.count,
            lastMessage: {
              id: 'inq_last',
              roomId: rId,
              senderUid: 'guest',
              senderName: info.name,
              senderRoll: '',
              senderRole: 'boy',
              text: info.lastText,
              mediaUrl: '',
              mediaFileId: '',
              mediaType: '',
              isGuestInquiry: true,
              createdAt: info.lastAt,
            },
          });
        }
      } catch {
        // non-fatal
      }
    }

    const contacts: ChatContact[] = [];
    for (const d of usersSnap.docs) {
      if (d.id === viewer.uid) continue;
      const prof = mapUserDoc(d.data());
      if (!canChatWith(viewer.role, prof.role)) continue;
      const roomId = makeDmRoomId(viewer.uid, prof.uid);
      contacts.push({
        ...prof,
        roomId,
        lastMessage: null,
        messageCount: 0,
        isDeveloper: prof.uid === brand.developerUid || prof.role === 'admin',
      });
    }

    contacts.sort((a, b) => {
      if (a.isDeveloper && !b.isDeveloper) return -1;
      if (!a.isDeveloper && b.isDeveloper) return 1;
      if (a.isOnline && !b.isOnline) return -1;
      if (!a.isOnline && b.isOnline) return 1;
      return a.name.localeCompare(b.name);
    });

    return { groups, contacts };
  },

  roomMessages: async (roomId: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    if (roomId.startsWith('support_')) {
      const snap = await getDocs(
        query(collection(db, 'supportInquiries'), where('roomId', '==', roomId), limit(50))
      );
      const messages: ChatMessage[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: String(raw.id || d.id),
            roomId,
            senderUid: 'guest',
            senderName: `${raw.guestName || 'Visitor'}${raw.guestContact ? ` (${raw.guestContact})` : ''}`,
            senderRoll: String(raw.guestRoll || 'VISITOR'),
            senderRole: 'boy' as UserRole,
            text: String(raw.text || ''),
            mediaUrl: '',
            mediaFileId: '',
            mediaType: '' as const,
            isGuestInquiry: true,
            createdAt: tsToIso(raw.createdAt),
          };
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { messages, pinnedMessageId: '' };
    }

    await ensureRoomExists(roomId, viewer);
    let pinnedMessageId = '';
    try {
      const roomSnap = await getDoc(doc(db, 'rooms', roomId));
      if (roomSnap.exists()) {
        pinnedMessageId = String(roomSnap.data().pinnedMessageId || '');
      }
    } catch {
      pinnedMessageId = '';
    }

    let snap;
    try {
      snap = await getDocs(
        query(collection(db, 'rooms', roomId, 'messages'), orderBy('createdAt', 'asc'), limit(200))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages`);
    }

    return {
      messages: snap.docs.map((d) => mapChatMessageDoc(d.data())),
      pinnedMessageId,
    };
  },

  sendMessage: async (
    roomId: string,
    payload: {
      text?: string;
      mediaUrl?: string;
      mediaFileId?: string;
      mediaType?: MediaType | '';
      audioDurationSec?: number;
      replyTo?: ChatReplyRef | null;
    }
  ) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    if (roomId.startsWith('support_')) {
      throw new Error('This is a read-only visitor inquiry. Contact them using the phone/email shown in the message.');
    }
    await ensureRoomExists(roomId, viewer);
    const id = randomId('msg');
    const text = (payload.text || '').trim().slice(0, 2000);
    const mediaUrl = payload.mediaUrl || '';
    const mediaType = (payload.mediaType || '') as MediaType | '';
    if (!text && !mediaUrl) throw new Error('Message cannot be empty.');

    const roomRef = doc(db, 'rooms', roomId);
    const msgRef = doc(db, 'rooms', roomId, 'messages', id);
    const preview = text || (mediaType === 'video' ? 'Video' : mediaType === 'audio' ? 'Voice note' : 'Photo');

    const msgData: Record<string, unknown> = {
      id,
      roomId,
      senderUid: viewer.uid,
      senderName: viewer.name,
      senderRoll: viewer.rollNumber,
      senderRole: viewer.role,
      senderPhotoURL: viewer.photoURL || '',
      text,
      mediaUrl,
      mediaFileId: payload.mediaFileId || '',
      mediaType,
      readBy: [viewer.uid],
      starredBy: [],
      reactions: {},
      createdAt: serverTimestamp(),
    };
    if (typeof payload.audioDurationSec === 'number') {
      msgData.audioDurationSec = payload.audioDurationSec;
    }
    if (payload.replyTo) {
      msgData.replyTo = payload.replyTo;
    }

    try {
      const roomSnap = await getDoc(roomRef);
      const count = roomSnap.exists() ? Number(roomSnap.data().messageCount || 0) : 0;
      const batch = writeBatch(db);
      batch.set(msgRef, msgData);
      batch.update(roomRef, {
        lastMessageText: preview.slice(0, 500),
        lastMessageSenderUid: viewer.uid,
        lastMessageSenderName: viewer.name.slice(0, 100),
        lastMessageType: mediaType,
        messageCount: count + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}/messages/${id}`);
    }

    return {
      message: {
        id,
        roomId,
        senderUid: viewer.uid,
        senderName: viewer.name,
        senderRoll: viewer.rollNumber,
        senderRole: viewer.role,
        senderPhotoURL: viewer.photoURL || '',
        text,
        mediaUrl,
        mediaFileId: payload.mediaFileId || '',
        mediaType,
        audioDurationSec: payload.audioDurationSec,
        replyTo: payload.replyTo || null,
        reactions: {},
        readBy: [viewer.uid],
        starredBy: [],
        createdAt: new Date().toISOString(),
      },
    };
  },

  editMessage: async (roomId: string, messageId: string, text: string) => {
    const cleanText = text.trim().slice(0, 2000);
    if (!cleanText) throw new Error('Message text cannot be empty.');
    const editedAt = new Date().toISOString();
    const ref = doc(db, 'rooms', roomId, 'messages', messageId);
    try {
      await updateDoc(ref, { text: cleanText, editedAt });
      const snap = await getDoc(ref);
      return { message: mapChatMessageDoc(snap.data() || {}) };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}/messages/${messageId}`);
    }
  },

  reactToMessage: async (roomId: string, messageId: string, emoji: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const ref = doc(db, 'rooms', roomId, 'messages', messageId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Message not found.');
      const current = ((snap.data().reactions as Record<string, string[]>) || {});
      const list = new Set(current[emoji] || []);
      if (list.has(viewer.uid)) list.delete(viewer.uid);
      else list.add(viewer.uid);
      const next = { ...current };
      if (list.size > 0) next[emoji] = Array.from(list);
      else delete next[emoji];
      await updateDoc(ref, { reactions: next });
      return { message: mapChatMessageDoc({ ...snap.data(), reactions: next }) };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}/messages/${messageId}`);
    }
  },

  starMessage: async (roomId: string, messageId: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const ref = doc(db, 'rooms', roomId, 'messages', messageId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Message not found.');
      const set = new Set<string>(Array.isArray(snap.data().starredBy) ? snap.data().starredBy : []);
      if (set.has(viewer.uid)) set.delete(viewer.uid);
      else set.add(viewer.uid);
      const starredBy = Array.from(set);
      await updateDoc(ref, { starredBy });
      return { message: mapChatMessageDoc({ ...snap.data(), starredBy }) };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}/messages/${messageId}`);
    }
  },

  pinMessage: async (roomId: string, messageId: string) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    await ensureRoomExists(roomId, viewer);
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        pinnedMessageId: messageId || '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
    return { pinnedMessageId: messageId || '' };
  },

  markRoomRead: async (roomId: string) => {
    if (roomId.startsWith('support_')) return { ok: true };
    const viewer = cachedUser || (await fetchCurrentProfile());
    try {
      const snap = await getDocs(
        query(collection(db, 'rooms', roomId, 'messages'), orderBy('createdAt', 'desc'), limit(25))
      );
      const batch = writeBatch(db);
      let touched = 0;
      for (const d of snap.docs) {
        const readBy = new Set<string>(Array.isArray(d.data().readBy) ? d.data().readBy : []);
        if (!readBy.has(viewer.uid) && readBy.size < 199) {
          readBy.add(viewer.uid);
          batch.update(d.ref, { readBy: Array.from(readBy) });
          touched += 1;
        }
      }
      if (touched > 0) await batch.commit();
    } catch {
      // non-fatal
    }
    return { ok: true };
  },

  sendTyping: async (roomId: string, isTyping: boolean) => {
    if (roomId.startsWith('support_')) return { ok: false };
    const viewer = cachedUser;
    if (!viewer) return { ok: false };
    try {
      await setDoc(doc(db, 'rooms', roomId, 'typing', viewer.uid), {
        uid: viewer.uid,
        name: viewer.name,
        isTyping,
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  },

  deleteMessage: async (roomId: string, messageId: string) => {
    if (roomId.startsWith('support_')) {
      try {
        await deleteDoc(doc(db, 'supportInquiries', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `supportInquiries/${messageId}`);
      }
      return { ok: true };
    }
    try {
      const msgRef = doc(db, 'rooms', roomId, 'messages', messageId);
      const snap = await getDoc(msgRef);
      const fileId = snap.exists() ? String(snap.data().mediaFileId || '') : '';
      await deleteDoc(msgRef);
      if (fileId) await deleteObject(storageRef(storage, fileId)).catch(() => undefined);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}/messages/${messageId}`);
    }
    return { ok: true };
  },

  // --- Admin ---

  adminOverview: async () => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    if (viewer.role !== 'admin') throw new Error('Admin access required.');

    const [allowSnap, usersSnap, secretsSnap, memSnap, resetSnap, brand] = await Promise.all([
      getDocs(query(collection(db, 'allowlist'), limit(200))),
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'userSecrets'), limit(200))),
      getDocs(query(collection(db, 'memories'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'resetRequests'), orderBy('createdAt', 'desc'), limit(100))),
      fetchBrandDoc(),
    ]);

    const phoneMap = new Map<string, string>();
    for (const d of secretsSnap.docs) {
      phoneMap.set(d.id, String(d.data().phone || ''));
    }

    const profiles = usersSnap.docs.map((d) => mapUserDoc(d.data(), phoneMap.get(d.id)));
    const allowlist = allowSnap.docs.map((d) => mapAllowlistDoc(d.data()));
    const memories = memSnap.docs.map((d) => mapMemoryDoc(d.data(), viewer));
    const resetRequests: PasswordResetRequest[] = resetSnap.docs.map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        userUid: String(raw.userUid || ''),
        userName: String(raw.userName || ''),
        rollNumber: String(raw.rollNumber || ''),
        phone: String(raw.phone || ''),
        note: String(raw.note || ''),
        status: (raw.status as 'pending' | 'resolved' | 'dismissed') || 'pending',
        createdAt: tsToIso(raw.createdAt),
        resolvedAt: raw.resolvedAt ? String(raw.resolvedAt) : undefined,
      };
    });

    return {
      allowlist,
      profiles,
      memories,
      resetRequests,
      settings: {
        requireAllowlist: brand.requireAllowlist,
        developerPhotoURL: brand.developerPhotoURL,
      },
      totalMessages: 0,
    };
  },

  updateAdminSettings: async (
    payload: Partial<AppSettings> & { developerAvatarFileId?: string }
  ) => {
    const brand = await fetchBrandDoc();
    const resolvedPhoto =
      payload.developerPhotoURL !== undefined
        ? (await resolvePendingAvatar(payload.developerPhotoURL, payload.developerAvatarFileId)).photoURL
        : brand.developerPhotoURL;

    const next = {
      developerName: brand.developerName,
      developerDepartment: brand.developerDepartment,
      developerBatch: brand.developerBatch,
      developerPhotoURL: resolvedPhoto,
      developerUid: brand.developerUid || auth.currentUser?.uid || '',
      hasAdmin: true,
      requireAllowlist:
        payload.requireAllowlist !== undefined
          ? Boolean(payload.requireAllowlist)
          : brand.requireAllowlist,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'settings', 'brand'), next);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'settings/brand');
    }
    return {
      settings: {
        requireAllowlist: next.requireAllowlist,
        developerPhotoURL: next.developerPhotoURL,
      },
    };
  },

  resolveResetRequest: async (id: string) => {
    const ref = doc(db, 'resetRequests', id);
    const resolvedAt = new Date().toISOString();
    try {
      await updateDoc(ref, { status: 'resolved', resolvedAt });
      const snap = await getDoc(ref);
      const raw = snap.data() || {};
      const request: PasswordResetRequest = {
        id,
        userUid: String(raw.userUid || ''),
        userName: String(raw.userName || 'Student'),
        rollNumber: String(raw.rollNumber || ''),
        phone: String(raw.phone || ''),
        note: String(raw.note || ''),
        status: 'resolved',
        createdAt: tsToIso(raw.createdAt),
        resolvedAt,
      };
      return {
        request,
        userName: request.userName,
        phone: request.phone,
        tempPassword: 'Reset via Firebase Console → Authentication → Users',
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `resetRequests/${id}`);
    }
  },

  dismissResetRequest: async (id: string) => {
    try {
      await updateDoc(doc(db, 'resetRequests', id), {
        status: 'dismissed',
        resolvedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `resetRequests/${id}`);
    }
    return { ok: true };
  },

  adminResetUserPassword: async (uid: string) => {
    const [uSnap, sSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'userSecrets', uid)),
    ]);
    const userName = uSnap.exists() ? String(uSnap.data().name || 'Student') : 'Student';
    const phone = sSnap.exists() ? String(sSnap.data().phone || '') : '';
    return {
      userName,
      phone,
      tempPassword: 'Reset via Firebase Console → Authentication → Users',
    };
  },

  addAllowlist: async (payload: {
    rollNumber: string;
    role: AssignableRole;
    expectedName?: string;
    department?: string;
    batch?: string;
    semester?: string;
  }) => {
    const viewer = cachedUser || (await fetchCurrentProfile());
    const normalizedRoll = normalizeRoll(payload.rollNumber);
    if (!ROLL_PATTERN.test(normalizedRoll)) throw new Error('Invalid roll number.');
    const docData = {
      rollNumber: payload.rollNumber.trim().toUpperCase(),
      normalizedRoll,
      expectedName: (payload.expectedName || '').trim().slice(0, 100),
      department: (payload.department || '').trim().slice(0, 80),
      batch: (payload.batch || '').trim().slice(0, 20),
      semester: (payload.semester || '').trim().slice(0, 40),
      role: payload.role,
      claimed: false,
      claimedByUid: '',
      createdByUid: viewer.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'allowlist', normalizedRoll), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `allowlist/${normalizedRoll}`);
    }
    const now = new Date().toISOString();
    return {
      entry: {
        ...docData,
        createdAt: now,
        updatedAt: now,
      },
    };
  },

  bulkAllowlist: async (text: string, defaultRole: AssignableRole) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const added: AllowlistEntry[] = [];
    for (const line of lines.slice(0, 50)) {
      const parts = line.split(/[,\t]/).map((p) => p.trim());
      const roll = parts[0];
      if (!roll) continue;
      const roleRaw = (parts[1] || defaultRole).toLowerCase();
      const role: AssignableRole =
        roleRaw === 'girl' || roleRaw === 'teacher' ? roleRaw : 'boy';
      try {
        const res = await firebaseApi.addAllowlist({
          rollNumber: roll,
          role,
          expectedName: parts[2] || '',
          department: parts[3] || '',
          batch: parts[4] || '',
        });
        added.push(res.entry);
      } catch {
        // skip invalid line
      }
    }
    return { added };
  },

  deleteAllowlist: async (normalizedRoll: string) => {
    try {
      await deleteDoc(doc(db, 'allowlist', normalizedRoll));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `allowlist/${normalizedRoll}`);
    }
    return { ok: true };
  },

  releaseAllowlist: async (normalizedRoll: string) => {
    const ref = doc(db, 'allowlist', normalizedRoll);
    try {
      await updateDoc(ref, {
        claimed: false,
        claimedByUid: '',
        updatedAt: serverTimestamp(),
      });
      await deleteDoc(doc(db, 'rollLocks', normalizedRoll)).catch(() => undefined);
      const snap = await getDoc(ref);
      return { entry: mapAllowlistDoc(snap.data() || {}) };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `allowlist/${normalizedRoll}`);
    }
  },

  deleteUser: async (uid: string) => {
    try {
      const [uSnap, sSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'userSecrets', uid)),
      ]);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid));
      batch.delete(doc(db, 'userSecrets', uid));
      if (uSnap.exists()) {
        const roll = String(uSnap.data().normalizedRoll || '');
        if (roll) batch.delete(doc(db, 'rollLocks', roll));
      }
      if (sSnap.exists()) {
        const phone = String(sSnap.data().normalizedPhone || '');
        if (phone) batch.delete(doc(db, 'phoneLocks', phone));
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
    return { ok: true };
  },
};
