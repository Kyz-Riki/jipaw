# Laporan Progres & Handover Development (`jipaw`)

> **Tanggal Update:** 21 Desember 2026  
> **Repository:** `https://github.com/Kyz-Riki/jipaw.git` (branch `master`)  
> **Deploy Web / API:** `https://jipaw.vercel.app` (`GET /api/get-gifs`)  
> **Referensi Hardware:** [`spesifikasidevice.md`](spesifikasidevice.md) | **Catatan Sebelumnya:** [`CATATAN_DEV.md`](CATATAN_DEV.md)

Dokumen ini merangkum status terbaru project, seluruh perbaikan firmware ESP32 yang sudah dilakukan & diverifikasi compile, masalah yang masih perlu diuji di hardware, serta langkah cepat untuk melanjutkan development di laptop lain.

---

## 1. Status Project Saat Ini

### A. Web App (Next.js 16.5 + Supabase) — Siap Pakai
- Backend API (`src/app/api/`) sudah lengkap & terverifikasi (`get-gifs`, `gifs`, `latest-gif`, `upload`, `set-slot`, `delete-gif`, `auth-status`) dengan proteksi `ADMIN_PIN` opsional.
- Frontend (`src/app/page.tsx` + `src/components/gif-manager/`) sudah mendukung preset layar **`240×240`** (Device A) & **`240×280`** (Device B), manajemen 2 slot, lepas slot, hapus permanen, dan pagination.
- Tidak ada perubahan di sisi web pada sesi ini.

### B. Firmware ESP32 ([`kode-esp32/main.ino`](kode-esp32/main.ino)) — Sudah Diperbaiki & Lulus Compile untuk Kedua Board
Seluruh perubahan sesi ini ada di `kode-esp32/main.ino` dan **1 file yang sama bisa langsung di-upload ke ESP32-C3 Super Mini maupun ESP32 DevKit V1 tanpa perlu edit `#define` manual**.

---

## 2. Daftar Perbaikan & Perubahan Sesi Ini (`kode-esp32/main.ino`)

### 1. Fix Error Kompilasi Arduino IDE (`'QueuedPacket' was not declared in this scope`)
- **Penyebab:** Preprocessor Arduino IDE menaruh *auto-generated function prototype* (`bool popIncomingPacket(QueuedPacket &out);`) tepat sebelum fungsi pertama (`ensureCanvas()`), sedangkan deklarasi `struct QueuedPacket` sebelumnya berada jauh di bawah.
- **Solusi:** Memindahkan seluruh tipe data kustom (`ESPNOW_MAGIC`, `enum EspPacketType`, `struct EspNowPacket`, `struct QueuedPacket`, `enum EyeMood`, `struct EyeNote`) ke bagian atas sebelum fungsi pertama.

### 2. Auto-Detect Board Otomatis & Pengaman Layar Hitam pada ESP32 DevKit
- **Penyebab sebelumnya:** `#define DEVICE_A` aktif secara default sehingga ketika di-upload ke ESP32 DevKit V1, firmware memakai pin ESP32-C3 (`GPIO6`, `GPIO7`, `GPIO10`) yang bentrok dengan pin SPI Flash internal ESP32 biasa → crash/bootloop & layar hitam.
- **Solusi:**
  - Memakai deteksi target otomatis dari pilihan Board di Arduino IDE:
    - `CONFIG_IDF_TARGET_ESP32C3` → otomatis mengaktifkan **`DEVICE_A`** (ESP32-C3 Super Mini, `240×240`, `SPI_MODE3`, tanpa CS).
    - `CONFIG_IDF_TARGET_ESP32` → otomatis mengaktifkan **`DEVICE_B`** (ESP32 DevKit V1, `240×280`, `SPI_MODE0`, `CS=5`).
  - Menambahkan `#error` compile-time jika manual `#define` tidak cocok dengan Board yang dipilih.
  - Menambahkan log boot langsung di awal `setup()` (`115200 baud`): `[BOOT] Device ... | TFT WxH (CS=.. DC=.. RST=.. SCK=.. MOSI=..)`.

### 3. Fix Sinyal ESP-NOW Satu Arah (C3 Terima DevKit, DevKit Tidak Terima C3)
- **Penyebab:**
  1. **Bug RF/TX Power khas ESP32-C3 Super Mini:** Di daya TX default (`19.5 dBm`), antena keramik & regulator kecil C3 mengalami distorsi/drop tegangan saat transmit sehingga paket TX gagal didekode oleh ESP32 DevKit, sementara RX di C3 tetap normal.
  2. **WiFi Auto-Reconnect & Modem Sleep:** Di `openRadar()`, `WiFi.disconnect(false)` belum mematikan `autoReconnect` maupun modem sleep (`WIFI_PS_NONE`), sehingga STA bisa memindai channel lain atau menidurkan radio RX.
- **Solusi:**
  - Menurunkan daya TX khusus `DEVICE_A` ke `#define C3_TX_POWER WIFI_POWER_8_5dBm` (di `setup()`, `openWifi()`, dan `openRadar()`).
  - Di `openRadar()`: menambahkan `WiFi.setAutoReconnect(false)`, `WiFi.persistent(false)`, `WiFi.disconnect(false, true)`, `WiFi.setSleep(false)`, `esp_wifi_set_ps(WIFI_PS_NONE)`, kunci protokol `11B|11G|11N`, kunci channel `1`, paksa PHY rate `1 Mbps DSSS` (Core 2.x), `peerInfo.channel = 0`, dan filter promiscuous khusus `WIFI_PROMIS_FILTER_MASK_MGMT`.
  - Menambahkan callback kirim (`onEspNowSend`, kompatibel Core 2.x, 3.0–3.2, & 3.3+/IDF 5.5) serta **diagnostik live** di layar Radar (`Ch1 TX:<ok>/<fail> RX:<n>`) dan Serial Monitor setiap 1 detik (termasuk deteksi paket dari MAC lain / `wrongMac`).

### 4. Upgrade Animasi `Idle Mata` Mengikuti [`kode-esp32/referensi.ino`](kode-esp32/referensi.ino)
- Mengganti animasi Idle Mata lama dengan 4 ekspresi + easing halus ~30 FPS pada canvas dinamis `240×160` (`ensureCanvasSize()`), diskalakan proporsional agar simetris di `240×240` & `240×280`:
  - **Normal:** mata cyan dengan kilau putih, melirik & berkedip acak (`randomSeed(esp_random())`).
  - **Kaget** *(1× tap sensor sentuh, atau tekan OK/PB3 di DevKit)*: mata membesar 1,5 detik + melodi non-blocking.
  - **Marah** *(2× tap cepat ≤ 300 ms)*: mata merah dengan alis miring & bergetar kiri-kanan 2,5 detik + melodi non-blocking.
  - **Senang** *(tahan sensor sentuh ≥ 600 ms)*: mata `^ ^` bergoyang naik-turun, pipi merona pink, hati pink melayang + melodi non-blocking (bertahan 800 ms setelah dilepas).
- **Penanganan bentrok input:** Di mode `SC_EYES`, tahan sensor sentuh **tidak** memicu `EV_BACK` agar ekspresi **Senang** bisa ditahan selama mungkin.
  - Cara keluar dari `Idle Mata` → **Device A**: tahan **BTN1 + BTN2** bersamaan ≥ 700 ms; **Device B**: tahan **PB3 (OK)** atau **PB1 + PB2** ≥ 700 ms.
- Buzzer NPN selalu dimatikan penuh (`noTone` + `LOW`) pada jeda/akhir melodi, dan canvas `240×160` dilepas saat keluar dari `Idle Mata`.

### 5. Fix Tombol Kiri/Kanan Terbalik pada Device B (ESP32 DevKit)
- Menukar definisi pin tombol di blok `DEVICE_B`:
  - `BTN_LEFT_PIN` = **`26`** (PB2)
  - `BTN_RIGHT_PIN` = **`25`** (PB1)
- Konfigurasi pin `DEVICE_A` tetap (`BTN_LEFT_PIN = 0`, `BTN_RIGHT_PIN = 1`).

---

## 3. Hasil Verifikasi Compile & Kapasitas Memori

Diverifikasi memakai `arduino-cli` dengan **ESP32 Core `2.0.17`** dan partisi default `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)`:

| Board Target | FQBN | Flash App (maks `1.310.720 B`) | RAM Statis (maks `327.680 B`) | Status |
|---|---|---|---|---|
| **Device A (ESP32-C3 Super Mini)** | `esp32:esp32:esp32c3` | `1.010.514 B` (**77%**) | `66.260 B` (**20%**) | Lulus (`exit 0`) |
| **Device B (ESP32 DevKit V1)** | `esp32:esp32:esp32` | `1.018.065 B` (**77%**) | `73.436 B` (**22%**) | Lulus (`exit 0`) |

### Catatan Memori & Penyimpanan GIF Lokal (`LittleFS`)
- Partisi **App0 (`1,25 MB`)** dan **LittleFS (`~1,4–1,5 MB`)** terpisah penuh di chip Flash 4 MB — jadi penggunaan Flash kode 77% **tidak mengurangi** ruang simpan GIF lokal (`/gif1.gif`, `/gif2.gif`, `/tmp.gif`).
- Jika ke depan butuh ruang kode atau ruang GIF lokal lebih besar, ganti Partition Scheme Arduino IDE ke **`No OTA (2MB APP / 2MB SPIFFS)`** (kode jadi ~50% dan LittleFS naik jadi 2 MB; mengganti partisi akan mereset isi LittleFS lama).

### Library yang Terbukti Cocok
- `Adafruit GFX Library` (`2.0.0`)
- `Adafruit ST7735 and ST7789 Library` (`1.12.0`, minimal v1.9+ untuk `init(240, 280)`)
- `AnimatedGIF` (`2.2.0`, bitbank2 / Larry Bank)
- `ArduinoJson` (`7.4.3`, kode mendukung v6 & v7)
- ESP32 Board Package (`2.0.17` teruji; kode juga mendukung Core `3.x`)

---

## 4. Checklist Pengujian Hardware & Tugas Berikutnya

### Sebelum Pindah Laptop (Git Hygiene!)
Cek `git status` saat laporan ini dibuat:
- `M kode-esp32/main.ino` — berisi semua perbaikan sesi ini (**wajib commit & push!**)
- `?? kode-esp32/referensi.ino` — file referensi animasi mata (opsional: ikut di-commit atau dibiarkan lokal)
- `?? LAPORAN_DEV.md` — file laporan ini (commit & push agar langsung tersedia di laptop baru)
- `D .env.example` — **perhatian:** `.env.example` tercatat terhapus di working tree; sebaiknya pulihkan dulu dengan `git checkout -- .env.example` sebelum commit agar template env tetap ada di repo.

### Uji Hardware Setelah Upload Versi Terbaru ke Kedua Board
1. **Upload ulang `kode-esp32/main.ino` ke KEDUA board** (Device A ESP32-C3 **wajib** ikut di-upload ulang karena fix `C3_TX_POWER = WIFI_POWER_8_5dBm` ada di sana).
2. **Uji Radar ESP-NOW 2 arah:**
   - Masuk menu `Radar` di kedua board, amati baris bawah layar DevKit (`Ch1 TX:ok/fail RX:...`) dan Serial Monitor `115200`.
   - Jika Device B masih `RX:0` sementara `TX` di Device A banyak `fail`, coba ganti `#define C3_TX_POWER` di `main.ino` dari `WIFI_POWER_8_5dBm` ke `WIFI_POWER_11dBm` atau `WIFI_POWER_5dBm`.
   - Jika keduanya sudah `TERHUBUNG`, uji:
     - **Reunion + Duet Buzzer** (A → B → A → B) & streak counter.
     - **Lempar objek lintas layar** (tap Touch, ganti `Hati / Bintang / Kilat` dengan tombol kiri/kanan).
     - **Co-op Touch Combo** (sentuh sensor kedua board dalam selisih ≤ 1,5 detik → kembang api).
   - Kalibrasi jarak pemicu dengan mengubah `#define RSSI_NEAR_THRESHOLD -52` bila terlalu jauh/dekat.
3. **Uji Idle Mata Baru:**
   - Cek semua 4 ekspresi: Normal (melirik/kedip/kilau), Single Tap (Kaget), Double Tap (Marah), Tahan ≥ 600 ms (Senang + pipi pink + hati melayang), serta suara buzzer masing-masing.
   - Pastikan keluar dari Idle Mata berfungsi lancar (Device A: tahan BTN1+BTN2; Device B: tahan PB3 atau PB1+PB2).
4. **Uji Tombol Kiri/Kanan di Device B:** pastikan arah geser menu & navigasi sudah sesuai posisi fisik tombol.
5. **Uji Sinkronisasi GIF Lokal (2 Slot):** sambungkan WiFi dari menu `WiFi`, lalu masuk menu `GIF` untuk mengunduh `/gif1.gif` & `/gif2.gif` dari `https://jipaw.vercel.app/api/get-gifs`.

### Backlog Opsional Setelah Hardware Stabil
- Sync pemutaran GIF Slot 1 serentak saat mode Radar terhubung.
- Mini-game Suit (Batu-Gunting-Kertas) di mode Radar terhubung.
- Sinkronisasi daftar teks menu `Ucapan` dari web/Supabase.
- Pemindahan encoder GIF web ke Web Worker agar tidak menahan UI browser untuk GIF besar.

---

## 5. Panduan Cepat Lanjut di Laptop Baru

### A. Clone & Setup Web App
```bash
git clone https://github.com/Kyz-Riki/jipaw.git
cd jipaw
npm install
cp .env.example .env.local
```
Isi `.env.local` (ambil dari Supabase Dashboard / Vercel Environment Variables):
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
ADMIN_PIN=
```
Jalankan lokal: `npm run dev` (atau cek build: `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`).

### B. Setup Arduino IDE (Firmware ESP32)
1. Install **Arduino IDE 2.x** + Board Package **esp32 by Espressif Systems** (Core `2.0.17` atau `3.x`).
2. Install 4 library di Library Manager: `Adafruit GFX Library`, `Adafruit ST7735 and ST7789 Library`, `AnimatedGIF` (bitbank2), `ArduinoJson`.
3. Buka [`kode-esp32/main.ino`](kode-esp32/main.ino) — **tidak perlu ubah `#define` apa pun**, cukup pilih board:
   - **Device A (ESP32-C3 Super Mini):** Board `ESP32C3 Dev Module`, **USB CDC On Boot: `Enabled`**, Partition `Default 4MB with spiffs` (atau `No OTA (2MB APP / 2MB SPIFFS)`).
   - **Device B (ESP32 DevKit V1):** Board `ESP32 Dev Module`, Partition `Default 4MB with spiffs` (atau `No OTA (2MB APP / 2MB SPIFFS)`).

---

## 6. Panduan untuk AI Assistant di Laptop Baru

Saat melanjutkan sesi dengan AI coding assistant di laptop baru, minta assistant membaca file berikut terlebih dahulu:
1. `LAPORAN_DEV.md` *(file ini — konteks terbaru)*
2. `spesifikasidevice.md` *(pinout hardware, rangkaian buzzer NPN, MAC address)*
3. `AGENTS.md` *(aturan Next.js 16.5 `cacheComponents: true` untuk bagian web)*
4. `kode-esp32/main.ino` *(firmware ESP32 gabungan Device A & Device B)*
