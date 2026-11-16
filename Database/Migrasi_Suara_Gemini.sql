-- Suara ekspresif Premium memakai Gemini TTS (dibuat di server, gaya bicara mengikuti persona dan kustomisasi).
-- Suara peramban Gadis/Ardi (hanya ada di Microsoft Edge) menjadi suara standar.
-- Jalankan sekali pada basis data yang sudah ada. Aman dijalankan ulang.
USE vocamate;

UPDATE suara SET jenis = 'standar',
  deskripsi = REPLACE(deskripsi, '(Microsoft Edge)', '(hanya di Microsoft Edge)')
WHERE kode_suara_tts IN ('Microsoft Gadis Online', 'Microsoft Ardi Online');

INSERT INTO suara (nama_suara, deskripsi, kode_suara_tts, jenis)
SELECT baru.nama, baru.deskripsi, baru.kode, 'ekspresif'
FROM (
  SELECT 'Leda' AS nama, 'Perempuan, muda dan ceria. Cocok untuk Teman' AS deskripsi, 'gemini:Leda' AS kode
  UNION ALL SELECT 'Zephyr',    'Perempuan, cerah dan hidup. Cocok untuk Teman',              'gemini:Zephyr'
  UNION ALL SELECT 'Puck',      'Laki-laki, ceria dan bersemangat. Cocok untuk Teman',        'gemini:Puck'
  UNION ALL SELECT 'Achird',    'Laki-laki, ramah dan santai. Cocok untuk Teman',             'gemini:Achird'
  UNION ALL SELECT 'Sulafat',   'Perempuan, hangat dan manis. Cocok untuk Pacar Virtual',     'gemini:Sulafat'
  UNION ALL SELECT 'Achernar',  'Perempuan, lembut dan perhatian. Cocok untuk Pacar Virtual', 'gemini:Achernar'
  UNION ALL SELECT 'Algieba',   'Laki-laki, halus dan hangat. Cocok untuk Pacar Virtual',     'gemini:Algieba'
  UNION ALL SELECT 'Enceladus', 'Laki-laki, lembut dan tenang. Cocok untuk Pacar Virtual',    'gemini:Enceladus'
  UNION ALL SELECT 'Kore',      'Perempuan, tegas dan jelas. Cocok untuk Mentor',             'gemini:Kore'
  UNION ALL SELECT 'Gacrux',    'Perempuan, dewasa dan tenang. Cocok untuk Mentor',           'gemini:Gacrux'
  UNION ALL SELECT 'Charon',    'Laki-laki, informatif dan tenang. Cocok untuk Mentor',       'gemini:Charon'
  UNION ALL SELECT 'Schedar',   'Laki-laki, mantap dan stabil. Cocok untuk Mentor',           'gemini:Schedar'
) AS baru
WHERE NOT EXISTS (SELECT 1 FROM suara s WHERE s.kode_suara_tts = baru.kode);
