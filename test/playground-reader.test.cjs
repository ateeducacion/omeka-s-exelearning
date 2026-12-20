'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createEnvironment } = require('./support/dom.cjs');

test('Playground loads its fixture through the host and keeps both views opaque', async t => {
    const base = 'https://example.test/playground/uuid/php83-omeka430';
    const contentPath = '/exelearning/content/' + 'a'.repeat(40) + '/index.html';
    const location = new URL(base + '/exelearning/viewer/' + 'a'.repeat(40) + '?media_id=3');
    const { document, window } = createEnvironment();
    Object.assign(globalThis, { document, window, location });
    t.after(() => {
        delete globalThis.document;
        delete globalThis.window;
        delete globalThis.location;
    });
    window.exeExternalMediaHost = { deferProviderFrames: html => html };
    const archive = await readFile(join(__dirname, '../data/fixtures/really-simple-test-project.elpx'));
    const url = base + '/files/original/course.elpx';
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (input, options) => {
        calls.push([String(input), options.mode]);
        if (input === base + '/api/exelearning/elp-data/3') {
            return Response.json({ url, contentPath, filename: 'course.elpx' });
        }
        if (input === url) return new Response(archive);
        if (String(input).endsWith('/exe-external-media-child.min.js')) return new Response('/* child */');
        return new Response(null, { status: 404 });
    });

    const errors = t.mock.method(console, 'error', () => {});
    const frames = ['3', '', 'stale'].map(mode => {
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-downloads');
        frame.dataset.exePlayground = mode ? '3' : '';
        frame.dataset.exeError = 'Load failed';
        frame.dataset.exeContentPath = mode ? contentPath : '../content/' + 'a'.repeat(40) + '/index.html?exe-teacher=1';
        if (mode === 'stale') frame.dataset.exeContentPath = contentPath.replace('a'.repeat(40), 'b'.repeat(40));
        frame.isConnected = true;
        document.body.appendChild(frame);
        return new Promise(resolve => Object.defineProperty(frame, 'src', { set: resolve }));
    });
    await import('../asset/js/playground-reader.js');
    const [embedded, detached, stale] = await Promise.all(frames);
    for (const src of [embedded, detached]) assert.match(src, /^data:text\/html;/);
    assert.equal(new URL(embedded).searchParams.has('exe-teacher'), false);
    assert.equal(new URL(detached).searchParams.get('exe-teacher'), '1');
    assert.equal(stale, 'data:text/plain;charset=utf-8,Load%20failed');
    assert.equal(errors.mock.callCount(), 1);
    assert.equal(calls.filter(([target]) => target === url).length, 2);
    assert.ok(calls.every(([, mode]) => mode === 'same-origin'));
});
