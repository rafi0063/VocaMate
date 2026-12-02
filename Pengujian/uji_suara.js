// Uji white-box untuk pilihSuara, putarSuara, hentikanSuara, bicaraPeramban (Extension/sidepanel.js).
// Potongan kode asli diambil dari file lalu dijalankan di vm dengan peramban tiruan dan jam tiruan.
// Jalankan dari folder proyek: node Pengujian/uji_suara.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'Extension', 'sidepanel.js'), 'utf8');

function potong(awal, akhir) {
  const i = src.indexOf(awal);
  const j = src.indexOf(akhir, i + 1);
  if (i < 0 || j < 0) throw new Error('penanda tidak ketemu: ' + awal);
  return src.slice(i, j);
}
const kode = [
  potong('// sesi.tahanMic', 'function dengarkan()'),
  potong('let daftarSuara = [];', '// ---------- suara ekspresif dari server'),
  potong('let suaraAI = null;', '// AudioContext dibuat'),
  potong('const JEDA_BUKA_MIC', '// ---------- kontrol sesi'),
  'this.perluMendengar = perluMendengar;', // const tidak otomatis terlihat dari luar vm
].join('\n');

function buatLingkungan(suara) {
  // jam & timer tiruan
  let sekarang = 1_000_000, idTimer = 0;
  const timer = new Map();
  const jalan = (ms) => {
    const target = sekarang + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of timer) if (t.waktu <= target && (!next || t.waktu < next[1].waktu)) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      sekarang = t.waktu;
      if (t.ulang) t.waktu += t.ulang; else timer.delete(id);
      t.fn();
    }
    sekarang = target;
  };
  // speechSynthesis tiruan
  const ss = {
    antrian: [], dibatalkan: 0,
    get speaking() { return this.antrian.length > 0; },
    get pending() { return this.antrian.length > 1; },
    getVoices: () => suara,
    addEventListener() {},
    speak(u) { this.antrian.push(u); },
    cancel() { this.dibatalkan++; this.antrian = []; },
    // selesai bicara; tanpaOnend meniru bug Chrome yang tidak memanggil onend
    selesai(tanpaOnend) { const a = this.antrian; this.antrian = []; if (!tanpaOnend) a.forEach((u) => u.onend?.()); },
  };
  const log = [];
  const ctx = {
    speechSynthesis: ss,
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    setTimeout: (fn, ms) => { timer.set(++idTimer, { fn, waktu: sekarang + ms }); return idTimer; },
    setInterval: (fn, ms) => { timer.set(++idTimer, { fn, waktu: sekarang + ms, ulang: ms }); return idTimer; },
    clearInterval: (id) => timer.delete(id),
    Date: { now: () => sekarang },
    URL: { revokeObjectURL() {} },
    sesi: { id: 7, dijeda: false, dibisukan: false },
    pengenal: { abort: () => log.push('abort') },
    dengarkan: () => log.push('dengarkan'),
    hapusSementara: () => log.push('hapusSementara'),
  };
  vm.createContext(ctx);
  vm.runInContext(kode, ctx);
  return { ctx, ss, log, jalan, jumlahTimer: () => timer.size };
}

let lulus = 0, gagal = 0;
function uji(nama, fn) {
  try { fn(); lulus++; console.log('  LULUS  ' + nama); }
  catch (e) { gagal++; console.log('  GAGAL  ' + nama + '\n         ' + e.message); }
}
const sama = (a, b, ket = '') => { if (a !== b) throw new Error(`${ket} diharapkan ${JSON.stringify(b)}, didapat ${JSON.stringify(a)}`); };

const V = (name, lang = 'id-ID') => ({ name, lang });
const andika = V('Microsoft Andika - Indonesian (Indonesia)');
const googleId = V('Google Bahasa Indonesia');
const googleEn = V('Google US English', 'en-US');
const ardi = V('Microsoft Ardi Online (Natural) - Indonesian (Indonesia)');
const gadis = V('Microsoft Gadis Online (Natural) - Indonesian (Indonesia)');
const CHROME = [andika, googleEn, googleId];
const EDGE = [andika, ardi, gadis];

console.log('\n[1] pilihSuara');
const pilih = (daftar, k) => buatLingkungan(daftar).ctx.pilihSuara(k);
uji('Chrome: Suara Perempuan -> Google', () => sama(pilih(CHROME, 'Google Bahasa Indonesia').suara, googleId));
uji('Chrome: Suara Laki-laki -> Andika', () => sama(pilih(CHROME, 'Microsoft Andika').suara, andika));
uji('Chrome: cadangan Gadis (Premium) -> Google, bukan Andika', () => {
  const r = pilih(CHROME, 'Microsoft Gadis Online'); sama(r.suara, googleId); sama(r.nada, 1, 'nada');
});
uji('Chrome: cadangan Ardi (Premium) -> Andika nada normal', () => {
  const r = pilih(CHROME, 'Microsoft Ardi Online'); sama(r.suara, andika); sama(r.nada, 1, 'nada');
});
uji('Chrome: kode "id-ID" -> suara perempuan', () => sama(pilih(CHROME, 'id-ID').suara, googleId));
uji('Edge: Suara Perempuan (Google tidak ada) -> Gadis', () => sama(pilih(EDGE, 'Google Bahasa Indonesia').suara, gadis));
uji('Edge: cadangan Ardi -> Ardi asli', () => sama(pilih(EDGE, 'Microsoft Ardi Online').suara, ardi));
uji('Hanya Andika: Suara Perempuan -> Andika nada 1.5', () => {
  const r = pilih([andika], 'Google Bahasa Indonesia'); sama(r.suara, andika); sama(r.nada, 1.5, 'nada');
});
uji('Hanya Google: Suara Laki-laki -> Google nada 0.5', () => {
  const r = pilih([googleId], 'Microsoft Andika'); sama(r.suara, googleId); sama(r.nada, 0.5, 'nada');
});
uji('Tanpa suara Indonesia: tidak error, suara undefined', () => {
  const r = pilih([googleEn], 'Google Bahasa Indonesia'); sama(r.suara, undefined); sama(r.nada, 1, 'nada');
});
uji('Daftar suara masih kosong (belum dimuat): tidak error', () => sama(pilih([], 'Microsoft Andika').suara, undefined));
uji('lang memakai garis bawah (id_ID) tetap dikenali', () => sama(pilih([V('Andika X', 'id_ID')], 'id-ID').suara.name, 'Andika X'));

console.log('\n[2] putarSuara');
uji('Teks dipecah per kalimat', () => {
  const L = buatLingkungan(CHROME);
  L.ctx.putarSuara('Halo. Apa kabar? Baik!\nOke', 'Microsoft Andika');
  sama(L.ss.antrian.map((u) => u.text).join('|'), 'Halo.|Apa kabar?|Baik!|Oke');
});
uji('Properti ujaran: voice, lang, pitch', () => {
  const L = buatLingkungan([andika]);
  L.ctx.putarSuara('Hai.', 'Google Bahasa Indonesia');
  const u = L.ss.antrian[0]; sama(u.voice, andika); sama(u.lang, 'id-ID'); sama(u.pitch, 1.5);
});
uji('Normal: onend -> onSelesai tepat sekali, pemantau berhenti', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu. Dua.', 'Microsoft Andika', () => n++);
  L.jalan(300); L.ss.selesai(); L.jalan(2000);
  sama(n, 1, 'jumlah onSelesai'); sama(L.jumlahTimer(), 0, 'timer tersisa');
});
uji('Bug Chrome (onend tidak dipanggil): pemantau tetap memanggil onSelesai', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu.', 'Microsoft Andika', () => n++);
  L.jalan(300); L.ss.selesai(true); L.jalan(300);
  sama(n, 1);
});
uji('Suara tidak pernah mulai: onSelesai setelah ~3 detik', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu.', 'Microsoft Andika', () => n++);
  L.ss.antrian = []; // speak gagal diam-diam
  L.jalan(2900); sama(n, 0, 'sebelum 3 dtk'); L.jalan(500); sama(n, 1, 'setelah 3 dtk');
});
uji('Dihentikan (hentikanSuara): onSelesai tidak dipanggil, pemantau berhenti', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu.', 'Microsoft Andika', () => n++);
  L.jalan(300); L.ctx.hentikanSuara(); L.jalan(5000);
  sama(n, 0); sama(L.jumlahTimer(), 0, 'timer tersisa');
});
uji('Diganti putarSuara baru: onSelesai lama tidak dipanggil', () => {
  const L = buatLingkungan(CHROME); const urut = [];
  L.ctx.putarSuara('Lama.', 'Microsoft Andika', () => urut.push('lama'));
  L.jalan(300);
  L.ctx.putarSuara('Baru.', 'Microsoft Andika', () => urut.push('baru'));
  L.jalan(300); L.ss.selesai(); L.jalan(1000);
  sama(urut.join(','), 'baru');
});

uji('Tanpa suara Indonesia: voice tidak diisi, lang id-ID', () => {
  const L = buatLingkungan([googleEn]);
  L.ctx.putarSuara('Hai.', 'Google Bahasa Indonesia');
  const u = L.ss.antrian[0]; sama('voice' in u, false, 'voice diisi'); sama(u.lang, 'id-ID');
});
uji('Teks tanpa kalimat (kosong): tetap satu ujaran, tidak error', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('', 'Microsoft Andika', () => n++);
  sama(L.ss.antrian.length, 1, 'jumlah ujaran');
  L.jalan(300); L.ss.selesai(); sama(n, 1, 'onSelesai');
});
uji('onend datang terlambat setelah pemantau: onSelesai tidak dobel', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu.', 'Microsoft Andika', () => n++);
  L.jalan(300); const u = L.ss.antrian[0];
  L.ss.selesai(true); L.jalan(300); u.onend(); // pemantau duluan, onend menyusul
  sama(n, 1);
});
uji('cancel() memicu onend (perilaku Chrome): onSelesai tidak dipanggil', () => {
  const L = buatLingkungan(CHROME); let n = 0;
  L.ctx.putarSuara('Satu.', 'Microsoft Andika', () => n++);
  const u = L.ss.antrian[0];
  L.ctx.hentikanSuara(); u.onend(); L.jalan(1000);
  sama(n, 0);
});

console.log('\n[3] perluMendengar (cakupan kondisi)');
for (const [ket, ubah, harap] of [
  ['semua kondisi terpenuhi -> true', {}, true],
  ['sesi.id null -> false', { id: null }, false],
  ['dijeda -> false', { dijeda: true }, false],
  ['dibisukan -> false', { dibisukan: true }, false],
  ['tahanMic -> false', { tahanMic: 3 }, false],
]) uji(ket, () => {
  const L = buatLingkungan(CHROME); Object.assign(L.ctx.sesi, ubah);
  sama(!!L.ctx.perluMendengar(), harap);
});

console.log('\n[4] bicaraPeramban (mikrofon ditahan)');
function mulaiBicara(L, teks = 'Halo. Apa kabar?') {
  let selesai = 0;
  L.ctx.bicaraPeramban(teks, 'Microsoft Andika', () => selesai++);
  return () => selesai;
}
uji('Saat AI bicara: pengenal di-abort, perluMendengar false', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L);
  sama(L.log.includes('abort'), true, 'abort'); sama(!!L.ctx.perluMendengar(), false, 'perluMendengar');
});
uji('Restart otomatis Chrome (onend pengenal) tidak menyalakan mic saat AI bicara', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L); L.jalan(300);
  sama(!!L.ctx.perluMendengar(), false);
});
uji('Selesai bicara: selesai() langsung, mic menyala lagi setelah 500 ms', () => {
  const L = buatLingkungan(CHROME); const s = mulaiBicara(L);
  L.jalan(300); L.ss.selesai();
  sama(s(), 1, 'selesai()'); sama(L.log.includes('dengarkan'), false, 'belum dengarkan');
  L.jalan(499); sama(L.log.includes('dengarkan'), false, 'di 499 ms');
  L.jalan(1); sama(L.log.filter((x) => x === 'dengarkan').length, 1, 'di 500 ms');
  sama(L.ctx.sesi.tahanMic, 0, 'tahanMic');
});
uji('Bug Chrome onend: mic tetap menyala lagi', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L);
  L.jalan(300); L.ss.selesai(true); L.jalan(1000);
  sama(L.log.includes('dengarkan'), true);
});
uji('Dijeda saat AI bicara: tidak ada selesai(), mic tidak dinyalakan timer', () => {
  const L = buatLingkungan(CHROME); const s = mulaiBicara(L);
  L.jalan(300); L.ctx.sesi.dijeda = true; L.ctx.hentikanSuara(); L.jalan(5000);
  sama(s(), 0, 'selesai()'); sama(L.log.includes('dengarkan'), false, 'dengarkan'); sama(L.ctx.sesi.tahanMic, 0, 'tahanMic');
});
uji('Dibisukan saat AI bicara: setelah selesai mic tetap mati', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L);
  L.jalan(300); L.ctx.sesi.dibisukan = true; L.ss.selesai(); L.jalan(1000);
  sama(L.log.includes('dengarkan'), false); sama(L.ctx.sesi.tahanMic, 0, 'tahanMic dilepas');
});
uji('Sesi diakhiri saat AI bicara: mic tidak dinyalakan', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L);
  L.jalan(300); L.ctx.sesi.id = null; L.ctx.hentikanSuara(); L.jalan(2000);
  sama(L.log.includes('dengarkan'), false);
});
uji('Jawaban baru dalam 500 ms: timer jawaban lama tidak membuka mic', () => {
  const L = buatLingkungan(CHROME); mulaiBicara(L, 'Pertama.');
  L.jalan(300); L.ss.selesai(); L.jalan(200);
  mulaiBicara(L, 'Kedua.'); L.jalan(400); // timer pertama jatuh tempo di sini
  sama(L.log.includes('dengarkan'), false, 'mic terbuka saat jawaban kedua');
  sama(!!L.ctx.perluMendengar(), false);
  L.ss.selesai(); L.jalan(600); sama(L.log.includes('dengarkan'), true, 'setelah jawaban kedua');
});

console.log(`\nHasil: ${lulus} lulus, ${gagal} gagal`);
process.exitCode = gagal ? 1 : 0;
