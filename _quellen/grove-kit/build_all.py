#!/usr/bin/env python3
"""Baut alle Firmware-Dateien für projekte/grove-kit/firmware/ und schreibt manifest.json."""
import hashlib, json, os, shutil, subprocess, sys, datetime
sys.path.insert(0, os.path.dirname(__file__))
from build import build

SITE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../projekte/grove-kit')
out = os.path.join(SITE, 'firmware'); os.makedirs(out, exist_ok=True)
jobs = []
for f in sorted(os.listdir(os.path.join(SITE, 'sketches'))):
    if f.endswith('.ino'):
        jobs.append((os.path.join(SITE, 'sketches', f), f[:-4] + '.hex', 'lesson'))
jobs.append((os.path.join(SITE, 'firmware/src/grove-block.ino'), 'grove-block.hex', 'block'))
man = {'board': 'Seeeduino Lotus / Arduino Uno (ATmega328P, Optiboot, 115200 Baud)', 'builtAt': datetime.date.today().isoformat(),
       'toolchain': subprocess.run(['avr-gcc', '--version'], capture_output=True, text=True).stdout.split('\n')[0],
       'core': 'arduino/ArduinoCore-avr ' + subprocess.run(['git', '-C', os.path.join(os.path.dirname(__file__), 'core'), 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip(),
       'files': {}}
for src, name, kind in jobs:
    tmp = os.path.join('/tmp/gkbuild', name[:-4]); os.makedirs(tmp, exist_ok=True)
    shutil.copy(src, os.path.join(tmp, name[:-4] + '.ino'))
    hexp = os.path.join(out, name)
    flash, ram = build(tmp, hexp)
    data = open(hexp, 'rb').read()
    man['files'][name] = {'kind': kind, 'flash': flash, 'ram': ram, 'sha256': hashlib.sha256(data).hexdigest()}
old = os.path.join(out, 'manifest.json')
if os.path.exists(old):  # Einträge der Original-Demo (build_original.py) behalten
    for k, v in json.load(open(old)).get('files', {}).items():
        if v.get('kind') == 'original': man['files'][k] = v
json.dump(man, open(os.path.join(out, 'manifest.json'), 'w'), indent=2, ensure_ascii=False)
print('manifest:', len(man['files']), 'Dateien')
