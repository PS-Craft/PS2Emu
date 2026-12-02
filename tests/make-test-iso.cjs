// Erzeugt eine minimale ISO9660 mit SYSTEM.CNF (BOOT2 -> cdrom0:\SLUS_000.01;1) und passender (leerer) Datei.
const fs = require('fs');
const S = 2048, buf = Buffer.alloc(S * 40);
const both32 = (b, o, v) => { b.writeUInt32LE(v, o); b.writeUInt32BE(v, o + 4); };
const both16 = (b, o, v) => { b.writeUInt16LE(v, o); b.writeUInt16BE(v, o + 2); };
const pvd = buf.subarray(16 * S);
pvd[0] = 1; pvd.write('CD001', 1); pvd[6] = 1; pvd.write('PLAYSTATION'.padEnd(32), 8); pvd.write('TESTDISC'.padEnd(32), 40);
both32(pvd, 80, 40); both16(pvd, 120, 1); both16(pvd, 124, 1); both16(pvd, 128, S);
const dirRec = (b, o, lba, size, flags, name) => { const n = Buffer.from(name, 'latin1'); const len = 33 + n.length + (n.length % 2 ? 0 : 1); b[o] = len; both32(b, o + 2, lba); both32(b, o + 10, size); b[o + 18] = 100; b[o + 19] = 1; b[o + 20] = 1; b[o + 25] = flags; both16(b, o + 28, 1); b[o + 32] = n.length; n.copy(b, o + 33); return len; };
dirRec(pvd, 156, 20, S, 2, '\0');
both32(pvd, 132, 10); pvd.writeUInt32LE(19, 140); pvd.writeUInt32BE(19, 148);
const pt = buf.subarray(19 * S); pt[0] = 1; pt[1] = 0; pt.writeUInt32LE(20, 2); pt.writeUInt16LE(1, 6); pt[8] = 0;
const root = buf.subarray(20 * S); let o = 0;
o += dirRec(root, o, 20, S, 2, '\0'); o += dirRec(root, o, 20, S, 2, '\x01');
const cnf = Buffer.from('BOOT2 = cdrom0:\\SLUS_000.01;1\r\nVER = 1.00\r\nVMODE = NTSC\r\n');
o += dirRec(root, o, 21, cnf.length, 0, 'SYSTEM.CNF;1'); cnf.copy(buf, 21 * S);

const elf = Buffer.alloc(0x5c); elf.write('\x7fELF',0,'latin1'); elf[4]=1;elf[5]=1;elf[6]=1; elf.writeUInt16LE(2,16);elf.writeUInt16LE(8,18);elf.writeUInt32LE(1,20);elf.writeUInt32LE(0x100000,24);elf.writeUInt32LE(52,28);elf.writeUInt16LE(52,40);elf.writeUInt16LE(32,42);elf.writeUInt16LE(1,44);elf.writeUInt16LE(40,46);
elf.writeUInt32LE(1,52);elf.writeUInt32LE(0x54,56);elf.writeUInt32LE(0x100000,60);elf.writeUInt32LE(0x100000,64);elf.writeUInt32LE(8,68);elf.writeUInt32LE(8,72);elf.writeUInt32LE(5,76);elf.writeUInt32LE(4,80);elf.writeUInt32LE(0x08040000,0x54);
elf.copy(buf, 22 * S);
o += dirRec(root, o, 22, elf.length, 0, 'SLUS_000.01;1');
fs.writeFileSync(process.argv[2], buf);
