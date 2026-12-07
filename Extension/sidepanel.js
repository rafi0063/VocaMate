const API = 'https://voca-mate-sigma.vercel.app';
const AMBANG_PERINGATAN = 300; // detik; peringatan kuota hampir habis (FR-13)
const JEDA_ULANG = [1000, 2000, 4000]; // sambung ulang bertahap (SDD 3.2.2)
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

const $ = (id) => document.getElementById(id);

// ================= utilitas =================

// Membuat elemen DOM; teks selalu lewat textContent agar aman dari HTML.
function el(tag, attrs = {}, ...anak) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const a of anak) if (a != null) e.append(a);
  return e;
}

// Ikon dari sprite SVG di sidepanel.html
function ikon(nama) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', `#i-${nama}`);
  s.append(u);
  return s;
}

const dua = (n) => String(n).padStart(2, '0');
const fmtDurasi = (d) => `${dua(Math.floor(d / 60))}:${dua(d % 60)}`;
const fmtTanggal = (t) =>
  new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtJam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const fmtRupiah = (n) => (Number(n) === 0 ? 'Gratis' : 'Rp' + Number(n).toLocaleString('id-ID'));
const fmtLama = (d) => (d < 60 ? `${d} dtk` : `${Math.round(d / 60)} mnt`);

// selisih hari kalender antara t dan hari ini (0 = hari ini, 1 = besok, -1 = kemarin)
function selisihHari(t) {
  const a = new Date(t);
  const b = new Date();
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((a - b) / 86400000);
}

// "Besok pukul 00.00", "Hari ini pukul 21.00", atau "20 Nov pukul 00.00"
function fmtReset(t, pemisah = ' pukul ') {
  const h = selisihHari(t);
  const hari = h === 0 ? 'Hari ini' : h === 1 ? 'Besok'
    : new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  return `${hari}${pemisah}${fmtJam(t)}`;
}

const inisial = (nama = '') =>
  nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0] || '').join('').toUpperCase() || '?';

// warna avatar persona sesuai rancangan: Teman jingga, Pacar Virtual merah muda, Mentor hijau
function warnaPersona(nama = '') {
  const n = nama.toLowerCase();
  if (n.startsWith('teman')) return 'teman';
  if (n.startsWith('pacar')) return 'pacar';
  if (n.startsWith('mentor')) return 'mentor';
  return '';
}

function avatarPersona(nama, ukuran = '') {
  return el('span', { class: `avatar-persona ${ukuran}`, 'data-warna': warnaPersona(nama) }, inisial(nama).slice(0, 1));
}

const sisaBaca = (batas, pakai) => (batas === null ? null : Math.max(0, batas - pakai));

let timerNotif = null;
function notif(teks, jenis = 'info', lama = 6000) {
  const n = $('notif');
  n.textContent = teks;
  n.className = `notif ${jenis}`;
  clearTimeout(timerNotif);
  if (lama) timerNotif = setTimeout(() => n.classList.add('hidden'), lama);
}

// ================= penyimpanan lokal (chrome.storage.local, SDD 3.4.16) =================

const simpanLokal = (obj) => chrome.storage.local.set(obj);
const bacaLokal = async (k) => (await chrome.storage.local.get(k))[k];
const hapusLokal = (k) => chrome.storage.local.remove(k);

// ================= API server =================

let token = null;

class GalatApi extends Error {
  constructor(status, data) {
    super(data.pesan || `Terjadi kesalahan (HTTP ${status}). Coba jalankan ulang server.`);
    this.status = status;
    this.data = data;
  }
}

async function api(path, { method = 'GET', body, cekSesi = true } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new GalatApi(0, { pesan: 'Tidak dapat terhubung ke server VocaMate. Pastikan server sudah dijalankan.' });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && cekSesi) {
    await keluarLokal();
    notif(data.pesan || 'Sesi login berakhir. Silakan masuk lagi.', 'galat');
  }
  if (!res.ok) throw new GalatApi(res.status, data);
  return data;
}

// ================= navigasi =================

function tampilView(id) {
  for (const v of ['view-masuk', 'view-daftar', 'app']) $(v).classList.toggle('hidden', v !== id);
  galatForm('galat-masuk', '');
  galatForm('galat-daftar', '');
}

const PEMUAT = {
  'tab-bicara': () => { if (!sesi.id) muatKuota(); },
  'tab-persona': muatPersona,
  'tab-riwayat': muatRiwayat,
  'tab-memori': muatMemori,
  'tab-upgrade': muatPaket,
};

function bukaTab(id) {
  tutupSub();
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('hidden', t.id !== id));
  document.querySelectorAll('.menu-item').forEach((m) => m.classList.toggle('aktif', m.dataset.tab === id));
  PEMUAT[id]?.();
}

// Subhalaman (Akun, detail riwayat, kustomisasi, menunggu pembayaran) menutupi header dan menu.
let subAktif = null;
function bukaSub(id) {
  document.querySelectorAll('.sub').forEach((s) => s.classList.toggle('hidden', s.id !== id));
  $('app').classList.add('mode-sub');
  subAktif = id;
  $(id).querySelector('.gulir')?.scrollTo(0, 0);
}

function tutupSub() {
  if (!subAktif) return;
  $(subAktif).classList.add('hidden');
  $('app').classList.remove('mode-sub');
  subAktif = null;
}

document.querySelectorAll('.menu-item').forEach((m) => m.addEventListener('click', () => bukaTab(m.dataset.tab)));
document.querySelectorAll('[data-ke]').forEach((b) => b.addEventListener('click', () => tampilView(b.dataset.ke)));
document.querySelectorAll('[data-tab-ke]').forEach((b) => b.addEventListener('click', () => bukaTab(b.dataset.tabKe)));
document.querySelectorAll('[data-tutup-sub]').forEach((b) =>
  b.addEventListener('click', () => {
    const dari = subAktif;
    tutupSub();
    if (dari === 'sub-bayar') muatPaket(); // tampilkan banner pembayaran yang belum selesai
    if (dari === 'sub-kustomisasi') personaKustom = null;
  })
);
$('btn-avatar').addEventListener('click', () => {
  bukaSub('sub-akun');
  muatAkun();
});

// ---------- form masuk/daftar ----------

function galatForm(id, pesan) {
  $(id).classList.toggle('hidden', !pesan);
  $(id).querySelector('span').textContent = pesan;
}

document.querySelectorAll('.btn-lihat-sandi').forEach((b) =>
  b.addEventListener('click', () => {
    const input = b.parentElement.querySelector('input');
    const tampil = input.type === 'password';
    input.type = tampil ? 'text' : 'password';
    b.replaceChildren(ikon(tampil ? 'eye-off' : 'eye'));
    b.setAttribute('aria-label', tampil ? 'Sembunyikan password' : 'Tampilkan password');
  })
);

// daftar syarat password dicentang saat diketik
function cekSyaratSandi() {
  const p = $('form-daftar').password.value;
  const syarat = { panjang: p.length >= 8, campur: /[A-Za-z]/.test(p) && /\d/.test(p) };
  for (const li of $('syarat-sandi').children) {
    const ok = syarat[li.dataset.syarat];
    li.classList.toggle('ok', ok);
    li.querySelector('svg').replaceWith(ikon(ok ? 'check' : 'circle'));
  }
}
$('form-daftar').password.addEventListener('input', cekSyaratSandi);

// ================= UC-01 Registrasi =================

$('form-daftar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  f.nama = f.nama.trim();
  f.email = f.email.trim();
  const tolak = (pesan) => galatForm('galat-daftar', pesan);
  if (!f.nama) return tolak('Nama tidak boleh kosong atau hanya spasi.');
  if (!/^\p{L}[\p{L} .'-]*$/u.test(f.nama))
    return tolak('Nama hanya boleh berisi huruf, spasi, titik, apostrof, dan tanda hubung.');
  if (!/^\S+@\S+\.\S+$/.test(f.email)) return tolak('Format email tidak valid.');
  if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password))
    return tolak('Password minimal 8 karakter, mengandung huruf dan angka.');
  try {
    await api('/auth/register', { method: 'POST', body: f });
    e.target.reset();
    cekSyaratSandi();
    tampilView('view-masuk');
    $('form-masuk').email.value = f.email;
    notif('Akun berhasil dibuat. Silakan masuk.', 'sukses');
  } catch (err) {
    tolak(err.message);
  }
});

// ================= UC-02 Login dan Logout =================

$('form-masuk').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (!f.email.trim() || !f.password) return galatForm('galat-masuk', 'Email dan password wajib diisi.');
  try {
    const r = await api('/auth/login', { method: 'POST', body: f, cekSesi: false });
    token = r.token;
    await simpanLokal({ token });
    e.target.reset();
    $('notif').classList.add('hidden');
    masukApp();
  } catch (err) {
    galatForm('galat-masuk', err.message);
    e.target.password.value = '';
  }
});

function masukApp() {
  tampilView('app');
  bukaTab('tab-bicara');
  perbaruiAvatar();
  cekPengingatPremium();
}

async function perbaruiAvatar() {
  try {
    const a = await api('/akun');
    $('btn-avatar').textContent = inisial(a.nama);
  } catch { /* avatar tetap "-" */ }
}

async function keluarLokal() {
  token = null;
  hentikanPantau();
  await hapusLokal(['token', 'tertunda']);
  $('label-paket').classList.add('hidden');
  $('btn-avatar').textContent = '-';
  tutupSub();
  tampilView('view-masuk');
}

$('btn-keluar').addEventListener('click', async () => {
  if (sesi.id) await akhiriSesi('logout');
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* token tetap dihapus dari perangkat */ }
  await keluarLokal();
  notif('Kamu sudah keluar.', 'sukses');
});

// ================= Kuota =================

function renderKuota() {
  $('kuota-sisa').textContent = fmtDurasi(sesi.sisa);
  $('kuota-total').textContent = ` / ${fmtDurasi(sesi.total)}`;
  $('kuota-sisa-sesi').textContent = fmtDurasi(sesi.sisa);
  const persen = sesi.total ? (sesi.sisa / sesi.total) * 100 : 0;
  $('kuota-bar').style.width = persen + '%';
  $('kuota-bar').classList.toggle('rendah', sesi.sisa <= AMBANG_PERINGATAN);
}

function tampilPaket(nama) {
  const premium = nama !== 'Free';
  const label = $('label-paket');
  label.replaceChildren(...(premium ? [ikon('crown')] : []), nama);
  label.classList.toggle('premium', premium);
  label.classList.remove('hidden');
}

// nama suara aktif, dipakai di kartu "Ngobrol dengan" dan chip persona saat sesi
let namaSuaraKini = '';

async function muatKuota() {
  try {
    const [k, p] = await Promise.all([api('/kuota'), api('/personalisasi')]);
    sesi.sisa = k.sisa_kuota_detik;
    sesi.total = k.kuota_total_detik;
    renderKuota();
    tampilPaket(k.paket);
    $('kuota-reset').textContent = k.reset_pada ? `Reset ${fmtReset(k.reset_pada).replace(/^\w/, (c) => c.toLowerCase())}` : '';
    const sisa = sisaBaca(k.batas_baca_layar, k.pemakaian_baca_layar);
    $('kuota-baca').textContent = sisa === null ? 'Pantau layar tanpa batas' : `Pantau layar: ${sisa} dari ${k.batas_baca_layar} tersisa`;

    const persona = p.persona.find((x) => x.id_persona === p.id_persona_aktif);
    const kk = p.premium && p.kustomisasi.find((x) => x.id_persona_dasar === p.id_persona_aktif && x.status === 'aktif');
    namaSuaraKini = p.suara.find((s) => s.id_suara === p.id_suara_aktif)?.nama_suara || '';
    const nama = (persona?.nama_persona || '-') + (kk?.nama_panggilan ? ` (${kk.nama_panggilan})` : '');
    $('persona-kini-nama').textContent = namaSuaraKini ? `${nama} · ${namaSuaraKini}` : nama;
    $('avatar-persona-kini').dataset.warna = warnaPersona(persona?.nama_persona);
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

// ================= UC-06 Melakukan Percakapan Suara =================

const sesi = {
  id: null,
  dijeda: false,
  dibisukan: false,
  gangguan: false,
  durasi: 0,          // durasi aktif (tanpa jeda dan gangguan), dasar pengurangan kuota
  sisa: 0,
  total: 0,
  sudahPeringatan: false,
  sela: false,        // jawaban AI terakhir disela pengguna
  kodeSuara: 'id-ID',
  kodeSuaraCadangan: null, // suara peramban bila suara ekspresif (server) gagal
  peringatanSuara: false,  // peringatan suara cadangan sudah ditampilkan di sesi ini
  baca: { batas: null, pakai: 0 },
  pantau: false,            // Pantau Layar: tangkapan layar ikut terkirim di setiap ucapan (Premium)
  peringatanPantau: false,  // pemberitahuan "halaman tidak bisa dipantau" sudah tampil di sesi ini
  antrian: Promise.resolve(),
  timer: null,
};
let pengenal = null;
let statusSekarang = 'idle';

const LABEL_STATUS = {
  idle: 'Siap',
  mendengarkan: 'Mendengarkan...',
  berpikir: 'Berpikir...',
  berbicara: 'Berbicara...',
  dijeda: 'Dijeda',
  dibisukan: 'Mikrofon dibisukan',
  gangguan: 'Koneksi terganggu, menyambung ulang...',
};

function setStatus(s) {
  statusSekarang = s;
  $('status-sesi').dataset.status = s;
  $('status-teks').textContent = LABEL_STATUS[s];
}

// status saat AI tidak sedang berpikir/berbicara
const statusDiam = () => (sesi.dijeda ? 'dijeda' : sesi.dibisukan ? 'dibisukan' : 'mendengarkan');

// persona: nama persona untuk avatar gelembung AI
function tambahGelembung(wadah, penutur, teks, disela = false, persona = sesi.persona) {
  const g = el('div', { class: `gelembung ${penutur}` }, teks);
  if (disela) g.append(el('span', { class: 'disela' }, '(disela)'));
  const ai = penutur.startsWith('ai');
  const baris = el('div', { class: `baris-pesan ${ai ? 'ai' : 'pengguna'}` }, ai ? avatarPersona(persona, 'mini') : null, g);
  wadah.append(baris);
  baris.scrollIntoView({ block: 'end', behavior: 'smooth' });
  return g;
}

let gelembungSementara = null;
function tampilSementara(teks) {
  if (!gelembungSementara) gelembungSementara = tambahGelembung($('percakapan'), 'pengguna sementara', '');
  gelembungSementara.textContent = teks;
}
function hapusSementara() {
  gelembungSementara?.parentElement.remove();
  gelembungSementara = null;
}

async function izinMikrofon() {
  try {
    const p = await navigator.permissions.query({ name: 'microphone' });
    return p.state;
  } catch {
    return 'prompt';
  }
}

$('btn-mulai').addEventListener('click', mulaiSesi);
$('btn-orb').addEventListener('click', mulaiSesi);

function setModeBicara(aktif) {
  $('tab-bicara').dataset.mode = aktif ? 'sesi' : 'idle';
  $('kontrol-idle').classList.toggle('hidden', aktif);
  $('kontrol-sesi').classList.toggle('hidden', !aktif);
}

// tombol Jeda/Bisukan menampilkan ikon dan label sesuai keadaan
function renderTombolKontrol() {
  $('btn-jeda').replaceChildren(ikon(sesi.dijeda ? 'play' : 'pause'), el('span', {}, sesi.dijeda ? 'Lanjutkan' : 'Jeda'));
  $('btn-jeda').classList.toggle('aktif', sesi.dijeda);
  $('btn-bisu').replaceChildren(ikon(sesi.dibisukan ? 'mic' : 'mic-off'), el('span', {}, sesi.dibisukan ? 'Bunyikan' : 'Bisukan'));
  $('btn-bisu').classList.toggle('aktif', sesi.dibisukan);
}

async function mulaiSesi() {
  if (!SR) return notif('Peramban ini tidak mendukung pengenalan ucapan. Gunakan Google Chrome versi terbaru.', 'galat');

  // FR-03: izin mikrofon diminta lewat tab terpisah karena side panel tidak bisa menampilkan dialog izin
  if ((await izinMikrofon()) !== 'granted') {
    chrome.tabs.create({ url: chrome.runtime.getURL('izin.html') });
    return notif('Berikan izin mikrofon di tab yang baru dibuka, lalu klik "Mulai Bicara" lagi.', 'peringatan', 10000);
  }

  $('btn-mulai').disabled = true;
  $('btn-orb').disabled = true;
  siapkanAudio(); // harus dalam klik pengguna agar audio streaming boleh diputar
  try {
    const r = await api('/sesi', { method: 'POST' });
    Object.assign(sesi, {
      id: r.id_sesi,
      dijeda: false,
      dibisukan: false,
      gangguan: false,
      durasi: 0,
      sisa: r.sisa_kuota_detik,
      sudahPeringatan: false,
      sela: false,
      aiSelesaiPada: 0,
      kodeSuara: r.kode_suara || 'id-ID',
      kodeSuaraCadangan: r.kode_suara_cadangan || null,
      peringatanSuara: false,
      baca: { batas: r.batas_baca_layar, pakai: r.pemakaian_baca_layar },
      pantau: false,
      peringatanPantau: false,
      antrian: Promise.resolve(),
      persona: r.persona,
    });
    $('percakapan').replaceChildren();
    catatUcapanAI('');
    catatUcapanAI('');
    $('persona-aktif').textContent =
      [r.persona, namaSuaraKini, r.memori ? 'Memori aktif' : ''].filter(Boolean).join(' · ');
    renderTombolKontrol();
    setModeBicara(true);
    $('durasi-sesi').textContent = fmtDurasi(0);
    renderPantau();
    renderKuota();
    setStatus('mendengarkan');
    sesi.timer = setInterval(detik, 1000);
    pengenal = buatPengenal();
    dengarkan();
  } catch (err) {
    if (err.data?.kode === 'kuota_habis') {
      const reset = err.data.reset_pada ? ` Kuota direset pada ${fmtTanggal(err.data.reset_pada)}.` : '';
      notif(`Kuota waktu kamu sudah habis.${reset} Upgrade ke Premium untuk kuota lebih banyak.`, 'peringatan', 10000);
    } else if (err.status !== 401) {
      notif(err.message, 'galat');
    }
  } finally {
    $('btn-mulai').disabled = false;
    $('btn-orb').disabled = false;
  }
}

// Penghitung durasi aktif: tidak berjalan saat dijeda atau saat gangguan (FR-12, FR-24)
function detik() {
  if (!sesi.id || sesi.dijeda || sesi.gangguan) return;
  sesi.durasi++;
  sesi.sisa = Math.max(0, sesi.sisa - 1);
  $('durasi-sesi').textContent = fmtDurasi(sesi.durasi);
  renderKuota();
  if (!sesi.sudahPeringatan && sesi.sisa <= AMBANG_PERINGATAN) {
    sesi.sudahPeringatan = true;
    notif(`Sisa kuota tinggal ${fmtDurasi(sesi.sisa)}.`, 'peringatan');
  }
  if (sesi.sisa <= 0) akhiriSesi('kuota_habis');
}

// ---------- pengenalan ucapan (STT) ----------

// sesi.tahanMic: mikrofon ditahan selama suara peramban (standar) diputar, lihat bicaraPeramban()
const perluMendengar = () => sesi.id && !sesi.dijeda && !sesi.dibisukan && !sesi.tahanMic;

function dengarkan() {
  try { pengenal.start(); } catch { /* sudah berjalan */ }
}

// ---------- penyaring gema: suara AI dari speaker yang tertangkap mikrofon ----------
// Pengenal ucapan sering mentranskrip suara AI dengan sedikit berbeda (mis. "VocaMate" jadi "Voka Mate"),
// jadi pencocokan dilakukan per kata, bukan per kalimat utuh.

const normalkan = (t) => t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const kataDari = (t) => normalkan(t).split(' ').filter(Boolean);

const JEDA_EKOR_GEMA = 2500; // ms setelah AI selesai bicara; sisa gema masih bisa tertangkap

// Kata-kata jawaban AI terbaru (dua jawaban terakhir), dipakai untuk mengenali gema.
let kataAI = new Set();
let kalimatAI = '';
function catatUcapanAI(teks) {
  const lama = kalimatAI;
  kalimatAI = normalkan(teks);
  kataAI = new Set([...kataDari(lama), ...kataDari(teks)]);
}

// Proporsi kata yang terdengar yang juga ada di jawaban AI (0..1).
function kemiripanAI(teks) {
  const kata = kataDari(teks);
  if (!kata.length) return 0;
  return kata.filter((k) => kataAI.has(k)).length / kata.length;
}

// Kata yang terdengar tetapi tidak ada di jawaban AI: tanda pengguna benar-benar bicara.
const kataBaru = (teks) => kataDari(teks).filter((k) => !kataAI.has(k) && k.length > 1);

const aiSedangBicara = () => statusSekarang === 'berbicara';
const baruSelesaiBicara = () => Date.now() - (sesi.aiSelesaiPada || 0) < JEDA_EKOR_GEMA;

// true bila teks kemungkinan besar gema suara AI, bukan ucapan pengguna.
function gema(teks) {
  const t = normalkan(teks);
  if (!t) return true;
  const jumlahKata = kataDari(t).length;
  // saat AI bicara atau sesaat sesudahnya, pencocokan longgar karena hampir pasti gema
  if (aiSedangBicara() || baruSelesaiBicara())
    return (` ${kalimatAI} `).includes(` ${t} `) || (jumlahKata >= 2 && kemiripanAI(t) >= 0.6);
  // di luar itu hanya kalimat panjang yang hampir sama persis; jawaban pendek pengguna ("iya", "halo") tetap diterima
  return jumlahKata >= 4 && kemiripanAI(t) >= 0.85;
}

// FR-05 menyela: hanya dianggap pengguna menyela bila ada minimal 2 kata yang bukan bagian jawaban AI.
const penggunaMenyela = (teks) => kataBaru(teks).length >= 2;

function buatPengenal() {
  const r = new SR();
  r.lang = 'id-ID';
  r.continuous = true;
  r.interimResults = true;

  r.onresult = (e) => {
    let sementara = '';
    let akhir = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) akhir += t;
      else sementara += t;
    }
    const terdengar = (akhir || sementara).trim();
    // gema bisa datang sedikit setelah AI selesai bicara, jadi diperiksa di semua status
    if (gema(terdengar)) {
      if (akhir) hapusSementara();
      return;
    }
    // saat AI bicara, suara yang terdengar tanpa kata baru dianggap gema; tidak ditampilkan dan tidak dikirim
    if (aiSedangBicara() && !penggunaMenyela(terdengar)) {
      if (akhir) hapusSementara();
      return;
    }

    // FR-05: pengguna berbicara saat AI berbicara -> hentikan suara AI
    if (aiSedangBicara()) {
      hentikanSuara();
      sesi.aiSelesaiPada = Date.now(); // sisa gema setelah disela tetap disaring
      sesi.sela = true;
      setStatus(statusDiam());
    }
    if (akhir.trim()) {
      hapusSementara();
      antre(akhir.trim());
    } else if (sementara) {
      tampilSementara(sementara);
    }
  };

  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      notif('Izin mikrofon ditolak. Aktifkan izin mikrofon untuk VocaMate.', 'galat');
      akhiriSesi('pengguna');
    } else if (e.error === 'no-match') {
      notif('Ucapan tidak dikenali, coba ulangi.', 'peringatan');
    } else if (e.error === 'network') {
      notif('Pengenalan ucapan butuh koneksi internet. Menyambung ulang...', 'peringatan');
    }
    // no-speech dan aborted: cukup didengarkan ulang lewat onend
  };

  // Chrome menghentikan pengenalan secara berkala; jalankan lagi selama sesi aktif (hands-free)
  r.onend = () => {
    if (perluMendengar()) setTimeout(() => perluMendengar() && dengarkan(), 250);
  };
  return r;
}

// Giliran bicara diproses berurutan agar jawaban tidak saling tumpang tindih.
function antre(teks, gambar) {
  sesi.antrian = sesi.antrian.then(() => kirimUcapan(teks, gambar));
  return sesi.antrian;
}

// cocok juga untuk "layarku", "layarnya", "liatin layar", dll.
const PERINTAH_BACA_LAYAR = /\b(baca(in|kan)?|lihat(in)?|liat(in)?|cek|jelasin|jelaskan|pantau)\b.*\blayar/i;

// Mengembalikan true bila AI berhasil menjawab.
// tanpaLayar: kirim teks saja walau Pantau Layar aktif (tab tidak bisa ditangkap atau jatah habis).
async function kirimUcapan(teks, gambar, tanpaLayar = false) {
  if (!sesi.id) return false;
  if (!gambar && !tanpaLayar) {
    // ucapan "lihat layarku" sekaligus menyalakan Pantau Layar
    if (!sesi.pantau && PERINTAH_BACA_LAYAR.test(teks)) nyalakanPantau(true);
    if (sesi.pantau) return bacaLayar(teks);
  }

  tambahGelembung($('percakapan'), 'pengguna', teks);
  setStatus('berpikir');
  try {
    const r = await kirimDenganUlang(`/sesi/${sesi.id}/pesan`, { teks, gambar, sela: sesi.sela });
    if (!sesi.id) return false;
    sesi.sela = false;
    const jawaban = r.jawaban.replace(/[*_#`]+/g, ''); // sisa format markdown tidak ikut tampil/dibacakan
    tambahGelembung($('percakapan'), 'ai', jawaban);
    bicara(jawaban);
    return true;
  } catch (err) {
    if (!sesi.id) return false;
    setStatus(statusDiam());
    if (err.data?.kode === 'batas_baca_layar') {
      // jatah habis menurut server: Pantau Layar dimatikan dan ucapan dikirim ulang tanpa layar
      sesi.baca.pakai = sesi.baca.batas;
      renderPantau();
      notif(PESAN_JATAH_HABIS, 'peringatan', 8000);
      $('percakapan').lastElementChild?.remove(); // gelembung ucapan yang sama ditambahkan lagi saat dikirim ulang
      return kirimUcapan(teks, null, true);
    } else if (err.status === 409) {
      notif('Sesi sudah berakhir.', 'galat');
      tutupSesiLokal();
    } else if (err.status !== 401) {
      notif(err.message, 'galat');
    }
    return false;
  }
}

// FR-24: saat server/AI tidak terjangkau, coba ulang bertahap; durasi tidak dihitung selama gangguan.
async function kirimDenganUlang(path, body) {
  for (let i = 0; ; i++) {
    try {
      const r = await api(path, { method: 'POST', body });
      if (sesi.gangguan) {
        sesi.gangguan = false;
        notif('Koneksi kembali normal.', 'sukses', 3000);
      }
      return r;
    } catch (err) {
      const bisaDiulang = err.status === 0 || err.data?.kode === 'ai_terganggu';
      if (!bisaDiulang || i >= JEDA_ULANG.length || !sesi.id) {
        sesi.gangguan = false;
        throw err;
      }
      sesi.gangguan = true;
      setStatus('gangguan');
      await new Promise((ok) => setTimeout(ok, JEDA_ULANG[i]));
    }
  }
}

// ---------- sintesis suara (TTS) ----------

let daftarSuara = [];
const muatSuara = () => (daftarSuara = speechSynthesis.getVoices());
speechSynthesis.addEventListener('voiceschanged', muatSuara);
muatSuara();

// Suara laki-laki Bahasa Indonesia yang dikenal (Windows: Andika; Edge: Ardi Online (Natural)).
const SUARA_LAKI = ['andika', 'ardi'];
const lakiLaki = (nama) => SUARA_LAKI.some((n) => nama.toLowerCase().includes(n));

// kode_suara_tts berisi nama suara peramban (misalnya "Google Bahasa Indonesia") atau kode bahasa ("id-ID").
// Bila suara dengan nama itu tidak ada di perangkat, dipakai suara Bahasa Indonesia lain dengan jenis kelamin
// yang sama (Chrome tidak punya Gadis, Edge tidak punya Google). Bila tidak ada sama sekali, suara cadangan
// diputar dengan nada lebih rendah (laki-laki) atau lebih tinggi (perempuan). Mengembalikan { suara, nada }.
function pilihSuara(kode) {
  const k = kode.toLowerCase();
  const persis = daftarSuara.find((v) => v.name.toLowerCase().includes(k));
  if (persis) return { suara: persis, nada: 1 };
  const indo = daftarSuara.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('id'));
  if (lakiLaki(k)) {
    const laki = indo.find((v) => lakiLaki(v.name));
    return { suara: laki || indo[0], nada: laki ? 1 : 0.5 };
  }
  // suara perempuan (atau kode bahasa saja): utamakan suara Indonesia yang bukan laki-laki
  const perempuan = indo.find((v) => !lakiLaki(v.name));
  if (perempuan) return { suara: perempuan, nada: 1 };
  return { suara: indo[0], nada: indo[0] ? 1.5 : 1 };
}

let putaranPeramban = 0; // dinaikkan setiap pemutaran baru/dihentikan; pemutaran lama tidak memanggil onSelesai
// ujaran yang sedang diputar disimpan agar tidak dibuang garbage collector (Chrome lalu tidak memanggil onend)
let ujaranAktif = [];

// Memutar teks per kalimat (ujaran panjang sering terpotong di Chrome); onSelesai dipanggil sekali setelah
// kalimat terakhir. Bila dihentikan lewat hentikanSuara(), onSelesai tidak dipanggil.
function putarSuara(teks, kode, onSelesai) {
  speechSynthesis.cancel();
  const giliran = ++putaranPeramban;
  const kalimat = teks.match(/[^.!?\n]+[.!?]*/g) || [teks];
  const { suara, nada } = pilihSuara(kode);
  const ujaran = (ujaranAktif = kalimat.map((k) => {
    const u = new SpeechSynthesisUtterance(k.trim());
    u.lang = suara?.lang || 'id-ID';
    u.pitch = nada;
    if (suara) u.voice = suara;
    return u;
  }));
  let beres = false;
  let mulai = false;
  const awal = Date.now();
  const tuntas = () => {
    if (beres) return;
    beres = true;
    clearInterval(pantau);
    if (giliran === putaranPeramban) onSelesai?.();
  };
  ujaran[ujaran.length - 1].onend = tuntas;
  ujaran.forEach((u) => speechSynthesis.speak(u));
  // Chrome kadang tidak memanggil onend (atau suara gagal diputar), jadi status pemutaran juga dipantau
  const pantau = setInterval(() => {
    if (giliran !== putaranPeramban) {
      beres = true;
      return clearInterval(pantau);
    }
    if (speechSynthesis.speaking || speechSynthesis.pending) mulai = true;
    else if (mulai || Date.now() - awal > 3000) tuntas();
  }, 250);
}

// ---------- suara ekspresif dari server (Gemini TTS, Premium) ----------

const suaraServer = (kode) => typeof kode === 'string' && kode.startsWith('gemini:');

let suaraAI = null; // audio server yang sedang diminta/diputar: { ctrl, audio, url }

// Menghentikan semua suara AI: suara peramban maupun audio server (termasuk permintaan yang masih berjalan).
function hentikanSuara() {
  putaranPeramban++;
  speechSynthesis.cancel();
  sesi.tahanMic = 0; // pemanggil (jeda, akhiri) yang menentukan apakah mikrofon dinyalakan lagi
  if (!suaraAI) return;
  const s = suaraAI;
  suaraAI = null;
  s.ctrl.abort();
  s.audio?.pause();
  if (s.url) URL.revokeObjectURL(s.url);
  for (const n of s.sumber || []) {
    try { n.stop(); } catch { /* sudah berhenti */ }
  }
}

// AudioContext dibuat/diaktifkan saat pengguna mengklik "Mulai Bicara" (peramban mewajibkan interaksi pengguna).
let konteksAudio = null;
function siapkanAudio() {
  konteksAudio ||= new AudioContext();
  konteksAudio.resume().catch(() => {});
  return konteksAudio;
}

// Memutar audio streaming dari server (PCM 16-bit mono) sambil diterima, sehingga AI mulai bersuara begitu
// potongan pertama tiba. onSelesai dipanggil setelah potongan terakhir habis diputar; onGagal bila server
// menolak (mis. kuota habis) sebelum audio dimulai. Bila dihentikan lewat hentikanSuara(), keduanya tidak dipanggil.
async function putarStreamDariServer(path, body, onSelesai, onGagal) {
  hentikanSuara();
  const saya = { ctrl: new AbortController(), sumber: [] };
  suaraAI = saya;
  const ctx = siapkanAudio();
  let res;
  try {
    try {
      res = await fetch(API + path, {
        method: 'POST',
        signal: saya.ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body || {}),
      });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new GalatApi(0, { pesan: 'Tidak dapat terhubung ke server VocaMate.' });
    }
    if (!res.ok) throw new GalatApi(res.status, await res.json().catch(() => ({})));
  } catch (err) {
    if (suaraAI !== saya) return;
    suaraAI = null;
    return onGagal?.(err);
  }

  const rate = Number(res.headers.get('X-Sample-Rate')) || 24000;
  const JEDA_AWAL = 0.15; // detik penyangga agar potongan berikutnya sempat tiba
  let waktuBerikut = 0;
  let sisa = null; // byte ganjil yang terpotong di batas potongan
  let terakhir = null;
  const pembaca = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await pembaca.read();
      if (suaraAI !== saya) return;
      if (done) break;
      let data = value;
      if (sisa) {
        data = new Uint8Array(sisa.length + value.length);
        data.set(sisa);
        data.set(value, sisa.length);
        sisa = null;
      }
      if (data.length % 2) {
        sisa = data.slice(-1);
        data = data.slice(0, -1);
      }
      if (!data.length) continue;
      const pcm = new Int16Array(data.buffer, data.byteOffset, data.length / 2);
      const buf = ctx.createBuffer(1, pcm.length, rate);
      const kanal = buf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) kanal[i] = pcm[i] / 32768;
      const n = ctx.createBufferSource();
      n.buffer = buf;
      n.connect(ctx.destination);
      waktuBerikut = Math.max(waktuBerikut, ctx.currentTime + JEDA_AWAL);
      n.start(waktuBerikut);
      waktuBerikut += buf.duration;
      saya.sumber.push(n);
      terakhir = n;
    }
  } catch (err) {
    if (suaraAI !== saya) return; // dihentikan pengguna
    // koneksi putus di tengah audio: potongan yang sudah diterima tetap diputar sampai habis
  }
  const selesai = () => {
    if (suaraAI !== saya) return;
    suaraAI = null;
    onSelesai?.();
  };
  if (terakhir) terakhir.onended = selesai;
  else selesai();
}

// Meminta audio WAV dari server; melempar GalatApi bila gagal.
async function ambilAudio(path, body, signal) {
  let res;
  try {
    res = await fetch(API + path, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body || {}),
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new GalatApi(0, { pesan: 'Tidak dapat terhubung ke server VocaMate.' });
  }
  if (!res.ok) throw new GalatApi(res.status, await res.json().catch(() => ({})));
  return res.blob();
}

// Memutar audio dari server. onSelesai dipanggil setelah audio habis; onGagal bila audio tidak bisa diambil.
// Bila dihentikan lewat hentikanSuara(), keduanya tidak dipanggil.
async function putarDariServer(path, body, onSelesai, onGagal) {
  hentikanSuara();
  const saya = { ctrl: new AbortController(), audio: null, url: null };
  suaraAI = saya;
  try {
    const blob = await ambilAudio(path, body, saya.ctrl.signal);
    if (suaraAI !== saya) return;
    saya.url = URL.createObjectURL(blob);
    saya.audio = new Audio(saya.url);
    saya.audio.onended = () => {
      if (suaraAI !== saya) return;
      suaraAI = null;
      URL.revokeObjectURL(saya.url);
      onSelesai?.();
    };
    await saya.audio.play();
  } catch (err) {
    if (suaraAI !== saya) return; // dihentikan pengguna (sela, jeda, akhiri)
    suaraAI = null;
    if (saya.url) URL.revokeObjectURL(saya.url);
    onGagal?.(err);
  }
}

function bicara(teks) {
  catatUcapanAI(teks);
  setStatus('berbicara');
  const selesai = () => {
    sesi.aiSelesaiPada = Date.now();
    if (statusSekarang === 'berbicara') setStatus(statusDiam());
  };
  if (!suaraServer(sesi.kodeSuara)) return bicaraPeramban(teks, sesi.kodeSuara, selesai);

  // Suara ekspresif dibuat di server dan diputar sambil di-streaming; bila gagal (kuota Gemini, gangguan),
  // lanjut dengan suara peramban supaya percakapan tidak terputus.
  putarStreamDariServer(`/sesi/${sesi.id}/suara`, { teks }, selesai, (err) => {
    if (!sesi.id) return;
    // kuota harian habis: sisa sesi langsung memakai suara peramban tanpa mencoba server lagi
    if (err.data?.kode === 'tts_habis') sesi.kodeSuara = sesi.kodeSuaraCadangan || 'id-ID';
    if (!sesi.peringatanSuara) {
      sesi.peringatanSuara = true;
      notif(err.data?.pesan || 'Suara ekspresif tidak tersedia saat ini. Sementara memakai suara peramban.', 'peringatan');
    }
    bicaraPeramban(teks, sesi.kodeSuaraCadangan || 'id-ID', selesai);
  });
}

// Gema suara peramban (standar) sering lolos dari penyaring gema: pengenal ucapan mentranskripnya dengan kata
// yang berbeda sehingga dianggap ucapan pengguna. Karena itu mikrofon dimatikan selama suara peramban diputar
// dan dinyalakan lagi sesaat setelahnya (suara standar belum bisa disela; pakai tombol Jeda bila perlu).
const JEDA_BUKA_MIC = 500; // ms setelah suara selesai, menunggu sisa gema di ruangan
let nomorTahanMic = 0;
function bicaraPeramban(teks, kode, selesai) {
  const nomor = ++nomorTahanMic;
  sesi.tahanMic = nomor;
  pengenal?.abort();
  hapusSementara();
  putarSuara(teks, kode, () => {
    selesai();
    setTimeout(() => {
      if (sesi.tahanMic !== nomor) return; // sudah dihentikan atau ada suara baru
      sesi.tahanMic = 0;
      if (perluMendengar()) dengarkan();
    }, JEDA_BUKA_MIC);
  });
}

// ---------- kontrol sesi (FR-07) ----------

$('btn-jeda').addEventListener('click', () => {
  sesi.dijeda = !sesi.dijeda;
  if (sesi.dijeda) {
    pengenal.abort();
    hentikanSuara();
  } else if (!sesi.dibisukan) {
    dengarkan();
  }
  renderTombolKontrol();
  setStatus(statusDiam());
});

// Bisukan: mikrofon mati, sesi tetap aktif dan durasi tetap dihitung
$('btn-bisu').addEventListener('click', () => {
  sesi.dibisukan = !sesi.dibisukan;
  if (sesi.dibisukan) pengenal.abort();
  else if (!sesi.dijeda && !sesi.tahanMic) dengarkan();
  renderTombolKontrol();
  if (statusSekarang !== 'berpikir' && statusSekarang !== 'berbicara') setStatus(statusDiam());
});

$('btn-akhiri').addEventListener('click', () => akhiriSesi('pengguna'));

function tutupSesiLokal() {
  sesi.id = null;
  clearInterval(sesi.timer);
  pengenal?.abort();
  pengenal = null;
  hentikanSuara();
  hapusSementara();
  setModeBicara(false);
  $('persona-aktif').textContent = '';
  setStatus('idle');
  sesi.pantau = false; // Pantau Layar selalu mati saat sesi berakhir
  renderPantau();
}

async function akhiriSesi(alasan) {
  const id = sesi.id;
  if (!id) return;
  const durasi = sesi.durasi;
  tutupSesiLokal(); // mikrofon langsung dimatikan
  try {
    const r = await api(`/sesi/${id}/akhiri`, { method: 'POST', body: { durasi_aktif_detik: durasi, alasan } });
    sesi.sisa = r.sisa_kuota_detik;
    renderKuota();
    // pemakaian pantau layar di kartu kuota ikut diperbarui (tidak saat logout/hapus akun)
    if (alasan === 'pengguna' || alasan === 'kuota_habis') muatKuota();
    const awal = alasan === 'kuota_habis' ? 'Kuota habis, sesi diakhiri otomatis.' : 'Sesi selesai.';
    notif(`${awal} Durasi ${fmtDurasi(r.durasi_aktif_detik)}, sisa kuota ${fmtDurasi(r.sisa_kuota_detik)}.`, 'sukses', 8000);
  } catch (err) {
    if (err.status === 0) {
      // disimpan di perangkat lalu disinkronkan saat koneksi kembali (FR-24)
      await simpanLokal({ tertunda: { id, durasi, alasan } });
      notif('Server tidak terjangkau. Data sesi disimpan dan akan disinkronkan nanti.', 'peringatan');
    } else if (err.status !== 401) {
      notif(err.message, 'galat');
    }
  }
}

async function sinkronTertunda() {
  const t = await bacaLokal('tertunda');
  if (!t || !token) return;
  try {
    await api(`/sesi/${t.id}/akhiri`, { method: 'POST', body: { durasi_aktif_detik: t.durasi, alasan: t.alasan } });
    await hapusLokal('tertunda');
  } catch (err) {
    if (err.status !== 0) await hapusLokal('tertunda'); // sesi sudah ditutup server
  }
}
window.addEventListener('online', sinkronTertunda);

// Panel ditutup saat sesi berjalan: kirim durasi aktif lewat request keepalive.
window.addEventListener('pagehide', () => {
  if (!sesi.id || !token) return;
  fetch(`${API}/sesi/${sesi.id}/akhiri`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ durasi_aktif_detik: sesi.durasi, alasan: 'pengguna' }),
  });
});

// ================= UC-07 Membaca Konteks Layar (Pantau Layar) =================

// Memperkecil tangkapan layar sebelum dikirim (NFR-03); hasilnya base64 JPEG tanpa awalan data URL.
function perkecil(dataUrl, lebarMaks = 1280) {
  return new Promise((ok, gagal) => {
    const img = new Image();
    img.onload = () => {
      const skala = Math.min(1, lebarMaks / img.width);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * skala);
      c.height = Math.round(img.height * skala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      ok(c.toDataURL('image/jpeg', 0.7).split(',')[1]);
    };
    img.onerror = gagal;
    img.src = dataUrl;
  });
}

const PESAN_JATAH_HABIS = 'Jatah Pantau Layar periode ini sudah habis, jadi Pantau Layar dimatikan. Upgrade ke Premium untuk tanpa batas.';

// Mengambil tangkapan layar tab aktif lalu mengirimnya bersama ucapan (setiap ucapan selama Pantau Layar aktif).
async function bacaLayar(teks) {
  if (!sesi.id) return false;
  const { batas, pakai } = sesi.baca;
  if (batas !== null && pakai >= batas) {
    sesi.pantau = false;
    renderPantau();
    notif(PESAN_JATAH_HABIS, 'peringatan', 8000);
    return kirimUcapan(teks, null, true);
  }

  let gambar;
  try {
    const jendela = await chrome.windows.getCurrent();
    const dataUrl = await chrome.tabs.captureVisibleTab(jendela.id, { format: 'jpeg', quality: 80 });
    gambar = await perkecil(dataUrl);
  } catch {
    // halaman yang tidak bisa ditangkap: ucapan tetap dikirim sebagai teks; pemberitahuannya cukup sekali per sesi
    if (!sesi.peringatanPantau) {
      sesi.peringatanPantau = true;
      notif('Halaman ini tidak bisa dipantau (misalnya chrome://). Ucapanmu dikirim tanpa layar.', 'peringatan', 6000);
    }
    return kirimUcapan(teks, null, true);
  }

  // tangkapan layar hanya ada di variabel lokal ini dan tidak disimpan (NFR-06)
  const berhasil = await kirimUcapan(teks, gambar);
  if (berhasil) {
    sesi.baca.pakai++;
    renderPantau();
    if (sesi.baca.batas !== null && sesi.baca.pakai >= sesi.baca.batas)
      notif('Itu jatah Pantau Layar terakhir periode ini. Pantau Layar dimatikan.', 'peringatan', 8000);
  }
  return berhasil;
}

// ----- Pantau Layar: selama aktif, setiap ucapan membawa tangkapan layar tab aktif -----
// Free dibatasi jatah per periode (batas_baca_layar); Premium tanpa batas.
const sisaPantau = () => sisaBaca(sesi.baca.batas, sesi.baca.pakai);

function renderPantau() {
  const sisa = sisaPantau();
  const habis = sisa !== null && sisa <= 0;
  if (habis) sesi.pantau = false;
  $('sakelar-pantau').checked = sesi.pantau;
  $('sakelar-pantau').disabled = habis;
  const jatah = sisa === null ? '' : ` · sisa ${sisa} dari ${sesi.baca.batas}`;
  $('info-pantau').textContent = habis
    ? 'Jatah periode ini habis · Premium tanpa batas'
    : (sesi.pantau ? 'Aktif: layar ikut terkirim setiap kamu bicara' : 'Layar ikut terkirim setiap kamu bicara') + jatah;
  $('tanda-pantau').classList.toggle('hidden', !sesi.pantau);
}

// lewatSuara: dinyalakan lewat ucapan "lihat layarku" (sakelar ikut menyala)
function nyalakanPantau(lewatSuara = false) {
  const sisa = sisaPantau();
  if (sisa !== null && sisa <= 0) return renderPantau();
  sesi.pantau = true;
  renderPantau();
  const jatah = sisa === null ? '' : ` Setiap ucapan memakai 1 jatah (sisa ${sisa}).`;
  notif(`Pantau Layar ${lewatSuara ? 'dinyalakan' : 'aktif'}. Tab yang sedang kamu buka ikut dikirim ke AI setiap kamu bicara.${jatah}`, 'sukses', 7000);
}

$('sakelar-pantau').addEventListener('change', (e) => {
  if (e.target.checked) nyalakanPantau();
  else {
    sesi.pantau = false;
    renderPantau();
  }
});

$('baris-pantau').addEventListener('click', () => {
  if ($('sakelar-pantau').disabled) notif(PESAN_JATAH_HABIS.replace(', jadi Pantau Layar dimatikan', ''), 'peringatan');
});

// ================= UC-05 Memilih Persona dan Suara =================

let dataPersonalisasi = null;
let personaKustom = null; // persona yang sedang dikustomisasi

const ringkasKustomisasi = (k) => [k.nama_panggilan, k.sifat, k.gaya_bicara].filter(Boolean).join(' · ');

// "Santai, akrab · hangat dan ramah" dari gaya bahasa dan nada respons persona
const deskripsiPersona = (p) =>
  [p.gaya_bahasa, p.nada_respons?.toLowerCase()].filter(Boolean).join(' · ') || p.deskripsi || '';

const personaTerpilih = () => {
  const v = document.querySelector('input[name="persona"]:checked')?.value;
  return dataPersonalisasi?.persona.find((p) => p.id_persona === Number(v));
};

function renderBannerKustomisasi() {
  const p = personaTerpilih();
  $('judul-banner-kustomisasi').textContent = `Kustomisasi kepribadian ${p?.nama_persona || ''}`.trim();
  $('label-banner-kustomisasi').textContent = dataPersonalisasi?.premium ? 'Atur' : 'Premium';
}

let jenisSuara = 'standar';
function tampilJenisSuara(jenis) {
  jenisSuara = jenis;
  document.querySelectorAll('.segmen-item').forEach((b) => b.classList.toggle('aktif', b.dataset.jenis === jenis));
  document.querySelectorAll('#daftar-suara .opsi').forEach((o) => o.classList.toggle('hidden', o.dataset.jenis !== jenis));
  const premium = dataPersonalisasi?.premium;
  $('info-suara').textContent = jenis === 'ekspresif'
    ? (premium ? 'Suara ekspresif dibuat oleh AI dan gayanya mengikuti persona.' : 'Suara ekspresif khusus Pengguna Premium. Kamu tetap bisa mendengarkan pratinjaunya.')
    : 'Suara standar memakai suara bawaan peramban.';
}
document.querySelectorAll('.segmen-item').forEach((b) => b.addEventListener('click', () => tampilJenisSuara(b.dataset.jenis)));

function putarPratinjau(s) {
  if (sesi.id) return notif('Pratinjau tidak tersedia saat sesi percakapan berjalan.', 'peringatan');
  if (!suaraServer(s.kode_suara_tts))
    return putarSuara('Halo, aku VocaMate. Senang bisa ngobrol denganmu.', s.kode_suara_tts || 'id-ID');
  notif('Menyiapkan pratinjau suara...', 'info', 4000);
  putarDariServer(`/suara/${s.id_suara}/pratinjau`, {}, null, (err) => notif(err.data?.pesan || err.message, 'galat'));
}

async function muatPersona() {
  try {
    const r = await api('/personalisasi');
    dataPersonalisasi = r;
    $('daftar-persona').replaceChildren(
      ...r.persona.map((p) => {
        const kk = r.kustomisasi.find((k) => k.id_persona_dasar === p.id_persona);
        const input = el('input', { type: 'radio', name: 'persona', value: p.id_persona, checked: p.id_persona === r.id_persona_aktif });
        input.addEventListener('change', renderBannerKustomisasi);
        return el('label', { class: 'opsi' },
          input,
          avatarPersona(p.nama_persona),
          el('span', { class: 'isi' },
            el('b', {}, p.nama_persona),
            el('span', {}, deskripsiPersona(p)),
            kk ? el('span', { class: 'ringkas' },
              `Kustomisasi${kk.status === 'nonaktif' || !r.premium ? ' (nonaktif)' : ''}: ${ringkasKustomisasi(kk)}`) : null),
          el('span', { class: 'cek' }, ikon('check')));
      })
    );
    renderBannerKustomisasi();

    const ekspresif = r.suara.filter((s) => s.jenis === 'ekspresif').length;
    $('jumlah-ekspresif').textContent = ekspresif ? ` · ${ekspresif}` : '';
    $('ikon-kunci-ekspresif').classList.toggle('hidden', r.premium);
    $('daftar-suara').replaceChildren(
      ...r.suara.map((s) => {
        const terkunci = s.jenis === 'ekspresif' && !r.premium;
        return el('label', { class: 'opsi' + (terkunci ? ' terkunci' : ''), 'data-jenis': s.jenis },
          el('input', { type: 'radio', name: 'suara', value: s.id_suara, checked: s.id_suara === r.id_suara_aktif, disabled: terkunci }),
          el('span', { class: 'isi' },
            el('b', {}, s.nama_suara),
            el('span', {}, s.deskripsi || '')),
          el('button', {
            type: 'button',
            class: 'btn-putar',
            title: 'Dengarkan pratinjau',
            'aria-label': `Dengarkan pratinjau ${s.nama_suara}`,
            onclick: (e) => {
              e.preventDefault();
              putarPratinjau(s);
            },
          }, ikon('play')),
          el('span', { class: 'cek' }, ikon('check')));
      })
    );
    const aktif = r.suara.find((s) => s.id_suara === r.id_suara_aktif);
    tampilJenisSuara(aktif?.jenis || 'standar');
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

$('btn-buka-kustomisasi').addEventListener('click', () => {
  const p = personaTerpilih();
  if (p) bukaKustomisasi(p);
});

$('btn-simpan-persona').addEventListener('click', async () => {
  const persona = document.querySelector('input[name="persona"]:checked');
  const suara = document.querySelector('input[name="suara"]:checked');
  if (!persona) return notif('Pilih salah satu persona.', 'galat');
  try {
    await api('/personalisasi', {
      method: 'PUT',
      body: { id_persona: Number(persona.value), id_suara: suara ? Number(suara.value) : undefined },
    });
    notif('Tersimpan. Pengaturan berlaku pada sesi berikutnya.', 'sukses');
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
});

// ---------- kustomisasi kepribadian AI (Premium, FR-20) ----------

function bukaKustomisasi(p) {
  personaKustom = p;
  const r = dataPersonalisasi;
  const kk = r.kustomisasi.find((k) => k.id_persona_dasar === p.id_persona);
  $('judul-kustomisasi').textContent = `Persona ${p.nama_persona}`;
  const f = $('form-kepribadian');
  for (const k of ['nama_panggilan', 'sifat', 'gaya_bicara']) f[k].value = kk?.[k] || '';
  $('isian-kustomisasi').disabled = !r.premium;

  const info = $('info-kustomisasi');
  info.replaceChildren();
  if (!r.premium) {
    info.append('Kustomisasi kepribadian khusus Pengguna Premium. ',
      el('button', { class: 'tautan', onclick: () => bukaTab('tab-upgrade') }, 'Upgrade ke Premium'));
    if (kk) info.append(el('br'), 'Kustomisasimu tetap tersimpan dan aktif lagi saat Premium diperpanjang.');
  }
  info.classList.toggle('hidden', !info.childNodes.length);
  $('btn-reset-kustomisasi').classList.toggle('hidden', !kk);
  renderPratinjauKustomisasi();
  bukaSub('sub-kustomisasi');
}

// pratinjau sapaan dan penghitung karakter mengikuti isian
function renderPratinjauKustomisasi() {
  if (!personaKustom) return;
  const f = $('form-kepribadian');
  const nama = f.nama_panggilan.value.trim();
  const avatar = $('pratinjau-avatar');
  avatar.textContent = inisial(nama || personaKustom.nama_persona).slice(0, 1);
  avatar.dataset.warna = warnaPersona(personaKustom.nama_persona);
  $('pratinjau-teks').textContent = nama
    ? `"Hai, aku ${nama}! Ada cerita seru apa hari ini?"`
    : `"Hai, aku ${personaKustom.nama_persona.toLowerCase()} ngobrolmu! Ada cerita seru apa hari ini?"`;
  document.querySelectorAll('.penghitung').forEach((p) => {
    p.textContent = `${f[p.dataset.untuk].value.length} / 255`;
  });
}
$('form-kepribadian').addEventListener('input', renderPratinjauKustomisasi);

function tutupKustomisasi() {
  personaKustom = null;
  tutupSub();
}

$('form-kepribadian').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!personaKustom) return;
  // kustomisasi sesi yang sedang berjalan tidak boleh berubah di tengah percakapan
  if (sesi.id) return notif('Akhiri sesi percakapan dulu sebelum mengubah kustomisasi.', 'peringatan');
  const isi = Object.fromEntries(new FormData(e.target));
  if (!Object.values(isi).some((v) => v.trim())) return notif('Isi minimal satu kolom kustomisasi.', 'galat');
  try {
    const r = await api(`/kustomisasi/${personaKustom.id_persona}`, { method: 'PUT', body: isi });
    notif(r.pesan, 'sukses');
    tutupKustomisasi();
    muatPersona();
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
});

$('btn-reset-kustomisasi').addEventListener('click', async () => {
  if (!personaKustom || !confirm(`Kembalikan kepribadian ${personaKustom.nama_persona} ke bawaan?`)) return;
  if (sesi.id) return notif('Akhiri sesi percakapan dulu sebelum mengubah kustomisasi.', 'peringatan');
  try {
    const r = await api(`/kustomisasi/${personaKustom.id_persona}`, { method: 'DELETE' });
    notif(r.pesan, 'sukses');
    tutupKustomisasi();
    muatPersona();
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
});

// ================= UC-08 Riwayat =================

let riwayatTerpilih = null;

// Kelompok tanggal: Hari ini, Kemarin, Minggu ini, Lebih lama
function grupTanggal(t) {
  const h = selisihHari(t);
  if (h === 0) return 'Hari ini';
  if (h === -1) return 'Kemarin';
  if (h > -7) return 'Minggu ini';
  return 'Lebih lama';
}

// jam untuk hari ini/kemarin, nama hari untuk minggu ini, tanggal untuk yang lebih lama
function waktuRiwayat(t) {
  const g = grupTanggal(t);
  if (g === 'Hari ini' || g === 'Kemarin') return fmtJam(t);
  if (g === 'Minggu ini') return new Date(t).toLocaleDateString('id-ID', { weekday: 'short' });
  return new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

async function muatRiwayat() {
  try {
    const r = await api('/riwayat');
    $('riwayat-jumlah').textContent = `${r.sesi.length} sesi tersimpan`;
    if (!r.sesi.length) {
      $('riwayat-daftar').replaceChildren(el('p', { class: 'kosong' }, 'Riwayat percakapan masih kosong. Mulai ngobrol di tab Bicara.'));
      return;
    }
    const grup = new Map();
    for (const s of r.sesi) {
      const g = grupTanggal(s.waktu_mulai);
      if (!grup.has(g)) grup.set(g, []);
      grup.get(g).push(s);
    }
    $('riwayat-daftar').replaceChildren(
      ...[...grup].flatMap(([judul, daftar]) => [
        el('h3', { class: 'grup-judul' }, judul.toUpperCase()),
        el('div', { class: 'kartu grup' },
          ...daftar.map((s) =>
            el('button', { class: 'item-riwayat', onclick: () => bukaRiwayat(s.id_sesi) },
              avatarPersona(s.nama_persona),
              el('span', { class: 'isi' },
                el('span', { class: 'atas' },
                  el('b', {}, s.nama_persona),
                  el('span', {}, `${waktuRiwayat(s.waktu_mulai)} · ${fmtLama(s.durasi_aktif_detik)}`)),
                el('span', { class: 'cuplikan' }, s.cuplikan ? `"${s.cuplikan}"` : 'Tanpa transkrip'))))),
      ])
    );
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

async function bukaRiwayat(id) {
  try {
    const r = await api(`/riwayat/${id}`);
    riwayatTerpilih = id;
    const avatar = $('riwayat-avatar');
    avatar.textContent = inisial(r.persona).slice(0, 1);
    avatar.dataset.warna = warnaPersona(r.persona);
    $('riwayat-judul').textContent = `Sesi dengan ${r.persona}`;
    const tanggal = new Date(r.waktu_mulai).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
    const lama = Math.round((r.durasi_aktif_detik || 0) / 60);
    $('riwayat-meta').textContent = `${tanggal} · ${fmtJam(r.waktu_mulai)} · ${lama ? `${lama} menit` : `${r.durasi_aktif_detik || 0} detik`}`;
    const wadah = $('riwayat-transkrip');
    wadah.replaceChildren();
    if (!r.transkrip.length) wadah.append(el('p', { class: 'kosong' }, 'Sesi ini tidak memiliki transkrip.'));
    r.transkrip.forEach((t) => tambahGelembung(wadah, t.penutur, t.isi_teks, t.disela, r.persona));
    if (r.waktu_selesai)
      wadah.append(el('span', { class: 'chip penanda-akhir' }, `Sesi berakhir · ${fmtJam(r.waktu_selesai)}`));
    bukaSub('sub-riwayat');
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

$('btn-hapus-riwayat').addEventListener('click', async () => {
  if (!confirm('Hapus sesi ini beserta transkripnya?')) return;
  try {
    await api(`/riwayat/${riwayatTerpilih}`, { method: 'DELETE' });
    notif('Riwayat dihapus.', 'sukses');
    tutupSub();
    muatRiwayat();
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
});

// ================= UC-09 Berlangganan Paket Premium =================

const NAMA_METODE = { qris: 'QRIS', ewallet: 'E-wallet', va: 'Virtual Account' };
const JEDA_PANTAU = 3000; // pemeriksaan status pembayaran berkala
let transaksi = null;
let timerPantau = null;
let timerHitung = null;
let daftarPaket = [];

const PERIODE = { harian: 'hari', mingguan: 'minggu', bulanan: 'bulan' };
const lamaKuota = (menit) => (menit >= 60 && menit % 60 === 0 ? `${menit / 60} jam` : `${menit} menit`);

// fitur paket berbayar; [teks tebal, teks biasa]
const fiturPaket = (p, jumlahEkspresif) => [
  [lamaKuota(p.kuota_menit), ` bicara per ${PERIODE[p.periode_reset] || p.periode_reset}`],
  ['', p.batas_baca_layar === null ? 'Pantau layar tanpa batas' : `Pantau layar ${p.batas_baca_layar} kali per ${PERIODE[p.periode_reset]}`],
  ['', jumlahEkspresif ? `${jumlahEkspresif} suara ekspresif` : 'Suara ekspresif'],
  ['', 'Kustomisasi kepribadian AI'],
  ['', 'Memori jangka panjang'],
];

async function muatPaket() {
  try {
    const [r, l, p] = await Promise.all([api('/paket'), api('/langganan'), api('/personalisasi')]);
    daftarPaket = r.paket;
    const jumlahEkspresif = p.suara.filter((s) => s.jenis === 'ekspresif').length;
    tampilStatusLangganan(l, r.paket.find((x) => Number(x.harga) === 0));
    const berbayar = r.paket.filter((x) => Number(x.harga) > 0);
    $('daftar-paket').replaceChildren(
      ...berbayar.map((x, i) =>
        el('label', { class: 'kartu-paket' },
          el('input', { type: 'radio', name: 'paket', value: x.id_paket, checked: i === 0 }),
          l.premium ? el('span', { class: 'kini' }, 'Paket kamu') : null,
          el('span', { class: 'nama' }, ikon('crown'), x.nama_paket),
          el('div', { class: 'harga' }, fmtRupiah(x.harga), x.durasi_hari ? el('small', {}, ` / ${x.durasi_hari} hari`) : null),
          el('ul', {}, ...fiturPaket(x, jumlahEkspresif).map(([tebal, biasa]) =>
            el('li', {}, ikon('check'), el('span', {}, tebal ? el('b', {}, tebal) : null, biasa))))))
    );
    $('btn-bayar').textContent = l.premium ? 'Perpanjang Premium' : 'Upgrade ke Premium';
    $('form-bayar').classList.toggle('hidden', !berbayar.length);

    // pembayaran yang belum selesai tetap dipantau; halamannya bisa dibuka lagi
    $('pembayaran-menunggu').classList.toggle('hidden', !l.transaksi_menunggu);
    if (l.transaksi_menunggu) {
      transaksi = l.transaksi_menunggu;
      if (!timerPantau) timerPantau = setInterval(pantauPembayaran, JEDA_PANTAU);
    } else if (subAktif !== 'sub-bayar') {
      hentikanPantau();
      transaksi = null;
    }
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

function tampilStatusLangganan(l, free) {
  const kotak = $('status-langganan');
  kotak.classList.toggle('premium', l.premium);
  kotak.classList.toggle('abu', !l.premium);
  if (!l.premium) {
    const rincian = free
      ? `: ${lamaKuota(free.kuota_menit)} bicara dan ${free.batas_baca_layar === null ? 'pantau layar tanpa batas' : `${free.batas_baca_layar} kali pantau layar`} per ${PERIODE[free.periode_reset] || 'hari'}.`
      : '.';
    return kotak.replaceChildren('Paket kamu sekarang ', el('b', {}, 'Free'), rincian);
  }
  const sisaHari = Math.ceil((new Date(l.berakhir) - Date.now()) / 86400000);
  kotak.replaceChildren('Paket kamu sekarang ', el('b', {}, 'Premium'), `, aktif sampai ${fmtTanggal(l.berakhir)}` +
    (sisaHari <= 3 ? ` (tinggal ${sisaHari} hari, segera perpanjang).` : '.'));
}

$('btn-lanjut-bayar').addEventListener('click', () => {
  if (transaksi) tampilInstruksi(transaksi);
});

$('btn-bayar').addEventListener('click', async () => {
  const paket = document.querySelector('input[name="paket"]:checked');
  const metode = document.querySelector('input[name="metode"]:checked');
  if (!paket || !metode) return notif('Pilih paket dan metode pembayaran.', 'galat');
  $('btn-bayar').disabled = true;
  try {
    const t = await api('/transaksi', { method: 'POST', body: { id_paket: Number(paket.value), metode: metode.value } });
    tampilInstruksi(t);
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  } finally {
    $('btn-bayar').disabled = false;
  }
});

function tampilInstruksi(t) {
  transaksi = t;
  const ins = t.instruksi || {};
  const tombolSalin = (nilai, label) =>
    el('button', {
      type: 'button',
      class: 'tautan',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(nilai);
          notif(`${label} disalin. Tempel di simulator Midtrans.`, 'sukses', 4000);
        } catch {
          notif('Gagal menyalin. Salin manual dari teks di atas.', 'galat');
        }
      },
    }, `Salin ${label.toLowerCase()}`);

  // area utama: gambar QR (Midtrans), kode QRIS (simulasi), nomor VA, atau petunjuk e-wallet
  const area = $('area-bayar');
  area.classList.toggle('ada-gambar', Boolean(ins.gambar_qr));
  if (ins.gambar_qr) {
    area.replaceChildren(el('img', { src: ins.gambar_qr, alt: 'Kode QR pembayaran' }));
    $('petunjuk-bayar').textContent = 'Pindai dengan aplikasi bank atau e-wallet.';
  } else if (t.metode === 'qris') {
    area.replaceChildren(ikon('qr'), 'Kode QR dari gateway', ins.kode_qris ? el('span', { class: 'kode kecil' }, ins.kode_qris) : null);
    $('petunjuk-bayar').textContent = 'Pindai dengan aplikasi bank atau e-wallet.';
  } else if (t.metode === 'va') {
    area.replaceChildren(el('span', {}, `Virtual Account ${ins.bank || ''}`.trim()), el('span', { class: 'kode' }, ins.nomor_va || '-'));
    $('petunjuk-bayar').textContent = 'Transfer lewat ATM, m-banking, atau internet banking ke nomor di atas.';
  } else {
    area.replaceChildren(ikon('external'), 'Lanjutkan di aplikasi e-wallet');
    $('petunjuk-bayar').textContent = 'Klik tombol di bawah untuk membuka halaman pembayaran e-wallet.';
  }
  if (ins.salin) area.append(tombolSalin(ins.salin, t.metode === 'va' ? 'Nomor VA' : 'Link QR'));

  const paket = daftarPaket.find((p) => p.id_paket === t.id_paket);
  const baris = [
    ['Paket', paket ? `${paket.nama_paket}${paket.durasi_hari ? ` · ${paket.durasi_hari} hari` : ''}` : 'Premium'],
    ['Metode', NAMA_METODE[t.metode]],
    ['No. transaksi', el('span', { class: 'kode' }, t.kode_pesanan)],
    ['Total', fmtRupiah(t.jumlah), 'total'],
  ];
  $('info-transaksi').replaceChildren(
    ...baris.map(([k, v, kelas]) => el('div', { class: kelas || '' }, el('dt', {}, k), el('dd', {}, v))));

  // mode Payment Link Midtrans: setelah membayar di tab baru, pengguna menempel Order ID untuk diverifikasi server
  $('konfirmasi-order').classList.toggle('hidden', !ins.perlu_order_id);
  $('input-order-id').value = '';
  $('btn-buka-bayar').querySelector('span').textContent = ins.tombol || ins.judul || 'Buka Halaman Pembayaran';
  $('btn-buka-bayar').classList.toggle('hidden', !ins.url);
  $('status-bayar').textContent = 'Menunggu konfirmasi pembayaran...';
  bukaSub('sub-bayar');
  hentikanPantau();
  timerPantau = setInterval(pantauPembayaran, JEDA_PANTAU);
  timerHitung = setInterval(perbaruiHitungMundur, 1000);
  perbaruiHitungMundur();
}

$('btn-konfirmasi-order').addEventListener('click', konfirmasiPembayaran);

async function konfirmasiPembayaran() {
  const orderId = $('input-order-id').value.trim();
  if (!transaksi) return;
  if (!orderId) return notif('Tempel Order ID dari halaman pembayaran Midtrans dulu.', 'galat');
  try {
    await api(`/transaksi/${transaksi.id_transaksi}/konfirmasi`, { method: 'POST', body: { order_id: orderId } });
    $('status-bayar').textContent = 'Pembayaran terverifikasi, mengaktifkan Premium...';
    pantauPembayaran();
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat', 10000);
  }
}

function perbaruiHitungMundur() {
  if (!transaksi) return;
  const sisa = Math.max(0, Math.floor((new Date(transaksi.batas_waktu_bayar) - Date.now()) / 1000));
  $('hitung-mundur').textContent = fmtDurasi(sisa);
}

function hentikanPantau() {
  clearInterval(timerPantau);
  clearInterval(timerHitung);
  timerPantau = null;
  timerHitung = null;
}

async function pantauPembayaran() {
  if (!transaksi || !token) return hentikanPantau();
  perbaruiHitungMundur();
  try {
    const t = await api(`/transaksi/${transaksi.id_transaksi}`);
    if (t.status === 'menunggu') return;
    hentikanPantau();
    transaksi = null;
    if (subAktif === 'sub-bayar') tutupSub();
    if (t.status === 'berhasil') {
      notif(`Pembayaran berhasil. Premium aktif sampai ${fmtTanggal(t.premium_berakhir)}.`, 'sukses', 10000);
      muatKuota(); // label paket di header ikut diperbarui
    } else {
      notif(t.status === 'kedaluwarsa'
        ? 'Batas waktu pembayaran habis. Silakan buat pembayaran baru.'
        : 'Pembayaran gagal atau dibatalkan. Kamu bisa memilih metode lain.', 'peringatan', 10000);
    }
    muatPaket();
  } catch (err) {
    if (err.status === 401) hentikanPantau();
    // gangguan koneksi: dicoba lagi pada pemeriksaan berikutnya
  }
}

$('btn-buka-bayar').addEventListener('click', () => {
  if (transaksi?.instruksi?.url) chrome.tabs.create({ url: transaksi.instruksi.url });
});

$('btn-batal-bayar').addEventListener('click', async () => {
  if (!transaksi || !confirm('Batalkan pembayaran ini?')) return;
  try {
    await api(`/transaksi/${transaksi.id_transaksi}/batal`, { method: 'POST' });
    notif('Pembayaran dibatalkan.', 'info');
  } catch (err) {
    if (err.status !== 401 && err.status !== 409) notif(err.message, 'galat');
  }
  hentikanPantau();
  transaksi = null;
  tutupSub();
  muatPaket();
});

// Pengingat sebelum masa Premium berakhir (dikirim sekali oleh server).
async function cekPengingatPremium() {
  try {
    const l = await api('/langganan');
    if (l.pengingat)
      notif(`Premium kamu berakhir pada ${fmtTanggal(l.berakhir)}. Perpanjang di menu Upgrade agar fitur Premium tetap aktif.`, 'peringatan', 12000);
  } catch { /* tidak mengganggu pemakaian */ }
}

// ================= UC-08 Memori Jangka Panjang =================

let infoMemori = { premium: false, memori_aktif: false };

async function muatMemori() {
  try {
    const r = await api('/memori');
    infoMemori = r;
    $('sakelar-memori').checked = r.memori_aktif;
    // mengaktifkan khusus Premium; menonaktifkan selalu boleh
    $('sakelar-memori').disabled = !r.premium && !r.memori_aktif;

    const info = $('info-memori');
    info.replaceChildren();
    if (!r.premium) {
      info.append('Memori jangka panjang khusus Pengguna Premium. ',
        el('button', { class: 'tautan', onclick: () => bukaTab('tab-upgrade') }, 'Upgrade ke Premium'));
      if (r.butir.length) info.append(el('br'), 'Memori yang tersimpan tidak dipakai selama Premium tidak aktif, tetapi tetap bisa kamu hapus.');
    } else if (!r.memori_aktif) {
      info.textContent = 'Memori sedang nonaktif: AI tidak mencatat atau memakai memori.';
    }
    info.classList.toggle('hidden', !info.childNodes.length);

    $('jumlah-memori').textContent = `${r.butir.length} hal tersimpan`;
    $('btn-hapus-semua-memori').classList.toggle('hidden', !r.butir.length);
    if (!r.butir.length) {
      $('daftar-memori').replaceChildren(el('p', { class: 'kosong' }, 'Memori masih kosong.'));
      return;
    }
    $('daftar-memori').replaceChildren(el('div', { class: 'kartu daftar-kartu' }, ...r.butir.map(itemMemori)));
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

function itemMemori(m) {
  const item = el('div');
  const tampil = () => {
    item.className = 'item-memori';
    item.replaceChildren(
      el('span', { class: 'teks', title: `Dicatat ${fmtTanggal(m.dibuat_pada)}` }, m.isi_memori),
      infoMemori.premium ? el('button', { class: 'btn-ikon', title: 'Ubah', 'aria-label': 'Ubah memori', onclick: ubah }, ikon('pencil')) : null,
      el('button', { class: 'btn-ikon bahaya', title: 'Hapus', 'aria-label': 'Hapus memori', onclick: hapus }, ikon('trash')));
  };
  function ubah() {
    const isian = el('input', { type: 'text', maxlength: 500 });
    isian.value = m.isi_memori;
    isian.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') simpan(isian.value);
      if (e.key === 'Escape') tampil();
    });
    item.className = 'ubah-memori';
    item.replaceChildren(
      el('label', { class: 'bidang' }, 'Ubah memori', isian),
      el('div', { class: 'aksi' },
        el('button', { class: 'tautan redup', onclick: tampil }, 'Batal'),
        el('button', { class: 'btn utama', onclick: () => simpan(isian.value) }, 'Simpan')));
    isian.focus();
  }
  async function simpan(isi) {
    if (!isi.trim()) return notif('Isi memori tidak boleh kosong.', 'galat');
    try {
      await api(`/memori/${m.id_memori}`, { method: 'PUT', body: { isi_memori: isi } });
      m.isi_memori = isi.trim();
      tampil();
      notif('Memori diperbarui.', 'sukses');
    } catch (err) {
      if (err.status !== 401) notif(err.message, 'galat');
    }
  }
  async function hapus() {
    if (!confirm('Hapus butir memori ini?')) return;
    try {
      await api(`/memori/${m.id_memori}`, { method: 'DELETE' });
      notif('Memori dihapus.', 'sukses');
      muatMemori();
    } catch (err) {
      if (err.status !== 401) notif(err.message, 'galat');
    }
  }
  tampil();
  return item;
}

$('sakelar-memori').addEventListener('change', async (e) => {
  const aktif = e.target.checked;
  try {
    const r = await api('/memori/pengaturan', { method: 'PUT', body: { aktif } });
    notif(r.pesan + ' Berlaku pada sesi berikutnya.', 'sukses');
  } catch (err) {
    e.target.checked = !aktif;
    if (err.status !== 401) notif(err.message, 'galat');
  }
  muatMemori();
});

$('btn-hapus-semua-memori').addEventListener('click', async () => {
  if (!confirm('Hapus semua memori? Tindakan ini tidak bisa dibatalkan.')) return;
  try {
    const r = await api('/memori', { method: 'DELETE' });
    notif(r.pesan, 'sukses');
    muatMemori();
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
});

// ================= UC-03 Melihat Informasi Akun =================

async function muatAkun() {
  try {
    const a = await api('/akun');
    $('akun-avatar').textContent = inisial(a.nama);
    $('btn-avatar').textContent = inisial(a.nama);
    $('akun-nama').textContent = a.nama;
    $('akun-email').textContent = a.email;
    const premium = a.paket !== 'Free';
    const sisa = sisaBaca(a.batas_baca_layar, a.pemakaian_baca_layar);
    const baris = [
      ['Paket', el('span', { class: 'lencana' + (premium ? ' premium' : '') }, ...(premium ? [ikon('crown')] : []), a.paket)],
      ['Sisa kuota bicara', `${Math.floor(a.sisa_kuota_detik / 60)} mnt ${a.sisa_kuota_detik % 60} dtk`],
      ['Sisa pantau layar', sisa === null ? 'Tanpa batas' : `${sisa} dari ${a.batas_baca_layar}`],
      ['Kuota direset', fmtReset(a.reset_pada, ', ')],
      ['Masa berlaku Premium', a.premium_berakhir
        ? fmtTanggal(a.premium_berakhir)
        : el('button', { class: 'tautan garis', onclick: () => bukaTab('tab-upgrade') }, 'Upgrade')],
    ];
    $('info-akun').replaceChildren(...baris.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
    tampilPaket(a.paket);
  } catch (err) {
    if (err.status !== 401) notif(err.message, 'galat');
  }
}

// ================= UC-04 Menghapus Akun =================

$('form-hapus-akun').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!confirm('Akun dan seluruh data pribadimu akan dihapus permanen. Lanjutkan?')) return;
  const { password } = Object.fromEntries(new FormData(e.target));
  if (sesi.id) await akhiriSesi('hapus_akun');
  try {
    await api('/akun', { method: 'DELETE', body: { password }, cekSesi: false });
    e.target.reset();
    await keluarLokal();
    notif('Akunmu sudah dihapus.', 'sukses');
  } catch (err) {
    notif(err.message, 'galat');
  }
});

// ================= mulai =================

(async function init() {
  token = await bacaLokal('token');
  if (!token) return tampilView('view-masuk');
  await sinkronTertunda();
  masukApp();
})();

// Kebijakan Privasi: dibuka di tab baru dari halaman privasi.html yang dibundel di ekstensi
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-privasi]')) return;
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('privasi.html') });
});
