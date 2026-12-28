/** Bentuk baris database yang dipakai aplikasi (lihat supabase/migrations). */

export type GroupRole = "owner" | "member";
export type EventStatus = "draft" | "active" | "settled" | "archived";
export type TransactionStatus = "draft" | "finalized";
export type SettlementStatus = "unpaid" | "reported" | "confirmed" | "rejected";
export type PaymentMethodType = "bank" | "qris";

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

export interface Group {
  id: string;
  name: string;
  created_by: string;
  invite_code: string;
  created_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
}

export interface EventRow {
  id: string;
  group_id: string;
  title: string;
  description: string | null;
  event_date: string;
  created_by: string;
  status: EventStatus;
  created_at: string;
}

export interface PaymentMethod {
  id: string;
  user_id: string;
  type: PaymentMethodType;
  label: string;
  account_name: string | null;
  account_number: string | null;
  bank_name: string | null;
  qris_image_path: string | null;
  is_default: boolean;
  created_at: string;
}

export interface TransactionRow {
  id: string;
  event_id: string;
  title: string;
  location: string | null;
  payer_user_id: string;
  payment_method_id: string | null;
  split_mode: "equal" | "by_item" | "custom";
  subtotal: number;
  tax_amount: number;
  service_amount: number;
  discount_amount: number;
  extra_amount: number;
  total_amount: number;
  notes: string | null;
  status: TransactionStatus;
  created_by: string;
  finalized_at: string | null;
  created_at: string;
}

export interface TransactionItemRow {
  id: string;
  transaction_id: string;
  position: number;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  allocation_mode: "equal" | "custom" | "quantity";
  notes: string | null;
}

export interface ItemParticipantRow {
  id: string;
  item_id: string;
  user_id: string;
  share_weight: number | null;
  share_amount: number | null;
  quantity_share: number | null;
  allocated_amount: number;
}

export interface AdjustmentRow {
  id: string;
  transaction_id: string;
  position: number;
  type: "tax" | "service" | "discount" | "extra";
  label: string;
  amount: number;
  allocation_method: "proportional" | "equal" | "custom";
}

export interface AdjustmentAllocationRow {
  id: string;
  adjustment_id: string;
  user_id: string;
  amount: number;
}

export interface MemberShareRow {
  id: string;
  transaction_id: string;
  user_id: string;
  item_subtotal: number;
  adjustment_total: number;
  total_owed: number;
  calculation_version: number;
  calculated_at: string;
}

export interface SettlementRow {
  id: string;
  transaction_id: string;
  payer_user_id: string;
  debtor_user_id: string;
  amount: number;
  status: SettlementStatus;
  reported_at: string | null;
  confirmed_at: string | null;
  note: string | null;
  net_id: string | null;
  created_at: string;
  updated_at: string;
}

export type NetSettlementStatus = "reported" | "confirmed" | "rejected" | "cancelled";

export interface NetSettlementRow {
  id: string;
  event_id: string;
  from_user_id: string;
  to_user_id: string;
  gross_amount: number;
  offset_amount: number;
  net_amount: number;
  status: NetSettlementStatus;
  note: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface SettlementEventRow {
  id: string;
  settlement_id: string | null;
  transaction_id: string;
  payer_user_id: string;
  debtor_user_id: string;
  actor_user_id: string | null;
  old_status: string | null;
  new_status: string | null;
  old_amount: number | null;
  new_amount: number | null;
  note: string | null;
  created_at: string;
}
