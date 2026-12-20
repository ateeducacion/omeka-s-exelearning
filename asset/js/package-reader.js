/*! eXeLearning browser reader, AGPL-3.0. Includes fflate.
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
function e(e,t){return t||=e.slice(0),Object.freeze(Object.defineProperties(e,{raw:{value:Object.freeze(t)}}))}var t,n=/* @__PURE__ */ new WeakMap;function r(e){n.get(e)?.()}function i(i,o,s,{page:c,images:l,url:u,teacher:d}={}){r(i);let f=i.getAttribute(`sandbox`);if(!s||!f||f.split(/\s+/).some(e=>!`allow-scripts allow-forms allow-downloads allow-presentation`.split(` `).includes(e)))throw Error(`Author content requires an opaque sandbox`);i.setAttribute(`referrerpolicy`,`no-referrer`),i.setAttribute(`allow`,`camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; fullscreen`),i.removeAttribute(`srcdoc`);let p=i.ownerDocument.defaultView,m=crypto.getRandomValues(/* @__PURE__ */ new Uint32Array(4)).join(`-`),h=()=>{p.removeEventListener(`message`,g),n.delete(i)},g=e=>{if(!e.source||e.source!==i.contentWindow||e.origin!==`null`||e.data!==m||e.ports?.length!==1)return;h();let[t]=e.ports,r=Array.from(s.values()),u=r.map(e=>e.blob??null);try{t.postMessage({html:o,blobs:u,page:c,images:l,render:a})}catch(e){throw t.close(),e}if(!u.includes(null))return t.close();n.set(i,()=>{n.delete(i),t.onmessage=null,t.close()}),t.onmessage=({data:e,ports:t})=>{if(t.length===1&&Number.isInteger(e?.index))try{let n=r[e.index]?.child?.(e.page);if(!n)return;let i=l?.map(([e,t])=>[e,n.blobs.push(u[t])-1]);t[0].postMessage({...n,images:i,render:a})}finally{t[0].close()}}};n.set(i,h),p.addEventListener(`message`,g);let _=new URLSearchParams;d&&_.set(`exe-teacher`,`1`);for(let e of[`q`,`nav`,`exe-presentation`])u?.searchParams.has(e)&&_.set(e,u.searchParams.get(e));i.src=`data:text/html;charset=utf-8,`+encodeURIComponent(String.raw(t||=e([`<!doctype html><body hidden><script>
    (() => {
        if (window.origin !== 'null' || parent === window) return;
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = ({ data }) => {
            port1.onmessage = null;
            if (!data.blobs.includes(null)) port1.close();
            const script = document.createElement('script');
            script.payload = { ...data, channel: port1 };
            script.textContent = data.render;
            document.body.appendChild(script);
        };
        const params = new URLSearchParams(location.search);
        const index = Number(params.get('frame'));
        const page = params.get('page') ?? undefined;
        parent.postMessage(params.has('frame') ? { index, page } : '`,`', '*', [port2]);
    })();
    <\/script>`]),m)).replaceAll(`'`,`%27`)+`?`+_+(u?.hash??``)}var a=String.raw`(() => {
    const { html, blobs, images, page, channel } = document.currentScript.payload;
    document.open();
    const urls = [];
    const url = i => urls[i] ??= blobs[i] instanceof Blob
        ? URL.createObjectURL(blobs[i]) : location.href.split('?')[0] + '?frame=' + i;
    // Each nested document must mint URLs in its own opaque origin.
    if (blobs.includes(null)) {
        addEventListener('message', event => {
            const i = event.data?.index;
            if (event.origin !== 'null' || !Number.isInteger(i) || blobs[i] !== null || event.ports.length !== 1) return;
            const child = [...document.querySelectorAll('iframe')].find(f => f.contentWindow === event.source);
            if (child && child.src === urls[i]) channel.postMessage(event.data, event.ports);
        });
    }
    function relative(value) {
        if (typeof value !== 'string' || /^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(value)) return;
        try {
            const ref = new URL(value, 'https://preview.invalid/' + page);
            if (ref.origin === 'https://preview.invalid') return { path: decodeURIComponent(ref.pathname.slice(1)), hash: ref.hash };
        } catch {}
    }
    if (new URLSearchParams(location.search).has('frame')) {
        addEventListener('click', event => {
            const ref = relative(event.target.closest('a')?.getAttribute('href'));
            if (event.defaultPrevented || !ref || !/\.x?html?$/i.test(ref.path)) return;
            const next = new URL(location.href);
            next.searchParams.set('page', ref.path);
            next.hash = ref.hash;
            event.preventDefault();
            location.assign(next);
        });
    }
    // Game and author scripts also build image names at run time.
    if (images?.length) {
        const paths = new Map(images);
        const resolve = value => {
            const ref = relative(value);
            return ref && paths.has(ref.path) ? url(paths.get(ref.path)) + ref.hash : value;
        };
        const proto = HTMLImageElement.prototype;
        const src = Object.getOwnPropertyDescriptor(proto, 'src');
        Object.defineProperty(proto, 'src', { ...src, set(value) { src.set.call(this, resolve(value)); } });
        const set = proto.setAttribute;
        proto.setAttribute = function(key, value) {
            return set.call(this, key, /^src$/i.test(key) ? resolve(value) : value);
        };
    }
    document.write(html.replace(/exe-preview-asset:(\d+)/g, (original, i) => Object.hasOwn(blobs, i) ? url(i) : original));
    document.close();
    addEventListener('pagehide', () => { channel.close(); urls.forEach(u => URL.revokeObjectURL(u)); }, { once: true });
})();`;function o(e){return String(e).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&#39;`)}var s={png:`image/png`,jpg:`image/jpeg`,jpeg:`image/jpeg`,gif:`image/gif`,svg:`image/svg+xml`,webp:`image/webp`,avif:`image/avif`,ico:`image/x-icon`,bmp:`image/bmp`,woff:`font/woff`,woff2:`font/woff2`,ttf:`font/ttf`,otf:`font/otf`,eot:`application/vnd.ms-fontobject`,css:`text/css`,json:`application/json`,js:`text/javascript`,mjs:`text/javascript`,html:`text/html`,htm:`text/html`,glb:`model/gltf-binary`,stl:`model/stl`,mp3:`audio/mpeg`,mp4:`video/mp4`,m4v:`video/mp4`,m4a:`audio/mp4`,webm:`video/webm`,ogg:`audio/ogg`,oga:`audio/ogg`,ogv:`video/ogg`,wav:`audio/wav`,vtt:`text/vtt`};function c(e){return/\.x?html?$/i.test(e)}function l(e){return e==null?null:typeof e==`string`?e:new TextDecoder().decode(e)}function u(e,t,n=`index.html`){if(!(typeof t!=`string`||/^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(t)))try{let r=new URL(t,`https://preview.invalid/`+n);if(r.origin!==`https://preview.invalid`)return;let i=decodeURIComponent(r.pathname.slice(1));if(i&&Object.hasOwn(e,i))return{path:i,url:r,content:e[i]}}catch{}}function d(e){let t=/* @__PURE__ */ new Map,n=[];for(let r of Object.keys(e))/^(?:content\/resources|theme)\//.test(r)&&h(r).startsWith(`image/`)&&(m(e[r],r,t),n.push([r,t.get(e[r]).index]));return{assets:t,images:n}}function f(e,t,n,r=`index.html`,i=`/`,a=!1){let s=e=>u(t,e,r)?.content;return a||(e=e.replace(/(<iframe\b[^>]*?\ssrc=["'])([^"']+)(["'])/gi,(e,a,o,s)=>{let d=u(t,o,r)?.path;if(!d||!c(d))return e;if(!n.has(d)){let e=d.slice(0,d.lastIndexOf(`/`)+1);n.set(d,{index:n.size,child:(n=d)=>{if(typeof n!=`string`||!n.startsWith(e)||!c(n)||!Object.hasOwn(t,n))return;let r=/* @__PURE__ */ new Map;return{html:f(l(t[n]),t,r,n,i,!0),page:n,blobs:Array.from(r.values(),e=>e.blob)}}})}return a+`exe-preview-asset:`+n.get(d).index+s})),e=e.replace(/(\s(?:href|src|data|data-model-src|data-magnifysrc)=["']|&quot;)((?:\.\.?\/)*content\/resources\/[^"'&<>]+)/gi,(e,t,r)=>{if(t!==`&quot;`){let n=h(r),i=!/^\shref/i.test(t);if(!/^(image|audio|video)\//.test(n)&&!(i&&/^(text\/html|model\/)/.test(n)))return e}let i=s(r);return i?t+m(i,r,n):e}),e=e.replace(/(data-idevice-path="((?:\.\.?\/)*idevices\/[\w-]+\/)"[^>]*?data-idevice-template=")([\w.-]+\.html)"/gi,(e,t,n,r)=>{let i=l(s(n+r));return i?t+o(i)+`"`:e}),e=e.replace(/data-idevice-path="(?:\.\.?\/)*idevices\/([\w-]+)\/"/gi,(e,t)=>`data-idevice-path="`+i+`files/perm/idevices/base/`+t+`/export/"`),e=e.replace(/<style\b[^>]*>[\s\S]*?<\/style>|\sstyle\s*=\s*(["']).*?\1/gis,(e,i)=>p(e,r,t,n,i===`"`?`'`:`"`)),e=e.replace(/<link\s+(?=[^>]*rel=["']stylesheet["'])(?=[^>]*href=["']([^"']+)["'])[^>]*\/?>/gi,(e,i)=>{let a=u(t,i,r),o=l(a?.content);if(o){let e=p(o,a.path,t,n).replace(/<\/style/gi,`<\\/style`);return`<style>/* ${i.replace(/\*\//g,`* /`)} */\n${e}</style>`}return e}),e=e.replace(/<script\s+[^>]*src=["']([^"']+)["'][^>]*>[^<]*<\/script>/gi,(e,t)=>{if(/^(?:\.\.?\/)*libs\/exe_math\/tex-mml-svg\.js$/i.test(t))return`<script src="`+i+`app/common/exe_math/tex-mml-svg.js"><\/script>`;if(t.endsWith(`libs/exe_elpx_download/exe_elpx_download.js`))return`<script>window.downloadElpx = () => parent.postMessage({type:'exe-download-elpx'},'*');<\/script>`;let r=l(s(t));if(r){/^(?:\.\.?\/)*libs\/common\.js$/i.test(t)&&(r=`window.MATHJAX_BASE_PATH=`+JSON.stringify(i+`app/common/exe_math`)+`;
`+r);let a=/\stype=["']module["']/i.test(e);if(a){let e=t.slice(0,t.lastIndexOf(`/`)+1);r=r.replace(/(\b(?:from|import)\s*(?:\(\s*)?["'])\.\/([\w.-]+\.m?js)(["'])/g,(t,r,i,a)=>{let o=s(e+i);return o?r+m(o,i,n)+a:t})}let o=r.replace(/<\/script/gi,`<\\/script`),c=t.replace(/\*\//g,`* /`);return`<script${a?` type="module"`:``}>/* ${c} */\n${o}<\/script>`}return e}),e=e.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,e=>e.replace(/(\b(?:fetch|import)\s*\(\s*)(["'])([^"'\s]+)\2(?=\s*[,)])/g,(e,t,r,i)=>{let a=s(i);return a?t+r+m(a,i,n)+r:e})),e.replace(/<(?:img|video|audio|source|track)\b[^>]*>/gi,e=>e.replace(/(\s(?:src|poster)=["'])([^"']+)(["'])/gi,(e,t,r,i)=>{let a=s(r);return a instanceof ArrayBuffer||a instanceof Uint8Array||a instanceof Blob?`${t}${m(a,r,n)}${i}`:e}))}function p(e,t,n,r,i=`"`){return e.replace(/url\(\s*(["']?)([^"')]+?)\1\s*\)/gi,(e,a,o)=>{let s=u(n,o,t);return s?.content?`url(${i}${m(s.content,s.path,r)}${i})`:e})}function m(e,t,n){if(!n.has(e)){let r=h(t),i=e instanceof Blob?e:new Blob([e],{type:r});r.startsWith(`image/`)&&i.type!==r&&(i=i.slice(0,i.size,r)),n.set(e,{index:n.size,blob:i})}return`exe-preview-asset:`+n.get(e).index}function h(e){let t=e.split(/[?#]/)[0].split(`.`).pop().toLowerCase();return Object.hasOwn(s,t)?s[t]:`application/octet-stream`}function g(e,t,n,r){let i=(e,i,a,s)=>{let c=u(t,s,n);if(!c?.content)return e;let l=c.path.split(`/`).pop();return`<p class="exe-preview-pdf-link"><a href="${o(s)}">${o(r)}: ${o(l)}</a></p>`};return e=e.replace(/<object([^>]*?)data=(["'])([^"']*\.pdf(?:[?#][^"']*)?)\2([^>]*)>[\s\S]*?<\/object>/gi,i),e=e.replace(/<embed([^>]*?)src=(["'])([^"']*\.pdf(?:[?#][^"']*)?)\2([^>]*?)\/?>/gi,i),e=e.replace(/<iframe([^>]*?)src=(["'])([^"']*\.pdf(?:[?#][^"']*)?)\2([^>]*)>[\s\S]*?<\/iframe>/gi,i)}var _=`libs/exe-external-media-child.min.js`;function v(e,t,n=e=>e){let r={[_]:t};for(let[t,i]of Object.entries(e)){if(t===`libs/exe-external-media-child.min.js`)continue;if(!c(t)){r[t]=i;continue}let e=`<script src="${`../`.repeat(t.split(`/`).length-1)}${_}"><\/script>`,a=n(l(i));r[t]=/^idevices\/[\w-]+\/[\w.-]+\.html$/i.test(t)||a.includes(e)?a:a.replace(/<head(?:\s[^>]*)?>|$/i,t=>t?t+e:e)}return r}var y=`// Runs inside the opaque document. The parent resolves only package entries
// and handles external links on a user gesture.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  const href = link?.getAttribute('href');
  if (
    event.defaultPrevented ||
    !href ||
    /^(#|blob:|data:|javascript:)/i.test(href)
  )
    return;
  event.preventDefault();
  parent.postMessage({ type: 'drive-link', href }, '*');
});
`,b=Uint8Array,x=Uint16Array,S=Int32Array,C=new b([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),ee=new b([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),te=new b([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),w=function(e,t){for(var n=new x(31),r=0;r<31;++r)n[r]=t+=1<<e[r-1];for(var i=new S(n[30]),r=1;r<30;++r)for(var a=n[r];a<n[r+1];++a)i[a]=a-n[r]<<5|r;return{b:n,r:i}},T=w(C,2),ne=T.b,E=T.r;ne[28]=258,E[258]=28;var D=w(ee,0),re=D.b;D.r;for(var O=new x(32768),k=0;k<32768;++k){var A=(k&43690)>>1|(k&21845)<<1;A=(A&52428)>>2|(A&13107)<<2,A=(A&61680)>>4|(A&3855)<<4,O[k]=((A&65280)>>8|(A&255)<<8)>>1}for(var j=(function(e,t,n){for(var r=e.length,i=0,a=new x(t);i<r;++i)e[i]&&++a[e[i]-1];var o=new x(t);for(i=1;i<t;++i)o[i]=o[i-1]+a[i-1]<<1;var s;if(n){s=new x(1<<t);var c=15-t;for(i=0;i<r;++i)if(e[i])for(var l=i<<4|e[i],u=t-e[i],d=o[e[i]-1]++<<u,f=d|(1<<u)-1;d<=f;++d)s[O[d]>>c]=l}else for(s=new x(r),i=0;i<r;++i)e[i]&&(s[i]=O[o[e[i]-1]++]>>15-e[i]);return s}),M=new b(288),k=0;k<144;++k)M[k]=8;for(var k=144;k<256;++k)M[k]=9;for(var k=256;k<280;++k)M[k]=7;for(var k=280;k<288;++k)M[k]=8;for(var N=new b(32),k=0;k<32;++k)N[k]=5;var ie=/*#__PURE__*/ j(M,9,1),ae=/*#__PURE__*/ j(N,5,1),P=function(e){for(var t=e[0],n=1;n<e.length;++n)e[n]>t&&(t=e[n]);return t},F=function(e,t,n){var r=t/8|0;return(e[r]|e[r+1]<<8)>>(t&7)&n},I=function(e,t){var n=t/8|0;return(e[n]|e[n+1]<<8|e[n+2]<<16)>>(t&7)},oe=function(e){return(e+7)/8|0},L=function(e,t,n){return(t==null||t<0)&&(t=0),(n==null||n>e.length)&&(n=e.length),new b(e.subarray(t,n))},R=[`unexpected EOF`,`invalid block type`,`invalid length/literal`,`invalid distance`,`stream finished`,`no stream handler`,,`no callback`,`invalid UTF-8 data`,`invalid extra field`,`date not in range 1980-2099`,`filename too long`,`stream finishing`,`invalid zip data`,`comment too long`],z=function(e,t,n){var r=Error(t||R[e]);if(r.code=e,Error.captureStackTrace&&Error.captureStackTrace(r,z),!n)throw r;return r},B=function(e,t,n,r){var i=e.length,a=r?r.length:0,o=i*8,s=!n,c=t.i,l=s||c!=2,u=t.f||0,d=t.p||0,f=t.b||0,p=t.l,m=t.d,h=t.m,g=t.n;if(!i||u&&!p)return s?new b(0):n.subarray(0,t.b||0);s&&(n=new b(i*3));var _=function(e){var t=n.length;if(e>t){var r=new b(Math.max(t*2,e));r.set(n),n=r}};do{if(!p){u=F(e,d,1);var v=F(e,d+1,3);if(d+=3,!v){var y=oe(d)+4,x=e[y-4]|e[y-3]<<8,S=y+x;if(S>i){c&&z(0);break}l&&_(f+x),n.set(e.subarray(y,Math.min(S,y+n.length-f)),f),t.b=f+=x,t.p=d=S*8,t.f=u;continue}if(v==1)p=ie,m=ae,h=9,g=5;else if(v==2){var w=F(e,d,31)+257,T=F(e,d+10,15)+4,E=w+F(e,d+5,31)+1;d+=14;for(var D=new b(E),O=new b(19),k=0;k<T;++k)O[te[k]]=F(e,d+k*3,7);d+=T*3;for(var A=P(O),M=(1<<A)-1,N=j(O,A,1),k=0;k<E;){var R=N[F(e,d,M)];d+=R&15;var y=R>>4;if(y<16)D[k++]=y;else{var B=0,V=0;for(y==16?(V=3+F(e,d,3),d+=2,B=D[k-1]):y==17?(V=3+F(e,d,7),d+=3):y==18&&(V=11+F(e,d,127),d+=7);V--;)D[k++]=B}}var H=D.subarray(0,w),U=D.subarray(w);h=P(H),g=P(U),p=j(H,h,1),m=j(U,g,1)}else z(1);if(d>o){c&&z(0);break}}l&&_(f+131072);for(var W=(1<<h)-1,se=(1<<g)-1,G=d;;G=d){var B=p[I(e,d)&W],K=B>>4;if(d+=B&15,d>o){c&&z(0);break}if(B||z(2),K<256)n[f++]=K;else if(K==256){G=d,p=null;break}else{var q=K-254;if(K>264){var k=K-257,J=C[k];q=F(e,d,(1<<J)-1)+ne[k],d+=J}var Y=m[I(e,d)&se],X=Y>>4;Y||z(3),d+=Y&15;var U=re[X];if(X>3){var J=ee[X];U+=I(e,d)&(1<<J)-1,d+=J}if(d>o){c&&z(0);break}l&&_(f+131072);var Z=f+q;if(f<U){var Q=a-U,ce=Math.min(U,Z);for(Q+f<0&&z(3);f<ce;++f)n[f]=r[Q+f]}for(;f<Z;++f)n[f]=n[f-U]}}t.l=p,t.p=G,t.b=f,t.f=u,p&&(u=1,t.m=h,t.d=m,t.n=g)}while(!u&&(l||f<n.length));return f!=n.length&&s?L(n,0,f):n.subarray(0,f)},V=/*#__PURE__*/ new b(0),H=function(e,t){return e[t]|e[t+1]<<8},U=function(e,t){return(e[t]|e[t+1]<<8|e[t+2]<<16|e[t+3]<<24)>>>0},W=function(e,t){return U(e,t)+U(e,t+4)*4294967296};function se(e,t){return B(e,{i:2},t&&t.out,t&&t.dictionary)}var G=typeof TextDecoder<`u`&&/*#__PURE__*/ new TextDecoder;try{G.decode(V,{stream:!0})}catch{}var K=function(e){for(var t=``,n=0;;){var r=e[n++],i=(r>127)+(r>223)+(r>239);if(n+i>e.length)return{s:t,r:L(e,n-1)};i?i==3?(r=((r&15)<<18|(e[n++]&63)<<12|(e[n++]&63)<<6|e[n++]&63)-65536,t+=String.fromCharCode(55296|r>>10,56320|r&1023)):i&1?t+=String.fromCharCode((r&31)<<6|e[n++]&63):t+=String.fromCharCode((r&15)<<12|(e[n++]&63)<<6|e[n++]&63):t+=String.fromCharCode(r)}};function q(e,t){if(t){for(var n=``,r=0;r<e.length;r+=16384)n+=String.fromCharCode.apply(null,e.subarray(r,r+16384));return n}if(G)return G.decode(e);var i=K(e),a=i.s,n=i.r;return n.length&&z(8),a}var J=function(e,t){return t+30+H(e,t+26)+H(e,t+28)},Y=function(e,t,n){return t?q(e):n?n(e):q(e,!0)},X=function(e){return new Date((e>>25)+1980,(e>>21&15)-1,e>>16&31,e>>11&31,e>>5&63,(e&31)<<1)},Z=function(e,t,n){var r=H(e,t+28),i=H(e,t+30),a=Y(e.subarray(t+46,t+46+r),H(e,t+8)&2048,n),o=t+46+r,s=Q(e,o,i,U(e,t+20),U(e,t+24),U(e,t+42)),c=s[0],l=s[1],u=s[2];return[H(e,t+10),X(U(e,t+12)),c,l,a,o+i+H(e,t+32),U(e,t+38),u]},Q=function(e,t,n,r,i,a){var o=r==0xffffffff,s=i==0xffffffff,c=a==0xffffffff,l=t+n;if(o+s+c){for(;t+4<l;t+=4+H(e,t+2))if(H(e,t)==1)return[o?W(e,t+4+8*s):r,s?W(e,t+4):i,c?W(e,t+4+8*(s+o)):a,1]}return[r,i,a,0]};function ce(e,t){for(var n=Object.create(null),r=e.length,i=r-22;U(e,i)!=0x6054b50;--i)(i<0||r-i>65558)&&z(13);var a=H(e,i+8),o=U(e,i+16);if(U(e,i-20)==0x7064b50){var s=W(e,i-12);U(e,s)==0x6064b50&&(a=U(e,s+32),o=W(e,s+48))}if(!a)return n;for(var c=t&&t.filter,l=t&&t.filenameDecoder,u=0;u<a;++u){var d=Z(e,o,l),f=d[0],p=d[1],m=d[2],h=d[3],g=d[4],_=d[5],v=d[6],y=J(e,d[7]);o=_,(o>r||y+m>r||f==8&&h>m*1032)&&z(13),(!c||c({name:g,compression:f,mtime:p,attrs:v,size:m,originalSize:h}))&&(f?f==8?n[g]=se(e.subarray(y,y+m),{out:new b(h)}):z(14,`unknown compression type `+f):n[g]=L(e,y,y+m))}return n}function le(e){if(e.length===0||e.includes(`\0`))return null;let t=e.replace(/\\/g,`/`).replace(/^\/+/,``).split(`/`),n=[];for(let e of t)if(e!==``&&e!==`.`){if(e===`..`){if(n.length===0)return null;n.pop()}else n.push(e)}return n.length===0?null:n.join(`/`)}var ue={maxEntries:5e3,maxUncompressedBytes:524288e3,maxCompressedBytes:262144e3},$=class extends Error{code;key;params;constructor(e,t,n,r){super(e,r),this.code=e,this.key=t,this.params=n,this.name=`ZipReadError`}},de=67324752;function fe(e){return e.byteLength<4?!1:new DataView(e).getUint32(0,!0)===de}async function pe(e,t=ue){if(e.byteLength>t.maxCompressedBytes)throw new $(`PACKAGE_TOO_LARGE`,`error.packageTooLarge`,{size:e.byteLength,max:t.maxCompressedBytes});if(!fe(e))throw new $(`NOT_A_ZIP`,`error.notZip`);let n=new Uint8Array(e);await new Promise(e=>setTimeout(e,0));function r(e){if(e>t.maxUncompressedBytes)throw new $(`PACKAGE_TOO_LARGE`,`error.decompressedTooLarge`,{size:e,max:t.maxUncompressedBytes})}let i,a=/* @__PURE__ */ new Map,o=0;try{i=ce(n,{filter({name:e,originalSize:n}){if(e.endsWith(`/`))return!1;if(a.size>=t.maxEntries)throw new $(`TOO_MANY_ENTRIES`,`error.tooManyEntries`,{max:t.maxEntries});let i=le(e);if(!i||i===`__proto__`||a.has(i))throw new $(`UNSAFE_ENTRY`,`error.unsafeEntry`,{name:e});return a.set(i,e),o+=n,r(o),!0}})}catch(e){throw e instanceof $?e:new $(`CORRUPT`,`error.zipDecode`,void 0,{cause:e})}let s=/* @__PURE__ */ new Map,c=0;for(let[e,t]of a){let n=i[t];c+=n.byteLength,r(c),s.set(e,n)}return{entries:s,totalUncompressedBytes:c}}function me(e,t){if(/\.pdf$/i.test(t)){let t=URL.createObjectURL(new Blob([e],{type:`application/pdf`}));window.open(t,`_blank`,`noopener,noreferrer`),setTimeout(()=>URL.revokeObjectURL(t),6e4);return}let n=document.createElement(`a`);n.href=URL.createObjectURL(new Blob([e],{type:`application/octet-stream`})),n.download=t,n.click(),setTimeout(()=>URL.revokeObjectURL(n.href),6e4)}function he(e,t,{child:n,root:a,teacher:o=!1}){let s=window.exeExternalMediaHost,p=v(Object.fromEntries(t.entries),n,s.deferProviderFrames),m=d(p),h=t.indexEntry;function _(t,n){let r=new Map(m.assets),s=g(f(l(p[t]),p,r,t,a),p,t,`PDF`);h=t,i(e,`${s}<script>${y}<\/script>`,r,{page:h,images:m.images,teacher:o,url:n})}function b(n){if(n.source!==e.contentWindow||n.origin!==`null`)return;let{type:r,href:i}=n.data??{};if(r===`exe-download-elpx`&&navigator.userActivation.isActive){me(t.bytes,t.filename);return}if(r!==`drive-link`||typeof i!=`string`)return;let a=u(p,i,h);a&&c(a.path)?_(a.path,a.url):navigator.userActivation.isActive&&(a&&t.entries.has(a.path)?me(a.content,a.path.split(`/`).pop()||`download`):/^(https?:\/\/|\/\/|mailto:|tel:)/i.test(i)&&window.open(i,`_blank`,`noopener,noreferrer`))}function x(){window.removeEventListener(`message`,b),r(e)}window.addEventListener(`message`,b);try{return _(h),x}catch(e){throw x(),e}}export{pe as readPackage,he as renderPackage};