// Side panel tidak dapat menampilkan dialog izin mikrofon, jadi izin diminta
// sekali dari tab ini (FR-03). Setelah diberikan, izin berlaku untuk seluruh ekstensi.
const pesan = document.getElementById('pesan-izin');
const langkah = document.getElementById('langkah-izin');
const tombol = document.getElementById('btn-izin');

async function mintaIzin() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop()); // mikrofon langsung dimatikan lagi
    pesan.textContent = 'Izin mikrofon sudah diberikan. Tab ini akan ditutup; kembali ke panel VocaMate lalu klik "Mulai Bicara".';
    pesan.classList.add('berhasil');
    langkah.hidden = true;
    tombol.hidden = true;
    setTimeout(() => window.close(), 2000);
  } catch {
    pesan.textContent = 'Izin mikrofon ditolak. Ikuti langkah di bawah, lalu klik "Minta izin lagi".';
    pesan.classList.remove('berhasil');
    langkah.hidden = false;
    tombol.hidden = false;
  }
}

tombol.addEventListener('click', mintaIzin);
mintaIzin();
