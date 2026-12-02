# Validasi Condensa-Cool v1.0

Tanggal: 21 November 2026.

## Lingkup akhir

Monitoring web mandiri dengan ThingsBoard sebagai penyimpan telemetry. Paket ekspor ini menyertakan frontend dan Vercel Function. Deployment ke akun Vercel pengguna belum dilakukan.

## Pengujian otomatis

86 tes Node.js mencakup:

- Rentang sensor, tipe salah, nilai 0, null/NaN, timestamp rusak/lama/masa depan.
- Status pompa dan mode memiliki timestamp sendiri.
- Histeresis dan pengaman simulasi.
- Respons ThingsBoard, konversi tipe, pemetaan key dan kode kegagalan.
- Kredensial tidak muncul pada respons publik atau URL permintaan.
- Sesi operator bertanda tangan, perubahan password, cookie, waktu kedaluwarsa, logout.
- Pemeriksaan origin login/logout, metode/endpoint, pembatasan percobaan.
- Perintah pompa: sesi wajib, origin sama, JSON boolean, RPC satu arah ke Device ID server, serta penerjemahan 401/403/404/429/504 tanpa membocorkan kredensial.
- Tujuan upstream hanya berasal dari konfigurasi server.
- Riwayat dibatasi rentang/limit, deduplikasi, data parsial, CSV yang aman.
- Routing adapter Vercel untuk endpoint API.

Paket ekspor Vercel diperiksa ulang: npm test (86/86), npm run check, dan npm run build berhasil. Output statis vercel-public siap; backend memakai api/index.mjs.

## Pengujian browser

- Empat kartu, grafik, navigasi empat halaman, paginasi riwayat.
- Mode demo normal, air rendah, sensor invalid, flow fault, data terlambat.
- CSV berhasil diunduh: 840 titik simulasi, timestamp UTC, label sumber.
- Respons backend tiruan normal: 36,2°C, 28,5°C, RH67%, level72%, pump false, mode MANUAL.
- Satu timestamp suhu lama: wall —, sensor lain tetap valid, status pompa tetap dari telemetry.
- Payload kosong: 0/4 valid, status pompa belum diketahui.
- Kegagalan kredensial upstream: banner masalah koneksi.
- Operator belum masuk: dialog login ditampilkan; field password bertipe password.
- Layar ponsel: viewport375px, scrollWidth375px pada ringkasan, riwayat, pengaturan. Tabel mempunyai area gulir sendiri.

## Batas verifikasi

Respons protokol di browser memakai fixture lokal. Tidak ada klaim koneksi nyata ke ThingsBoard pengguna, pengendalian pompa fisik, atau pengukuran lapangan. Perintah RPC diuji dengan fetcher tiruan; ThingsBoard dan ESP32 fisik pengguna belum diuji. Pengujian end-to-end perangkat memerlukan konfigurasi ThingsBoard yang sebenarnya. Firmware V16 disertakan dalam unduhan dan telah dikompilasi ulang untuk ESP32.

Pembatasan percobaan login berbasis memori per instance; deployment publik tetap memerlukan perlindungan trafik dari platform. Versi ini menyediakan satu kata sandi operator, bukan manajemen akun multiuser.

Paket unduh sudah mengarah ke firmware V16, bukan paket rangkaian awal. Kalibrasi persentase tangki masih diperlukan untuk menampilkan level_pct; field invalid tetap ditandai pada UI, tidak dibuat menjadi nol palsu. Browser QA di atas berasal dari versi tampilan sebelum tombol stop manual ditambahkan; tombol tersebut belum diuji pada browser dengan perangkat nyata.
