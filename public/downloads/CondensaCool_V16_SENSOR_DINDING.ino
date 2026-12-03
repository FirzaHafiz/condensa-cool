/*
  CONDENSA-COOL v1.6 — SATU FILE UNTUK ALAT NYATA
  ESP32 DevKit V1 / ESP32-WROOM-32 dual core.
  DHT22 DATA=23, DS18B20 DATA=5, JSR04 TRIG=21 ECHO=22, relay IN=4.
  AUTO: mulai >=31 C, berhenti <=26 C, tanpa jeda timer.
  Pengaturan ada di namespace Config di bagian awal file ini.
  Relay HIGH aktif sudah dikonfirmasi. Pompa hanya mengikuti DS18B20; jarak air hanya peringatan.
  Kontrol manual: RPC setPumpEnabled {"enabled":false} menghentikan pompa (terkunci);
  {"enabled":true} mengembalikan ke otomatis. Status stop disimpan di NVS dan dilaporkan
  sebagai operator_stop pada telemetry.
  Buat folder baru CondensaCool_V16_SENSOR_DINDING; simpan file ini dengan nama yang sama.
*/
#include <Arduino.h>
#include <stdint.h>
#include <stdio.h>
#include <math.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include <string.h>
#include <time.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/task.h>

#if !defined(ARDUINO_ARCH_ESP32)
#error "Pilih board ESP32."
#endif


// Deklarasi tipe untuk pembentukan prototipe otomatis oleh Arduino IDE.
namespace CC { struct Policy; struct Snapshot; }
namespace Transport { struct State; }
using CC::Policy;
using CC::Snapshot;
using Transport::State;

// ===== PENGATURAN ALAT — EDIT DI SINI =====
namespace Config {
constexpr char FIRMWARE_ID[] = "CC-V16-SENSOR-DINDING-RPC";
constexpr uint8_t PIN_DHT = 23;
constexpr uint8_t PIN_WALL = 5;
constexpr uint8_t PIN_TRIG = 21;
constexpr uint8_t PIN_ECHO = 22;
constexpr uint8_t PIN_RELAY = 4;

// Aktif sesuai hasil tes pengguna: HIGH aktif, LOW mati.
constexpr bool ARM_PUMP = true;
constexpr bool RELAY_ACTIVE_LOW = false;
constexpr float WALL_START_C = 31.0f;
constexpr float WALL_STOP_C = 26.0f;
// Hanya peringatan air; kedua ambang ini TIDAK mengendalikan pompa.
constexpr float WATER_WARN_DISTANCE_CM = 38.0f;
constexpr float WATER_CLEAR_WARNING_CM = 35.0f; // Margin pulih awal 3 cm.
constexpr float MIN_DISTANCE_CM = 25.0f; // Cocokkan blind zone versi JSR04.
constexpr float MAX_DISTANCE_CM = 400.0f;

// Opsional, hanya untuk tampilan persen; 0 berarti belum diukur.
// Hanya tampilan monitoring; tidak mengendalikan pompa.
constexpr float DIST_EMPTY_CM = 0.0f;
constexpr float DIST_FULL_CM = 0.0f;
constexpr float LEVEL_MARGIN_CM = 10.0f;

constexpr char WIFI_SSID[] = "";
constexpr char WIFI_PASSWORD[] = "";
constexpr char TB_HOST[] = "mqtt.thingsboard.cloud";
constexpr char TB_DEVICE_TOKEN[] = "";
constexpr bool MQTT_TLS = true;
constexpr uint16_t MQTT_PORT = 8883;
constexpr char MQTT_ROOT_CA[] = R"PEM(-----BEGIN CERTIFICATE-----
MIICjzCCAhWgAwIBAgIQXIuZxVqUxdJxVt7NiYDMJjAKBggqhkjOPQQDAzCBiDELMAkGA1UE
BhMCVVMxEzARBgNVBAgTCk5ldyBKZXJzZXkxFDASBgNVBAcTC0plcnNleSBDaXR5MR4wHAYD
VQQKExVUaGUgVVNFUlRSVVNUIE5ldHdvcmsxLjAsBgNVBAMTJVVTRVJUcnVzdCBFQ0MgQ2Vy
dGlmaWNhdGlvbiBBdXRob3JpdHkwHhcNMTAwMjAxMDAwMDAwWhcNMzgwMTE4MjM1OTU5WjCB
iDELMAkGA1UEBhMCVVMxEzARBgNVBAgTCk5ldyBKZXJzZXkxFDASBgNVBAcTC0plcnNleSBD
aXR5MR4wHAYDVQQKExVUaGUgVVNFUlRSVVNUIE5ldHdvcmsxLjAsBgNVBAMTJVVTRVJUcnVz
dCBFQ0MgQ2VydGlmaWNhdGlvbiBBdXRob3JpdHkwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAAQa
rFRaqfloI+d61SRvU8Za2EurxtW20eZzca7dnNYMYf3boIkDuAUU7FfO7l0/4iGzzvfUinng
o4N+LZfQYcTxmdwlkWOrfzCjtHDix6EznPO/LlxTsV+zfTJ/ijTjeXmjQjBAMB0GA1UdDgQW
BBQ64QmG1M8ZwpZ2dEl23OA1xmNjmjAOBgNVHQ8BAf8EBAMCAQYwDwYDVR0TAQH/BAUwAwEB
/zAKBggqhkjOPQQDAwNoADBlAjA2Z6EWCNzklwBBHU6+4WMBzzuqQhFkoJ2UOQIReVx7Hfpk
ue4WQrO/isIJxOzksU0CMQDpKmFHjFJKS04YcPbWRNZu9YO6bVi9JNlWSOrvxKJGgYhqOkbR
qZtNyWHa0V1Xahg=
-----END CERTIFICATE-----
)PEM";

constexpr uint32_t MAX_WALL_AGE_MS = 2200;
constexpr uint32_t MAX_LEVEL_AGE_MS = 1600;
constexpr uint32_t MAX_AIR_AGE_MS = 4500;
constexpr uint32_t TELEMETRY_MS = 2000;
constexpr uint32_t TX_MAX_AGE_MS = 2500;
constexpr uint32_t WIFI_RETRY_MS = 20000;
constexpr uint32_t SERIAL_REPORT_MS = 5000;
}

// ===== LOGIKA KONTROL ALAT =====
namespace CC {
inline uint32_t elapsed(uint32_t now,uint32_t before){return uint32_t(now-before);}
struct Policy {float wallOn=31,wallOff=26;};
inline bool validPolicy(const Policy& p){
  return isfinite(p.wallOn)&&isfinite(p.wallOff)&&p.wallOn>p.wallOff&&p.wallOff>=-10&&p.wallOn<85;
}
constexpr uint8_t relayLevel(bool on,bool activeLow){return on!=activeLow?1:0;}
class Controller {
  Policy policy;
  bool heat=false,pump=false,stopped=false,permitted=false,critical=false;
 public:
  explicit Controller(const Policy& p=Policy()):policy(p){}
  bool isAuto()const{return true;}
  bool pumpOn()const{return pump;}
  bool operatorStopped()const{return stopped;}
  bool heatDemand()const{return heat;}
  void stop(){stopped=true;heat=false;pump=false;}
  void resume(){stopped=false;heat=false;pump=false;}
  bool resetFault(){if(pump)return false;resume();return true;}
  void tick(bool allow,bool wallFresh,float wall){
    permitted=allow&&validPolicy(policy);
    critical=wallFresh&&isfinite(wall)&&wall>=-10&&wall<85;
    if(!permitted||!critical||stopped){heat=false;pump=false;return;}
    if(wall>=policy.wallOn)heat=true;
    else if(wall<=policy.wallOff)heat=false;
    pump=heat;
  }
  const char* status()const{
    if(!permitted)return "POMPA BELUM DIAKTIFKAN";
    if(stopped)return "STOP OPERATOR";
    if(!critical)return "PERIKSA DS18B20 DINDING";
    return pump?"MENDINGINKAN DINDING":"SIAGA";
  }
};
}

// ===== MODUL SENSOR_LOGIC =====
namespace CC {
struct Reading {
  float value=NAN;
  uint32_t at=0;
  bool valid=false;
  void set(float v,uint32_t now,bool ok){value=ok?v:NAN;at=now;valid=ok;}
  bool fresh(uint32_t now,uint32_t maxAge)const{return valid&&isfinite(value)&&elapsed(now,at)<=maxAge;}
};
inline bool inRange(float value,float low,float high){return isfinite(value)&&value>=low&&value<=high;}
inline bool validWall(float value){return inRange(value,-10,85)&&fabsf(value-85.0f)>.01f;}
inline bool validCalibration(float empty,float full,float minimum,float maximum){
  return isfinite(empty)&&isfinite(full)&&empty>full&&full>=minimum&&empty<=maximum;
}
inline bool levelPercent(float distance,float empty,float full,float minimum,float maximum,float margin,float& out){
  out=NAN;
  if(!validCalibration(empty,full,minimum,maximum)||!inRange(distance,minimum,maximum)||distance>empty+margin||distance<full-margin)return false;
  const float pct=100.0f*(empty-distance)/(empty-full);
  out=pct<0?0:pct>100?100:pct;return true;
}
inline float median3(float a,float b,float c){
  if(a>b){const float t=a;a=b;b=t;}if(b>c){const float t=b;b=c;c=t;}if(a>b)b=a;return b;
}
}



// ===== TELEMETRY UNTUK THINGSBOARD / WEB =====
namespace CC {
struct Snapshot {
  float wall=NAN,air=NAN,humidity=NAN,level=NAN,distance=NAN;
  float warnDistance=38,clearDistance=35;
  bool pump=false,automatic=true,armed=false,levelCalibrated=false;
  bool waterLow=false,waterSensorValid=false,wallSensorValid=false,operatorStop=false;
  uint32_t capturedAt=0,uptimeSeconds=0;
};
inline const char* jsonNumber(float v,char* out,size_t capacity){
  if(!isfinite(v)||fabsf(v)>1000000.0f)return "\"invalid\"";
  snprintf(out,capacity,"%.2f",double(v));return out;
}
inline bool telemetryJSON(const Snapshot& f,char* output,size_t capacity){
  char w[24],a[24],h[24],l[24],d[24],warn[24],clear[24];
  const int n=snprintf(output,capacity,
    "{\"wall_C\":%s,\"air_C\":%s,\"humidity_pct\":%s,\"level_pct\":%s,"
    "\"pump\":%s,\"mode\":\"%s\",\"flow_fault\":false,\"distance_cm\":%s,"
    "\"pump_control_source\":\"DS18B20\",\"wall_sensor_valid\":%s,\"operator_stop\":%s,"
    "\"water_low\":%s,\"water_sensor_valid\":%s,\"water_warn_cm\":%s,\"water_clear_warning_cm\":%s,"
    "\"water_interlock_enabled\":false,\"water_stop_cm\":\"invalid\",\"water_resume_cm\":\"invalid\","
    "\"level_control_mode\":\"MONITOR_ONLY\",\"level_control_ready\":false,"
    "\"pump_armed\":%s,\"level_calibrated\":%s,\"flow_monitoring\":false,"
    "\"flow_lpm\":\"invalid\",\"tds_input_V\":\"invalid\",\"uptime_s\":%lu}",
    jsonNumber(f.wall,w,sizeof(w)),jsonNumber(f.air,a,sizeof(a)),jsonNumber(f.humidity,h,sizeof(h)),
    jsonNumber(f.level,l,sizeof(l)),f.pump?"true":"false",f.automatic?"AUTO":"MANUAL",jsonNumber(f.distance,d,sizeof(d)),
    f.wallSensorValid?"true":"false",f.operatorStop?"true":"false",f.waterLow?"true":"false",f.waterSensorValid?"true":"false",
    jsonNumber(f.warnDistance,warn,sizeof(warn)),jsonNumber(f.clearDistance,clear,sizeof(clear)),
    f.armed?"true":"false",f.levelCalibrated?"true":"false",(unsigned long)f.uptimeSeconds);
  return n>0&&size_t(n)<capacity;
}
inline Policy devicePolicy(){Policy p;p.wallOn=Config::WALL_START_C;p.wallOff=Config::WALL_STOP_C;return p;}
}

// ===== MODUL PIN_VALIDATION =====
namespace PinValidation {
constexpr bool outputCapable(uint8_t p){return p<=33&&p!=6&&p!=7&&p!=8&&p!=9&&p!=10&&p!=11&&p!=20&&p!=24&&p!=28&&p!=29&&p!=30&&p!=31;}
constexpr bool corePin(uint8_t p){return p==Config::PIN_RELAY||p==Config::PIN_WALL||p==Config::PIN_DHT||p==Config::PIN_TRIG||p==Config::PIN_ECHO;}
static_assert(outputCapable(Config::PIN_RELAY)&&outputCapable(Config::PIN_WALL)&&outputCapable(Config::PIN_DHT)&&outputCapable(Config::PIN_TRIG),"Pin keluaran/data ESP32 tidak cocok.");
static_assert(Config::PIN_RELAY!=Config::PIN_WALL&&Config::PIN_RELAY!=Config::PIN_DHT&&Config::PIN_RELAY!=Config::PIN_TRIG&&Config::PIN_RELAY!=Config::PIN_ECHO&&Config::PIN_WALL!=Config::PIN_DHT&&Config::PIN_WALL!=Config::PIN_TRIG&&Config::PIN_WALL!=Config::PIN_ECHO&&Config::PIN_DHT!=Config::PIN_TRIG&&Config::PIN_DHT!=Config::PIN_ECHO&&Config::PIN_TRIG!=Config::PIN_ECHO,"GPIO sensor/relay bentrok; periksa bagian Config di atas.");
}


// ===== MODUL MQTT_TRANSPORT =====

namespace Transport {
struct State {bool configured=false,wifi=false,mqtt=false,tlsWaiting=false;int mqttCode=-1;uint32_t sent=0,lastSentAt=0;};
static QueueHandle_t queue=nullptr;
static portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
static State state;
static uint32_t offeredAt=0;
enum class Command : uint8_t {Stop=0,Resume=1};
static QueueHandle_t commandQueue=nullptr;
static void onMessage(char* topic,uint8_t* payload,unsigned int length){
  (void)topic;
  if(!commandQueue||!payload||length==0||length>=768)return;
  char message[768];
  memcpy(message,payload,length);message[length]='\0';
  if(!strstr(message,"setPumpEnabled"))return;
  bool enabled=false,parsed=false;
  const char* key=strstr(message,"\"enabled\"");
  if(key){
    const char* colon=strchr(key,':');
    if(colon){
      const char* value=colon+1;
      while(*value==' '||*value=='\t')value++;
      if(strncmp(value,"true",4)==0){enabled=true;parsed=true;}
      else if(strncmp(value,"false",5)==0){enabled=false;parsed=true;}
    }
  }
  if(!parsed){
    const char* params=strstr(message,"\"params\"");
    if(params){
      const char* colon=strchr(params,':');
      if(colon){
        const char* value=colon+1;
        while(*value==' '||*value=='\t')value++;
        if(strncmp(value,"true",4)==0){enabled=true;parsed=true;}
        else if(strncmp(value,"false",5)==0){enabled=false;parsed=true;}
      }
    }
  }
  if(!parsed)return;
  Serial.printf("[RPC] setPumpEnabled %s\n",enabled?"true":"false");
  const Command command=enabled?Command::Resume:Command::Stop;
  xQueueSend(commandQueue,&command,0);
}
inline bool takeCommand(bool& enabled){
  if(!commandQueue)return false;
  Command command;
  if(xQueueReceive(commandQueue,&command,0)!=pdTRUE)return false;
  enabled=command==Command::Resume;
  return true;
}
inline State status(){portENTER_CRITICAL(&mux);const State copy=state;portEXIT_CRITICAL(&mux);return copy;}
inline bool configured(){
  return strlen(Config::TB_HOST)>0&&strlen(Config::TB_DEVICE_TOKEN)>0&&(!Config::MQTT_TLS||strstr(Config::MQTT_ROOT_CA,"BEGIN CERTIFICATE"));
}
static void task(void*){
  WiFiClient plain;
  WiFiClientSecure tls;
  if(Config::MQTT_TLS){tls.setCACert(Config::MQTT_ROOT_CA);tls.setHandshakeTimeout(5);configTime(0,0,"pool.ntp.org","time.nist.gov");}
  Client& socket=Config::MQTT_TLS?static_cast<Client&>(tls):static_cast<Client&>(plain);
  PubSubClient mqtt(socket);
  const bool bufferReady=mqtt.setBufferSize(1024);
  mqtt.setServer(Config::TB_HOST,Config::MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setSocketTimeout(2);mqtt.setKeepAlive(30);
  uint32_t wifiAt=millis(),mqttAt=millis()-5000;
  bool rpcSubscribed=false;
  char clientId[48];snprintf(clientId,sizeof(clientId),"CondensaCool-%llx",(unsigned long long)ESP.getEfuseMac());
  for(;;){
    const uint32_t now=millis();
    const bool wifi=WiFi.status()==WL_CONNECTED;
    if(!wifi&&CC::elapsed(now,wifiAt)>=Config::WIFI_RETRY_MS){wifiAt=now;WiFi.reconnect();}
    const bool ready=configured()&&bufferReady;
    const bool clockReady=!Config::MQTT_TLS||time(nullptr)>1700000000;
    if(wifi&&ready&&clockReady){
      if(!mqtt.connected()&&CC::elapsed(now,mqttAt)>=5000){mqttAt=now;mqtt.connect(clientId,Config::TB_DEVICE_TOKEN,nullptr);}
      if(mqtt.connected()){
        static uint32_t rpcAt=0;
        if(!rpcSubscribed&&CC::elapsed(now,rpcAt)>=5000){
          rpcAt=now;
          rpcSubscribed=mqtt.subscribe("v1/devices/me/rpc/request/+");
          Serial.printf("[RPC] subscribe %s\n",rpcSubscribed?"OK":"GAGAL");
        }
        mqtt.loop();
        CC::Snapshot sample;
        if(xQueueReceive(queue,&sample,0)==pdTRUE&&CC::elapsed(millis(),sample.capturedAt)<=Config::TX_MAX_AGE_MS){
          char packet[768];
          if(CC::telemetryJSON(sample,packet,sizeof(packet))&&mqtt.publish("v1/devices/me/telemetry",packet)){
            portENTER_CRITICAL(&mux);state.sent++;state.lastSentAt=millis();portEXIT_CRITICAL(&mux);
          }
        }
      }else{
        rpcSubscribed=false;
      }
    }else{
      if(mqtt.connected())mqtt.disconnect();
      rpcSubscribed=false;
    }
    const bool mqttUp=mqtt.connected();const int code=mqtt.state();
    portENTER_CRITICAL(&mux);
    state.configured=ready;state.wifi=wifi;state.mqtt=mqttUp;state.mqttCode=code;
    state.tlsWaiting=wifi&&ready&&!clockReady;
    portEXIT_CRITICAL(&mux);
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}
inline void begin(){
  queue=xQueueCreate(1,sizeof(CC::Snapshot));
  if(!queue)return;
  commandQueue=xQueueCreate(4,sizeof(Command));
  WiFi.mode(WIFI_STA);
  if(strlen(Config::WIFI_SSID)>0)WiFi.begin(Config::WIFI_SSID,Config::WIFI_PASSWORD);
  if(xTaskCreatePinnedToCore(task,"Condensa-MQTT",10240,nullptr,1,nullptr,0)!=pdPASS){
    vQueueDelete(queue);queue=nullptr;
    if(commandQueue){vQueueDelete(commandQueue);commandQueue=nullptr;}
  }
}
inline void offer(const CC::Snapshot& sample){
  if(!queue||CC::elapsed(millis(),offeredAt)<Config::TELEMETRY_MS)return;
  offeredAt=millis();xQueueOverwrite(queue,&sample);
}
}



// ===== PROGRAM UTAMA =====
/*
  Condensa-Cool / ESP32 DevKit V1 (ESP32-WROOM-32, dual core)
  Alat pengguna: DHT22 GPIO23, DS18B20 GPIO5, JSR04 TRIG21/ECHO22, relay GPIO4.
  Pompa DK-525 dari foto pengguna: AC 220–240 V / 50 W.
  Kode hanya memberi sinyal logika relay; tidak mengatur tegangan AC/PWM.
  Konfigurasi ada pada bagian Config di atas. Relay HIGH aktif sesuai tes pengguna.
*/
#if !defined(ARDUINO_ARCH_ESP32)
#error "Pilih board ESP32, bukan Arduino Uno."
#endif

CC::Controller control(CC::devicePolicy());
Preferences prefs;
OneWire oneWire(Config::PIN_WALL);
DallasTemperature wallSensor(&oneWire);
DHT airSensor(Config::PIN_DHT,DHT22);
bool wallReady=false,details=false,waterLowWarning=false;
CC::Reading wall,air,humidity,level,distance,tankDistance;
uint32_t wallRequestedAt=0,wallScanAt=0,airAt=0,levelAt=0,reportAt=0,uptimeAt=0;
uint64_t uptimeMs=0;
float distanceBuffer[3]={0,0,0};
uint8_t distanceCount=0,distanceIndex=0;

bool percentageReady(){
  return CC::validCalibration(Config::DIST_EMPTY_CM,Config::DIST_FULL_CM,Config::MIN_DISTANCE_CM,Config::MAX_DISTANCE_CM);
}
bool actuationAllowed(){return Config::ARM_PUMP&&CC::validPolicy(CC::devicePolicy());}
bool criticalFresh(uint32_t now){
  return wall.fresh(now,Config::MAX_WALL_AGE_MS);
}
void writePump(){
  const bool on=actuationAllowed()&&control.pumpOn();
  digitalWrite(Config::PIN_RELAY,CC::relayLevel(on,Config::RELAY_ACTIVE_LOW));
}
void applyOperatorStop(bool stopped){
  if(stopped)control.stop();else control.resume();
  prefs.putBool("operator_stop",control.operatorStopped());
  writePump();
  reportAt=millis()-Config::SERIAL_REPORT_MS;
}
void scanWall(uint32_t now){
  wallScanAt=now;
  wallSensor.begin();
  wallReady=wallSensor.getDeviceCount()>0;
  if(wallReady){wallSensor.setResolution(12);wallSensor.setWaitForConversion(false);wallSensor.requestTemperatures();wallRequestedAt=millis();}
  else wall.set(NAN,now,false);
}
void pollWall(uint32_t now){
  if(!wallReady){if(CC::elapsed(now,wallScanAt)>=10000)scanWall(now);return;}
  if(CC::elapsed(now,wallRequestedAt)<800)return;
  const float value=wallSensor.getTempCByIndex(0);
  const bool ok=CC::validWall(value);
  wall.set(value,millis(),ok);
  if(!ok){wallReady=false;wallScanAt=millis();return;}
  wallSensor.requestTemperatures();wallRequestedAt=millis();
}
void pollAir(uint32_t now){
  if(CC::elapsed(now,airAt)<2000)return;
  airAt=now;
  const float t=airSensor.readTemperature(),h=airSensor.readHumidity();
  air.set(t,millis(),CC::inRange(t,-40,80));humidity.set(h,millis(),CC::inRange(h,0,100));
}
void pollLevel(uint32_t now){
  if(CC::elapsed(now,levelAt)<500)return;
  levelAt=now;
  digitalWrite(Config::PIN_TRIG,LOW);delayMicroseconds(2);
  digitalWrite(Config::PIN_TRIG,HIGH);delayMicroseconds(10);digitalWrite(Config::PIN_TRIG,LOW);
  const uint32_t us=pulseIn(Config::PIN_ECHO,HIGH,30000UL);
  const float temperature=air.fresh(now,Config::MAX_AIR_AGE_MS)?air.value:20.0f;
  const float cm=us*((331.3f+.606f*temperature)/10000.0f)/2.0f;
  const bool echoOK=us>0&&CC::inRange(cm,Config::MIN_DISTANCE_CM,Config::MAX_DISTANCE_CM);
  distance.set(cm,millis(),echoOK);
  if(!echoOK){distanceCount=0;distanceIndex=0;tankDistance.set(NAN,millis(),false);level.set(NAN,millis(),false);return;}
  distanceBuffer[distanceIndex]=cm;distanceIndex=(distanceIndex+1)%3;if(distanceCount<3)distanceCount++;
  if(distanceCount<3){tankDistance.set(NAN,millis(),false);level.set(NAN,millis(),false);return;}
  const float stable=CC::median3(distanceBuffer[0],distanceBuffer[1],distanceBuffer[2]);
  tankDistance.set(stable,millis(),true);
  if(stable>=Config::WATER_WARN_DISTANCE_CM)waterLowWarning=true;
  else if(stable<=Config::WATER_CLEAR_WARNING_CM)waterLowWarning=false;
  float pct=NAN;
  const bool valid=percentageReady()&&CC::levelPercent(stable,Config::DIST_EMPTY_CM,Config::DIST_FULL_CM,Config::MIN_DISTANCE_CM,Config::MAX_DISTANCE_CM,Config::LEVEL_MARGIN_CM,pct);
  level.set(pct,millis(),valid);
}
const char* networkLabel(const Transport::State& net){
  if(!net.wifi)return "Wi-Fi belum terhubung";
  if(!net.configured)return "MQTT belum dikonfigurasi";
  if(net.tlsWaiting)return "Menunggu waktu NTP";
  return net.mqtt?"ThingsBoard terhubung":"ThingsBoard belum terhubung";
}
void printValue(float value,uint8_t digits=1){
  if(isfinite(value))Serial.print(value,digits);else Serial.print("--");
}
float freshValue(const CC::Reading& r,uint32_t now,uint32_t limit){return r.fresh(now,limit)?r.value:NAN;}
void report(uint32_t now){
  const Transport::State net=Transport::status();
  Serial.print(Config::FIRMWARE_ID);Serial.print(" | ");Serial.print(control.isAuto()?"OTOMATIS":"MANUAL");
  Serial.print(" | ");Serial.println(control.status());
  Serial.print("Perintah pompa: ");Serial.print(control.pumpOn()?"ON":"OFF");
  Serial.print(" | GPIO4: ");Serial.print(digitalRead(Config::PIN_RELAY)?"HIGH":"LOW");
  Serial.print(" | ");Serial.println(networkLabel(net));
  Serial.print("Dinding: ");printValue(freshValue(wall,now,Config::MAX_WALL_AGE_MS));Serial.print(" C | Udara: ");
  printValue(freshValue(air,now,Config::MAX_AIR_AGE_MS));Serial.print(" C | RH: ");
  printValue(freshValue(humidity,now,Config::MAX_AIR_AGE_MS),0);Serial.println(" %");
  Serial.print("Jarak air: ");printValue(freshValue(tankDistance,now,Config::MAX_LEVEL_AGE_MS));Serial.print(" cm | Peringatan air: >= ");Serial.print(Config::WATER_WARN_DISTANCE_CM,1);Serial.println(" cm");
  if(percentageReady()){Serial.print("Level tangki: ");printValue(freshValue(level,now,Config::MAX_LEVEL_AGE_MS),0);Serial.println(" %");}
  if(!tankDistance.fresh(now,Config::MAX_LEVEL_AGE_MS))Serial.println("Monitoring tangki belum valid; kontrol pompa tetap mengikuti dinding.");
  else if(waterLowWarning)Serial.println("Peringatan: air rendah. Level air hanya monitoring, tidak memutus pompa.");
  if(!actuationAllowed())Serial.println("Periksa ARM_PUMP dan ambang suhu dinding.");
  else if(control.operatorStopped())Serial.println("STOP operator terkunci. A atau R melanjutkan otomatis.");
  else if(!criticalFresh(now)){
    Serial.println("DS18B20 dinding belum valid/segar; perintah pompa OFF.");
  }else if(control.isAuto()&&control.pumpOn()){
    Serial.print("Pendinginan berjalan; berhenti saat dinding <= ");Serial.print(Config::WALL_STOP_C,1);Serial.println(" C.");
  }else if(control.isAuto()){
    Serial.print("Menunggu suhu dinding >= ");Serial.print(Config::WALL_START_C,1);Serial.println(" C.");
  }
  if(details){
    Serial.print("MQTT kode: ");Serial.print(net.mqttCode);Serial.print(" | paket: ");Serial.print(net.sent);
    Serial.println();
  }
  Serial.println("A Otomatis | R Reset stop | X Stop | D Detail");
  Serial.println();
}
void handleCommand(char key){
  if(key>='a'&&key<='z')key-=32;
  if(key=='X'){applyOperatorStop(true);return;}
  if(key=='A'){applyOperatorStop(false);return;}
  if(key=='R'){
    if(control.resetFault()){prefs.putBool("operator_stop",false);writePump();reportAt=millis()-Config::SERIAL_REPORT_MS;}
    return;
  }
  if(key=='D'){details=!details;reportAt=millis()-Config::SERIAL_REPORT_MS;return;}
  if(key=='M'||key=='P')Serial.println("Pompa hanya dikontrol DS18B20. A otomatis, X stop.");
}
CC::Snapshot snapshot(uint32_t now){
  CC::Snapshot f;
  f.wall=freshValue(wall,now,Config::MAX_WALL_AGE_MS);
  f.air=freshValue(air,now,Config::MAX_AIR_AGE_MS);
  f.humidity=freshValue(humidity,now,Config::MAX_AIR_AGE_MS);
  f.level=freshValue(level,now,Config::MAX_LEVEL_AGE_MS);
  f.distance=freshValue(tankDistance,now,Config::MAX_LEVEL_AGE_MS);
  f.pump=control.pumpOn();f.automatic=control.isAuto();f.armed=actuationAllowed();
  f.levelCalibrated=percentageReady();f.waterLow=waterLowWarning;
  f.waterSensorValid=tankDistance.fresh(now,Config::MAX_LEVEL_AGE_MS);
  f.wallSensorValid=wall.fresh(now,Config::MAX_WALL_AGE_MS);f.operatorStop=control.operatorStopped();
  f.warnDistance=Config::WATER_WARN_DISTANCE_CM;f.clearDistance=Config::WATER_CLEAR_WARNING_CM;
  f.capturedAt=now;f.uptimeSeconds=uint32_t(uptimeMs/1000);
  return f;
}
void setup(){
  const uint8_t off=CC::relayLevel(false,Config::RELAY_ACTIVE_LOW);
  digitalWrite(Config::PIN_RELAY,off);pinMode(Config::PIN_RELAY,OUTPUT);digitalWrite(Config::PIN_RELAY,off);
  pinMode(Config::PIN_TRIG,OUTPUT);digitalWrite(Config::PIN_TRIG,LOW);
  pinMode(Config::PIN_ECHO,INPUT);
  Serial.begin(115200);
  prefs.begin("condensa",false);
  if(prefs.getBool("operator_stop",false))control.stop();
  Serial.println(Config::FIRMWARE_ID);
  Serial.println("RELAY: HIGH=ON, LOW=OFF | DS18B20: ON31/OFF26 C | TANGKI: MONITORING SAJA");
  Serial.printf("GPIO: DHT22=%u | DS18B20=%u | TRIG=%u | ECHO=%u | RELAY=%u\n",
    unsigned(Config::PIN_DHT),unsigned(Config::PIN_WALL),unsigned(Config::PIN_TRIG),unsigned(Config::PIN_ECHO),unsigned(Config::PIN_RELAY));
  airSensor.begin();
  scanWall(millis());
  const uint32_t now=millis();airAt=now-2000;levelAt=now-500;uptimeAt=now;
  reportAt=now-Config::SERIAL_REPORT_MS;
  Transport::begin();
}
void loop(){
  uint32_t now=millis();
  uptimeMs+=CC::elapsed(now,uptimeAt);uptimeAt=now;
  while(Serial.available())handleCommand(char(Serial.read()));
  bool pumpEnabled=false;
  while(Transport::takeCommand(pumpEnabled))applyOperatorStop(!pumpEnabled);
  pollWall(now);pollAir(millis());pollLevel(millis());
  now=millis();
  control.tick(actuationAllowed(),criticalFresh(now),wall.value);
  writePump();
  if(CC::elapsed(now,reportAt)>=Config::SERIAL_REPORT_MS){reportAt=now;report(now);}
  Transport::offer(snapshot(millis()));
  delay(1);
}
