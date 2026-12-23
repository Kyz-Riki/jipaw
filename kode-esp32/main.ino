// ESP32 GIF & ESP-NOW Companion Firmware
// Mendukung Device A (ESP32-C3 Super Mini) & Device B (ESP32 DevKit V1)
// Mengikuti pinout, MAC peer, & spesifikasi di spesifikasidevice.md
//
// Library yang dibutuhkan:
// - Adafruit GFX Library
// - Adafruit ST7735 and ST7789 Library
// - AnimatedGIF (bitbank2)
// - ArduinoJson (v6 atau v7)
// - LittleFS, Preferences, WiFi, esp_now, esp_wifi (bawaan ESP32 Arduino Core 2.x / 3.x)

#include <new>
#include <math.h>
#include <SPI.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#if __has_include(<esp_arduino_version.h>)
  #include <esp_arduino_version.h>
#endif
#if __has_include(<esp_idf_version.h>)
  #include <esp_idf_version.h>
#endif
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <AnimatedGIF.h>

// ============================================================
// PILIH PERANGKAT TARGET
// Otomatis mengikuti pilihan Board di Arduino IDE:
// - ESP32C3 Dev Module -> DEVICE_A (ESP32-C3 Super Mini)
// - ESP32 Dev Module   -> DEVICE_B (ESP32 DevKit V1)
// (Opsional: uncomment salah satu jika ingin memaksa manual)
// ============================================================
// #define DEVICE_A   // ESP32-C3 Super Mini + TFT 1.3" ST7789 240x240 (Initiator / Sisi Kiri)
// #define DEVICE_B   // ESP32 DevKit V1 + TFT 1.69" ST7789 240x280 (Responder / Sisi Kanan)

#if !defined(DEVICE_A) && !defined(DEVICE_B)
  #if defined(CONFIG_IDF_TARGET_ESP32C3)
    #define DEVICE_A
  #elif defined(CONFIG_IDF_TARGET_ESP32)
    #define DEVICE_B
  #else
    #error "Board tidak dikenali otomatis! Aktifkan manual: #define DEVICE_A atau #define DEVICE_B."
  #endif
#endif

#if defined(DEVICE_A) && defined(DEVICE_B)
  #error "Aktifkan hanya salah satu: DEVICE_A atau DEVICE_B!"
#endif

#if defined(DEVICE_A) && defined(CONFIG_IDF_TARGET_ESP32)
  #error "Board Arduino IDE = ESP32 DevKit, tapi DEVICE_A aktif (GPIO6/7/10 bentrok pin flash)! Comment #define DEVICE_A atau aktifkan #define DEVICE_B."
#elif defined(DEVICE_B) && defined(CONFIG_IDF_TARGET_ESP32C3)
  #error "Board Arduino IDE = ESP32-C3, tapi DEVICE_B aktif! Comment #define DEVICE_B atau aktifkan #define DEVICE_A."
#endif

// ---------- URL API SERVER NEXT.JS ----------
const char* API_URL       = "https://jipaw.vercel.app/api/get-gifs";
const char* POKE_API_URL  = "https://jipaw.vercel.app/api/device-poke";
const char* WORDS_API_URL = "https://jipaw.vercel.app/api/words";
const char* DEVICE_API_KEY = "";      // Opsional: samakan dengan env DEVICE_API_KEY di Vercel bila diaktifkan

// ---------- SETELAN POLLING PESAN JARAK JAUH ----------
#define POKE_POLL_MENU_MS     20000   // Cek pesan baru tiap 20 dtk saat idle di Menu Utama
#define POKE_POLL_EYES_MS     45000   // Cek pesan baru tiap 45 dtk saat di Idle Mata (mood normal)

// ---------- SETELAN PROXIMITY ESP-NOW ----------
// Semakin besar angka (mendekati 0), semakin dekat jarak yang dibutuhkan.
// Umumnya: -42 dBm (~5-10 cm), -52 dBm (~20-35 cm), -62 dBm (~1 meter).
#define ESPNOW_CHANNEL        1
#define RSSI_NEAR_THRESHOLD   -52
#define COOP_TOUCH_WINDOW_MS  1500
#define PEER_LOST_TIMEOUT_MS  6000

// ESP32-C3 Super Mini terkenal mengalami distorsi TX/drop daya di 19.5 dBm (default)
// sehingga bisa RX tapi gagal TX ke ESP32 DevKit. 8.5 dBm adalah titik paling stabil
// (bisa dicoba WIFI_POWER_11dBm atau WIFI_POWER_5dBm bila masih ada packet loss).
#define C3_TX_POWER           WIFI_POWER_8_5dBm

// ---------- KONFIGURASI HARDWARE PER PERANGKAT ----------
#if defined(DEVICE_A)
  // Device A: Riki — ESP32-C3 Super Mini (hindari GPIO2, 8, 9, 20, 21)
  #define OWNER_NAME    "Riki"
  #define OWNER_UPPER   "RIKI"
  #define DEVICE_NAME   "Riki (Device A)"
  #define DEVICE_ID     "device_a"
  #define PEER_LABEL    "Ziva"
  #define PEER_UPPER    "ZIVA"
  #define BOOT_ACCENT   ST77XX_CYAN
  #define IS_INITIATOR  true
  #define SCREEN_W      240
  #define SCREEN_H      240
  #define TFT_ROT       2
  #define TFT_SPI_MODE  SPI_MODE3
  #define TFT_CS        -1
  #define TFT_DC        5
  #define TFT_RST       7
  #define TFT_SCK       4
  #define TFT_MOSI      6

  #define BTN_LEFT_PIN  0     // BTN1 (INPUT_PULLUP)
  #define BTN_RIGHT_PIN 1     // BTN2 (INPUT_PULLUP)
  #define BTN_OK_PIN    -1    // Pakai Touch (tap=OK, tahan=BACK)
  #define TOUCH_PIN     3     // TTP223 aktif HIGH
  #define BUZZER_PIN    10    // Basis NPN lewat resistor 1k

  // Peer MAC: Device B (30:76:f5:f0:5a:e0)
  const uint8_t PEER_MAC[6] = {0x30, 0x76, 0xF5, 0xF0, 0x5A, 0xE0};
#elif defined(DEVICE_B)
  // Device B: Ziva — ESP32 DevKit V1 (mengikuti skema EasyEDA)
  #define OWNER_NAME    "Ziva"
  #define OWNER_UPPER   "ZIVA"
  #define DEVICE_NAME   "Ziva (Device B)"
  #define DEVICE_ID     "device_b"
  #define PEER_LABEL    "Riki"
  #define PEER_UPPER    "RIKI"
  #define BOOT_ACCENT   0xFB56
  #define IS_INITIATOR  false
  #define SCREEN_W      240
  #define SCREEN_H      280
  #define TFT_ROT       2
  #define TFT_SPI_MODE  SPI_MODE0
  #define TFT_CS        5     // D5
  #define TFT_DC        16    // D16
  #define TFT_RST       17    // D17
  #define TFT_SCK       18    // D18
  #define TFT_MOSI      23    // D23

  #define BTN_LEFT_PIN  26    // PB2 (INPUT_PULLUP - posisi fisik kiri)
  #define BTN_RIGHT_PIN 25    // PB1 (INPUT_PULLUP - posisi fisik kanan)
  #define BTN_OK_PIN    27    // PB3 (INPUT_PULLUP: tap=OK, tahan=BACK)
  #define TOUCH_PIN     33    // TTP223 aktif HIGH (tap=OK/interaksi, tahan=BACK)
  #define BUZZER_PIN    13    // Basis 2N2222 lewat R1 1K

  // Peer MAC: Device A (e0:72:a1:22:64:2c)
  const uint8_t PEER_MAC[6] = {0xE0, 0x72, 0xA1, 0x22, 0x64, 0x2C};
#endif

// Offset vertikal agar UI 240x240 tetap simetris di layar 240x280
const int UI_Y = (SCREEN_H - 240) / 2;

Adafruit_ST7789 tft(&SPI, TFT_CS, TFT_DC, TFT_RST);
GFXcanvas16 *canvas = nullptr;        // Alokasi dinamis agar hemat ~57.6 KB RAM saat TLS/GIF
Preferences prefs;
AnimatedGIF gif;
File gifFile;

enum { EV_NONE, EV_LEFT, EV_RIGHT, EV_OK, EV_BACK, EV_TOUCH_TAP };
enum { SC_MENU, SC_WIFI, SC_PASS, SC_WORDS, SC_EYES, SC_GIF, SC_RADAR, SC_INBOX, SC_POKE_ALERT };
int screen = SC_MENU;

// ---------- TIPE DATA ESP-NOW (di atas fungsi pertama agar aman untuk auto-prototype Arduino IDE) ----------
#define ESPNOW_MAGIC 0x4A50  // "JP"

enum EspPacketType : uint8_t {
  PKT_PING         = 1,
  PKT_MEET_START   = 2,
  PKT_DUET_STEP    = 3,
  PKT_THROW_ARRIVE = 4,
  PKT_TOUCH_SYNC   = 5,
  PKT_COOP_FIRE    = 6,
  PKT_BYE          = 7
};

struct __attribute__((packed)) EspNowPacket {
  uint16_t magic;
  uint8_t  type;
  uint8_t  param;
  uint16_t value;
};

struct QueuedPacket {
  EspNowPacket pkt;
  int rssi;
};

// ---------- TIPE DATA IDLE MATA (di atas fungsi pertama untuk auto-prototype Arduino IDE) ----------
enum EyeMood { EYE_NORMAL, EYE_KAGET, EYE_MARAH, EYE_SENANG };
struct EyeNote {
  int frek;
  int lama;
};

// ---------- TIPE DATA PESAN JARAK JAUH & CUSTOM UCAPAN ----------
struct RemotePoke {
  String id;
  String sender;
  String mood;
  String melody;
  String message;
};

struct CustomWord {
  String text;
  String melody;
};

struct QuickPokePreset {
  const char* label;
  const char* mood;
  const char* message;
};

enum InboxMode { INBOX_VIEW, INBOX_SEND };

// ---------- MANAJEMEN MEMORI CANVAS (HEMAT RAM ESP32-C3) ----------
int canvasH = 0;

bool ensureCanvasSize(int h) {
  if (canvas != nullptr && canvasH == h) return true;
  if (canvas != nullptr) {
    delete canvas;
    canvas = nullptr;
    canvasH = 0;
  }
  canvas = new (std::nothrow) GFXcanvas16(SCREEN_W, h);
  if (canvas != nullptr && canvas->getBuffer() == nullptr) {
    delete canvas;
    canvas = nullptr;
    return false;
  }
  if (canvas != nullptr) canvasH = h;
  return canvas != nullptr;
}

bool ensureCanvas() {
  return ensureCanvasSize(120);
}

void releaseCanvas() {
  if (canvas != nullptr) {
    delete canvas;
    canvas = nullptr;
    canvasH = 0;
  }
}

// ---------- BUZZER (PASSIVE VIA TRANSISTOR NPN) ----------
unsigned long buzzerStopAt = 0;
bool buzzerActive = false;

void stopBuzzerNow() {
  noTone(BUZZER_PIN);
  digitalWrite(BUZZER_PIN, LOW);      // Pastikan transistor NPN mati total
  buzzerActive = false;
}

void playToneAsync(uint16_t freq, uint16_t durationMs) {
  tone(BUZZER_PIN, freq);
  buzzerStopAt = millis() + durationMs;
  buzzerActive = true;
}

void updateBuzzer() {
  if (buzzerActive && (long)(millis() - buzzerStopAt) >= 0) {
    stopBuzzerNow();
  }
}

void playToneBlocking(uint16_t freq, uint16_t durationMs, uint16_t gapMs = 15) {
  tone(BUZZER_PIN, freq);
  delay(durationMs);
  stopBuzzerNow();
  if (gapMs > 0) delay(gapMs);
}

void beepClick()   { playToneAsync(1900, 18); }
void beepConfirm() { playToneBlocking(1200, 45, 20); playToneBlocking(1750, 65, 0); }
void beepBack()    { playToneBlocking(1100, 40, 15); playToneBlocking(750, 55, 0); }
void beepError()   { playToneBlocking(450, 90, 40);  playToneBlocking(360, 120, 0); }
void beepHappy()   { playToneBlocking(1318, 45, 15); playToneBlocking(1568, 45, 15); playToneBlocking(2093, 75, 0); }
void beepBoot()    { playToneBlocking(880, 50, 15);  playToneBlocking(1175, 50, 15); playToneBlocking(1760, 80, 0); }
void beepWhoosh()  { playToneBlocking(700, 30, 5);   playToneBlocking(1050, 30, 5);  playToneBlocking(1500, 35, 0); }
void beepCatch()   { playToneBlocking(1480, 40, 15); playToneBlocking(1975, 65, 0); }
void beepFanfare() {
  playToneBlocking(1047, 65, 15);
  playToneBlocking(1319, 65, 15);
  playToneBlocking(1568, 65, 15);
  playToneBlocking(2093, 140, 0);
}

// ---------- MELODI SPESIAL 8-BIT NON-BLOCKING (UCAPAN & PESAN) ----------
const EyeNote MELODY_BIRTHDAY[] = {
  {523, 180}, {0, 40}, {523, 120}, {587, 260}, {523, 260}, {698, 260}, {659, 420}, {0, 100},
  {523, 180}, {0, 40}, {523, 120}, {587, 260}, {523, 260}, {784, 260}, {698, 460}, {0, 0}
};
const EyeNote MELODY_TWINKLE[] = {
  {523, 190}, {0, 30}, {523, 190}, {0, 30}, {784, 190}, {0, 30}, {784, 190}, {0, 30},
  {880, 190}, {0, 30}, {880, 190}, {0, 30}, {784, 380}, {0, 70},
  {698, 190}, {0, 30}, {698, 190}, {0, 30}, {659, 190}, {0, 30}, {659, 190}, {0, 30},
  {587, 190}, {0, 30}, {587, 190}, {0, 30}, {523, 400}, {0, 0}
};
const EyeNote MELODY_ROMANTIC[] = {
  {659, 230}, {587, 230}, {523, 230}, {494, 230},
  {440, 230}, {392, 230}, {440, 230}, {494, 230},
  {523, 180}, {659, 180}, {784, 180}, {1047, 420}, {0, 0}
};
const EyeNote MELODY_VICTORY[] = {
  {523, 110}, {659, 110}, {784, 110}, {1047, 200}, {0, 40},
  {784, 120}, {1047, 360}, {0, 0}
};
const EyeNote MELODY_LULLABY[] = {
  {659, 190}, {0, 30}, {659, 190}, {784, 380}, {0, 60},
  {659, 190}, {0, 30}, {659, 190}, {784, 380}, {0, 60},
  {659, 180}, {784, 180}, {1047, 260}, {988, 220}, {880, 240}, {784, 400}, {0, 0}
};

const EyeNote *activeMelody = nullptr;
unsigned long activeMelodyEnd = 0;

void stopActiveMelody() {
  activeMelody = nullptr;
  stopBuzzerNow();
}

void playCurrentActiveNote() {
  if (!activeMelody) return;
  buzzerActive = false;
  if (activeMelody->frek > 0) {
    tone(BUZZER_PIN, activeMelody->frek);
  } else {
    stopBuzzerNow();
  }
  activeMelodyEnd = millis() + activeMelody->lama;
}

void updateActiveMelody() {
  if (!activeMelody || (long)(millis() - activeMelodyEnd) < 0) return;
  activeMelody++;
  if (activeMelody->lama == 0) {
    stopActiveMelody();
  } else {
    playCurrentActiveNote();
  }
}

const char* melodyDisplayLabel(const String &name) {
  if (name == "birthday") return "Happy Birthday";
  if (name == "twinkle")  return "Twinkle Star";
  if (name == "romantic") return "Melodi Manis";
  if (name == "victory")  return "Fanfare Game";
  if (name == "lullaby")  return "Pengantar Tidur";
  return "";
}

bool startNamedMelody(const String &name) {
  const EyeNote *seq = nullptr;
  if (name == "birthday")      seq = MELODY_BIRTHDAY;
  else if (name == "twinkle")  seq = MELODY_TWINKLE;
  else if (name == "romantic") seq = MELODY_ROMANTIC;
  else if (name == "victory")  seq = MELODY_VICTORY;
  else if (name == "lullaby")  seq = MELODY_LULLABY;
  if (!seq) return false;
  activeMelody = seq;
  playCurrentActiveNote();
  return true;
}

// ---------- INPUT: TOMBOL + SENSOR SENTUH (TTP223) ----------
int readEvent() {
  const int pins[3] = { BTN_LEFT_PIN, BTN_RIGHT_PIN, BTN_OK_PIN };
  static bool stable[3] = {false, false, false};
  static bool last[3]   = {false, false, false};
  static unsigned long changed[3] = {0, 0, 0};
  static unsigned long pressed[3] = {0, 0, 0};
  static unsigned long repeated[3] = {0, 0, 0};
  static bool okLongSent = false;
  static bool comboActive = false;
  static bool comboSent = false;
  static unsigned long comboStart = 0;

  static bool touchStable = false, touchLast = false, touchLongSent = false;
  static unsigned long touchChanged = 0, touchPressed = 0;

  unsigned long now = millis();

  // 1. Pembacaan tombol fisik (aktif LOW, INPUT_PULLUP)
  for (int i = 0; i < 3; i++) {
    if (pins[i] < 0) continue;
    bool raw = (digitalRead(pins[i]) == LOW);
    if (raw != last[i]) { last[i] = raw; changed[i] = now; }

    if (now - changed[i] > 30 && raw != stable[i]) {
      stable[i] = raw;
      if (raw) {
        pressed[i] = repeated[i] = now;
        if (i == 0) return EV_LEFT;
        if (i == 1) return EV_RIGHT;
        okLongSent = false;
      } else if (i == 2 && !okLongSent) {
        return EV_OK;                  // OK dihitung saat dilepas
      }
    }

    if (stable[i]) {
      if (i == 2 && !okLongSent && now - pressed[i] > 700) {
        okLongSent = true;
        return EV_BACK;
      }
      if (i < 2 && !(stable[0] && stable[1]) &&
          now - pressed[i] > 500 && now - repeated[i] > 120) {
        repeated[i] = now;
        return i == 0 ? EV_LEFT : EV_RIGHT;
      }
    }
  }

  // Cadangan BACK untuk perangkat 2 tombol (tahan BTN1 + BTN2 bersamaan >= 700ms)
  if (stable[0] && stable[1]) {
    if (!comboActive) {
      comboActive = true;
      comboSent = false;
      comboStart = now;
    } else if (!comboSent && now - comboStart > 700) {
      comboSent = true;
      return EV_BACK;
    }
  } else {
    comboActive = false;
    comboSent = false;
  }

  // 2. Pembacaan sensor sentuh TTP223 (aktif HIGH)
  // Di mode SC_EYES, sensor sentuh ditangani penuh oleh readEyeTouch() (tap/double-tap/hold)
  bool touchRaw = (digitalRead(TOUCH_PIN) == HIGH);
  if (touchRaw != touchLast) { touchLast = touchRaw; touchChanged = now; }
  if (now - touchChanged > 35 && touchRaw != touchStable) {
    touchStable = touchRaw;
    if (touchRaw) {
      touchPressed = now;
      touchLongSent = false;
    } else if (!touchLongSent) {
      if (screen != SC_EYES) return EV_TOUCH_TAP;
    }
  }
  if (touchStable && !touchLongSent && now - touchPressed > 700) {
    touchLongSent = true;
    if (screen != SC_EYES) return EV_BACK;
  }

  return EV_NONE;
}

// ---------- BANTUAN GAMBAR ----------
void centerText(Adafruit_GFX &g, String s, int y, int size, uint16_t color) {
  g.setTextSize(size);
  g.setTextColor(color);
  g.setTextWrap(false);
  g.setCursor((g.width() - (int)s.length() * 6 * size) / 2, y);
  g.print(s);
}

void drawWrappedTextOn(Adafruit_GFX &g, const String &text, int startY, int maxLines, int textSize, uint16_t color) {
  int maxChars = (g.width() - 20) / (6 * textSize);
  if (maxChars < 6) maxChars = 6;
  int lineHeight = 8 * textSize + 4;

  String lines[6];
  int lineCount = 0;
  int pos = 0;
  int len = text.length();

  while (pos < len && lineCount < maxLines && lineCount < 6) {
    while (pos < len && text[pos] == ' ') pos++;
    if (pos >= len) break;

    int nlPos = text.indexOf('\n', pos);
    int remaining = len - pos;
    int take = min(remaining, maxChars);

    if (nlPos >= 0 && nlPos - pos <= maxChars) {
      lines[lineCount++] = text.substring(pos, nlPos);
      pos = nlPos + 1;
      continue;
    }

    if (pos + take < len) {
      int lastSpace = -1;
      for (int i = pos + take; i > pos; i--) {
        if (text[i] == ' ') { lastSpace = i; break; }
      }
      if (lastSpace > pos) {
        lines[lineCount++] = text.substring(pos, lastSpace);
        pos = lastSpace + 1;
        continue;
      }
    }

    lines[lineCount++] = text.substring(pos, pos + take);
    pos += take;
  }

  for (int i = 0; i < lineCount; i++) {
    lines[i].trim();
    centerText(g, lines[i], startY + i * lineHeight, textSize, color);
  }
}

void message(String a, String b, uint16_t color) {
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, a, UI_Y + 95, 3, color);
  centerText(tft, b.substring(0, 19), UI_Y + 135, 2, ST77XX_WHITE);
}

// ---------- BOOT ----------
void bootAnimation() {
  tft.fillScreen(ST77XX_BLACK);
  beepBoot();
  for (int r = 4; r <= 60; r += 4) {
    tft.drawCircle(SCREEN_W / 2, UI_Y + 90, r, BOOT_ACCENT);
    delay(25);
    tft.drawCircle(SCREEN_W / 2, UI_Y + 90, r, ST77XX_BLACK);
  }
  tft.fillCircle(95, UI_Y + 90, 18, BOOT_ACCENT);
  tft.fillCircle(145, UI_Y + 90, 18, BOOT_ACCENT);
  centerText(tft, String("HALO ") + OWNER_UPPER + "!", UI_Y + 135, 3, ST77XX_WHITE);
  centerText(tft, DEVICE_NAME, UI_Y + 168, 1, ST77XX_YELLOW);
  tft.drawRoundRect(40, UI_Y + 190, 160, 14, 6, ST77XX_WHITE);
  for (int w = 0; w <= 156; w += 4) {
    tft.fillRect(42, UI_Y + 192, w, 10, BOOT_ACCENT);
    delay(20);
  }
}

// ---------- MENU UTAMA (6 menu geser) ----------
const int MENU_COUNT = 6;
const char *MENU[MENU_COUNT] = {"WiFi", "Ucapan", "Idle Mata", "GIF", "Radar", "Pesan"};
const uint16_t MENU_COLOR[MENU_COUNT] = {
  ST77XX_BLUE, ST77XX_MAGENTA, ST77XX_CYAN, ST77XX_ORANGE, ST77XX_GREEN, 0xFB56
};
int menuIndex = 0;

void drawCard(Adafruit_GFX &g, int i, int offset, int baseY) {
  g.fillRoundRect(40 + offset, baseY + 10, 160, 100, 16, MENU_COLOR[i]);
  g.setTextSize(2);
  g.setTextColor(ST77XX_BLACK);
  g.setTextWrap(false);
  g.setCursor(120 + offset - (int)strlen(MENU[i]) * 6, baseY + 52);
  g.print(MENU[i]);
}

void drawMenuFooter() {
  tft.fillRect(0, UI_Y + 190, SCREEN_W, SCREEN_H - (UI_Y + 190), ST77XX_BLACK);
  for (int i = 0; i < MENU_COUNT; i++)
    tft.fillCircle(58 + i * 25, UI_Y + 200, i == menuIndex ? 6 : 3, ST77XX_WHITE);
  centerText(tft, WiFi.status() == WL_CONNECTED ? "WiFi: tersambung" : "WiFi: belum", UI_Y + 216, 1, ST77XX_WHITE);
  centerText(tft, BTN_OK_PIN >= 0 ? "OK/Touch: pilih" : "Touch: OK | Tahan: Back", UI_Y + 229, 1, ST77XX_YELLOW);
}

void showMenu() {
  screen = SC_MENU;
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, "MENU", UI_Y + 20, 3, ST77XX_WHITE);
  if (ensureCanvas()) {
    canvas->fillScreen(ST77XX_BLACK);
    drawCard(*canvas, menuIndex, 0, 0);
    tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
  } else {
    tft.fillRect(0, UI_Y + 60, SCREEN_W, 120, ST77XX_BLACK);
    drawCard(tft, menuIndex, 0, UI_Y + 60);
  }
  drawMenuFooter();
}

void slideMenu(int dir) {   // dir: +1 kanan, -1 kiri
  int old = menuIndex;
  menuIndex = (menuIndex + dir + MENU_COUNT) % MENU_COUNT;
  beepClick();
  if (ensureCanvas()) {
    for (int s = 40; s <= SCREEN_W; s += 40) {
      canvas->fillScreen(ST77XX_BLACK);
      drawCard(*canvas, old, -dir * s, 0);
      drawCard(*canvas, menuIndex, dir * (SCREEN_W - s), 0);
      tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
    }
  } else {
    tft.fillRect(0, UI_Y + 60, SCREEN_W, 120, ST77XX_BLACK);
    drawCard(tft, menuIndex, 0, UI_Y + 60);
  }
  drawMenuFooter();
}

// ---------- WIFI ----------
int netCount = 0, netIndex = 0;
String chosenSsid, password;
const String CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+.,?/:; ";
int charIndex = 0;

void drawWifiList() {
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, "Pilih WiFi", UI_Y + 20, 3, ST77XX_CYAN);
  centerText(tft, String(netIndex + 1) + "/" + netCount, UI_Y + 60, 2, ST77XX_WHITE);
  centerText(tft, WiFi.SSID(netIndex).substring(0, 19), UI_Y + 110, 2, ST77XX_YELLOW);
  String info = String(WiFi.RSSI(netIndex)) + " dBm";
  info += WiFi.encryptionType(netIndex) == WIFI_AUTH_OPEN ? "  terbuka" : "  terkunci";
  centerText(tft, info, UI_Y + 145, 1, ST77XX_WHITE);
  centerText(tft, "OK/Touch pilih | tahan: balik", UI_Y + 215, 1, ST77XX_WHITE);
}

void openWifi() {
  releaseCanvas();
  message("Mencari", "WiFi terdekat...", ST77XX_CYAN);
  WiFi.setAutoReconnect(true);
  WiFi.mode(WIFI_STA);
#if defined(DEVICE_A)
  WiFi.setTxPower(C3_TX_POWER);
#endif
  Serial.printf("%s | MAC: %s\n", DEVICE_NAME, WiFi.macAddress().c_str());
  if (WiFi.status() != WL_CONNECTED) WiFi.disconnect();
  delay(100);
  netCount = WiFi.scanNetworks();
  if (netCount <= 0) {
    WiFi.scanDelete();
    beepError();
    message("Kosong", "WiFi tak ditemukan", ST77XX_RED);
    delay(1500);
    showMenu();
    return;
  }
  netIndex = 0;
  screen = SC_WIFI;
  drawWifiList();
}

bool connectWifi(String ssid, String pass) {
  message("Menyambung", ssid, ST77XX_YELLOW);
  WiFi.disconnect();
  delay(100);
  WiFi.begin(ssid.c_str(), pass.c_str());
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(200);
  }

  if (WiFi.status() == WL_CONNECTED) {
    prefs.putString("ssid", ssid);
    prefs.putString("pass", pass);
    beepConfirm();
    message("Tersambung!", WiFi.localIP().toString(), ST77XX_GREEN);
    delay(1800);
    return true;
  }
  WiFi.disconnect();
  beepError();
  message("Gagal", "Cek password", ST77XX_RED);
  delay(1800);
  return false;
}

void drawPassword() {
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, "Password", UI_Y + 20, 3, ST77XX_CYAN);
  String shown = password.length() > 18 ? password.substring(password.length() - 18) : password;
  centerText(tft, shown + "_", UI_Y + 70, 2, ST77XX_WHITE);
  int n = CHARS.length();
  String pick;
  if (charIndex == n) pick = "HAPUS";
  else if (charIndex == n + 1) pick = "SELESAI";
  else if (CHARS[charIndex] == ' ') pick = "SPASI";
  else pick = String(CHARS[charIndex]);
  centerText(tft, "< " + pick + " >", UI_Y + 130, 3, ST77XX_YELLOW);
  centerText(tft, "tahan OK/Touch: batal", UI_Y + 215, 1, ST77XX_WHITE);
}

void chooseNetwork() {
  chosenSsid = WiFi.SSID(netIndex);
  bool isOpen = (WiFi.encryptionType(netIndex) == WIFI_AUTH_OPEN);
  WiFi.scanDelete();

  if (isOpen) {
    connectWifi(chosenSsid, "");
    showMenu();
    return;
  }
  String savedPass = prefs.getString("pass", "");
  if (chosenSsid == prefs.getString("ssid", "") && savedPass.length() > 0 &&
      connectWifi(chosenSsid, savedPass)) {
    showMenu();
    return;
  }
  password = "";
  charIndex = 0;
  screen = SC_PASS;
  drawPassword();
}

void passwordEvent(int ev) {
  int n = CHARS.length(), total = n + 2;
  if (ev == EV_LEFT)  { charIndex = (charIndex - 1 + total) % total; beepClick(); }
  if (ev == EV_RIGHT) { charIndex = (charIndex + 1) % total; beepClick(); }
  if (ev == EV_OK) {
    if (charIndex == n) {
      if (password.length()) password.remove(password.length() - 1);
      beepClick();
    } else if (charIndex == n + 1) {
      if (connectWifi(chosenSsid, password)) { showMenu(); return; }
    } else if (password.length() < 63) {
      password += CHARS[charIndex];
      beepClick();
    }
  }
  drawPassword();
}

// ---------- UCAPAN (CUSTOM DARI WEB + MELODI 8-BIT + OFFLINE LITTLEFS) ----------
const char *DEFAULT_WORDS[] = {
  "Selamat pagi!",
  "Semangat ya!",
  "Jangan lupa\nminum air",
  "Kamu hebat!",
  "Istirahat dulu"
};
const int DEFAULT_WORD_COUNT = sizeof(DEFAULT_WORDS) / sizeof(DEFAULT_WORDS[0]);

const int MAX_CUSTOM_WORDS = 16;
CustomWord customWords[MAX_CUSTOM_WORDS];
int customWordCount = 0;
bool wordsSyncedOnce = false;
int wordIndex = 0, typed = 0;
unsigned long typeTimer = 0;

int getWordCount() {
  return customWordCount > 0 ? customWordCount : DEFAULT_WORD_COUNT;
}

String getWordText(int idx) {
  if (customWordCount > 0) {
    return customWords[idx % customWordCount].text;
  }
  return String(DEFAULT_WORDS[idx % DEFAULT_WORD_COUNT]);
}

String getWordMelody(int idx) {
  if (customWordCount > 0) {
    return customWords[idx % customWordCount].melody;
  }
  return "none";
}

void saveWordsToFS() {
  File f = LittleFS.open("/words.json", "w");
  if (!f) return;
#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  DynamicJsonDocument doc(2048);
#endif
  JsonArray arr = doc.to<JsonArray>();
  for (int i = 0; i < customWordCount; i++) {
#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
    JsonObject obj = arr.add<JsonObject>();
#else
    JsonObject obj = arr.createNestedObject();
#endif
    obj["t"] = customWords[i].text;
    obj["m"] = customWords[i].melody;
  }
  serializeJson(doc, f);
  f.close();
}

void loadWordsFromFS() {
  customWordCount = 0;
  if (!LittleFS.exists("/words.json")) return;
  File f = LittleFS.open("/words.json", "r");
  if (!f) return;
#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  DynamicJsonDocument doc(2048);
#endif
  if (deserializeJson(doc, f) == DeserializationError::Ok && doc.is<JsonArray>()) {
    for (JsonObject obj : doc.as<JsonArray>()) {
      if (customWordCount >= MAX_CUSTOM_WORDS) break;
      String txt = obj["t"] | "";
      if (txt.length() == 0) continue;
      customWords[customWordCount].text = txt;
      customWords[customWordCount].melody = obj["m"] | "none";
      customWordCount++;
    }
  }
  f.close();
}

bool syncWordsWithServer() {
  if (WiFi.status() != WL_CONNECTED) return false;
  releaseCanvas();

  String url = String(WORDS_API_URL) + "?device=" + DEVICE_ID;
  String payload;
  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    http.setConnectTimeout(5000);
    http.setTimeout(8000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    if (!http.begin(client, url)) return false;
    int httpCode = http.GET();
    Serial.printf("[WORDS] GET %d\n", httpCode);
    if (httpCode == HTTP_CODE_OK) payload = http.getString();
    http.end();
  }
  if (payload.length() == 0) return false;

#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  DynamicJsonDocument doc(3072);
#endif
  if (deserializeJson(doc, payload) != DeserializationError::Ok) return false;
  if (doc["tableMissing"] | false) return false;

  JsonArray arr = doc["data"].as<JsonArray>();
  customWordCount = 0;
  for (JsonObject item : arr) {
    if (customWordCount >= MAX_CUSTOM_WORDS) break;
    String txt = item["text"] | "";
    if (txt.length() == 0) continue;
    customWords[customWordCount].text = txt;
    customWords[customWordCount].melody = item["melody"] | "none";
    customWordCount++;
  }
  saveWordsToFS();
  wordsSyncedOnce = true;
  if (wordIndex >= getWordCount()) wordIndex = 0;
  Serial.printf("[WORDS] Tersimpan %d ucapan custom\n", customWordCount);
  return true;
}

void drawWordsChrome() {
  tft.fillScreen(ST77XX_BLACK);
  String counter = String(wordIndex + 1) + "/" + String(getWordCount());
  centerText(tft, "UCAPAN " + counter, UI_Y + 12, 2, ST77XX_MAGENTA);
  const char* melLabel = melodyDisplayLabel(getWordMelody(wordIndex));
  if (melLabel[0] != '\0') {
    centerText(tft, String("~ ") + melLabel + " ~", UI_Y + 38, 1, ST77XX_CYAN);
  }
  centerText(tft, "OK: Sync/Putar | </>: Ganti", UI_Y + 212, 1, ST77XX_YELLOW);
  centerText(tft, "Tahan: Kembali ke Menu", UI_Y + 226, 1, ST77XX_WHITE);
}

void drawTyped() {
  String full = getWordText(wordIndex);
  String part = full.substring(0, typed);

  if (ensureCanvas()) {
    canvas->fillScreen(ST77XX_BLACK);
    drawWrappedTextOn(*canvas, part, 24, 4, 2, ST77XX_YELLOW);
    tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
  } else {
    tft.fillRect(0, UI_Y + 60, SCREEN_W, 120, ST77XX_BLACK);
    drawWrappedTextOn(tft, part, UI_Y + 84, 4, 2, ST77XX_YELLOW);
  }
}

void startCurrentWord() {
  stopActiveMelody();
  if (wordIndex >= getWordCount()) wordIndex = 0;
  typed = 0;
  typeTimer = millis();
  drawWordsChrome();
  String mel = getWordMelody(wordIndex);
  if (mel != "none" && mel.length() > 0) {
    startNamedMelody(mel);
  }
}

void openWords() {
  screen = SC_WORDS;
  if (!wordsSyncedOnce && WiFi.status() == WL_CONNECTED) {
    message("Ucapan", "Memeriksa server...", ST77XX_MAGENTA);
    syncWordsWithServer();
  }
  startCurrentWord();
}

void updateWords() {
  unsigned long now = millis();
  int len = getWordText(wordIndex).length();
  if (typed < len && now - typeTimer > 80) {
    typed++;
    typeTimer = now;
    drawTyped();
  } else if (typed >= len && activeMelody == nullptr && now - typeTimer > 2800) {
    wordIndex = (wordIndex + 1) % getWordCount();
    startCurrentWord();
  }
}

// ---------- IDLE MATA (ADAPTASI REFERENSI: NORMAL, KAGET, MARAH, SENANG) ----------
const unsigned long EYE_DEBOUNCE_MS = 30;
const unsigned long EYE_HOLD_MS     = 600;   // lebih lama dari ini = ditahan (SENANG)
const unsigned long EYE_DOUBLE_MS   = 300;   // jeda maksimal antar 2 tap (MARAH)

const uint16_t EYE_BLACK = 0x0000;
const uint16_t EYE_CYAN  = 0x07FF;
const uint16_t EYE_WHITE = 0xFFFF;
const uint16_t EYE_RED   = 0xF800;
const uint16_t EYE_PINK  = 0xFB56;

const int EYE_CH = 160;                      // Tinggi canvas mata (240x160, di tengah layar)

EyeMood eyeMood = EYE_NORMAL;
unsigned long eyeMoodEnd = 0;

// Ukuran & posisi mata saat ini (bergerak halus menuju target)
float eyeW = 72.0f, eyeH = 92.0f, eyeShiftX = 0.0f, eyeShiftY = 0.0f;
float eyeLookX = 0.0f, eyeLookY = 0.0f;
unsigned long eyeNextBlink = 2000, eyeBlinkStart = 0, eyeNextLook = 1500;
unsigned long eyeLastFrame = 0;

// Status sensor sentuh khusus mode Idle Mata
bool eyeTouchStable = false, eyeTouchRaw = false, eyeHolding = false;
unsigned long eyeTouchChanged = 0, eyePressStart = 0, eyeReleaseAt = 0;
int eyeTapCount = 0;

// Melodi non-blocking: {frekuensi Hz, lama ms}, 0 = jeda, {0, 0} = selesai
const EyeNote EYE_SFX_KAGET[]  = {{900, 60}, {1800, 120}, {0, 0}};
const EyeNote EYE_SFX_MARAH[]  = {{300, 150}, {0, 50}, {250, 150}, {0, 50}, {200, 300}, {0, 0}};
const EyeNote EYE_SFX_SENANG[] = {{1047, 100}, {1319, 100}, {1568, 100}, {2093, 200}, {0, 0}};

const EyeNote *eyeMelody = nullptr;
unsigned long eyeNoteEnd = 0;

void stopEyeMelody() {
  eyeMelody = nullptr;
  stopBuzzerNow();
}

void playCurrentEyeNote() {
  if (!eyeMelody) return;
  buzzerActive = false;                      // Buzzer dikendalikan melodi mata
  if (eyeMelody->frek > 0) {
    tone(BUZZER_PIN, eyeMelody->frek);
  } else {
    stopBuzzerNow();
  }
  eyeNoteEnd = millis() + eyeMelody->lama;
}

void updateEyeSound() {
  if (!eyeMelody || (long)(millis() - eyeNoteEnd) < 0) return;
  eyeMelody++;
  if (eyeMelody->lama == 0) {
    stopEyeMelody();
  } else {
    playCurrentEyeNote();
  }
}

void setEyeMood(EyeMood m, unsigned long durasi) {
  eyeMood = m;
  eyeMoodEnd = millis() + durasi;
  eyeBlinkStart = 0;

  if (m == EYE_KAGET) eyeMelody = EYE_SFX_KAGET;
  else if (m == EYE_MARAH) eyeMelody = EYE_SFX_MARAH;
  else if (m == EYE_SENANG) eyeMelody = EYE_SFX_SENANG;
  else eyeMelody = nullptr;

  if (eyeMelody) playCurrentEyeNote();
}

void enterEyesMode() {
  unsigned long now = millis();
  screen = SC_EYES;
  stopEyeMelody();
  tft.fillScreen(EYE_BLACK);

  eyeMood = EYE_NORMAL;
  eyeMoodEnd = 0;
  eyeW = 72.0f;
  eyeH = 92.0f;
  eyeShiftX = 0.0f;
  eyeShiftY = 0.0f;
  eyeLookX = 0.0f;
  eyeLookY = 0.0f;
  eyeBlinkStart = 0;
  eyeNextBlink = now + 2000;
  eyeNextLook = now + 1500;
  eyeLastFrame = 0;

  bool raw = (digitalRead(TOUCH_PIN) == HIGH);
  eyeTouchStable = raw;
  eyeTouchRaw = raw;
  eyeHolding = false;
  eyeTouchChanged = now;
  eyePressStart = now;
  eyeReleaseAt = now;
  eyeTapCount = 0;
}

void closeEyesMode() {
  stopEyeMelody();
  releaseCanvas();
}

void readEyeTouch() {
  unsigned long now = millis();
  bool baca = (digitalRead(TOUCH_PIN) == HIGH);

  if (baca != eyeTouchRaw) {
    eyeTouchRaw = baca;
    eyeTouchChanged = now;
  }

  if (now - eyeTouchChanged >= EYE_DEBOUNCE_MS && baca != eyeTouchStable) {
    eyeTouchStable = baca;
    if (eyeTouchStable) {                    // baru disentuh
      eyePressStart = now;
    } else if (eyeHolding) {                 // dilepas setelah ditahan
      eyeHolding = false;
      eyeMoodEnd = now + 800;                // senangnya masih sisa sebentar
    } else {                                 // dilepas setelah tap pendek
      eyeTapCount++;
      eyeReleaseAt = now;
      if (eyeTapCount == 2) {
        eyeTapCount = 0;
        setEyeMood(EYE_MARAH, 2500);
        Serial.println("[EYES] DOUBLE TAP -> MARAH");
      }
    }
  }

  // Ditahan -> SENANG selama ditahan
  if (eyeTouchStable && !eyeHolding && now - eyePressStart >= EYE_HOLD_MS) {
    eyeHolding = true;
    eyeTapCount = 0;
    setEyeMood(EYE_SENANG, 0);
    Serial.println("[EYES] DITAHAN -> SENANG");
  }

  // Sekali tap: pastikan tidak ada tap kedua yang menyusul -> KAGET
  if (eyeTapCount == 1 && !eyeTouchStable && now - eyeReleaseAt > EYE_DOUBLE_MS) {
    eyeTapCount = 0;
    setEyeMood(EYE_KAGET, 1500);
    Serial.println("[EYES] SINGLE TAP -> KAGET");
  }
}

void updateEyeAnimation() {
  unsigned long now = millis();

  if (eyeMood != EYE_NORMAL && !eyeHolding && (long)(now - eyeMoodEnd) >= 0) {
    eyeMood = EYE_NORMAL;
  }

  float tW = 72.0f, tH = 92.0f, tX = 0.0f, tY = 0.0f;

  if (eyeMood == EYE_NORMAL) {
    if (now >= eyeNextLook) {                // melirik acak
      eyeLookX = (float)random(-18, 19);
      eyeLookY = (float)random(-11, 12);
      eyeNextLook = now + random(1000, 3000);
    }
    tX = eyeLookX;
    tY = eyeLookY;

    if (now >= eyeNextBlink) {               // kedip acak
      eyeBlinkStart = now;
      eyeNextBlink = now + random(2000, 5000);
    }
    if (eyeBlinkStart && now - eyeBlinkStart < 150) tH = 8.0f;
  } else if (eyeMood == EYE_KAGET) {
    tW = 84.0f;
    tH = 116.0f;
  } else if (eyeMood == EYE_MARAH) {
    tH = 78.0f;
    tX = ((now / 60) % 2) ? 6.0f : -6.0f;    // gemetar
  } else if (eyeMood == EYE_SENANG) {
    tY = sinf(now / 120.0f) * 8.0f;          // goyang naik turun
  }

  // Easing halus: tiap frame menempuh setengah jarak ke target
  eyeW      += (tW - eyeW)      * 0.5f;
  eyeH      += (tH - eyeH)      * 0.5f;
  eyeShiftX += (tX - eyeShiftX) * 0.5f;
  eyeShiftY += (tY - eyeShiftY) * 0.5f;
}

void drawEyeHeart(Adafruit_GFX &g, int x, int y, int r) {
  g.fillCircle(x - r, y, r, EYE_PINK);
  g.fillCircle(x + r, y, r, EYE_PINK);
  g.fillTriangle(x - 2 * r, y + r / 2, x + 2 * r, y + r / 2, x, y + 3 * r, EYE_PINK);
}

void drawSingleEye(Adafruit_GFX &g, int centerX, int baseY, bool isLeft) {
  int w = (int)eyeW;
  int h = (int)eyeH;
  int x = centerX - w / 2 + (int)eyeShiftX;
  int y = baseY + EYE_CH / 2 - h / 2 + (int)eyeShiftY;
  int r = min(22, h / 2);
  uint16_t warna = (eyeMood == EYE_MARAH) ? EYE_RED : EYE_CYAN;

  g.fillRoundRect(x, y, w, h, r, warna);

  if (eyeMood == EYE_NORMAL && h > 28) {     // kilau mata
    g.fillCircle(x + w - 20, y + 20, 8, EYE_WHITE);
  } else if (eyeMood == EYE_MARAH) {         // alis miring: potong atas pakai segitiga hitam
    if (isLeft) g.fillTriangle(x, y - 1, x + w, y - 1, x + w, y + h / 2, EYE_BLACK);
    else        g.fillTriangle(x, y - 1, x + w, y - 1, x, y + h / 2, EYE_BLACK);
  } else if (eyeMood == EYE_SENANG) {        // bentuk ^ ^ : potong bawah pakai lingkaran hitam
    int cutTop = y + h * 6 / 10;
    g.fillRect(x, cutTop, w, h - (h * 6 / 10) + 2, EYE_BLACK);
    g.fillCircle(x + w / 2, y + h * 7 / 10, max(4, w / 2 - 5), EYE_BLACK);
  }
}

void renderEyesTo(Adafruit_GFX &g, int baseY) {
  g.fillRect(0, baseY, SCREEN_W, EYE_CH, EYE_BLACK);
  drawSingleEye(g, 68, baseY, true);
  drawSingleEye(g, 172, baseY, false);

  if (eyeMood == EYE_SENANG) {
    g.fillRoundRect(24, baseY + 124, 44, 13, 6, EYE_PINK);   // pipi merona kiri
    g.fillRoundRect(172, baseY + 124, 44, 13, 6, EYE_PINK);  // pipi merona kanan
    int naik = (millis() / 15) % 56;
    drawEyeHeart(g, 120, baseY + 84 - naik, 6);              // hati melayang
  }
}

void updateEyes() {
  readEyeTouch();                            // dibaca terus, tanpa delay()
  updateEyeSound();

  unsigned long now = millis();
  if (eyeLastFrame != 0 && now - eyeLastFrame < 33) return;  // ~30 fps
  eyeLastFrame = now;

  updateEyeAnimation();

  int screenY = UI_Y + (240 - EYE_CH) / 2;   // UI_Y + 40 (tengah simetris di 240x240 & 240x280)
  if (ensureCanvasSize(EYE_CH)) {
    renderEyesTo(*canvas, 0);
    tft.drawRGBBitmap(0, screenY, canvas->getBuffer(), SCREEN_W, EYE_CH);
  } else {
    renderEyesTo(tft, screenY);
  }
}

// ============================================================
// FITUR ESP-NOW: RADAR PROXIMITY + REUNION + LINTAS LAYAR + CO-OP COMBO
// ============================================================
static portMUX_TYPE espNowMux = portMUX_INITIALIZER_UNLOCKED;
static const int RX_QUEUE_SIZE = 8;
static QueuedPacket rxQueue[RX_QUEUE_SIZE];
static volatile int rxHead = 0, rxTail = 0;

// Diagnostik ESP-NOW (membantu pantau TX/RX & channel secara langsung)
static volatile uint32_t espNowTxOk = 0;
static volatile uint32_t espNowTxFail = 0;
static volatile uint32_t espNowTxErr = 0;
static volatile uint32_t espNowRxCount = 0;
static volatile uint32_t espNowWrongMacCount = 0;
static uint8_t lastWrongMac[6] = {0};
static uint8_t radarActiveChannel = ESPNOW_CHANNEL;
static unsigned long lastRadarDebugLog = 0;

#if !(defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3)
// Fallback penangkap RSSI untuk ESP32 Arduino Core 2.x
static volatile int promiscuousPeerRssi = -65;

void onPromiscuousRx(void *buf, wifi_promiscuous_pkt_type_t type) {
  if (type != WIFI_PKT_MGMT) return;
  const wifi_promiscuous_pkt_t *ppkt = (const wifi_promiscuous_pkt_t *)buf;
  if (ppkt->rx_ctrl.sig_len < 24) return;
  const uint8_t *srcMac = ppkt->payload + 10;
  if (memcmp(srcMac, PEER_MAC, 6) == 0) {
    promiscuousPeerRssi = ppkt->rx_ctrl.rssi;
  }
}
#endif

void enqueueIncomingPacket(const uint8_t *srcMac, const uint8_t *data, int len, int rssi) {
  if (!srcMac || !data || len != (int)sizeof(EspNowPacket)) return;

  EspNowPacket incoming;
  memcpy(&incoming, data, sizeof(EspNowPacket));
  if (incoming.magic != ESPNOW_MAGIC) return;

  if (memcmp(srcMac, PEER_MAC, 6) != 0) {
    portENTER_CRITICAL(&espNowMux);
    memcpy(lastWrongMac, srcMac, 6);
    espNowWrongMacCount++;
    portEXIT_CRITICAL(&espNowMux);
    return;
  }

  portENTER_CRITICAL(&espNowMux);
  espNowRxCount++;
  int nextHead = (rxHead + 1) % RX_QUEUE_SIZE;
  if (nextHead != rxTail) {
    rxQueue[rxHead].pkt = incoming;
    rxQueue[rxHead].rssi = rssi;
    rxHead = nextHead;
  }
  portEXIT_CRITICAL(&espNowMux);
}

#if defined(ESP_IDF_VERSION) && ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 5, 0)
void onEspNowSend(const wifi_tx_info_t *tx_info, esp_now_send_status_t status) {
  (void)tx_info;
#else
void onEspNowSend(const uint8_t *mac_addr, esp_now_send_status_t status) {
  (void)mac_addr;
#endif
  if (status == ESP_NOW_SEND_SUCCESS) espNowTxOk++;
  else espNowTxFail++;
}

#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
void onEspNowRecv(const esp_now_recv_info_t *info, const uint8_t *data, int len) {
  int rssi = (info && info->rx_ctrl) ? info->rx_ctrl->rssi : -60;
  enqueueIncomingPacket(info ? info->src_addr : nullptr, data, len, rssi);
}
#else
void onEspNowRecv(const uint8_t *mac, const uint8_t *data, int len) {
  enqueueIncomingPacket(mac, data, len, promiscuousPeerRssi);
}
#endif

bool popIncomingPacket(QueuedPacket &out) {
  bool hasData = false;
  portENTER_CRITICAL(&espNowMux);
  if (rxTail != rxHead) {
    out = rxQueue[rxTail];
    rxTail = (rxTail + 1) % RX_QUEUE_SIZE;
    hasData = true;
  }
  portEXIT_CRITICAL(&espNowMux);
  return hasData;
}

void sendEspPacket(EspPacketType type, uint8_t param = 0, uint16_t value = 0) {
  EspNowPacket pkt;
  pkt.magic = ESPNOW_MAGIC;
  pkt.type = (uint8_t)type;
  pkt.param = param;
  pkt.value = value;
  if (esp_now_send(PEER_MAC, (const uint8_t *)&pkt, sizeof(pkt)) != ESP_OK) {
    espNowTxErr++;
  }
}

// ---------- STATE RADAR & EVENT ----------
enum RadarState { RS_SCANNING, RS_REUNION, RS_CONNECTED, RS_FIREWORKS };
RadarState radarState = RS_SCANNING;
bool espNowActive = false;
bool wifiWasConnectedBeforeRadar = false;

// Proximity & RSSI smoothing
int rssiSamples[4] = {-90, -90, -90, -90};
int rssiSampleIdx = 0;
int rssiSampleCount = 0;
int avgRssi = -90;
int nearStreak = 0;
unsigned long lastPeerSeen = 0;
unsigned long lastPingSent = 0;
unsigned long lastRadarBeep = 0;
unsigned long lastRadarFrame = 0;
int radarRadius = 10;
int prevRadarRadius = -1;
int radarAngle = 0;
int prevRadarAngle = -1;

// Event Poin 2: Reunion + Duet + Encounter Counter
uint16_t encounterCount = 0;
uint16_t comboCount = 0;
unsigned long reunionStartMs = 0;
unsigned long lastReunionFrame = 0;
bool duetNextDue = false;
uint8_t pendingDuetStep = 0;
unsigned long duetTriggerAt = 0;

// Event Poin 1: Cross-Screen Handoff (0=Hati, 1=Bintang, 2=Kilat)
const char *OBJ_NAMES[3] = {"Hati", "Bintang", "Kilat"};
uint8_t selectedObj = 0;

enum FlyMode { FLY_NONE, FLY_OUT, FLY_IN, FLY_BOUNCE };
FlyMode flyMode = FLY_NONE;
uint8_t flyObjType = 0;
float flyX = 120.0f;
float flyY = 60.0f;
float flyVx = 0.0f;
int flyBounceTicks = 0;
unsigned long lastConnectedFrame = 0;

// Event Poin 4: Co-op Touch Combo & Fireworks
unsigned long myLastTouchMs = 0;
unsigned long peerLastTouchMs = 0;
unsigned long fireworksStartMs = 0;
unsigned long lastFireworkFrame = 0;

struct Spark {
  float x, y, vx, vy;
  uint16_t color;
  bool active;
};
const int SPARK_COUNT = 24;
Spark sparks[SPARK_COUNT];
int fireworkWave = 0;

// ---------- GAMBAR OBJEK LINTAS LAYAR ----------
void drawHeartIcon(Adafruit_GFX &g, int cx, int cy, int r, uint16_t color) {
  int half = max(3, r / 2);
  g.fillCircle(cx - half, cy - half / 2, half, color);
  g.fillCircle(cx + half, cy - half / 2, half, color);
  g.fillTriangle(cx - r, cy - half / 4, cx + r, cy - half / 4, cx, cy + r, color);
}

void drawStarIcon(Adafruit_GFX &g, int cx, int cy, int r, uint16_t color) {
  int inner = max(3, r * 2 / 5);
  g.fillTriangle(cx, cy - r, cx - inner, cy, cx + inner, cy, color);
  g.fillTriangle(cx, cy + r, cx - inner, cy, cx + inner, cy, color);
  g.fillTriangle(cx - r, cy, cx, cy - inner, cx, cy + inner, color);
  g.fillTriangle(cx + r, cy, cx, cy - inner, cx, cy + inner, color);
}

void drawBoltIcon(Adafruit_GFX &g, int cx, int cy, int r, uint16_t color) {
  g.fillTriangle(cx + 2, cy - r, cx - r / 2, cy + 2, cx + 2, cy + 2, color);
  g.fillTriangle(cx - 2, cy + r, cx + r / 2, cy - 2, cx - 2, cy - 2, color);
}

void drawThrowObject(Adafruit_GFX &g, uint8_t objType, int cx, int cy, int size) {
  if (objType == 0) {
    drawHeartIcon(g, cx, cy, size, ST77XX_MAGENTA);
    drawHeartIcon(g, cx, cy, max(4, size - 5), ST77XX_RED);
  } else if (objType == 1) {
    drawStarIcon(g, cx, cy, size, ST77XX_YELLOW);
    g.fillCircle(cx, cy, max(3, size / 4), ST77XX_WHITE);
  } else {
    drawBoltIcon(g, cx, cy, size, ST77XX_CYAN);
  }
}

uint16_t rssiToColor(int rssi, bool peerVisible) {
  if (!peerVisible) return ST77XX_CYAN;
  if (rssi >= RSSI_NEAR_THRESHOLD) return ST77XX_MAGENTA;
  if (rssi >= -65) return ST77XX_YELLOW;
  return ST77XX_BLUE;
}

// ---------- UI & LOGIKA SCANNING ----------
void drawRadarStaticFrame() {
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, "RADAR ESP-NOW", UI_Y + 8, 2, ST77XX_GREEN);
  centerText(tft, IS_INITIATOR ? "Riki (Kiri)" : "Ziva (Kanan)", UI_Y + 28, 1, ST77XX_WHITE);
  int cx = SCREEN_W / 2;
  int cy = UI_Y + 106;
  tft.drawCircle(cx, cy, 62, 0x2104);
  tft.drawCircle(cx, cy, 40, 0x2104);
  tft.drawCircle(cx, cy, 20, 0x2104);
  tft.drawFastHLine(cx - 62, cy, 124, 0x2104);
  tft.drawFastVLine(cx, cy - 62, 124, 0x2104);
  centerText(tft, "Tahan Touch/Back: batal", UI_Y + 226, 1, ST77XX_YELLOW);
  prevRadarRadius = -1;
  prevRadarAngle = -1;
}

void drawRadarStatusBar(bool peerVisible) {
  tft.fillRect(0, UI_Y + 174, SCREEN_W, 48, ST77XX_BLACK);
  uint16_t col = rssiToColor(avgRssi, peerVisible);

  String statusText = String("Mencari ") + PEER_LABEL + "...";
  if (peerVisible) {
    if (avgRssi >= RSSI_NEAR_THRESHOLD) statusText = "SANGAT DEKAT!";
    else if (avgRssi >= -65) statusText = "Mendekat...";
    else statusText = "Terdeteksi (Jauh)";
  }
  centerText(tft, statusText, UI_Y + 176, 2, col);

  // Bar sinyal kedekatan (-90 dBm .. -35 dBm)
  int barW = 0;
  if (peerVisible) {
    int clamped = constrain(avgRssi, -90, -35);
    barW = map(clamped, -90, -35, 8, 156);
  }
  tft.drawRoundRect(40, UI_Y + 198, 160, 12, 4, ST77XX_WHITE);
  if (barW > 0) tft.fillRect(42, UI_Y + 200, barW, 8, col);

  String rssiTxt = peerVisible
    ? (String(avgRssi) + " dBm | RX:" + String((unsigned long)espNowRxCount))
    : ("Ch" + String(radarActiveChannel) + " TX:" + String((unsigned long)espNowTxOk) + "/" + String((unsigned long)espNowTxFail) + " RX:0");
  centerText(tft, rssiTxt, UI_Y + 214, 1, ST77XX_WHITE);
}

void updateRadarScanning() {
  unsigned long now = millis();
  bool peerVisible = (lastPeerSeen > 0 && now - lastPeerSeen < 2000);

  if (now - lastPingSent >= 250) {
    lastPingSent = now;
    sendEspPacket(PKT_PING, 0, encounterCount);
    drawRadarStatusBar(peerVisible);
  }

  // Buzzer ping makin cepat saat peer mendekat
  if (peerVisible) {
    int clamped = constrain(avgRssi, -85, -40);
    unsigned long interval = (unsigned long)map(clamped, -85, -40, 950, 180);
    uint16_t freq = (uint16_t)map(clamped, -85, -40, 900, 1850);
    if (now - lastRadarBeep >= interval) {
      lastRadarBeep = now;
      playToneAsync(freq, 22);
    }
  }

  // Animasi sweep & ring radar (zero-RAM direct draw)
  if (now - lastRadarFrame >= 55) {
    lastRadarFrame = now;
    int cx = SCREEN_W / 2;
    int cy = UI_Y + 106;
    uint16_t col = rssiToColor(avgRssi, peerVisible);

    if (prevRadarRadius > 0) {
      tft.drawCircle(cx, cy, prevRadarRadius, ST77XX_BLACK);
    }
    if (prevRadarAngle >= 0) {
      float rad = prevRadarAngle * 0.0174533f;
      tft.drawLine(cx, cy, cx + (int)(cosf(rad) * 58), cy + (int)(sinf(rad) * 58), ST77XX_BLACK);
    }

    // Kembalikan grid tipis
    tft.drawCircle(cx, cy, 62, 0x2104);
    tft.drawCircle(cx, cy, 40, 0x2104);
    tft.drawCircle(cx, cy, 20, 0x2104);
    tft.drawFastHLine(cx - 62, cy, 124, 0x2104);
    tft.drawFastVLine(cx, cy - 62, 124, 0x2104);

    radarRadius += 4;
    if (radarRadius > 60) radarRadius = 8;
    radarAngle = (radarAngle + 15) % 360;

    float rad = radarAngle * 0.0174533f;
    tft.drawCircle(cx, cy, radarRadius, col);
    tft.drawLine(cx, cy, cx + (int)(cosf(rad) * 58), cy + (int)(sinf(rad) * 58), col);
    tft.fillCircle(cx, cy, 4, col);

    prevRadarRadius = radarRadius;
    prevRadarAngle = radarAngle;
  }
}

// ---------- EVENT POIN 2: REUNION + DUET BUZZER + STREAK ----------
uint16_t calcFriendshipLevel(uint16_t meets) {
  return (meets / 3) + 1;
}

void drawConnectedHeader();

void enterConnectedMode() {
  radarState = RS_CONNECTED;
  flyMode = FLY_NONE;
  myLastTouchMs = 0;
  peerLastTouchMs = 0;
  lastPeerSeen = millis();

  tft.fillScreen(ST77XX_BLACK);
  drawConnectedHeader();
}

void startReunion(uint16_t countValue) {
  encounterCount = countValue;
  prefs.putUInt("meets", encounterCount);
  radarState = RS_REUNION;
  reunionStartMs = millis();
  lastReunionFrame = 0;
  duetNextDue = false;

  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, String("KETEMU ") + PEER_UPPER + "!", UI_Y + 14, 3, ST77XX_MAGENTA);
  String sub = "Ke-" + String(encounterCount) + "  Lv." + String(calcFriendshipLevel(encounterCount));
  centerText(tft, sub, UI_Y + 192, 2, ST77XX_YELLOW);
  centerText(tft, "Saling menyapa...", UI_Y + 218, 1, ST77XX_CYAN);

  if (IS_INITIATOR) {
    // Device A mulai nada duet pertama (C6), lalu kirim step 1 ke Device B
    playToneAsync(1047, 130);
    pendingDuetStep = 1;
    duetTriggerAt = millis() + 180;
    duetNextDue = true;
  }
}

void handleDuetStep(uint8_t step) {
  if (radarState != RS_REUNION) return;
  if (step == 1 && !IS_INITIATOR) {
    playToneAsync(1319, 130);          // Device B balas E6
    pendingDuetStep = 2;
    duetTriggerAt = millis() + 180;
    duetNextDue = true;
  } else if (step == 2 && IS_INITIATOR) {
    playToneAsync(1568, 130);          // Device A balas G6
    pendingDuetStep = 3;
    duetTriggerAt = millis() + 180;
    duetNextDue = true;
  } else if (step == 3 && !IS_INITIATOR) {
    playToneAsync(2093, 210);          // Device B tutup C7
  }
}

void updateReunion() {
  unsigned long now = millis();

  if (duetNextDue && (long)(now - duetTriggerAt) >= 0) {
    duetNextDue = false;
    sendEspPacket(PKT_DUET_STEP, pendingDuetStep, encounterCount);
  }

  if (now - lastReunionFrame >= 45) {
    lastReunionFrame = now;
    int lookDir = IS_INITIATOR ? 18 : -18;   // A melirik kanan, B melirik kiri
    int pulse = ((now / 180) % 2 == 0) ? 14 : 18;

    if (ensureCanvas()) {
      canvas->fillScreen(ST77XX_BLACK);
      // Mata senang (^ ^) condong menghadap device sebelah
      int lx = 70 + lookDir;
      int rx = 170 + lookDir;
      int cy = 70;
      canvas->fillCircle(lx, cy, 30, ST77XX_CYAN);
      canvas->fillCircle(lx, cy + 15, 28, ST77XX_BLACK);
      canvas->fillCircle(rx, cy, 30, ST77XX_CYAN);
      canvas->fillCircle(rx, cy + 15, 28, ST77XX_BLACK);
      // Pipi & hati berdenyut di sisi menghadap teman
      canvas->fillCircle(lx - 22, cy + 12, 6, ST77XX_MAGENTA);
      canvas->fillCircle(rx + 22, cy + 12, 6, ST77XX_MAGENTA);
      drawHeartIcon(*canvas, 120 + lookDir * 2, 24, pulse, ST77XX_RED);
      tft.drawRGBBitmap(0, UI_Y + 55, canvas->getBuffer(), SCREEN_W, 120);
    }
  }

  if (now - reunionStartMs >= 2600) {
    enterConnectedMode();
  }
}

// ---------- EVENT POIN 1 & 4: MODE TERHUBUNG (LINTAS LAYAR + CO-OP COMBO) ----------
void drawConnectedHeader() {
  tft.fillRect(0, UI_Y, SCREEN_W, 56, ST77XX_BLACK);
  centerText(tft, "TERHUBUNG", UI_Y + 6, 2, ST77XX_GREEN);
  String info = "Kirim: < " + String(OBJ_NAMES[selectedObj]) + " >";
  centerText(tft, info, UI_Y + 28, 1, ST77XX_YELLOW);
  String sideHint = IS_INITIATOR ? "Riki (Kiri) --> Ziva" : "Riki <-- Ziva (Kanan)";
  centerText(tft, sideHint, UI_Y + 42, 1, ST77XX_CYAN);

  tft.fillRect(0, UI_Y + 184, SCREEN_W, 56, ST77XX_BLACK);
  String stats = "Ketemu: " + String(encounterCount) + "  Combo: " + String(comboCount);
  centerText(tft, stats, UI_Y + 190, 1, ST77XX_WHITE);
  centerText(tft, "Tap Touch: Lempar / Sentuh Bareng", UI_Y + 208, 1, ST77XX_MAGENTA);
  centerText(tft, "Kiri/Kanan: ganti | Tahan: keluar", UI_Y + 224, 1, ST77XX_YELLOW);
}

void startThrowOut(uint8_t objType) {
  flyMode = FLY_OUT;
  flyObjType = objType;
  flyX = 120.0f;
  flyY = 60.0f;
  // Device A (kiri) lempar ke kanan (+); Device B (kanan) lempar ke kiri (-)
  flyVx = IS_INITIATOR ? 13.0f : -13.0f;
  beepWhoosh();
}

void startThrowIn(uint8_t objType) {
  flyMode = FLY_IN;
  flyObjType = objType;
  // Masuk dari tepi yang berbatasan dengan device pengirim
  flyX = IS_INITIATOR ? (SCREEN_W + 18.0f) : -18.0f;
  flyY = 60.0f;
  flyVx = IS_INITIATOR ? -12.0f : 12.0f;
  beepCatch();
}

void spawnFireworkWave(int cx, int cy) {
  const uint16_t palette[5] = {
    ST77XX_CYAN, ST77XX_YELLOW, ST77XX_MAGENTA, ST77XX_GREEN, ST77XX_ORANGE
  };
  uint16_t baseCol = palette[fireworkWave % 5];
  for (int i = 0; i < SPARK_COUNT; i++) {
    float ang = (2.0f * 3.14159f * i) / SPARK_COUNT;
    float spd = 2.4f + (float)random(10, 42) / 10.0f;
    sparks[i].x = cx;
    sparks[i].y = cy;
    sparks[i].vx = cosf(ang) * spd;
    sparks[i].vy = sinf(ang) * spd;
    sparks[i].color = (i % 3 == 0) ? ST77XX_WHITE : baseCol;
    sparks[i].active = true;
  }
}

void startCoopFireworks(uint16_t newComboCount) {
  comboCount = newComboCount;
  prefs.putUInt("combos", comboCount);
  radarState = RS_FIREWORKS;
  fireworksStartMs = millis();
  lastFireworkFrame = 0;
  fireworkWave = 0;
  myLastTouchMs = 0;
  peerLastTouchMs = 0;

  releaseCanvas();                     // Kembang api digambar full-screen ringan
  tft.fillScreen(ST77XX_BLACK);
  centerText(tft, "CO-OP COMBO!", UI_Y + 95, 3, ST77XX_YELLOW);
  centerText(tft, "Combo ke-" + String(comboCount) + "!", UI_Y + 132, 2, ST77XX_CYAN);
  beepFanfare();
  spawnFireworkWave(SCREEN_W / 2, UI_Y + 70);
}

void updateFireworks() {
  unsigned long now = millis();
  unsigned long elapsed = now - fireworksStartMs;

  if (elapsed >= 950 && fireworkWave == 0) {
    fireworkWave = 1;
    spawnFireworkWave(65, UI_Y + 60);
    playToneAsync(1760, 45);
  } else if (elapsed >= 1850 && fireworkWave == 1) {
    fireworkWave = 2;
    spawnFireworkWave(175, UI_Y + 60);
    playToneAsync(2093, 60);
  }

  if (now - lastFireworkFrame >= 35) {
    lastFireworkFrame = now;
    for (int i = 0; i < SPARK_COUNT; i++) {
      if (!sparks[i].active) continue;
      // Hapus posisi lama
      tft.fillCircle((int)sparks[i].x, (int)sparks[i].y, 3, ST77XX_BLACK);

      sparks[i].x += sparks[i].vx;
      sparks[i].y += sparks[i].vy;
      sparks[i].vy += 0.18f;           // Gravitasi ringan

      if (sparks[i].x < 4 || sparks[i].x >= SCREEN_W - 4 ||
          sparks[i].y < UI_Y + 4 || sparks[i].y >= UI_Y + 236) {
        sparks[i].active = false;
      } else {
        tft.fillCircle((int)sparks[i].x, (int)sparks[i].y, 3, sparks[i].color);
      }
    }
    // Jaga teks tetap terbaca di tengah
    centerText(tft, "CO-OP COMBO!", UI_Y + 95, 3, ST77XX_YELLOW);
    centerText(tft, "Combo ke-" + String(comboCount) + "!", UI_Y + 132, 2, ST77XX_CYAN);
  }

  if (elapsed >= 3000) {
    enterConnectedMode();
  }
}

void handleConnectedTouch() {
  unsigned long now = millis();
  myLastTouchMs = now;
  sendEspPacket(PKT_TOUCH_SYNC, selectedObj, comboCount);

  // Cek apakah teman juga menyentuh dalam rentang waktu Co-op Combo
  if (peerLastTouchMs > 0 && now - peerLastTouchMs <= COOP_TOUCH_WINDOW_MS) {
    uint16_t nextCombo = comboCount + 1;
    sendEspPacket(PKT_COOP_FIRE, 0, nextCombo);
    startCoopFireworks(nextCombo);
    return;
  }

  // Tap tunggal -> lempar objek lintas layar ke teman!
  startThrowOut(selectedObj);
}

void updateConnected() {
  unsigned long now = millis();

  if (now - lastPingSent >= 600) {
    lastPingSent = now;
    sendEspPacket(PKT_PING, 1, encounterCount);
  }

  // Jika peer lama tidak terdengar, kembali ke Radar
  if (now - lastPeerSeen > PEER_LOST_TIMEOUT_MS) {
    beepError();
    message("Terputus", "Mencari ulang...", ST77XX_ORANGE);
    delay(1000);
    radarState = RS_SCANNING;
    nearStreak = 0;
    rssiSampleCount = 0;
    lastPeerSeen = 0;
    releaseCanvas();
    drawRadarStaticFrame();
    return;
  }

  if (now - lastConnectedFrame < 32) return;
  lastConnectedFrame = now;

  bool coopPromptActive = (peerLastTouchMs > 0 && now - peerLastTouchMs <= COOP_TOUCH_WINDOW_MS);

  if (!ensureCanvas()) return;
  canvas->fillScreen(ST77XX_BLACK);

  if (flyMode == FLY_OUT) {
    flyX += flyVx;
    drawThrowObject(*canvas, flyObjType, (int)flyX, (int)flyY, 18);
    // Jejak kecepatan
    int trailX = (int)(flyX - flyVx * 1.4f);
    canvas->fillCircle(trailX, (int)flyY, 5, ST77XX_WHITE);

    bool exited = IS_INITIATOR ? (flyX > SCREEN_W + 20) : (flyX < -20);
    if (exited) {
      flyMode = FLY_NONE;
      // Tepat saat objek keluar tepi layar, kirim sinyal muncul ke device sebelah!
      sendEspPacket(PKT_THROW_ARRIVE, flyObjType, 0);
    }
  } else if (flyMode == FLY_IN) {
    flyX += flyVx;
    drawThrowObject(*canvas, flyObjType, (int)flyX, (int)flyY, 18);
    int trailX = (int)(flyX - flyVx * 1.3f);
    canvas->fillCircle(trailX, (int)flyY, 5, ST77XX_WHITE);

    bool arrivedCenter = IS_INITIATOR ? (flyX <= 120.0f) : (flyX >= 120.0f);
    if (arrivedCenter) {
      flyX = 120.0f;
      flyMode = FLY_BOUNCE;
      flyBounceTicks = 18;
    }
  } else if (flyMode == FLY_BOUNCE) {
    int bounceSize = 18 + (flyBounceTicks % 4) * 2;
    drawThrowObject(*canvas, flyObjType, 120, 60, bounceSize);
    int sparkR = (20 - flyBounceTicks) * 3;
    canvas->drawCircle(120, 60, sparkR, ST77XX_YELLOW);
    if (--flyBounceTicks <= 0) {
      flyMode = FLY_NONE;
    }
  } else if (coopPromptActive) {
    // Teman baru saja menyentuh -> ajak sentuh bareng untuk Co-op Combo!
    int pulse = ((now / 120) % 2 == 0) ? 20 : 25;
    drawStarIcon(*canvas, 120, 42, pulse, ST77XX_YELLOW);
    centerText(*canvas, "TAP SEKARANG!", 82, 2, ST77XX_MAGENTA);
    centerText(*canvas, "untuk Co-op Combo!", 104, 1, ST77XX_CYAN);
  } else {
    // Idle terhubung: mata ramah mengintip ke arah device sebelah
    int lookDir = IS_INITIATOR ? 16 : -16;
    int blinkH = ((now / 2800) % 10 == 0 && (now % 2800) < 120) ? 10 : 66;
    int top = 60 - blinkH / 2;
    int r = min(18, blinkH / 2);
    canvas->fillRoundRect(45 + lookDir, top, 56, blinkH, r, ST77XX_CYAN);
    canvas->fillRoundRect(139 + lookDir, top, 56, blinkH, r, ST77XX_CYAN);
  }

  tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
}

// ---------- PROSES PAKET ESP-NOW DI LOOP UTAMA ----------
void processEspNowPackets() {
  QueuedPacket item;
  while (popIncomingPacket(item)) {
    unsigned long now = millis();
    lastPeerSeen = now;

    // Perbarui rata-rata RSSI
    rssiSamples[rssiSampleIdx] = item.rssi;
    rssiSampleIdx = (rssiSampleIdx + 1) % 4;
    if (rssiSampleCount < 4) rssiSampleCount++;
    int sum = 0;
    for (int i = 0; i < rssiSampleCount; i++) sum += rssiSamples[i];
    avgRssi = sum / rssiSampleCount;

    switch (item.pkt.type) {
      case PKT_PING:
        if (radarState == RS_SCANNING) {
          // Self-healing: jika teman sudah masuk mode terhubung (param == 1), ikut masuk
          if (item.pkt.param == 1) {
            startReunion(item.pkt.value > 0 ? item.pkt.value : encounterCount + 1);
            break;
          }
          if (avgRssi >= RSSI_NEAR_THRESHOLD) {
            nearStreak++;
          } else {
            nearStreak = 0;
          }
          // Device A (Initiator) memicu event pertemuan setelah stabil dekat 3 ping (~0.75s)
          if (IS_INITIATOR && nearStreak >= 3) {
            uint16_t nextMeet = encounterCount + 1;
            sendEspPacket(PKT_MEET_START, 0, nextMeet);
            startReunion(nextMeet);
          }
        } else if (IS_INITIATOR && item.pkt.param == 0 &&
                   (radarState == RS_REUNION || radarState == RS_CONNECTED)) {
          // Self-healing: Device B belum terima PKT_MEET_START -> kirim ulang
          sendEspPacket(PKT_MEET_START, 0, encounterCount);
        }
        break;

      case PKT_MEET_START:
        if (radarState == RS_SCANNING) {
          startReunion(item.pkt.value > 0 ? item.pkt.value : encounterCount + 1);
        }
        break;

      case PKT_DUET_STEP:
        handleDuetStep(item.pkt.param);
        break;

      case PKT_THROW_ARRIVE:
        if (radarState == RS_CONNECTED || radarState == RS_REUNION) {
          if (radarState == RS_REUNION) enterConnectedMode();
          startThrowIn(item.pkt.param % 3);
        }
        break;

      case PKT_TOUCH_SYNC:
        if (radarState == RS_CONNECTED) {
          peerLastTouchMs = now;
          playToneAsync(1500, 35);
          // Jika kita juga baru menyentuh dalam window combo -> picu kembang api!
          if (myLastTouchMs > 0 && now - myLastTouchMs <= COOP_TOUCH_WINDOW_MS) {
            uint16_t nextCombo = max(comboCount, item.pkt.value) + 1;
            sendEspPacket(PKT_COOP_FIRE, 0, nextCombo);
            startCoopFireworks(nextCombo);
          }
        }
        break;

      case PKT_COOP_FIRE:
        if (radarState == RS_CONNECTED || radarState == RS_REUNION) {
          startCoopFireworks(item.pkt.value > 0 ? item.pkt.value : comboCount + 1);
        }
        break;

      case PKT_BYE:
        if (radarState != RS_SCANNING) {
          beepBack();
          message(String(PEER_LABEL) + " Keluar", "Kembali scan...", ST77XX_ORANGE);
          delay(1000);
          radarState = RS_SCANNING;
          nearStreak = 0;
          rssiSampleCount = 0;
          lastPeerSeen = 0;
          releaseCanvas();
          drawRadarStaticFrame();
        }
        break;
    }
  }
}

void openRadar() {
  releaseCanvas();
  gif.close();
  message("ESP-NOW", "Menyiapkan Radar...", ST77XX_GREEN);

  wifiWasConnectedBeforeRadar = (WiFi.status() == WL_CONNECTED);

  // Matikan auto-reconnect & modem sleep supaya channel tidak loncat & radio RX selalu aktif
  WiFi.setAutoReconnect(false);
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false, true);
  delay(120);
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);

#if defined(DEVICE_A)
  // Turunkan daya TX ESP32-C3 Super Mini agar paket TX bersih & terbaca ESP32 DevKit
  WiFi.setTxPower(C3_TX_POWER);
#endif

  esp_wifi_set_protocol(WIFI_IF_STA, WIFI_PROTOCOL_11B | WIFI_PROTOCOL_11G | WIFI_PROTOCOL_11N);

  // Kunci channel ESP-NOW agar Device A & B selalu bertemu meski offline
  esp_err_t chErr = esp_wifi_set_channel(ESPNOW_CHANNEL, WIFI_SECOND_CHAN_NONE);
  if (chErr != ESP_OK) {
    delay(100);
    chErr = esp_wifi_set_channel(ESPNOW_CHANNEL, WIFI_SECOND_CHAN_NONE);
  }
  wifi_second_chan_t secCh = WIFI_SECOND_CHAN_NONE;
  esp_wifi_get_channel(&radarActiveChannel, &secCh);

#if !(defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3)
  // Paksa PHY rate 1 Mbps DSSS (paling stabil antar ESP32-C3 dan ESP32 DevKit)
  esp_wifi_config_espnow_rate(WIFI_IF_STA, WIFI_PHY_RATE_1M_L);
#endif

  Serial.printf("[RADAR] %s | MAC: %s | Peer: %02X:%02X:%02X:%02X:%02X:%02X | Ch: %u (err=%d)\n",
                DEVICE_NAME, WiFi.macAddress().c_str(),
                PEER_MAC[0], PEER_MAC[1], PEER_MAC[2], PEER_MAC[3], PEER_MAC[4], PEER_MAC[5],
                radarActiveChannel, (int)chErr);

  if (esp_now_init() != ESP_OK) {
    beepError();
    message("Error", "Gagal ESP-NOW", ST77XX_RED);
    delay(1500);
    showMenu();
    return;
  }

  esp_now_register_send_cb(onEspNowSend);
  esp_now_register_recv_cb(onEspNowRecv);

  esp_now_peer_info_t peerInfo;
  memset(&peerInfo, 0, sizeof(peerInfo));
  memcpy(peerInfo.peer_addr, PEER_MAC, 6);
  peerInfo.channel = 0;                // Ikuti channel STA yang sudah dikunci ke ESPNOW_CHANNEL
  peerInfo.ifidx = WIFI_IF_STA;
  peerInfo.encrypt = false;

  if (esp_now_add_peer(&peerInfo) != ESP_OK) {
    esp_now_deinit();
    beepError();
    message("Error", "Gagal Tambah Peer", ST77XX_RED);
    delay(1500);
    showMenu();
    return;
  }

#if !(defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3)
  wifi_promiscuous_filter_t filt;
  filt.filter_mask = WIFI_PROMIS_FILTER_MASK_MGMT;
  esp_wifi_set_promiscuous_filter(&filt);
  esp_wifi_set_promiscuous_rx_cb(onPromiscuousRx);
  esp_wifi_set_promiscuous(true);
#endif

  espNowActive = true;
  rxHead = rxTail = 0;
  espNowTxOk = 0;
  espNowTxFail = 0;
  espNowTxErr = 0;
  espNowRxCount = 0;
  espNowWrongMacCount = 0;
  lastRadarDebugLog = 0;
  radarState = RS_SCANNING;
  rssiSampleIdx = 0;
  rssiSampleCount = 0;
  avgRssi = -90;
  nearStreak = 0;
  lastPeerSeen = 0;
  lastPingSent = 0;
  lastRadarBeep = 0;
  lastRadarFrame = 0;
  myLastTouchMs = 0;
  peerLastTouchMs = 0;

  screen = SC_RADAR;
  drawRadarStaticFrame();
  drawRadarStatusBar(false);
}

void closeRadar() {
  if (espNowActive) {
    sendEspPacket(PKT_BYE);
    delay(30);
#if !(defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3)
    esp_wifi_set_promiscuous(false);
    esp_wifi_set_promiscuous_rx_cb(nullptr);
#endif
    esp_now_deinit();
    espNowActive = false;
  }
  stopBuzzerNow();
  WiFi.setAutoReconnect(true);

  // Sambungkan kembali WiFi di background bila sebelumnya tersambung
  if (wifiWasConnectedBeforeRadar) {
    String ssid = prefs.getString("ssid", "");
    if (ssid.length()) {
      WiFi.begin(ssid.c_str(), prefs.getString("pass", "").c_str());
    }
  }
}

void updateRadar(int ev) {
  processEspNowPackets();

  unsigned long now = millis();
  if (now - lastRadarDebugLog >= 1000) {
    lastRadarDebugLog = now;
    wifi_second_chan_t secCh = WIFI_SECOND_CHAN_NONE;
    esp_wifi_get_channel(&radarActiveChannel, &secCh);
    Serial.printf("[RADAR] ch=%u txOk=%lu txFail=%lu txErr=%lu rx=%lu wrongMac=%lu rssi=%d state=%d\n",
                  radarActiveChannel,
                  (unsigned long)espNowTxOk,
                  (unsigned long)espNowTxFail,
                  (unsigned long)espNowTxErr,
                  (unsigned long)espNowRxCount,
                  (unsigned long)espNowWrongMacCount,
                  avgRssi,
                  (int)radarState);
    if (espNowWrongMacCount > 0) {
      Serial.printf("[RADAR] Paket JP diterima dari MAC lain: %02X:%02X:%02X:%02X:%02X:%02X\n",
                    lastWrongMac[0], lastWrongMac[1], lastWrongMac[2],
                    lastWrongMac[3], lastWrongMac[4], lastWrongMac[5]);
    }
  }

  switch (radarState) {
    case RS_SCANNING:
      updateRadarScanning();
      break;

    case RS_REUNION:
      updateReunion();
      break;

    case RS_CONNECTED:
      if (ev == EV_LEFT || ev == EV_RIGHT) {
        selectedObj = (selectedObj + (ev == EV_RIGHT ? 1 : 2)) % 3;
        beepClick();
        drawConnectedHeader();
      } else if (ev == EV_TOUCH_TAP || ev == EV_OK) {
        handleConnectedTouch();
      }
      updateConnected();
      break;

    case RS_FIREWORKS:
      updateFireworks();
      break;
  }
}

// ---------- FITUR KOMUNIKASI & SYNC GIF SERVER ----------
String currentUrlGif1 = "";
String currentUrlGif2 = "";
int activeGifSlot = 1;

void * GIFOpenFile(const char *fname, int32_t *pSize) {
  gifFile = LittleFS.open(fname, "r");
  if (gifFile) {
    *pSize = gifFile.size();
    return (void *)&gifFile;
  }
  return NULL;
}

void GIFCloseFile(void *pHandle) {
  File *f = (File *)pHandle;
  if (f) f->close();
}

int32_t GIFReadFile(GIFFILE *pFile, uint8_t *pBuf, int32_t iLen) {
  File *f = (File *)pFile->fHandle;
  int32_t iBytesRead = f->read(pBuf, iLen);
  pFile->iPos += iBytesRead;
  return iBytesRead;
}

int32_t GIFSeekFile(GIFFILE *pFile, int32_t iPosition) {
  File *f = (File *)pFile->fHandle;
  f->seek(iPosition);
  pFile->iPos = (int32_t)f->position();
  return pFile->iPos;
}

// Unduh ke file sementara dulu, supaya GIF lama aman kalau gagal
bool downloadAndSaveGIF(String url, const char* localPath) {
  if (url == "" || url == "null") return false;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.setConnectTimeout(8000);
  http.setTimeout(15000);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  if (!http.begin(client, url)) return false;

  int httpCode = http.GET();
  Serial.printf("GET GIF: %d (%s)\n", httpCode, url.c_str());
  bool ok = false;

  if (httpCode == HTTP_CODE_OK) {
    File file = LittleFS.open("/tmp.gif", "w");
    if (file) {
      int expected = http.getSize();
      int written = http.writeToStream(&file);
      file.close();
      ok = written > 0 && (expected < 0 || written == expected);
      Serial.printf("Tersimpan %d dari %d byte\n", written, expected);
    }
  }
  http.end();

  if (ok) {
    File check = LittleFS.open("/tmp.gif", "r");
    char head[3] = {0};
    check.read((uint8_t *)head, 3);
    check.close();
    ok = (memcmp(head, "GIF", 3) == 0);
  }

  if (ok) {
    LittleFS.remove(localPath);
    ok = LittleFS.rename("/tmp.gif", localPath);
  } else {
    LittleFS.remove("/tmp.gif");
  }
  return ok;
}

void syncOneGif(String newUrl, String &currentUrl, const char* key,
                const char* path, const char* title) {
  if (newUrl == "" || newUrl == "null") {
    if (LittleFS.exists(path)) LittleFS.remove(path);
    if (currentUrl != "") {
      currentUrl = "";
      prefs.putString(key, "");
    }
    return;
  }

  if (newUrl == currentUrl && LittleFS.exists(path)) return;

  message(title, "Menyimpan...", ST77XX_CYAN);
  if (downloadAndSaveGIF(newUrl, path)) {
    currentUrl = newUrl;
    prefs.putString(key, currentUrl);
    beepConfirm();
  } else {
    beepError();
    message("Gagal", "Unduh GIF", ST77XX_RED);
    delay(1500);
  }
}

void syncGifsWithServer() {
  if (WiFi.status() != WL_CONNECTED) return;

  gif.close();
  releaseCanvas();

  String payload;
  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    http.setConnectTimeout(8000);
    http.setTimeout(15000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    if (!http.begin(client, String(API_URL) + "?device=" + DEVICE_ID)) return;
    int httpCode = http.GET();
    Serial.printf("GET API: %d\n", httpCode);
    if (httpCode == HTTP_CODE_OK) payload = http.getString();
    http.end();
  }
  if (payload == "") return;

#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  StaticJsonDocument<1024> doc;
#endif

  DeserializationError err = deserializeJson(doc, payload);
  if (err) {
    Serial.printf("JSON error: %s\n", err.c_str());
    return;
  }

  syncOneGif(doc["gif1"] | "", currentUrlGif1, "url1", "/gif1.gif", "Unduh GIF 1");
  syncOneGif(doc["gif2"] | "", currentUrlGif2, "url2", "/gif2.gif", "Unduh GIF 2");
}

// ---------- DUKUNGAN FUNGSI HALAMAN GIF ----------
unsigned long nextFrame = 0;
int gifX = 0, gifY = 0;

void gifDraw(GIFDRAW *d) {
  static uint16_t line[SCREEN_W];
  int y = gifY + d->iY + d->y;
  if (y < 0 || y >= SCREEN_H) return;

  int drawX = gifX + d->iX;
  int srcStart = 0;
  if (drawX < 0) {
    srcStart = -drawX;
    drawX = 0;
  }

  int w = min((int)d->iWidth - srcStart, SCREEN_W - drawX);
  if (w <= 0) return;

  int run = 0, start = 0;
  for (int i = 0; i < w; i++) {
    uint8_t c = d->pPixels[srcStart + i];
    if (d->ucHasTransparency && c == d->ucTransparent) {
      if (d->ucDisposalMethod == 2) c = d->ucBackground;
      else {
        if (run) tft.drawRGBBitmap(drawX + start, y, line, run, 1);
        run = 0;
        continue;
      }
    }
    if (!run) start = i;
    line[run++] = d->pPalette[c];
  }
  if (run) tft.drawRGBBitmap(drawX + start, y, line, run, 1);
}

const char* slotPath(int slot) {
  return (slot == 1) ? "/gif1.gif" : "/gif2.gif";
}

bool startGifSlot(int slot) {
  const char* path = slotPath(slot);
  if (!LittleFS.exists(path)) return false;

  gif.close();
  releaseCanvas();
  tft.fillScreen(ST77XX_BLACK);

  if (gif.open(path, GIFOpenFile, GIFCloseFile, GIFReadFile, GIFSeekFile, gifDraw)) {
    activeGifSlot = slot;
    gifX = (SCREEN_W - gif.getCanvasWidth()) / 2;
    gifY = (SCREEN_H - gif.getCanvasHeight()) / 2;
    nextFrame = 0;
    screen = SC_GIF;
    return true;
  }
  return false;
}

void openGif() {
  if (WiFi.status() == WL_CONNECTED) {
    message("Memeriksa", "GIF dari Server...", ST77XX_CYAN);
    syncGifsWithServer();
  }

  int otherSlot = (activeGifSlot == 1) ? 2 : 1;
  if (startGifSlot(activeGifSlot)) return;
  if (startGifSlot(otherSlot)) return;

  bool anyExists = LittleFS.exists(slotPath(1)) || LittleFS.exists(slotPath(2));
  beepError();
  if (anyExists) {
    message("Error", "File GIF Rusak", ST77XX_RED);
  } else {
    message("GIF Kosong", "Upload di Web", ST77XX_ORANGE);
  }
  delay(1500);
  showMenu();
}

void switchGifSlot() {
  int target = (activeGifSlot == 1) ? 2 : 1;
  beepClick();
  if (startGifSlot(target)) return;

  message("Slot " + String(target), "Masih kosong", ST77XX_ORANGE);
  delay(900);
  if (!startGifSlot(activeGifSlot)) {
    showMenu();
  }
}

void updateGif() {
  if (millis() < nextFrame) return;
  unsigned long start = millis();
  int wait = 0;
  int more = gif.playFrame(false, &wait);
  if (more <= 0) gif.reset();
  nextFrame = start + max(wait, 10);
}

// ============================================================
// FITUR PESAN & COLEKAN JARAK JAUH VIA SERVER (WEB <-> ESP32 A/B)
// ============================================================
const int QUICK_POKE_COUNT = 5;
const QuickPokePreset QUICK_POKES[QUICK_POKE_COUNT] = {
  { "Colek!",    "poke",  "Colek! Lagi ngapain?" },
  { "Kangen!",   "love",  "Kangen nih! Jangan lupa chat ya" },
  { "Semangat!", "happy", "Semangat ya hari ini, pasti bisa!" },
  { "Ingatkan",  "hug",   "Jangan lupa makan & minum air ya" },
  { "Ngambek!",  "angry", "Hmph! Balas chat dong!" }
};

RemotePoke lastPoke;
String lastPokeId = "";
unsigned long lastPokePollMs = 0;
unsigned long lastAlertAnimMs = 0;
int screenBeforeAlert = SC_MENU;
InboxMode inboxMode = INBOX_VIEW;
int inboxSendIdx = 0;

uint16_t pokeMoodColor(const String &mood) {
  if (mood == "love")  return EYE_PINK;
  if (mood == "poke")  return ST77XX_YELLOW;
  if (mood == "happy") return ST77XX_GREEN;
  if (mood == "angry") return EYE_RED;
  return ST77XX_CYAN; // hug / default
}

const char* pokeMoodTitle(const String &mood) {
  if (mood == "love")  return "KIRIM CINTA!";
  if (mood == "poke")  return "COLEK!";
  if (mood == "happy") return "SEMANGAT!";
  if (mood == "angry") return "NGAMBEK!";
  return "PELUK!";
}

void playPokeMoodSound(const String &mood) {
  if (mood == "love") {
    beepHappy();
  } else if (mood == "poke") {
    playToneBlocking(900, 60, 15);
    playToneBlocking(1800, 120, 25);
    playToneBlocking(1800, 90, 0);
  } else if (mood == "happy") {
    beepFanfare();
  } else if (mood == "angry") {
    playToneBlocking(320, 110, 30);
    playToneBlocking(260, 110, 30);
    playToneBlocking(200, 180, 0);
  } else {
    playToneBlocking(880, 80, 20);
    playToneBlocking(1175, 100, 20);
    playToneBlocking(1319, 140, 0);
  }
}

void drawWrappedCenterText(const String &text, int startY, int maxLines, int textSize, uint16_t color) {
  drawWrappedTextOn(tft, text, startY, maxLines, textSize, color);
}

void drawPokeMoodArt(const String &mood, bool big, int cy) {
  int cx = SCREEN_W / 2;
  tft.fillRect(0, cy - 28, SCREEN_W, 56, ST77XX_BLACK);

  if (mood == "love") {
    drawHeartIcon(tft, cx, cy, big ? 20 : 16, EYE_PINK);
    drawHeartIcon(tft, cx, cy, big ? 13 : 10, EYE_RED);
  } else if (mood == "poke") {
    drawBoltIcon(tft, cx, cy, big ? 22 : 17, ST77XX_YELLOW);
    if (big) tft.drawCircle(cx, cy, 26, ST77XX_ORANGE);
  } else if (mood == "happy") {
    drawStarIcon(tft, cx, cy, big ? 22 : 17, ST77XX_YELLOW);
    tft.fillCircle(cx, cy, 5, ST77XX_WHITE);
  } else if (mood == "angry") {
    int dx = big ? 3 : -3;
    tft.fillRoundRect(cx - 38 + dx, cy - 16, 28, 30, 8, EYE_RED);
    tft.fillRoundRect(cx + 10 + dx, cy - 16, 28, 30, 8, EYE_RED);
    tft.fillTriangle(cx - 38 + dx, cy - 17, cx - 10 + dx, cy - 17, cx - 10 + dx, cy - 2, EYE_BLACK);
    tft.fillTriangle(cx + 10 + dx, cy - 17, cx + 38 + dx, cy - 17, cx + 10 + dx, cy - 2, EYE_BLACK);
  } else {
    drawHeartIcon(tft, cx - 14, cy, big ? 14 : 11, ST77XX_CYAN);
    drawHeartIcon(tft, cx + 14, cy, big ? 14 : 11, EYE_PINK);
  }
}

void saveLastPokeToFS() {
  File f = LittleFS.open("/last_poke.json", "w");
  if (!f) return;
#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  StaticJsonDocument<512> doc;
#endif
  doc["id"] = lastPoke.id;
  doc["sender"] = lastPoke.sender;
  doc["mood"] = lastPoke.mood;
  doc["melody"] = lastPoke.melody;
  doc["message"] = lastPoke.message;
  serializeJson(doc, f);
  f.close();
}

void loadLastPokeFromFS() {
  if (!LittleFS.exists("/last_poke.json")) return;
  File f = LittleFS.open("/last_poke.json", "r");
  if (!f) return;
#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  StaticJsonDocument<512> doc;
#endif
  if (deserializeJson(doc, f) == DeserializationError::Ok) {
    lastPoke.id = doc["id"] | "";
    lastPoke.sender = doc["sender"] | "";
    lastPoke.mood = doc["mood"] | "love";
    lastPoke.melody = doc["melody"] | "default";
    lastPoke.message = doc["message"] | "";
    if (lastPoke.id.length() > 0 && lastPokeId.length() == 0) {
      lastPokeId = lastPoke.id;
    }
  }
  f.close();
}

// Mengembalikan true jika ada pesan BARU (atau forceShowLatest=true dan pesan tersedia)
bool pollServerPoke(bool forceShowLatest) {
  if (WiFi.status() != WL_CONNECTED) return false;

  releaseCanvas();

  String url = String(POKE_API_URL) + "?device=" + DEVICE_ID;
  if (!forceShowLatest && lastPokeId.length() > 0) {
    url += "&lastId=" + lastPokeId;
  }

  String payload;
  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    http.setConnectTimeout(4500);
    http.setTimeout(6000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    if (!http.begin(client, url)) return false;
    int httpCode = http.GET();
    if (httpCode == HTTP_CODE_OK) {
      payload = http.getString();
    }
    http.end();
  }

  if (payload.length() == 0) return false;

#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  StaticJsonDocument<768> doc;
#endif

  if (deserializeJson(doc, payload) != DeserializationError::Ok) return false;

  bool hasNew = doc["hasNew"] | false;
  if (!hasNew || doc["poke"].isNull()) return false;

  String incomingId = doc["poke"]["id"] | "";
  String incomingMsg = doc["poke"]["message"] | "";
  if (incomingId.length() == 0 || incomingMsg.length() == 0) return false;

  bool isBrandNew = (incomingId != lastPokeId);
  lastPoke.id = incomingId;
  lastPoke.sender = doc["poke"]["sender"] | "Web";
  lastPoke.mood = doc["poke"]["mood"] | "love";
  lastPoke.melody = doc["poke"]["melody"] | "default";
  lastPoke.message = incomingMsg;
  lastPokeId = incomingId;

  prefs.putString("lastPoke", lastPokeId);
  saveLastPokeToFS();

  Serial.printf("[POKE] Diterima (%s) dari %s: %s\n",
                lastPoke.mood.c_str(), lastPoke.sender.c_str(), lastPoke.message.c_str());

  return isBrandNew || forceShowLatest;
}

bool sendRemotePokeToPeer(int presetIdx) {
  if (WiFi.status() != WL_CONNECTED) {
    beepError();
    message("WiFi Belum", "Sambung WiFi dulu", ST77XX_RED);
    delay(1500);
    return false;
  }

  releaseCanvas();
  message("Mengirim", String("Ke ") + PEER_LABEL + "...", ST77XX_CYAN);

#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  JsonDocument doc;
#else
  StaticJsonDocument<256> doc;
#endif
  doc["from"] = DEVICE_ID;
  doc["mood"] = QUICK_POKES[presetIdx].mood;
  doc["message"] = QUICK_POKES[presetIdx].message;

  String body;
  serializeJson(doc, body);

  int httpCode = -1;
  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    http.setConnectTimeout(6000);
    http.setTimeout(10000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    if (http.begin(client, POKE_API_URL)) {
      http.addHeader("Content-Type", "application/json");
      if (DEVICE_API_KEY[0] != '\0') {
        http.addHeader("x-device-key", DEVICE_API_KEY);
      }
      httpCode = http.POST(body);
      http.end();
    }
  }

  Serial.printf("[POKE] POST ke %s -> HTTP %d\n", PEER_LABEL, httpCode);
  if (httpCode == HTTP_CODE_OK || httpCode == HTTP_CODE_CREATED) {
    beepConfirm();
    message("Terkirim!", String("Ke ") + PEER_LABEL, ST77XX_GREEN);
    delay(1200);
    return true;
  }

  beepError();
  message("Gagal Kirim", "HTTP " + String(httpCode), ST77XX_RED);
  delay(1500);
  return false;
}

void drawPokeAlertScreen() {
  tft.fillScreen(ST77XX_BLACK);
  uint16_t col = pokeMoodColor(lastPoke.mood);
  centerText(tft, pokeMoodTitle(lastPoke.mood), UI_Y + 8, 2, col);
  drawPokeMoodArt(lastPoke.mood, true, UI_Y + 60);
  centerText(tft, "Dari: " + lastPoke.sender.substring(0, 16), UI_Y + 94, 1, ST77XX_CYAN);
  drawWrappedCenterText(lastPoke.message, UI_Y + 112, 4, 2, ST77XX_WHITE);
  centerText(tft, "Tap: Tutup | Kanan: Balas", UI_Y + 224, 1, ST77XX_YELLOW);
}

void playPokeNotificationAudio() {
  if (!startNamedMelody(lastPoke.melody)) {
    playPokeMoodSound(lastPoke.mood);
  }
}

void showPokeAlert(int returnScreen) {
  screenBeforeAlert = returnScreen;
  screen = SC_POKE_ALERT;
  lastAlertAnimMs = millis();
  releaseCanvas();
  drawPokeAlertScreen();
  playPokeNotificationAudio();
}

void closePokeAlert() {
  stopActiveMelody();
  if (screenBeforeAlert == SC_EYES) {
    enterEyesMode();
  } else {
    showMenu();
  }
}

void drawInboxScreen() {
  tft.fillScreen(ST77XX_BLACK);

  if (inboxMode == INBOX_VIEW) {
    centerText(tft, "PESAN MASUK", UI_Y + 8, 2, EYE_PINK);
    if (lastPoke.message.length() == 0) {
      centerText(tft, "Belum ada pesan", UI_Y + 95, 2, ST77XX_WHITE);
      centerText(tft, String("Kirim dari Web / ") + PEER_LABEL, UI_Y + 125, 1, ST77XX_CYAN);
    } else {
      uint16_t col = pokeMoodColor(lastPoke.mood);
      centerText(tft, pokeMoodTitle(lastPoke.mood), UI_Y + 34, 2, col);
      centerText(tft, "Dari: " + lastPoke.sender.substring(0, 18), UI_Y + 58, 1, ST77XX_CYAN);
      tft.drawFastHLine(20, UI_Y + 72, SCREEN_W - 40, 0x4208);
      drawWrappedCenterText(lastPoke.message, UI_Y + 82, 4, 2, ST77XX_WHITE);
    }
    centerText(tft, "OK: Cek Baru | </>: Kirim", UI_Y + 212, 1, ST77XX_YELLOW);
    centerText(tft, "Tahan: Kembali ke Menu", UI_Y + 226, 1, ST77XX_WHITE);
  } else {
    centerText(tft, "KIRIM JARAK JAUH", UI_Y + 8, 2, ST77XX_CYAN);
    centerText(tft, String("Target: ") + PEER_LABEL, UI_Y + 30, 1, ST77XX_WHITE);

    if (inboxSendIdx == QUICK_POKE_COUNT) {
      centerText(tft, "< LIHAT INBOX >", UI_Y + 106, 2, ST77XX_YELLOW);
      centerText(tft, "Tekan OK untuk kembali baca", UI_Y + 140, 1, ST77XX_WHITE);
    } else {
      const QuickPokePreset &p = QUICK_POKES[inboxSendIdx];
      String moodStr(p.mood);
      uint16_t col = pokeMoodColor(moodStr);
      drawPokeMoodArt(moodStr, true, UI_Y + 68);
      centerText(tft, "< " + String(p.label) + " >", UI_Y + 104, 2, col);
      drawWrappedCenterText(String(p.message), UI_Y + 132, 3, 1, ST77XX_WHITE);
    }

    centerText(tft, "OK/Touch: Kirim | </>: Pilih", UI_Y + 212, 1, ST77XX_YELLOW);
    centerText(tft, "Tahan: Kembali ke Menu", UI_Y + 226, 1, ST77XX_WHITE);
  }
}

void openInbox(InboxMode startMode) {
  releaseCanvas();
  inboxMode = startMode;
  inboxSendIdx = 0;
  screen = SC_INBOX;

  if (startMode == INBOX_VIEW && WiFi.status() == WL_CONNECTED) {
    message("Pesan", "Memeriksa server...", EYE_PINK);
    if (pollServerPoke(true)) {
      playPokeNotificationAudio();
    }
  }
  drawInboxScreen();
}

void handleInboxEvent(int ev) {
  if (inboxMode == INBOX_VIEW) {
    if (ev == EV_LEFT || ev == EV_RIGHT) {
      stopActiveMelody();
      inboxMode = INBOX_SEND;
      inboxSendIdx = 0;
      beepClick();
      drawInboxScreen();
    } else if (ev == EV_OK) {
      stopActiveMelody();
      beepClick();
      if (WiFi.status() == WL_CONNECTED) {
        message("Pesan", "Memeriksa server...", EYE_PINK);
        if (pollServerPoke(true)) {
          playPokeNotificationAudio();
        }
      } else {
        beepError();
        message("WiFi Belum", "Sambung WiFi dulu", ST77XX_RED);
        delay(1200);
      }
      drawInboxScreen();
    }
  } else {
    int totalItems = QUICK_POKE_COUNT + 1;
    if (ev == EV_LEFT) {
      inboxSendIdx = (inboxSendIdx - 1 + totalItems) % totalItems;
      beepClick();
      drawInboxScreen();
    } else if (ev == EV_RIGHT) {
      inboxSendIdx = (inboxSendIdx + 1) % totalItems;
      beepClick();
      drawInboxScreen();
    } else if (ev == EV_OK) {
      if (inboxSendIdx == QUICK_POKE_COUNT) {
        inboxMode = INBOX_VIEW;
        beepClick();
        drawInboxScreen();
      } else {
        sendRemotePokeToPeer(inboxSendIdx);
        drawInboxScreen();
      }
    }
  }
}

void maybePollRemotePoke(unsigned long intervalMs, int currentScreen) {
  if (WiFi.status() != WL_CONNECTED) return;
  unsigned long now = millis();
  if (now - lastPokePollMs < intervalMs) return;
  lastPokePollMs = now;

  if (pollServerPoke(false)) {
    if (currentScreen == SC_EYES) closeEyesMode();
    showPokeAlert(currentScreen);
  }
}

// ---------- SETUP & LOOP ----------
void setup() {
  Serial.begin(115200);
  Serial.printf("\n[BOOT] %s | TFT %dx%d (CS=%d DC=%d RST=%d SCK=%d MOSI=%d)\n",
                DEVICE_NAME, SCREEN_W, SCREEN_H, TFT_CS, TFT_DC, TFT_RST, TFT_SCK, TFT_MOSI);

  pinMode(BTN_LEFT_PIN, INPUT_PULLUP);
  pinMode(BTN_RIGHT_PIN, INPUT_PULLUP);
  if (BTN_OK_PIN >= 0) pinMode(BTN_OK_PIN, INPUT_PULLUP);
  pinMode(TOUCH_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  SPI.begin(TFT_SCK, -1, TFT_MOSI, TFT_CS);
  tft.init(SCREEN_W, SCREEN_H, TFT_SPI_MODE);
  tft.setRotation(TFT_ROT);
  tft.setSPISpeed(40000000);

  if (!LittleFS.begin(true)) {
    beepError();
    message("Error", "Gagal LittleFS", ST77XX_RED);
    delay(1500);
  }

  gif.begin(LITTLE_ENDIAN_PIXELS);
  randomSeed(esp_random());
  prefs.begin("wifi", false);
  currentUrlGif1 = prefs.getString("url1", "");
  currentUrlGif2 = prefs.getString("url2", "");
  lastPokeId = prefs.getString("lastPoke", "");
  encounterCount = (uint16_t)prefs.getUInt("meets", 0);
  comboCount = (uint16_t)prefs.getUInt("combos", 0);
  loadLastPokeFromFS();
  loadWordsFromFS();

  WiFi.mode(WIFI_STA);
#if defined(DEVICE_A)
  WiFi.setTxPower(C3_TX_POWER);
#endif
  Serial.printf("%s | MAC: %s\n", DEVICE_NAME, WiFi.macAddress().c_str());

  String ssid = prefs.getString("ssid", "");
  if (ssid.length()) WiFi.begin(ssid.c_str(), prefs.getString("pass", "").c_str());

  bootAnimation();

  if (ssid.length()) {
    message("Menyambung", ssid, ST77XX_YELLOW);
    unsigned long start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 6000) delay(200);
    if (WiFi.status() == WL_CONNECTED) {
      beepConfirm();
      message("Tersambung!", ssid, ST77XX_GREEN);
      delay(900);
      syncGifsWithServer();
      syncWordsWithServer();
      lastPokePollMs = millis();
      if (pollServerPoke(false)) {
        showPokeAlert(SC_MENU);
        return;
      }
    }
  }
  showMenu();
}

void loop() {
  updateBuzzer();
  updateActiveMelody();
  int ev = readEvent();

  if (ev == EV_BACK && screen != SC_MENU) {
    stopActiveMelody();
    if (screen == SC_POKE_ALERT) {
      beepBack();
      closePokeAlert();
      return;
    }
    if (screen == SC_EYES) closeEyesMode();
    beepBack();
    if (screen == SC_GIF) gif.close();
    if (screen == SC_WIFI) WiFi.scanDelete();
    if (screen == SC_RADAR) closeRadar();
    showMenu();
    return;
  }

  // Di luar Idle Mata & Radar, tap sensor sentuh berperan sebagai tombol OK
  int navEv = (ev == EV_TOUCH_TAP && screen != SC_EYES && screen != SC_RADAR) ? EV_OK : ev;

  switch (screen) {
    case SC_MENU:
      if (navEv == EV_LEFT)  slideMenu(-1);
      if (navEv == EV_RIGHT) slideMenu(1);
      if (navEv == EV_OK) {
        beepConfirm();
        if (menuIndex == 0) openWifi();
        else if (menuIndex == 1) {
          openWords();
        } else if (menuIndex == 2) {
          enterEyesMode();
        } else if (menuIndex == 3) {
          openGif();
        } else if (menuIndex == 4) {
          openRadar();
        } else {
          openInbox(INBOX_VIEW);
        }
      } else {
        maybePollRemotePoke(POKE_POLL_MENU_MS, SC_MENU);
      }
      break;

    case SC_WIFI:
      if (navEv == EV_LEFT)  { netIndex = (netIndex - 1 + netCount) % netCount; beepClick(); drawWifiList(); }
      if (navEv == EV_RIGHT) { netIndex = (netIndex + 1) % netCount; beepClick(); drawWifiList(); }
      if (navEv == EV_OK)    { beepClick(); chooseNetwork(); }
      break;

    case SC_PASS:
      if (navEv != EV_NONE) passwordEvent(navEv);
      break;

    case SC_WORDS:
      if (navEv == EV_LEFT || navEv == EV_RIGHT) {
        int totalW = getWordCount();
        wordIndex = (wordIndex + (navEv == EV_RIGHT ? 1 : totalW - 1)) % totalW;
        beepClick();
        startCurrentWord();
      } else if (navEv == EV_OK) {
        stopActiveMelody();
        beepClick();
        if (WiFi.status() == WL_CONNECTED) {
          message("Ucapan", "Sync dari server...", ST77XX_MAGENTA);
          syncWordsWithServer();
        }
        startCurrentWord();
      }
      updateWords();
      break;

    case SC_EYES:
      if (ev == EV_OK) {
        setEyeMood(EYE_KAGET, 1500);
      }
      updateEyes();
      if (eyeMood == EYE_NORMAL && !eyeHolding && eyeMelody == nullptr) {
        maybePollRemotePoke(POKE_POLL_EYES_MS, SC_EYES);
      }
      break;

    case SC_GIF:
      if (navEv == EV_LEFT || navEv == EV_RIGHT) {
        switchGifSlot();
      } else if (navEv == EV_OK) {
        beepClick();
        openGif();
      } else {
        updateGif();
      }
      break;

    case SC_RADAR:
      updateRadar(ev);
      break;

    case SC_INBOX:
      if (navEv != EV_NONE) handleInboxEvent(navEv);
      break;

    case SC_POKE_ALERT:
      if (navEv == EV_RIGHT) {
        stopActiveMelody();
        beepClick();
        openInbox(INBOX_SEND);
      } else if (navEv == EV_OK || navEv == EV_LEFT) {
        beepClick();
        closePokeAlert();
      } else {
        unsigned long now = millis();
        if (now - lastAlertAnimMs >= 280) {
          lastAlertAnimMs = now;
          bool big = ((now / 280) % 2 == 0);
          drawPokeMoodArt(lastPoke.mood, big, UI_Y + 60);
        }
      }
      break;
  }
}
