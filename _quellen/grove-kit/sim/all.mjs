import { compile, frame } from '../../../projekte/grove-kit/js/compiler.js';
import { BLOCKS } from '../../../projekte/grove-kit/js/lektionen-bloecke.js';
import { writeFileSync } from 'fs';
for (const [k, st] of Object.entries(BLOCKS)) {
  const r = compile(st);
  console.log(`L${k}: ${r.bytes.length} B ${r.warnings.join(' ')}`);
  writeFileSync(`l${k}.bin`, Buffer.from(frame('W', r.bytes)));
  if (k==='11'||k==='8') writeFileSync(`l${k}.c`, r.code);
}
