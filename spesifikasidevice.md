# Rincian Perangkat 

| | Device A | Device B |
|---|---|---|
| Board | ESP32-C3 Super Mini | ESP32 DevKit (V1) |
| MAC | `e0:72:a1:22:64:2c` | `30:76:f5:f0:5a:e0` |
| Peran di kode | Initiator (memulai animasi) | Responder (membalas) |
| Layar | TFT 1.3" ST7789, 240x240, 7 pin (tanpa CS) | TFT 1.69" ST7789, 240x280, ada CS |

---

## Device A: ESP32-C3 Super Mini

### Komponen

- ESP32-C3 Super Mini
- TFT LCD 1.3" (ST7789, 7 pin: GND, VCC, SCL, SDA, RES, DC, BLK)
- Touch sensor module (digital, tipe TTP223)
- Push button x2
- Passive buzzer 3-12V 16 Ohm (12x8.5 mm, tipe elektromagnetik)
- Transistor NPN (S8050 atau 2N2222), resistor 1k, dioda 1N4148/1N4007 (driver buzzer)
- TP4056 (charger), baterai LiPo, slide switch (on/off)

### Pin

| Komponen | Pin modul | ESP32-C3 | Catatan |
|---|---|---|---|
| TFT | VCC | 3V3 | |
| TFT | GND | GND | |
| TFT | SCL (= SCK) | GPIO4 | SPI clock |
| TFT | SDA (= MOSI) | GPIO6 | SPI data |
| TFT | DC | GPIO5 | |
| TFT | RES | GPIO7 | |
| TFT | BLK | 3V3 | backlight selalu nyala |
| Touch | OUT/SIG | GPIO3 | aktif HIGH |
| Touch | VCC / GND | 3V3 / GND | |
| Button 1 (BTN1) | kaki 1 / kaki 2 | GPIO0 / GND | `INPUT_PULLUP`, mulai scan |
| Button 2 (BTN2) | kaki 1 / kaki 2 | GPIO1 / GND | `INPUT_PULLUP`, batal scan |
| Buzzer (via transistor) | basis lewat 1k | GPIO10 | lihat rangkaian di bawah |

### Rangkaian buzzer

```
GPIO10 --[1k]--> basis NPN
emitter NPN ----> GND
buzzer (+) -----> 3V3
buzzer (-) -----> kolektor NPN
dioda paralel buzzer (katoda ke 3V3, anoda ke kolektor)
```

### Power

TP4056 OUT+ → slide switch → pin 5V Super Mini, OUT− → GND. Baterai LiPo di BAT+/BAT− TP4056.

### Pin yang dihindari

GPIO2, GPIO8, GPIO9 adalah pin strapping (memengaruhi boot). GPIO20/21 disisakan untuk serial.

### Setelan kode khusus Device A

- Rotasi layar: `TFT_ROT = 2` (portrait terbalik 180 derajat)
- SPI mode: `SPI_MODE3` (wajib untuk ST7789 tanpa CS)
- Peer MAC di kode: `30:76:f5:f0:5a:e0`

---

## Device B: ESP32 DevKit

Pin mengikuti skema EasyEDA.

### Komponen

- ESP32 DevKit V1
- TFT LCD 1.69" (ST7789, 240x280, pin: BLK, CS, DC, RES, SDA, SCL, 3V3, GND)
- Touch sensor module (pin: GND, SIG, VCC)
- Push button x3 (PB1, PB2, PB3), PB3 tidak dipakai di kode
- Passive buzzer + transistor TR-2N2222 (Q1) + resistor R1 1K + dioda 1N4007 (D1)
- TP4056 (charger) dengan konektor baterai LiPo
- Slide switch ON/OFF

### Pin

| Komponen | Pin modul | ESP32 DevKit | Catatan |
|---|---|---|---|
| TFT | BLK | 3V3 | backlight selalu nyala |
| TFT | CS | D5 (GPIO5) | |
| TFT | DC | D16 (GPIO16) | |
| TFT | RES | D17 (GPIO17) | |
| TFT | SDA (= MOSI) | D23 (GPIO23) | SPI data |
| TFT | SCL (= SCK) | D18 (GPIO18) | SPI clock |
| TFT | 3V3 / GND | 3V3 / GND | |
| Button PB1 (KANAN) | kaki 1 / kaki 2 | D25 / GND | `INPUT_PULLUP`, tombol kanan (`BTN_RIGHT_PIN`) |
| Button PB2 (KIRI) | kaki 1 / kaki 2 | D26 / GND | `INPUT_PULLUP`, tombol kiri (`BTN_LEFT_PIN`) |
| Button PB3 (OK/BACK) | kaki 1 / kaki 2 | D27 / GND | `INPUT_PULLUP`, tap=OK / tahan=BACK (`BTN_OK_PIN`) |
| Touch | SIG | D33 (GPIO33) | aktif HIGH |
| Touch | VCC / GND | 3V3 / GND | |
| Buzzer (via transistor) | basis Q1 lewat R1 1K | D13 (GPIO13) | |

### Rangkaian buzzer 

- D13 → R1 1K → basis Q1 (2N2222)
- Emitter Q1 → GND
- Buzzer (+) → 3V3, buzzer (−) → kolektor Q1
- Dioda D1 (1N4007) paralel buzzer sebagai pelindung lonjakan

### Power 

- Konektor baterai → TP4056 BAT+ / BAT−
- TP4056 OUT+ → slide switch → VBAT → pin VIN ESP32
- TP4056 OUT− → GND (bersama GND ESP32)

### Setelan kode khusus Device B

- Rotasi layar: `TFT_ROT = 2`
- SPI mode: `SPI_MODE0`
- Peer MAC di kode: `e0:72:a1:22:64:2c`

---
