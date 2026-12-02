# Sprint software monitoring Condensa-Cool — versi final v1.0

21 November 2026.

## Checklist implementasi

- [x] Skema Wokwi ESP32 sebagai gambaran rangkaian.
- [x] Dashboard responsif dengan navigasi ringkasan, riwayat, sensor, dan pengaturan.
- [x] Suhu dinding dan suhu udara.
- [x] Kelembapan udara.
- [x] Persentase air tangki.
- [x] Status sensor dan pompa; status tidak diketahui bila data hilang.
- [x] Validasi pembacaan tidak valid dan timestamp per parameter.
- [x] Pengujian data simulasi dan respons backend tiruan.
- [x] Backend ThingsBoard, login operator, serta konfigurasi Vercel.
- [x] Riwayat ThingsBoard, filter, paginasi, dan CSV.

75 tes otomatis lulus. Baca docs/VALIDASI_FINAL.md pada source untuk lingkup pengujian.

## Masih memerlukan perangkat/akun pengguna

- Konfigurasi ThingsBoard server, Device ID, API key/JWT.
- Deployment ke akun Vercel pengguna.
- Uji pembacaan end-to-end dari ESP32 fisik.
- Compile dan pengujian tambahan MQTT pada rangkaian sebenarnya.

Checklist ini adalah laporan implementasi; kartu Trello tidak diubah otomatis.
