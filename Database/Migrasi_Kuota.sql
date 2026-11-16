-- Ubah kuota bicara: Free 30 menit/hari, Premium 3 jam (180 menit)/hari.
-- Jalankan sekali pada basis data yang sudah ada. Aman dijalankan ulang.
USE vocamate;

-- Kuota periode yang sedang berjalan ikut ditambah selisihnya,
-- supaya pengguna langsung mendapat kuota baru tanpa menunggu reset.
UPDATE kuota k JOIN paket p ON p.id_paket = k.id_paket
SET k.sisa_kuota_detik = k.sisa_kuota_detik + (CASE p.nama_paket WHEN 'Free' THEN 30 ELSE 180 END - p.kuota_menit) * 60
WHERE p.nama_paket IN ('Free', 'Premium') AND k.periode_berakhir > NOW()
  AND p.kuota_menit < CASE p.nama_paket WHEN 'Free' THEN 30 ELSE 180 END;

UPDATE paket SET kuota_menit = 30  WHERE nama_paket = 'Free';
UPDATE paket SET kuota_menit = 180 WHERE nama_paket = 'Premium';
