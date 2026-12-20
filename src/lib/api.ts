import {
  setActiveMediaToken,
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
} from '../types/models';

// Keep Bearer session token and scoped media token exclusively in memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null, mediaToken?: string | null) {
  memoryToken = token;
  if (mediaToken !== undefined) {
    setActiveMediaToken(mediaToken);
  } else if (!token) {
    setActiveMediaToken(null);
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  headers.set('X-Requested-With', 'UniSphere');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function uploadWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'UniSphere');
    if (memoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${memoryToken}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      const raw = xhr.responseText || '';
      try {
        const parsed = JSON.parse(raw || '{}') as T & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed);
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        if (xhr.status === 413) {
          reject(new Error('File exceeded server single-request limit. Retrying in chunks is recommended.'));
        } else if (xhr.status === 502 || xhr.status === 504) {
          reject(new Error('Connection timed out while uploading. Please try again.'));
        } else {
          reject(new Error(`Upload failed (HTTP ${xhr.status}). Please try again.`));
        }
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.send(formData);
  });
}

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks — safe under all cloud proxy limits!

async function uploadMediaChunked(
  file: File,
  section: SectionType | 'chat' | 'avatar',
  roomId?: string,
  onProgress?: (percent: number) => void
): Promise<{ fileId: string; mediaUrl: string; mediaType: MediaType; size: number }> {
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));

  const init = await apiRequest<{ uploadId: string; fileId: string; mediaType: MediaType }>(
    '/api/media/upload/init',
    {
      method: 'POST',
      body: JSON.stringify({
        section,
        roomId: roomId || undefined,
        fileName: file.name || `upload-${Date.now()}`,
        mimeType: file.type || '',
        totalChunks,
        totalSize: file.size,
      }),
    }
  );

  for (let index = 0; index < totalChunks; index += 1) {
    const start = index * CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
    const blob = file.slice(start, end);

    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const fd = new FormData();
        fd.append('uploadId', init.uploadId);
        fd.append('index', String(index));
        fd.append('chunk', blob, `part-${index}`);
        await uploadWithProgress<{ ok: boolean }>(
          '/api/media/upload/chunk',
          fd,
          (chunkPct) => {
            if (onProgress) {
              const overall = ((index + chunkPct / 100) / totalChunks) * 98;
              onProgress(Math.min(98, Math.round(overall)));
            }
          }
        );
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
        }
      }
    }
    if (lastErr) {
      throw lastErr instanceof Error ? lastErr : new Error('Failed to upload file chunk.');
    }
  }

  const completed = await apiRequest<{
    fileId: string;
    mediaUrl: string;
    mediaType: MediaType;
    size: number;
  }>('/api/media/upload/complete', {
    method: 'POST',
    body: JSON.stringify({ uploadId: init.uploadId }),
  });

  if (onProgress) onProgress(100);
  return completed;
}

export interface AuthResponse {
  token: string;
  mediaToken?: string;
  user: UserProfile;
}

export interface AuthStatusResponse {
  hasAdmin: boolean;
  envAdminConfigured: boolean;
  requireAllowlist: boolean;
  developerPhotoURL?: string;
}

export interface PublicBrandResponse {
  developerName: string;
  developerDepartment?: string;
  developerBatch?: string;
  developerPhotoURL: string;
  developerUid?: string;
  requireAllowlist: boolean;
}

export interface CheckRollResponse {
  eligible: boolean;
  fromAllowlist?: boolean;
  rollNumber?: string;
  role?: AssignableRole;
  expectedName?: string;
  department?: string;
  batch?: string;
  semester?: string;
  reason?: string;
}

export const api = {
  publicBrand: () => apiRequest<PublicBrandResponse>('/api/public/brand'),
  contactDeveloper: (payload: {
    name: string;
    contact?: string;
    rollNumber?: string;
    message: string;
  }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/public/contact-developer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  authStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),
  me: async () => {
    const res = await apiRequest<AuthResponse>('/api/auth/me');
    setAuthToken(res.token, res.mediaToken || null);
    return res;
  },
  login: async (phone: string, password: string) => {
    const res = await apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    });
    setAuthToken(res.token, res.mediaToken || null);
    return res;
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
    const res = await apiRequest<AuthResponse>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token, res.mediaToken || null);
    return res;
  },
  checkRoll: (rollNumber: string) =>
    apiRequest<CheckRollResponse>('/api/auth/check-roll', {
      method: 'POST',
      body: JSON.stringify({ rollNumber }),
    }),
  uploadAvatar: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadWithProgress<{ fileId: string; mediaUrl: string }>('/api/media/avatar', fd);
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
    const res = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token, res.mediaToken || null);
    return res;
  },
  requestReset: (payload: { phone?: string; rollNumber?: string; note?: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: async () => {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null, null);
  },
  updateProfile: (payload: {
    name?: string;
    department?: string;
    batch?: string;
    semester?: string;
    photoURL?: string;
    avatarFileId?: string;
  }) =>
    apiRequest<{ user: UserProfile }>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok: boolean; user: UserProfile }>('/api/users/me/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Media Upload (chunked — works for ANY size & ANY length video, photo, or voice note!)
  uploadMedia: (
    file: File,
    section: SectionType | 'chat' | 'avatar',
    roomId?: string,
    onProgress?: (percent: number) => void
  ) => uploadMediaChunked(file, section, roomId, onProgress),

  // Feed / Posts
  listMemories: (params: { scope?: string; mediaType?: string; q?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.scope) sp.set('scope', params.scope);
    if (params.mediaType) sp.set('mediaType', params.mediaType);
    if (params.q) sp.set('q', params.q);
    return apiRequest<{ memories: MemoryPost[] }>(`/api/memories?${sp.toString()}`);
  },
  createMemory: (payload: {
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
  }) =>
    apiRequest<{ memory: MemoryPost; clearedSamples?: number }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMemory: (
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
  ) =>
    apiRequest<{ memory: MemoryPost }>(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  toggleLike: (id: string) =>
    apiRequest<{ memory: MemoryPost }>(`/api/memories/${encodeURIComponent(id)}/like`, {
      method: 'POST',
    }),
  addComment: (id: string, text: string) =>
    apiRequest<{ comment: MemoryComment; memory: MemoryPost }>(
      `/api/memories/${encodeURIComponent(id)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      }
    ),
  deleteComment: (id: string, commentId: string) =>
    apiRequest<{ memory: MemoryPost }>(
      `/api/memories/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    ),

  // Chat
  chatDirectory: () =>
    apiRequest<{ groups: ChatGroupRoom[]; contacts: ChatContact[] }>('/api/chat/directory'),
  roomMessages: (roomId: string) =>
    apiRequest<{ messages: ChatMessage[]; pinnedMessageId?: string }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages`
    ),
  sendMessage: (
    roomId: string,
    payload: {
      text?: string;
      mediaUrl?: string;
      mediaFileId?: string;
      mediaType?: MediaType | '';
      audioDurationSec?: number;
      replyTo?: ChatReplyRef | null;
    }
  ) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  editMessage: (roomId: string, messageId: string, text: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ text }),
      }
    ),
  reactToMessage: (roomId: string, messageId: string, emoji: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/react`,
      {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }
    ),
  starMessage: (roomId: string, messageId: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/star`,
      { method: 'POST' }
    ),
  pinMessage: (roomId: string, messageId: string) =>
    apiRequest<{ pinnedMessageId: string }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/pin`,
      {
        method: 'POST',
        body: JSON.stringify({ messageId }),
      }
    ),
  markRoomRead: (roomId: string) =>
    apiRequest<{ ok: boolean }>(`/api/chat/rooms/${encodeURIComponent(roomId)}/read`, {
      method: 'POST',
    }),
  sendTyping: (roomId: string, isTyping: boolean) =>
    apiRequest<{ ok: boolean }>(`/api/chat/rooms/${encodeURIComponent(roomId)}/typing`, {
      method: 'POST',
      body: JSON.stringify({ isTyping }),
    }).catch(() => ({ ok: false })),
  deleteMessage: (roomId: string, messageId: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    ),

  // Admin
  adminOverview: () =>
    apiRequest<{
      allowlist: AllowlistEntry[];
      profiles: UserProfile[];
      memories: MemoryPost[];
      resetRequests: PasswordResetRequest[];
      settings: AppSettings;
      totalMessages: number;
    }>('/api/admin/overview'),
  updateAdminSettings: (
    payload: Partial<AppSettings> & { developerAvatarFileId?: string }
  ) =>
    apiRequest<{ settings: AppSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  resolveResetRequest: (id: string, tempPassword?: string) =>
    apiRequest<{ request: PasswordResetRequest; tempPassword: string; userName: string; phone: string }>(
      `/api/admin/reset-requests/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify({ tempPassword }),
      }
    ),
  dismissResetRequest: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/reset-requests/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
    }),
  adminResetUserPassword: (uid: string, tempPassword?: string) =>
    apiRequest<{ tempPassword: string; userName: string; phone: string }>(
      `/api/admin/users/${encodeURIComponent(uid)}/reset-password`,
      {
        method: 'POST',
        body: JSON.stringify({ tempPassword }),
      }
    ),
  addAllowlist: (payload: {
    rollNumber: string;
    role: AssignableRole;
    expectedName?: string;
    department?: string;
    batch?: string;
    semester?: string;
  }) =>
    apiRequest<{ entry: AllowlistEntry }>('/api/admin/allowlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkAllowlist: (text: string, defaultRole: AssignableRole) =>
    apiRequest<{ added: AllowlistEntry[] }>('/api/admin/allowlist/bulk', {
      method: 'POST',
      body: JSON.stringify({ text, defaultRole }),
    }),
  deleteAllowlist: (normalizedRoll: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/allowlist/${encodeURIComponent(normalizedRoll)}`,
      { method: 'DELETE' }
    ),
  releaseAllowlist: (normalizedRoll: string) =>
    apiRequest<{ entry: AllowlistEntry }>(
      `/api/admin/allowlist/${encodeURIComponent(normalizedRoll)}/release`,
      { method: 'POST' }
    ),
  deleteUser: (uid: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
    }),
};
