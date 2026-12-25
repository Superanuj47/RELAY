#include <Arduino.h>
#include <Wire.h>
#include <TinyGPS++.h>

TinyGPSPlus gps;
constexpr uint8_t addr = 0x68;
uint32_t sampleAt, reportAt, fixAt, started, stoppedAt, lastTrigger;
bool imu, fixedOnce, active, stopping, cooldown;
float g, rotation, speed, before, peak, spin;
double lat, lon;
char fixTime[32];

bool regWrite(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readBytes(uint8_t reg, uint8_t count) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  return Wire.endTransmission(false) == 0 &&
         Wire.requestFrom(addr, count) == count;
}

bool initImu() {
  if (!readBytes(0x75, 1) || Wire.read() != 0x68) return false;
  if (!regWrite(0x6B, 1)) return false;
  delay(100);
  return regWrite(0x1A, 3) && regWrite(0x1B, 0x18) && regWrite(0x1C, 0x18);
}

int16_t word16() {
  int hi = Wire.read();
  return int16_t((hi << 8) | Wire.read());
}

float magnitude(float scale) {
  float x = word16(), y = word16(), z = word16();
  return sqrtf(x*x + y*y + z*z) / scale;
}

bool fresh(uint32_t now) { return fixedOnce && now - fixAt <= 1800; }

void readGps() {
  while (Serial2.available()) {
    if (!gps.encode(Serial2.read()) || !gps.speed.isUpdated()) continue;
    float value = gps.speed.kmph();
    if (!gps.location.isValid() || !gps.speed.isValid() || gps.location.age() > 500) continue;
    uint32_t now = millis();
    if (!fresh(now) || value > 3) stopping = false;
    if (active && value <= 3 && !stopping) {
      stoppedAt = now;
      stopping = true;
    }
    fixedOnce = true;
    fixAt = now;
    speed = value;
    lat = gps.location.lat();
    lon = gps.location.lng();
    strcpy(fixTime, "null");
    if (gps.date.isValid() && gps.time.isValid())
      snprintf(fixTime, sizeof(fixTime), "\"%04d-%02d-%02dT%02d:%02d:%02dZ\"",
        gps.date.year(), gps.date.month(), gps.date.day(),
        gps.time.hour(), gps.time.minute(), gps.time.second());
  }
}

String numberOrNull(float n) { return isfinite(n) ? String(n, 3) : String("null"); }

void finish(uint32_t now) {
  bool valid = fresh(now);
  Serial.printf("{\"event_id\":\"esp-%08lx-%08lx\",\"acceleration_g\":%.3f,\"rotation_dps\":%.1f,"
                "\"speed_before_kmh\":%s,\"speed_after_kmh\":%s,\"stop_duration_s\":%s,"
                "\"lat\":%s,\"lng\":%s,\"gps_last_fix_at\":%s}\n",
    (unsigned long)esp_random(), (unsigned long)esp_random(), peak, spin,
    numberOrNull(before).c_str(), numberOrNull(valid ? speed : NAN).c_str(),
    numberOrNull(valid ? (stopping ? (fixAt-stoppedAt)/1000.f : 0.f) : NAN).c_str(),
    valid ? String(lat,6).c_str() : "null", valid ? String(lon,6).c_str() : "null",
    valid ? fixTime : "null");
  active = stopping = false;
  cooldown = true;
  lastTrigger = now;
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, 16, 17);
  Wire.begin(21, 22);
  imu = initImu();
}

void loop() {
  readGps();
  uint32_t now = millis();
  if (cooldown && now-lastTrigger >= 5000) cooldown = false;
  if (!fresh(now)) stopping = false;
  if (imu && now-sampleAt >= 10) {
    sampleAt = now;
    imu = readBytes(0x3B, 14);
    if (imu) {
      g = magnitude(2048);
      word16(); // temperature
      rotation = magnitude(16.4f);
      if (!active && !cooldown && g >= 3) {
        active = true;
        started = now;
        before = fresh(now) ? speed : NAN;
        peak = spin = 0;
      }
      if (active && now-started <= 1000) {
        peak = max(peak,g);
        spin = max(spin,rotation);
      }
    }
  }
  if (active && (now-started >= 15000 || (stopping && fixAt-stoppedAt >= 8000))) finish(now);
  if (now-reportAt >= 1000) {
    reportAt = now;
    Serial.printf("{\"type\":\"health\",\"imu\":%s,\"g\":%s,\"speed\":%s,\"active\":%s}\n",
      imu ? "true":"false", numberOrNull(imu ? g : NAN).c_str(),
      numberOrNull(fresh(now) ? speed : NAN).c_str(), active ? "true":"false");
    if (!imu) imu = initImu();
  }
  delay(1);
}
