// HARBOUR DERBY — hand-in entrypoint for make.fun best-soccer-game-20261207-1600.
//
// `node main.ts` packs this entry for the scorer: resolve the output
// directory (MAKEFUN_OUTPUT_DIR, else /output), copy game/ and
// screenshots/ into it as they sit in the repo, refuse loudly when a gate
// cap the scorer enforces is broken, then build dossier.json with the
// vendored makefun library and write its bytes verbatim — the scorer
// rebuilds the dossier from the handed-in tree and demands byte equality,
// so this file never re-spells the JSON. Local filesystem work only: no
// network, no clock, no randomness, so equal trees pack to equal outputs.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

// Gate caps for this bounty, mirrored from the scorer so an over-cap entry
// fails here with a clear refusal instead of at grading time.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const ENTRY_ROOT = dirname(fileURLToPath(import.meta.url));

// Code-unit ordering: identical on every machine, unlike locale collation.
function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveOutputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  return resolve(fromEnv !== undefined && fromEnv !== '' ? fromEnv : '/output');
}

// Start a hand-in subdirectory from empty so a stale file from an earlier
// run can never ride along into the dossier.
function resetDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

// Copy a directory tree file by file, entries in name order. Links and
// special files are refused: the scorer refuses them too, and following
// one here would hand in bytes the repo does not contain.
function copyTree(srcDir: string, dstDir: string, label: string): void {
  mkdirSync(dstDir, { recursive: true });
  for (const name of readdirSync(srcDir).sort(byName)) {
    const stat = lstatSync(join(srcDir, name));
    if (stat.isDirectory()) copyTree(join(srcDir, name), join(dstDir, name), label);
    else if (stat.isFile()) copyFileSync(join(srcDir, name), join(dstDir, name));
    else throw new DossierError(`HARBOUR DERBY hand-in: ${label}/${name} is not a plain file or directory`);
  }
}

// Screenshots are flat renders: copy the regular files sitting directly in
// screenshots/, in name order. A missing source directory leaves the
// output empty, and validation below refuses it with the real reason.
function copyScreenshots(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true });
  if (!existsSync(srcDir)) return;
  if (!lstatSync(srcDir).isDirectory()) throw new DossierError('HARBOUR DERBY hand-in: screenshots is not a directory');
  for (const name of readdirSync(srcDir).sort(byName)) {
    const stat = lstatSync(join(srcDir, name));
    if (stat.isFile()) copyFileSync(join(srcDir, name), join(dstDir, name));
    else if (!stat.isDirectory()) throw new DossierError(`HARBOUR DERBY hand-in: screenshots/${name} is not a plain file`);
  }
}

function collectScreenshots(dir: string): string[] {
  return readdirSync(dir).filter((name) => !name.startsWith('.') && lstatSync(join(dir, name)).isFile()).sort(byName);
}

interface GameTotals { entries: number; bytes: number; indexBytes: number }

// Walk the copied game/ once, counting entries the way the platform
// counts them (files and directories alike), refusing paths past the cap.
function walkGame(gameDir: string, pathCap: number): GameTotals {
  const totals: GameTotals = { entries: 0, bytes: 0, indexBytes: -1 };
  const visit = (absDir: string, relPrefix: string): void => {
    for (const name of readdirSync(absDir).sort(byName)) {
      const rel = relPrefix === '' ? name : `${relPrefix}/${name}`;
      if (Buffer.byteLength(rel, 'utf8') > pathCap) {
        throw new DossierError(`HARBOUR DERBY hand-in: game/${rel} path is past the ${pathCap}-byte cap`, 'game_path_max_bytes');
      }
      const stat = lstatSync(join(absDir, name));
      totals.entries += 1;
      if (stat.isDirectory()) visit(join(absDir, name), rel);
      else if (stat.isFile()) {
        totals.bytes += stat.size;
        if (rel === 'index.html') totals.indexBytes = stat.size;
      } else throw new DossierError(`HARBOUR DERBY hand-in: game/${rel} is not a plain file or directory`);
    }
  };
  visit(gameDir, '');
  return totals;
}

// Mirror the scorer's refusals before building: game size and shape, the
// page cap, and the screenshot count and byte caps.
function validateEntry(outDir: string, caps: DossierCaps): void {
  const gameDir = join(outDir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) throw new DossierError('HARBOUR DERBY hand-in: no game/ directory to hand in');
  const pathCap = Math.min(caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES, GAME_PATH_MAX_BYTES);
  const totals = walkGame(gameDir, pathCap);
  if (caps.game_max_files !== undefined && totals.entries > caps.game_max_files) {
    throw new DossierError(`HARBOUR DERBY hand-in: game/ holds ${totals.entries} entries, over the ${caps.game_max_files} cap`, 'game_max_files');
  }
  if (caps.game_max_bytes !== undefined && totals.bytes > caps.game_max_bytes) {
    throw new DossierError(`HARBOUR DERBY hand-in: game/ is ${totals.bytes} bytes, over the ${caps.game_max_bytes} cap`, 'game_max_bytes');
  }
  if (totals.indexBytes < 0) throw new DossierError('HARBOUR DERBY hand-in: game/index.html is missing');
  if (totals.indexBytes > INDEX_HTML_MAX_BYTES) {
    throw new DossierError(`HARBOUR DERBY hand-in: game/index.html is ${totals.indexBytes} bytes, over the ${INDEX_HTML_MAX_BYTES} page cap`);
  }
  const shotsDir = join(outDir, 'screenshots');
  const shots = collectScreenshots(shotsDir);
  const shotCap = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  if (shots.length === 0) throw new DossierError('HARBOUR DERBY hand-in: screenshots/ holds no image; the first is the cover');
  if (shots.length > shotCap) {
    throw new DossierError(`HARBOUR DERBY hand-in: screenshots/ holds ${shots.length} images, over the ${shotCap} cap`, 'screenshots.max');
  }
  const shotByteCap = caps.screenshots?.max_bytes;
  if (shotByteCap !== undefined) {
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > shotByteCap) throw new DossierError(`HARBOUR DERBY hand-in: screenshots/${name} is ${size} bytes, over the ${shotByteCap} cap`, 'screenshots.max_bytes');
    }
  }
}

// Build the dossier from the copied tree and write its bytes verbatim,
// after a shape check that the document carries what the scorer reads.
function buildAndWriteDossier(outDir: string, caps: DossierCaps): number {
  const bytes = buildDossier(outDir, caps);
  if (bytes.length > DOSSIER_MAX_BYTES) {
    throw new DossierError(`HARBOUR DERBY hand-in: dossier is ${bytes.length} bytes, over the ${DOSSIER_MAX_BYTES} a dossier holds`);
  }
  const doc: unknown = JSON.parse(new TextDecoder('utf-8').decode(bytes));
  if (typeof doc !== 'object' || doc === null) throw new DossierError('HARBOUR DERBY hand-in: dossier is not a JSON object');
  const record = doc as Record<string, unknown>;
  for (const key of ['cover', 'images', 'schema', 'text']) {
    if (!(key in record)) throw new DossierError(`HARBOUR DERBY hand-in: dossier is missing its ${key}`);
  }
  if (!Array.isArray(record.images) || record.images.length > DOSSIER_MAX_IMAGES) {
    throw new DossierError('HARBOUR DERBY hand-in: dossier images are past the dossier cap');
  }
  writeFileSync(join(outDir, 'dossier.json'), bytes);
  return bytes.length;
}

function main(): void {
  const outDir = resolveOutputDir();
  mkdirSync(outDir, { recursive: true });
  const gameOut = join(outDir, 'game');
  resetDir(gameOut);
  copyTree(join(ENTRY_ROOT, 'game'), gameOut, 'game');
  const shotsOut = join(outDir, 'screenshots');
  resetDir(shotsOut);
  copyScreenshots(join(ENTRY_ROOT, 'screenshots'), shotsOut);
  validateEntry(outDir, CAPS);
  const dossierBytes = buildAndWriteDossier(outDir, CAPS);
  console.log(`HARBOUR DERBY hand-in ready: dossier.json ${dossierBytes} bytes, ${collectScreenshots(shotsOut).length} screenshots, output ${outDir}`);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`HARBOUR DERBY hand-in refused: ${err.message}`);
    if (err.limit !== null) console.error(`cap refused: ${err.limit}`);
  } else {
    console.error(`HARBOUR DERBY hand-in failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exit(1);
}
