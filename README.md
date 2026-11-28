# ZORASTORE

Platform top-up game dengan target **satu sistem, dua platform**: website dan APK Android memakai backend, katalog, akun, serta alur transaksi yang sama.

## Starter saat ini

- Responsive storefront dengan Beranda, Semua Game, Detail Game, Checkout demo, Cek Pesanan, Akun, dan Download.
- Pencarian dan filter katalog.
- Pilihan game dan nominal.
- Mode gelap/terang.
- PWA manifest dan service worker.
- Express server dan endpoint `/api/health`.

## Jalankan lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`.

## Status penting

Checkout saat ini **simulasi lokal**. Belum ada pembayaran sungguhan, autentikasi, database, pengiriman top-up otomatis, atau panel admin produksi. Harga dan paket dalam katalog adalah data contoh untuk pengembangan, bukan penawaran harga resmi.

Tahap berikutnya: database, autentikasi, admin panel, integrasi payment gateway resmi, integrasi distributor/top-up, lalu APK Android yang memakai API dan fitur yang sama.
