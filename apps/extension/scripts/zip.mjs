import { crc32, deflateRawSync } from 'node:zlib';

/** 1980-01-01, the first date in the ZIP format, so that builds are repeatable. */
const DATE = 0x21;
const UTF8_NAMES = 0x800;
const DEFLATE = 8;

/**
 * Makes a ZIP archive.
 * @param {{ name: string, data: Buffer }[]} files
 * @returns {Buffer}
 */
export function createZip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { name, data } of files) {
    const encodedName = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data, { level: 9 });
    // Shared by the local header and the directory entry.
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(UTF8_NAMES, 2);
    fields.writeUInt16LE(DEFLATE, 4);
    fields.writeUInt16LE(DATE, 8);
    fields.writeUInt32LE(crc32(data), 10);
    fields.writeUInt32LE(compressed.length, 14);
    fields.writeUInt32LE(data.length, 18);
    fields.writeUInt16LE(encodedName.length, 22);

    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), fields, encodedName, compressed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields, tail, encodedName);
    parts.push(local);
    offset += local.length;
  }
  const entries = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(entries.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, entries, Buffer.from('PK\x05\x06', 'latin1'), end]);
}
