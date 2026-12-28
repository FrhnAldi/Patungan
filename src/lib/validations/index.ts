import { z } from "zod";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "ID tidak valid");
const rupiah = z.number().int("Nominal harus bilangan bulat").min(0, "Nominal tidak boleh negatif").max(1_000_000_000_000);
const shareNumber = z.number().min(0).max(1_000_000);
const record = <T extends z.ZodType>(value: T) => z.record(z.string(), value);

export const draftItemSchema = z.object({
  key: z.string().min(1).max(40),
  name: z.string().trim().min(1, "Nama item wajib diisi").max(100),
  quantity: z.number().int().min(1, "Kuantitas minimal 1").max(10_000),
  unitPrice: rupiah,
  allocationMode: z.enum(["equal", "custom", "quantity"]),
  customKind: z.enum(["weight", "amount"]),
  participantIds: z.array(uuid).max(100),
  weights: record(shareNumber),
  amounts: record(rupiah),
  quantities: record(shareNumber),
});

export const draftAdjustmentSchema = z.object({
  key: z.string().min(1).max(40),
  type: z.enum(["tax", "service", "discount", "extra"]),
  label: z.string().trim().max(60),
  amount: rupiah,
  method: z.enum(["proportional", "equal", "custom"]),
  customShares: record(rupiah),
  percent: z.number().min(0).max(100).nullable().optional(),
});

export const transactionDraftSchema = z.object({
  id: uuid.optional(),
  eventId: uuid,
  title: z.string().trim().min(1, "Nama transaksi wajib diisi").max(100),
  location: z.string().trim().max(120),
  notes: z.string().trim().max(500),
  payerUserId: uuid,
  paymentMethodId: uuid.nullable(),
  splitMode: z.enum(["equal", "by_item", "custom"]),
  simple: z.object({
    amount: rupiah,
    participantIds: z.array(uuid).max(100),
    customKind: z.enum(["weight", "amount"]),
    weights: record(shareNumber),
    amounts: record(rupiah),
  }),
  items: z.array(draftItemSchema).max(200),
  adjustments: z.array(draftAdjustmentSchema).max(20),
});

export const groupNameSchema = z.string().trim().min(1, "Nama kelompok wajib diisi").max(80, "Maksimal 80 karakter");

export const eventSchema = z.object({
  groupId: uuid,
  title: z.string().trim().min(1, "Nama kegiatan wajib diisi").max(100),
  description: z.string().trim().max(500).optional().default(""),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid"),
});

export const bankMethodSchema = z.object({
  label: z.string().trim().min(1, "Label wajib diisi").max(60),
  bankName: z.string().trim().min(1, "Nama bank/e-wallet wajib diisi").max(60),
  accountName: z.string().trim().min(1, "Nama pemilik rekening wajib diisi").max(100),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9 .-]{3,40}$/, "Nomor rekening hanya boleh berisi angka"),
  isDefault: z.boolean(),
});

export const qrisMethodSchema = z.object({
  label: z.string().trim().min(1, "Label wajib diisi").max(60),
  accountName: z.string().trim().max(100).optional().default(""),
  isDefault: z.boolean(),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, "Nama wajib diisi").max(60, "Maksimal 60 karakter"),
});

export const authSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(72),
});

export const registerSchema = authSchema.extend({
  displayName: z.string().trim().min(1, "Nama wajib diisi").max(60),
});

export { uuid as uuidSchema };
