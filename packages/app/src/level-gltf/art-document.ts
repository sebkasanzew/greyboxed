import {
  type Buffer,
  Document,
  type Material,
  type Node,
  type Primitive,
} from "@gltf-transform/core";

function cloneMaterial(doc: Document, srcMat: Material): Material {
  return doc
    .createMaterial(srcMat.getName())
    .setBaseColorFactor([...srcMat.getBaseColorFactor()])
    .setMetallicFactor(srcMat.getMetallicFactor())
    .setRoughnessFactor(srcMat.getRoughnessFactor())
    .setEmissiveFactor([...srcMat.getEmissiveFactor()])
    .setAlphaMode(srcMat.getAlphaMode())
    .setDoubleSided(srcMat.getDoubleSided());
}

function clonePrimitive(doc: Document, buffer: Buffer, srcPrim: Primitive): Primitive {
  const dstPrim = doc.createPrimitive().setMode(srcPrim.getMode());
  for (const semantic of srcPrim.listSemantics()) {
    const srcAcc = srcPrim.getAttribute(semantic);
    const arr = srcAcc?.getArray();
    if (!srcAcc || !arr) continue;
    dstPrim.setAttribute(
      semantic,
      doc
        .createAccessor(srcAcc.getName())
        .setType(srcAcc.getType())
        .setArray(arr.slice())
        .setBuffer(buffer),
    );
  }
  const srcIdx = srcPrim.getIndices();
  const idxArr = srcIdx?.getArray();
  if (srcIdx && idxArr) {
    dstPrim.setIndices(
      doc
        .createAccessor(srcIdx.getName())
        .setType("SCALAR")
        .setArray(idxArr.slice())
        .setBuffer(buffer),
    );
  }
  const srcMat = srcPrim.getMaterial();
  if (srcMat) {
    dstPrim.setMaterial(cloneMaterial(doc, srcMat));
  }
  return dstPrim;
}

export function buildArtDocument(artNodes: readonly Node[]): Document | undefined {
  if (artNodes.length === 0) {
    return undefined;
  }
  const artDoc = new Document();
  artDoc.getRoot().getAsset().generator = "greyboxed-level-compiler/1.0";
  const buffer = artDoc.createBuffer("art");
  const scene = artDoc.createScene("ArtScene");
  artDoc.getRoot().setDefaultScene(scene);

  for (const srcNode of artNodes) {
    const srcMesh = srcNode.getMesh();
    if (srcMesh === null) continue;
    const dstMesh = artDoc.createMesh(srcMesh.getName() || srcNode.getName());
    for (const srcPrim of srcMesh.listPrimitives()) {
      dstMesh.addPrimitive(clonePrimitive(artDoc, buffer, srcPrim));
    }
    scene.addChild(
      artDoc
        .createNode(srcNode.getName())
        .setMesh(dstMesh)
        .setTranslation([...srcNode.getWorldTranslation()])
        .setRotation([...srcNode.getWorldRotation()])
        .setScale([...srcNode.getWorldScale()]),
    );
  }
  return artDoc;
}
