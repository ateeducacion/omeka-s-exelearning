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
    const env = createEnvironment();
    const { document, window, timers } = env;
    Object.assign(window, {
        MutationObserver: env.sandbox.MutationObserver,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
    });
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
    let pending;
    let oversized = false;
    t.mock.method(globalThis, 'fetch', async (input, options) => {
        calls.push([String(input), options.mode]);
        if (input === base + '/api/exelearning/elp-data/3') {
            const reply = Response.json({ url, contentPath, filename: 'course.elpx' });
            if (pending) {
                const delay = pending;
                pending = null;
                delay.signal = options.signal;
                await delay.promise;
            }
            return reply;
        }
        if (input === url) return new Response(archive, oversized ? { headers: { 'Content-Length': 300 * 1024 * 1024 } } : {});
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
        const ready = Promise.withResolvers();
        frame.sources = [];
        Object.defineProperty(frame, 'src', { set(value) {
            frame.sources.push(value);
            ready.resolve(value);
        } });
        return ready.promise;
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

    const [frame, other] = document.querySelectorAll('iframe[data-exe-playground]');
    const reload = frame._listeners['exelearning-reload'][0].listener;
    // Two superseded reads of the same revision finish after the newest one.
    const older = pending = Promise.withResolvers();
    const first = reload();
    const failed = pending = Promise.withResolvers();
    const second = reload();
    await reload();
    older.resolve();
    failed.reject(new Error('Late response'));
    await Promise.all([first, second]);
    assert.equal(frame.sources.length, 2);
    assert.equal(other.sources.length, 1);
    assert.equal(errors.mock.callCount(), 1);
    assert.equal(older.signal.aborted, true);
    assert.equal(failed.signal.aborted, true);

    oversized = true;
    await reload();
    assert.equal(frame.sources.at(-1), 'data:text/plain;charset=utf-8,Load%20failed');
    assert.equal(errors.mock.calls.at(-1).arguments[1].code, 'PACKAGE_TOO_LARGE');

    const removed = pending = Promise.withResolvers();
    const last = reload();
    frame.remove();
    frame.isConnected = false;
    env.flushMutations();
    removed.reject(new Error('Removed'));
    await last;
    assert.equal(removed.signal.aborted, true);
    assert.equal(frame.sources.length, 3);
    assert.equal(errors.mock.callCount(), 2);
    assert.equal(timers.pending(), 1);
    other.remove();
    other.isConnected = false;
    env.flushMutations();
    assert.equal(timers.pending(), 0);
    assert.equal(window._listeners.message.length, 0);
});
