#!/usr/bin/env python3
"""Baut die Original-Demo von Seeed (GroveBeginnerKitFirmwareFINAL.zip) mit den Bibliotheken aus dem ZIP.
Aufruf: build_original.py <Grove_Starter_Kit-Ordner aus dem ZIP> [ausgabe-ordner]
Die Sensorwahl steht im Sketch als #define; gebaut werden beide Kit-Versionen (alt: DHT11 + BMP280, neu: DHT20 + SPA06)."""
import os, sys, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build
import hashlib, json
kit = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../projekte/grove-kit/firmware')
L = os.path.join(kit, 'libraries')
build.LIBS.update({
    'U8g2': os.path.join(L, 'U8g2/src'),
    'BMP280': os.path.join(L, 'Grove_BMP280-master'),
    'SPA06': os.path.join(L, 'Seeed_Arduino_SPA06/src'),
    'LIS3DHTR': os.path.join(L, 'Seeed_Arduino_LIS3DHTR-master/src'),
    'MsTimer2': os.path.join(L, 'MsTimer2'),
})
build.HEADERS['MsTimer2.h'] = ['MsTimer2']
# DHT: die Bibliothek im ZIP (1.0.0) kennt DHT20 nicht – deshalb die aktuelle von Seeed (libs/, 2.0.2)
build.CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cache-original')
src = os.path.join(kit, 'Grove_Starter_Kit.ino')
text = open(src, encoding='utf-8').read()
variants = {
    'original-neu': text,
    'original-alt': text.replace('#define TEMP_HUMID_SENSOR_TYPE SENSOR_DHT20', '#define TEMP_HUMID_SENSOR_TYPE SENSOR_DHT11')
                        .replace('#define PRESSURE_SENSOR_TYPE SENSOR_SPL07', '#define PRESSURE_SENSOR_TYPE SENSOR_BME280'),
}
assert variants['original-alt'] != text
for name, t in variants.items():
    d = os.path.join('/tmp/gkorig', name); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, name + '.ino'), 'w', encoding='utf-8').write(t)
    flash, ram = build.build(d, os.path.join(out, name + '.hex'))
    mp = os.path.join(out, 'manifest.json')
    if os.path.exists(mp):
        man = json.load(open(mp))
        man['files'][name + '.hex'] = {'kind': 'original', 'flash': flash, 'ram': ram,
            'sha256': hashlib.sha256(open(os.path.join(out, name + '.hex'), 'rb').read()).hexdigest(),
            'source': 'Seeed Studio GroveBeginnerKitFirmwareFINAL.zip (Grove_Starter_Kit.ino, 2025-09-15)'}
        json.dump(man, open(mp, 'w'), indent=2, ensure_ascii=False)
