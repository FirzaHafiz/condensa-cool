# Deploy Condensa-Cool ke Vercel

Paket ekspor Vercel, 21 November 2026. Firmware alat yang disertakan: V16 sensor dinding.

Aplikasi ini adalah web mandiri. ESP32 mengirim telemetry ke ThingsBoard; backend web membaca ThingsBoard; browser hanya mengakses backend web sendiri. Kredensial ThingsBoard tidak dimasukkan pada halaman dashboard.

## Isi paket

- public/: antarmuka, model data, dan berkas unduh.
- server/core.mjs: API ThingsBoard dan sesi operator.
- api/index.mjs: adapter Vercel Function.
- vercel.json: build output dan routing API.
- .env.example: nama konfigurasi yang dibutuhkan.
- tests/: pengujian model, adapter ThingsBoard, backend, histori, dan routing Vercel.
- scripts/: build Vercel.
- public/downloads/: firmware ESP32 V16.
- README.md: cara menjalankan dan batasan.

## Jalankan di komputer

Gunakan Node.js 22 atau lebih baru. Aplikasi tidak memerlukan library npm tambahan.

1. Ekstrak ZIP dan buka folder proyek.
2. Salin .env.example menjadi .env.local.
3. Isi konfigurasi pada salinan lokal; jangan unggah .env.local ke Git.
4. Jalankan:

~~~sh
npm run dev
~~~

Buka alamat yang ditampilkan terminal, biasanya http://localhost:3000.

Tanpa konfigurasi ThingsBoard, aplikasi menampilkan keadaan belum terhubung dan tombol **Coba mode demo**. Aplikasi tidak diam-diam menampilkan angka demo sebagai data perangkat.

## Konfigurasi environment

| Nama | Isi |
|---|---|
| THINGSBOARD_URL | URL dasar HTTPS server ThingsBoard, tanpa /api atau path |
| THINGSBOARD_DEVICE_ID | UUID perangkat, bukan device access token |
| THINGSBOARD_API_KEY | API key akun yang berizin membaca telemetry dan mengirim RPC satu arah ke perangkat |
| THINGSBOARD_JWT | Alternatif API key untuk server yang menggunakan JWT |
| DASHBOARD_PASSWORD | Kata sandi operator web, minimal 12 karakter |
| SESSION_SECRET | Nilai acak minimal 32 karakter untuk menandatangani sesi |
| DEVICE_NAME | Nama alat yang ditampilkan, misalnya Condensa-Cool CC-01 |
| THINGSBOARD_KEY_MAP | Opsional: JSON pemetaan key jika nama pada firmware berbeda |

Isi salah satu API key atau JWT. Jika keduanya diisi, API key dipakai. JWT yang kedaluwarsa harus diperbarui pada hosting. API key tersedia pada ThingsBoard 4.3+. Akun ini memerlukan izin baca telemetry dan izin mengirim RPC ke perangkat. Tanpa izin RPC, tombol pompa mengembalikan pesan bahwa ThingsBoard menolak perintah; pembacaan data tetap berjalan.

Buat SESSION_SECRET pada komputer Anda:

~~~sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
~~~

Jangan gunakan nama environment yang diawali NEXT_PUBLIC_ atau VITE_ untuk rahasia. Jangan menaruh device access token, API key, password operator, atau signing secret di source frontend.

Contoh pemetaan bila firmware menggunakan wall_c dan air_c:

~~~json
{"wall_C":"wall_c","air_C":"air_c","humidity_pct":"humidity_pct","level_pct":"level_pct","pump":"pump","mode":"mode","flow_fault":"flow_fault","operator_stop":"operator_stop"}
~~~

## Deploy melalui Vercel

1. Buat repository Git Anda dan unggah seluruh source hasil ekstrak. Pertahankan folder api/, server/, public/, scripts/, package.json, dan vercel.json.
2. Impor repository pada Vercel.
3. Gunakan preset **Other**. vercel.json mengatur build dan output:
   - Build Command: node scripts/build-vercel.mjs
   - Output Directory: vercel-public
4. Tambahkan environment pada Project Settings → Environment Variables. Tandai rahasia sebagai sensitive jika opsi tersedia.
5. Deploy. Setelah mengubah environment, lakukan redeploy agar konfigurasi dipakai deployment baru.
6. Buka web, klik **Masuk**, lalu gunakan DASHBOARD_PASSWORD.
7. Cocokkan pembacaan dengan Latest telemetry ThingsBoard.

Jangan hanya mengunggah isi public/ sebagai static site. Pembacaan ThingsBoard memerlukan backend API yang ikut disertakan dalam source.

Deployment ke akun Vercel Anda belum dilakukan pada sesi pembuatan ini. Source dan konfigurasi sudah disiapkan, adapter diuji secara lokal, dan versi aplikasi dipublikasikan melalui hosting preview proyek yang tersedia.

## Data ESP32

Key bawaan:

~~~json
{"wall_C":35.0,"air_C":29.0,"humidity_pct":65.0,"level_pct":74.4,"pump":true,"mode":"AUTO","flow_fault":false,"operator_stop":false}
~~~

- ESP32 menggunakan **device access token** saat mengirim data ke ThingsBoard.
- Backend web menggunakan **API key/JWT akun** saat membaca data.
- Operator masuk memakai **DASHBOARD_PASSWORD** milik web. Ketiga kredensial ini berbeda.

Firmware V16 tersedia di public/downloads/. Relay GPIO4 HIGH aktif; kontrol pompa mengikuti DS18B20 dinding ON31°C/OFF26°C. DHT22 dan level air hanya monitoring.

V16 mengirim level_pct="invalid" sampai jarak kosong/penuh untuk persen diukur. Suhu, kelembapan dan perintah pompa tetap ditampilkan; kartu persen tampil — dan diberi status tidak valid. Ini tidak menghentikan kontrol pompa alat. Jarak mentah tersedia pada distance_cm di ThingsBoard. Mode demo menggunakan data buatan untuk menguji UI, bukan mengendalikan alat.

## Perilaku dashboard

- Pembacaan terbaru: polling setiap 5 detik setelah request sebelumnya selesai.
- Timestamp setiap sensor, pompa, dan mode diperiksa terpisah.
- Pembacaan lebih tua dari 15 detik atau lebih dari 5 detik di masa depan ditolak untuk indikator aktif.
- Angka di luar rentang, kosong, atau bukan angka tampil sebagai —.
- Pompa tanpa status segar tampil **Belum diketahui**, bukan diasumsikan mati.
- Gangguan jaringan tidak membuat web berpindah ke demo.
- Mode perangkat tetap mengontrol pompa dari suhu dinding. Operator dapat menekan **Matikan pompa** untuk stop terkunci; pompa tidak menyala otomatis sampai **Aktifkan otomatis** ditekan.
- Stop manual disimpan di NVS ESP32, jadi tetap berlaku setelah perangkat restart. Perintah dikirim sebagai RPC satu arah melalui backend dan baru dianggap berhasil setelah telemetri `operator_stop` berikutnya diterima.
- Tombol manual hanya aktif setelah telemetri `operator_stop` terbaru diterima. Saat perangkat offline atau data sudah lama, tombol menampilkan **Menunggu data perangkat** dan tidak mengirim perintah.
- Pengaman dan kontrol suhu tetap berjalan di ESP32. Jika perangkat offline atau API key tidak berizin RPC, web menampilkan pesan dan tidak mengklaim pompa sudah berubah.

## Riwayat dan CSV

Riwayat dibaca dari ThingsBoard untuk 15 menit, 1 jam, 6 jam, atau 24 jam terakhir. Web meminta paling banyak 2.000 titik per key. Jika batas tercapai, pemberitahuan muncul; pilih rentang lebih pendek agar cakupan lebih lengkap.

Tabel mengelompokkan parameter dengan timestamp yang sama. Jika sensor dikirim pada waktu berbeda, baris ditandai **Parsial**; aplikasi tidak mengarang pembacaan gabungan.

CSV berformat panjang: satu titik parameter per baris, dengan timestamp UTC, nama parameter, nilai, satuan, validasi, dan sumber. CSV mengikuti rentang dan filter tabel, bukan hanya halaman tabel yang sedang terlihat. Tabel UI memakai waktu WIB.

Data tersimpan di ThingsBoard sesuai kebijakan retensi server. Web tidak membuat database kedua. Catatan kondisi hanya disimpan dalam memori sesi.

## Akses operator

Satu kata sandi operator untuk satu perangkat/proyek. Sesi ditandatangani, berlaku 8 jam, disimpan sebagai cookie HttpOnly dan Secure di HTTPS. Permintaan login/logout diperiksa origin-nya. Pembatasan percobaan login berjalan per instance proses; ia tidak menggantikan perlindungan trafik/rate limit dari platform pada deployment publik.

Untuk beberapa pengguna dengan akun dan peran berbeda, tambahkan penyedia autentikasi tersendiri. Versi ini tidak mengklaim mendukung manajemen akun multiuser.

## Uji sebelum memakai data lapangan

1. Nilai muncul di Latest telemetry ThingsBoard.
2. Masuk ke web dan cocokkan keempat angka serta pompa.
3. Hentikan pengiriman ESP32. Setelah lebih dari 15 detik, indikator aktif menjadi terlambat/tidak diketahui.
4. Uji satu sensor lama sementara sensor lain baru.
5. Periksa riwayat, rentang waktu, data parsial, dan hasil CSV.
6. Masuk, tekan **Matikan pompa**, lalu pastikan pompa berhenti dan telemetri `operator_stop` bernilai true. Tekan **Aktifkan otomatis** dan pastikan kontrol suhu kembali.
7. Uji pada ponsel.

Koneksi ke akun ThingsBoard pengguna dan alat fisik belum bisa diverifikasi tanpa server, Device ID, serta kredensial yang benar.

## Referensi resmi

- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/project-configuration/vercel-json
- https://vercel.com/docs/environment-variables
- https://thingsboard.io/docs/reference/rest-api/

## Alternatif: deploy dari terminal tanpa repository

Buka terminal pada folder yang memuat package.json dan vercel.json, lalu jalankan:

~~~sh
npx vercel
~~~

Ikuti login/pembuatan proyek. Tambahkan environment yang tercantum di atas pada dashboard Vercel, lalu deploy produksi:

~~~sh
npx vercel --prod
~~~

Paket ini belum di-deploy ke akun Vercel Anda.
Referensi: https://vercel.com/docs/projects/deploy-from-cli
