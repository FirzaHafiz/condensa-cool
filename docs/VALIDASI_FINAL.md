# Validasi Condensa-Cool v1.0

Tanggal: 21 November 2026.

## Lingkup akhir

Monitoring web mandiri dengan ThingsBoard sebagai penyimpan telemetry. Paket ekspor ini menyertakan frontend dan Vercel Function. Deployment ke akun Vercel pengguna belum dilakukan.

## Pengujian otomatis

75 tes Node.js mencakup:

- Rentang sensor, tipe salah, nilai 0, null/NaN, timestamp rusak/lama/masa depan.
- Status pompa dan mode memiliki timestamp sendiri.
- Histeresis dan pengaman simulasi.
- Respons ThingsBoard, konversi tipe, pemetaan key dan kode kegagalan.
- Kredensial tidak muncul pada respons publik atau URL permintaan.
- Sesi operator bertanda tangan, perubahan password, cookie, waktu kedaluwarsa, logout.
- Pemeriksaan origin login/logout, metode/endpoint, pembatasan percobaan.
- Tujuan upstream hanya berasal dari konfigurasi server.
- Riwayat dibatasi rentang/limit, deduplikasi, data parsial, CSV yang aman.
- Routing adapter Vercel untuk endpoint API.

Paket ekspor Vercel diperiksa ulang: npm test (75/75), npm run check, dan npm run build berhasil. Output statis vercel-public siap; backend memakai api/index.mjs.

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

Respons protokol di browser memakai fixture lokal. Tidak ada klaim koneksi nyata ke ThingsBoard pengguna, pengendalian pompa fisik, atau pengukuran lapangan. Pengujian end-to-end perangkat memerlukan konfigurasi ThingsBoard yang sebenarnya. Firmware V16 disertakan dalam unduhan. Firmware tersebut telah dikompilasi untuk ESP32; koneksi akun ThingsBoard dan alat fisik pengguna belum diverifikasi.

Pembatasan percobaan login berbasis memori per instance; deployment publik tetap memerlukan perlindungan trafik dari platform. Versi ini menyediakan satu kata sandi operator, bukan manajemen akun multiuser.

Paket unduh sudah mengarah ke firmware V16, bukan paket rangkaian awal. Kalibrasi persentase tangki masih diperlukan untuk menampilkan level_pct; field invalid tetap ditandai pada UI, tidak dibuat menjadi nol palsu. Browser QA di atas berasal dari versi tampilan sebelum perubahan label/tautan ekspor ini; pemeriksaan browser baru tidak dilakukan untuk paket ekspor.
