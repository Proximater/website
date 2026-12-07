// Optimises the images in the built site (dist/) and rewrites references to them.
//
// - Opaque PNG/JPEG (screenshots, photos, slides) -> WebP, scaled down to fit maxWidth x maxHeight.
// - PNGs with real transparency -> WebP with the same pixel size and an exact alpha channel.
//   Pictures (the phone mock-ups, with screenshots inside) are compressed lossily, which makes
//   them several times smaller; flat graphics (logos, badges, backgrounds) stay pixel-identical.
// - Images used for link previews (og:image, twitter:image) and icons (<link rel="…icon">) are
//   left untouched: not every crawler reads WebP, and iOS wants PNG home-screen icons.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { findRefs, listFiles, resolveRef } from "./asset-refs.js";

export const IMAGE_DEFAULTS = {
  quality: 85, // WebP quality for opaque images and for transparent pictures
  maxWidth: 2560, // enough for a full-width retina banner
  maxHeight: 2000, // enough for a tall phone screenshot on a retina screen
  minSavings: 0.1, // keep the original unless WebP is at least 10% smaller
  // A transparent image is treated as a picture (lossy) when its lossless WebP is at least this
  // big and its lossy WebP is under half that size; graphics compress well losslessly anyway.
  pictureMinBytes: 32 * 1024,
  exclude: [], // site-relative paths or RegExps to leave untouched
};

/** Vite plugin: optimises the images in the build output once the bundle is written. */
export function imageOptimizer(options = {}) {
  let outDir;
  let logger;
  return {
    name: "optimize-images",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      logger = config.logger;
    },
    async closeBundle() {
      await optimizeImages(outDir, { ...options, logger });
    },
  };
}

export async function optimizeImages(outDir, options = {}) {
  const { logger = console, ...rest } = options;
  const opts = { ...IMAGE_DEFAULTS, ...rest };
  const files = listFiles(outDir);
  const texts = files.filter((f) => /\.(html|css|js)$/i.test(f));
  const keepFormat = findKeepFormatImages(outDir, texts, files);
  const taken = new Set(files);
  const renames = new Map();
  const report = [];

  for (const file of files.filter((f) => /\.(png|jpe?g)$/i.test(f))) {
    const excluded = opts.exclude.some((e) => (e instanceof RegExp ? e.test(file) : e === file));
    if (excluded || keepFormat.has(file)) continue;

    const abs = path.join(outDir, file);
    const input = fs.readFileSync(abs);
    const target = file.replace(/\.(png|jpe?g)$/i, ".webp");
    if (taken.has(target)) {
      logger.warn(`  images: skipped ${file}, ${target} already exists`);
      continue;
    }
    const result = (await isTransparent(input)) ? await transparentToWebp(input, opts) : await toWebp(input, opts);
    if (!result) continue;
    const { output, how } = result;

    fs.writeFileSync(path.join(outDir, target), output);
    if (target !== file) {
      fs.unlinkSync(abs);
      taken.add(target);
      renames.set(file, target);
    }
    report.push({ file, target, how, before: input.length, after: output.length });
  }

  rewriteRefs(outDir, texts, renames);
  logReport(report, logger);
}

async function isTransparent(input) {
  const { hasAlpha } = await sharp(input).metadata();
  if (!hasAlpha) return false;
  const { channels } = await sharp(input).stats();
  return channels[channels.length - 1].min < 255;
}

// Transparent images keep their size and their alpha channel exactly (lossless alpha).
async function transparentToWebp(input, opts) {
  const image = sharp(input).keepIccProfile();
  const [lossless, lossy] = await Promise.all([
    image.clone().webp({ lossless: true, effort: 6 }).toBuffer(),
    image.clone().webp({ quality: opts.quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer(),
  ]);
  const picture = lossless.length >= opts.pictureMinBytes && lossy.length < lossless.length / 2;
  const output = picture ? lossy : lossless;
  if (output.length > input.length * (1 - opts.minSavings)) return null;
  return { output, how: picture ? "lossy, transparent" : "lossless" };
}

async function toWebp(input, opts) {
  const output = await sharp(input)
    .autoOrient()
    .resize({ width: opts.maxWidth, height: opts.maxHeight, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .keepIccProfile()
    .webp({ quality: opts.quality, effort: 6, smartSubsample: true })
    .toBuffer();
  return output.length <= input.length * (1 - opts.minSavings) ? { output, how: "lossy" } : null;
}

// Crawlers don't all accept WebP, so og:image / twitter:image files keep their format. So do
// icons (<link rel="icon">, rel="apple-touch-icon" and the like): iOS wants PNG home-screen icons.
function findKeepFormatImages(outDir, texts, files) {
  const found = new Set();
  const fullAddressPaths = [];
  for (const file of texts.filter((f) => f.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(outDir, file), "utf8");
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
      if (!/(?:property|name)\s*=\s*["'](?:og|twitter):image/i.test(tag)) continue;
      const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      if (!content) continue;
      if (/^[a-z]+:|^\/\//i.test(content)) fullAddressPaths.push(decodeURIComponent(new URL(content, "https://x").pathname));
      else found.add(resolveRef(content, file));
    }
    for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
      if (!/\brel\s*=\s*["'][^"']*icon/i.test(tag)) continue;
      const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      if (href && !/^[a-z]+:|^\/\//i.test(href)) found.add(resolveRef(href, file));
    }
  }
  // A full address (https://site/images/website.jpg, as build/language-pages.js writes) is the
  // output file its path ends with, wherever the site root is.
  for (const file of files) if (fullAddressPaths.some((p) => p.endsWith("/" + file))) found.add(file);
  return found;
}

function rewriteRefs(outDir, texts, renames) {
  if (!renames.size) return;
  for (const file of texts) {
    const abs = path.join(outDir, file);
    const text = fs.readFileSync(abs, "utf8");
    let out = "";
    let last = 0;
    for (const ref of findRefs(text)) {
      if (!renames.has(resolveRef(ref.value, file))) continue;
      out += text.slice(last, ref.start) + ref.value.replace(/\.(png|jpe?g)$/i, ".webp");
      last = ref.end;
    }
    if (last) fs.writeFileSync(abs, out + text.slice(last));
  }
}

function logReport(report, logger) {
  const kb = (n) => `${Math.round(n / 1024)} kB`;
  for (const r of report) {
    logger.info(`  images: ${r.file} -> ${path.posix.basename(r.target)} (${r.how})  ${kb(r.before)} -> ${kb(r.after)}`);
  }
  const before = report.reduce((n, r) => n + r.before, 0);
  const after = report.reduce((n, r) => n + r.after, 0);
  logger.info(`images: optimised ${report.length} files, ${kb(before)} -> ${kb(after)}`);
}
