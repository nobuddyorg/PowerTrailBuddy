import JSZip from 'jszip';

import { listsMoreEntriesThan } from './archiveDirectory';
import { decodeXml } from './decodeXml';
import { sourcesOf } from './mergeCaches';
import { withParking, type ParkingArea } from './parking';
import { GpxParseError, parseGpx } from './parseGpx';
import type { Geocache } from './types';

export type ImportFileError = 'unsupported' | 'unreadable' | 'too-large';

export interface ImportedFile {
  name: string;
  cacheCount: number;
  /** Caches left out for unusable coordinates or ratings; absent when none was. */
  skippedCount?: number;
  error?: ImportFileError;
}

export interface ImportResult {
  /** Deduplicated by code, the newer document winning by its own date, else the later file, each with every query that had it; parking areas match across every file given. */
  caches: Geocache[];
  /** One entry per file given, in the order given. */
  files: ImportedFile[];
  /** The queries read in full, sorted: every GPX document that parsed, the ones without caches too. */
  sources: string[];
}

/** Larger than any Pocket Query (1,000 caches is a few MB); applies to a file and to the GPX inside an archive. */
export const MAX_IMPORT_BYTES = 100 * 1024 * 1024;
export const MAX_ARCHIVE_ENTRIES = 50;
/** Twenty full Pocket Queries in one import; trail finding on every launch stays within its measured budget up to here. */
export const MAX_IMPORT_CACHES = 20_000;

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const SNIFF_BYTES = 1024;

class ImportFailure extends Error {
  readonly code: ImportFileError;

  constructor(code: ImportFileError) {
    super(code);
    this.code = code;
  }
}

/** JSZip documents `internalStream` and keeps the declared size on `_data`, but types neither. */
interface ArchiveEntry {
  name: string;
  dir: boolean;
  _data: { uncompressedSize: number };
  internalStream(type: 'uint8array'): EntryStream;
}

interface EntryStream {
  on(event: 'data', listener: (chunk: Uint8Array) => void): EntryStream;
  on(event: 'error' | 'end', listener: () => void): EntryStream;
  pause(): EntryStream;
  resume(): EntryStream;
}

/** With the number a browser puts before the last extension of a repeated `x.gpx.xml`: `x.gpx (1).xml`. */
const GPX_NAME_ENDING = /(?:\.gpx(?: ?\(\d+\))?)?\.(?:xml|txt)$|\.gpx$/i;

/** A query's name as its GPX file gives it, the same across a zip's renaming and a browser's ` (1)` for a repeated download. */
export function sourceName(fileName: string): string {
  const baseName = fileName.slice(
    Math.max(fileName.lastIndexOf('/'), fileName.lastIndexOf('\\')) + 1,
  );
  return baseName
    .replace(GPX_NAME_ENDING, '')
    .replace(/\(\d+\)$/, '')
    .trim()
    .toLowerCase();
}

/** The lower-cased extension, '' when the name has none. */
function extensionOf(name: string): string {
  return /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? '';
}

/** '' stands for no extension at all, as shared files from Android can arrive; phones save a GPX as `.gpx.xml` or `.gpx.txt`. */
const SUPPORTED_EXTENSIONS = ['zip', 'gpx', 'xml', 'txt', ''];

function assertSupportedName(name: string): void {
  if (!SUPPORTED_EXTENSIONS.includes(extensionOf(name))) {
    throw new ImportFailure('unsupported');
  }
}

/** Zip or XML by the first bytes, else by the extension, so that a damaged file is told from one of another kind. */
function isArchive(name: string, bytes: Uint8Array): boolean {
  if (ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte)) return true;
  const head = decodeXml(bytes.subarray(0, SNIFF_BYTES));
  if (head.trimStart().startsWith('<')) return false;
  const extension = extensionOf(name);
  if (extension !== 'zip' && extension !== 'gpx') {
    throw new ImportFailure('unsupported');
  }
  return extension === 'zip';
}

/** A cache as one document lists it, and when that document was written: NaN when it does not say. */
interface DatedCache {
  cache: Geocache;
  writtenAt: number;
}

/** What GPX documents contribute: their caches, their parking areas and the queries they are. */
interface GpxContent {
  caches: DatedCache[];
  parkingAreas: ParkingArea[];
  sources: string[];
  unreadableCaches: number;
}

function contentOf(text: string, fileName: string): GpxContent {
  const source = sourceName(fileName);
  try {
    const { caches, parkingAreas, writtenAt, unreadableCaches } =
      parseGpx(text);
    return {
      caches: caches.map((cache) => ({
        cache: { ...cache, sources: [source] },
        writtenAt,
      })),
      parkingAreas,
      sources: [source],
      unreadableCaches,
    };
  } catch (error) {
    if (!(error instanceof GpxParseError)) throw error;
    throw new ImportFailure(
      error.code === 'not-xml' ? 'unreadable' : 'unsupported',
    );
  }
}

function joined(chunks: readonly Uint8Array[], length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/** Inflates and decodes one entry, stopping the moment it inflates past its declared size. */
function textOf(entry: ArchiveEntry): Promise<string> {
  const declared = entry._data.uncompressedSize;
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let inflated = 0;
    const stream = entry.internalStream('uint8array');
    stream
      .on('data', (chunk) => {
        inflated += chunk.length;
        if (inflated > declared) {
          stream.pause();
          reject(new ImportFailure('too-large'));
        }
        chunks.push(chunk);
      })
      .on('error', () => reject(new ImportFailure('unreadable')))
      .on('end', () => resolve(decodeXml(joined(chunks, inflated))))
      .resume();
  });
}

/** Finder's Compress adds an AppleDouble `._` twin of every file, under `__MACOSX/`; neither is GPX. */
function isMacMetadata(name: string): boolean {
  const baseName = name.slice(name.lastIndexOf('/') + 1);
  return name.startsWith('__MACOSX/') || baseName.startsWith('._');
}

function isGpxEntry(entry: ArchiveEntry): boolean {
  return (
    !entry.dir &&
    extensionOf(entry.name) === 'gpx' &&
    !isMacMetadata(entry.name)
  );
}

async function archiveOf(bytes: Uint8Array): Promise<JSZip> {
  try {
    return await JSZip.loadAsync(bytes);
  } catch {
    throw new ImportFailure('unreadable');
  }
}

/** Every GPX entry of an archive, refusing one whose directory promises too much before inflating anything, and too many entries before JSZip reads each. */
async function contentOfArchive(bytes: Uint8Array): Promise<GpxContent> {
  if (listsMoreEntriesThan(MAX_ARCHIVE_ENTRIES, bytes)) {
    throw new ImportFailure('too-large');
  }
  const archive = await archiveOf(bytes);
  const entries = Object.values(archive.files) as unknown as ArchiveEntry[];
  // A Zip64 directory is only counted here.
  if (entries.length > MAX_ARCHIVE_ENTRIES)
    throw new ImportFailure('too-large');
  const gpxEntries = entries.filter(isGpxEntry);
  if (gpxEntries.length === 0) throw new ImportFailure('unsupported');
  const declared = gpxEntries.reduce(
    (total, entry) => total + entry._data.uncompressedSize,
    0,
  );
  if (declared > MAX_IMPORT_BYTES) throw new ImportFailure('too-large');
  const content: GpxContent = {
    caches: [],
    parkingAreas: [],
    sources: [],
    unreadableCaches: 0,
  };
  for (const entry of gpxEntries) {
    const read = contentOf(await textOf(entry), entry.name);
    content.caches.push(...read.caches);
    content.parkingAreas.push(...read.parkingAreas);
    content.sources.push(...read.sources);
    content.unreadableCaches += read.unreadableCaches;
  }
  return content;
}

async function bytesOf(file: File): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new ImportFailure('unreadable');
  }
}

async function contentOfFile(file: File): Promise<GpxContent> {
  assertSupportedName(file.name);
  if (file.size > MAX_IMPORT_BYTES) throw new ImportFailure('too-large');
  const bytes = await bytesOf(file);
  return isArchive(file.name, bytes)
    ? contentOfArchive(bytes)
    : contentOf(decodeXml(bytes), file.name);
}

type ImportedContent = GpxContent & { report: ImportedFile };

function refused(file: File, error: ImportFileError): ImportedContent {
  return {
    caches: [],
    parkingAreas: [],
    sources: [],
    unreadableCaches: 0,
    report: { name: file.name, cacheCount: 0, error },
  };
}

async function importFile(file: File): Promise<ImportedContent> {
  try {
    const content = await contentOfFile(file);
    const skippedCount = content.unreadableCaches;
    const report = {
      name: file.name,
      cacheCount: content.caches.length,
      ...(skippedCount > 0 && { skippedCount }),
    };
    return { ...content, report };
  } catch (error) {
    if (!(error instanceof ImportFailure)) throw error;
    return refused(file, error.code);
  }
}

/** How many caches the import would hold with these added, each code once. */
function cacheCountWith(
  byCode: ReadonlyMap<string, DatedCache>,
  caches: readonly DatedCache[],
): number {
  const added = caches
    .map(({ cache }) => cache.code)
    .filter((code) => !byCode.has(code));
  return byCode.size + new Set(added).size;
}

/** Of one cache listed twice, the newer document's data, the later one's when they do not say, with the queries of both. */
function newerOf(present: DatedCache, incoming: DatedCache): DatedCache {
  // NaN, an unknown date, compares false.
  const newer = present.writtenAt > incoming.writtenAt ? present : incoming;
  const sources = sourcesOf(present.cache.sources, incoming.cache.sources);
  return { ...newer, cache: { ...newer.cache, sources } };
}

/** Reads Pocket Query `.zip` archives and `.gpx` files into caches, one after another, refusing a file that would take the import past maxCaches. */
export async function importFiles(
  files: readonly File[],
  { maxCaches = MAX_IMPORT_CACHES }: { maxCaches?: number } = {},
): Promise<ImportResult> {
  const byCode = new Map<string, DatedCache>();
  const parkingAreas: ParkingArea[] = [];
  const reports: ImportedFile[] = [];
  const sources: string[] = [];
  for (const file of files) {
    const read = await importFile(file);
    // A file that would take the import past the limit is refused whole, so none of its queries counts as read.
    const imported =
      cacheCountWith(byCode, read.caches) > maxCaches
        ? refused(file, 'too-large')
        : read;
    for (const incoming of imported.caches) {
      const { code } = incoming.cache;
      const present = byCode.get(code);
      byCode.set(code, present ? newerOf(present, incoming) : incoming);
    }
    parkingAreas.push(...imported.parkingAreas);
    reports.push(imported.report);
    sources.push(...imported.sources);
  }
  return {
    caches: withParking(
      [...byCode.values()].map(({ cache }) => cache),
      parkingAreas,
    ),
    files: reports,
    sources: sourcesOf(sources),
  };
}
