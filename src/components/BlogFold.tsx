'use client';

import type { Blog } from '@/data/blogs';
import Image from 'next/image';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

// Three posts lie flat in the middle (one on phones). The next one on either side folds away like a door and curls
// back towards the lens, smearing into streaks that split into a spectrum at the edge.

const HEADING_FONT = { fontFamily: "var(--font-geist-mono), 'Geist Mono', monospace", fontWeight: 600 };
const ARROW_BUTTON = 'inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-theme-divider text-theme-primary transition duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-theme-primary hover:bg-theme-card-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-theme-primary';

const FOLD = 1.0; // radians the neighbour turns away from the lens at its hinge
const CURL = -1.45; // ...and back towards it by its outer edge
const EYE = 0.85; // lens distance, in card widths: nearer = stronger perspective
const GAP = 0.05; // between cards, in card widths
const START = 1; // the first three posts open flat
const OVERHANG = 0.22; // extra strip past the outer edge for the smear to run into
const COLS = 72;
const SAMPLES = 22;
const STIFFNESS = 70;
const DAMPING = 15;

const VERT = `#version 300 es
in vec2 p;
uniform vec2 view, card;
uniform float d, flatTo, strip;
out vec2 q;
out float angle;
void main() {
    float side = d < 0. ? -1. : 1.;
    float far = abs(d);
    float f = smoothstep(0., 1., far - flatTo);
    q = vec2(mix(-.02, 1. + ${OVERHANG.toFixed(2)} * f + .02, p.x), mix(-.04, 1.04, p.y));
    // The strip is an arc: it starts at the hinge turned away by FOLD and ends turned back by CURL.
    float a = ${FOLD.toFixed(3)} * f + 1e-3;
    float b = ${CURL.toFixed(3)} * f;
    float R = mix(card.x, strip, f) / (a - b);
    angle = a - (a - b) * q.x;
    float hinge = far * card.x * ${(1 + GAP).toFixed(3)} - card.x * .5;
    float x = R * (sin(a) - sin(angle));
    float z = R * (cos(a) - cos(angle));
    float eye = card.x * ${EYE.toFixed(2)};
    float w = (eye - z) / eye;
    // Perspective is taken from the hinge, so a card far from the middle doesn't slide behind its neighbour.
    gl_Position = vec4(side * (hinge * w + x) * 2. / view.x, (.5 - q.y) * card.y * 2. / view.y, 0., w);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 q;
in float angle;
uniform sampler2D cover;
uniform vec2 card, crop, origin;
uniform float d, flatTo, px, fade;
out vec4 color;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rows(float y) { float i = floor(y), t = fract(y); return mix(hash(i), hash(i + 1.), t * t * (3. - 2. * t)); }
// Distance to the card's rounded outline, in pixels.
float outline(vec2 s) {
    const float r = 14.;
    vec2 e = abs(s - .5) * card - card * .5 + r;
    return length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r;
}
void main() {
    float f = smoothstep(0., 1., abs(d) - flatTo);
    float smear = f * smoothstep(.12, 1.05, q.x);
    // Every row smears by its own amount, which is what turns a blur into streaks.
    float streak = rows(q.y * 34.) * .5 + rows(q.y * 130. + 7.) * .3 + rows(q.y * 260. + 3.) * .2;
    float spread = smear * mix(.08, .50, streak);
    vec2 flip = vec2(d < 0. ? -1. : 1., 1.);
    int count = smear < .002 ? 1 : ${SAMPLES};
    // Each sample is stretched to meet the next one, so the smear stays free of grain.
    vec2 dx = dFdx(q) * crop * flip, dy = dFdy(q) * crop * flip;
    dx += vec2(spread / float(count) * crop.x, 0.) * sign(dx.x + 1e-9);
    float jitter = count == 1 ? .5 : .25 + .5 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
    vec3 sum = vec3(0.), weight = vec3(0.);
    for (int i = 0; i < count; i++) {
        float t = (float(i) + jitter) / float(count) - .5;
        // One end of the smear leans red, the other blue.
        vec3 w = 1. + smear * t * vec3(1.1, 0., -1.1);
        float x = q.x + (t - .28) * spread;
        vec2 uv = clamp(vec2(d < 0. ? 1. - x : x, q.y), .003, .997);
        sum += textureGrad(cover, uv * crop + origin, dx, dy).rgb * w;
        weight += w;
    }
    // The outline frays slightly with the streaks, and its colours part: red outermost, blue innermost.
    vec2 frayed = q + vec2(smear * smoothstep(.8, 1., q.x) * (streak - .5) * .045, 0.);
    float dist = outline(frayed);
    // Wide along the curled outer edge, a hairline along the top and bottom.
    float side = smoothstep(-.06, .02, (frayed.x - 1.) * card.x / card.y + min(frayed.y, 1. - frayed.y));
    float band = smear * mix(2.5, .058 * card.x, side);
    vec3 shape = smoothstep(.5, -.5, (dist - band * vec3(.35, 0., -.35)) / (px + band * 1.6));
    vec3 k = dist / (band + .01) - vec3(.5, .05, -.5);
    vec3 rainbow = exp(-k * k * 4.5) * vec3(1., .62, 1.);
    // Dark in the fold, catching light where it curls to face the lens.
    float light = mix(1., .34 + .82 * pow(max(cos(angle + .28), 0.), 1.4), f);
    color = vec4(sum / weight * light * shape + rainbow * mix(.18, .5, streak) * smear, dot(shape, vec3(1. / 3.))) * fade;
    // The glow never spills past the card's top and bottom.
    color *= clamp(.5 - (abs(q.y - .5) - .5) * card.y / px, 0., 1.);
}`;

const RATIO = 16 / 10;

const slotTransform = (d: number) => `translateX(${(d * (1 + GAP) * 100).toFixed(3)}%)`;

const wrap = (value: number, count: number) => ((value % count) + count) % count;

function createFold(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('Blog fold:', gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    const strip: number[] = [];
    for (let i = 0; i <= COLS; i++) strip.push(i / COLS, 0, i / COLS, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const at = Object.fromEntries(['view', 'card', 'd', 'flatTo', 'strip', 'crop', 'origin', 'px', 'fade'].map((name) => [name, gl.getUniformLocation(program, name)]));
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    const covers: { texture: WebGLTexture; ratio: number; focus: number }[] = [];
    const size = { width: 1, height: 1, cardWidth: 1, cardHeight: 1, flatTo: 1 };

    return {
        addCover(index: number, image: HTMLImageElement, focus: number) {
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
            covers[index] = { texture, ratio: image.naturalWidth / image.naturalHeight, focus };
        },
        resize(width: number, height: number, cardWidth: number, cardHeight: number, flatTo: number) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            Object.assign(size, { width, height, cardWidth, cardHeight, flatTo });
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            gl.viewport(0, 0, canvas.width, canvas.height);
            // Long enough for the curled edge to finish just inside the window, but never a sliver on phones.
            const arc = (Math.sin(FOLD) - Math.sin(CURL)) / (FOLD - CURL);
            const room = width / 2 - cardWidth * ((flatTo + 1) * (1 + GAP) - 0.5);
            gl.uniform2f(at.view, width, height);
            gl.uniform2f(at.card, cardWidth, cardHeight);
            gl.uniform1f(at.flatTo, flatTo);
            gl.uniform1f(at.strip, Math.max(room * 0.74 / arc, cardWidth * 0.3));
            gl.uniform1f(at.px, 1 / dpr);
        },
        draw(pos: number) {
            gl.clear(gl.COLOR_BUFFER_BIT);
            const first = Math.floor(pos) - 2;
            const slots = Array.from({ length: 6 }, (_, i) => first + i).sort((a, b) => Math.abs(b - pos) - Math.abs(a - pos));
            for (const slot of slots) {
                const d = slot - pos;
                const cover = covers[wrap(slot, covers.length)];
                const fade = 1 - Math.min(1, Math.max(0, (Math.abs(d) - size.flatTo - 1) / 0.7));
                if (!cover || fade <= 0) continue;
                const fit = size.cardWidth / size.cardHeight / cover.ratio;
                const cropX = Math.min(1, fit);
                const cropY = Math.min(1, 1 / fit);
                gl.bindTexture(gl.TEXTURE_2D, cover.texture);
                gl.uniform2f(at.crop, cropX, cropY);
                gl.uniform2f(at.origin, (1 - cropX) / 2, (1 - cropY) * cover.focus);
                gl.uniform1f(at.d, d);
                gl.uniform1f(at.fade, fade);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, (COLS + 1) * 2);
            }
        },
    };
}

function Arrow({ flip = false }: { flip?: boolean }) {
    return (
        <svg className={`h-[18px] w-[18px] ${flip ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M5 12h14m-6-6l6 6-6 6" />
        </svg>
    );
}

export default function BlogFold({ posts }: { posts: Blog[] }) {
    const stageRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // `target` counts on past either end, so the posts loop.
    const motion = useRef({ pos: START, speed: 0, target: START, wake: () => { } });
    const drag = useRef<{ x: number; y: number; from: number; lastX: number; velocity: number; moved: boolean } | null>(null);
    const justDragged = useRef(false);
    const [ready, setReady] = useState(false);

    const goTo = (target: number) => {
        motion.current.target = target;
        motion.current.wake();
    };
    const move = (by: number) => goTo(Math.round(motion.current.target) + by);

    useEffect(() => {
        const stage = stageRef.current;
        const list = listRef.current;
        const canvas = canvasRef.current;
        if (!stage || !list || !canvas) return;
        const m = motion.current;
        let fold: ReturnType<typeof createFold> = null;
        let frame = 0;
        let last = 0;
        let cancelled = false;
        let flatTo = 1;

        // The titles and links ride along under their covers, and are only there while the cover is flat.
        const place = () => {
            Array.from(list.children).forEach((item, i) => {
                if (!(item instanceof HTMLElement)) return;
                const d = i - m.pos - posts.length * Math.round((i - m.pos) / posts.length);
                const shown = 1 - Math.min(1, Math.max(0, (Math.abs(d) - flatTo) / 0.5));
                item.style.transform = slotTransform(d);
                item.style.opacity = String(shown);
                item.inert = shown < 0.5;
            });
        };

        const step = (now: number) => {
            frame = 0;
            const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
            last = now;
            if (drag.current?.moved || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                m.pos = m.target;
                m.speed = 0;
            } else {
                m.speed += ((m.target - m.pos) * STIFFNESS - m.speed * DAMPING) * dt;
                m.pos += m.speed * dt;
            }
            const settled = Math.abs(m.target - m.pos) < 0.0005 && Math.abs(m.speed) < 0.002;
            if (settled) m.pos = m.target;
            place();
            fold?.draw(m.pos);
            if (settled) last = 0;
            else frame = requestAnimationFrame(step);
        };
        m.wake = () => { if (!frame) frame = requestAnimationFrame(step); };

        const resize = new ResizeObserver(() => {
            flatTo = stage.clientWidth < 768 ? 0 : 1;
            place();
            const cardWidth = list.offsetWidth;
            fold?.resize(canvas.clientWidth, canvas.clientHeight, cardWidth, cardWidth / RATIO, flatTo);
            fold?.draw(m.pos);
        });

        resize.observe(stage);

        // Nothing is loaded or compiled until the section is about a screen away.
        const near = new IntersectionObserver(async ([entry]) => {
            if (!entry.isIntersecting) return;
            near.disconnect();
            try {
                const images = await Promise.all(posts.map(async ({ cover }) => {
                    const image = new window.Image();
                    image.src = cover;
                    await image.decode();
                    return image;
                }));
                if (cancelled) return;
                fold = createFold(canvas);
                if (!fold) return;
                images.forEach((image, i) => fold?.addCover(i, image, posts[i].coverFocus ?? 0.5));
                resize.unobserve(stage); // observing again sizes the new canvas
                resize.observe(stage);
                setReady(true);
            } catch (error) {
                console.error('Blog covers failed to load:', error); // the plain covers stay
            }
        }, { rootMargin: '100% 0px' });
        near.observe(stage);

        // One sideways swipe moves one post, however long it is; the rest of its momentum is ignored.
        let travelled = 0;
        let moved = false;
        let quiet = 0;
        const onWheel = (e: WheelEvent) => {
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
            e.preventDefault();
            window.clearTimeout(quiet);
            quiet = window.setTimeout(() => { travelled = 0; moved = false; }, 120);
            travelled += e.deltaX;
            if (moved || Math.abs(travelled) < 30) return;
            moved = true;
            m.target = Math.round(m.target) + Math.sign(travelled);
            m.wake();
        };
        const onLost = () => setReady(false);
        stage.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('webglcontextlost', onLost);

        return () => {
            cancelled = true;
            cancelAnimationFrame(frame);
            window.clearTimeout(quiet);
            near.disconnect();
            resize.disconnect();
            stage.removeEventListener('wheel', onWheel);
            canvas.removeEventListener('webglcontextlost', onLost);
            m.wake = () => { };
        };
    }, [posts]);

    const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
        justDragged.current = false;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        drag.current = { x: e.clientX, y: e.clientY, from: motion.current.pos, lastX: e.clientX, velocity: 0, moved: false };
    };

    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        const list = listRef.current;
        if (!d || !list) return;
        if (!d.moved) {
            // Mostly vertical movement is someone scrolling the page.
            if (Math.abs(e.clientX - d.x) < 6 || Math.abs(e.clientX - d.x) < Math.abs(e.clientY - d.y)) return;
            d.moved = true;
            e.currentTarget.setPointerCapture(e.pointerId);
        }
        d.velocity = d.velocity * 0.6 + (d.lastX - e.clientX) * 0.4;
        d.lastX = e.clientX;
        motion.current.target = d.from + (d.x - e.clientX) / (list.offsetWidth * (1 + GAP));
        motion.current.wake();
    };

    const onPointerEnd = () => {
        const d = drag.current;
        drag.current = null;
        if (!d?.moved) return;
        justDragged.current = true;
        const { pos } = motion.current;
        // A quick flick moves on a post even if it was short; a slow drag settles on the nearest one.
        const flick = Math.abs(d.velocity) > 4 ? Math.sign(d.velocity) : 0;
        goTo(flick > 0 ? Math.ceil(pos) : flick < 0 ? Math.floor(pos) : Math.round(pos));
    };

    // Letting go of a drag on top of a card shouldn't also click it.
    const onClickCapture = (e: MouseEvent) => {
        if (!justDragged.current) return;
        justDragged.current = false;
        e.preventDefault();
        e.stopPropagation();
    };

    const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'ArrowLeft') move(-1);
        else if (e.key === 'ArrowRight') move(1);
        else return;
        e.preventDefault();
    };

    return (
        <div className="bf" role="group" aria-roledescription="carousel" aria-labelledby="blog-heading" onKeyDown={onKeyDown}>
            <div className="bf-head">
                <h2 id="blog-heading" className="section-heading text-theme-primary" style={HEADING_FONT}>Blog</h2>
                <div className="flex gap-2.5">
                    <button type="button" className={ARROW_BUTTON} onClick={() => move(-1)} aria-label="Previous post"><Arrow flip /></button>
                    <button type="button" className={ARROW_BUTTON} onClick={() => move(1)} aria-label="Next post"><Arrow /></button>
                </div>
            </div>

            <div
                ref={stageRef}
                className="bf-stage"
                data-ready={ready || undefined}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                onClickCapture={onClickCapture}
                onDragStart={(e) => e.preventDefault()}
            >
                <canvas ref={canvasRef} className="bf-canvas" aria-hidden />
                {/* The folded cards are drawn, so these give them something to click. The arrows do the same for keyboards. */}
                <div className="bf-side left-0" onClick={() => move(-1)} aria-hidden />
                <div className="bf-side right-0" onClick={() => move(1)} aria-hidden />
                <ul ref={listRef} className="bf-list">
                    {posts.map((post, i) => (
                        <li key={post.id} className="bf-item" style={{ transform: slotTransform(i - START) }}>
                            {/* Shows until the canvas is ready, or if WebGL isn't available. */}
                            <div className="bf-cover">
                                <Image src={post.cover} alt="" fill sizes="(min-width: 768px) 24vw, 72vw" className="object-cover" style={{ objectPosition: `50% ${(post.coverFocus ?? 0.5) * 100}%` }} />
                            </div>
                            <h3 className="mt-5 text-lg md:text-xl leading-snug tracking-tight text-balance text-theme-primary" style={HEADING_FONT}>
                                {/* The ::after stretches the link over the cover. */}
                                {post.url ? <a href={post.url} target="_blank" rel="noopener noreferrer" className="hover:text-theme-icon-hover after:absolute after:inset-0 after:content-['']">{post.title}</a> : post.title}
                            </h3>
                            <p className="mt-2 text-sm text-theme-secondary">
                                {post.date}{post.tags.length > 0 && <span className="text-theme-muted">, on {post.tags.join(', ')}</span>}
                            </p>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
