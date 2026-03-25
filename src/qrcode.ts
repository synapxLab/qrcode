// Port of the Nayuki QR Code generator algorithm (MIT License)
// https://github.com/nayuki/QR-Code-generator

export interface QRCodeOptions {
  size?: number;
  color?: string;
  background?: string;
  errorCorrection?: 'L' | 'M' | 'Q' | 'H';
  margin?: number;
}

// ─── GF(256) ──────────────────────────────────────────────────────────────────

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a && b ? GF_EXP[(GF_LOG[a] + GF_LOG[b]) % 255] : 0;
}

// Reed-Solomon generator polynomial of given degree (Nayuki algorithm)
function rsGenPoly(degree: number): number[] {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

// Reed-Solomon remainder (Nayuki algorithm)
function rsRemainder(data: number[], divisor: number[]): number[] {
  const result = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

// ─── Tables ───────────────────────────────────────────────────────────────────

// Max characters (byte mode) per version/EC — used only for version selection
const CHAR_CAP: { L: number; M: number; Q: number; H: number }[] = [
  { L:0,M:0,Q:0,H:0 },
  // v1–v10
  { L:17,M:14,Q:11,H:7 }, { L:32,M:26,Q:20,H:14 }, { L:53,M:42,Q:32,H:24 },
  { L:78,M:62,Q:46,H:34 }, { L:106,M:84,Q:60,H:48 }, { L:134,M:106,Q:74,H:57 },
  { L:154,M:122,Q:86,H:69 }, { L:192,M:152,Q:108,H:79 }, { L:230,M:180,Q:130,H:97 },
  { L:271,M:213,Q:151,H:119 },
  // v11–v20
  { L:321,M:251,Q:177,H:137 }, { L:367,M:287,Q:203,H:155 }, { L:425,M:331,Q:241,H:177 },
  { L:458,M:362,Q:258,H:194 }, { L:520,M:412,Q:292,H:220 }, { L:586,M:450,Q:322,H:250 },
  { L:644,M:504,Q:364,H:280 }, { L:718,M:560,Q:394,H:310 }, { L:792,M:624,Q:442,H:338 },
  { L:858,M:666,Q:482,H:382 },
  // v21–v30
  { L:929,M:711,Q:509,H:403 }, { L:1003,M:779,Q:565,H:439 }, { L:1091,M:857,Q:611,H:461 },
  { L:1171,M:911,Q:661,H:511 }, { L:1273,M:997,Q:715,H:535 }, { L:1367,M:1059,Q:751,H:593 },
  { L:1465,M:1125,Q:805,H:625 }, { L:1528,M:1190,Q:868,H:658 }, { L:1628,M:1264,Q:908,H:698 },
  { L:1732,M:1370,Q:982,H:742 },
  // v31–v40
  { L:1840,M:1452,Q:1030,H:790 }, { L:1952,M:1538,Q:1112,H:842 }, { L:2068,M:1628,Q:1168,H:898 },
  { L:2188,M:1722,Q:1228,H:958 }, { L:2303,M:1809,Q:1283,H:983 }, { L:2431,M:1911,Q:1351,H:1051 },
  { L:2563,M:1989,Q:1423,H:1093 }, { L:2699,M:2099,Q:1499,H:1139 }, { L:2809,M:2213,Q:1579,H:1219 },
  { L:2953,M:2331,Q:1663,H:1273 },
];

// [ecPerBlock, numBlocks1, dataCW1, numBlocks2, dataCW2]
const EC_PARAMS: Record<string, [number, number, number, number, number]> = {
  '1L':[7,1,19,0,0],   '1M':[10,1,16,0,0],  '1Q':[13,1,13,0,0],  '1H':[17,1,9,0,0],
  '2L':[10,1,34,0,0],  '2M':[16,1,28,0,0],  '2Q':[22,1,22,0,0],  '2H':[28,1,16,0,0],
  '3L':[15,1,55,0,0],  '3M':[26,1,44,0,0],  '3Q':[18,2,17,0,0],  '3H':[22,2,13,0,0],
  '4L':[20,1,80,0,0],  '4M':[18,2,32,0,0],  '4Q':[26,2,24,0,0],  '4H':[16,4,9,0,0],
  '5L':[26,1,108,0,0], '5M':[24,2,43,0,0],  '5Q':[18,2,15,2,16], '5H':[22,2,11,2,12],
  '6L':[18,2,68,0,0],  '6M':[16,4,27,0,0],  '6Q':[24,4,19,0,0],  '6H':[28,4,15,0,0],
  '7L':[20,2,78,0,0],  '7M':[18,4,31,0,0],  '7Q':[18,2,14,4,15], '7H':[26,4,13,1,14],
  '8L':[24,2,97,0,0],  '8M':[22,2,38,2,39], '8Q':[22,4,18,2,19], '8H':[26,4,14,2,15],
  '9L':[30,2,116,0,0], '9M':[22,3,36,2,37], '9Q':[20,4,16,4,17], '9H':[24,4,12,4,13],
  '10L':[18,2,68,2,69],'10M':[26,4,43,1,44],'10Q':[24,6,19,2,20],'10H':[28,6,15,2,16],
  '11L':[20,4,81,0,0], '11M':[30,1,50,4,51],'11Q':[18,6,22,2,23],'11H':[24,4,12,4,13],
  '12L':[24,2,92,2,93],'12M':[22,6,36,2,37],'12Q':[20,4,20,4,21],'12H':[28,4,14,4,15],
  '13L':[26,4,107,0,0],'13M':[22,8,37,1,38],'13Q':[24,8,20,4,21],'13H':[22,4,11,8,12],
  '14L':[30,3,115,1,116],'14M':[24,4,40,5,41],'14Q':[20,11,16,5,17],'14H':[24,5,12,7,13],
  '15L':[22,5,87,1,88],'15M':[24,5,41,5,42],'15Q':[30,5,24,7,25],'15H':[24,11,12,7,13],
  '16L':[24,5,98,1,99],'16M':[28,7,45,3,46],'16Q':[24,15,19,2,20],'16H':[30,11,15,10,16],
  '17L':[28,1,107,5,108],'17M':[28,10,46,1,47],'17Q':[28,1,22,15,23],'17H':[28,3,12,13,13],
  '18L':[30,5,120,1,121],'18M':[26,9,43,4,44],'18Q':[28,17,22,1,23],'18H':[28,2,14,17,15],
  '19L':[28,3,113,4,114],'19M':[26,3,44,11,45],'19Q':[26,17,21,4,22],'19H':[26,9,13,16,14],
  '20L':[28,3,107,5,108],'20M':[26,3,41,13,42],'20Q':[30,15,24,5,25],'20H':[28,15,15,10,16],
  '21L':[28,4,116,4,117],'21M':[26,17,42,0,0],'21Q':[28,17,22,6,23],'21H':[30,19,16,6,17],
  '22L':[28,2,111,7,112],'22M':[28,17,46,0,0],'22Q':[30,7,24,16,25],'22H':[24,34,13,0,0],
  '23L':[30,4,121,5,122],'23M':[28,4,47,14,48],'23Q':[30,11,24,14,25],'23H':[30,16,15,14,16],
  '24L':[30,6,117,4,118],'24M':[28,6,45,14,46],'24Q':[30,11,24,16,25],'24H':[30,30,16,2,17],
  '25L':[26,8,106,4,107],'25M':[28,8,47,13,48],'25Q':[30,7,24,22,25],'25H':[30,22,15,13,16],
  '26L':[28,10,114,2,115],'26M':[28,19,46,4,47],'26Q':[28,28,22,6,23],'26H':[30,33,16,4,17],
  '27L':[30,8,122,4,123],'27M':[28,22,45,3,46],'27Q':[30,8,23,26,24],'27H':[30,12,15,28,16],
  '28L':[30,3,117,10,118],'28M':[28,3,45,23,46],'28Q':[30,4,24,31,25],'28H':[30,11,15,31,16],
  '29L':[30,7,116,7,117],'29M':[28,21,45,7,46],'29Q':[30,1,23,37,24],'29H':[30,19,15,26,16],
  '30L':[30,5,115,10,116],'30M':[28,19,45,10,46],'30Q':[30,15,24,25,25],'30H':[30,23,15,25,16],
  '31L':[30,13,115,3,116],'31M':[28,2,45,29,46],'31Q':[30,42,24,1,25],'31H':[30,23,15,28,16],
  '32L':[30,17,115,0,0],'32M':[28,10,45,23,46],'32Q':[30,10,24,35,25],'32H':[30,19,15,35,16],
  '33L':[30,17,115,1,116],'33M':[28,14,45,21,46],'33Q':[30,29,24,19,25],'33H':[30,11,15,46,16],
  '34L':[30,13,115,6,116],'34M':[28,14,45,23,46],'34Q':[30,44,24,7,25],'34H':[30,59,16,1,17],
  '35L':[30,12,121,7,122],'35M':[28,12,45,26,46],'35Q':[30,39,24,14,25],'35H':[30,22,15,41,16],
  '36L':[30,6,121,14,122],'36M':[28,6,45,34,46],'36Q':[30,46,24,10,25],'36H':[30,2,15,64,16],
  '37L':[30,17,122,4,123],'37M':[28,29,45,14,46],'37Q':[30,49,24,10,25],'37H':[30,24,15,46,16],
  '38L':[30,4,122,18,123],'38M':[28,13,45,32,46],'38Q':[30,48,24,14,25],'38H':[30,42,15,32,16],
  '39L':[30,20,117,4,118],'39M':[28,40,45,7,46],'39Q':[30,43,24,22,25],'39H':[30,10,15,67,16],
  '40L':[30,19,118,6,119],'40M':[28,18,45,31,46],'40Q':[30,34,24,34,25],'40H':[30,20,15,61,16],
};

// ─── Version selection ────────────────────────────────────────────────────────

function getVersion(byteLen: number, ec: 'L'|'M'|'Q'|'H'): number {
  for (let v = 1; v <= 40; v++) if (CHAR_CAP[v][ec] >= byteLen) return v;
  throw new Error(`QR: text too long (max ${CHAR_CAP[40].L} bytes in version 40L)`);
}

function totalDataCW(version: number, ec: 'L'|'M'|'Q'|'H'): number {
  const [, b1, d1, b2, d2] = EC_PARAMS[`${version}${ec}`];
  return b1 * d1 + b2 * d2;
}

// ─── Data encoding ────────────────────────────────────────────────────────────

function encodeData(text: string, version: number, ec: 'L'|'M'|'Q'|'H'): number[] {
  const raw = new TextEncoder().encode(text);
  const cap = totalDataCW(version, ec);
  const bits: number[] = [];
  const push = (v: number, n: number) => { for (let i = n-1; i >= 0; i--) bits.push((v>>i)&1); };

  push(0b0100, 4);                           // byte mode
  push(raw.length, version < 10 ? 8 : 16);  // char count
  for (const b of raw) push(b, 8);           // data bytes
  for (let i = 0; i < 4 && bits.length < cap*8; i++) bits.push(0); // terminator
  while (bits.length % 8) bits.push(0);      // pad to byte boundary
  const PAD = [0xEC, 0x11];
  for (let p = 0; bits.length < cap*8; p++) push(PAD[p%2], 8); // pad codewords

  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b<<1) | (bits[i+j] ?? 0);
    out.push(b);
  }
  return out;
}

// ─── EC codewords + interleaving ─────────────────────────────────────────────

function buildCodewords(data: number[], version: number, ec: 'L'|'M'|'Q'|'H'): number[] {
  const [ecPB, b1, d1, b2, d2] = EC_PARAMS[`${version}${ec}`];
  const gen = rsGenPoly(ecPB);
  const dBlocks: number[][] = [];
  const eBlocks: number[][] = [];
  let off = 0;
  for (let b = 0; b < b1+b2; b++) {
    const len = b < b1 ? d1 : d2;
    const blk = data.slice(off, off+len); off += len;
    dBlocks.push(blk);
    eBlocks.push(rsRemainder(blk, gen));
  }
  const out: number[] = [];
  const mxD = Math.max(...dBlocks.map(b => b.length));
  for (let i = 0; i < mxD; i++)
    for (const blk of dBlocks) if (i < blk.length) out.push(blk[i]);
  for (let i = 0; i < ecPB; i++)
    for (const blk of eBlocks) if (i < blk.length) out.push(blk[i]);
  return out;
}

// ─── Matrix ───────────────────────────────────────────────────────────────────
// Cell values:
//   -1  unset data cell
//    0  light data module
//    1  dark data module
//    2  light function module  (never masked)
//    3  dark function module   (never masked)

function makeMatrix(n: number): number[][] {
  return Array.from({length: n}, () => new Array(n).fill(-1));
}

const DFN = 3; // dark function module

function fn(m: number[][], row: number, col: number, dark: boolean): void {
  m[row][col] = dark ? DFN : 2;
}

// Draw 7×7 finder + 1-cell light separator (Nayuki Chebyshev-distance approach)
function drawFinder(m: number[][], centerRow: number, centerCol: number): void {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const r = centerRow + dy, c = centerCol + dx;
      if (r >= 0 && r < m.length && c >= 0 && c < m.length)
        fn(m, r, c, Math.max(Math.abs(dy), Math.abs(dx)) !== 2 &&
                    Math.max(Math.abs(dy), Math.abs(dx)) !== 4);
    }
  }
}

// Draw 5×5 alignment pattern centered at (row, col)
function drawAlignment(m: number[][], row: number, col: number): void {
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++)
      fn(m, row+dy, col+dx, Math.max(Math.abs(dy), Math.abs(dx)) !== 1);
}

// Timing strips (row 6 and col 6)
function drawTiming(m: number[][], size: number): void {
  for (let i = 8; i < size-8; i++) {
    fn(m, 6, i, i%2 === 0);
    fn(m, i, 6, i%2 === 0);
  }
}

// Reserve format info area so data placement skips it.
// Positions match writeFormatInfo exactly (Nayuki layout).
function reserveFormatArea(m: number[][], size: number): void {
  // Copy 1 — col 8, rows 0-8 (skip row 6 = timing)
  for (let i = 0; i <= 8; i++) if (i !== 6) fn(m, i, 8, false);
  // Copy 1 — row 8, cols 0-8 (skip col 6 = timing)
  for (let i = 0; i <= 8; i++) if (i !== 6) fn(m, 8, i, false);
  // Copy 2 — row 8, cols size-8 to size-1
  for (let i = 0; i < 8; i++) fn(m, 8, size-1-i, false);
  // Copy 2 — col 8, rows size-7 to size-1
  for (let i = 8; i < 15; i++) fn(m, size-15+i, 8, false);
  // Dark module (always dark, at row size-8, col 8)
  fn(m, size-8, 8, true);
}

// Write 15-bit format info for the chosen mask (Nayuki placement, LSB-first).
// getBit(bits, i) = (bits >> i) & 1  (bit 0 = LSB)
function writeFormatInfo(m: number[][], mask: number, ec: 'L'|'M'|'Q'|'H'): void {
  const ecInd: Record<string, number> = {L:1, M:0, Q:3, H:2};
  const data = (ecInd[ec] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = (data << 10 | rem) ^ 0x5412;
  const b = (i: number) => ((bits >> i) & 1) === 1;
  const size = m.length;

  // Copy 1 — col 8, vertical: rows 0-5,7,8  →  bits 0-7
  for (let i = 0; i <= 5; i++) fn(m, i,    8, b(i));  // rows 0-5
  fn(m, 7, 8, b(6));                                   // row 7 (skip row 6=timing)
  fn(m, 8, 8, b(7));                                   // row 8

  // Copy 1 — row 8, horizontal: cols 7,5..0  →  bits 8-14
  fn(m, 8, 7, b(8));                                   // col 7 (skip col 6=timing)
  for (let i = 9; i < 15; i++) fn(m, 8, 14-i, b(i)); // cols 5,4,3,2,1,0

  // Copy 2 — row 8, horizontal: cols size-1 down to size-8  →  bits 0-7
  for (let i = 0; i < 8; i++) fn(m, 8, size-1-i, b(i));

  // Copy 2 — col 8, vertical: rows size-7 to size-1  →  bits 8-14
  for (let i = 8; i < 15; i++) fn(m, size-15+i, 8, b(i));

  // Dark module (always dark)
  fn(m, size-8, 8, true);
}

// Version information (versions 7+) — 18-bit BCH code embedded in two 3×6 blocks
// Generator polynomial: x^12+x^11+x^10+x^9+x^8+x^5+x^2+1 = 0x1F25
function reserveVersionArea(m: number[][], size: number): void {
  for (let i = 0; i < 18; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    fn(m, r,      size - 11 + c, false); // upper-right
    fn(m, size - 11 + c, r,      false); // lower-left
  }
}

function writeVersionInfo(m: number[][], version: number): void {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i++) {
    const dark = ((bits >> i) & 1) === 1;
    const r = Math.floor(i / 3);
    const c = i % 3;
    fn(m, r,      m.length - 11 + c, dark); // upper-right
    fn(m, m.length - 11 + c, r,      dark); // lower-left
  }
}

// ─── Data placement (Nayuki zigzag) ──────────────────────────────────────────

function placeData(m: number[][], cw: number[]): void {
  const size = m.length;
  let idx = 0;
  for (let right = size-1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size-1-vert : vert;
        if (m[row][col] === -1 && idx < cw.length * 8) {
          m[row][col] = (cw[idx >>> 3] >> (7 - (idx & 7))) & 1;
          idx++;
        }
      }
    }
  }
}

// ─── Masking ──────────────────────────────────────────────────────────────────
// Only data modules (value 0 or 1) are masked; function modules (2 or 3) are untouched.

function applyMask(m: number[][], mi: number): number[][] {
  const patterns: ((r: number, c: number) => boolean)[] = [
    (r, c) => (r+c)%2 === 0,
    (r)    => r%2 === 0,
    (_r, c) => c%3 === 0,
    (r, c) => (r+c)%3 === 0,
    (r, c) => (Math.floor(r/2)+Math.floor(c/3))%2 === 0,
    (r, c) => (r*c)%2+(r*c)%3 === 0,
    (r, c) => ((r*c)%2+(r*c)%3)%2 === 0,
    (r, c) => ((r+c)%2+(r*c)%3)%2 === 0,
  ];
  const fn = patterns[mi];
  return m.map((row, r) => row.map((cell, c) =>
    (cell === 0 || cell === 1) ? (fn(r, c) ? cell^1 : cell) : cell
  ));
}

// Penalty score (Nayuki rules 1-4)
function penaltyScore(m: number[][]): number {
  const size = m.length;
  const dark = (r: number, c: number) => m[r][c] === 1 || m[r][c] === DFN;
  let score = 0;

  // Rule 1: runs of 5+ same color (row and col)
  for (let i = 0; i < size; i++) {
    for (let col = 0; col < 2; col++) {
      let run = 1;
      for (let j = 1; j < size; j++) {
        const a = col ? dark(j-1, i) : dark(i, j-1);
        const b = col ? dark(j,   i) : dark(i, j);
        if (a === b) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
        else run = 1;
      }
    }
  }

  // Rule 2: 2×2 same-color blocks
  for (let r = 0; r < size-1; r++)
    for (let c = 0; c < size-1; c++) {
      const d = dark(r, c);
      if (d === dark(r+1,c) && d === dark(r,c+1) && d === dark(r+1,c+1)) score += 3;
    }

  // Rule 3: finder-like patterns in rows and cols (40 pts per occurrence)
  const PAT_A = [1,0,1,1,1,0,1,0,0,0,0];
  const PAT_B = [0,0,0,0,1,0,1,1,1,0,1];
  for (const pat of [PAT_A, PAT_B]) {
    for (let i = 0; i < size; i++) {
      for (let j = 0; j <= size - 11; j++) {
        let matchRow = true, matchCol = true;
        for (let k = 0; k < 11; k++) {
          if (dark(i, j+k) !== (pat[k] === 1)) matchRow = false;
          if (dark(j+k, i) !== (pat[k] === 1)) matchCol = false;
        }
        if (matchRow) score += 40;
        if (matchCol) score += 40;
      }
    }
  }

  // Rule 4: ratio of dark modules
  let darkCount = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (dark(r, c)) darkCount++;
  const total = size * size;
  score += (Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1) * 10;

  return score;
}

// ─── Best mask selection ──────────────────────────────────────────────────────

function chooseBestMask(m: number[][], ec: 'L'|'M'|'Q'|'H'): number[][] {
  let best = m;
  let bestScore = Infinity;
  for (let mi = 0; mi < 8; mi++) {
    const copy = m.map(r => [...r]);
    writeFormatInfo(copy, mi, ec);
    const masked = applyMask(copy, mi);
    const s = penaltyScore(masked);
    if (s < bestScore) { bestScore = s; best = masked; }
  }
  return best;
}

// ─── SVG renderer ─────────────────────────────────────────────────────────────

function renderSVG(matrix: number[][], opts: Required<QRCodeOptions>): string {
  const size = matrix.length;
  const mod  = opts.size / (size + opts.margin * 2);
  const T    = opts.size;
  let rects = '';
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      if (matrix[r][c] === 1 || matrix[r][c] === DFN) {
        const x = ((c + opts.margin) * mod).toFixed(3);
        const y = ((r + opts.margin) * mod).toFixed(3);
        const s = (mod + 0.05).toFixed(3);
        rects += `<rect x="${x}" y="${y}" width="${s}" height="${s}"/>`;
      }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" ` +
    `width="${T}" height="${T}" shape-rendering="crispEdges">` +
    `<rect width="${T}" height="${T}" fill="${opts.background}"/>` +
    `<g fill="${opts.color}">${rects}</g></svg>`
  );
}

// ─── Public API ───────────────────────────────────────────────────────────────

export class QRCode {
  static toSVG(text: string, options: QRCodeOptions = {}): string {
    const opts: Required<QRCodeOptions> = {
      size:            options.size            ?? 200,
      color:           options.color           ?? '#000000',
      background:      options.background      ?? '#ffffff',
      errorCorrection: options.errorCorrection ?? 'M',
      margin:          options.margin          ?? 4,
    };

    const ec      = opts.errorCorrection;
    const bytes   = new TextEncoder().encode(text);
    const version = getVersion(bytes.length, ec);
    const size    = version * 4 + 17;
    const m       = makeMatrix(size);

    // 1. Finder patterns (centered at row/col 3, size-4)
    drawFinder(m, 3, 3);
    drawFinder(m, 3, size-4);
    drawFinder(m, size-4, 3);

    // 2. Timing (BEFORE alignment — needed for overlap detection)
    drawTiming(m, size);

    // 3. Alignment patterns (skip positions already occupied by finders/timing)
    if (version >= 2) {
      const ap = getAlignmentPositions(version);
      const last = ap.length - 1;
      for (let i = 0; i < ap.length; i++)
        for (let j = 0; j < ap.length; j++) {
          // Skip corners that overlap finders (Nayuki exclusion rule)
          if (i === 0 && j === 0) continue;
          if (i === 0 && j === last) continue;
          if (i === last && j === 0) continue;
          drawAlignment(m, ap[i], ap[j]);
        }
    }

    // 4. Reserve format + version info areas (data placement skips these cells)
    reserveFormatArea(m, size);
    if (version >= 7) reserveVersionArea(m, size);

    // 5. Encode + place data codewords
    const data = encodeData(text, version, ec);
    const cw   = buildCodewords(data, version, ec);
    placeData(m, cw);

    // 6. Pick best mask, write format + version info, render
    const best = chooseBestMask(m, ec);
    if (version >= 7) writeVersionInfo(best, version);
    return renderSVG(best, opts);
  }
}

// Compute alignment pattern center positions for given version (Nayuki formula)
function getAlignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const numAlign = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result: number[] = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step)
    result.splice(1, 0, pos);
  return result;
}
