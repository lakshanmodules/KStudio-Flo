// Minimal MP4 reader: enough to pull the sample table, the codec description
// and per-sample timestamps out of a plain (non-fragmented) MP4/MOV, so frames
// can be decoded with WebCodecs instead of a <video> element. No dependencies.

const dec = new TextDecoder('latin1');

function typeAt(dv, p) {
  return String.fromCharCode(
    dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3),
  );
}

export function parseBoxes(dv, start, end) {
  const out = [];
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p);
    const type = typeAt(dv, p + 4);
    let header = 8;
    if (size === 1) {
      size = Number(dv.getBigUint64(p + 8));
      header = 16;
    } else if (size === 0) {
      size = end - p;
    }
    if (size < header || p + size > end) break;
    out.push({ type, start: p, dataStart: p + header, end: p + size });
    p += size;
  }
  return out;
}

function child(dv, box, type) {
  return parseBoxes(dv, box.dataStart, box.end).find((b) => b.type === type);
}

function children(dv, box, type) {
  return parseBoxes(dv, box.dataStart, box.end).filter((b) => b.type === type);
}

function fullBox(dv, box) {
  return { version: dv.getUint8(box.dataStart), flags: dv.getUint32(box.dataStart) & 0xffffff, p: box.dataStart + 4 };
}

export function readMp4(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  const top = parseBoxes(dv, 0, dv.byteLength);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) throw new Error('no moov box: this file is fragmented or not an MP4');
  const traks = children(dv, moov, 'trak');
  const result = { video: null, audio: null };

  for (const trak of traks) {
    const mdia = child(dv, trak, 'mdia');
    if (!mdia) continue;
    const hdlr = child(dv, mdia, 'hdlr');
    const handler = hdlr ? typeAt(dv, hdlr.dataStart + 8) : '';
    const mdhd = child(dv, mdia, 'mdhd');
    const timescale = mdhd
      ? (dv.getUint8(mdhd.dataStart) === 1
        ? dv.getUint32(mdhd.dataStart + 20)
        : dv.getUint32(mdhd.dataStart + 12))
      : 0;
    const minf = child(dv, mdia, 'minf');
    const stbl = minf && child(dv, minf, 'stbl');
    if (!stbl) continue;
    const stsd = child(dv, stbl, 'stsd');
    if (!stsd) continue;
    const entryCount = dv.getUint32(stsd.dataStart + 4);
    if (!entryCount) continue;
    const entryStart = stsd.dataStart + 8;
    const entrySize = dv.getUint32(entryStart);
    const format = typeAt(dv, entryStart + 4);

    const stts = child(dv, stbl, 'stts');
    const ctts = child(dv, stbl, 'ctts');
    const stss = child(dv, stbl, 'stss');
    const stsc = child(dv, stbl, 'stsc');
    const stsz = child(dv, stbl, 'stsz');
    const stz2 = child(dv, stbl, 'stz2');
    const stco = child(dv, stbl, 'stco');
    const co64 = child(dv, stbl, 'co64');

    // sample sizes
    const sizes = [];
    if (stsz) {
      const fixed = dv.getUint32(stsz.dataStart + 4);
      const count = dv.getUint32(stsz.dataStart + 8);
      for (let i = 0; i < count; i++) sizes.push(fixed || dv.getUint32(stsz.dataStart + 12 + i * 4));
    } else if (stz2) {
      const count = dv.getUint32(stz2.dataStart + 8);
      const field = dv.getUint8(stz2.dataStart + 7);
      const p = stz2.dataStart + 12;
      for (let i = 0; i < count; i++) {
        if (field === 16) sizes.push(dv.getUint16(p + i * 2));
        else if (field === 8) sizes.push(dv.getUint8(p + i));
        else sizes.push(dv.getUint8(p + (i >> 1)) >> ((i & 1) ? 0 : 4) & 0xf);
      }
    }

    // chunk offsets
    const offsets = [];
    if (stco) {
      const n = dv.getUint32(stco.dataStart + 4);
      for (let i = 0; i < n; i++) offsets.push(dv.getUint32(stco.dataStart + 8 + i * 4));
    } else if (co64) {
      const n = dv.getUint32(co64.dataStart + 4);
      for (let i = 0; i < n; i++) offsets.push(Number(dv.getBigUint64(co64.dataStart + 8 + i * 8)));
    }

    // sample-to-chunk
    const stscEntries = [];
    if (stsc) {
      const n = dv.getUint32(stsc.dataStart + 4);
      for (let i = 0; i < n; i++) {
        const p = stsc.dataStart + 8 + i * 12;
        stscEntries.push({
          firstChunk: dv.getUint32(p),
          samplesPerChunk: dv.getUint32(p + 4),
          descIndex: dv.getUint32(p + 8),
        });
      }
    }

    // sample offsets
    const sampleOffsets = [];
    let sampleIndex = 0;
    for (let ci = 0; ci < offsets.length && sampleIndex < sizes.length; ci++) {
      let entry = stscEntries[0];
      for (const e of stscEntries) if (ci + 1 >= e.firstChunk) entry = e;
      let off = offsets[ci];
      for (let s = 0; s < (entry ? entry.samplesPerChunk : 0) && sampleIndex < sizes.length; s++) {
        sampleOffsets.push(off);
        off += sizes[sampleIndex];
        sampleIndex++;
      }
    }

    // timings
    const dts = [];
    if (stts) {
      const n = dv.getUint32(stts.dataStart + 4);
      let t = 0;
      for (let i = 0; i < n; i++) {
        const p = stts.dataStart + 8 + i * 8;
        const count = dv.getUint32(p);
        const delta = dv.getUint32(p + 4);
        for (let k = 0; k < count; k++) { dts.push(t); t += delta; }
      }
    }
    const cts = dts.map((v) => v);
    if (ctts) {
      const n = dv.getUint32(ctts.dataStart + 4);
      let i = 0;
      const version = dv.getUint8(ctts.dataStart);
      for (let e = 0; e < n; e++) {
        const p = ctts.dataStart + 8 + e * 8;
        const count = dv.getUint32(p);
        const off = version === 1 ? dv.getInt32(p + 4) : dv.getUint32(p + 4);
        for (let k = 0; k < count && i < cts.length; k++, i++) cts[i] = dts[i] + off;
      }
    }

    const track = {
      handler, format, timescale, sizes, sampleOffsets, dts, cts,
      width: 0, height: 0, description: null, codec: null, sync: null,
    };

    if (stss) {
      const n = dv.getUint32(stss.dataStart + 4);
      track.sync = new Set();
      for (let i = 0; i < n; i++) track.sync.add(dv.getUint32(stss.dataStart + 8 + i * 4) - 1);
    }

    if (handler === 'vide') {
      track.width = dv.getUint16(entryStart + 8 + 24);
      track.height = dv.getUint16(entryStart + 8 + 26);
      const entryBox = { dataStart: entryStart + 8 + 78, end: entryStart + entrySize };
      const avcC = child(dv, entryBox, 'avcC');
      const hvcC = child(dv, entryBox, 'hvcC');
      if (avcC) {
        track.description = new Uint8Array(arrayBuffer, avcC.dataStart, avcC.end - avcC.dataStart);
        const b = track.description;
        const hex = (n) => n.toString(16).padStart(2, '0');
        track.codec = 'avc1.' + hex(b[1]) + hex(b[2]) + hex(b[3]);
      } else if (hvcC) {
        track.description = new Uint8Array(arrayBuffer, hvcC.dataStart, hvcC.end - hvcC.dataStart);
        track.codec = 'hvc1.1.6.L93.B0';
      } else if (format === 'vp09' || format === 'vp08') {
        track.codec = format === 'vp09' ? 'vp09.00.10.08' : 'vp8';
      } else if (format === 'av01') {
        track.codec = 'av01.0.04M.08';
      }
      result.video = track;
    } else if (handler === 'soun') {
      track.channels = dv.getUint16(entryStart + 8 + 16);
      track.sampleRate = dv.getUint32(entryStart + 8 + 24) / 65536;
      const entryBox = { dataStart: entryStart + 8 + 36, end: entryStart + entrySize };
      const esds = child(dv, entryBox, 'esds');
      if (esds) track.asc = readAsc(dv, esds);
      result.audio = track;
    }
  }
  return result;
}

export { dec };
