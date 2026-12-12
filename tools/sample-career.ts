import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createCareer } from '../src/career/state';
import { validateCareer } from '../src/career/validation';

// A disposable, repeatable starting career in the game's normal backup format.
const save = createCareer('florida', 20261114);
validateCareer(save);
const directory = fileURLToPath(new URL('../fixtures/', import.meta.url));
mkdirSync(directory, { recursive: true });
const file = fileURLToPath(new URL('../fixtures/florida-start.simcfb', import.meta.url));
writeFileSync(file, gzipSync(JSON.stringify({ app: 'SimCFB career', saved: '2026-11-14T00:00:00.000Z', save })));
console.log('Sample career:', file);
