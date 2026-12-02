# Pengujian Suara VocaMate

Dokumen ini berisi pengujian perubahan pada suara standar (versi Free):

1. Suara standar dikurangi jadi dua: **Suara Perempuan** (Google Bahasa Indonesia) dan **Suara Laki-laki** (Microsoft Andika). Gadis dan Ardi dihapus karena hanya ada di Microsoft Edge; di Chrome keduanya terdengar sama dengan suara lain.
2. Bila suara yang dipilih tidak ada di peramban, dipakai suara pengganti dengan **jenis kelamin yang sama** (sebelumnya selalu jatuh ke Andika, jadi semua terdengar cowok).
3. **Mikrofon dimatikan selama AI bicara dengan suara standar** dan dinyalakan lagi 0,5 detik setelahnya, supaya suara AI dari speaker tidak tertangkap mikrofon lalu dikirim sebagai ucapan pengguna (gema).

## Pengujian White Box

Metode: **basis path testing**. Untuk setiap fungsi dibuat daftar titik keputusan, dihitung cyclomatic complexity V(G) = jumlah keputusan + 1, lalu dibuat satu test case untuk setiap jalur independen.

Semua test case di bawah dijalankan otomatis oleh [uji_suara.js](uji_suara.js). Skrip mengambil kode asli dari `Extension/sidepanel.js` dan menjalankannya dengan `speechSynthesis`, pengenal ucapan, dan jam tiruan.

### Cara menjalankan

Tidak perlu server, basis data, atau Chrome; cukup Node.js.

1. Buka terminal di folder proyek (`VocaMate`).
2. Jalankan:
   ```
   node Pengujian/uji_suara.js
   ```
3. Setiap test case tercetak `LULUS` atau `GAGAL`, diakhiri ringkasan `Hasil: N lulus, M gagal`.
4. Cocokkan dengan tabel di bawah. Bila ada `GAGAL`, pesan di bawahnya menyebut nilai yang diharapkan dan yang didapat.

Jalankan ulang setiap kali `pilihSuara`, `putarSuara`, `hentikanSuara`, `perluMendengar`, atau `bicaraPeramban` di `sidepanel.js` diubah.

Hasil terakhir: **36 lulus, 0 gagal.**

### B.1 `pilihSuara(kode)` — [sidepanel.js:686](../Extension/sidepanel.js#L686)

Memilih suara peramban untuk kode suara dari basis data.

```
         (1) cari nama yang cocok persis
              │
        ◇ D1 persis ada? ──ya──► [J1] return persis, nada 1
              │ tidak
        (2) indo = suara berbahasa Indonesia
              │
        ◇ D2 kode suara laki-laki? ──ya──► ◇ D3 ada suara laki-laki?
              │ tidak                          ├─ya──► [J2] laki, nada 1
              │                                └─tidak► [J3] indo[0], nada 0.5
        ◇ D4 ada suara bukan laki-laki? ──ya──► [J4] perempuan, nada 1
              │ tidak
        ◇ D5 ada suara Indonesia? ──ya──► [J5] indo[0], nada 1.5
              │ tidak
             [J6] undefined, nada 1
```

**V(G) = 5 keputusan + 1 = 6 jalur independen**

| Jalur | Kondisi | Input | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| J1 | D1 ya | Suara Chrome, kode "Google Bahasa Indonesia" | Google, nada 1 | ✅ |
| J2 | D1 tidak, D2 ya, D3 ya | Suara Chrome, kode "Microsoft Ardi Online" | Andika, nada 1 | ✅ |
| J3 | D1 tidak, D2 ya, D3 tidak | Hanya Google, kode "Microsoft Andika" | Google, nada 0.5 | ✅ |
| J4 | D1 tidak, D2 tidak, D4 ya | Suara Chrome, kode "Microsoft Gadis Online" | Google, nada 1 | ✅ |
| J5 | D1 tidak, D2 tidak, D4 tidak, D5 ya | Hanya Andika, kode "Google Bahasa Indonesia" | Andika, nada 1.5 | ✅ |
| J6 | D1 tidak, D2 tidak, D4 tidak, D5 tidak | Hanya Google US English | undefined, nada 1 | ✅ |

Uji tambahan: Edge (Suara Perempuan → Gadis), daftar suara kosong, `lang` berformat `id_ID` — semua ✅.

### B.2 `putarSuara(teks, kode, onSelesai)` — [sidepanel.js:707](../Extension/sidepanel.js#L707)

Memutar teks per kalimat. Terdiri dari tiga bagian: badan fungsi, `tuntas` (memanggil `onSelesai` sekali), dan pemantau (`setInterval` tiap 250 ms, cadangan bila Chrome tidak memanggil `onend`).

**Badan fungsi** — keputusan: D1 teks punya kalimat? (`match(...) || [teks]`), D2 suara ditemukan? (`if (suara)`). **V(G) = 3**

| Jalur | Kondisi | Input | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| P1 | D1 ya, D2 ya | "Halo. Apa kabar? Baik!\nOke" | 4 ujaran, voice terisi | ✅ |
| P2 | D2 tidak | Tanpa suara Indonesia | voice tidak diisi, lang "id-ID" | ✅ |
| P3 | D1 tidak | Teks kosong "" | Tetap 1 ujaran, tidak error | ✅ |

**`tuntas`** — keputusan: D1 sudah beres?, D2 masih giliran yang sama? **V(G) = 3**

| Jalur | Kondisi | Skenario | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| T1 | D1 ya | `onend` datang terlambat setelah pemantau memanggil `tuntas` | `onSelesai` tidak dipanggil dua kali | ✅ |
| T2 | D1 tidak, D2 ya | Suara selesai normal | `onSelesai` dipanggil tepat sekali | ✅ |
| T3 | D1 tidak, D2 tidak | `hentikanSuara()` lalu Chrome memicu `onend` | `onSelesai` tidak dipanggil | ✅ |

**Pemantau** — keputusan: D1 giliran sudah berganti?, D2 masih bicara?, D3 sudah mulai atau lewat 3 detik? **V(G) = 4**

| Jalur | Kondisi | Skenario | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| M1 | D1 ya | Suara dihentikan / diganti suara baru | Pemantau berhenti, `onSelesai` lama tidak dipanggil | ✅ |
| M2 | D1 tidak, D2 ya | Suara sedang diputar | Ditandai sudah mulai, menunggu | ✅ |
| M3 | D2 tidak, D3 ya | Suara selesai tetapi `onend` tidak dipanggil (bug Chrome); atau suara tidak pernah mulai > 3 dtk | `onSelesai` tetap dipanggil | ✅ |
| M4 | D2 tidak, D3 tidak | Suara belum mulai, < 3 dtk | Belum memanggil `onSelesai` | ✅ |

### B.3 `perluMendengar()` — [sidepanel.js:494](../Extension/sidepanel.js#L494)

Satu ekspresi dengan 4 kondisi (`sesi.id && !dijeda && !dibisukan && !tahanMic`). Diuji dengan **cakupan kondisi**: setiap kondisi dibuat salah satu per satu.

| ID | Kondisi | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| K1 | Semua terpenuhi | true | ✅ |
| K2 | `sesi.id` null (sesi berakhir) | false | ✅ |
| K3 | `dijeda` | false | ✅ |
| K4 | `dibisukan` | false | ✅ |
| K5 | `tahanMic` (AI sedang bicara) | false | ✅ |

### B.4 `bicaraPeramban(teks, kode, selesai)` — [sidepanel.js:920](../Extension/sidepanel.js#L920)

Mematikan mic, memutar suara, lalu menyalakan mic 500 ms setelah selesai. Keputusan di timer: D1 `tahanMic` masih milik giliran ini?, D2 `perluMendengar()`? **V(G) = 3**

| Jalur | Kondisi | Skenario | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| B1 | D1 tidak | Jawaban baru datang < 500 ms setelah jawaban sebelumnya selesai | Timer lama **tidak** membuka mic | ✅ |
| B2 | D1 ya, D2 ya | Suara selesai normal | Mic menyala lagi tepat 500 ms kemudian | ✅ |
| B3 | D1 ya, D2 tidak | Dibisukan saat AI bicara | Setelah AI selesai mic tetap mati | ✅ |

Uji tambahan: mic di-abort saat AI mulai bicara, restart otomatis Chrome tidak menyalakan mic, bug `onend` Chrome, jeda dan akhiri sesi di tengah jawaban — semua ✅.

### Ringkasan white box

| Fungsi | V(G) | Jalur diuji | Cakupan |
|---|---|---|---|
| `pilihSuara` | 6 | 6 | 100% |
| `putarSuara` (badan) | 3 | 3 | 100% |
| `putarSuara` (`tuntas`) | 3 | 3 | 100% |
| `putarSuara` (pemantau) | 4 | 4 | 100% |
| `perluMendengar` | — | 5 kondisi | 100% kondisi |
| `bicaraPeramban` | 3 | 3 | 100% |

### Keterbatasan

- White box memakai peramban tiruan, jadi membuktikan **logika** kode, bukan perilaku mikrofon/speaker sungguhan. Itu sudah dicek lewat pengujian black box.
- Status di layar berubah ke "mendengarkan" 0,5 detik sebelum mic benar-benar menyala. Kata pertama yang diucapkan tepat setelah AI selesai bisa tidak tertangkap.
- Suara standar tidak bisa disela dengan bicara (konsekuensi mic dimatikan); pakai tombol Jeda.
- Gema pada suara Premium belum diubah.
