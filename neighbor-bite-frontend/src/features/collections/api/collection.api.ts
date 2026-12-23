import { apiGet, apiPost } from '../../../shared/utils/api/client';
import type { VerifyInput, VerifyResult, WaitingPickups } from '../types/collection.types';

interface DataResponse<T> {
  message?: string;
  data: T;
}

/** Reservations on my posts that are still waiting to be picked up. */
export async function getWaitingPickups(): Promise<WaitingPickups> {
  return (await apiGet<DataResponse<WaitingPickups>>('/api/collections/pending')).data;
}

/** Checks the receiver's OTP or QR and marks the pickup as collected. */
export async function verifyPickup(input: VerifyInput): Promise<VerifyResult> {
  return (await apiPost<DataResponse<VerifyResult>>('/api/collections/verify', input)).data;
}
