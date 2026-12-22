'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';

// A photo that bows out towards you along its diagonal, like a curved sheet, while `active`.
// At rest it is a plain <img>; the WebGL canvas only exists while the photo is bent or settling back.

const COLS = 36;
const ROWS = 24;
const MARGIN = 0.16; // canvas overhang on each side, as a fraction of the photo, so the bend isn't clipped
const CURVE = 0.5; // how far the two far corners roll away, in radians
const TILT = 0.09; // how far the photo turns to follow the cursor, in radians
const RADIUS = 8; // px, matches rounded-lg
const STIFFNESS = 150;
const DAMPING = 17;

const VERT = `#version 300 es
in vec2 p;
uniform vec2 size, view, tilt;
uniform float bend;
out vec2 uv;
out vec3 normal;
void main() {
    uv = p;
    vec2 q = (p - .5) * size;
    // Roll the sheet around a cylinder whose axis runs from the bottom-left corner to the top-right one.
    vec2 across = normalize(vec2(size.y, size.x));
    float reach = dot(size * .5, across);
    float d = dot(q, across);
    float curve = max(bend, 0.) * ${CURVE.toFixed(3)} + 1e-4;
    float R = reach / curve;
    float a = d / R;
    vec3 v = vec3(q + across * (R * sin(a) - d), R * (cos(a) - 1.) + bend * size.x * .055);
    normal = vec3(across * sin(a), cos(a));
    float cx = cos(tilt.x), sx = sin(tilt.x), cy = cos(tilt.y), sy = sin(tilt.y);
    mat3 turn = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
    v = turn * v;
    normal = turn * normal;
    float eye = size.x * 2.4;
    float w = (eye - v.z) / eye;
    gl_Position = vec4(v.x * 2. / view.x, -v.y * 2. / view.y, 0., w);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv;
in vec3 normal;
uniform sampler2D photo;
uniform vec2 size, crop, origin;
uniform float bend;
out vec4 color;
void main() {
    vec3 c = texture(photo, uv * crop + origin).rgb;
    vec3 n = normalize(normal);
    vec3 light = normalize(vec3(-.42, -.50, .76));
    float amount = clamp(bend, 0., 1.);
    float diffuse = dot(n, light) / light.z;
    float gloss = pow(max(dot(n, normalize(light + vec3(0., 0., 1.))), 0.), 46.);
    c *= mix(1., clamp(diffuse, .30, 1.25), amount);
    c += vec3(1., .95, .88) * gloss * .15 * amount;
    vec2 e = abs(uv - .5) * size - size * .5 + ${RADIUS.toFixed(1)};
    float edge = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - ${RADIUS.toFixed(1)};
    float alpha = clamp(.5 - edge / fwidth(edge), 0., 1.);
    color = vec4(c * alpha, alpha);
}`;

function createSheet(image: HTMLImageElement, whole: boolean) {
    // Browsers don't let WebGL read images from other sites, so those photos just stay flat.
    if (new URL(image.currentSrc, location.href).origin !== location.origin) return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true });
    if (!gl) return null;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error('Convex photo failed to start:', gl.getProgramInfoLog(program));
        return null;
    }
    gl.useProgram(program);

    const vertices: number[] = [];
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const [l, r, t, b] = [x / COLS, (x + 1) / COLS, y / ROWS, (y + 1) / ROWS];
            vertices.push(l, t, r, t, l, b, l, b, r, t, r, b);
        }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);

    const width = image.clientWidth;
    const height = image.clientHeight;
    const view = [width * (1 + MARGIN * 2), height * (1 + MARGIN * 2)];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(view[0] * dpr);
    canvas.height = Math.round(view[1] * dpr);
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `position:absolute;left:${-MARGIN * 100}%;top:${-MARGIN * 100}%;width:${(1 + MARGIN * 2) * 100}%;height:${(1 + MARGIN * 2) * 100}%;max-width:none;pointer-events:none`;
    gl.viewport(0, 0, canvas.width, canvas.height);

    // Same framing as the <img>: all of it, centred (its edge colour fills the rest), or cropped from the top.
    const fit = width / height / (image.naturalWidth / image.naturalHeight);
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform2f(at('size'), width, height);
    gl.uniform2f(at('view'), view[0], view[1]);
    const crop = whole ? [Math.max(1, fit), Math.max(1, 1 / fit)] : [Math.min(1, fit), Math.min(1, 1 / fit)];
    gl.uniform2f(at('crop'), crop[0], crop[1]);
    gl.uniform2f(at('origin'), (1 - crop[0]) / 2, whole ? (1 - crop[1]) / 2 : 0);
    const bendAt = at('bend');
    const tiltAt = at('tilt');

    return {
        canvas,
        draw(bend: number, tiltX: number, tiltY: number) {
            gl.uniform1f(bendAt, bend);
            gl.uniform2f(tiltAt, tiltX, tiltY);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.TRIANGLES, 0, COLS * ROWS * 6);
        },
        dispose() {
            canvas.remove();
            gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers cap how many can be alive at once
        },
    };
}

interface ConvexPhotoProps {
    src: string;
    alt: string;
    width: number;
    height: number;
    sizes: string;
    /** Shows the whole photo on this colour instead of cropping it to fill. */
    background?: string;
    active: boolean;
    /** Cursor position over the photo, -1 to 1 on each axis. */
    pointer: React.RefObject<{ x: number; y: number }>;
}

export default function ConvexPhoto({ src, alt, width, height, sizes, background, active, pointer }: ConvexPhotoProps) {
    const imageRef = useRef<HTMLImageElement>(null);
    const activeRef = useRef(active);
    const whole = Boolean(background);
    const wakeRef = useRef<() => void>(() => { });

    useEffect(() => {
        const image = imageRef.current;
        if (!image) return;
        let sheet: ReturnType<typeof createSheet> = null;
        let frame = 0;
        let last = 0;
        const bend = { value: 0, speed: 0 };
        const tilt = { x: 0, y: 0 };

        const rest = () => {
            cancelAnimationFrame(frame);
            frame = 0;
            image.style.visibility = '';
            sheet?.dispose();
            sheet = null;
            bend.value = bend.speed = tilt.x = tilt.y = 0;
        };

        const step = (now: number) => {
            const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
            last = now;
            const target = activeRef.current ? 1 : 0;
            bend.speed += ((target - bend.value) * STIFFNESS - bend.speed * DAMPING) * dt;
            bend.value += bend.speed * dt;
            const follow = 1 - Math.exp(-dt * 9);
            tilt.x += (pointer.current.y * TILT * target - tilt.x) * follow;
            tilt.y += (pointer.current.x * TILT * target - tilt.y) * follow;
            if (!target && Math.abs(bend.value) < 0.004 && Math.abs(bend.speed) < 0.03 && Math.hypot(tilt.x, tilt.y) < 0.002) {
                rest();
                return;
            }
            sheet?.draw(bend.value, tilt.x, tilt.y);
            image.style.visibility = 'hidden';
            frame = requestAnimationFrame(step);
        };

        wakeRef.current = () => {
            if (frame || !activeRef.current || !image.complete || !image.naturalWidth) return;
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            sheet = createSheet(image, whole);
            if (!sheet) return;
            image.parentElement?.append(sheet.canvas);
            last = 0;
            frame = requestAnimationFrame(step);
        };

        return rest;
    }, [pointer, whole]);

    useEffect(() => {
        activeRef.current = active;
        wakeRef.current();
    }, [active]);

    return (
        <div className="absolute inset-0">
            <Image
                ref={imageRef}
                src={src}
                alt={alt}
                width={width}
                height={height}
                sizes={sizes}
                style={{ background }}
                className={`h-full w-full rounded-lg ${whole ? 'object-contain' : 'object-cover object-top'}`}
            />
        </div>
    );
}
