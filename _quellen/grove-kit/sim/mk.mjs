import { compile, frame } from '../../../projekte/grove-kit/js/compiler.js';
import { writeFileSync } from 'fs';
const prog = JSON.parse(process.argv[2]);
const r = compile(prog);
console.error(r.code); console.error('bytes', r.bytes.length, [...r.bytes].map(b=>b.toString(16).padStart(2,'0')).join(' '));
const cmds = (process.argv[3]||'W').split(',');
const parts = cmds.map(c => c==='W' ? frame('W', r.bytes) : frame(c));
writeFileSync(process.argv[4]||'in.bin', Buffer.concat(parts.map(p=>Buffer.from(p))));
