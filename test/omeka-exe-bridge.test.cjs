'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment, createWindowDouble } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'omeka-exe-bridge.js');
const origin = 'https://omeka.test';
const config = { saveEndpoint: '/api/exelearning/save/5', mediaId: 5, csrfToken: 'test-csrf' };

function boot(settings, parentWindow = createWindowDouble()) {
    const env = createEnvironment({ parentWindow, location: { origin } });
    env.window.__OMEKA_EXE_CONFIG__ = settings;
    env.loadScript(SCRIPT);
    return env;
}

test('the bootstrap supplies only the Omeka save settings to the same-origin parent', () => {
    const env = boot({ ...config, elpUrl: '/files/test.elpx', userName: 'Teacher' });
    const [post] = env.window.parent.postedMessages;
    assert.equal(post.targetOrigin, origin);
    assert.deepEqual({ ...post.message }, { type: 'omeka-save-config', ...config });
});

test('both shortcuts request the parent save without accessing editor internals', () => {
    const env = boot(config);
    let prevented = 0;
    for (const flags of [{ ctrlKey: true }, { metaKey: true }, {}, { ctrlKey: true, key: 'p' }]) {
        env.fire(env.document, 'keydown', { key: 'S', ...flags, preventDefault() { prevented++; } });
    }
    assert.equal(prevented, 2);
    assert.deepEqual(env.window.parent.postedMessages.slice(1).map(p => [p.targetOrigin, p.message.type]),
        [[origin, 'REQUEST_SAVE'], [origin, 'REQUEST_SAVE']]);
});

test('export-only, unconfigured and standalone frames cannot request writes', () => {
    for (const env of [boot(), boot({ ...config, csrfToken: '' }), boot({ ...config, saveEndpoint: '' }),
        boot({ ...config, exportOnly: true }), boot(config, null)]) {
        env.fire(env.document, 'keydown', { key: 's', ctrlKey: true });
        assert.equal(env.window.parent.postedMessages.length, 0);
    }
});
