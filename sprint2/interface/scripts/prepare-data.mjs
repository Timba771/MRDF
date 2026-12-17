import { copyFile, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { clipDataVersion } from '../src/study/explanation-contract.ts';
import { prepareExplanations } from './prepare-explanations.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const visualization = resolve(root, '../visualization');
const source = await realpath(join(visualization, 'examples/public'));
const output = join(root, '.generated-public/scenarios');
const manifest = JSON.parse(await readFile(join(root, 'src/scenario-files.json'), 'utf8'));
const schema = join(visualization, 'clip.schema.json');
const validator = new Ajv2020({ strictTypes: false });
const validate = validator.compile(JSON.parse(await readFile(schema, 'utf8')));
const copies = new Map([['clip.schema.json', schema]]);
const stimuli = [];
const recommendations = new Map();
const studyClips = [];

async function publicFile(path) {
  const resolved = await realpath(join(source, path));
  const resolvedRelativePath = relative(source, resolved).split(sep).join('/');
  if (resolvedRelativePath !== path) {
    throw new Error(`Not a regular path in the public scenario source: ${path}`);
  }
  return resolved;
}

for (const filename of manifest) {
  if (!/^demo-\d{2}\.json$/.test(filename)) throw new Error(`Unexpected scenario name: ${filename}`);
  const scenarioFile = await publicFile(filename);
  const clip = JSON.parse(await readFile(scenarioFile, 'utf8'));
  if (!validate(clip)) throw new Error(`${filename}: ${validator.errorsText(validate.errors)}`);
  if (filename !== `${clip.scenario_id}.json`) throw new Error(`Scenario ID mismatch: ${filename}`);
  const media = clip.video.file_ref;
  if (!/^media\/[a-z\d-]+\.mp4$/.test(media)) throw new Error(`Unexpected media reference: ${media}`);
  copies.set(filename, scenarioFile);
  if (!copies.has(media)) copies.set(media, await publicFile(media));

  if (clip.provenance.kind !== 'simulated_study') continue;
  const identity = {
    scenario_id: clip.scenario_id,
    video_id: clip.video.id,
    data_version: clipDataVersion(clip),
  };
  stimuli.push({ ...identity, media, duration_ms: clip.video.duration_ms });
  recommendations.set(filename, { ...identity, source: clip.provenance.kind, label: clip.clip_predictions.multimodal.label });
  studyClips.push(clip);
}

const explanations = await prepareExplanations(studyClips);
await rm(dirname(output), { recursive: true, force: true });
for (const [filename, sourceFile] of copies) {
  const target = join(output, filename);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(sourceFile, target);
}
const studyOutput = join(dirname(output), 'study');
const recommendationOutput = join(studyOutput, 'recommendations');
await mkdir(recommendationOutput, { recursive: true });
await writeFile(join(studyOutput, 'stimuli.json'), JSON.stringify({ version: '1.0.0', stimuli }));
for (const [filename, recommendation] of recommendations) {
  await writeFile(join(recommendationOutput, filename), JSON.stringify(recommendation));
}
const explanationOutput = join(studyOutput, 'explanations');
await mkdir(explanationOutput, { recursive: true });
for (const [id, explanation] of explanations) {
  await writeFile(join(explanationOutput, `${id}.json`), JSON.stringify(explanation));
}
console.log(`Validated and staged ${manifest.length} public scenarios and ${explanations.size} frozen explanations.`);
