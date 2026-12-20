#pragma once
#include <Arduino.h>
#include <Preferences.h>

namespace settings {

constexpr char kFirmwareVersion[] = "v1.8.4";
constexpr char kNamespace[] = "whilefly";

struct Config {
  String fcFirmware = "betaflight";
  String fcProtocol = "mavlink2";
  uint32_t fcBaud = 57600;
  bool logAutoDelete = true;
  uint16_t logKeepFiles = 20;
  uint8_t logStorageLimitPct = 80;
};

static Config current;

inline bool isValidFirmware(const String& v) {
  return v == "betaflight" || v == "ardupilot";
}

inline bool isValidProtocol(const String& v) {
  return v == "mavlink1" || v == "mavlink2";
}

inline bool isValidBaud(uint32_t b) {
  return b == 57600 || b == 115200 || b == 230400 || b == 460800 || b == 921600;
}

inline bool isValidKeepFiles(uint16_t n) {
  return n == 10 || n == 20 || n == 50 || n == 100;
}

inline bool isValidStorageLimit(uint8_t p) {
  return p == 60 || p == 70 || p == 80 || p == 90;
}

inline void begin() {
  current = Config{};
  Preferences prefs;
  if (!prefs.begin(kNamespace, true)) return;

  String fw = prefs.getString("fc_fw", current.fcFirmware);
  if (isValidFirmware(fw)) current.fcFirmware = fw;

  String proto = prefs.getString("fc_proto", current.fcProtocol);
  if (isValidProtocol(proto)) current.fcProtocol = proto;

  uint32_t baud = prefs.getUInt("fc_baud", current.fcBaud);
  if (isValidBaud(baud)) current.fcBaud = baud;

  current.logAutoDelete = prefs.getBool("log_auto", current.logAutoDelete);

  uint16_t keep = prefs.getUShort("log_keep", current.logKeepFiles);
  if (isValidKeepFiles(keep)) current.logKeepFiles = keep;

  uint8_t limit = prefs.getUChar("log_limit", current.logStorageLimitPct);
  if (isValidStorageLimit(limit)) current.logStorageLimitPct = limit;

  prefs.end();
}

inline bool save() {
  Preferences prefs;
  if (!prefs.begin(kNamespace, false)) return false;
  prefs.putString("fc_fw", current.fcFirmware);
  prefs.putString("fc_proto", current.fcProtocol);
  prefs.putUInt("fc_baud", current.fcBaud);
  prefs.putBool("log_auto", current.logAutoDelete);
  prefs.putUShort("log_keep", current.logKeepFiles);
  prefs.putUChar("log_limit", current.logStorageLimitPct);
  prefs.end();
  return true;
}

inline bool reset() {
  current = Config{};
  Preferences prefs;
  if (!prefs.begin(kNamespace, false)) return false;
  prefs.remove("fc_fw");
  prefs.remove("fc_proto");
  prefs.remove("fc_baud");
  prefs.remove("log_auto");
  prefs.remove("log_keep");
  prefs.remove("log_limit");
  prefs.end();
  return true;
}

inline String toJSON(bool fcOnline, int32_t fcHeartAgeMs, uint64_t uptimeSec, uint32_t freeHeap) {
  char buf[384];
  snprintf(
      buf, sizeof(buf),
      "{\"fcFirmware\":\"%s\",\"fcProtocol\":\"%s\",\"fcBaud\":%lu,"
      "\"fcOnline\":%s,\"fcHeartAgeMs\":%ld,"
      "\"logAutoDelete\":%s,\"logKeepFiles\":%u,\"logStorageLimitPct\":%u,"
      "\"firmware\":\"%s\",\"uptimeSec\":%llu,\"freeHeap\":%lu}",
      current.fcFirmware.c_str(),
      current.fcProtocol.c_str(),
      static_cast<unsigned long>(current.fcBaud),
      fcOnline ? "true" : "false",
      static_cast<long>(fcHeartAgeMs),
      current.logAutoDelete ? "true" : "false",
      static_cast<unsigned>(current.logKeepFiles),
      static_cast<unsigned>(current.logStorageLimitPct),
      kFirmwareVersion,
      static_cast<unsigned long long>(uptimeSec),
      static_cast<unsigned long>(freeHeap));
  return String(buf);
}

} // namespace settings
