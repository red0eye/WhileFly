#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <vector>
#include <algorithm>
#include "telemetry.h"
#include "settings.h"

namespace logger {

constexpr char kDir[] = "/logs";
constexpr uint32_t kLogIntervalMs = 200;     // 5 Hz logging rate
constexpr uint32_t kFlushIntervalMs = 2000;  // Flush to flash every 2 s
constexpr size_t kMaxFileBytes = 256 * 1024; // Rotate file at 256 KB
constexpr size_t kMinFreeBytes = 128 * 1024; // Keep at least 128 KB free (ring buffer threshold)

struct Entry {
  String name;
  size_t size;
  uint32_t seq;
};

static bool ready = false;
static File activeFile;
static String activeName;
static size_t activeBytes = 0;
static uint32_t lastWriteMs = 0;
static uint32_t lastFlushMs = 0;
static uint32_t lastPruneMs = 0;

inline bool parseSeq(const String& name, uint32_t& outSeq) {
  if (!name.startsWith("flight_") || !name.endsWith(".csv")) return false;
  String num = name.substring(7, name.length() - 4);
  if (num.isEmpty()) return false;
  for (size_t i = 0; i < num.length(); ++i) {
    if (!isDigit(num[i])) return false;
  }
  outSeq = static_cast<uint32_t>(num.toInt());
  return true;
}

inline String safePath(const String& name) {
  uint32_t seq = 0;
  if (!parseSeq(name, seq)) return {};
  return String(kDir) + "/" + name;
}

inline std::vector<Entry> scanLogs() {
  std::vector<Entry> list;
  if (!ready) return list;
  File dir = LittleFS.open(kDir);
  if (!dir || !dir.isDirectory()) return list;
  File f = dir.openNextFile();
  while (f) {
    if (!f.isDirectory()) {
      String full = f.name();
      int slash = full.lastIndexOf('/');
      String base = slash >= 0 ? full.substring(slash + 1) : full;
      uint32_t seq = 0;
      if (parseSeq(base, seq)) {
        list.push_back({base, f.size(), seq});
      }
    }
    f = dir.openNextFile();
  }
  return list;
}

inline size_t freeBytes() {
  if (!ready) return 0;
  size_t total = LittleFS.totalBytes();
  size_t used = LittleFS.usedBytes();
  return total > used ? total - used : 0;
}

// Ring-buffer eviction: delete oldest flight logs according to saved retention settings.
inline void ensureSpace(size_t minFree = kMinFreeBytes) {
  if (!ready || !settings::current.logAutoDelete) return;
  size_t total = LittleFS.totalBytes();
  if (total == 0) return;
  size_t targetFree = min(minFree, total / 3);
  size_t maxUsed = (total * settings::current.logStorageLimitPct) / 100;

  auto logs = scanLogs();
  // Sort oldest first (lowest sequence number)
  std::sort(logs.begin(), logs.end(), [](const Entry& a, const Entry& b) {
    return a.seq < b.seq;
  });

  size_t closedCount = 0;
  for (const auto& entry : logs) {
    if (entry.name != activeName) ++closedCount;
  }

  for (const auto& entry : logs) {
    bool overSpace = freeBytes() < targetFree || LittleFS.usedBytes() > maxUsed;
    bool overCount = closedCount > settings::current.logKeepFiles;
    if (!overSpace && !overCount) break;
    if (entry.name == activeName) continue;
    String path = String(kDir) + "/" + entry.name;
    if (LittleFS.remove(path)) {
      if (closedCount > 0) --closedCount;
      Serial.printf("[LOGGER] Retention prune removed oldest log: %s (%u B)\n",
                    entry.name.c_str(), static_cast<unsigned>(entry.size));
    }
  }
}

inline uint32_t nextSequence() {
  Preferences prefs;
  uint32_t seq = 1;
  if (prefs.begin("whilefly", false)) {
    seq = prefs.getUInt("logseq", 0) + 1;
    prefs.putUInt("logseq", seq);
    prefs.end();
  }
  return seq;
}

inline void closeActive() {
  if (activeFile) {
    activeFile.flush();
    activeFile.close();
  }
  activeName = "";
  activeBytes = 0;
}

inline bool openNewFile() {
  if (!ready) return false;
  closeActive();
  ensureSpace(kMinFreeBytes);

  uint32_t seq = nextSequence();
  char buf[32];
  snprintf(buf, sizeof(buf), "flight_%04lu.csv", static_cast<unsigned long>(seq));
  String name(buf);
  String path = String(kDir) + "/" + name;

  activeFile = LittleFS.open(path, FILE_WRITE);
  if (!activeFile) {
    Serial.printf("[LOGGER] Failed to open %s\n", path.c_str());
    return false;
  }

  static const char header[] =
      "time_ms,armed,volt_v,curr_a,bat_pct,used_mah,lat,lon,alt_m,sat,fix,speed_ms\n";
  size_t written = activeFile.print(header);
  activeFile.flush();
  activeName = name;
  activeBytes = written;
  lastFlushMs = millis();
  Serial.printf("[LOGGER] Started %s\n", name.c_str());
  return true;
}

inline bool begin() {
  if (!LittleFS.begin(true)) {
    Serial.println("[LOGGER] LittleFS mount failed");
    ready = false;
    return false;
  }
  if (!LittleFS.exists(kDir)) {
    LittleFS.mkdir(kDir);
  }
  ready = true;
  ensureSpace(kMinFreeBytes);
  Serial.printf("[LOGGER] LittleFS ready: %u / %u KB used\n",
                static_cast<unsigned>(LittleFS.usedBytes() / 1024),
                static_cast<unsigned>(LittleFS.totalBytes() / 1024));
  return true;
}

inline void flushIfActive(const String& name) {
  if (activeFile && activeName == name) {
    activeFile.flush();
  }
}

inline void record(uint32_t now) {
  if (!ready) return;

  const bool sim = !telemetry::uart.heart.valid;
  const telemetry::State& s = telemetry::testing ? telemetry::sitl : telemetry::uart;
  const bool online = (telemetry::testing || !sim) && s.heart.fresh(now);

  // Close current flight file if FC goes offline; next reconnect starts a fresh file.
  if (!online) {
    if (activeFile) closeActive();
    return;
  }

  if (now - lastWriteMs < kLogIntervalMs) return;
  lastWriteMs = now;

  if (!activeFile || activeBytes >= kMaxFileBytes) {
    if (!openNewFile()) return;
  }

  if (now - lastPruneMs >= 5000) {
    lastPruneMs = now;
    ensureSpace(kMinFreeBytes);
  }

  const bool gps = s.gps.fresh(now);
  const bool fix = gps && s.raw.fix_type >= 2;
  const bool pos = s.position.fresh(now);
  const bool power = s.battery.fresh(now);
  const auto& p = s.power;
  const bool voltageKnown = power && p.voltage_battery > 0 && p.voltage_battery != UINT16_MAX;

  char line[192];
  int len = snprintf(
      line, sizeof(line),
      "%lu,%u,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s\n",
      static_cast<unsigned long>(now),
      s.armed ? 1U : 0U,
      voltageKnown ? String(p.voltage_battery / 1000.0f, 2).c_str() : "",
      (power && p.current_battery != -1) ? String(p.current_battery / 100.0f, 2).c_str() : "",
      (voltageKnown && p.battery_remaining >= 0 && p.battery_remaining <= 100)
          ? String(p.battery_remaining).c_str() : "",
      (s.consumption.fresh(now) && s.used >= 0) ? String(s.used).c_str() : "",
      fix ? String((pos ? s.global.lat : s.raw.lat) / 1e7, 7).c_str() : "",
      fix ? String((pos ? s.global.lon : s.raw.lon) / 1e7, 7).c_str() : "",
      pos ? String(s.global.relative_alt / 1000.0f, 1).c_str() : "",
      (gps && s.raw.satellites_visible != UINT8_MAX) ? String(s.raw.satellites_visible).c_str() : "",
      gps ? String(s.raw.fix_type).c_str() : "",
      (fix && s.raw.vel != UINT16_MAX) ? String(s.raw.vel / 100.0f, 1).c_str() : "");

  if (len > 0) {
    size_t written = activeFile.write(reinterpret_cast<const uint8_t*>(line), static_cast<size_t>(len));
    if (written == 0) {
      // Flash may be full — free space and retry once
      ensureSpace(kMinFreeBytes * 2);
      written = activeFile.write(reinterpret_cast<const uint8_t*>(line), static_cast<size_t>(len));
    }
    activeBytes += written;
  }

  if (now - lastFlushMs >= kFlushIntervalMs) {
    activeFile.flush();
    lastFlushMs = now;
  }
}

inline bool removeFile(const String& name) {
  String path = safePath(name);
  if (path.isEmpty() || !ready) return false;
  if (activeName == name) closeActive();
  return LittleFS.remove(path);
}

inline void clearAll() {
  if (!ready) return;
  closeActive();
  auto logs = scanLogs();
  for (const auto& entry : logs) {
    LittleFS.remove(String(kDir) + "/" + entry.name);
  }
}

inline String listJSON() {
  if (!ready) {
    return "{\"ready\":false,\"total\":0,\"used\":0,\"free\":0,\"files\":[]}";
  }
  auto logs = scanLogs();
  // Sort newest first for display on phone
  std::sort(logs.begin(), logs.end(), [](const Entry& a, const Entry& b) {
    return a.seq > b.seq;
  });

  size_t total = LittleFS.totalBytes();
  size_t used = LittleFS.usedBytes();
  size_t avail = total > used ? total - used : 0;

  String json;
  json.reserve(128 + logs.size() * 64);
  char head[128];
  snprintf(head, sizeof(head),
           "{\"ready\":true,\"total\":%u,\"used\":%u,\"free\":%u,\"files\":[",
           static_cast<unsigned>(total),
           static_cast<unsigned>(used),
           static_cast<unsigned>(avail));
  json = head;

  for (size_t i = 0; i < logs.size(); ++i) {
    if (i > 0) json += ',';
    bool isActive = (logs[i].name == activeName);
    size_t sz = isActive ? max(logs[i].size, activeBytes) : logs[i].size;
    char item[96];
    snprintf(item, sizeof(item),
             "{\"name\":\"%s\",\"size\":%u,\"active\":%s}",
             logs[i].name.c_str(),
             static_cast<unsigned>(sz),
             isActive ? "true" : "false");
    json += item;
  }
  json += "]}";
  return json;
}

} // namespace logger
