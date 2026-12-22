'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'exelearning-viewer.js');

function addViewer(env) {
    const viewer = env.document.createElement('div');
    viewer.className = 'exelearning-viewer';
    viewer.setAttribute('data-media-id', '1');
    viewer.innerHTML = '<button class="exelearning-fullscreen-btn"><span>Fullscreen</span></button>'
        + '<div class="exelearning-player">'
        + '<iframe class="exelearning-iframe" sandbox="allow-scripts"></iframe></div>';
    env.document.body.appendChild(viewer);
    return { player: viewer.querySelector('.exelearning-player'), button: viewer.querySelector('button') };
}

function setup(options = {}) {
    const env = createEnvironment({ readyState: options.readyState || 'complete' });
    const viewer = addViewer(env);
    env.loadScript(SCRIPT);
    return { env, ...viewer };
}

test('enters fullscreen with the unprefixed API when available', () => {
    const { env, player, button } = setup();
    const calls = [];
    player.requestFullscreen = () => calls.push('requestFullscreen');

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
        const { env, player, button } = setup();
        const calls = [];
        player[name] = () => calls.push(name);

        env.fire(button, 'click');

        assert.deepEqual(calls, [name], name + ' should be used');
    }
});

test('exits fullscreen with the unprefixed API when a fullscreen element exists', () => {
    const { env, player, button } = setup();
    const calls = [];
    env.document.fullscreenElement = player;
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
        const { env, player, button } = setup();
        const calls = [];
        env.document[elementField] = player;
        env.document[method] = () => calls.push(method);

        env.fire(button, 'click');

        assert.deepEqual(calls, [method], method + ' should be used');
    }
});

test('a newly inserted copy of the same media targets its own player, even after reinitialization', () => {
    const { env, player } = setup();
    env.loadScript(SCRIPT);
    const second = addViewer(env);
    const calls = [];
    player.requestFullscreen = () => calls.push('first');
    second.player.requestFullscreen = () => calls.push('second');

    env.fire(second.button.querySelector('span'), 'click');

    assert.deepEqual(calls, ['second']);
});

test('a button with no local player cannot open another viewer', () => {
    const { env, player, button } = setup();
    player.remove();
    const second = addViewer(env);
    second.player.requestFullscreen = () => assert.fail('wrong player');
    env.fire(button, 'click');
});

test('the fullscreen indicator follows only the active player and its descendants', () => {
    const { env, player, button } = setup();
    const second = addViewer(env);

    env.document.fullscreenElement = player;
    env.fire(env.document, 'fullscreenchange');
    assert.equal(button.classList.contains('is-fullscreen'), true);
    assert.equal(second.button.classList.contains('is-fullscreen'), false);

    env.document.fullscreenElement = second.player.querySelector('iframe');
    env.fire(env.document, 'fullscreenchange');
    assert.equal(button.classList.contains('is-fullscreen'), false);
    assert.equal(second.button.classList.contains('is-fullscreen'), true);

    env.document.fullscreenElement = null;
    env.fire(env.document, 'fullscreenchange');
    assert.equal(button.classList.contains('is-fullscreen'), false);
    assert.equal(second.button.classList.contains('is-fullscreen'), false);
});

test('prefixed fullscreenchange events also update the buttons', () => {
    const { env, player, button } = setup();
    env.document.webkitFullscreenElement = player;

    env.fire(env.document, 'webkitfullscreenchange');

    assert.equal(button.classList.contains('is-fullscreen'), true);
});

test('when the document is still loading, work starts after DOMContentLoaded', () => {
    const { env, player, button } = setup({ readyState: 'loading' });
    const calls = [];
    player.requestFullscreen = () => calls.push('requestFullscreen');

    env.fire(button, 'click');
    assert.deepEqual(calls, [], 'must not bind before DOMContentLoaded');

    env.fire(env.document, 'DOMContentLoaded');
    env.fire(button, 'click');
    assert.deepEqual(calls, ['requestFullscreen']);
});

test('offers only the available original from the same viewer and leaves Playground to the reader', () => {
    const env = createEnvironment();
    const first = addViewer(env);
    const second = addViewer(env);
    let button;
    env.window.exeExternalMediaHost = { observe(selector, download) { button = download; } };
    env.loadScript(SCRIPT);
    const toolbar = env.document.createElement('div');
    toolbar.className = 'exelearning-download';
    toolbar.setAttribute('data-elp-url', '/original.elpx');
    toolbar.innerHTML = '<a data-format="elpx">Download</a>';
    second.player.closest('.exelearning-viewer').appendChild(toolbar);
    assert.equal(button(first.player.querySelector('iframe')), null);
    const frame = second.player.querySelector('iframe');
    assert.equal(button(frame), toolbar.querySelector('a'));
    toolbar.setAttribute('data-busy', '1');
    assert.equal(button(frame), null);
    toolbar.removeAttribute('data-busy');
    frame.setAttribute('data-exe-playground', '1');
    assert.equal(button(frame), null);
    frame.removeAttribute('data-exe-playground');
    toolbar.querySelector('a').className = 'exelearning-download__item--disabled';
    assert.equal(button(frame), null);
});

test('observe is called once with a selector limited to sandboxed package frames', () => {
    const env = createEnvironment();
    env.document.body.innerHTML = '<div class="exelearning-player">'
            + '<iframe id="course" class="exelearning-iframe" sandbox="allow-scripts"></iframe>'
            + '<iframe class="exelearning-iframe"></iframe><iframe sandbox="allow-scripts"></iframe>'
            + '</div><iframe class="exelearning-iframe" sandbox="allow-scripts"></iframe>';
    const mounted = [];
    env.window.exeExternalMediaHost = {
        observe(selector) {
            mounted.push(...env.document.querySelectorAll(selector).map((frame) => frame.id));
        },
    };
    env.loadScript(SCRIPT);
    env.loadScript(SCRIPT);
    assert.deepEqual(mounted, ['course']);
});
