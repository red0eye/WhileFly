#pragma once
#include <Arduino.h>
#if __has_include(<common/mavlink.h>)
#include <common/mavlink.h>
#else
#include <MAVLink.h>
#endif
#include "settings.h"

namespace telemetry {
constexpr unsigned kBaud = 57600;
constexpr unsigned kRx = 16, kTx = 17;
constexpr uint32_t kTimeout = 3000;

// Each message expires independently. A live heartbeat cannot keep old GPS values live.
struct Stamp {
  bool valid = false;
  uint32_t at = 0;
  void mark() { valid = true; at = millis(); }
  bool fresh(uint32_t now) const { return valid && now - at < kTimeout; }
};

struct State {
  Stamp heart, battery, gps, position, consumption;
  mavlink_sys_status_t power{};
  mavlink_gps_raw_int_t raw{};
  mavlink_global_position_int_t global{};
  int32_t used = -1;
  bool armed = false;
  uint8_t system = 0;

  void decode(const mavlink_message_t& msg) {
    if (msg.msgid == MAVLINK_MSG_ID_HEARTBEAT) {
      mavlink_heartbeat_t heartbeat;
      mavlink_msg_heartbeat_decode(&msg, &heartbeat);
      if (heartbeat.type == MAV_TYPE_GCS || heartbeat.autopilot == MAV_AUTOPILOT_INVALID) return;
      if (system != msg.sysid && heart.fresh(millis())) return;
      if (system != msg.sysid) *this = State{};
      system = msg.sysid;
      armed = heartbeat.base_mode & MAV_MODE_FLAG_SAFETY_ARMED;
      heart.mark();
      return;
    }
    if (!heart.fresh(millis()) || msg.sysid != system) return;
    switch (msg.msgid) {
      case MAVLINK_MSG_ID_SYS_STATUS:
        mavlink_msg_sys_status_decode(&msg, &power);
        battery.mark();
        break;
      case MAVLINK_MSG_ID_GPS_RAW_INT:
        mavlink_msg_gps_raw_int_decode(&msg, &raw);
        gps.mark();
        break;
      case MAVLINK_MSG_ID_GLOBAL_POSITION_INT:
        mavlink_msg_global_position_int_decode(&msg, &global);
        position.mark();
        break;
      case MAVLINK_MSG_ID_BATTERY_STATUS:
        if (mavlink_msg_battery_status_get_id(&msg) == 0) {
          used = mavlink_msg_battery_status_get_current_consumed(&msg);
          consumption.mark();
        }
        break;
    }
  }

  void feed(uint8_t byte, uint8_t channel) {
    mavlink_message_t msg;
    mavlink_status_t status;
    if (mavlink_parse_char(channel, byte, &msg, &status)) decode(msg);
  }
};

static State uart, demo, sitl;
static bool testing = false;
static uint32_t lastUsb = 0;

// Only a USB bench session may supply simulated packets. A real FC always wins.
inline bool readBenchPort() {
  static const char command[] = "!SITL\n";
  static size_t matched = 0;
  if (testing && (uart.heart.valid || millis() - lastUsb >= 10000)) {
    testing = false;
    sitl = State{};
    mavlink_reset_channel_status(MAVLINK_COMM_2);
  }
  for (int i = 0; i < 1024 && Serial.available(); ++i) {
    int c = Serial.read();
    if (c < 0) break;
    if (testing) {
      lastUsb = millis();
      sitl.feed(c, MAVLINK_COMM_2);
    } else if (c == '?') {
      matched = 0;
      return true;
    } else if (!uart.heart.valid) {
      matched = c == command[matched] ? matched + 1 : 0;
      if (matched == sizeof(command) - 1) {
        matched = 0;
        testing = true;
        lastUsb = millis();
      }
    }
  }
  return false;
}

inline void readMavlink() {
  for (int budget = 1024; budget && Serial2.available(); --budget) {
    int c = Serial2.read();
    if (c >= 0) uart.feed(c, MAVLINK_COMM_0);
  }
}

// Serialize synthetic packets, including CRC, before passing them through the real decoder.
inline void simulate(uint32_t now) {
  mavlink_message_t msg;
  auto emit = [&]() {
    uint8_t frame[MAVLINK_MAX_PACKET_LEN];
    uint16_t count = mavlink_msg_to_send_buffer(frame, &msg);
    for (unsigned i = 0; i < count; ++i) demo.feed(frame[i], MAVLINK_COMM_1);
  };
  float t = now / 1000.0f;
  mavlink_heartbeat_t heartbeat{};
  heartbeat.type = MAV_TYPE_QUADROTOR;
  heartbeat.autopilot = MAV_AUTOPILOT_GENERIC;
  mavlink_msg_heartbeat_encode(1, 1, &msg, &heartbeat);
  emit();
  mavlink_sys_status_t power{};
  power.voltage_battery = 22800 + 80*sin(3*t) + 40*cos(8*t);
  power.current_battery = 1140 + 100*cos(2*t) + 60*sin(6*t);
  power.battery_remaining = 74;
  mavlink_msg_sys_status_encode(1, 1, &msg, &power);
  emit();
  mavlink_battery_status_t battery{};
  battery.current_consumed = 1420 + now/330;
  mavlink_msg_battery_status_encode(1, 1, &msg, &battery);
  emit();
  mavlink_gps_raw_int_t gps{};
  gps.fix_type = 3;
  gps.satellites_visible = 14;
  gps.vel = 820 + 40*cos(t);
  gps.lat = 500000000;
  gps.lon = 240000000;
  mavlink_msg_gps_raw_int_encode(1, 1, &msg, &gps);
  emit();
  mavlink_global_position_int_t pos{};
  pos.relative_alt = 42500 + 1000*sin(t);
  pos.lat = gps.lat;
  pos.lon = gps.lon;
  mavlink_msg_global_position_int_encode(1, 1, &msg, &pos);
  emit();
}

inline bool uartOnline(uint32_t now) {
  return uart.heart.fresh(now);
}

inline int32_t heartbeatAgeMs(uint32_t now) {
  if (testing && sitl.heart.valid) return static_cast<int32_t>(now - sitl.heart.at);
  return uart.heart.valid ? static_cast<int32_t>(now - uart.heart.at) : -1;
}

inline String getTelemetryJSON(uint32_t now) {
  // Once a controller has been heard, a lost link must never revert to demo readings.
  const bool sim = !uart.heart.valid;
  const State& s = testing ? sitl : (sim ? demo : uart);
  bool online = s.heart.fresh(now);
  bool gps = online && s.gps.fresh(now);
  bool fix = gps && s.raw.fix_type >= 2;
  bool pos = online && s.position.fresh(now);
  bool power = online && s.battery.fresh(now);
  const auto& p = s.power;
  String json;
  json.reserve(320);
  json = sim ? "{\"sim\":true" : "{\"sim\":false";
  json += testing ? ",\"sitl\":true" : ",\"sitl\":false";
  json += ",\"fw\":\"" + settings::current.fcFirmware + "\"";
  json += online ? ",\"online\":true" : ",\"online\":false";
  json += !online ? ",\"armed\":null" : s.armed ? ",\"armed\":true" : ",\"armed\":false";
  auto field = [&](const char* name, bool valid, double value, int digits = 0) {
    char entry[64];
    if (valid) snprintf(entry, sizeof entry, ",\"%s\":%.*f", name, digits, value);
    else snprintf(entry, sizeof entry, ",\"%s\":null", name);
    json += entry;
  };
  field("lat",fix,(pos?s.global.lat:s.raw.lat)/1e7,7);
  field("lon",fix,(pos?s.global.lon:s.raw.lon)/1e7,7);
  field("alt",pos,s.global.relative_alt/1000.0,1);
  field("sat",gps && s.raw.satellites_visible != UINT8_MAX,s.raw.satellites_visible);
  field("fix",gps,s.raw.fix_type);
  field("speed",fix && s.raw.vel != UINT16_MAX,s.raw.vel/100.0,1);
  // Betaflight SYS_STATUS defaults to 0 V and 100% when voltage is unavailable.
  bool voltageKnown = power && p.voltage_battery > 0 && p.voltage_battery != UINT16_MAX;
  field("volt",voltageKnown,p.voltage_battery/1000.0,2);
  field("curr",power && p.current_battery != -1,p.current_battery/100.0,2);
  field("bat",voltageKnown && p.battery_remaining >= 0 && p.battery_remaining <= 100,p.battery_remaining);
  field("used",online && s.consumption.fresh(now) && s.used >= 0,s.used);
  field("cells",sim && !testing,6);
  field("lq",sim && !testing,99);
  json += '}';
  return json;
}
}
