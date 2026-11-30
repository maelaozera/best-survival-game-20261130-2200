// Emberwood: Survive the Hollow Night — the entrypoint.
//
// main.ts hands the game in. It copies game/ and screenshots/ from this
// repository into the output directory (MAKEFUN_OUTPUT_DIR, or /output
// when the variable is unset) and writes /output/dossier.json, the
// dossier the kit's library builds from those two directories.
//
// It runs on Node 22 with the standard library only: no install step,
// no network, no secrets. The two runs the grader performs must write
// the same bytes, so the copy is deterministic — files in path order,
// timestamps left alone, nothing random in the output.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The caps this competition's gate holds the entry to: the dossier's
// text may hold 160 KiB of source, at most four screenshots of 256 KiB
// each, and game/ at most 993 entries and 48 MiB in all.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

// Where the grader wants the output: its own /output, or the stand-in
// the environment names when the entry is run by hand.
function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  return '/output';
}

// The repository's own root: the directory this file sits in.
function repoRoot(): string {
  return dirname(fileURLToPath(import.meta.url));
}

// Copy one directory tree into the output, replacing any earlier copy.
function copyTree(from: string, to: string): void {
  if (!existsSync(from)) {
    throw new Error(`main.ts: ${from} is missing — the repository must hold it`);
  }
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, dereference: false });
}

function main(): void {
  const root = repoRoot();
  const out = outputDir();

  mkdirSync(out, { recursive: true });
  copyTree(join(root, 'game'), join(out, 'game'));
  copyTree(join(root, 'screenshots'), join(out, 'screenshots'));

  // The dossier is built from the output copy, never from the
  // repository, so what the gate reads is exactly what was handed in.
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);

  const shotCount = dossier.length;
  console.log(`Emberwood handed in: dossier.json written (${shotCount} bytes).`);
}

main();
