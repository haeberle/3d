#!/usr/bin/env python3
"""Kompiliert Arduino-Sketches für den Seeeduino Lotus (ATmega328P, 16 MHz, Optiboot)
mit avr-gcc, ArduinoCore-avr und den Grove-Bibliotheken – wie die Arduino IDE (Board „Arduino Uno“).

Aufruf: build.py <sketch.ino|sketch-ordner> <ausgabe.hex>
Benötigte Bibliotheken werden anhand der #include-Zeilen erkannt."""
import hashlib, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.abspath(__file__))
CORE = os.path.join(ROOT, 'core')
CACHE = os.path.join(ROOT, 'cache')
MCU = ['-mmcu=atmega328p', '-DF_CPU=16000000L', '-DARDUINO=10819', '-DARDUINO_AVR_UNO', '-DARDUINO_ARCH_AVR']
CFLAGS = ['-Os', '-g0', '-w', '-ffunction-sections', '-fdata-sections', '-flto', '-fno-fat-lto-objects', '-MMD']
CXXFLAGS = CFLAGS + ['-std=gnu++11', '-fpermissive', '-fno-exceptions', '-fno-threadsafe-statics', '-Wno-error=narrowing']
MAX_SIZE = 32256

# Bibliotheken: Header -> Quellordner
LIBS = {
    'Wire': os.path.join(CORE, 'libraries/Wire/src'),
    'SPI': os.path.join(CORE, 'libraries/SPI/src'),
    'EEPROM': os.path.join(CORE, 'libraries/EEPROM/src'),
    'U8g2': os.path.join(ROOT, 'libs/U8g2_Arduino/src'),
    'DHT': os.path.join(ROOT, 'libs/Grove_Temperature_And_Humidity_Sensor'),
    'BMP280': os.path.join(ROOT, 'libs/Grove_BMP280'),
    'SPA06': os.path.join(ROOT, 'libs/Seeed_Arduino_SPA06/src'),
    'LIS3DHTR': os.path.join(ROOT, 'libs/Seeed_Arduino_LIS3DHTR/src'),
}
HEADERS = {
    'Wire.h': ['Wire'], 'SPI.h': ['SPI'], 'EEPROM.h': ['EEPROM'],
    'U8x8lib.h': ['U8g2', 'Wire', 'SPI'], 'U8g2lib.h': ['U8g2', 'Wire', 'SPI'],
    'DHT.h': ['DHT', 'Wire'], 'Grove_Temperature_And_Humidity_Sensor.h': ['DHT', 'Wire'],
    'Seeed_BMP280.h': ['BMP280', 'Wire'], 'SPL07-003.h': ['SPA06', 'Wire', 'SPI'],
    'LIS3DHTR.h': ['LIS3DHTR', 'Wire', 'SPI'],
}


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.stderr.write(' '.join(cmd) + '\n' + r.stdout + r.stderr)
        raise SystemExit(1)
    return r.stdout


def sources(d, recursive=True):
    out = []
    for base, dirs, files in os.walk(d):
        dirs[:] = [x for x in dirs if x not in ('examples', 'extras', 'test', 'tests')] if recursive else []
        out += [os.path.join(base, f) for f in files if f.endswith(('.c', '.cpp', '.S'))]
    return sorted(out)


def compile_one(src, obj, incs):
    if os.path.exists(obj) and os.path.getmtime(obj) >= os.path.getmtime(src):
        return obj
    os.makedirs(os.path.dirname(obj), exist_ok=True)
    if src.endswith('.cpp'):
        cmd = ['avr-g++', *CXXFLAGS]
    elif src.endswith('.S'):
        cmd = ['avr-gcc', '-x', 'assembler-with-cpp', '-flto']
    else:
        cmd = ['avr-gcc', *CFLAGS, '-std=gnu11']
    run(cmd + MCU + [f'-I{i}' for i in incs] + ['-c', src, '-o', obj])
    return obj


def compile_set(name, srcs, incs):
    tag = hashlib.sha1(name.encode()).hexdigest()[:8]
    jobs = [(s, os.path.join(CACHE, name + '-' + tag, os.path.relpath(s, os.path.commonpath(srcs) if len(srcs) > 1 else os.path.dirname(s)) + '.o')) for s in srcs]
    with ThreadPoolExecutor(os.cpu_count() or 4) as ex:
        return list(ex.map(lambda j: compile_one(j[0], j[1], incs), jobs))


def ino_to_cpp(text):
    """Wie die Arduino IDE: Arduino.h einbinden und Funktionsprototypen voranstellen."""
    protos = []
    for m in re.finditer(r'^([A-Za-z_][\w<>\*\s]*?)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{', text, re.M):
        ret, name = m.group(1).strip(), m.group(2)
        if name in ('if', 'for', 'while', 'switch') or ret in ('else', 'return'):
            continue
        protos.append(f'{ret} {name}({m.group(3)});')
    # Prototypen nach den #include/#define-Zeilen am Anfang einfügen
    lines = text.split('\n')
    cut = 0
    for i, l in enumerate(lines):
        s = l.strip()
        if s.startswith('#') or s == '' or s.startswith('//'):
            cut = i + 1
        else:
            break
    return '#include <Arduino.h>\n' + '\n'.join(lines[:cut]) + '\n' + '\n'.join(protos) + '\n#line %d\n' % (cut + 1) + '\n'.join(lines[cut:]) + '\n'


def build(sketch, out_hex):
    if os.path.isdir(sketch):
        sketch = os.path.join(sketch, os.path.basename(sketch.rstrip('/')) + '.ino')
    text = open(sketch, encoding='utf-8').read()
    libs = []
    for h in re.findall(r'#include\s*[<"]([^>"]+)[>"]', text):
        for l in HEADERS.get(h, []):
            if l not in libs:
                libs.append(l)
    core_inc = [os.path.join(CORE, 'cores/arduino'), os.path.join(CORE, 'variants/standard')]
    lib_inc = [LIBS[l] for l in libs]
    if 'U8g2' in libs:
        lib_inc.append(os.path.join(LIBS['U8g2'], 'clib'))
    if 'Wire' in libs:
        lib_inc.append(os.path.join(LIBS['Wire'], 'utility'))
    incs = core_inc + lib_inc
    def archive(name, objs):
        a = os.path.join(CACHE, name + '.a')
        if not os.path.exists(a) or any(os.path.getmtime(o) > os.path.getmtime(a) for o in objs):
            if os.path.exists(a): os.remove(a)
            run(['avr-gcc-ar', 'rcs', a, *objs])
        return a
    # Wie die Arduino IDE: Kern und Bibliotheken als Archiv, damit nur Benötigtes gelinkt wird
    objs = [archive('core', compile_set('core', sources(os.path.join(CORE, 'cores/arduino')), core_inc))]
    for l in libs:
        objs.insert(0, archive('lib-' + l + '-' + hashlib.sha1('|'.join(libs).encode()).hexdigest()[:6], compile_set('lib-' + l, sources(LIBS[l]), incs)))
    work = os.path.join(CACHE, 'sketch-' + hashlib.sha1(os.path.abspath(sketch).encode()).hexdigest()[:10])
    os.makedirs(work, exist_ok=True)
    cpp = os.path.join(work, 'sketch.cpp')
    open(cpp, 'w').write(ino_to_cpp(text))
    src_dir = os.path.dirname(os.path.abspath(sketch))
    extra = [os.path.join(src_dir, f) for f in os.listdir(src_dir) if f.endswith(('.cpp', '.c'))]
    sobj = [compile_one(s, os.path.join(work, os.path.basename(s) + '.o'), incs + [src_dir]) for s in [cpp] + extra]
    elf = os.path.join(work, 'sketch.elf')
    run(['avr-gcc', '-Os', '-flto', '-fuse-linker-plugin', '-Wl,--gc-sections', '-mmcu=atmega328p', '-o', elf, *sobj, '-Wl,--start-group', *objs, '-lm', '-Wl,--end-group'])
    run(['avr-objcopy', '-O', 'ihex', '-R', '.eeprom', elf, out_hex])
    if os.environ.get('KEEP_ELF'):
        import shutil; shutil.copy(elf, os.path.join(os.environ['KEEP_ELF'], os.path.basename(out_hex)[:-4] + '.elf'))
    size = run(['avr-size', '-A', elf])
    text_sz = sum(int(m.group(2)) for m in re.finditer(r'^\.(text|data)\s+(\d+)', size, re.M))
    data_sz = sum(int(m.group(2)) for m in re.finditer(r'^\.(data|bss)\s+(\d+)', size, re.M))
    if text_sz > MAX_SIZE:
        raise SystemExit(f'{sketch}: zu gross ({text_sz} > {MAX_SIZE} Byte)')
    print(f'{os.path.basename(out_hex)}: Flash {text_sz} B ({text_sz * 100 // MAX_SIZE} %), RAM {data_sz} B')
    return text_sz, data_sz


if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2])
