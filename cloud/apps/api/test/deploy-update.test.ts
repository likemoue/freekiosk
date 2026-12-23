import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

const NEW = 'aaaaaaaaaaaa';
const PREVIOUS = 'bbbbbbbbbbbb';
const OLDER = 'cccccccccccc';
const OLDEST = '0123456789ab';

/** The three images of each version */
const images = (...tags: string[]) =>
  tags.flatMap((tag) => ['migrate', 'api', 'web'].map((service) => `freekiosk-manager-${service}:${tag}`));

/** Docker as deploy/update.sh uses it: the images of the server and the one the api container was made from */
const FAKE_DOCKER = `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const { FAKE_STATE, IMAGE_TAG } = process.env;
const state = JSON.parse(readFileSync(FAKE_STATE, 'utf8'));
const args = process.argv.slice(2);
const refuse = (message) => {
  console.error(message);
  process.exit(1);
};
const [name] = args.slice(-1);
const services = ['migrate', 'api', 'web'];
if (args[0] === 'tag') state.images.push(name);
else if (args[0] === 'inspect') {
  if (!name) refuse('no such object');
  console.log(state.broken && args.join(' ').includes('.State.Health.Status') ? '' : state.running);
}
else if (args[0] === 'image' && args[1] === 'ls')
  console.log(state.images.filter((image) => image.split(':')[0] === name).map((image) => image.split(':')[1]).join('\\n'));
else if (args[0] === 'image' && args[1] === 'rm') {
  if (state.inUse === name) refuse('conflict: container is using its referenced image');
  state.images = state.images.filter((image) => image !== name);
} else if (args[1] === 'build') state.images.push(...services.map((service) => 'freekiosk-manager-' + service + ':' + IMAGE_TAG));
else if (args[1] === 'ps') console.log(args.includes('-aq') && state.running ? 'container-id' : '');
else if (args[1] === 'up') {
  if (state.unhealthy) refuse('dependency failed to start: container is unhealthy');
  state.running = 'freekiosk-manager-api:' + IMAGE_TAG;
} else if (args[1] !== 'pull') refuse('unexpected: docker ' + args.join(' '));
writeFileSync(FAKE_STATE, JSON.stringify({ ...state, images: [...new Set(state.images)] }));
`;

// A POSIX shell and #! scripts: what the server has, and Windows has not
describe('deploy/update.sh removes the images of old versions', { skip: process.platform === 'win32' }, () => {
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'freekiosk-update-'));
    mkdirSync(join(home, 'bin'));
    mkdirSync(join(home, 'cloud/deploy'), { recursive: true });
    copyFileSync(resolve('../../deploy/update.sh'), join(home, 'cloud/deploy/update.sh'));
    writeFileSync(join(home, 'bin/docker'), FAKE_DOCKER, { mode: 0o755 });
    writeFileSync(join(home, 'bin/git'), `#!/bin/sh\ntest "$1" = pull || echo ${NEW}\n`, { mode: 0o755 });
  });
  afterEach(() => rmSync(home, { recursive: true }));

  function update(state: { images: string[]; running?: string; broken?: boolean; unhealthy?: boolean; inUse?: string }) {
    const file = join(home, 'state.json');
    writeFileSync(file, JSON.stringify(state));
    const { status, stdout, stderr } = spawnSync('sh', ['deploy/update.sh'], {
      cwd: join(home, 'cloud'),
      encoding: 'utf8',
      env: { ...process.env, PATH: `${join(home, 'bin')}:${process.env.PATH}`, FAKE_STATE: file },
    });
    return { status, output: stdout + stderr, images: (JSON.parse(readFileSync(file, 'utf8')).images as string[]).sort() };
  }

  it('keeps the new version, the one that was running and latest', () => {
    const others = ['freekiosk-manager-api:<none>', 'freekiosk-manager-api:v1', `another-api:${OLDER}`];
    const result = update({
      images: [...images(OLDEST, OLDER, PREVIOUS, 'latest'), ...others],
      running: `freekiosk-manager-api:${PREVIOUS}`,
    });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.images, [...images(PREVIOUS, NEW, 'latest'), ...others].sort());
  });

  it('keeps the version that was running after a rollback, not the newer one left behind', () => {
    const result = update({ images: images(OLDER, PREVIOUS, 'latest'), running: `freekiosk-manager-api:${OLDER}` });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.images, images(OLDER, NEW, 'latest').sort());
  });

  it('removes nothing when it cannot tell which version to go back to', () => {
    for (const running of [undefined, `freekiosk-manager-api:${NEW}`, 'freekiosk-manager-api:latest']) {
      const result = update({ images: images(OLDER, PREVIOUS, 'latest'), running });
      assert.equal(result.status, 0, result.output);
      assert.deepEqual(result.images, images(OLDER, PREVIOUS, NEW, 'latest').sort(), String(running));
    }
  });

  it('removes nothing when the running version is broken, so the last good one is still there', () => {
    const result = update({
      images: images(OLDER, PREVIOUS, 'latest'),
      running: `freekiosk-manager-api:${PREVIOUS}`,
      broken: true,
    });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.images, images(OLDER, PREVIOUS, NEW, 'latest').sort());
  });

  it('removes nothing when the new version does not start', () => {
    const result = update({
      images: images(OLDER, PREVIOUS, 'latest'),
      running: `freekiosk-manager-api:${PREVIOUS}`,
      unhealthy: true,
    });
    assert.notEqual(result.status, 0);
    assert.deepEqual(result.images, images(OLDER, PREVIOUS, NEW, 'latest').sort());
  });

  it('leaves an image a container still uses, and the update still succeeds', () => {
    const inUse = `freekiosk-manager-web:${OLDER}`;
    const result = update({
      images: images(OLDER, PREVIOUS, 'latest'),
      running: `freekiosk-manager-api:${PREVIOUS}`,
      inUse,
    });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.images, [...images(PREVIOUS, NEW, 'latest'), inUse].sort());
    assert.match(result.output, new RegExp(`Còn giữ ${inUse}`));
  });
});
