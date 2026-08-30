// Minimal standards-based QR encoder dedicated to HRB opaque action URLs.
//
// Scope is deliberately narrow: QR version 5, error-correction level M, byte
// mode, mask 0. Version 5-M carries up to 84 UTF-8 bytes, which is sufficient
// for the canonical `https://hrb.it.com/a/<opaque-token>` payload. Keeping the
// encoder internal avoids sending action tokens to a third-party QR service.

const VERSION = 5;
const SIZE = 17 + VERSION * 4; // 37 modules
const DATA_CODEWORDS = 86;
const BLOCKS = 2;
const DATA_CODEWORDS_PER_BLOCK = 43;
const ECC_CODEWORDS_PER_BLOCK = 24;
const MAX_BYTE_PAYLOAD = 84;
const FORMAT_MASK = 0x5412;
const FORMAT_GENERATOR = 0x537;

type Matrix = boolean[][];

function bitLength(value: number): number {
  let length = 0;
  for (let current = value; current !== 0; current >>>= 1) length++;
  return length;
}

function formatBitsForMask0LevelM(): number {
  // Level M is encoded as 00; mask pattern 0 is 000. The five data bits are 0.
  const data = 0;
  let remainder = data << 10;
  while (bitLength(remainder) >= bitLength(FORMAT_GENERATOR)) {
    remainder ^= FORMAT_GENERATOR << (bitLength(remainder) - bitLength(FORMAT_GENERATOR));
  }
  return ((data << 10) | remainder) ^ FORMAT_MASK;
}

function makeGaloisTables() {
  const exp = new Array<number>(512).fill(0);
  const log = new Array<number>(256).fill(0);
  let value = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = value;
    log[value] = i;
    value <<= 1;
    if ((value & 0x100) !== 0) value ^= 0x11d;
  }
  for (let i = 255; i < exp.length; i++) exp[i] = exp[i - 255];
  return { exp, log };
}

const GF = makeGaloisTables();

function gfMultiply(left: number, right: number): number {
  if (left === 0 || right === 0) return 0;
  return GF.exp[GF.log[left] + GF.log[right]];
}

function multiplyPolynomials(left: number[], right: number[]): number[] {
  const out = new Array<number>(left.length + right.length - 1).fill(0);
  for (let i = 0; i < left.length; i++) {
    for (let j = 0; j < right.length; j++) out[i + j] ^= gfMultiply(left[i], right[j]);
  }
  return out;
}

function reedSolomonDivisor(degree: number): number[] {
  let polynomial = [1];
  for (let i = 0; i < degree; i++) polynomial = multiplyPolynomials(polynomial, [1, GF.exp[i]]);
  return polynomial;
}

function reedSolomonRemainder(data: number[], degree: number): number[] {
  const divisor = reedSolomonDivisor(degree);
  const remainder = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < degree; i++) remainder[i] ^= gfMultiply(divisor[i + 1], factor);
  }
  return remainder;
}

function appendBits(target: number[], value: number, count: number) {
  for (let i = count - 1; i >= 0; i--) target.push((value >>> i) & 1);
}

function encodeDataCodewords(payload: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(payload));
  if (bytes.length > MAX_BYTE_PAYLOAD) throw new Error("QR_PAYLOAD_TOO_LARGE");

  const capacityBits = DATA_CODEWORDS * 8;
  const bits: number[] = [];
  appendBits(bits, 0b0100, 4); // byte mode
  appendBits(bits, bytes.length, 8); // byte count for versions 1-9
  for (const byte of bytes) appendBits(bits, byte, 8);

  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  let pad = 0;
  while (codewords.length < DATA_CODEWORDS) {
    codewords.push(pad % 2 === 0 ? 0xec : 0x11);
    pad++;
  }
  return codewords;
}

function interleaveCodewords(data: number[]): number[] {
  if (data.length !== DATA_CODEWORDS) throw new Error("QR_DATA_CODEWORD_COUNT_INVALID");
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  for (let block = 0; block < BLOCKS; block++) {
    const start = block * DATA_CODEWORDS_PER_BLOCK;
    const chunk = data.slice(start, start + DATA_CODEWORDS_PER_BLOCK);
    dataBlocks.push(chunk);
    eccBlocks.push(reedSolomonRemainder(chunk, ECC_CODEWORDS_PER_BLOCK));
  }

  const out: number[] = [];
  for (let i = 0; i < DATA_CODEWORDS_PER_BLOCK; i++) {
    for (let block = 0; block < BLOCKS; block++) out.push(dataBlocks[block][i]);
  }
  for (let i = 0; i < ECC_CODEWORDS_PER_BLOCK; i++) {
    for (let block = 0; block < BLOCKS; block++) out.push(eccBlocks[block][i]);
  }
  return out;
}

function blankMatrix(): { modules: Matrix; isFunction: Matrix } {
  return {
    modules: Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false)),
    isFunction: Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false)),
  };
}

function drawFunctionPatterns(modules: Matrix, isFunction: Matrix) {
  const setFunction = (x: number, y: number, value: boolean) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    modules[y][x] = value;
    isFunction[y][x] = true;
  };

  // Timing grid first; finder patterns overwrite their intersections.
  for (let i = 0; i < SIZE; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }

  const drawFinder = (centerX: number, centerY: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(centerX + dx, centerY + dy, distance !== 2 && distance !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(SIZE - 4, 3);
  drawFinder(3, SIZE - 4);

  // Version 5 alignment pattern centers are [6, 30]. Three overlap finders;
  // the only free alignment target is (30, 30).
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      setFunction(30 + dx, 30 + dy, distance !== 1);
    }
  }

  const format = formatBitsForMask0LevelM();
  const bit = (index: number) => ((format >>> index) & 1) !== 0;

  // First copy around the top-left finder.
  for (let i = 0; i <= 5; i++) setFunction(8, i, bit(i));
  setFunction(8, 7, bit(6));
  setFunction(8, 8, bit(7));
  setFunction(7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFunction(14 - i, 8, bit(i));

  // Second copy beside the other two finders.
  for (let i = 0; i < 8; i++) setFunction(SIZE - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFunction(8, SIZE - 15 + i, bit(i));
  setFunction(8, SIZE - 8, true); // fixed dark module
}

function drawCodewords(modules: Matrix, isFunction: Matrix, codewords: number[]) {
  let bitIndex = 0;
  let upward = true;
  const totalBits = codewords.length * 8;

  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < SIZE; vertical++) {
      const y = upward ? SIZE - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset++) {
        const x = right - offset;
        if (isFunction[y][x]) continue;
        let value = false;
        if (bitIndex < totalBits) {
          const byte = codewords[bitIndex >>> 3];
          value = ((byte >>> (7 - (bitIndex & 7))) & 1) !== 0;
        }
        // Mask pattern 0: (row + column) mod 2 == 0.
        if ((x + y) % 2 === 0) value = !value;
        modules[y][x] = value;
        bitIndex++;
      }
    }
    upward = !upward;
  }

  if (bitIndex < totalBits) throw new Error("QR_MATRIX_CAPACITY_INVALID");
}

export function encodeQrMatrix(payload: string): Matrix {
  const data = encodeDataCodewords(payload);
  const codewords = interleaveCodewords(data);
  const { modules, isFunction } = blankMatrix();
  drawFunctionPatterns(modules, isFunction);
  drawCodewords(modules, isFunction, codewords);
  return modules;
}

export function renderQrSvg(payload: string, scale = 8, border = 4): string {
  if (!Number.isInteger(scale) || scale < 2 || scale > 32) throw new Error("QR_SCALE_INVALID");
  if (!Number.isInteger(border) || border < 4 || border > 16) throw new Error("QR_BORDER_INVALID");
  const modules = encodeQrMatrix(payload);
  const dimension = (SIZE + border * 2) * scale;
  const path: string[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (modules[y][x]) path.push(`M${(x + border) * scale},${(y + border) * scale}h${scale}v${scale}h-${scale}z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dimension}" height="${dimension}" viewBox="0 0 ${dimension} ${dimension}" role="img" aria-label="HRB QR"><rect width="100%" height="100%" fill="#fff"/><path d="${path.join("")}" fill="#000" shape-rendering="crispEdges"/></svg>`;
}
