'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'exelearning-viewer.js');

function setup(options = {}) {
    const env = createEnvironment({ readyState: options.readyState || 'complete' });
    const iframe = env.document.createElement('iframe');
    iframe.id = options.iframeId || 'exe-frame';
    env.document.body.appendChild(iframe);

    const button = env.document.createElement('button');
    button.className = 'exelearning-fullscreen-btn';
    button.setAttribute('data-target', iframe.id);
    env.document.body.appendChild(button);

    env.loadScript(SCRIPT);
    return { env, iframe, button };
}

test('enters fullscreen with the unprefixed API when available', () => {
    const { env, iframe, button } = setup();
    const calls = [];
    iframe.requestFullscreen = () => calls.push('requestFullscreen');

    env.fire(button, 'click');

    assert.deepEqual(calls, ['requestFullscreen']);
});

test('enters fullscreen with each vendor-prefixed API', () => {
    const variants = [
        ['webkitRequestFullscreen'],
        ['mozRequestFullScreen'],
        ['msRequestFullscreen'],
    ];
    for (const [name] of variants) {
        const { env, iframe, button } = setup();
        const calls = [];
        iframe[name] = () => calls.push(name);

        env.fire(button, 'click');

        assert.deepEqual(calls, [name], name + ' should be used');
    }
});

test('exits fullscreen with the unprefixed API when a fullscreen element exists', () => {
    const { env, iframe, button } = setup();
    const calls = [];
    env.document.fullscreenElement = iframe;
    env.document.exitFullscreen = () => calls.push('exitFullscreen');

    env.fire(button, 'click');

    assert.deepEqual(calls, ['exitFullscreen']);
});

test('exits fullscreen with each vendor-prefixed API', () => {
    const variants = [
        ['webkitFullscreenElement', 'webkitExitFullscreen'],
        ['mozFullScreenElement', 'mozCancelFullScreen'],
        ['msFullscreenElement', 'msExitFullscreen'],
    ];
    for (const [elementField, method] of variants) {
        const { env, iframe, button } = setup();
        const calls = [];
        env.document[elementField] = iframe;
        env.document[method] = () => calls.push(method);

        env.fire(button, 'click');

        assert.deepEqual(calls, [method], method + ' should be used');
    }
});

test('a button click targets the iframe named by its data-target', () => {
    const env = createEnvironment();
    const first = env.document.createElement('iframe');
    first.id = 'first';
    const second = env.document.createElement('iframe');
    second.id = 'second';
    env.document.body.appendChild(first);
    env.document.body.appendChild(second);

    const button = env.document.createElement('button');
    button.className = 'exelearning-fullscreen-btn';
    button.setAttribute('data-target', 'second');
    env.document.body.appendChild(button);

    const calls = [];
    first.requestFullscreen = () => calls.push('first');
    second.requestFullscreen = () => calls.push('second');

    env.loadScript(SCRIPT);
    env.fire(button, 'click');

    assert.deepEqual(calls, ['second']);
});

test('a button whose data-target does not exist does nothing', () => {
    const { env, button } = setup();
    button.setAttribute('data-target', 'missing');
    const calls = [];
    env.document.querySelectorAll('iframe').forEach((frame) => {
        frame.requestFullscreen = () => calls.push(frame.id);
    });

    env.fire(button, 'click');

    assert.deepEqual(calls, []);
});

test('fullscreenchange toggles is-fullscreen on every button', () => {
    const { env, iframe, button } = setup();
    const second = env.document.createElement('button');
    second.className = 'exelearning-fullscreen-btn';
    env.document.body.appendChild(second);

    env.document.fullscreenElement = iframe;
    env.fire(env.document, 'fullscreenchange');
    assert.equal(button.classList.contains('is-fullscreen'), true);
    assert.equal(second.classList.contains('is-fullscreen'), true);

    env.document.fullscreenElement = null;
    env.fire(env.document, 'fullscreenchange');
    assert.equal(button.classList.contains('is-fullscreen'), false);
    assert.equal(second.classList.contains('is-fullscreen'), false);
});

test('prefixed fullscreenchange events also update the buttons', () => {
    const { env, iframe, button } = setup();
    env.document.webkitFullscreenElement = iframe;

    env.fire(env.document, 'webkitfullscreenchange');

    assert.equal(button.classList.contains('is-fullscreen'), true);
});

test('when the document is still loading, work starts after DOMContentLoaded', () => {
    const { env, iframe, button } = setup({ readyState: 'loading' });
    const calls = [];
    iframe.requestFullscreen = () => calls.push('requestFullscreen');

    env.fire(button, 'click');
    assert.deepEqual(calls, [], 'must not bind before DOMContentLoaded');

    env.fire(env.document, 'DOMContentLoaded');
    env.fire(button, 'click');
    assert.deepEqual(calls, ['requestFullscreen']);
});

test('only sandboxed package frames get a strict inline host', () => {
    const env = createEnvironment();
    env.document.body.innerHTML = '<div class="exelearning-player">'
            + '<iframe id="course" class="exelearning-iframe" sandbox="allow-scripts"></iframe>'
            + '<iframe class="exelearning-iframe"></iframe><iframe sandbox="allow-scripts"></iframe>'
            + '</div><iframe class="exelearning-iframe" sandbox="allow-scripts"></iframe>';
    const mounted = [];
    env.window.exeExternalMediaHost = {
        attach(frame, options) {
            mounted.push([frame.id, options.inline, options.policy.strict]);
        },
    };
    env.loadScript(SCRIPT);
    assert.deepEqual(mounted, [['course', true, true]]);
});
