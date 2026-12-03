/**
 * Shrinks one .glb. Run as its own process by ModelOptimiserService, so a huge
 * model can run out of memory without taking the API down with it.
 *
 *   node model-worker.js <in.glb> <out.glb> <preview.glb>
 *
 * Node names and the node tree are left alone on purpose: the viewer reads the
 * rooms out of them, and every stop and tag was placed against that geometry.
 */
import type { Document } from '@gltf-transform/core' with { 'resolution-mode': 'import' };
import sharp from 'sharp';
import { stat } from 'node:fs/promises';

/** More than this and a phone or a headset starts dropping frames. */
const MAX_TRIANGLES = 400_000;
/** The first look while the full model is still arriving. */
const PREVIEW_TRIANGLES = 60_000;

const say = (step: string, percent: number) => process.send?.({ step, percent });
async function main() {
  const [input, output, preview] = process.argv.slice(2);
  // import(), not require: these are ES modules underneath, and the Node in our
  // image (22.11) refuses to require one. A newer Node on a laptop allows it, so
  // a plain import here works in testing and fails on the server.
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { cloneDocument, dedup, getSceneVertexCount, meshopt, prune, simplify, textureCompress, VertexCountMethod, weld } = await import('@gltf-transform/functions');
  const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await import('meshoptimizer');
  // @ts-expect-error the package ships no types
  const draco3d = (await import('draco3d')) as unknown as { default?: any; createDecoderModule?: any };
  const draco = draco3d.default ?? draco3d;
  const triangles = (doc: Document) =>
    doc.getRoot().listScenes().reduce((n, scene) => n + getSceneVertexCount(scene, VertexCountMethod.RENDER) / 3, 0);
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });

  say('Reading the model', 5);
  const doc = await io.read(input);
  // Draco files are written back with meshopt, which needs no separate decoder download.
  for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'KHR_draco_mesh_compression') ext.dispose();

  const images = async (d: Document, size: number, quality: number) =>
    d.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality }));
  const reduceTo = async (d: Document, target: number, error: number) => {
    const have = triangles(d);
    if (have > target) await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: target / have, error }));
  };

  say('Tidying up', 15);
  await doc.transform(dedup(), prune({ keepLeaves: true }));

  say('Reducing detail no screen can show', 25);
  await reduceTo(doc, MAX_TRIANGLES, 0.0005);

  const small = cloneDocument(doc);

  say('Compressing pictures', 40);
  await images(doc, 2048, 82);
  say('Compressing shapes', 65);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(output, doc);

  say('Making the quick preview', 80);
  await reduceTo(small, PREVIEW_TRIANGLES, 0.01);
  await images(small, 512, 70);
  await small.transform(prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(preview, small);

  const [a, b] = await Promise.all([stat(output), stat(preview)]);
  process.send?.({ done: true, triangles: Math.round(triangles(doc)), bytes: a.size, previewBytes: b.size });
}

main().then(() => process.exit(0), (err) => {
  process.send?.({ error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
