# ESP32 GIF Manager (`jipaw`)

Aplikasi web **Next.js + Supabase** dan firmware **ESP32 (Arduino)** untuk memproses, mengompresi, dan mengirim animasi GIF (2 slot aktif) ke layar TFT ST7789.

---

## Fitur Utama

### Web Manager (Client-Side GIF Engine)
- **100% Client-Side Processing** ([`src/lib/gif/`](src/lib/gif)): Decode GIF87a/89a, auto-resize (`cover` / `contain` / `fill`), pembatasan frame (`downsample` / `truncate` / `reject`), kuantisasi palet RGB565 Median-Cut (16–256 warna), Floyd-Steinberg dithering opsional, dan delta-frame compression.
- **Preset Layar ESP32**: Termasuk **`240×240`** (Device A — ST7789 1.3"), **`240×280`** (Device B — ST7789 1.69"), OLED 128×64, ST7735, ILI9341, serta input custom `8–1024 px`.
- **Manajemen Multi-Slot**: Upload langsung ke Slot 1 atau Slot 2, ganti slot, lepas slot, atau hapus permanen (Storage + Database).
- **Proteksi Opsional (`ADMIN_PIN`)**: Jika environment variable `ADMIN_PIN` diset, seluruh endpoint tulis (`upload`, `set-slot`, `delete-gif`) otomatis dilindungi PIN.

### Firmware ESP32 ([`kode-esp32/main.ino`](kode-esp32/main.ino))
- Mendukung konfigurasi **Device A (ESP32-C3 Super Mini)** dan **Device B (ESP32 DevKit V1)** sesuai [`spesifikasidevice.md`](spesifikasidevice.md) lewat macro `#define DEVICE_A` / `#define DEVICE_B`.
- Menu geser anti-flicker: **WiFi** (scan & input password + simpan di NVS), **Ucapan**, **Idle Mata** (dengan reaksi senang saat sensor sentuh disentuh), dan **GIF** (sinkronisasi 2 slot dari server ke LittleFS).
- Optimasi RAM dengan alokasi `GFXcanvas16` dinamis (dibebaskan otomatis saat TLS download & playback GIF agar aman di ESP32-C3).
- Feedback suara passive buzzer via transistor NPN dan dukungan sensor sentuh TTP223.

---

## Setup Pengembangan Lokal

### 1. Install Dependensi
```bash
npm install
```

### 2. Konfigurasi Environment Variable
Salin `.env.example` menjadi `.env.local` lalu isi nilai Supabase Anda:
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...

# Opsional: isi untuk mengaktifkan proteksi PIN admin
ADMIN_PIN=
```

### 3. Setup Supabase (Database & Storage)
1. Buat **Storage Bucket** bernama `gifs` dengan akses **Public**.
2. Jalankan SQL berikut di Supabase SQL Editor untuk membuat tabel `gifs`:
```sql
create table if not exists public.gifs (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  public_url text not null,
  slot smallint check (slot in (1, 2)),
  created_at timestamptz not null default now()
);

alter table public.gifs enable row level security;

-- Izinkan pembacaan publik (untuk ESP32 dan daftar GIF web)
create policy "Public read gifs"
  on public.gifs
  for select
  using (true);
```
> Operasi tulis (`INSERT`, `UPDATE`, `DELETE`) dilakukan dari Next.js API Routes menggunakan `SUPABASE_SERVICE_ROLE_KEY`.

### 4. Jalankan Server Development
```bash
npm run dev
```
Buka [http://localhost:3000](http://localhost:3000).

---

## Endpoint API

| Method | Endpoint | Keterangan | Header `x-admin-pin` |
|---|---|---|---|
| `GET` | `/api/get-gifs` | Mengembalikan `{ gif1, gif2 }` untuk ESP32 (`Cache-Control: no-store`) | Tidak |
| `GET` | `/api/gifs` | Mengembalikan seluruh daftar GIF tersimpan | Tidak |
| `GET` | `/api/latest-gif` | Mengembalikan `{ url }` GIF terbaru | Tidak |
| `GET` / `POST` | `/api/auth-status` | Mengecek apakah `ADMIN_PIN` aktif & verifikasi PIN | Saat `POST` |
| `POST` | `/api/upload` | Upload `multipart/form-data` (`file` GIF valid, `slot` opsional `1`/`2`) | Jika `ADMIN_PIN` diset |
| `POST` | `/api/set-slot` | Set `{ gifId, slot }` (`1`, `2`, atau `null` untuk lepas slot) | Jika `ADMIN_PIN` diset |
| `DELETE` / `POST` | `/api/delete-gif` | Hapus GIF dari Storage & database (`{ gifId }` atau `?id=...`) | Jika `ADMIN_PIN` diset |

---

## Panduan Flash Firmware ESP32

1. Buka [`kode-esp32/main.ino`](kode-esp32/main.ino) di Arduino IDE.
2. Install library berikut melalui Library Manager:
   - `Adafruit GFX Library`
   - `Adafruit ST7735 and ST7789 Library`
   - `AnimatedGIF` (oleh Larry Bank / bitbank2)
   - `ArduinoJson` (v6 atau v7)
3. Pilih target perangkat di bagian atas `main.ino`:
   - Aktifkan `#define DEVICE_A` untuk **ESP32-C3 Super Mini** (240×240, SPI_MODE3, tanpa CS).
   - Aktifkan `#define DEVICE_B` untuk **ESP32 DevKit V1** (240×280, SPI_MODE0, dengan CS).
4. Sesuaikan `API_URL` jika memakai domain deploy sendiri.
5. Rujuk detail pinout lengkap pada [`spesifikasidevice.md`](spesifikasidevice.md).

### Kontrol Navigasi di Perangkat
- **BTN1 / BTN2**: Geser kiri / kanan (tahan untuk auto-repeat).
- **Touch Sensor (TTP223)** & **PB3 (Device B)**:
  - **Tap singkat**: OK / pilih menu / sinkronisasi ulang di halaman GIF / ekspresi senang di Idle Mata.
  - **Tahan ≥ 0,7 detik**: Kembali ke Menu Utama *(cadangan di Device A: tahan BTN1 + BTN2 bersamaan)*.
