import "server-only";

import { getGroupMembers, getPaymentMethodsForUsers } from "@/lib/data/queries";
import type { MethodOption } from "@/components/transactions/transaction-form";

/** Data yang dibutuhkan form transaksi: anggota kelompok & metode pembayaran mereka. */
export async function loadFormOptions(groupId: string) {
  const members = await getGroupMembers(groupId);
  const methods = await getPaymentMethodsForUsers(members.map((m) => m.user_id));
  return {
    members: members.map((m) => ({ id: m.user_id, name: m.profile.display_name })),
    methods: methods.map<MethodOption>((m) => ({
      id: m.id,
      user_id: m.user_id,
      type: m.type,
      label: m.label,
      bank_name: m.bank_name,
      account_number: m.account_number,
      is_default: m.is_default,
    })),
  };
}
