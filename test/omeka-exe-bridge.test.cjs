'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment, createWindowDouble } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'omeka-exe-bridge.js');
const PARENT_ORIGIN = 'https://omeka.test';
const EDITOR_ORIGIN = 'https://editor.test';
const flush = () => new Promise((resolve) => setImmediate(resolve));

function spy(implementation) {
    const calls = [];
    const fn = (...args) => {
        calls.push(args);
        return implementation ? implementation(...args) : undefined;
    };
    fn.calls = calls;
    return fn;
}

function makeYjs() {
    return { documentManager: {}, resourceFetcher: {}, assetManager: {}, assetCache: {} };
}

function defaultConfig(overrides = {}) {
    return Object.assign({
        elpUrl: '/files/lesson.elpx',
        saveEndpoint: '/exelearning/save?media_id=5',
        csrfToken: 'csrf-123',
        mediaId: 5,
        i18n: {},
    }, overrides);
}

async function boot(options = {}) {
    const parent = createWindowDouble({ location: { origin: PARENT_ORIGIN, pathname: '/admin/media/1' } });
    const env = createEnvironment({
        parentWindow: parent,
        location: { origin: EDITOR_ORIGIN, pathname: '/exelearning/export', href: EDITOR_ORIGIN + '/exelearning/export' },
        readyState: options.readyState || 'complete',
    });
    env.window.__OMEKA_EXE_CONFIG__ = options.config || defaultConfig();
    if (options.embedding !== null) {
        env.window.__EXE_EMBEDDING_CONFIG__ = options.embedding || { trustedOrigins: [PARENT_ORIGIN] };
    }
    env.window.eXeLearning = options.eXeLearning
        || { ready: Promise.resolve(), app: options.app || { project: {} } };
    env.window.eXeLearning.app.project.embeddedProjectLoaded = options.imported ?? true;
    if (options.sharedExporters) env.window.SharedExporters = options.sharedExporters;
    if (options.yjsModules) env.window.YjsModules = options.yjsModules;
    if (options.html) env.document.body.innerHTML = options.html;
    env.loadScript(SCRIPT);
    await flush();
    return { env, parent, messages: parent.postedMessages, config: env.window.__OMEKA_EXE_CONFIG__ };
}

function fireMessage(env, parent, data, options = {}) {
    env.fire(env.window, 'message', {
        source: options.source || parent,
        origin: options.origin || PARENT_ORIGIN,
        data,
    });
}

function types(messages) {
    return messages.map((entry) => entry.message.type);
}

test('inbound messages are accepted only from window.parent at a trusted origin', async () => {
    const { env, parent, messages } = await boot();
    messages.length = 0;

    fireMessage(env, parent, { type: 'exelearning-request-save' });
    await flush();
    assert.equal(messages[0].message.type, 'exelearning-save-start');

    messages.length = 0;
    fireMessage(env, parent, { type: 'exelearning-request-save' }, { origin: 'https://evil.test' });
    await flush();
    assert.equal(messages.length, 0, 'untrusted origin must be ignored');

    messages.length = 0;
    fireMessage(env, parent, { type: 'exelearning-request-save' }, {
        source: createWindowDouble({ location: { origin: PARENT_ORIGIN, pathname: '/' } }),
    });
    await flush();
    assert.equal(messages.length, 0, 'foreign window must be ignored');
});

test('every outbound message targets the trusted origin, never *', async () => {
    const { env, parent, messages } = await boot();
    assert.equal(messages.length, 0);
    fireMessage(env, parent, { type: 'exelearning-request-save' });
    await flush();
    assert.ok(messages.length > 0);
    for (const entry of messages) {
        assert.notEqual(entry.targetOrigin, '*');
        assert.equal(entry.targetOrigin, PARENT_ORIGIN);
    }
});

test('accepts any configured trusted origin but targets the first one', async () => {
    const { env, parent, messages } = await boot({
        embedding: { trustedOrigins: ['https://first.test', 'https://second.test'] },
    });

    fireMessage(env, parent, { type: 'exelearning-request-save' }, { origin: 'https://second.test' });
    await flush();

    assert.equal(messages[0].message.type, 'exelearning-save-start');
    assert.equal(messages[0].targetOrigin, 'https://first.test');
});

test('falls back to its own origin when no embedding config exists', async () => {
    const { env, parent, messages } = await boot({ embedding: null });
    fireMessage(env, parent, { type: 'exelearning-request-save' }, { origin: EDITOR_ORIGIN });
    await flush();

    assert.equal(messages[0].targetOrigin, EDITOR_ORIGIN);
});

test('Ctrl+S saves and prevents the browser default', async () => {
    const { env, messages } = await boot();
    messages.length = 0;

    const event = env.fire(env.document, 'keydown', { key: 's', ctrlKey: true });
    await flush();

    assert.equal(event.defaultPrevented, true);
    assert.equal(messages[0].message.type, 'exelearning-save-start');
});

test('Cmd+S saves but a bare s does not', async () => {
    const { env, messages } = await boot();
    messages.length = 0;

    const bare = env.fire(env.document, 'keydown', { key: 's' });
    await flush();
    assert.equal(bare.defaultPrevented, false);
    assert.equal(messages.length, 0);

    const meta = env.fire(env.document, 'keydown', { key: 's', metaKey: true });
    await flush();
    assert.equal(meta.defaultPrevented, true);
    assert.equal(messages[0].message.type, 'exelearning-save-start');
});

test('a top-level bridge posts no protocol messages to itself', async () => {
    const env = createEnvironment({
        location: { origin: EDITOR_ORIGIN, pathname: '/exelearning/export' },
    });
    env.window.__OMEKA_EXE_CONFIG__ = defaultConfig();
    env.window.eXeLearning = { ready: Promise.resolve(), app: { project: {} } };
    env.loadScript(SCRIPT);
    await flush();

    assert.equal(env.window.parent, env.window);
    assert.equal(env.window.postedMessages.length, 0);
});

test('a missing configuration stops the bridge and reports it', () => {
    const env = createEnvironment({ location: { origin: EDITOR_ORIGIN, pathname: '/' } });
    env.loadScript(SCRIPT);

    assert.equal(env.window.omekaExeBridge, undefined);
    assert.ok(env.consoleLogs.error.some((line) => line.includes('Configuration not found')));
});

test('the bridge cannot export or save an attachment before eXe confirms its import', async () => {
    const quickExport = spy();
    const { env, parent, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport },
        imported: false,
    });
    fireMessage(env, parent, { type: 'exelearning-request-save' });
    env.fire(env.document, 'keydown', { key: 's', ctrlKey: true });
    await env.window.omekaExeBridge.save();
    await flush();
    assert.equal(quickExport.calls.length, 0);
    assert.deepEqual(messages, []);
});

test('export-only frames do not install save handlers or announce a fake document', async () => {
    const { env, parent, messages } = await boot({ config: defaultConfig({ exportOnly: true }) });
    fireMessage(env, parent, { type: 'exelearning-request-save' });
    assert.equal(env.window.omekaExeBridge, undefined);
    assert.deepEqual(messages, []);
});

test('an empty export never starts an upload', async () => {
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport: async () => ({ success: true, data: new Uint8Array() }) },
    });
    const upload = spy();
    env.setFetch(upload);
    await env.window.omekaExeBridge.save();
    assert.equal(upload.calls.length, 0);
    assert.deepEqual(types(messages), ['exelearning-save-start', 'exelearning-save-error']);
});

test('a second save waits for the current upload and a failed response allows a retry', async () => {
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport: async () => ({ success: true, data: new Uint8Array([5]) }) },
    });
    const upload = spy(async () => ({ ok: false, json: async () => ({ success: true }) }));
    env.setFetch(upload);
    await Promise.all([env.window.omekaExeBridge.save(), env.window.omekaExeBridge.save()]);
    assert.equal(upload.calls.length, 1);
    assert.deepEqual(types(messages), ['exelearning-save-start', 'exelearning-save-error']);
    await env.window.omekaExeBridge.save();
    assert.equal(upload.calls.length, 2);
});

test('a successful save uploads the package and announces completion', async () => {
    const yjs = makeYjs();
    const quickExport = spy(async () => ({ success: true, data: new Uint8Array([9, 9]) }));
    const fetchCalls = [];
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: yjs } },
        sharedExporters: { quickExport },
    });
    env.setFetch((url, options) => {
        fetchCalls.push({ url, options });
        return Promise.resolve({
            ok: true, json: () => Promise.resolve({ success: true, contentPath: '/files/ext/new/index.html' }),
        });
    });
    messages.length = 0;

    await env.window.omekaExeBridge.save();

    assert.deepEqual(types(messages), ['exelearning-save-start', 'exelearning-save-complete']);
    assert.equal(messages[1].message.mediaId, 5);
    assert.equal(messages[1].message.contentPath, '/files/ext/new/index.html');
    assert.equal(messages[0].targetOrigin, PARENT_ORIGIN);

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, '/exelearning/save?media_id=5');
    assert.equal(fetchCalls[0].options.method, 'POST');
    assert.equal(fetchCalls[0].options.credentials, 'same-origin');
    assert.equal(fetchCalls[0].options.headers['Content-Type'], 'application/octet-stream');
    assert.equal(fetchCalls[0].options.headers['X-CSRF-Token'], 'csrf-123');

    assert.equal(quickExport.calls[0][0], 'elpx');
    assert.equal(quickExport.calls[0][1], yjs.documentManager);
    assert.equal(quickExport.calls[0][2], null);
    assert.equal(quickExport.calls[0][3], yjs.resourceFetcher);
    assert.equal(quickExport.calls[0][5], yjs.assetManager);

    const notification = env.document.getElementById('omeka-exe-notification');
    assert.ok(notification.classList.contains('omeka-exe-notification--success'));
    assert.equal(notification.textContent, 'Saved successfully!');

    env.timers.tick(3000);
    assert.ok(notification.classList.contains('omeka-exe-notification--fade'));
    env.timers.tick(300);
    assert.equal(env.document.getElementById('omeka-exe-notification'), null);
});

test('the CSRF header is omitted when no token is configured', async () => {
    const fetchCalls = [];
    const { env } = await boot({
        config: defaultConfig({ csrfToken: '' }),
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport: async () => ({ success: true, data: new Uint8Array([1]) }) },
    });
    env.setFetch((url, options) => {
        fetchCalls.push({ url, options });
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, contentPath: '/x' }) });
    });

    await env.window.omekaExeBridge.save();

    assert.equal(fetchCalls[0].options.headers['X-CSRF-Token'], undefined);
});

test('a server-side save failure is announced as an error', async () => {
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport: async () => ({ success: true, data: new Uint8Array([1]) }) },
    });
    env.setFetch(() => Promise.resolve({
        json: () => Promise.resolve({ success: false, message: 'disk full' }),
    }));
    messages.length = 0;

    await env.window.omekaExeBridge.save();

    assert.deepEqual(types(messages), ['exelearning-save-start', 'exelearning-save-error']);
    assert.equal(messages[1].message.message, 'disk full');
    const notification = env.document.getElementById('omeka-exe-notification');
    assert.ok(notification.classList.contains('omeka-exe-notification--error'));
    assert.equal(notification.textContent, 'Error: disk full');
});

test('an export failure during save is announced as an error', async () => {
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: { quickExport: async () => ({ success: false }) },
    });
    messages.length = 0;

    await env.window.omekaExeBridge.save();

    assert.equal(messages[1].message.type, 'exelearning-save-error');
    assert.equal(messages[1].message.message, 'Export failed');
});

test('save without a project bridge reports an error', async () => {
    const { env, messages } = await boot();
    messages.length = 0;

    await env.window.omekaExeBridge.save();

    assert.equal(messages[0].message.type, 'exelearning-save-start');
    assert.equal(messages[1].message.message, 'Project bridge not available');
});

test('save falls back to SharedExporters.createExporter', async () => {
    const yjs = makeYjs();
    const exportSpy = spy(async () => ({ success: true, data: new Uint8Array([2]) }));
    const createExporter = spy(() => ({ export: exportSpy }));
    const { env } = await boot({
        app: { project: { _yjsBridge: yjs } },
        sharedExporters: { createExporter },
    });
    env.setFetch(() => Promise.resolve({
        ok: true, json: () => Promise.resolve({ success: true, contentPath: '/x' }),
    }));

    await env.window.omekaExeBridge.save();

    assert.equal(createExporter.calls.length, 1);
    assert.equal(createExporter.calls[0][0], 'elpx');
    assert.equal(createExporter.calls[0][1], yjs.documentManager);
    assert.equal(exportSpy.calls.length, 1);
});

test('save reports when no exporter is available', async () => {
    const { env, messages } = await boot({
        app: { project: { _yjsBridge: makeYjs() } },
        sharedExporters: {},
    });
    messages.length = 0;

    await env.window.omekaExeBridge.save();

    assert.equal(messages[1].message.message, 'No exporter available');
});
