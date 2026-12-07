# VocaMate

VocaMate adalah ekstensi Chrome yang bisa dipakai buat ngobrol dengan AI lewat suara. Kamu cukup bicara, lalu AI menjawab dengan suara juga, jadi tidak perlu pencet tombol setiap giliran. Obrolannya tetap jalan walaupun kamu pindah tab atau lagi buka website lain.

AI-nya punya tiga persona, yaitu Teman, Pacar Virtual, dan Mentor, dengan gaya bicara yang berbeda. Kalau perlu, AI juga bisa diminta membaca isi layar, misalnya untuk menjelaskan halaman yang sedang dibuka.

Pemakaiannya dibatasi kuota waktu bicara. Ada paket Free dan Premium; Premium memberi kuota lebih besar, pantau layar tanpa batas, suara ekspresif, kustomisasi kepribadian AI, dan memori jangka panjang. Pembayaran Premium memakai Midtrans (mode sandbox, tanpa uang sungguhan) bila Server Key diisi, atau Payment Gateway simulasi bila tidak.

Repo ini masih prototype untuk UTS, dibuat berdasarkan SRS dan SDD v1.4 yang ada di folder Docs. Dibuat dengan Chrome Extension (Manifest V3), Node.js + Express, MySQL, dan Gemini.

## Struktur

| Folder | Isi |
|---|---|
| `Database/` | `Create_table.sql` (skema), `Insert.sql` (data awal: paket Free dan Premium, persona, suara), `Migrasi_Premium_Memori.sql` (pembaruan untuk basis data lama), `Migrasi_Kuota.sql` (kuota Free 30 menit, Premium 3 jam per hari), `Migrasi_Suara_Gemini.sql` (suara ekspresif Gemini TTS), dan `Migrasi_Suara_Standar.sql` (suara standar jadi dua: perempuan dan laki-laki) |
| `Server/` | API REST Node.js + Express + MySQL; layanan AI memakai Google Gemini (`src/ai.js`), pembayaran lewat Midtrans atau gateway simulasi (`src/gateway.js`) |
| `Extension/` | Ekstensi Chrome Manifest V3 (side panel) |

## Kebutuhan

- Node.js versi LTS
- MySQL 8
- Google Chrome atau Microsoft Edge versi terbaru
- API key Gemini dari https://aistudio.google.com/apikey

## Persiapan (sekali saja)

1. **Database.** Jalankan `Database/Create_table.sql` lalu `Database/Insert.sql` di MySQL (misalnya lewat DBeaver).
   Perhatian: `Create_table.sql` menghapus database `vocamate` lama beserta seluruh isinya.
   Sudah punya database dari versi sebelumnya dan tidak ingin kehilangan data? Cukup jalankan `Database/Migrasi_Premium_Memori.sql` sekali, lalu `Database/Migrasi_Kuota.sql`, `Database/Migrasi_Suara_Gemini.sql`, dan `Database/Migrasi_Suara_Standar.sql`.
2. **Konfigurasi server.** Salin `Server/.env.example` menjadi `Server/.env`, lalu isi `DB_PASSWORD` dan `GEMINI_API_KEY`.
3. **Dependensi server.** Di terminal:
   ```
   cd Server
   npm install
   ```
4. **Pasang ekstensi.** Buka `chrome://extensions`, aktifkan **Developer mode**, klik **Load unpacked**, pilih folder `Extension`.

## Menjalankan

1. Pastikan MySQL menyala (service `MySQL80` di Windows).
2. Jalankan server dan biarkan terminalnya terbuka:
   ```
   cd Server
   npm start
   ```
   Berhasil bila muncul `VocaMate server jalan di http://localhost:3000`. Matikan dengan `Ctrl + C`.
3. Klik ikon VocaMate di Chrome untuk membuka panel samping.

Setiap kali kode di `Server/` diubah, matikan server (`Ctrl + C`) lalu `npm start` lagi.
Setiap kali kode di `Extension/` diubah, klik tombol reload ↻ pada kartu VocaMate di `chrome://extensions`, lalu buka ulang panelnya.

## Fitur yang sudah tersedia

| Use case | Fitur |
|---|---|
| UC-01, UC-02 | Registrasi, login (penahanan setelah 5 kali gagal), logout |
| UC-03 | Menu Akun: profil, sisa kuota, jadwal reset, masa berlaku Premium |
| UC-04 | Hapus akun dengan konfirmasi password |
| UC-05 | Pilih persona (Teman, Pacar Virtual, Mentor) dan suara; kustomisasi kepribadian (Premium): nama panggilan, sifat, dan gaya bicara AI per persona, dengan filter keamanan isian. Suara standar memakai suara peramban; suara ekspresif (Premium) memakai 12 suara karakter Gemini TTS yang dibuat di server, gaya bicaranya mengikuti persona dan kustomisasi, dan otomatis kembali ke suara peramban bila layanan Gemini gagal atau kena batas |
| UC-06 | Percakapan suara hands-free: jeda/lanjutkan, bisukan, akhiri, menyela AI, kuota berkurang sesuai durasi aktif |
| UC-07 | Pantau Layar (sakelar atau ucapan "lihat layarku"): setiap ucapan membawa tangkapan layar tab aktif; jatah 3 kali per hari untuk Free |
| UC-08 | Lihat dan hapus riwayat percakapan; memori jangka panjang (Premium): diekstrak otomatis setelah sesi, dipakai di sesi berikutnya, bisa dilihat, diubah, dihapus, dan diaktifkan/dinonaktifkan |
| UC-09 | Upgrade dan perpanjang Premium lewat QRIS, e-wallet, atau virtual account (Midtrans sandbox atau gateway simulasi), status otomatis diperbarui, pengingat H-3, Premium berakhir otomatis |

Belum tersedia: catatan tindakan dan dashboard Admin.

## Mencoba pembayaran Premium (gateway simulasi)

1. Buka menu **Upgrade**, pilih paket Premium dan metode pembayaran, lalu klik **Upgrade ke Premium**.
2. Klik tombol pembayaran; tab baru terbuka berisi halaman simulasi yang menggantikan aplikasi bank/e-wallet.
3. Klik **Bayar** (atau **Batalkan / Gagal** untuk menguji pembayaran gagal), lalu kembali ke panel VocaMate. Status Premium aktif dalam beberapa detik.

Tagihan simulasi disimpan di memori server, jadi hilang bila server dijalankan ulang; buat transaksi baru bila itu terjadi.

## Memakai Midtrans (sandbox)

1. Buka https://dashboard.sandbox.midtrans.com, masuk ke **Settings → Access Keys**, salin **Server Key** (diawali `SB-Mid-server-`).
2. Di `Server/.env` isi `MIDTRANS_SERVER_KEY=` dengan Server Key itu dan `MIDTRANS_PRODUCTION=false`, lalu jalankan ulang server. Terminal menampilkan `Payment Gateway: Midtrans (sandbox)`.
3. Di menu **Upgrade**, pilih metode lalu klik **Upgrade ke Premium**. Bayar lewat simulator Midtrans:
   - **QRIS**: klik **Salin link QR**, klik **Buka Simulator QRIS Midtrans**, tempel link di kolom QR, lalu bayar.
   - **E-wallet (GoPay)**: klik **Buka Simulator GoPay Midtrans**, lalu bayar.
   - **Virtual Account (BCA)**: klik **Salin nomor VA**, klik **Buka Simulator VA BCA Midtrans**, tempel nomor VA, lalu bayar.
4. Kembali ke panel VocaMate. Server menanyakan status ke Midtrans setiap beberapa detik, jadi Premium aktif tanpa perlu mengatur Notification URL (Midtrans tidak bisa mengirim notifikasi ke `localhost`).

Metode QRIS, GoPay, dan VA BCA harus aktif di dashboard Midtrans (**Settings → Payment**); di sandbox biasanya sudah aktif. Untuk transaksi sungguhan, pakai Server Key production dan `MIDTRANS_PRODUCTION=true`.

## Mengatasi masalah

| Gejala | Penyebab dan solusi |
|---|---|
| "Tidak dapat terhubung ke server VocaMate" | Server belum dijalankan atau terminalnya tertutup. Jalankan `npm start`. |
| "Terjadi kesalahan (HTTP 404)" | Server yang berjalan masih kode lama. Matikan lalu jalankan ulang. |
| `EADDRINUSE` saat `npm start` | Port 3000 masih dipakai server lain. Tutup terminal lain yang menjalankan server, atau jalankan `npx kill-port 3000`. |
| "Layanan AI belum dikonfigurasi" | `GEMINI_API_KEY` di `.env` kosong, atau server belum dijalankan ulang setelah mengisinya. |
| "API key layanan AI ditolak" | Key tidak valid atau project Google-nya diblokir. Buat key baru dengan akun Gmail pribadi. |
| "Batas pemakaian layanan AI tercapai" | Batas gratis Gemini per menit. Tunggu satu menit. |
| "Kuota harian layanan AI sudah habis" | Kuota gratis harian model itu habis (dihitung per model dan per project). Isi `AI_MODEL=` di `.env` dengan model lain, misalnya `gemini-2.5-flash-lite` atau `gemini-3.1-flash-lite`, lalu jalankan ulang server. Atau buat API key di project Google lain. |
| Muncul "Kuota harian suara ekspresif habis" atau "Batas pemakaian suara ekspresif tercapai", AI bicara dengan suara peramban | Kuota gratis Gemini TTS habis: Free Tier hanya 10 permintaan per hari per model (server otomatis bergilir ke 3 model, jadi sekitar 30 jawaban per hari untuk semua pengguna) dan ada batas per menit. Percakapan tetap jalan dengan suara peramban. Untuk pemakaian lebih banyak, aktifkan billing di Google AI Studio (sekitar Rp220 per menit suara). Daftar model bisa diubah lewat `TTS_MODEL` di `Server/.env`. |
| Suara Laki-laki terdengar seperti suara perempuan bernada rendah | Suara laki-laki Bahasa Indonesia (Microsoft Andika) belum terpasang. Di Windows buka Settings → Time & language → Language & region, tambahkan Bahasa Indonesia beserta fitur *Text-to-speech*, lalu restart Chrome. Di Microsoft Edge, suara "Microsoft Ardi Online (Natural)" langsung bisa dipakai. |
| `ER_NO_SUCH_TABLE` untuk `transaksi`, `langganan`, `memori`, atau `kustomisasi_kepribadian`, atau `Unknown column 'id_kustomisasi'` | Database dibuat dari versi lama. Jalankan `Database/Migrasi_Premium_Memori.sql`. |
| Memori tidak bertambah setelah sesi | Memori hanya dicatat untuk Premium dengan sakelar memori aktif, dan butuh beberapa detik setelah sesi diakhiri. Periksa juga kuota layanan AI. |
| "Layar tidak dapat dibaca" | Tab aktif adalah halaman internal Chrome (`chrome://...`). Pindah ke tab website biasa. |
| `ER_ACCESS_DENIED_ERROR` di terminal | `DB_USER` atau `DB_PASSWORD` di `.env` salah. |
| `ER_BAD_DB_ERROR` di terminal | Database `vocamate` belum dibuat; jalankan file SQL. |
| `ECONNREFUSED` di terminal | MySQL belum menyala. |

Untuk error lain di panel: klik kanan di dalam panel, pilih **Inspect**, lalu lihat tab **Console**.
