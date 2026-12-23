export type VerifyMethod = 'OTP' | 'QR';

export type VerifyInput = { method: 'OTP'; otp: string } | { method: 'QR'; token: string };

/** One row of GET /api/collections/pending */
export interface WaitingPickup {
  reservation_id: number;
  quantity: number;
  reserved_at: string;
  expires_at: string;
  /** False until the receiver opens their pickup code */
  has_code: boolean;
  receiver: { display_name: string; avatar_url: string | null };
  food: { food_post_id: number; title: string; quantity_unit: string };
}

export interface WaitingPickups {
  total: number;
  items: WaitingPickup[];
}

/** POST /api/collections/verify */
export interface VerifyResult {
  reservation_id: number;
  quantity: number;
  verified_method: VerifyMethod;
  verified_at: string;
  receiver: { display_name: string };
  food: { food_post_id: number; title: string; quantity_unit: string };
  post: {
    status: string;
    total_quantity: number;
    available_quantity: number;
    reserved_quantity: number;
    collected_quantity: number;
  };
}

/** Extra fields on a 409 ALREADY_USED answer */
export interface AlreadyUsedInfo {
  verified_at: string | null;
  verified_method: VerifyMethod | null;
  receiver_name: string | null;
  quantity: number | null;
  quantity_unit: string | null;
}
