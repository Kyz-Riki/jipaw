#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>

// ===== PIN (ESP32-C3 Super Mini) =====
#define TFT_SCLK   4   // SCL di LCD
#define TFT_MOSI   6   // SDA di LCD
#define TFT_RST   10   // RES
#define TFT_DC     3
#define TFT_CS     7
#define TFT_BL     5   // BLK
#define TOUCH_PIN  1   // I/O di TTP223
#define BUZZER_PIN 0   // passive buzzer

// ===== WAKTU SENTUHAN (ms) =====
const unsigned long DEBOUNCE_MS = 30;
const unsigned long HOLD_MS     = 600;  // lebih lama dari ini = ditahan
const unsigned long DOUBLE_MS   = 300;  // jeda maksimal antar 2 tap

// ===== WARNA (RGB565) =====
const uint16_t HITAM = 0x0000;
const uint16_t CYAN  = 0x07FF;
const uint16_t PUTIH = 0xFFFF;
const uint16_t MERAH = 0xF800;
const uint16_t PINK  = 0xFB56;

// Area gambar hanya bagian tengah, supaya hemat RAM
const int CW = 280, CH = 170, CY_LAYAR = 35;

Adafruit_ST7789 tft(TFT_CS, TFT_DC, TFT_RST);
GFXcanvas16 *canvas;

enum Mood { NORMAL, KAGET, MARAH, SENANG };
Mood mood = NORMAL;
unsigned long moodSelesai = 0;

// Ukuran dan posisi mata saat ini (bergerak halus menuju target)
float lebar = 80, tinggi = 100, geserX = 0, geserY = 0;
float lirikX = 0, lirikY = 0;

unsigned long kedipBerikut = 2000, kedipMulai = 0, lirikBerikut = 1500;

// Status sensor sentuh
bool sentuhStabil = false, sentuhMentah = false, sedangTahan = false;
unsigned long berubahPada = 0, mulaiTekan = 0, lepasPada = 0;
int jumlahTap = 0;

// ===== SUARA: {frekuensi Hz, lama ms}, frekuensi 0 = jeda, {0,0} = selesai =====
struct Nada { int frek; int lama; };
const Nada SUARA_KAGET[]  = {{900, 60}, {1800, 120}, {0, 0}};
const Nada SUARA_MARAH[]  = {{300, 150}, {0, 50}, {250, 150}, {0, 50}, {200, 300}, {0, 0}};
const Nada SUARA_SENANG[] = {{1047, 100}, {1319, 100}, {1568, 100}, {2093, 200}, {0, 0}};

const Nada *lagu = nullptr;           // nada yang sedang dimainkan
unsigned long nadaSelesai = 0;

void mainkanNada() {
  if (lagu->frek > 0) tone(BUZZER_PIN, lagu->frek);
  else noTone(BUZZER_PIN);
  nadaSelesai = millis() + lagu->lama;
}

void updateSuara() {                  // pindah nada tanpa delay()
  if (!lagu || (long)(millis() - nadaSelesai) < 0) return;
  lagu++;
  if (lagu->lama == 0) { noTone(BUZZER_PIN); lagu = nullptr; }
  else mainkanNada();
}

void setMood(Mood m, unsigned long durasi) {
  mood = m;
  moodSelesai = millis() + durasi;
  kedipMulai = 0;

  if (m == KAGET) lagu = SUARA_KAGET;
  else if (m == MARAH) lagu = SUARA_MARAH;
  else if (m == SENANG) lagu = SUARA_SENANG;
  if (lagu) mainkanNada();
}

void bacaSentuhan() {
  unsigned long now = millis();
  bool baca = digitalRead(TOUCH_PIN) == HIGH;

  if (baca != sentuhMentah) { sentuhMentah = baca; berubahPada = now; }

  if (now - berubahPada >= DEBOUNCE_MS && baca != sentuhStabil) {
    sentuhStabil = baca;
    if (sentuhStabil) {               // baru disentuh
      mulaiTekan = now;
    } else if (sedangTahan) {         // dilepas setelah ditahan
      sedangTahan = false;
      moodSelesai = now + 800;        // senangnya masih sisa sebentar
    } else {                          // dilepas setelah tap pendek
      jumlahTap++;
      lepasPada = now;
      if (jumlahTap == 2) {
        jumlahTap = 0;
        setMood(MARAH, 2500);
        Serial.println("DOUBLE TAP");
      }
    }
  }

  // Ditahan
  if (sentuhStabil && !sedangTahan && now - mulaiTekan >= HOLD_MS) {
    sedangTahan = true;
    jumlahTap = 0;
    setMood(SENANG, 0);
    Serial.println("DITAHAN");
  }

  // Sekali tap: pastikan tidak ada tap kedua yang menyusul
  if (jumlahTap == 1 && !sentuhStabil && now - lepasPada > DOUBLE_MS) {
    jumlahTap = 0;
    setMood(KAGET, 1500);
    Serial.println("SINGLE TAP");
  }
}

void updateAnimasi() {
  unsigned long now = millis();

  if (mood != NORMAL && !sedangTahan && (long)(now - moodSelesai) >= 0) mood = NORMAL;

  float tLebar = 80, tTinggi = 100, tX = 0, tY = 0;

  if (mood == NORMAL) {
    if (now >= lirikBerikut) {        // melirik acak
      lirikX = random(-20, 21);
      lirikY = random(-12, 13);
      lirikBerikut = now + random(1000, 3000);
    }
    tX = lirikX; tY = lirikY;

    if (now >= kedipBerikut) {        // kedip acak
      kedipMulai = now;
      kedipBerikut = now + random(2000, 5000);
    }
    if (kedipMulai && now - kedipMulai < 150) tTinggi = 8;
  } else if (mood == KAGET) {
    tLebar = 92; tTinggi = 124;
  } else if (mood == MARAH) {
    tTinggi = 85;
    tX = (now / 60) % 2 ? 6 : -6;     // gemetar
  } else if (mood == SENANG) {
    tY = sin(now / 120.0) * 8;        // goyang naik turun
  }

  // Easing: tiap frame menempuh setengah jarak ke target
  lebar  += (tLebar  - lebar)  * 0.5;
  tinggi += (tTinggi - tinggi) * 0.5;
  geserX += (tX - geserX) * 0.5;
  geserY += (tY - geserY) * 0.5;
}

void gambarHati(int x, int y, int r) {
  canvas->fillCircle(x - r, y, r, PINK);
  canvas->fillCircle(x + r, y, r, PINK);
  canvas->fillTriangle(x - 2 * r, y + r / 2, x + 2 * r, y + r / 2, x, y + 3 * r, PINK);
}

void gambarMata(int pusatX, bool kiri) {
  int w = lebar, h = tinggi;
  int x = pusatX - w / 2 + (int)geserX;
  int y = CH / 2 - h / 2 + (int)geserY;
  int r = min(24, h / 2);
  uint16_t warna = (mood == MARAH) ? MERAH : CYAN;

  canvas->fillRoundRect(x, y, w, h, r, warna);

  if (mood == NORMAL && h > 30) {     // kilau mata
    canvas->fillCircle(x + w - 22, y + 22, 9, PUTIH);
  } else if (mood == MARAH) {         // alis miring: potong atas pakai segitiga hitam
    if (kiri) canvas->fillTriangle(x, y - 1, x + w, y - 1, x + w, y + h / 2, HITAM);
    else      canvas->fillTriangle(x, y - 1, x + w, y - 1, x, y + h / 2, HITAM);
  } else if (mood == SENANG) {        // bentuk ^ ^ : potong bawah pakai lingkaran hitam
    canvas->fillRect(x, y + h * 6 / 10, w, h, HITAM);
    canvas->fillCircle(x + w / 2, y + h * 7 / 10, w / 2 - 6, HITAM);
  }
}

void gambarFrame() {
  canvas->fillScreen(HITAM);
  gambarMata(80, true);
  gambarMata(200, false);

  if (mood == SENANG) {
    canvas->fillRoundRect(30, 132, 50, 14, 7, PINK);   // pipi merona
    canvas->fillRoundRect(200, 132, 50, 14, 7, PINK);
    int naik = (millis() / 15) % 60;
    gambarHati(140, 90 - naik, 7);                     // hati melayang
  }

  tft.drawRGBBitmap(0, CY_LAYAR, canvas->getBuffer(), CW, CH);
}

void setup() {
  Serial.begin(115200);
  pinMode(TOUCH_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(TFT_BL, OUTPUT);
  digitalWrite(TFT_BL, HIGH);

  SPI.begin(TFT_SCLK, -1, TFT_MOSI, TFT_CS);
  tft.init(240, 280);
  tft.setSPISpeed(40000000);
  tft.setRotation(1);                 // landscape 280x240
  tft.fillScreen(HITAM);

  canvas = new GFXcanvas16(CW, CH);
  if (!canvas || !canvas->getBuffer()) {
    Serial.println("RAM tidak cukup untuk canvas");
    while (true) delay(1000);
  }
  randomSeed(esp_random());
}

void loop() {
  static unsigned long frameTerakhir = 0;
  bacaSentuhan();                     // dibaca terus, tanpa delay()
  updateSuara();
  if (millis() - frameTerakhir >= 33) {   // sekitar 30 fps
    frameTerakhir = millis();
    updateAnimasi();
    gambarFrame();
  }
}