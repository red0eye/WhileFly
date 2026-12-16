#include <Arduino.h>
#include <WiFi.h>
#include <DNSServer.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>
#include "telemetry.h"
#include "logger.h"
#include "dashboard.h"

constexpr char ssid[] = "ESP32-UAV-01";
constexpr char testPassword[] = "test1234"; // Set to "" to resume the stored device password.
AsyncWebServer server(80);
AsyncWebSocket events("/ws");
DNSServer dns;
bool apReady = false;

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
  Serial2.begin(telemetry::kBaud, SERIAL_8N1, telemetry::kRx, telemetry::kTx);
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
  server.onNotFound([](AsyncWebServerRequest* req){
    if (req->url().startsWith("/assets/") || req->url().startsWith("/api/")) return req->send(404);
    req->redirect("http://192.168.4.1/");
  });
  server.begin();
}

void loop() {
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
