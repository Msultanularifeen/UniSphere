import { firebaseApi } from './firebaseBackend';
import { type AssignableRole, type UserProfile } from '../types/models';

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

export function setAuthToken(_token: string | null, _mediaToken?: string | null) {
  // Firebase Auth manages session tokens automatically in the browser.
}

export const api = firebaseApi;
