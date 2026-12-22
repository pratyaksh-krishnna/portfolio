'use client';

import { useEffect, useRef } from 'react';
import { preload } from 'react-dom';

// Page backdrop: clouds that pass as you scroll, then open sky, then a rock in still water behind the footer.
// The clouds and rock are pre-rendered 3D sprites (red = sunlight, green = skylight for the clouds; plain colour
// for the rock) that the shaders tint, light and place. Decorative only, so the canvas is hidden from assistive tech.
//
// Touch devices scroll the page natively, ahead of any script and often at twice the frame rate, so anything a script
// moves with the page visibly slips against it. There the whole scene is painted once, onto canvases that are part of
// the page, and nothing runs while scrolling.

const NOISE = `float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;

// Sky colour by position (x: 0..1, e: height above the horizon in viewport heights). p: cloud sky -> open sea sky.
const SKY = `vec3 skyc(float x,float e,float p){
 vec3 top=mix(vec3(.105,.275,.365),vec3(.265,.385,.455),p),mid=mix(vec3(.17,.37,.455),vec3(.445,.52,.565),p);
 vec3 c=mix(mid,top,smoothstep(.08,mix(.75,.62,p),e));
 float side=smoothstep(.12,.95,x);
 float band=exp(-pow((e-.13)/.125,2.));c=mix(c,mix(vec3(.50,.525,.55),vec3(.86,.795,.725),side),band*p*(.36+.60*side));
 float hz=exp(-pow((e-.045)/.045,2.));c=mix(c,vec3(.735,.635,.60),hz*p*(.30+.34*side));
 c=mix(c,vec3(.43,.475,.525),smoothstep(.045,.0,e)*p*.72);
 return c;}`;

const SKY_VERT = `out vec2 v;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;v=p;gl_Position=vec4(p*2.-1.,0,1);}`;

const SKY_FRAG = `in vec2 v;out vec4 o;uniform float asp,t,p,q,hor,gy;${NOISE}${SKY}
void main(){vec2 z=vec2(v.x*asp,v.y);float y=1.-v.y,e=max(hor-y,0.);float e2=mix(v.y*.85,e,q);float el=mix(v.y*.85,min(e,.30+v.y*.62),q);
 vec3 c=skyc(v.x,el,q);
 float g=exp(-pow((v.x-.58)/.30,2.)-pow((1.-v.y-gy)/.27,2.));c=mix(c,vec3(.47,.585,.615),g*.95*(1.-q));
 vec2 w=z*vec2(1.1,1.7)+vec2(t*.006,-p*1.6);float n=fb(w+fb(w*1.4+4.)*.9);
 c=mix(c,vec3(.40,.50,.545),smoothstep(.42,.80,n)*.42*(1.-q));c=mix(c,vec3(.10,.26,.35),smoothstep(.52,.25,n)*.35*(1.-q));
 // open sky: long, soft stratus streaks
 vec2 k=vec2(z.x*.55+t*.006,e2*2.5);k.y+=z.x*.16;float m=fb(k+vec2(fb(k*1.3+2.),fb(k*1.7+8.))*vec2(1.1,.7));float up=smoothstep(.03,.22,e2);
 c=mix(c,c*.84,smoothstep(.50,.26,m)*up*q*.9);c=mix(c,mix(vec3(.50,.565,.605),vec3(.72,.70,.68),smoothstep(.2,.9,v.x)*smoothstep(1.1,.1,e2)),smoothstep(.44,.76,m)*up*q*.62);
 o=vec4(c+(h(gl_FragCoord.xy)-.5)*mix(.012,.022,q),1);}`;

const SEA_VERT = `uniform float hor;out vec2 v;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);v=vec2(q.x,mix(hor,1.,q.y));gl_Position=vec4(v.x*2.-1.,1.-v.y*2.,0,1);}`;

const SEA_FRAG = `in vec2 v;out vec4 o;uniform float asp,t,hor,px;uniform vec4 rk;uniform float base;uniform sampler2D T;${NOISE}${SKY}
float wave(vec2 p,float far,float fw){float s=0.;vec4 k=1.-smoothstep(vec4(.06),vec4(1.15),fw*vec4(1.05,2.2,5.6,12.));
 vec2 a=p*vec2(.34,1.05);s+=vn(a+vec2(t*.07,t*.20)+vn(a*.8-t*.05)*.9)*k.x;
 vec2 b=mat2(.96,.28,-.28,.96)*p*vec2(.75,2.2);s+=vn(b+vec2(-t*.12,t*.32)+s*.5)*.34*(1.-far*.55)*k.y;
 vec2 c=mat2(.97,-.22,.22,.97)*p*vec2(2.1,5.6);s+=vn(c+vec2(t*.2,t*.5))*.105*(1.-far*.9)*k.z;
 vec2 d=p*vec2(5.,12.);s+=vn(d+vec2(-t*.4,t*.8))*.026*(1.-far)*k.w;return s;}
void main(){float dy=max(v.y-hor,.0006);float z=.60/(dy+.012);vec2 w=vec2((v.x-.5)*asp*z*1.15,z*1.15);
 float far=smoothstep(2.5,16.,z);float ep=.05+z*.022;float fw=.69/((dy+.012)*(dy+.012)*px);float h0=wave(w,far,fw),hx=wave(w+vec2(ep,0),far,fw)-h0,hz=wave(w+vec2(0,ep),far,fw)-h0;
 vec2 sl=vec2(hx,hz)/ep;sl*=mix(1.,.55,far);
 float fz=clamp(mix(.5,.60,far)+sl.y*mix(.60,.34,far),0.,1.);                       // facing the horizon -> bright, facing us -> dark
 float graze=smoothstep(.42,.0,dy);
 float e=clamp(.05+dy*.75+sl.y*-.16+.10,.012,1.);vec3 ref=skyc(clamp(v.x+sl.x*.10,0.,1.),e,1.);
 float fr=mix(.20,.95,pow(graze,1.15))*mix(.26,1.15,smoothstep(.12,.88,fz));
 vec3 deep=mix(vec3(.026,.105,.142),vec3(.095,.190,.235),graze);
 vec3 c=mix(deep,ref*.94,clamp(fr,0.,1.));
 c+=vec3(.85,.70,.62)*pow(smoothstep(.62,1.,fz),2.)*graze*smoothstep(.15,.9,v.x)*.16;
 // rock reflection, broken up by the swell
 float below=(v.y-base);vec2 ru=vec2((v.x-rk.x)/rk.z+.5+sl.x*.035+sl.y*.012,1.-((base-below*1.25+sl.y*.030)-(rk.y-rk.w*.5))/rk.w);
 if(below>-.03&&ru.x>0.&&ru.x<1.&&ru.y>0.&&ru.y<1.){vec4 r=textureLod(T,vec2(ru.x,ru.y),2.6);c=mix(c,r.rgb*.30+deep*.5,r.a*smoothstep(-.02,.03,below)*smoothstep(.34,.0,below)*.80);}
 // mist and foam where water meets rock
 vec2 fd=vec2((v.x-rk.x)*asp/(rk.w*.40),(v.y-base+.004)/.045);float ring=exp(-dot(fd,fd)*1.1);float fo=fb(vec2(v.x*asp*17.,(v.y-base)*44.+39.)+vec2(t*.10,-t*.22)+sl*.6);
 c=mix(c,vec3(.42,.58,.63),ring*smoothstep(.30,.74,fo)*.62);
 c=mix(c,vec3(.43,.475,.525),smoothstep(.034,.0,dy)*.72);
 c*=mix(1.,.86,smoothstep(.075,.505,dy)*smoothstep(.0,.3,dy));
 o=vec4(c+(h(floor(vec2(gl_FragCoord.x,dy*px+.25)))-.5)*.024,1);}`;

const ROCK_VERT = `uniform vec4 r;out vec2 v;out vec2 s;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);v=vec2(q.x,q.y);s=r.xy+(q-.5)*r.zw;gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0,1);}`;

const ROCK_FRAG = `in vec2 v;in vec2 s;out vec4 o;uniform sampler2D T;uniform float t,base,asp;${NOISE}
void main(){vec4 d=texture(T,v);float x=s.x*asp;float lap=(vn(vec2(x*9.+t*.25,t*.35))-.5)*.016+(vn(vec2(x*30.-t*.4,t*.6))-.5)*.006;
 float a=d.a*smoothstep(base+.006,base-.010,s.y+lap);if(a<.004)discard;
 vec3 c=pow(d.rgb,vec3(1.62))*vec3(.92,1.0,1.05);
 float m=fb(vec2(x*5.+t*.05,(s.y-base)*9.+8.-t*.07));float up=(base-s.y);
 c*=mix(.55,1.,smoothstep(.0,.10,up));                                  // wet line
 c=mix(c,vec3(.36,.53,.59),smoothstep(.105,.0,up+(m-.5)*.09)*.50);       // spray mist
 c=mix(c,vec3(.45,.51,.55),.055);
 o=vec4(c*a,a);}`;

// Touch: the sky for the whole page at once. Heights are in screens: n is the page's, y is measured from its top.
const PAGE_SKY_FRAG = `in vec2 v;out vec4 o;uniform float asp,n,hor;uniform vec2 turn;${NOISE}${SKY}
void main(){float y=(1.-v.y)*n,e=max(hor-y,0.),q=smoothstep(turn.x,turn.y,y);vec2 z=vec2(v.x*asp,-y);
 vec3 c=skyc(v.x,mix(min(.85*abs(1.-y),.75),min(e,.75),q),q);
 float gx=pow((v.x-.58)/.30,2.);float g=exp(-gx-pow((y-.4)/.27,2.))+.7*exp(-gx-pow((y-1.9)/.45,2.));c=mix(c,vec3(.47,.585,.615),g*.95*(1.-q));
 vec2 w=z*vec2(1.1,1.7);float f=fb(w+fb(w*1.4+4.)*.9);
 c=mix(c,vec3(.40,.50,.545),smoothstep(.42,.80,f)*.42*(1.-q));c=mix(c,vec3(.10,.26,.35),smoothstep(.52,.25,f)*.35*(1.-q));
 vec2 k=vec2(z.x*.55,e*2.5);k.y+=z.x*.16;float m=fb(k+vec2(fb(k*1.3+2.),fb(k*1.7+8.))*vec2(1.1,.7));float up=smoothstep(.03,.22,e);
 c=mix(c,c*.84,smoothstep(.50,.26,m)*up*q*.9);c=mix(c,mix(vec3(.50,.565,.605),vec3(.72,.70,.68),smoothstep(.2,.9,v.x)*smoothstep(1.1,.1,e)),smoothstep(.44,.76,m)*up*q*.62);
 o=vec4(c+(h(gl_FragCoord.xy)-.5)*.012,1);}`;

const CLOUD_VERT = `uniform vec4 r;uniform float flip;out vec2 v;out vec2 s;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);v=vec2(mix(q.x,1.-q.x,flip),q.y);vec2 p=r.xy+(q-.5)*r.zw;s=p;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0,1);}`;

const CLOUD_FRAG = `in vec2 v;in vec2 s;out vec4 o;uniform sampler2D T;uniform float t,seed,lod,haze,op,warm,p,shade,soft,gy,n;${NOISE}
void main(){vec2 u=v;float n1=vn(v*vec2(7.,5.)+vec2(seed,t*.05)),n2=vn(v*vec2(7.,5.)+vec2(t*.045,seed+9.));u+=(vec2(n1,n2)-.5)*.014;
 vec4 d=texture(T,u,lod);float a=d.a*smoothstep(0.,soft,v.x+(n1-.5)*soft*1.3)*smoothstep(0.,soft,1.-v.x+(n2-.5)*soft*1.3);if(a<.003)discard;
 float L=d.r*d.r,A=d.g;
 float hgt=1.-v.y;
 vec3 deep=vec3(.085,.255,.345),amb=vec3(.285,.435,.485),sun=vec3(.905,.715,.655);
 vec3 c=mix(deep,amb,A*(.35+.65*smoothstep(.15,.85,hgt)));
 float lit=smoothstep(.06,.98,L)*mix(.30,1.,smoothstep(.38,.86,hgt+(n1-.5)*.22));
 c+=(sun-c*.62)*lit*warm;c=mix(c,vec3(.93,.745,.68),smoothstep(.55,1.,L)*smoothstep(.55,.9,hgt)*warm*.34);
 c*=shade;
 vec3 hz=mix(vec3(.215,.405,.485),vec3(.42,.50,.545),p);float g=exp(-pow((s.x-.57)/.24,2.)-pow((s.y-gy)*n/.25,2.));hz=mix(hz,vec3(.60,.665,.67),g*.95);c=mix(c,hz,clamp(haze+g*haze*.75,0.,.93));
 a*=op;o=vec4(c*a+(h(gl_FragCoord.xy)-.5)*.010*a,a);}`;

type SpriteName = 'a' | 'b' | 'c' | 'd' | 'rock';
type Layer = {
    n: Exclude<SpriteName, 'rock'>;
    x: number; // fraction of the viewport width
    y: number; // centre, in viewport heights, at timeline position `at`
    at: number;
    w: number; // width in viewport heights
    k: number; // viewport heights climbed over the cloud timeline: bigger = nearer
    lod: number; // blur
    haze: number;
    warm: number;
    shade?: number;
    flip?: number;
    out?: [number, number]; // fades out between these timeline positions
};

// Far to near.
const LAYERS: Layer[] = [
    { n: 'd', x: .50, y: 1.02, at: 0, w: 2.5, k: 1.7, lod: 1.8, haze: .52, warm: .30, flip: 1, out: [.55,1.0] },
    { n: 'd', x: .35, y: .72, at: .40, w: 2.6, k: 1.4, lod: 2, haze: .50, warm: .30, out: [.70,1.12] },
    { n: 'c', x: .12, y: .60, at: .45, w: 1.3, k: 2.0, lod: .6, haze: .30, warm: .5, flip: 1 },
    { n: 'b', x: .72, y: .80, at: .50, w: 2.0, k: 2.3, lod: 1.2, haze: .38, warm: .45, flip: 1, out: [.95,1.25] },
    { n: 'a', x: .13, y: .46, at: 0, w: 1.75, k: 2.4, lod: 0, haze: .05, warm: .70 },
    { n: 'b', x: .93, y: .45, at: 0, w: 1.55, k: 2.7, lod: 0, haze: .03, warm: .74 },
    { n: 'a', x: .90, y: .90, at: .36, w: 1.7, k: 3.0, lod: 0, haze: .08, warm: .72, flip: 1 },
    { n: 'b', x: .06, y: .95, at: .58, w: 1.6, k: 3.4, lod: 0, haze: .10, warm: .74, flip: 1 },
];

const SPRITES: SpriteName[] = ['a', 'b', 'c', 'd', 'rock'];
const spriteUrl = (name: SpriteName) => `/images/sky/${name}.webp`;
const STILL = 12; // the water is a frozen moment: it never flows
const HORIZON = 0.545; // where the horizon rests at the very bottom of the page
const MAX_DPR = 1.5;
const STILL_DPR = { sky: 1, clouds: 1.5, shore: 2 };
const STILL_MAX = 4096; // the tallest canvas every phone can draw

const ease = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

function createProgram(gl: WebGL2RenderingContext, vert: string, frag: string) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
    const u: Record<string, WebGLUniformLocation | null> = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(program, i)!.name;
        u[name] = gl.getUniformLocation(program, name);
    }
    return { program, u };
}

async function loadSprite(gl: WebGL2RenderingContext, name: SpriteName, signal: AbortSignal) {
    const res = await fetch(spriteUrl(name), { signal });
    const image = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (signal.aborted) return null;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ratio = image.width / image.height;
    image.close();
    return { texture, ratio };
}

// Drawing starts once the sprites have loaded, by which time Lenis is already queued ahead of it each frame,
// so every frame uses the scroll position Lenis has just set.
export default function SkyScene() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const stillRef = useRef<HTMLDivElement>(null);
    SPRITES.forEach((name) => preload(spriteUrl(name), { as: 'fetch', crossOrigin: 'anonymous' }));

    useEffect(() => {
        const touch = window.matchMedia('(pointer: coarse)').matches;
        const still = stillRef.current;
        const canvas = touch ? document.createElement('canvas') : canvasRef.current;
        const gl = canvas?.getContext('webgl2', { alpha: touch, antialias: false });
        if (!canvas || !still || !gl) return; // the CSS gradient behind the canvas stays as the fallback

        const abort = new AbortController();
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let frame = 0;

        const resize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
            canvas.width = Math.round(canvas.clientWidth * dpr);
            canvas.height = Math.round(canvas.clientHeight * dpr);
        };

        const start = async () => {
            const sky = createProgram(gl, SKY_VERT, SKY_FRAG);
            const sea = createProgram(gl, SEA_VERT, SEA_FRAG);
            const rock = createProgram(gl, ROCK_VERT, ROCK_FRAG);
            const cloud = createProgram(gl, CLOUD_VERT, CLOUD_FRAG);
            const loaded = await Promise.all(SPRITES.map((name) => loadSprite(gl, name, abort.signal)));
            if (abort.signal.aborted) return;
            const sprites = Object.fromEntries(SPRITES.map((name, i) => [name, loaded[i]!])) as Record<SpriteName, { texture: WebGLTexture; ratio: number }>;
            gl.bindVertexArray(gl.createVertexArray());
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

            // The water, then the rock standing in it. `horizon` is a fraction of the canvas height.
            const drawShore = (horizon: number, aspect: number, H: number) => {
                // The rock was rendered with its eye level at 0.586 of its height; that line sits on the horizon.
                const rockH = 0.6 * Math.min(1, 0.8 + aspect * 0.2);
                const base = horizon + 0.586 * rockH;
                const rect = [0.5, horizon + 0.046 * rockH, (rockH * 1.2) / aspect, rockH * 1.32] as const;
                gl.disable(gl.BLEND);
                if (horizon < 1) {
                    gl.useProgram(sea.program);
                    gl.uniform1f(sea.u.asp, aspect);
                    gl.uniform1f(sea.u.t, STILL);
                    gl.uniform1f(sea.u.px, H);
                    gl.uniform1f(sea.u.hor, horizon);
                    gl.uniform1f(sea.u.base, base);
                    gl.uniform4f(sea.u.rk, ...rect);
                    gl.bindTexture(gl.TEXTURE_2D, sprites.rock.texture);
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                }
                gl.enable(gl.BLEND);
                if (rect[1] - rect[3] / 2 < 1) {
                    gl.useProgram(rock.program);
                    gl.uniform4f(rock.u.r, ...rect);
                    gl.uniform1f(rock.u.t, STILL);
                    gl.uniform1f(rock.u.base, base);
                    gl.uniform1f(rock.u.asp, aspect);
                    gl.bindTexture(gl.TEXTURE_2D, sprites.rock.texture);
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                }
            };

            const drawCloud = (l: Layer, i: number, x: number, y: number, w: number, h: number, opacity: number) => {
                gl.bindTexture(gl.TEXTURE_2D, sprites[l.n].texture);
                gl.uniform4f(cloud.u.r, x, y, w, h);
                gl.uniform1f(cloud.u.flip, l.flip ?? 0);
                gl.uniform1f(cloud.u.seed, i * 13.7);
                gl.uniform1f(cloud.u.lod, l.lod);
                gl.uniform1f(cloud.u.haze, l.haze);
                gl.uniform1f(cloud.u.op, opacity);
                gl.uniform1f(cloud.u.soft, l.lod > 0.3 ? 0.22 : 0.06);
                gl.uniform1f(cloud.u.warm, l.warm);
                gl.uniform1f(cloud.u.shade, l.shade ?? 1);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            };

            if (touch) {
                const [skyLayer, cloudLayer, shoreLayer] = Array.from(still.querySelectorAll('canvas'));
                const pageSky = createProgram(gl, SKY_VERT, PAGE_SKY_FRAG);

                // Draws off-screen, then copies the result into the page.
                const paint = (layer: HTMLCanvasElement, height: number, maxDpr: number, render: () => void) => {
                    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr, STILL_MAX / height);
                    canvas.width = Math.round(still.clientWidth * dpr);
                    canvas.height = Math.round(height * dpr);
                    gl.viewport(0, 0, canvas.width, canvas.height);
                    gl.clearColor(0, 0, 0, 0);
                    gl.clear(gl.COLOR_BUFFER_BIT);
                    render();
                    layer.width = canvas.width;
                    layer.height = canvas.height;
                    layer.getContext('2d')?.drawImage(canvas, 0, 0);
                };

                let width = 0;
                let height = 0;
                let pace = 0; // screens scrolled while the clouds pass
                const paintAll = () => {
                    if (gl.isContextLost()) return; // what is already painted stays
                    const screen = shoreLayer.clientHeight;
                    const aspect = still.clientWidth / screen;
                    const pages = still.clientHeight / screen;
                    const resized = still.clientWidth !== width;
                    if (resized) pace = Math.min(3.4, Math.max(1.2, (pages - 1) * 0.56));
                    width = still.clientWidth;
                    height = still.clientHeight;

                    paint(skyLayer, height, STILL_DPR.sky, () => {
                        gl.disable(gl.BLEND);
                        gl.useProgram(pageSky.program);
                        gl.uniform1f(pageSky.u.asp, aspect);
                        gl.uniform1f(pageSky.u.n, pages);
                        gl.uniform1f(pageSky.u.hor, pages - 1 + HORIZON);
                        gl.uniform2f(pageSky.u.turn, 0.5 + 0.54 * pace, 0.5 + 1.28 * pace);
                        gl.drawArrays(gl.TRIANGLES, 0, 3);
                    });

                    // The rest only depends on the screen, not on how long the page is.
                    if (resized) {
                        const scale = Math.max(aspect / 1.78, 0.62);
                        const lift = width < 768 ? 0.11 : 0;
                        // Each cloud goes where it would be seen mid-screen; the opening ones where the page opens on them.
                        const placed = LAYERS.map((l) => {
                            const w = l.w * scale;
                            const y = l.at === 0 ? l.y - lift : 0.5 + (l.at + (l.y - 0.5) / l.k) * pace;
                            return { w, h: w / sprites[l.n].ratio, y };
                        });
                        const screens = Math.min(pages, Math.max(...placed.map(({ y, h }) => y + h / 2)));
                        cloudLayer.style.height = `${screens * screen}px`;
                        paint(cloudLayer, screens * screen, STILL_DPR.clouds, () => {
                            gl.enable(gl.BLEND);
                            gl.useProgram(cloud.program);
                            gl.uniform1f(cloud.u.t, STILL);
                            gl.uniform1f(cloud.u.n, screens);
                            LAYERS.forEach((l, i) => {
                                const { w, h, y } = placed[i];
                                gl.uniform1f(cloud.u.p, ease(0.5 + 0.54 * pace, 0.5 + 1.28 * pace, y));
                                gl.uniform1f(cloud.u.gy, (l.at === 0 ? 0.4 : 1.9) / screens);
                                drawCloud(l, i, l.x, y / screens, w / aspect, h / screens, 1);
                            });
                        });
                        paint(shoreLayer, screen, STILL_DPR.shore, () => {
                            drawShore(Math.round(HORIZON * canvas.height) / canvas.height, aspect, canvas.height);
                        });
                    }
                    canvas.width = canvas.height = 1; // frees the drawing buffer
                };

                paintAll();
                still.dataset.ready = 'true';

                // Turning the phone, or opening the work details, changes the size of the page.
                let settle = 0;
                const watch = new ResizeObserver(() => {
                    window.clearTimeout(settle);
                    if (still.clientWidth === width && still.clientHeight === height) return;
                    settle = window.setTimeout(paintAll, still.clientWidth === width ? 250 : 0);
                });
                watch.observe(still);
                abort.signal.addEventListener('abort', () => {
                    window.clearTimeout(settle);
                    watch.disconnect();
                });
                return;
            }

            const draw = (ms: number) => {
                const t = reducedMotion ? 0 : ms / 1000;
                const W = canvas.width;
                const H = canvas.height;
                const vh = canvas.clientHeight;
                const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
                const scroll = Math.min(max, Math.max(0, window.scrollY));
                const aspect = W / H;
                const scale = Math.max(aspect / 1.78, 0.62);
                // Cloud timeline: 0 at the top, 1 once they have passed. Capped so long pages don't slow the clouds down.
                const clouds = scroll / vh / Math.min(3.4, Math.max(1.2, (max / vh) * 0.56));
                // Phones have the name higher up, so the opening clouds rise to stay behind it.
                const lift = canvas.clientWidth < 768 ? 0.11 : 0;
                const open = ease(0.54, 1.28, clouds); // cloud light -> open sea sky
                const glowY = 0.4 + 0.4 * ease(0, 0.45, clouds);
                // Snapped to whole pixels so the thin far ripples never shimmer while scrolling.
                const horizon = Math.round((HORIZON + (max - scroll) / vh) * H) / H;

                gl.disable(gl.BLEND);
                gl.viewport(0, 0, W, H);
                gl.useProgram(sky.program);
                gl.uniform1f(sky.u.asp, aspect);
                gl.uniform1f(sky.u.t, t);
                gl.uniform1f(sky.u.p, clouds * 0.56);
                gl.uniform1f(sky.u.q, open);
                gl.uniform1f(sky.u.gy, glowY);
                gl.uniform1f(sky.u.hor, horizon);
                gl.drawArrays(gl.TRIANGLES, 0, 3);

                drawShore(horizon, aspect, H);

                gl.useProgram(cloud.program);
                gl.uniform1f(cloud.u.t, t);
                gl.uniform1f(cloud.u.n, 1);
                gl.uniform1f(cloud.u.p, open);
                gl.uniform1f(cloud.u.gy, glowY);
                LAYERS.forEach((l, i) => {
                    const opacity = l.out ? 1 - ease(l.out[0], l.out[1], clouds) : 1;
                    if (opacity <= 0) return;
                    const dp = clouds - l.at;
                    const near = l.k / 3;
                    const w = l.w * scale * (1 + Math.max(-1, Math.min(1.5, dp)) * 0.1 * near);
                    const h = w / sprites[l.n].ratio;
                    const y = l.y - dp * l.k - (l.at === 0 ? lift : 0);
                    if (y + h / 2 < 0 || y - h / 2 > 1) return;
                    const drift = Math.sin(t * 0.035 * (0.6 + near) + i * 1.9) * 0.012 * (0.5 + near);
                    const x = l.x + (l.x - 0.5) * dp * 0.22 * near + drift;
                    drawCloud(l, i, x, y, w / aspect, h, opacity);
                });
            };

            const loop = (ms: number) => {
                draw(ms);
                frame = requestAnimationFrame(loop);
            };

            frame = requestAnimationFrame(loop);
            canvas.dataset.ready = 'true';
        };

        if (!touch) {
            resize();
            window.addEventListener('resize', resize);
        }
        start().catch((error) => {
            if (!abort.signal.aborted) console.error('Sky scene failed to start:', error);
        });

        return () => {
            abort.abort();
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', resize);
        };
    }, []);

    return (
        <>
            <canvas ref={canvasRef} aria-hidden className="sky-canvas" />
            <div ref={stillRef} aria-hidden className="sky-still">
                <canvas className="h-full" />
                <canvas />
                <canvas className="bottom-0 h-svh" />
            </div>
        </>
    );
}
