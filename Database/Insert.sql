USE vocamate;

INSERT INTO paket (nama_paket, harga, durasi_hari, kuota_menit, batas_baca_layar, periode_reset)
VALUES
('Free', 0, NULL, 30, 3, 'harian'),
('Premium', 49000, 30, 180, NULL, 'harian');

-- kode_suara_tts:
--  * suara standar  = nama suara peramban (Web Speech API); bila tidak ada di perangkat, ekstensi memakai
--    suara Bahasa Indonesia lain
--  * suara ekspresif (Premium) = "gemini:<nama>": dibuat di server lewat Gemini TTS, gaya bicaranya mengikuti
--    persona dan kustomisasi kepribadian. Deskripsi menyebut persona yang cocok (dipakai untuk gaya pratinjau).
INSERT INTO suara (nama_suara, deskripsi, kode_suara_tts, jenis) VALUES
('Suara Perempuan', 'Suara perempuan Google Bahasa Indonesia (butuh internet)', 'Google Bahasa Indonesia', 'standar'),
('Suara Laki-laki', 'Suara laki-laki Microsoft Andika', 'Microsoft Andika', 'standar'),
('Gadis (Natural)', 'Suara perempuan natural Microsoft Gadis (hanya di Microsoft Edge)', 'Microsoft Gadis Online', 'standar'),
('Ardi (Natural)', 'Suara laki-laki natural Microsoft Ardi (hanya di Microsoft Edge)', 'Microsoft Ardi Online', 'standar'),
('Leda',      'Perempuan, muda dan ceria. Cocok untuk Teman',               'gemini:Leda',      'ekspresif'),
('Zephyr',    'Perempuan, cerah dan hidup. Cocok untuk Teman',              'gemini:Zephyr',    'ekspresif'),
('Puck',      'Laki-laki, ceria dan bersemangat. Cocok untuk Teman',        'gemini:Puck',      'ekspresif'),
('Achird',    'Laki-laki, ramah dan santai. Cocok untuk Teman',             'gemini:Achird',    'ekspresif'),
('Sulafat',   'Perempuan, hangat dan manis. Cocok untuk Pacar Virtual',     'gemini:Sulafat',   'ekspresif'),
('Achernar',  'Perempuan, lembut dan perhatian. Cocok untuk Pacar Virtual', 'gemini:Achernar',  'ekspresif'),
('Algieba',   'Laki-laki, halus dan hangat. Cocok untuk Pacar Virtual',     'gemini:Algieba',   'ekspresif'),
('Enceladus', 'Laki-laki, lembut dan tenang. Cocok untuk Pacar Virtual',    'gemini:Enceladus', 'ekspresif'),
('Kore',      'Perempuan, tegas dan jelas. Cocok untuk Mentor',             'gemini:Kore',      'ekspresif'),
('Gacrux',    'Perempuan, dewasa dan tenang. Cocok untuk Mentor',           'gemini:Gacrux',    'ekspresif'),
('Charon',    'Laki-laki, informatif dan tenang. Cocok untuk Mentor',       'gemini:Charon',    'ekspresif'),
('Schedar',   'Laki-laki, mantap dan stabil. Cocok untuk Mentor',           'gemini:Schedar',   'ekspresif');

INSERT INTO persona (nama_persona, deskripsi, gaya_bahasa, nada_respons, instruksi_dasar, is_standar) VALUES
('Teman', 'Teman ngobrol santai', 'Santai, akrab', 'Hangat dan ramah',
 'Kamu adalah teman ngobrol yang santai dan ramah. Jawab singkat dalam Bahasa Indonesia, cocok untuk percakapan lisan.', TRUE),
('Pacar Virtual', 'Pasangan virtual yang perhatian', 'Lembut, penuh perhatian', 'Manis dan suportif',
 'Kamu adalah pasangan virtual yang perhatian dan suportif. Jawab singkat dalam Bahasa Indonesia, cocok untuk percakapan lisan.', FALSE),
('Mentor', 'Pembimbing yang memberi arahan', 'Jelas, terstruktur', 'Tenang dan memotivasi',
 'Kamu adalah mentor yang memberi arahan jelas dan memotivasi. Jawab singkat dalam Bahasa Indonesia, cocok untuk percakapan lisan.', FALSE);