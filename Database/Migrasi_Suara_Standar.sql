-- Suara standar disederhanakan menjadi dua: Suara Perempuan (Google) dan Suara Laki-laki (Andika).
-- Gadis/Ardi (Natural) hanya ada di Microsoft Edge; di Chrome keduanya terdengar sama dengan suara standar lain,
-- jadi keduanya dihapus. Pengaturan pengguna dan riwayat sesi yang masih merujuk ke keduanya dipindahkan dulu
-- ke suara standar dengan jenis kelamin yang sama. Jalankan sekali pada basis data yang sudah ada. Aman dijalankan ulang.
USE vocamate;

UPDATE pengaturan_pengguna g
JOIN suara lama ON lama.id_suara = g.id_suara_aktif
JOIN suara baru ON baru.kode_suara_tts =
  CASE lama.kode_suara_tts
    WHEN 'Microsoft Gadis Online' THEN 'Google Bahasa Indonesia'
    WHEN 'Microsoft Ardi Online'  THEN 'Microsoft Andika'
  END
SET g.id_suara_aktif = baru.id_suara
WHERE lama.kode_suara_tts IN ('Microsoft Gadis Online', 'Microsoft Ardi Online');

UPDATE sesi_percakapan s
JOIN suara lama ON lama.id_suara = s.id_suara
JOIN suara baru ON baru.kode_suara_tts =
  CASE lama.kode_suara_tts
    WHEN 'Microsoft Gadis Online' THEN 'Google Bahasa Indonesia'
    WHEN 'Microsoft Ardi Online'  THEN 'Microsoft Andika'
  END
SET s.id_suara = baru.id_suara
WHERE lama.kode_suara_tts IN ('Microsoft Gadis Online', 'Microsoft Ardi Online');

DELETE FROM suara WHERE kode_suara_tts IN ('Microsoft Gadis Online', 'Microsoft Ardi Online');
