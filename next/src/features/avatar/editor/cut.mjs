// Cuts the roavatar-renderer package (GPL-3.0) for the full editor, at build time. The package is one 2.8 MB file with its own three.js inside.
//   "roavatar-renderer" and "three" -> the same three.js, for the engine and for us
//   "rx:effects"                    -> ambient occlusion, bloom and edge smoothing: loaded only while "effects" is on
//   gone                            -> the model exporter: no tool uses it
//   its worker source               -> a file of its own: the extension's rules refuse a worker made from text
// Everything is found by name or by the package's own section lines. When something is not where it was, the build stops: never guess here.
import fs from "node:fs";
import path from "node:path";

export const VERSION = "1.11.1";
/** The parts of three.js our own code uses, and what the package calls them inside (it has a Vector3 of its own). */
export const THREE = { Color: "Color", Euler: "Euler", Matrix4: "Matrix4", Quaternion: "Quaternion", Vector3: "Vector3$1" };

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TOP = /^(?:var|let|const|class|function|async function|function\*) ?([A-Za-z_$][\w$]*)(?=\s*[=;(,{]| extends )/gm; // shader text also starts lines with "const vec2 x"
const names = (code) => [...code.matchAll(TOP)].map((m) => m[1]);
const words = (code) => new Set(code.match(/[A-Za-z_$][\w$]*/g));

/** Pure: the package's text in, our files out. */
export function cut(source) {
  let code = source.replace(/\r\n/g, "\n");
  const stop = (what) => { throw new Error(`roavatar-renderer: ${what} is not where it was. Look at editor/cut.mjs before you change the version.`); };
  const once = (from, to, what) => { const i = code.indexOf(from); if (i < 0 || code.indexOf(from, i + 1) >= 0) stop(what); code = code.slice(0, i) + to + code.slice(i + from.length); };
  /** Take the text from line `from` up to line `to` (both start a line, both exactly once). */
  const take = (from, to) => {
    const a = code.indexOf("\n" + from) + 1, b = code.indexOf("\n" + to, a) + 1;
    if (!a || !b || code.indexOf("\n" + from, a) >= 0) stop(JSON.stringify(from));
    const part = code.slice(a, b);
    code = code.slice(0, a) + code.slice(b);
    return part;
  };

  // the worker
  const w = /\nvar jsContent = ("(?:[^"\\]|\\.)*");\n/.exec(code);
  if (!w) stop("the worker");
  const worker = JSON.parse(w[1].replace(/\t/g, "\\t").replace(/\\'/g, "'"));
  once(w[1], '""', "the worker");

  // the exporter
  take("// node_modules/three/examples/jsm/exporters/GLTFExporter.js", "// src/code/render/textureManager.ts");
  code = code.replace(/new GLTFExporter\(\)\.parse\(/g, "noExporter(") + "\nfunction noExporter(a, b, no) { no(new Error(\"The exporter is not part of this build\")); }\n";

  // the effects: the two places that make them ask EFFECTS instead
  const pass = "$87431ee93b037844$export$2489f9981ab0fa82", size = "FLAGS.POST_PROCESSING_IS_DOUBLE_SIZE ? 840 : 420", bloom = (t) => `SMAAEffect({ preset: SMAAPreset.ULTRA }), new BloomEffect({
${t}	blendFunction: BlendFunction.ADD,
${t}	mipmapBlur: true,
${t}	luminanceThreshold: .95,
${t}	luminanceSmoothing: .2,
${t}	intensity: .5,
${t}	radius: .5
${t}}));`;
  once(`new ${pass}(this.scene, this.camera, ${size}, ${size})`, `EFFECTS.occlusion(this.scene, this.camera, ${size})`, "the first occlusion pass");
  once(`new ${pass}(renderScene.scene, renderScene.camera, ${size}, ${size})`, `EFFECTS.occlusion(renderScene.scene, renderScene.camera, ${size})`, "the second occlusion pass");
  once(`new EffectPass(this.camera, new ${bloom("\t\t")}`, "EFFECTS.bloom(this.camera);", "the first bloom pass");
  once(`new EffectPass(renderScene.camera, new ${bloom("\t\t\t")}`, "EFFECTS.bloom(renderScene.camera);", "the second bloom pass");
  once("\n		if (!this.effectComposer) return;\n		this.hasPostProcessing = true;", "\n		if (!this.effectComposer || !EFFECTS.occlusion) return;\n		this.hasPostProcessing = true;", "addPostProcessing");
  once("static createEffectComposer(renderScene = RBXRenderer.firstScene, includePostProcessing = true) {", "static createEffectComposer(renderScene = RBXRenderer.firstScene, includePostProcessing = true) {\n		includePostProcessing &&= !!EFFECTS.occlusion;", "createEffectComposer");
  const effects = take("var KernelSize = ", "var ShaderPass = ") + take("var EdgeDetectionMode = ", "var effect_default = ") + take("// node_modules/n8ao/dist/N8AO.js", "// src/code/render/rendererScene.ts");
  code += "\nvar EFFECTS = {};\n";

  const mine = names(effects), left = words(code), lost = mine.filter((n) => left.has(n) && new RegExp(`(?<![.\\w$"'])${esc(n)}(?![\\w$"']|\\s*:)`).test(code.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").replace(/\nexport \{[^}]*\};/g, "")));
  if (lost.length) stop(`the engine still uses ${lost.join(", ")}; that`);
  const used = words(effects), own = new Set(mine), needed = [...new Set(names(code))].filter((n) => used.has(n) && !own.has(n));

  // what we and the effects need besides the package's own list
  const list = /\nexport \{([^}]*)\};/.exec(code) ?? stop("the export list"), out = new Set(list[1].split(",").map((s) => s.trim().split(" as ").pop())), all = new Set(names(code));
  for (const n of Object.values(THREE)) if (!all.has(n)) stop(`three's ${n}`);
  code += `\nexport { ${[...new Set([...Object.values(THREE), ...needed, "EFFECTS"])].filter((n) => !out.has(n)).join(", ")} };\n`;
  return {
    engine: code, worker, three: `export { ${Object.entries(THREE).map(([as, n]) => n === as ? n : `${n} as ${as}`).join(", ")} } from "roavatar-renderer";`,
    effects: `import { ${needed.join(", ")}, EFFECTS } from "roavatar-renderer";\n${effects}
export function install() {
	EFFECTS.occlusion = (scene, camera, size) => new ${pass}(scene, camera, size, size);
	EFFECTS.bloom = (camera) => new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.ULTRA }), new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: .95, luminanceSmoothing: .2, intensity: .5, radius: .5 }));
}\n`,
  };
}

/** @param {string} root the repo */
export function readRenderer(root) {
  const dir = path.join(root, "node_modules/roavatar-renderer"), { version } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  if (version !== VERSION) throw new Error(`roavatar-renderer is ${version}. editor/cut.mjs knows ${VERSION}: check every cut, then change VERSION.`);
  return { dir, ...cut(fs.readFileSync(path.join(dir, "dist/index.js"), "utf8")) };
}
export const cutPlugin = (r) => ({ name: "cut-renderer", setup(b) {
  b.onResolve({ filter: /^(roavatar-renderer|three|rx:effects)$/ }, (a) => ({ path: { "rx:effects": "effects", three: "three" }[a.path] ?? "engine", namespace: "renderer" }));
  b.onLoad({ filter: /.*/, namespace: "renderer" }, (a) => ({ contents: r[a.path], loader: "js", resolveDir: r.dir }));
} });
