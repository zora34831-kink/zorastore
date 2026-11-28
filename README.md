# ZORASTORE

ZORASTORE memakai satu backend untuk storefront website dan aplikasi Android. Katalog game, nominal, harga, promo, pesanan, dan pengaturan toko disimpan di PostgreSQL.

## Fitur yang sudah dibuat di repository

- Katalog game dinamis dari database (bukan harga contoh yang ditanam di frontend).
- Field pembeli dapat dikonfigurasi per game (misalnya User ID, Zone ID, UID, server).
- Admin Panel di `/admin`: tambah/edit/hapus game dan produk, atur harga normal, harga promo, label promo, cek pesanan, ubah status, atur WhatsApp dan URL QRIS.
- Nomor pesanan otomatis dengan format `ZS-XXXXXXXX`.
- Checkout membuat pesanan di server dan membuka WhatsApp admin dengan detail pesanan.
- Pelacakan status pesanan melalui nomor pesanan.
- Status pembayaran tidak otomatis dianggap lunas; admin harus memverifikasi secara manual.

## Menjalankan

Butuh Node.js 20+ dan PostgreSQL.

```bash
npm install
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DATABASE' ADMIN_PASSWORD='GANTI_PASSWORD_ADMIN_YANG_KUAT' ADMIN_WHATSAPP='6285783231584' npm start
```

Buka `http://localhost:3000` dan panel admin di `http://localhost:3000/admin`.

Di hosting, masukkan environment variables berikut:

- `DATABASE_URL`: connection string PostgreSQL dari provider database.
- `ADMIN_PASSWORD`: password admin kuat dan rahasia.
- `ADMIN_WHATSAPP`: nomor WhatsApp admin format internasional tanpa tanda +.
- `DATABASE_SSL`: opsional, default SSL aktif; set `false` hanya untuk database lokal.

Tabel database dibuat otomatis saat endpoint pertama kali dipakai. Setelah login admin, buat game terlebih dahulu lalu tambahkan produk/nominalnya. Atur URL gambar QRIS di Pengaturan setelah gambar QRIS tersedia.

## Batas integrasi yang masih perlu diselesaikan

- QRIS saat ini ditampilkan melalui URL gambar yang diatur admin. Pembayaran diverifikasi manual melalui WhatsApp.
- Integrasi DANA otomatis membutuhkan akun merchant/penyedia pembayaran resmi, kredensial API, dan webhook yang belum diberikan.
- Pengiriman diamond/top-up otomatis membutuhkan kontrak/API distributor resmi. Sampai itu tersedia, admin memproses pesanan secara manual.
- APK Android native belum dibuat. PWA bisa dipasang dari browser; APK native harus dibuat setelah kontrak API dan alur website stabil.

Jangan masukkan password, token, kredensial DANA, atau rahasia database ke file yang di-commit ke GitHub.
