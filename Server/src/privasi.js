// Halaman Kebijakan Privasi VocaMate (dibutuhkan Chrome Web Store). Dilayani di GET /privacy.
// Isi harus selaras dengan data yang benar-benar dikumpulkan ekstensi dan server.
const DIPERBARUI = '6 Desember 2026';
const DIPERBARUI_EN = 'December 6, 2026';

const kontak = process.env.KONTAK_EMAIL
  ? `<a href="mailto:${process.env.KONTAK_EMAIL}">${process.env.KONTAK_EMAIL}</a>`
  : null;
const kontakId = kontak || 'alamat email pengembang yang tercantum di halaman VocaMate di Chrome Web Store';
const kontakEn = kontak || 'the developer email address listed on the VocaMate page in the Chrome Web Store';

const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kebijakan Privasi VocaMate</title>
<style>
  :root { --bg:#f1f6f9; --kartu:#fff; --teks:#1b365d; --isi:#3c4f66; --redup:#5f7186; --garis:#d6e2eb; --utama:#00599c; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1b2b; --kartu:#16263a; --teks:#e6eef6; --isi:#c3d0dd; --redup:#93a4b6; --garis:#28405a; --utama:#6cb8ea; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--isi); font:16px/1.65 "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; }
  main { max-width:760px; margin:32px auto; padding:32px 28px; background:var(--kartu); border:1px solid var(--garis); border-radius:14px; }
  h1 { color:var(--teks); font-size:28px; margin:0 0 4px; }
  h2 { color:var(--teks); font-size:19px; margin:28px 0 8px; }
  .meta { color:var(--redup); font-size:14px; margin:0 0 20px; }
  nav { font-size:14px; margin-bottom:8px; }
  a { color:var(--utama); }
  ul { padding-left:22px; }
  li { margin:4px 0; }
  hr { border:0; border-top:1px solid var(--garis); margin:40px 0 8px; }
  @media (max-width:600px) { main { margin:0; border-radius:0; border-left:0; border-right:0; padding:24px 16px; } }
</style>
</head>
<body>
<main>
<nav><a href="#id">Bahasa Indonesia</a> · <a href="#en">English</a></nav>

<section id="id">
<h1>Kebijakan Privasi VocaMate</h1>
<p class="meta">Terakhir diperbarui: ${DIPERBARUI}</p>

<p>VocaMate adalah ekstensi Chrome untuk bercakap-cakap dengan asisten AI menggunakan suara. Halaman ini menjelaskan data apa yang kami kumpulkan, untuk apa data itu dipakai, dan bagaimana Anda dapat menghapusnya.</p>

<h2>1. Data yang kami kumpulkan</h2>
<ul>
  <li><strong>Data akun:</strong> nama, alamat email, dan kata sandi. Kata sandi disimpan dalam bentuk hash (bcrypt), tidak pernah dalam bentuk asli.</li>
  <li><strong>Isi percakapan:</strong> teks ucapan Anda (hasil pengenalan suara) dan jawaban AI, disimpan sebagai riwayat percakapan beserta waktu dan durasinya.</li>
  <li><strong>Tangkapan layar:</strong> hanya ketika Anda sendiri meminta fitur "Baca Layar", ekstensi mengambil satu gambar dari tab yang sedang aktif. Jika Anda menyalakan sakelar "Pantau Layar" (Premium), satu gambar tab aktif diambil setiap kali Anda berbicara, sampai sakelar dimatikan atau sesi berakhir. Gambar itu dikirim untuk diproses AI dan <strong>tidak disimpan</strong> di server kami.</li>
  <li><strong>Pengaturan dan memori:</strong> persona, suara pilihan, kustomisasi kepribadian AI, serta catatan memori bila Anda mengaktifkan fitur memori.</li>
  <li><strong>Data langganan:</strong> paket, kuota pemakaian, dan riwayat transaksi (kode pesanan, metode, jumlah, status). Kami <strong>tidak</strong> menyimpan nomor kartu atau rekening; pembayaran diproses oleh penyedia pembayaran (Midtrans).</li>
  <li><strong>Penyimpanan lokal:</strong> token login dan preferensi disimpan di <code>chrome.storage.local</code> pada perangkat Anda.</li>
</ul>
<p>VocaMate <strong>tidak</strong> merekam rekaman audio ke server, tidak melacak riwayat penjelajahan, dan tidak membaca isi halaman web selain lewat fitur "Baca Layar" atau "Pantau Layar" yang Anda aktifkan sendiri.</p>

<h2>2. Izin ekstensi dan alasannya</h2>
<ul>
  <li><strong>Mikrofon:</strong> untuk mendengar ucapan Anda. Pengenalan suara dilakukan oleh layanan pengenalan suara bawaan Chrome; yang dikirim ke server kami hanya teksnya.</li>
  <li><strong>Akses ke situs (&lt;all_urls&gt;) dan tab aktif:</strong> hanya untuk mengambil tangkapan layar tab aktif saat Anda memakai "Baca Layar" atau "Pantau Layar".</li>
  <li><strong>sidePanel dan storage:</strong> untuk menampilkan panel samping dan menyimpan sesi login di perangkat.</li>
</ul>

<h2>3. Cara kami menggunakan data</h2>
<ul>
  <li>Menjalankan percakapan dan menghasilkan jawaban AI.</li>
  <li>Menampilkan riwayat percakapan dan memori kepada Anda.</li>
  <li>Menghitung kuota dan mengelola langganan Premium.</li>
  <li>Menjaga keamanan akun (misalnya membatasi percobaan login yang gagal).</li>
</ul>
<p>Kami tidak menjual data Anda, tidak memakainya untuk iklan, dan tidak memakainya untuk menilai kelayakan kredit.</p>

<h2>4. Pihak ketiga</h2>
<ul>
  <li><strong>Google Gemini API:</strong> teks percakapan dan tangkapan layar (bila diminta) dikirim untuk menghasilkan jawaban dan suara AI.</li>
  <li><strong>Vercel</strong> (hosting server) dan <strong>TiDB Cloud</strong> (basis data): tempat server dan data disimpan.</li>
  <li><strong>Midtrans:</strong> memproses pembayaran langganan Premium.</li>
</ul>
<p>Semua koneksi antara ekstensi dan server memakai HTTPS.</p>

<h2>5. Penyimpanan dan penghapusan data</h2>
<ul>
  <li>Anda dapat menghapus riwayat percakapan dan memori kapan saja dari dalam ekstensi.</li>
  <li>Menghapus akun akan menghapus data akun, percakapan, memori, dan pengaturan Anda. Catatan transaksi dipertahankan tanpa identitas Anda untuk keperluan pembukuan.</li>
  <li>Keluar (logout) menghapus token login dari perangkat Anda.</li>
</ul>

<h2>6. Anak-anak</h2>
<p>VocaMate tidak ditujukan untuk anak di bawah 13 tahun, dan kami tidak dengan sengaja mengumpulkan data mereka.</p>

<h2>7. Perubahan kebijakan</h2>
<p>Jika kebijakan ini berubah, tanggal "Terakhir diperbarui" di atas akan ikut diperbarui.</p>

<h2>8. Kontak</h2>
<p>Pertanyaan tentang privasi dapat dikirim ke ${kontakId}.</p>
</section>

<hr>

<section id="en" lang="en">
<h1>VocaMate Privacy Policy</h1>
<p class="meta">Last updated: ${DIPERBARUI_EN}</p>

<p>VocaMate is a Chrome extension for talking with an AI assistant by voice. This page explains what data we collect, why, and how you can delete it.</p>

<h2>1. Data we collect</h2>
<ul>
  <li><strong>Account data:</strong> name, email address, and password. Passwords are stored only as a bcrypt hash.</li>
  <li><strong>Conversation content:</strong> the text of what you say (speech recognition output) and the AI's replies, stored as conversation history with timestamps and duration.</li>
  <li><strong>Screenshots:</strong> only when you use "Read Screen" (Baca Layar), the extension captures one image of the active tab. If you turn on the "Screen Watch" (Pantau Layar) switch (Premium), one image of the active tab is captured each time you speak, until you turn it off or the session ends. Images are sent to the AI for processing and are <strong>not stored</strong> on our servers.</li>
  <li><strong>Settings and memory:</strong> chosen persona, voice, AI personality customization, and memory notes if you turn memory on.</li>
  <li><strong>Subscription data:</strong> plan, usage quota, and transaction records (order code, method, amount, status). We do <strong>not</strong> store card or bank account numbers; payments are handled by Midtrans.</li>
  <li><strong>Local storage:</strong> your login token and preferences are kept in <code>chrome.storage.local</code> on your device.</li>
</ul>
<p>VocaMate does <strong>not</strong> upload audio recordings, track browsing history, or read web page content except through "Read Screen" or "Screen Watch" when you turn them on.</p>

<h2>2. Permissions and why we need them</h2>
<ul>
  <li><strong>Microphone:</strong> to hear you. Speech recognition is performed by Chrome's built-in speech service; only the resulting text is sent to our server.</li>
  <li><strong>Site access (&lt;all_urls&gt;) and active tab:</strong> only to capture a screenshot of the active tab when you use "Read Screen" or "Screen Watch".</li>
  <li><strong>sidePanel and storage:</strong> to show the side panel and keep you signed in on your device.</li>
</ul>

<h2>3. How we use data</h2>
<ul>
  <li>To run conversations and generate AI replies.</li>
  <li>To show you your conversation history and memory.</li>
  <li>To track quota and manage Premium subscriptions.</li>
  <li>To keep accounts secure (for example, limiting failed login attempts).</li>
</ul>
<p>We do not sell your data, use it for advertising, or use it to determine creditworthiness.</p>

<h2>4. Third parties</h2>
<ul>
  <li><strong>Google Gemini API:</strong> conversation text and screenshots (when requested) are sent to generate AI replies and voice.</li>
  <li><strong>Vercel</strong> (server hosting) and <strong>TiDB Cloud</strong> (database): where the server runs and data is stored.</li>
  <li><strong>Midtrans:</strong> processes Premium subscription payments.</li>
</ul>
<p>All traffic between the extension and our server uses HTTPS.</p>

<h2>5. Retention and deletion</h2>
<ul>
  <li>You can delete conversation history and memory at any time inside the extension.</li>
  <li>Deleting your account removes your account data, conversations, memory, and settings. Transaction records are kept without your identity for bookkeeping.</li>
  <li>Logging out removes the login token from your device.</li>
</ul>

<h2>6. Children</h2>
<p>VocaMate is not intended for children under 13, and we do not knowingly collect their data.</p>

<h2>7. Changes</h2>
<p>If this policy changes, the "Last updated" date above will change too.</p>

<h2>8. Contact</h2>
<p>Privacy questions can be sent to ${kontakEn}.</p>
</section>
</main>
</body>
</html>`;

module.exports = (req, res) => res.type('html').send(html);
module.exports.html = html; // juga disalin ke Extension/privasi.html
