import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  apiUpload,
} from '../../../shared/utils/api/client';
import type {
  Address,
  AddressInput,
  Preferences,
  Profile,
  ProfileUpdate,
} from '../types/profile.types';

interface DataResponse<T> {
  message?: string;
  data: T;
}

export async function getProfile(): Promise<Profile> {
  return (await apiGet<DataResponse<Profile>>('/api/me')).data;
}

export async function updateProfile(changes: ProfileUpdate): Promise<Profile> {
  return (await apiPatch<DataResponse<Profile>>('/api/me', changes)).data;
}

export async function uploadAvatar(file: File): Promise<Profile> {
  const body = new FormData();
  body.append('avatar', file);
  return (await apiUpload<DataResponse<Profile>>('/api/me/avatar', body)).data;
}

export async function getAddresses(): Promise<Address[]> {
  return (await apiGet<DataResponse<Address[]>>('/api/me/addresses')).data;
}

export async function addAddress(input: AddressInput): Promise<Address> {
  return (await apiPost<DataResponse<Address>>('/api/me/addresses', input)).data;
}

export async function updateAddress(id: number, input: AddressInput): Promise<Address> {
  return (await apiPatch<DataResponse<Address>>(`/api/me/addresses/${id}`, input)).data;
}

export async function deleteAddress(id: number): Promise<void> {
  await apiDelete(`/api/me/addresses/${id}`);
}

export async function getPreferences(): Promise<Preferences> {
  return (await apiGet<DataResponse<Preferences>>('/api/me/preferences')).data;
}

export async function savePreferences(preferences: Preferences): Promise<Preferences> {
  return (await apiPut<DataResponse<Preferences>>('/api/me/preferences', preferences)).data;
}
