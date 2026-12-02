# Condensa-Cool — Monitoring v1.0

Web monitoring mandiri untuk ESP32 dan ThingsBoard. Antarmuka berbahasa Indonesia, responsif, tanpa dependensi runtime npm tambahan.

## Fitur

- Ringkasan suhu dinding, suhu udara, kelembapan, air tangki, dan status pompa.
- Grafik per parameter dan pilihan rentang waktu.
- Riwayat dari ThingsBoard, filter validasi, paginasi, dan ekspor CSV.
- Validasi rentang/nilai serta timestamp per sensor, pompa, dan mode.
- Status aliran berdasarkan flag ESP32 dan catatan kondisi sesi.
- Mode demo yang diberi label, terpisah dari data perangkat.
- Tombol operator untuk menghentikan pompa sementara dan mengembalikannya ke otomatis.
- Backend pembacaan ThingsBoard dan perintah RPC dengan kredensial server.
- Sesi operator bertanda tangan melalui cookie HttpOnly.
- Backend Vercel Function dan firmware ESP32 V16 yang disertakan.

## Jalankan

Gunakan Node.js 22+. Tidak diperlukan npm install.

~~~sh
cp .env.example .env.local
npm run dev
~~~

Isi konfigurasi pada .env.local untuk membaca data nyata. Tanpa konfigurasi, mode demo tetap tersedia. Baca docs/DEPLOY_VERCEL.md untuk konfigurasi dan deployment lengkap.

## Struktur

- public/: frontend dan berkas unduh.
- server/core.mjs: API ThingsBoard dan sesi operator.
- server/dev.mjs: server pengembangan.
- api/index.mjs: adapter Vercel.
- scripts/build-vercel.mjs: menyiapkan aset Vercel; API dibangun oleh Vercel Function.
- tests/: pengujian model, data, protokol, server, dan adapter Vercel.

## Periksa

~~~sh
npm test
npm run check
npm run build
~~~

Build Vercel menghasilkan vercel-public/. Folder api/ dan server/ harus ikut di-deploy.

## Batasan

Satu perangkat dan satu kata sandi operator untuk proyek ini. Web dapat menghentikan pompa secara manual; stop tersebut terkunci di ESP32 sampai operator menekan **Aktifkan otomatis**. Kontrol suhu dan pengaman tetap berjalan di perangkat. Data historis tetap tersimpan pada ThingsBoard; UI meminta maksimal 2.000 titik per key per rentang dan memperingatkan jika batas tercapai.

Koneksi ke ThingsBoard pengguna dan ESP32 fisik belum diverifikasi karena detail akun/perangkat belum diberikan. Firmware V16 telah dikompilasi untuk ESP32; koneksi fisik/ThingsBoard pengguna belum diverifikasi.

Demo adalah data buatan untuk menguji UI. Tidak ada data palsu yang dikirim ke ThingsBoard atau ditampilkan sebagai pengukuran perangkat.

## Artifact

Panduan deployment: docs/DEPLOY_VERCEL.md.
Ringkasan pengujian dan penerimaan: docs/VALIDASI_FINAL.md.
Firmware: public/downloads/CondensaCool_V16_SENSOR_DINDING.zip.

V16: persen tangki tampil — sampai ukuran kosong/penuh diisi. Kontrol pompa pada alat mengikuti suhu dinding, kecuali operator mengaktifkan stop manual dari web atau Serial.
