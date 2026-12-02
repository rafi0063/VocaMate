// Adapter Payment Gateway (UC-09): satu-satunya modul yang tahu penyedia pembayaran.
//
// Dua penyedia, dipilih otomatis:
//  * Midtrans (Core API) bila MIDTRANS_SERVER_KEY diisi di .env. Sandbox secara bawaan; set
//    MIDTRANS_PRODUCTION=true untuk transaksi sungguhan.
//  * Gateway SIMULASI bila kosong: tagihan disimpan di memori, halaman /simulasi/bayar/:kode berperan sebagai
//    aplikasi bank/e-wallet, dan hasilnya dikirim sebagai notifikasi bertanda tangan HMAC ke /webhook/pembayaran.
//
// Antarmuka yang dipakai index.js (semua async kecuali router):
//  buatTagihan({ kode, jumlah, metode, batas }) -> { referensi, instruksi }
//  cekStatus(kode)       -> { status, referensi, jumlah } dari gateway (tepercaya), atau null bila tidak dikenal
//  dariNotifikasi(body)  -> kode pesanan bila notifikasi asli, null bila tidak valid
//  batalkan(kode)        -> membatalkan tagihan yang belum dibayar (best effort)
//  status: 'menunggu' | 'berhasil' | 'gagal' | 'kedaluwarsa'
const crypto = require('crypto');
const express = require('express');

const MIDTRANS_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const PRODUKSI = process.env.MIDTRANS_PRODUCTION === 'true';
const nama = MIDTRANS_KEY ? 'midtrans' : 'simulasi';

// =====================================================================
// Midtrans Core API
// =====================================================================
const MT_API = PRODUKSI ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
const MT_SIMULATOR = 'https://simulator.sandbox.midtrans.com';

// pesanPengguna: penjelasan singkat yang aman ditampilkan di ekstensi (tanpa detail teknis/kunci)
class GalatGateway extends Error {
  constructor(pesan, pesanPengguna) {
    super(pesan);
    this.pesanPengguna = pesanPengguna || 'Payment Gateway sedang bermasalah. Coba lagi beberapa saat atau pilih metode lain.';
  }
}

async function mt(method, path, body) {
  let res;
  try {
    res = await fetch(MT_API + path, {
      method,
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + Buffer.from(MIDTRANS_KEY + ':').toString('base64'),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new GalatGateway(`Midtrans tidak terjangkau: ${e.message}`,
      'Tidak dapat terhubung ke Midtrans. Periksa koneksi internet server lalu coba lagi.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || data.status_code === '401')
    throw new GalatGateway('Server key Midtrans ditolak. Periksa MIDTRANS_SERVER_KEY (sandbox dan production berbeda).',
      'Konfigurasi Midtrans di server salah (Server Key ditolak). Hubungi pengelola VocaMate.');
  // key dikenali, tetapi akun merchant belum diizinkan membuat transaksi (mis. akun belum aktif penuh)
  if (res.status === 403)
    throw new GalatGateway(`Midtrans menolak permintaan (HTTP 403 ${data.error || ''}). Server Key dikenali, tetapi akun merchant`
      + ' belum diizinkan membuat transaksi. Periksa aktivasi akun di dashboard Midtrans atau hubungi support Midtrans.',
      'Akun Midtrans VocaMate belum diizinkan membuat transaksi. Hubungi pengelola VocaMate.');
  return data;
}

// transaction_status Midtrans -> status VocaMate
function statusMidtrans(d) {
  const s = d.transaction_status;
  if (s === 'settlement') return 'berhasil';
  if (s === 'capture') return d.fraud_status === 'accept' ? 'berhasil' : 'menunggu';
  if (s === 'pending' || s === 'authorize') return 'menunggu';
  if (s === 'expire') return 'kedaluwarsa';
  return 'gagal'; // deny, cancel, failure, refund
}

const aksi = (d, n) => (d.actions || []).find((a) => a.name === n)?.url;

async function mtBuatTagihan({ kode, jumlah, metode, batas }) {
  const menit = Math.max(1, Math.round((batas - Date.now()) / 60000));
  const dasar = {
    transaction_details: { order_id: kode, gross_amount: Math.round(jumlah) },
    item_details: [{ id: 'premium', name: 'VocaMate Premium', price: Math.round(jumlah), quantity: 1 }],
    custom_expiry: { expiry_duration: menit, unit: 'minute' },
  };
  const permintaan = {
    qris: { ...dasar, payment_type: 'qris', qris: { acquirer: 'gopay' } },
    ewallet: { ...dasar, payment_type: 'gopay', gopay: { enable_callback: false } },
    va: { ...dasar, payment_type: 'bank_transfer', bank_transfer: { bank: 'bca' } },
  }[metode];

  const d = await mt('POST', '/v2/charge', permintaan);
  if (!String(d.status_code || '').startsWith('2'))
    throw new GalatGateway(`Midtrans menolak tagihan (${d.status_code}): ${(d.validation_messages || [d.status_message]).join('; ')}`);

  const sandbox = !PRODUKSI;
  let instruksi;
  if (metode === 'qris') {
    const gambar = aksi(d, 'generate-qr-code');
    instruksi = {
      judul: 'Pindai kode QRIS',
      gambar_qr: gambar,
      // sandbox: QR tidak bisa dibayar dengan aplikasi sungguhan; tempel link gambar QR di simulator Midtrans
      ...(sandbox ? { url: `${MT_SIMULATOR}/v2/qris/index`, tombol: 'Buka Simulator QRIS Midtrans', salin: gambar } : {}),
    };
  } else if (metode === 'ewallet') {
    instruksi = {
      judul: 'Bayar dengan GoPay',
      gambar_qr: aksi(d, 'generate-qr-code'),
      url: aksi(d, 'deeplink-redirect'),
      tombol: sandbox ? 'Buka Simulator GoPay Midtrans' : 'Buka GoPay',
    };
  } else {
    const va = d.va_numbers?.[0] || {};
    instruksi = {
      judul: 'Transfer ke Virtual Account',
      bank: (va.bank || 'bca').toUpperCase(),
      nomor_va: va.va_number,
      ...(sandbox ? { url: `${MT_SIMULATOR}/bca/va/index`, tombol: 'Buka Simulator VA BCA Midtrans', salin: va.va_number } : {}),
    };
  }
  return { referensi: d.transaction_id, instruksi };
}

async function mtCekStatus(kode) {
  const d = await mt('GET', `/v2/${encodeURIComponent(kode)}/status`);
  if (d.status_code === '404' || !d.transaction_status) return null;
  return {
    status: statusMidtrans(d),
    referensi: d.transaction_id,
    jumlah: Number(d.gross_amount),
    // transaction_time Midtrans memakai WIB (GMT+7)
    waktu: d.transaction_time ? new Date(d.transaction_time.replace(' ', 'T') + '+07:00') : null,
  };
}

// ---------- mode tautan (Payment Link) ----------
// Dipakai bila MIDTRANS_PAYMENT_LINK diisi: untuk akun yang belum diizinkan membuat transaksi lewat API
// (HTTP 403), tetapi bisa membuat Payment Link di dashboard dan mengecek status lewat API.
// Pengguna membayar di halaman Payment Link (tab baru), lalu menempel Order ID dari halaman itu;
// server memverifikasinya ke Midtrans lewat cekPembayaran().
const TAUTAN = (process.env.MIDTRANS_PAYMENT_LINK || '').trim();

function tautanBuatTagihan() {
  return {
    referensi: null,
    instruksi: {
      judul: 'Bayar di halaman Midtrans',
      url: TAUTAN,
      tombol: 'Buka Halaman Pembayaran Midtrans',
      perlu_order_id: true,
    },
  };
}

// Notifikasi HTTP Midtrans: signature_key = SHA512(order_id + status_code + gross_amount + server key).
// Statusnya tidak langsung dipercaya; index.js tetap menanyakan status ke API Midtrans.
function mtDariNotifikasi(n) {
  if (!n || typeof n.signature_key !== 'string' || typeof n.order_id !== 'string') return null;
  const harus = crypto.createHash('sha512')
    .update(`${n.order_id}${n.status_code}${n.gross_amount}${MIDTRANS_KEY}`).digest('hex');
  const a = Buffer.from(harus);
  const b = Buffer.from(n.signature_key);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? n.order_id : null;
}

// Best effort: sebagian akun sandbox tidak diizinkan membatalkan (HTTP 403); tagihan tetap kedaluwarsa sendiri
// setelah batas waktu bayar, dan status di VocaMate sudah dicatat gagal oleh pemanggil.
async function mtBatalkan(kode) {
  try {
    await mt('POST', `/v2/${encodeURIComponent(kode)}/cancel`);
  } catch (e) {
    if (!(e instanceof GalatGateway)) throw e;
    console.log(`[pembayaran] tagihan ${kode} tidak dibatalkan di Midtrans; akan kedaluwarsa sendiri.`);
  }
}

// =====================================================================
// Gateway simulasi (tanpa uang sungguhan)
// =====================================================================
const RAHASIA = process.env.GATEWAY_SECRET || 'rahasia-simulasi-vocamate';
const BASIS = () =>
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : `http://localhost:${process.env.PORT || 3000}`;
const tagihan = new Map(); // kode_pesanan -> { jumlah, metode, status, referensi, batas }

const tandaTangan = (kode, status, jumlah) =>
  crypto.createHmac('sha256', RAHASIA).update(`${kode}|${status}|${Number(jumlah).toFixed(2)}`).digest('hex');

function simDariNotifikasi({ kode_pesanan, status, jumlah, signature } = {}) {
  if (typeof signature !== 'string') return null;
  const harus = Buffer.from(tandaTangan(kode_pesanan, status, jumlah));
  const dapat = Buffer.from(signature);
  return harus.length === dapat.length && crypto.timingSafeEqual(harus, dapat) ? kode_pesanan : null;
}

function simBuatTagihan({ kode, jumlah, metode, batas }) {
  const referensi = 'SIM-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  tagihan.set(kode, { jumlah, metode, status: 'menunggu', referensi, batas });
  const url = `${BASIS()}/simulasi/bayar/${encodeURIComponent(kode)}`;
  const instruksi = {
    qris: { judul: 'Pindai kode QRIS', kode_qris: `00020101021226${referensi}5303360540${Math.round(jumlah)}6304`, url },
    ewallet: { judul: 'Lanjutkan di aplikasi e-wallet', url },
    va: { judul: 'Transfer ke Virtual Account', bank: 'Bank Simulasi', nomor_va: '8808' + String(Date.now()).slice(-10), url },
  }[metode];
  instruksi.tombol = `${instruksi.judul} (simulasi)`;
  return { referensi, instruksi };
}

function simCekStatus(kode) {
  const t = tagihan.get(kode);
  if (!t) return null;
  if (t.status === 'menunggu' && t.batas <= new Date()) t.status = 'kedaluwarsa';
  return { status: t.status, referensi: t.referensi, jumlah: t.jumlah };
}

function simBatalkan(kode) {
  const t = tagihan.get(kode);
  if (t && t.status === 'menunggu') t.status = 'gagal';
}

// ---------- halaman simulasi pembayaran (pengganti aplikasi bank/e-wallet) ----------
const router = express.Router();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const halaman = (isi) => `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Simulasi Pembayaran</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#1d1d2b}
.kartu{border:1px solid #e2e2ec;border-radius:10px;padding:20px}button{font:inherit;font-weight:600;padding:10px 14px;
border-radius:8px;border:1px solid #e2e2ec;cursor:pointer;margin-right:8px}.ok{background:#5b4bdb;color:#fff;border-color:#5b4bdb}
.redup{color:#6b6b80;font-size:13px}</style></head><body><div class="kartu">${isi}</div></body></html>`;

router.get('/bayar/:kode', (req, res) => {
  const kode = req.params.kode;
  const t = simCekStatus(kode);
  if (!t) return res.status(404).send(halaman('<h2>Tagihan tidak ditemukan</h2><p class="redup">Tagihan simulasi hilang bila server dijalankan ulang. Buat transaksi baru dari ekstensi.</p>'));
  const info = tagihan.get(kode);
  if (t.status !== 'menunggu') return res.send(halaman(`<h2>Status: ${esc(t.status)}</h2><p>Tagihan ini sudah diproses. Kembali ke panel VocaMate.</p>`));
  res.send(halaman(`<h2>Simulasi Pembayaran</h2>
    <p>Kode pesanan: <b>${esc(kode)}</b><br>Metode: <b>${esc(info.metode.toUpperCase())}</b><br>
    Jumlah: <b>Rp${Number(info.jumlah).toLocaleString('id-ID')}</b><br>
    Batas waktu: ${esc(info.batas.toLocaleString('id-ID'))}</p>
    <form method="post"><button class="ok" name="hasil" value="berhasil">Bayar</button>
    <button name="hasil" value="gagal">Batalkan / Gagal</button></form>
    <p class="redup">Halaman ini menggantikan aplikasi bank/e-wallet. Tidak ada uang sungguhan yang dipindahkan.</p>`));
});

router.post('/bayar/:kode', express.urlencoded({ extended: false }), async (req, res) => {
  const kode = req.params.kode;
  const t = tagihan.get(kode);
  if (!t || simCekStatus(kode).status !== 'menunggu') return res.redirect(303, req.originalUrl);
  t.status = req.body.hasil === 'berhasil' ? 'berhasil' : 'gagal';
  // gateway mengirim notifikasi ke server; bila gagal terkirim, server tetap tahu lewat cekStatus berkala
  try {
    await fetch(`${BASIS()}/webhook/pembayaran`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kode_pesanan: kode, status: t.status, jumlah: t.jumlah, referensi: t.referensi, signature: tandaTangan(kode, t.status, t.jumlah) }),
    });
  } catch (e) {
    console.error('Simulasi gateway: notifikasi gagal dikirim:', e.message);
  }
  res.send(halaman(t.status === 'berhasil'
    ? '<h2>Pembayaran berhasil</h2><p>Kembali ke panel VocaMate; status Premium akan aktif otomatis.</p>'
    : '<h2>Pembayaran dibatalkan</h2><p>Kembali ke panel VocaMate untuk mencoba metode lain.</p>'));
});

// =====================================================================
const pakaiMidtrans = nama === 'midtrans';
const pakaiTautan = pakaiMidtrans && Boolean(TAUTAN);
module.exports = {
  nama,
  produksi: pakaiMidtrans && PRODUKSI,
  // true = pembayaran dikonfirmasi pengguna dengan Order ID Midtrans (mode tautan)
  konfirmasiManual: pakaiTautan,
  GalatGateway,
  buatTagihan: async (a) => (pakaiTautan ? tautanBuatTagihan() : pakaiMidtrans ? mtBuatTagihan(a) : simBuatTagihan(a)),
  // mode tautan: kode pesanan VocaMate tidak dikenal Midtrans, jadi tidak ada yang bisa dipantau otomatis
  cekStatus: async (kode) => (pakaiTautan ? null : pakaiMidtrans ? mtCekStatus(kode) : simCekStatus(kode)),
  // status sebuah Order ID Midtrans (mode tautan); null bila tidak ditemukan
  cekPembayaran: async (orderId) => (pakaiTautan ? mtCekStatus(orderId) : null),
  dariNotifikasi: (n) => (pakaiMidtrans ? mtDariNotifikasi(n) : simDariNotifikasi(n)),
  batalkan: async (kode) => (pakaiTautan ? undefined : pakaiMidtrans ? mtBatalkan(kode) : simBatalkan(kode)),
  router: pakaiMidtrans ? express.Router() : router, // halaman simulasi hanya aktif tanpa Midtrans
};
