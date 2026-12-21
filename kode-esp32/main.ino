// ESP32 GIF Display Firmware — Mendukung Device A (ESP32-C3) & Device B (ESP32 DevKit V1)
// Mengikuti pinout & spesifikasi di spesifikasidevice.md
// Library:
// - Adafruit GFX Library
// - Adafruit ST7735 and ST7789 Library
// - AnimatedGIF (bitbank2)
// - ArduinoJson (v6 atau v7)
// - LittleFS & Preferences (bawaan ESP32 Arduino Core)

#include <new>
#include <SPI.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <AnimatedGIF.h>

// ============================================================
// PILIH PERANGKAT TARGET (aktifkan SALAH SATU saja)
// ============================================================
#define DEVICE_A   // ESP32-C3 Super Mini + TFT 1.3" ST7789 240x240 (tanpa CS)
// #define DEVICE_B // ESP32 DevKit V1 + TFT 1.69" ST7789 240x280 (dengan CS)

#if defined(DEVICE_A) && defined(DEVICE_B)
  #error "Aktifkan hanya salah satu: DEVICE_A atau DEVICE_B!"
#elif !defined(DEVICE_A) && !defined(DEVICE_B)
  #error "Pilih salah satu perangkat: #define DEVICE_A atau #define DEVICE_B!"
#endif

// ---------- URL API SERVER NEXT.JS ----------
const char* API_URL = "https://jipaw.vercel.app/api/get-gifs";

// ---------- KONFIGURASI HARDWARE PER PERANGKAT ----------
#if defined(DEVICE_A)
  // Device A: ESP32-C3 Super Mini (hindari GPIO2, 8, 9, 20, 21)
  #define DEVICE_NAME   "Device A (C3)"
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
  #define BTN_OK_PIN    -1    // Tidak ada tombol ke-3 -> pakai Touch (tap=OK, tahan=BACK)
  #define TOUCH_PIN     3     // TTP223 aktif HIGH
  #define BUZZER_PIN    10    // Basis NPN lewat resistor 1k
#elif defined(DEVICE_B)
  // Device B: ESP32 DevKit V1 (mengikuti skema EasyEDA)
  #define DEVICE_NAME   "Device B (DevKit)"
  #define SCREEN_W      240
  #define SCREEN_H      280
  #define TFT_ROT       2
  #define TFT_SPI_MODE  SPI_MODE0
  #define TFT_CS        5     // D5
  #define TFT_DC        16    // D16
  #define TFT_RST       17    // D17
  #define TFT_SCK       18    // D18
  #define TFT_MOSI      23    // D23

  #define BTN_LEFT_PIN  25    // PB1 (INPUT_PULLUP)
  #define BTN_RIGHT_PIN 26    // PB2 (INPUT_PULLUP)
  #define BTN_OK_PIN    27    // PB3 (INPUT_PULLUP: tap=OK, tahan=BACK)
  #define TOUCH_PIN     33    // TTP223 aktif HIGH (tap=OK/interaksi, tahan=BACK)
  #define BUZZER_PIN    13    // Basis 2N2222 lewat R1 1K
#endif

// Offset vertikal agar UI 240x240 tetap simetris di layar 240x280
const int UI_Y = (SCREEN_H - 240) / 2;

Adafruit_ST7789 tft(&SPI, TFT_CS, TFT_DC, TFT_RST);
GFXcanvas16 *canvas = nullptr;        // Alokasi dinamis agar hemat ~57.6 KB RAM saat TLS/GIF
Preferences prefs;
AnimatedGIF gif;
File gifFile;

enum { EV_NONE, EV_LEFT, EV_RIGHT, EV_OK, EV_BACK, EV_TOUCH_TAP };
enum { SC_MENU, SC_WIFI, SC_PASS, SC_WORDS, SC_EYES, SC_GIF };
int screen = SC_MENU;

// ---------- MANAJEMEN MEMORI CANVAS (HEMAT RAM ESP32-C3) ----------
bool ensureCanvas() {
  if (canvas != nullptr) return true;
  canvas = new (std::nothrow) GFXcanvas16(SCREEN_W, 120);
  if (canvas != nullptr && canvas->getBuffer() == nullptr) {
    delete canvas;
    canvas = nullptr;
  }
  return canvas != nullptr;
}

void releaseCanvas() {
  if (canvas != nullptr) {
    delete canvas;
    canvas = nullptr;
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
      // Auto-repeat kiri/kanan hanya jika tidak sedang menahan combo kiri+kanan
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
  bool touchRaw = (digitalRead(TOUCH_PIN) == HIGH);
  if (touchRaw != touchLast) { touchLast = touchRaw; touchChanged = now; }
  if (now - touchChanged > 35 && touchRaw != touchStable) {
    touchStable = touchRaw;
    if (touchRaw) {
      touchPressed = now;
      touchLongSent = false;
    } else if (!touchLongSent) {
      return EV_TOUCH_TAP;             // Tap singkat: OK atau interaksi mata
    }
  }
  if (touchStable && !touchLongSent && now - touchPressed > 700) {
    touchLongSent = true;
    return EV_BACK;                    // Tahan >= 700ms: kembali ke menu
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
    tft.drawCircle(SCREEN_W / 2, UI_Y + 90, r, ST77XX_CYAN);
    delay(25);
    tft.drawCircle(SCREEN_W / 2, UI_Y + 90, r, ST77XX_BLACK);
  }
  tft.fillCircle(95, UI_Y + 90, 18, ST77XX_CYAN);
  tft.fillCircle(145, UI_Y + 90, 18, ST77XX_CYAN);
  centerText(tft, "HALO!", UI_Y + 135, 3, ST77XX_WHITE);
  centerText(tft, DEVICE_NAME, UI_Y + 168, 1, ST77XX_YELLOW);
  tft.drawRoundRect(40, UI_Y + 190, 160, 14, 6, ST77XX_WHITE);
  for (int w = 0; w <= 156; w += 4) {
    tft.fillRect(42, UI_Y + 192, w, 10, ST77XX_CYAN);
    delay(20);
  }
}

// ---------- MENU UTAMA (geser) ----------
const char *MENU[4] = {"WiFi", "Ucapan", "Idle Mata", "GIF"};
const uint16_t MENU_COLOR[4] = {ST77XX_BLUE, ST77XX_MAGENTA, ST77XX_CYAN, ST77XX_ORANGE};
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
  for (int i = 0; i < 4; i++)
    tft.fillCircle(90 + i * 20, UI_Y + 200, i == menuIndex ? 6 : 3, ST77XX_WHITE);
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
  menuIndex = (menuIndex + dir + 4) % 4;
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
  releaseCanvas();                     // Bebaskan RAM saat scan WiFi
  message("Mencari", "WiFi terdekat...", ST77XX_CYAN);
  WiFi.mode(WIFI_STA);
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
  WiFi.scanDelete();                   // Bebaskan memori daftar scan WiFi

  if (isOpen) {
    connectWifi(chosenSsid, "");
    showMenu();
    return;
  }
  if (chosenSsid == prefs.getString("ssid", "") &&
      connectWifi(chosenSsid, prefs.getString("pass", ""))) {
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

// ---------- UCAPAN ----------
const char *WORDS[] = {"Selamat pagi!", "Semangat ya!", "Jangan lupa\nminum air", "Kamu hebat!", "Istirahat dulu"};
const int WORD_COUNT = sizeof(WORDS) / sizeof(WORDS[0]);
int wordIndex = 0, typed = 0;
unsigned long typeTimer = 0;

void drawTyped() {
  String full = WORDS[wordIndex];
  String part = full.substring(0, typed);
  int split = part.indexOf('\n');

  if (ensureCanvas()) {
    canvas->fillScreen(ST77XX_BLACK);
    if (split < 0) {
      centerText(*canvas, part, 50, 2, ST77XX_YELLOW);
    } else {
      centerText(*canvas, part.substring(0, split), 35, 2, ST77XX_YELLOW);
      centerText(*canvas, part.substring(split + 1), 65, 2, ST77XX_YELLOW);
    }
    tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
  } else {
    tft.fillRect(0, UI_Y + 60, SCREEN_W, 120, ST77XX_BLACK);
    if (split < 0) {
      centerText(tft, part, UI_Y + 110, 2, ST77XX_YELLOW);
    } else {
      centerText(tft, part.substring(0, split), UI_Y + 95, 2, ST77XX_YELLOW);
      centerText(tft, part.substring(split + 1), UI_Y + 125, 2, ST77XX_YELLOW);
    }
  }
}

void updateWords() {
  unsigned long now = millis();
  int len = strlen(WORDS[wordIndex]);
  if (typed < len && now - typeTimer > 90) {
    typed++;
    typeTimer = now;
    drawTyped();
  } else if (typed >= len && now - typeTimer > 2500) {
    wordIndex = (wordIndex + 1) % WORD_COUNT;
    typed = 0;
    typeTimer = now;
  }
}

// ---------- IDLE MATA (+ REAKSI SENTUH) ----------
float eyeX = 0, eyeY = 0;
int targetX = 0, targetY = 0;
unsigned long nextLook = 0, nextBlink = 0, blinkStart = 0, happyUntil = 0;
bool blinking = false;

void triggerHappyEyes() {
  happyUntil = millis() + 1800;
  beepHappy();
}

void renderEyesTo(Adafruit_GFX &g, int baseY) {
  unsigned long now = millis();
  g.fillScreen(ST77XX_BLACK);

  if (now < happyUntil) {
    // Ekspresi mata senang (^ ^) saat sensor sentuh disentuh
    int lx = 70 + (int)(eyeX * 0.3f);
    int rx = 170 + (int)(eyeX * 0.3f);
    int cy = baseY + 65;
    g.fillCircle(lx, cy, 32, ST77XX_CYAN);
    g.fillCircle(lx, cy + 16, 30, ST77XX_BLACK);
    g.fillCircle(rx, cy, 32, ST77XX_CYAN);
    g.fillCircle(rx, cy + 16, 30, ST77XX_BLACK);
    // Pipi merona kecil
    g.fillCircle(lx - 26, cy + 14, 7, ST77XX_MAGENTA);
    g.fillCircle(rx + 26, cy + 14, 7, ST77XX_MAGENTA);
    return;
  }

  int h = 90;
  if (blinking) {
    long t = now - blinkStart;
    if (t < 200) h = max(6L, labs(t - 100) * 90 / 100);
    else { blinking = false; nextBlink = now + random(2000, 5000); }
  }
  int r = min(22, h / 2);
  int top = baseY + 60 + (int)eyeY - h / 2;
  g.fillRoundRect(35 + (int)eyeX, top, 70, h, r, ST77XX_CYAN);
  g.fillRoundRect(135 + (int)eyeX, top, 70, h, r, ST77XX_CYAN);
}

void updateEyes() {
  unsigned long now = millis();
  if (now >= nextLook) {
    targetX = random(-20, 21);
    targetY = random(-12, 13);
    nextLook = now + random(800, 2500);
  }
  eyeX += (targetX - eyeX) * 0.25f;
  eyeY += (targetY - eyeY) * 0.25f;

  if (!blinking && now >= nextBlink) { blinking = true; blinkStart = now; }

  if (ensureCanvas()) {
    renderEyesTo(*canvas, 0);
    tft.drawRGBBitmap(0, UI_Y + 60, canvas->getBuffer(), SCREEN_W, 120);
  } else {
    tft.fillRect(0, UI_Y + 60, SCREEN_W, 120, ST77XX_BLACK);
    renderEyesTo(tft, UI_Y + 60);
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
  client.setInsecure();                 // Sertifikat server tidak diverifikasi (hemat RAM)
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
      int expected = http.getSize();    // -1 kalau server tidak memberi ukuran
      int written = http.writeToStream(&file);
      file.close();
      ok = written > 0 && (expected < 0 || written == expected);
      Serial.printf("Tersimpan %d dari %d byte\n", written, expected);
    }
  }
  http.end();

  if (ok) {                             // Pastikan isinya benar-benar GIF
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
  // Jika slot dikosongkan / dihapus di server, bersihkan file lokal juga
  if (newUrl == "" || newUrl == "null") {
    if (LittleFS.exists(path)) LittleFS.remove(path);
    if (currentUrl != "") {
      currentUrl = "";
      prefs.putString(key, "");
    }
    return;
  }

  if (newUrl == currentUrl && LittleFS.exists(path)) return;   // Sudah terbaru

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

  // Bebaskan buffer canvas & GIF sebelum membuka TLS agar RAM lega (terutama di ESP32-C3)
  gif.close();
  releaseCanvas();

  String payload;
  {                                     // Blok ini membebaskan RAM TLS setelah selesai
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    http.setConnectTimeout(8000);
    http.setTimeout(15000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    if (!http.begin(client, API_URL)) return;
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
  releaseCanvas();                     // GIF tidak butuh GFXcanvas16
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

  // Coba slot aktif; jika kosong, otomatis fallback ke slot lainnya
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

  // Jika slot tujuan kosong, beri tahu sebentar lalu lanjutkan slot yang masih ada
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

// ---------- SETUP & LOOP ----------
void setup() {
  Serial.begin(115200);

  // Inisialisasi tombol, touch, dan buzzer
  pinMode(BTN_LEFT_PIN, INPUT_PULLUP);
  pinMode(BTN_RIGHT_PIN, INPUT_PULLUP);
  if (BTN_OK_PIN >= 0) pinMode(BTN_OK_PIN, INPUT_PULLUP);
  pinMode(TOUCH_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  // Inisialisasi SPI dengan pin khusus board target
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
  prefs.begin("wifi", false);
  currentUrlGif1 = prefs.getString("url1", "");
  currentUrlGif2 = prefs.getString("url2", "");

  WiFi.mode(WIFI_STA);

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
      syncGifsWithServer();            // Tarik update GIF secara otomatis saat boot
    }
  }
  showMenu();
}

void loop() {
  updateBuzzer();
  int ev = readEvent();

  if (ev == EV_BACK && screen != SC_MENU) {
    beepBack();
    if (screen == SC_GIF) gif.close();
    if (screen == SC_WIFI) WiFi.scanDelete();
    showMenu();
    return;
  }

  // Di luar mode Idle Mata, tap sensor sentuh berperan sebagai tombol OK
  int navEv = (ev == EV_TOUCH_TAP && screen != SC_EYES) ? EV_OK : ev;

  switch (screen) {
    case SC_MENU:
      if (navEv == EV_LEFT)  slideMenu(-1);
      if (navEv == EV_RIGHT) slideMenu(1);
      if (navEv == EV_OK) {
        beepConfirm();
        if (menuIndex == 0) openWifi();
        else if (menuIndex == 1) {
          screen = SC_WORDS;
          typed = 0;
          tft.fillScreen(ST77XX_BLACK);
        } else if (menuIndex == 2) {
          screen = SC_EYES;
          happyUntil = 0;
          tft.fillScreen(ST77XX_BLACK);
        } else {
          openGif();
        }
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
        wordIndex = (wordIndex + (navEv == EV_RIGHT ? 1 : WORD_COUNT - 1)) % WORD_COUNT;
        typed = 0;
        beepClick();
      }
      updateWords();
      break;

    case SC_EYES:
      if (ev == EV_TOUCH_TAP || ev == EV_OK) {
        triggerHappyEyes();
      }
      updateEyes();
      delay(10);
      break;

    case SC_GIF:
      if (navEv == EV_LEFT || navEv == EV_RIGHT) {
        switchGifSlot();
      } else if (navEv == EV_OK) {
        // Tekan OK/Touch saat di halaman GIF untuk sinkronisasi ulang dari server
        beepClick();
        openGif();
      } else {
        updateGif();
      }
      break;
  }
}
