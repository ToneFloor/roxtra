// Drawing with plain WebGL. No library: a whole 3D engine would be fifty times this file.
import { Avatar3dError } from "./model.shared";
import type { Material } from "./obj";
import type { Scene } from "./scene";

export type M4 = Float32Array;
export const IDENT: M4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function persp(fovY: number, aspect: number, near: number, far: number): M4 {
  const t = 1 / Math.tan(fovY / 2);
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
type P3 = readonly [number, number, number];
/** From `e` to `c`, up is up. */
export function lookAt(e: P3, c: P3): M4 {
  const zl = Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) || 1, z = [(e[0] - c[0]) / zl, (e[1] - c[1]) / zl, (e[2] - c[2]) / zl] as const;
  const xl = Math.hypot(z[0], z[2]) || 1, x = [z[2] / xl, 0, -z[0] / xl] as const, y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]] as const;
  const at = (a: P3) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, at(x), at(y), at(z), 1]);
}
export const times = (m: ArrayLike<number>, v: readonly [number, number, number, number]) => [0, 1, 2, 3].map((r) => m[r]! * v[0] + m[4 + r]! * v[1] + m[8 + r]! * v[2] + m[12 + r]! * v[3]) as [number, number, number, number];

// Light: sky and ground in the world's space; one key and one cool fill light that stay with the camera, so the side you look at is always lit;
// a faint rim. Both sides of a face count, so thin cloth is right from behind. A part with a picture is Roblox's finished one: used as it is.
const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 uv;attribute vec3 col;
uniform mat4 proj;uniform mat4 view;uniform mat4 model;
varying vec3 vnw;varying vec3 vnv;varying vec3 vpos;varying vec2 vuv;varying vec3 vcol;
void main(){vec4 vp=view*(model*vec4(p,1.));vec3 nw=mat3(model)*n;vpos=vp.xyz;vnw=nw;vnv=mat3(view)*nw;vuv=uv;vcol=col;gl_Position=proj*vp;}`;
const FS = `precision mediump float;
varying vec3 vnw;varying vec3 vnv;varying vec3 vpos;varying vec2 vuv;varying vec3 vcol;
uniform sampler2D tex;uniform float useTex;uniform vec3 kd;uniform float alpha;uniform float cutoff;uniform float hl;
void main(){
 vec4 b=useTex>.5?texture2D(tex,vuv):vec4(1.);
 float a=b.a*alpha;if(a<cutoff)discard;
 vec3 N=normalize(vnv),W=normalize(vnw),V=normalize(-vpos);
 if(dot(N,V)<0.){N=-N;W=-W;}
 vec3 amb=mix(vec3(.46,.42,.40),vec3(.74,.78,.86),W.y*.5+.5);
 float key=max(dot(N,normalize(vec3(-.45,.62,.75))),0.);
 float fill=max(dot(N,normalize(vec3(.85,.12,.35))),0.);
 float rim=pow(1.-max(dot(N,V),0.),3.);
 vec3 light=amb+vec3(1.,.96,.9)*key*.62+vec3(.5,.58,.8)*fill*.2+vec3(rim*.1);
 vec3 base=useTex>.5?b.rgb:kd*vcol;
 vec3 c=mix(min(base*light*.94,vec3(1.)),vec3(1.,.97,.92),hl*.18);
 gl_FragColor=vec4(c*a,a);}`;
const SHADOW_VS = `attribute vec2 q;uniform mat4 proj;uniform mat4 view;uniform vec3 ctr;uniform vec2 rad;varying vec2 vq;
void main(){vq=q;gl_Position=proj*view*vec4(ctr.x+q.x*rad.x,ctr.y,ctr.z+q.y*rad.y,1.);}`;
const SHADOW_FS = `precision mediump float;varying vec2 vq;uniform float strength;
void main(){float d=length(vq);float a=(1.-smoothstep(.1,1.,d));a*=a*strength;gl_FragColor=vec4(0.,0.,0.,a);}`;

type GL = WebGLRenderingContext | WebGL2RenderingContext;
type Uniforms = Record<string, WebGLUniformLocation | null>;
function program(gl: GL, vs: string, fs: string, attribs: readonly string[], uniforms: readonly string[]): { p: WebGLProgram; u: Uniforms } {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Avatar3dError("nowebgl", "shader link failed");
  return { p, u: Object.fromEntries(uniforms.map((n) => [n, gl.getUniformLocation(p, n)])) };
}

export type View = { proj: M4; view: M4; /** The ground shadow. */ at: P3; radius: readonly [number, number]; strength: number; moved: ReadonlyMap<string, M4>; lit: string | null };
type Draw = { buf: WebGLBuffer; col: WebGLBuffer | null; count: number; mat: Material; tex: WebGLTexture | null; mid: P3; clear: boolean; group: string };

export function openGl(canvas: HTMLCanvasElement): GL | null {
  const o: WebGLContextAttributes = { antialias: true, alpha: true, premultipliedAlpha: true, depth: true };
  return canvas.getContext("webgl2", o) ?? canvas.getContext("webgl", o);
}
/** Puts the model on the graphics card. Call it again after the card lost it. */
export function makePainter(gl: GL, scene: Scene): (v: View) => void {
  const main = program(gl, VS, FS, ["p", "n", "uv", "col"], ["proj", "view", "model", "tex", "useTex", "kd", "alpha", "cutoff", "hl"]);
  const shadow = program(gl, SHADOW_VS, SHADOW_FS, ["q"], ["proj", "view", "ctr", "rad", "strength"]);
  const v2 = "texStorage2D" in gl, max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, pot = (n: number) => Math.min(max, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic"), textures = new Map<string, WebGLTexture>();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  for (const [name, img] of scene.images) {
    let src: ImageBitmap | HTMLCanvasElement = img;
    const w = v2 ? Math.min(max, img.width) : pot(img.width), hh = v2 ? Math.min(max, img.height) : pot(img.height); // WebGL 1 repeats powers of two only
    if (w !== img.width || hh !== img.height) { src = document.createElement("canvas"); src.width = w; src.height = hh; src.getContext("2d")?.drawImage(img, 0, 0, w, hh); }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    textures.set(name, t);
  }
  const buffer = (data: Float32Array) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data as BufferSource, gl.STATIC_DRAW); return b; };
  const draws = scene.mesh.batches.map((b): Draw => {
    const mat = scene.mats.get(b.material) ?? { kd: [0.8, 0.8, 0.8], d: 1 }, mid: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < b.count; i++) for (let k = 0; k < 3; k++) mid[k]! += b.data[i * 8 + k]! / b.count;
    return { buf: buffer(b.data), col: b.colors ? buffer(b.colors) : null, count: b.count, mat, tex: (mat.map && textures.get(mat.map)) || null, mid, clear: mat.d < 0.99, group: b.group ?? "" };
  });
  const solid = draws.filter((d) => !d.clear), clear = draws.filter((d) => d.clear), quad = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);

  return ({ proj, view, at, radius, strength, moved, lit }) => {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const { p, u } of [shadow, main]) { gl.useProgram(p); gl.uniformMatrix4fv(u.proj!, false, proj); gl.uniformMatrix4fv(u.view!, false, view); }
    gl.useProgram(shadow.p);
    gl.uniform3f(shadow.u.ctr!, ...at); gl.uniform2f(shadow.u.rad!, ...radius); gl.uniform1f(shadow.u.strength!, strength);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    for (let i = 0; i < 4; i++) if (i) gl.disableVertexAttribArray(i); else gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.useProgram(main.p);
    gl.uniform1i(main.u.tex!, 0);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    const depth = (d: Draw) => view[2]! * d.mid[0] + view[6]! * d.mid[1] + view[10]! * d.mid[2]; // see-through parts last, far ones first
    for (const d of [...solid, ...clear.sort((a, b) => depth(a) - depth(b))]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, d.buf);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      if (d.col) { gl.enableVertexAttribArray(3); gl.bindBuffer(gl.ARRAY_BUFFER, d.col); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0); } else { gl.disableVertexAttribArray(3); gl.vertexAttrib3f(3, 1, 1, 1); }
      gl.uniform3fv(main.u.kd!, d.mat.kd); gl.uniform1f(main.u.alpha!, d.mat.d); gl.uniform1f(main.u.cutoff!, d.clear ? 0.02 : 0.5); gl.uniform1f(main.u.useTex!, d.tex ? 1 : 0);
      gl.uniformMatrix4fv(main.u.model!, false, moved.get(d.group) ?? IDENT); gl.uniform1f(main.u.hl!, d.group === lit ? 1 : 0);
      gl.bindTexture(gl.TEXTURE_2D, d.tex);
      gl.depthMask(!d.clear);
      gl.drawArrays(gl.TRIANGLES, 0, d.count);
    }
    gl.depthMask(true);
  };
}
