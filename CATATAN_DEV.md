# Catatan Melanjutkan Development di Komputer Lain (`jipaw`)

> **Update terakhir:** 21 Desember 2026  
> **Repository:** `https://github.com/Kyz-Riki/jipaw.git` (branch `master`)  
> **Deploy produksi (API ESP32):** `https://jipaw.vercel.app`

File ini berisi panduan cepat & konteks lengkap supaya development bisa langsung dilanjutkan di komputer lain tanpa bingung setup ulang dari awal.

---

## 1. Status Terakhir Project

### Sudah Selesai & Terverifikasi (Web)
- **Backend API (`src/app/api/`)**:
  - `GET /api/get-gifs` → endpoint utama ESP32 (`{ gif1, gif2 }`, `Cache-Control: no-store`).
  - `GET /api/gifs` → daftar semua GIF tersimpan.
  - `GET /api/latest-gif` → GIF terbaru (aman saat tabel kosong).
  - `GET` / `POST /api/auth-status` → cek & verifikasi `ADMIN_PIN`.
  - `POST /api/upload` → validasi magic bytes GIF (`GIF87a`/`GIF89a`), batas `5 MB`, validasi slot (`1`/`2`/`null`), nama file unik UUID, rollback Storage + DB bila gagal.
  - `POST /api/set-slot` → verifikasi eksistensi GIF dulu sebelum reset slot, dukung `slot: 1 | 2 | null`.
  - `DELETE` / `POST /api/delete-gif` → hapus GIF dari Supabase Storage & database sekaligus.
  - **Proteksi `ADMIN_PIN` bersifat opsional**: jika env `ADMIN_PIN` kosong/belum diset, semua endpoint tetap berjalan normal; jika diset, endpoint tulis wajib header `x-admin-pin`.
- **Frontend (`src/app/page.tsx` + `src/components/gif-manager/`)**:
  - Sudah dipecah menjadi komponen modular: `AdminPinBar`, `GifUploaderOptions`, `GifComparisonPreview`, `SavedGifGallery`.
  - Preset layar **`240×280`** (Device B — ST7789 1.69") sudah ditambahkan di `src/lib/gif/processor.ts`.
  - Fitur baru di galeri: tombol **Lepas Slot**, **Hapus Permanen** (konfirmasi 2 klik), loading state per item, error/empty state, dan pagination (`12` GIF/batch).
- **Verifikasi Web**: `next typegen`, `tsc --noEmit`, `npm run lint` (0 error, 0 warning), dan `npm run build` semuanya lulus.

### Sudah Ditulis & Siap Uji di Hardware (Firmware ESP32)
- **`kode-esp32/main.ino`** sudah diselaraskan penuh dengan **`spesifikasidevice.md`**:
  - Switch board via `#define DEVICE_A` (ESP32-C3 Super Mini, `240×240`, `SPI_MODE3`, tanpa CS) atau `#define DEVICE_B` (ESP32 DevKit V1, `240×280`, `SPI_MODE0`, `CS=5`).
  - **5 Menu Utama**: `WiFi`, `Ucapan`, `Idle Mata` (+ reaksi sentuh senang), `GIF` (2 slot + fallback otomatis + hapus file lokal saat slot kosong di server), dan **`Radar` (ESP-NOW)**.
  - **Fitur Menu `Radar` (ESP-NOW, 100% Offline di Channel 1)**:
    1. **Radar Proximity**: animasi sonar, bar RSSI, *beep* buzzer makin cepat saat mendekat.
    2. **Event Pertemuan (*Reunion*)**: mata saling menatap ke arah device sebelah, **duet melodi buzzer bersahutan** (A → B → A → B), serta *streak* pertemuan & level permanen di `Preferences`.
    3. **Animasi Lintas Layar (*Cross-Screen Handoff*)**: tap Touch untuk melempar objek (`Hati` / `Bintang` / `Kilat`, pilih dengan tombol Kiri/Kanan) menyeberang dari tepi layar satu ke tepi layar lainnya.
    4. **Ritual Sentuh Bareng (*Co-op Touch Combo*)**: sentuh TTP223 dalam selisih ≤ 1,5 detik → animasi **Kembang Api Co-op Combo** + melodi fanfare serentak di kedua layar.
  - **Optimasi RAM**: `GFXcanvas16` dialokasikan dinamis dan dibebaskan saat TLS download/GIF/WiFi scan agar aman di ESP32-C3.
  - **Kompatibilitas**: mendukung **ESP32 Arduino Core 3.x** maupun **2.x** serta **ArduinoJson v6** maupun **v7**.

---

## 2. Prioritas Tugas Selanjutnya (Saat Lanjut di PC Lain)

> Catatan: Firmware `kode-esp32/main.ino` belum sempat di-compile/flash di PC sebelumnya karena `arduino-cli` / Arduino IDE tidak terpasang.

1. **Compile & Flash Firmware ke Kedua Board**:
   - Flash Device A (`#define DEVICE_A`) ke **ESP32-C3 Super Mini**.
   - Flash Device B (`#define DEVICE_B`) ke **ESP32 DevKit V1**.
   - Cek Serial Monitor (`115200 baud`) untuk memastikan MAC address masing-masing sesuai `spesifikasidevice.md`:
     - Device A: `e0:72:a1:22:64:2c`
     - Device B: `30:76:f5:f0:5a:e0`
2. **Kalibrasi Hardware Nyata**:
   - Uji jarak trigger Radar ESP-NOW; ubah `#define RSSI_NEAR_THRESHOLD -52` jika terlalu jauh/dekat (naikkan ke `-45` agar harus lebih nempel, turunkan ke `-58` agar lebih jauh).
   - Cek orientasi layar (`TFT_ROT = 2`) dan pastikan posisi fisik **Device A di kiri** & **Device B di kanan** cocok dengan arah lempar lintas layar.
   - Uji kestabilan download GIF HTTPS ke LittleFS di ESP32-C3 (pantau free heap di Serial Monitor jika perlu).
3. **Uji Web + Vercel Deploy**:
   - Pastikan push ke `master` ter-deploy mulus di Vercel (`https://jipaw.vercel.app`).
   - Opsional: tambahkan env `ADMIN_PIN` di **Vercel → Project Settings → Environment Variables** lalu redeploy jika ingin mengaktifkan proteksi PIN.
   - Uji upload GIF `240×240` & `240×280`, ganti slot, lepas slot, hapus GIF, lalu tekan OK/Touch di menu GIF ESP32 untuk sinkronisasi.

---

## 3. Langkah Setup di Komputer Baru

### A. Setup Web App (Next.js)
Prasyarat: **Node.js ≥ 20** (terakhir diuji di Node `v26.15.0` / npm `11.21.3`) dan **Git**.

```bash
# 1. Clone repo (atau git pull jika sudah ada)
git clone https://github.com/Kyz-Riki/jipaw.git
cd jipaw

# 2. Install dependensi
npm install

# 3. Buat file environment lokal dari template
cp .env.example .env.local
```

Isi `.env.local` (ambil dari **Supabase Dashboard → Project Settings → API** atau dari **Vercel Environment Variables**):
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
ADMIN_PIN=
```

```bash
# 4. Cek kesehatan project & jalankan dev server
npx next typegen
npx tsc --noEmit
npm run lint
npm run build
npm run dev
```

### B. Setup Arduino IDE (Firmware ESP32)
1. Install **Arduino IDE 2.x** dan tambahkan Board Manager **esp32 by Espressif Systems** (disarankan versi **3.x** terbaru; versi 2.x juga didukung).
2. Install library berikut dari **Library Manager**:
   - `Adafruit GFX Library`
   - `Adafruit ST7735 and ST7789 Library` (minimal v1.9+ agar `init(240, 280)` didukung)
   - `AnimatedGIF` (oleh **Larry Bank / bitbank2**)
   - `ArduinoJson` (v6 atau v7)
3. Setelan board saat upload:
   - **Device A (ESP32-C3 Super Mini)**:
     - Board: `ESP32C3 Dev Module`
     - **USB CDC On Boot**: `Enabled` *(penting supaya Serial Monitor muncul lewat USB-C)*
     - Partition Scheme: `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)`
     - Di baris 30–31 `kode-esp32/main.ino`: aktifkan `#define DEVICE_A`
   - **Device B (ESP32 DevKit V1)**:
     - Board: `ESP32 Dev Module`
     - Partition Scheme: `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)`
     - Di baris 30–31 `kode-esp32/main.ino`: aktifkan `#define DEVICE_B`

---

## 4. Peta File Penting

| File / Folder | Fungsi |
|---|---|
| `spesifikasidevice.md` | Rincian komponen, pinout, rangkaian buzzer NPN, power, & MAC address Device A & B |
| `kode-esp32/main.ino` | Firmware lengkap ESP32 (Menu, WiFi, Ucapan, Idle Mata, GIF Sync, Radar ESP-NOW) |
| `src/lib/gif/` | Pure-TypeScript GIF decoder, RGB565 Median-Cut encoder, dan processor client-side |
| `src/lib/supabase.ts` | Lazy public Supabase client (anon key) |
| `src/lib/supabase-admin.ts` | Lazy server-only Supabase admin client (service role key) |
| `src/lib/api-auth.ts` | Guard opsional `ADMIN_PIN`, validasi magic bytes GIF, `NO_STORE_HEADERS`, helper error |
| `src/app/api/` | Route Handlers (`get-gifs`, `gifs`, `latest-gif`, `upload`, `set-slot`, `delete-gif`, `auth-status`) |
| `src/components/gif-manager/` | Komponen UI modular untuk Web Manager |
| `src/app/page.tsx` | Halaman utama Web Manager |
| `AGENTS.md` | Aturan Next.js 16.5 (`cacheComponents: true`) |
| `.env.example` | Template environment variables |

---

## 5. Catatan Teknis Penting (*Gotchas*)

1. **Next.js 16.5 dengan `cacheComponents: true`** (lihat `next.config.ts` & `AGENTS.md`):
   - **Jangan** menambahkan `export const dynamic = ...`, `export const runtime = ...`, atau `export const revalidate = ...` pada Route Handler.
   - Gunakan `await connection()` dari `next/server` pada `GET` Route Handler dinamis agar tidak di-prerender statis saat build.
2. **Keamanan `.env.local`**:
   - `.env.local` di-ignore oleh Git (`.gitignore` mengabaikan `.env*` kecuali `!.env.example`), jadi jangan pernah commit secret key ke GitHub.
3. **Buzzer NPN Hardware**:
   - Firmware selalu memanggil `noTone(BUZZER_PIN)` diikuti `digitalWrite(BUZZER_PIN, LOW)` agar basis transistor NPN tidak mengambang/bocor arus.
4. **Jika Membuka dengan AI Coding Assistant di Komputer Baru**:
   - Arahkan assistant untuk membaca `CATATAN_DEV.md`, `spesifikasidevice.md`, dan `README.md` terlebih dahulu agar langsung memahami seluruh konteks project.

---

## 6. Ide Pengembangan Berikutnya (Opsional / Backlog)

- **Sync Couple GIF di Mode Radar**: Memicu pemutaran GIF Slot 1 serentak dari frame 0 di kedua layar saat berdekatan.
- **Mini-Game Suit (Batu-Gunting-Kertas)** di mode Terhubung ESP-NOW.
- **Custom Ucapan dari Web**: Menambah tabel/endpoint ucapan di Supabase agar teks di menu `Ucapan` bisa diubah dari web seperti GIF.
- **Web Worker untuk GIF Encoder**: Memindahkan `processGifInBrowser()` ke Web Worker agar pemrosesan GIF beresolusi besar tidak sempat menahan UI thread browser.
