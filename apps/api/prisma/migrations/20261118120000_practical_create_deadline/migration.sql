-- Amaliy mashg'ulot qo'shish oxirgi vaqti (HH:mm, Toshkent vaqti).
-- Mavjud tashkilotlar uchun ham standart 14:00; NULL = cheklov yo'q.
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "practicalCreateDeadline" TEXT DEFAULT '14:00';
