export function segment(marker: number, body: Buffer): Buffer {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, body]);
}

export function madeJpeg(options: { width?: number; height?: number; exif?: boolean; comment?: boolean; scan?: Buffer } = {}): Buffer {
  const frame = Buffer.alloc(9);
  frame[0] = 8;
  frame.writeUInt16BE(options.height ?? 3, 1);
  frame.writeUInt16BE(options.width ?? 2, 3);
  frame[5] = 1;
  frame[6] = 1;
  frame[7] = 0x11;
  frame[8] = 0;
  const parts = [Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from("JFIF\u0000\u0001\u0001\u0000\u0000\u0001\u0000\u0001\u0000\u0000", "latin1"))];
  if (options.exif !== false) parts.push(segment(0xe1, Buffer.from("Exif\u0000\u0000GPS 53.0000 -2.0000 made-up phone", "latin1")));
  if (options.comment === true) parts.push(segment(0xfe, Buffer.from("a comment with a name", "latin1")));
  parts.push(segment(0xdb, Buffer.alloc(65, 1)), segment(0xc0, frame), segment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), options.scan ?? Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]), Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}
