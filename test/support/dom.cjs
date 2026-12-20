'use strict';

/**
 * Minimal browser double for the handwritten eXeLearning JavaScript.
 *
 * Only the pieces the production scripts actually touch are implemented:
 *
 *   - Element tree with attributes, classList, dataset, style, textContent,
 *     innerHTML (a tiny tag parser), closest(), matches(), querySelector(All)
 *     for tag / #id / .class / [attr] / [attr="v"] / [attr*="v"] / :attr:not().
 *   - Document with documentElement/head/body, getElementById, createElement,
 *     readyState, fullscreen fields and event dispatch.
 *   - Window double with location, parent, postMessage recorder and events.
 *   - Deterministic fake timers with tick(ms).
 *   - A MutationObserver double whose callbacks are run by flushMutations().
 *
 * It is deliberately not a general DOM implementation: unsupported selectors
 * throw instead of silently matching nothing.
 */

const vm = require('node:vm');
const fs = require('node:fs');

const VOID_ELEMENTS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const BUBBLING_EVENTS = new Set(['click', 'keydown', 'keyup', 'input', 'change']);

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

class EventTargetDouble {
    constructor() {
        this._listeners = Object.create(null);
    }

    addEventListener(type, listener, options) {
        if (!listener) return;
        const capture = typeof options === 'boolean' ? options : !!(options && options.capture);
        const list = this._listeners[type] || (this._listeners[type] = []);
        if (!list.some((entry) => entry.listener === listener && entry.capture === capture)) {
            list.push({ listener, capture });
        }
    }

    removeEventListener(type, listener, options) {
        const capture = typeof options === 'boolean' ? options : !!(options && options.capture);
        const list = this._listeners[type];
        if (!list) return;
        const index = list.findIndex((entry) => entry.listener === listener && entry.capture === capture);
        if (index !== -1) list.splice(index, 1);
    }

    dispatchEvent(event) {
        prepareEvent(event);
        const path = eventPath(this);
        event.target = event.target || this;

        const invoke = (node, phase) => {
            if (!node || !node._listeners) return;
            const list = node._listeners[event.type];
            if (!list) return;
            event.currentTarget = node;
            for (const entry of list.slice()) {
                if (phase !== 'target' && entry.capture !== (phase === 'capture')) continue;
                if (event._stopImmediate) break;
                entry.listener.call(node, event);
            }
        };

        for (let i = path.length - 1; i >= 1 && !event._propagationStopped; i--) {
            invoke(path[i], 'capture');
        }
        if (!event._propagationStopped) invoke(path[0], 'target');
        if (event.bubbles !== false && !event._propagationStopped) {
            for (let i = 1; i < path.length && !event._propagationStopped; i++) {
                invoke(path[i], 'bubble');
            }
        }
        event.currentTarget = null;
        return !event.defaultPrevented;
    }
}

function prepareEvent(event) {
    if (!event || typeof event.type !== 'string') {
        throw new TypeError('dispatchEvent requires an event with a type');
    }
    if (event.defaultPrevented === undefined) event.defaultPrevented = false;
    if (event.bubbles === undefined) event.bubbles = BUBBLING_EVENTS.has(event.type);
    if (typeof event.preventDefault !== 'function') {
        event.preventDefault = function () { this.defaultPrevented = true; };
    }
    if (typeof event.stopPropagation !== 'function') {
        event.stopPropagation = function () { this._propagationStopped = true; };
    }
    if (typeof event.stopImmediatePropagation !== 'function') {
        event.stopImmediatePropagation = function () {
            this._propagationStopped = true;
            this._stopImmediate = true;
        };
    }
}

function eventPath(target) {
    const path = [];
    let node = target;
    while (node) {
        path.push(node);
        node = node.parentNode || null;
    }
    const last = path[path.length - 1];
    if (last && last.nodeType === 9 && last.defaultView) path.push(last.defaultView);
    return path;
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

function parseSelector(selector) {
    return String(selector)
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map(parseComplexSelector);
}

function parseComplexSelector(text) {
    const parts = [];
    let current = '';
    let brackets = 0;
    let parens = 0;
    let quote = null;
    for (const ch of text) {
        if (quote) {
            current += ch;
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
            continue;
        }
        if (ch === '[') brackets++;
        else if (ch === ']') brackets--;
        else if (ch === '(') parens++;
        else if (ch === ')') parens--;
        if (/\s/.test(ch) && brackets === 0 && parens === 0) {
            if (current) parts.push(parseCompoundSelector(current));
            current = '';
        } else {
            current += ch;
        }
    }
    if (current) parts.push(parseCompoundSelector(current));
    if (!parts.length) throw new Error('Empty selector: ' + text);
    return parts;
}

function parseCompoundSelector(text) {
    const tests = [];
    let rest = text;
    while (rest.length) {
        let match;
        if ((match = /^([a-zA-Z][\w-]*|\*)/.exec(rest))) {
            const tag = match[1].toLowerCase();
            if (tag !== '*') tests.push((el) => el.tagName.toLowerCase() === tag);
        } else if ((match = /^#([\w-]+)/.exec(rest))) {
            const id = match[1];
            tests.push((el) => el.id === id);
        } else if ((match = /^\.([\w-]+)/.exec(rest))) {
            const cls = match[1];
            tests.push((el) => el.classList.contains(cls));
        } else if ((match = /^\[([\w:-]+)(?:(\*?=)(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\]/.exec(rest))) {
            const name = match[1].toLowerCase();
            const op = match[2];
            const value = match[3] !== undefined ? match[3]
                : match[4] !== undefined ? match[4]
                    : match[5] !== undefined ? match[5] : '';
            if (!op) tests.push((el) => el.hasAttribute(name));
            else if (op === '=') tests.push((el) => el.getAttribute(name) === value);
            else tests.push((el) => (el.getAttribute(name) || '').includes(value));
        } else if ((match = /^:not\(([^)]*)\)/.exec(rest))) {
            const inner = parseCompoundSelector(match[1]);
            tests.push((el) => !inner.tests.every((test) => test(el)));
        } else {
            throw new Error('Unsupported selector: ' + text);
        }
        rest = rest.slice(match[0].length);
    }
    return { tests };
}

function matchesCompound(element, compound) {
    return element.nodeType === 1 && compound.tests.every((test) => test(element));
}

function matchesComplex(element, parts) {
    if (!matchesCompound(element, parts[parts.length - 1])) return false;
    let index = parts.length - 2;
    let node = element.parentNode;
    while (index >= 0 && node) {
        if (matchesCompound(node, parts[index])) index--;
        node = node.parentNode;
    }
    return index < 0;
}

function matchesSelector(element, selector) {
    return parseSelector(selector).some((parts) => matchesComplex(element, parts));
}

function descendants(root) {
    const out = [];
    const walk = (node) => {
        for (const child of node.childNodes || []) {
            if (child.nodeType === 1) {
                out.push(child);
                walk(child);
            }
        }
    };
    walk(root);
    return out;
}

function queryAll(root, selector) {
    const groups = parseSelector(selector);
    return descendants(root).filter((el) => groups.some((parts) => matchesComplex(el, parts)));
}

function queryOne(root, selector) {
    return queryAll(root, selector)[0] || null;
}

// ---------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------

class TextNode {
    constructor(text, ownerDocument) {
        this.nodeType = 3;
        this.nodeName = '#text';
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.data = String(text);
    }

    get textContent() {
        return this.data;
    }

    set textContent(value) {
        this.data = String(value);
    }
}

class ClassList {
    constructor(element) {
        this._element = element;
    }

    _tokens() {
        return (this._element.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    }

    _write(tokens) {
        this._element.setAttribute('class', tokens.join(' '));
    }

    contains(token) {
        return this._tokens().includes(token);
    }

    add(...tokens) {
        const current = this._tokens();
        for (const token of tokens) if (token && !current.includes(token)) current.push(token);
        this._write(current);
    }

    remove(...tokens) {
        this._write(this._tokens().filter((token) => !tokens.includes(token)));
    }

    toggle(token, force) {
        const has = this.contains(token);
        const shouldHave = force === undefined ? !has : !!force;
        if (shouldHave && !has) this.add(token);
        else if (!shouldHave && has) this.remove(token);
        return shouldHave;
    }
}

const datasetCache = new WeakMap();

function toKebab(name) {
    return name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
}

function datasetFor(element) {
    if (datasetCache.has(element)) return datasetCache.get(element);
    const proxy = new Proxy({}, {
        get(_, prop) {
            if (typeof prop !== 'string') return undefined;
            return element.getAttribute('data-' + toKebab(prop)) ?? undefined;
        },
        set(_, prop, value) {
            element.setAttribute('data-' + toKebab(prop), String(value));
            return true;
        },
        deleteProperty(_, prop) {
            element.removeAttribute('data-' + toKebab(prop));
            return true;
        },
        has(_, prop) {
            return typeof prop === 'string' && element.hasAttribute('data-' + toKebab(prop));
        },
    });
    datasetCache.set(element, proxy);
    return proxy;
}

class Element extends EventTargetDouble {
    constructor(tagName, ownerDocument) {
        super();
        this.nodeType = 1;
        this.tagName = String(tagName).toUpperCase();
        this.nodeName = this.tagName;
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.childNodes = [];
        this._attrs = new Map();
        this._classList = null;
        this.style = {};
    }

    get children() {
        return this.childNodes.filter((node) => node.nodeType === 1);
    }

    get parentElement() {
        return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }

    get firstChild() {
        return this.childNodes[0] || null;
    }

    get id() {
        return this.getAttribute('id') || '';
    }

    set id(value) {
        this.setAttribute('id', value);
    }

    get className() {
        return this.getAttribute('class') || '';
    }

    set className(value) {
        this.setAttribute('class', value);
    }

    get classList() {
        return this._classList || (this._classList = new ClassList(this));
    }

    get dataset() {
        return datasetFor(this);
    }

    get textContent() {
        return this.childNodes.map((node) => node.textContent).join('');
    }

    set textContent(value) {
        for (const child of this.childNodes) child.parentNode = null;
        this.childNodes = [];
        if (value !== '' && value !== null && value !== undefined) {
            this.appendChild(new TextNode(value, this.ownerDocument));
        }
    }

    get innerHTML() {
        return this.childNodes.map((node) => node.nodeType === 3 ? node.data : node.outerHTML).join('');
    }

    set innerHTML(value) {
        for (const child of this.childNodes) child.parentNode = null;
        this.childNodes = [];
        parseHtmlInto(String(value), this, this.ownerDocument);
    }

    get outerHTML() {
        const attrs = [...this._attrs.entries()]
            .map(([name, value]) => ` ${name}="${value}"`).join('');
        return `<${this.tagName.toLowerCase()}${attrs}>${this.innerHTML}</${this.tagName.toLowerCase()}>`;
    }

    getAttribute(name) {
        const key = String(name).toLowerCase();
        return this._attrs.has(key) ? this._attrs.get(key) : null;
    }

    setAttribute(name, value) {
        this._attrs.set(String(name).toLowerCase(), String(value));
    }

    hasAttribute(name) {
        return this._attrs.has(String(name).toLowerCase());
    }

    removeAttribute(name) {
        this._attrs.delete(String(name).toLowerCase());
    }

    appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.childNodes.push(child);
        queueMutation(this.ownerDocument, this, [child], []);
        return child;
    }

    append(...nodes) {
        for (const node of nodes) {
            this.appendChild(typeof node === 'string'
                ? new TextNode(node, this.ownerDocument)
                : node);
        }
    }

    removeChild(child) {
        const index = this.childNodes.indexOf(child);
        if (index === -1) return child;
        this.childNodes.splice(index, 1);
        child.parentNode = null;
        queueMutation(this.ownerDocument, this, [], [child]);
        return child;
    }

    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }

    closest(selector) {
        const groups = parseSelector(selector);
        let node = this;
        while (node && node.nodeType === 1) {
            if (groups.some((parts) => matchesComplex(node, parts))) return node;
            node = node.parentNode;
        }
        return null;
    }

    matches(selector) {
        return matchesSelector(this, selector);
    }

    querySelector(selector) {
        return queryOne(this, selector);
    }

    querySelectorAll(selector) {
        return queryAll(this, selector);
    }

    focus() {
        this.ownerDocument.activeElement = this;
    }

    click() {
        if (this.ownerDocument && this.ownerDocument._clicks) this.ownerDocument._clicks.push(this);
        this.dispatchEvent({ type: 'click', bubbles: true });
    }

    get src() { return this.getAttribute('src') || ''; }
    set src(value) { this.setAttribute('src', value); }
    get href() { return this.getAttribute('href') || ''; }
    set href(value) { this.setAttribute('href', value); }
    get alt() { return this.getAttribute('alt') || ''; }
    set alt(value) { this.setAttribute('alt', value); }
    get title() { return this.getAttribute('title') || ''; }
    set title(value) { this.setAttribute('title', value); }
    get hidden() { return this.hasAttribute('hidden'); }
    set hidden(value) {
        if (value) this.setAttribute('hidden', '');
        else this.removeAttribute('hidden');
    }
    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) {
        if (value) this.setAttribute('disabled', '');
        else this.removeAttribute('disabled');
    }
}

class Document extends EventTargetDouble {
    constructor(defaultView, options = {}) {
        super();
        this.nodeType = 9;
        this.nodeName = '#document';
        this.ownerDocument = null;
        this.defaultView = defaultView;
        this.readyState = options.readyState || 'complete';
        this._clicks = [];
        this._observers = [];

        this.documentElement = this.createElement('html');
        this.head = this.createElement('head');
        this.body = this.createElement('body');
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
        this.childNodes = [this.documentElement];
        this.documentElement.parentNode = this;

        this.fullscreenElement = null;
        this.webkitFullscreenElement = null;
        this.mozFullScreenElement = null;
        this.msFullscreenElement = null;
    }

    createElement(tagName) {
        const element = new Element(tagName, this);
        if (element.tagName === 'IFRAME' && this.defaultView) {
            element.contentWindow = new WindowDouble({
                location: this.defaultView.location,
                parent: this.defaultView,
                document: this,
            });
        }
        return element;
    }

    createTextNode(text) {
        return new TextNode(text, this);
    }

    getElementById(id) {
        return descendants(this).find((el) => el.id === id) || null;
    }

    querySelector(selector) {
        return queryOne(this, selector);
    }

    querySelectorAll(selector) {
        return queryAll(this, selector);
    }
}

function parseHtmlInto(html, target, document) {
    const stack = [target];
    let index = 0;
    const appendText = (text) => {
        if (text) stack[stack.length - 1].appendChild(new TextNode(text, document));
    };
    while (index < html.length) {
        const lt = html.indexOf('<', index);
        if (lt === -1) {
            appendText(html.slice(index));
            break;
        }
        if (lt > index) appendText(html.slice(index, lt));
        const gt = findTagEnd(html, lt);
        if (gt === -1) {
            appendText(html.slice(lt));
            break;
        }
        const raw = html.slice(lt + 1, gt).trim();
        index = gt + 1;
        if (!raw || raw.startsWith('!')) continue;
        if (raw.startsWith('/')) {
            const name = raw.slice(1).trim().toLowerCase();
            for (let i = stack.length - 1; i > 0; i--) {
                if (stack[i].tagName.toLowerCase() === name) {
                    stack.length = i;
                    break;
                }
            }
            continue;
        }
        const selfClosing = raw.endsWith('/');
        const body = selfClosing ? raw.slice(0, -1).trim() : raw;
        const match = /^([a-zA-Z][\w-]*)([\s\S]*)$/.exec(body);
        if (!match) continue;
        const element = document.createElement(match[1]);
        parseAttributes(match[2], element);
        stack[stack.length - 1].appendChild(element);
        if (!selfClosing && !VOID_ELEMENTS.has(element.tagName.toLowerCase())) {
            stack.push(element);
        }
    }
}

function findTagEnd(html, start) {
    let quote = null;
    for (let i = start + 1; i < html.length; i++) {
        const ch = html[i];
        if (quote) {
            if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
        } else if (ch === '>') {
            return i;
        }
    }
    return -1;
}

function parseAttributes(source, element) {
    const re = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let match;
    while ((match = re.exec(source))) {
        const value = match[2] !== undefined ? match[2]
            : match[3] !== undefined ? match[3]
                : match[4] !== undefined ? match[4] : '';
        element.setAttribute(match[1], value);
    }
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

class WindowDouble extends EventTargetDouble {
    constructor(options = {}) {
        super();
        this.location = options.location || {
            origin: 'https://omeka.test',
            pathname: '/admin/item/1',
            href: 'https://omeka.test/admin/item/1',
        };
        this.document = options.document || null;
        this.parent = options.parent || this;
        this.postedMessages = [];
    }

    postMessage(message, targetOrigin) {
        this.postedMessages.push({ message, targetOrigin });
    }
}

// ---------------------------------------------------------------------------
// MutationObserver
// ---------------------------------------------------------------------------

function createMutationObserverClass(environment) {
    return class MutationObserver {
        constructor(callback) {
            this.callback = callback;
            this.observations = [];
            this.records = [];
            environment.observers.push(this);
        }

        observe(target, options) {
            this.observations.push({ target, options: options || {} });
        }

        disconnect() {
            this.observations = [];
            this.records = [];
            const index = environment.observers.indexOf(this);
            if (index !== -1) environment.observers.splice(index, 1);
        }

        takeRecords() {
            const records = this.records;
            this.records = [];
            return records;
        }

        flush() {
            if (!this.records.length) return;
            const records = this.records;
            this.records = [];
            this.callback(records, this);
        }
    };
}

function queueMutation(document, target, addedNodes, removedNodes) {
    if (!document || !document._observers || !document._observers.length) return;
    const ancestors = [];
    let node = target;
    while (node) {
        ancestors.push(node);
        node = node.parentNode || null;
    }
    for (const observer of document._observers) {
        for (const observation of observer.observations) {
            if (!ancestors.includes(observation.target)) continue;
            // MutationObserver defaults childList to false and only reports
            // descendants of the observed node when subtree is enabled.
            if (!observation.options.childList) continue;
            if (observation.target !== target && !observation.options.subtree) continue;
            observer.records.push({
                type: 'childList',
                target,
                addedNodes,
                removedNodes,
            });
        }
    }
}

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------

function createTimers() {
    let now = 0;
    let nextId = 1;
    const timers = new Map();

    function schedule(callback, delay, args, interval) {
        const id = nextId++;
        timers.set(id, {
            id,
            callback,
            args,
            delay: Math.max(0, Number(delay) || 0),
            at: now + Math.max(0, Number(delay) || 0),
            interval,
        });
        return id;
    }

    function setTimeout(callback, delay, ...args) {
        return schedule(callback, delay, args, false);
    }

    function setInterval(callback, delay, ...args) {
        return schedule(callback, delay, args, true);
    }

    function clearTimeout(id) {
        timers.delete(id);
    }

    function tick(ms) {
        const end = now + Math.max(0, Number(ms) || 0);
        let guard = 0;
        for (;;) {
            let next = null;
            for (const timer of timers.values()) {
                if (timer.at > end) continue;
                if (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id)) {
                    next = timer;
                }
            }
            if (!next) break;
            now = Math.max(now, next.at);
            if (next.interval) next.at = now + next.delay;
            else timers.delete(next.id);
            next.callback(...next.args);
            if (++guard > 100000) throw new Error('timer tick did not settle');
        }
        now = end;
    }

    return {
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval: clearTimeout,
        tick,
        now: () => now,
        pending: () => timers.size,
    };
}

function createFakeDate(timers) {
    const RealDate = Date;
    function FakeDate(...args) {
        if (args.length) return new RealDate(...args);
        return new RealDate(timers.now());
    }
    FakeDate.now = () => timers.now();
    FakeDate.parse = RealDate.parse;
    FakeDate.UTC = RealDate.UTC;
    FakeDate.prototype = RealDate.prototype;
    return FakeDate;
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

function createConsole(logs) {
    const record = (level) => (...args) => {
        logs[level].push(args.map((arg) => {
            if (arg instanceof Error) return arg.message;
            if (typeof arg === 'string') return arg;
            try { return JSON.stringify(arg); } catch (e) { return String(arg); }
        }).join(' '));
    };
    return { log: record('log'), warn: record('warn'), error: record('error'), info: record('info') };
}

function createEnvironment(options = {}) {
    const timers = createTimers();
    const parent = options.parentWindow || null;
    const window = new WindowDouble({
        location: options.location || undefined,
        parent: parent || undefined,
    });
    if (!parent) window.parent = window;

    const document = new Document(window, { readyState: options.readyState || 'complete' });
    window.document = document;

    const logs = { log: [], warn: [], error: [], info: [] };
    const environment = {
        window,
        document,
        timers,
        consoleLogs: logs,
        observers: [],
        createdObjectUrls: [],
        revokedObjectUrls: [],
    };

    const sandbox = {
        window,
        document,
        console: createConsole(logs),
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        Date: createFakeDate(timers),
        Blob,
        File,
        URL: {
            createObjectURL(blob) {
                const url = 'blob:test/' + (environment.createdObjectUrls.length + 1);
                environment.createdObjectUrls.push({ url, blob });
                return url;
            },
            revokeObjectURL(url) {
                environment.revokedObjectUrls.push(url);
            },
        },
        fetch: () => Promise.reject(new Error('fetch not configured')),
        // Scripts run inside a VM context. StrykerJS activates a mutant through
        // __STRYKER_ACTIVE_MUTANT__, which the instrumented code reads from
        // globalThis.process.env; without it every mutant would silently run as
        // the original code and survive. Expose only the environment.
        process: { env: process.env },
    };
    sandbox.parent = window.parent;
    sandbox.location = window.location;
    sandbox.MutationObserver = createMutationObserverClass(environment);

    environment.sandbox = sandbox;
    environment.context = vm.createContext(sandbox);
    environment.console = sandbox.console;

    environment.setGlobal = (name, value) => {
        sandbox[name] = value;
    };
    environment.setFetch = (fn) => {
        window.fetch = fn;
        sandbox.fetch = fn;
    };
    environment.fire = (target, type, props = {}) => {
        const event = Object.assign({ type }, props);
        target.dispatchEvent(event);
        return event;
    };
    environment.flushMutations = () => {
        for (const observer of environment.observers.slice()) observer.flush();
    };
    environment.runCode = (code, filename = 'inline.js') => {
        return vm.runInContext(code, environment.context, { filename });
    };
    environment.loadScript = (file) => {
        const code = fs.readFileSync(file, 'utf8');
        return environment.runCode(code, file);
    };

    document._observers = environment.observers;
    return environment;
}

module.exports = {
    createEnvironment,
    createTimers,
    createWindowDouble: (options) => new WindowDouble(options),
    Element,
    Document,
    WindowDouble,
};
