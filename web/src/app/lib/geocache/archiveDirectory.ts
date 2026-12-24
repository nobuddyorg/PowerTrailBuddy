const END_RECORD_SIGNATURE = 0x06054b50;
const END_RECORD_BYTES = 22;
const HEADER_SIGNATURE = 0x02014b50;
const HEADER_BYTES = 46;

/** Where the directory starts, by the last end record, which JSZip goes by too. */
function directoryStart(archive: DataView): number {
  let end = archive.byteLength - END_RECORD_BYTES;
  while (archive.getUint32(end, true) !== END_RECORD_SIGNATURE) end -= 1;
  // Counted back from the end record, so bytes put before the archive do not matter.
  return end - archive.getUint32(end + 12, true);
}

function holdsMoreHeadersThan(limit: number, archive: DataView): boolean {
  let at = directoryStart(archive);
  let headers = 0;
  while (archive.getUint32(at, true) === HEADER_SIGNATURE) {
    headers += 1;
    if (headers > limit) return true;
    const nameLength = archive.getUint16(at + 28, true);
    const extraLength = archive.getUint16(at + 30, true);
    const commentLength = archive.getUint16(at + 32, true);
    at += HEADER_BYTES + nameLength + extraLength + commentLength;
  }
  return false;
}

/** Whether a zip's directory lists more than `limit` entries, without unpacking it or trusting its own count; false when it cannot be followed. */
export function listsMoreEntriesThan(
  limit: number,
  { buffer, byteOffset, byteLength }: Uint8Array,
): boolean {
  const archive = new DataView(buffer, byteOffset, byteLength);
  try {
    return holdsMoreHeadersThan(limit, archive);
  } catch {
    // Led outside the file: no end record, a Zip64 size or a lying length.
    return false;
  }
}
