import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decodeXml } from './decodeXml';

/** Each character as one byte, as in Latin-1. */
function latin1(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const bytes = new Uint8Array(text.length * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < text.length; index += 1) {
    view.setUint16(index * 2, text.charCodeAt(index), littleEndian);
  }
  return bytes;
}

const declared = (encoding: string) =>
  `<?xml version="1.0" encoding="${encoding}"?><name>München</name>`;
const REPLACED = 'M\uFFFDnchen';

describe('decodeXml', () => {
  it('reads UTF-8, with and without a byte order mark', () => {
    const text = declared('utf-8');
    expect(decodeXml(new TextEncoder().encode(text))).toBe(text);
    expect(decodeXml(new TextEncoder().encode(`\uFEFF${text}`))).toBe(text);
  });

  for (const littleEndian of [true, false]) {
    it(`reads UTF-16 ${littleEndian ? 'little' : 'big'} endian by its byte order mark`, () => {
      const text = declared('utf-16');
      expect(decodeXml(utf16(`\uFEFF${text}`, littleEndian))).toBe(text);
    });
  }

  for (const [first, second] of [
    [0xff, 0x41],
    [0xfe, 0x41],
    [0x41, 0xfe],
    [0x41, 0xff],
  ]) {
    it(`does not take the bytes ${first} ${second} for a byte order mark`, () => {
      const text = decodeXml(Uint8Array.of(first, second));
      expect(text).toBe(first === 0x41 ? 'A\uFFFD' : '\uFFFDA');
    });
  }

  const declarations = [
    declared('windows-1252'),
    declared('ISO-8859-1'),
    `\r\n ${declared('windows-1252')}`,
    "<?xml version='1.0' encoding = 'windows-1252' ?><name>München</name>",
    "<?xml\tversion='1.0'\nencoding\n=\n'windows-1252'?><name>München</name>",
  ];
  for (const text of declarations) {
    it(`reads what is not UTF-8 as it declares: ${JSON.stringify(text)}`, () => {
      expect(decodeXml(latin1(text))).toBe(text);
    });
  }

  it('reads the letters of the declared encoding, not of Latin-1', () => {
    const text = declared('iso-8859-5').replace('München', 'M\u00DCn');
    expect(decodeXml(latin1(text))).toContain('<name>M\u043Cn</name>');
  });

  it('reads valid UTF-8 as UTF-8, whatever it declares', () => {
    const text = declared('windows-1252');
    expect(decodeXml(new TextEncoder().encode(text))).toBe(text);
  });

  const unusable = [
    declared('klingon-1'),
    declared('utf-16'),
    declared('utf-16be'),
    declared('utf-8'),
    declared(''),
    '<name>München</name>',
    `<name/>${declared('windows-1252')}`,
    '<?xml version="1.0" xencoding="windows-1252"?><name>München</name>',
    '<?xml version="1.0"?><name encoding="windows-1252">München</name>',
    `${' '.repeat(200)}${declared('windows-1252')}`,
  ];
  for (const text of unusable) {
    it(`marks what it cannot read in ${JSON.stringify(text.trim())}`, () => {
      expect(decodeXml(latin1(text))).toBe(text.replace('München', REPLACED));
    });
  }

  it('reads nothing as an empty text', () => {
    expect(decodeXml(new Uint8Array())).toBe('');
  });

  it('gives back every text written as UTF-8 or as marked UTF-16', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme' }).filter((text) => text[0] !== '\uFEFF'),
        (text) => {
          expect(decodeXml(new TextEncoder().encode(text))).toBe(text);
          expect(decodeXml(utf16(`\uFEFF${text}`, true))).toBe(text);
          expect(decodeXml(utf16(`\uFEFF${text}`, false))).toBe(text);
        },
      ),
    );
  });
});
