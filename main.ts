// Ring Runner Skies — competition entrypoint (Node 22+, built-in modules only).
//
// This file is the hand-in step for the flight game that lives in game/.
// When the grader runs it, it stages everything the judge needs into the
// output directory: a copy of the playable game, a copy of the screenshots,
// and a dossier.json summarising both, produced by the vendored make.fun
// helper in vendor/makefun-game.ts. The game itself is plain static files
// a desktop browser loads offline — nothing here fetches, builds, or
// transforms anything; it only copies folders and writes the summary.
//
// Outside the grader's container, point MAKEFUN_OUTPUT_DIR at a scratch
// folder to stand in for /output, for example:
//   MAKEFUN_OUTPUT_DIR=/tmp/mf-out node main.ts

import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** Environment variable used to relocate the output directory. */
const OUTPUT_DIR_ENV = 'MAKEFUN_OUTPUT_DIR';

/** Output directory used when the environment does not override it. */
const DEFAULT_OUTPUT_DIR = '/output';

/** Folder this file sits in; game/ and screenshots/ are read from beside it. */
const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/**
 * Copy one folder from the repository into the output directory.
 *
 * The destination is created first so the output tree always has the
 * folder, and a missing source folder is skipped quietly — an entry
 * without screenshots still stages cleanly.
 */
function stageFolder(folderName: string, outputDir: string): void {
  const sourcePath = join(repoRoot, folderName);
  const stagedPath = join(outputDir, folderName);
  fs.mkdirSync(stagedPath, { recursive: true });
  if (fs.existsSync(sourcePath)) {
    fs.cpSync(sourcePath, stagedPath, { recursive: true });
  }
}

/**
 * The scorer's published limits, mirrored here so an entry the scorer
 * would refuse fails at hand-in time instead. Only text_max_bytes shapes
 * the dossier bytes; the rest are refusal thresholds (screenshot count
 * and size, game file count, total size, and path length).
 */
const SCORER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const outputDir = process.env[OUTPUT_DIR_ENV] ?? DEFAULT_OUTPUT_DIR;

stageFolder('game', outputDir);
stageFolder('screenshots', outputDir);

fs.writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, SCORER_CAPS));
