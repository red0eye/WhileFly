#include <Arduino.h>
#include <WiFi.h>
#include <DNSServer.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>
#include <esp_ota_ops.h>
#include <esp_log.h>
#include <cstdarg>
#include "settings.h"
#include "telemetry.h"
#include "logger.h"
#include "dashboard.h"

constexpr char ssid[] = "ESP32-UAV-01";
constexpr char testPassword[] = "test1234"; // Set to "" to resume the stored device password.
AsyncWebServer server(80);
AsyncWebSocket events("/ws");
DNSServer dns;
bool apReady = false;
volatile uint32_t rebootAt = 0;
String otaError;
size_t otaExpected = 0;
size_t otaWritten = 0;
esp_ota_handle_t otaHandle = 0;
const esp_partition_t* otaPart = nullptr;
bool otaActive = false;
bool otaDone = false;
String otaLog;
vprintf_like_t prevLogVprintf = nullptr;

int otaLogCapture(const char* fmt, va_list args) {
  char buf[192];
  va_list copy;
  va_copy(copy, args);
  int n = vsnprintf(buf, sizeof(buf), fmt, copy);
  va_end(copy);
  if (n > 0 && otaLog.length() < 300) {
    otaLog += buf;
  }
  return prevLogVprintf ? prevLogVprintf(fmt, args) : n;
}

bool getParamValue(AsyncWebServerRequest* req, const char* name, String& out) {
  if (req->hasParam(name, true)) {
    out = req->getParam(name, true)->value();
    return true;
  }
  if (req->hasParam(name)) {
    out = req->getParam(name)->value();
    return true;
  }
  return false;
}

String settingsJSON() {
  uint32_t now = millis();
  bool online = telemetry::testing ? telemetry::sitl.heart.fresh(now) : telemetry::uartOnline(now);
  int32_t ageMs = telemetry::heartbeatAgeMs(now);
  uint64_t uptimeSec = static_cast<uint64_t>(esp_timer_get_time()) / 1000000ULL;
  return settings::toJSON(online, ageMs, uptimeSec, ESP.getFreeHeap());
}

void serveAsset(AsyncWebServerRequest* req, const Asset& asset) {
  String path(asset.path);
  const char* type = path.endsWith(".js") ? "application/javascript" :
                     path.endsWith(".css") ? "text/css" :
                     path.endsWith(".woff2") ? "font/woff2" : "text/html";
  req->send(200, type, asset.data, asset.size);
}

String password() {
  if (testPassword[0]) return testPassword;
  Preferences prefs;
  if (!prefs.begin("whilefly", false)) return {};
  String key = prefs.getString("wifi", "");
  if (key.isEmpty()) {
    const char alphabet[] = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (int i=0; i<12; ++i) key += alphabet[esp_random() % (sizeof(alphabet)-1)];
    prefs.putString("wifi", key);
  }
  prefs.end();
  return key;
}

void setup() {
  Serial.begin(115200);
  settings::begin();
  Serial2.begin(settings::current.fcBaud, SERIAL_8N1, telemetry::kRx, telemetry::kTx);
  logger::begin();
  String key = password();
  WiFi.mode(WIFI_AP);
  apReady = key.length()>=8 && WiFi.softAP(ssid,key.c_str());
  if (!apReady) {
    Serial.println("Wi-Fi startup failed");
    return;
  }
  Serial.printf("SSID %s | Key %s | IP %s\n",ssid,key.c_str(),WiFi.softAPIP().toString().c_str());
  dns.start(53,"*",WiFi.softAPIP());
  MDNS.begin("whilefly");
  MDNS.addService("http","tcp",80);
  server.addHandler(&events);
  // Register only dashboard routes. The library's default init also exposes management pages.
  for (const auto& asset : assets) {
    bool home = strcmp(asset.path, "/index.html") == 0;
    server.on(home ? "/" : asset.path, HTTP_GET, [home, &asset](AsyncWebServerRequest* req) {
      if (home && req->host() != "192.168.4.1" && req->host() != "whilefly.local")
        return req->redirect("http://192.168.4.1/");
      serveAsset(req, asset);
    });
  }
  server.on("/api/logs", HTTP_GET, [](AsyncWebServerRequest* req) {
    req->send(200, "application/json", logger::listJSON());
  });
  server.on("/api/logs/download", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (!req->hasParam("file")) return req->send(400, "text/plain", "Missing file param");
    String name = req->getParam("file")->value();
    String path = logger::safePath(name);
    if (path.isEmpty() || !LittleFS.exists(path)) return req->send(404, "text/plain", "Log not found");
    logger::flushIfActive(name);
    AsyncWebServerResponse* res = req->beginResponse(LittleFS, path, "text/csv", true);
    res->addHeader("Content-Disposition", "attachment; filename=\"" + name + "\"");
    req->send(res);
  });
  server.on("/api/logs/delete", HTTP_POST, [](AsyncWebServerRequest* req) {
    if (!req->hasParam("file")) return req->send(400, "text/plain", "Missing file param");
    String name = req->getParam("file")->value();
    bool ok = logger::removeFile(name);
    req->send(ok ? 200 : 404, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
  });
  server.on("/api/logs/clear", HTTP_POST, [](AsyncWebServerRequest* req) {
    logger::clearAll();
    req->send(200, "application/json", "{\"ok\":true}");
  });
  server.on("/api/settings", HTTP_GET, [](AsyncWebServerRequest* req) {
    req->send(200, "application/json", settingsJSON());
  });
  server.on("/api/settings", HTTP_POST, [](AsyncWebServerRequest* req) {
    String val;
    bool baudChanged = false;
    bool logChanged = false;

    if (getParamValue(req, "fcFirmware", val) && settings::isValidFirmware(val)) {
      settings::current.fcFirmware = val;
    }
    if (getParamValue(req, "fcProtocol", val) && settings::isValidProtocol(val)) {
      settings::current.fcProtocol = val;
    }
    if (getParamValue(req, "fcBaud", val)) {
      uint32_t baud = static_cast<uint32_t>(val.toInt());
      if (settings::isValidBaud(baud) && baud != settings::current.fcBaud) {
        settings::current.fcBaud = baud;
        baudChanged = true;
      }
    }
    if (getParamValue(req, "logAutoDelete", val)) {
      settings::current.logAutoDelete = (val == "1" || val == "true");
      logChanged = true;
    }
    if (getParamValue(req, "logKeepFiles", val)) {
      uint16_t keep = static_cast<uint16_t>(val.toInt());
      if (settings::isValidKeepFiles(keep)) {
        settings::current.logKeepFiles = keep;
        logChanged = true;
      }
    }
    if (getParamValue(req, "logStorageLimitPct", val)) {
      uint8_t limit = static_cast<uint8_t>(val.toInt());
      if (settings::isValidStorageLimit(limit)) {
        settings::current.logStorageLimitPct = limit;
        logChanged = true;
      }
    }

    settings::save();
    if (baudChanged) {
      Serial2.updateBaudRate(settings::current.fcBaud);
    }
    if (logChanged) {
      logger::ensureSpace();
    }
    req->send(200, "application/json", settingsJSON());
  });
  server.on("/api/device/reboot", HTTP_POST, [](AsyncWebServerRequest* req) {
    rebootAt = millis() + 400;
    req->send(200, "application/json", "{\"ok\":true}");
  });
  server.on("/api/device/reset", HTTP_POST, [](AsyncWebServerRequest* req) {
    settings::reset();
    rebootAt = millis() + 400;
    req->send(200, "application/json", "{\"ok\":true}");
  });
  server.on(
      "/api/device/ota", HTTP_POST,
      [](AsyncWebServerRequest* req) {
        if (otaDone && otaError.isEmpty()) {
          rebootAt = millis() + 500;
          req->send(200, "application/json", "{\"ok\":true}");
        } else {
          if (otaActive) {
            esp_ota_abort(otaHandle);
            otaActive = false;
          }
          String err = otaError.isEmpty() ? String("OTA did not complete") : otaError;
          err.replace("\"", "'");
          req->send(500, "application/json", "{\"ok\":false,\"error\":\"" + err + "\"}");
        }
      },
      [](AsyncWebServerRequest* req, const String& filename, size_t index, uint8_t* data, size_t len, bool final) {
        if (!index) {
          if (otaActive) {
            esp_ota_abort(otaHandle);
            otaActive = false;
          }
          otaError = "";
          otaDone = false;
          otaWritten = 0;
          otaExpected = req->hasParam("size") ? static_cast<size_t>(req->getParam("size")->value().toInt()) : 0;
          logger::closeActive();
          otaPart = esp_ota_get_next_update_partition(NULL);
          if (!otaPart) {
            otaError = "No OTA partition found";
            return;
          }
          esp_err_t err = esp_ota_begin(otaPart, OTA_WITH_SEQUENTIAL_WRITES, &otaHandle);
          if (err != ESP_OK) {
            otaError = String("esp_ota_begin: ") + esp_err_to_name(err);
            return;
          }
          otaActive = true;
          Serial.printf("[OTA] Start: %s -> %s (expected=%u)\n",
                        filename.c_str(), otaPart->label, static_cast<unsigned>(otaExpected));
        }
        if (len && otaActive && otaError.isEmpty()) {
          if (index != otaWritten) {
            otaError = "offset mismatch (" + String(index) + " != " + String(otaWritten) + ")";
          } else {
            esp_err_t err = esp_ota_write(otaHandle, data, len);
            if (err != ESP_OK) {
              otaError = String("esp_ota_write: ") + esp_err_to_name(err);
            } else {
              otaWritten += len;
            }
          }
        }
        if (final && otaActive && otaError.isEmpty()) {
          if (otaExpected > 0 && otaWritten != otaExpected) {
            otaError = "size mismatch (" + String(otaWritten) + "/" + String(otaExpected) + ")";
          } else {
            otaLog = "";
            prevLogVprintf = esp_log_set_vprintf(otaLogCapture);
            esp_err_t err = esp_ota_end(otaHandle);
            esp_log_set_vprintf(prevLogVprintf);
            prevLogVprintf = nullptr;
            otaActive = false;
            if (err != ESP_OK) {
              otaLog.replace("\r", " ");
              otaLog.replace("\n", " ");
              otaLog.trim();
              otaError = String("esp_ota_end: ") + esp_err_to_name(err) +
                         " [part=" + otaPart->label + ", written=" + String(otaWritten) + "]";
              if (!otaLog.isEmpty()) otaError += " | " + otaLog;
            } else {
              err = esp_ota_set_boot_partition(otaPart);
              if (err != ESP_OK) {
                otaError = String("set_boot: ") + esp_err_to_name(err);
              } else {
                otaDone = true;
                Serial.printf("[OTA] Success: %u bytes -> %s\n",
                              static_cast<unsigned>(otaWritten), otaPart->label);
              }
            }
          }
        }
      });
  server.onNotFound([](AsyncWebServerRequest* req){
    if (req->url().startsWith("/assets/") || req->url().startsWith("/api/")) return req->send(404);
    req->redirect("http://192.168.4.1/");
  });
  server.begin();
}

void loop() {
  if (rebootAt && static_cast<int32_t>(millis() - rebootAt) >= 0) {
    delay(50);
    ESP.restart();
  }
  telemetry::readMavlink();
  dns.processNextRequest();
  // USB-only status query for boards that enumerate after the boot messages.
  if (telemetry::readBenchPort()) {
    Serial.printf("AP %d | SSID %s | Key %s | IP %s | clients %u\n",
                  apReady, ssid, password().c_str(), WiFi.softAPIP().toString().c_str(),
                  WiFi.softAPgetStationNum());
    WiFiClient client;
    if (client.connect(WiFi.softAPIP(), 80, 500)) {
      client.setTimeout(500);
      client.print("GET / HTTP/1.1\r\nHost: 192.168.4.1\r\nConnection: close\r\n\r\n");
      Serial.println(client.readStringUntil('\n'));
      Serial.println(client.find("<title>WhileFly") ? "Dashboard OK" : "Dashboard check failed");
      client.stop();
    }
  }
  static uint32_t last = 0;
  uint32_t now = millis();
  if (now-last >= 100) {
    last = now;
    if (!telemetry::uart.heart.valid && !telemetry::testing) telemetry::simulate(now);
    logger::record(now);
    String payload = telemetry::getTelemetryJSON(millis());
    events.cleanupClients(4);
    if (events.count() && events.availableForWriteAll()) events.textAll(payload);
    static uint32_t printed = 0;
    if (millis()-printed >= 500) {
      printed = millis();
      Serial.println(payload);
    }
  }
  delay(1);
}
