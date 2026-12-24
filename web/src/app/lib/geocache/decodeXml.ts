const DECLARED_ENCODING = /^\s*<\?xml[^>]*\sencoding\s*=\s*["']([\w.:-]+)["']/;
/** Far enough for any XML declaration, which has to come first. */
const DECLARATION_BYTES = 200;

/** The UTF-16 a byte order mark announces, or undefined without one. */
function markedEncoding([first, second]: Uint8Array): string | undefined {
  if (first === 0xff && second === 0xfe) return 'utf-16le';
  if (first === 0xfe && second === 0xff) return 'utf-16be';
  return undefined;
}

function declaredEncoding(bytes: Uint8Array): string | undefined {
  const head = bytes.subarray(0, DECLARATION_BYTES);
  return DECLARED_ENCODING.exec(new TextDecoder('latin1').decode(head))?.[1];
}

/** A decoder for the declared encoding, else a UTF-8 one that replaces what it cannot read. */
function declaredDecoder(encoding: string | undefined): TextDecoder {
  try {
    const decoder = new TextDecoder(encoding);
    // A declaration readable byte by byte is not UTF-16, whatever it says.
    if (!decoder.encoding.startsWith('utf-16')) return decoder;
  } catch {
    // An encoding no browser knows; fall through to UTF-8.
  }
  return new TextDecoder();
}

/** The text of an XML document: UTF-16 by its byte order mark, UTF-8 when it is valid, else as it declares. */
export function decodeXml(bytes: Uint8Array): string {
  const marked = markedEncoding(bytes);
  if (marked) return new TextDecoder(marked).decode(bytes);
  try {
    // Valid UTF-8 is hardly ever anything else, so it wins over a wrong declaration.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return declaredDecoder(declaredEncoding(bytes)).decode(bytes);
  }
}
