import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial } from "three";

/** Boîte de voxels, bornes incluses : x0, x1, y0, y1, z0, z1, couleur. */
export type VoxelBox = [number, number, number, number, number, number, string];

/** Ellipsoïde de voxels. */
export function ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: string): VoxelBox[] {
  const boxes: VoxelBox[] = [];
  for (let x = Math.ceil(cx - rx); x <= cx + rx; x++)
    for (let y = Math.ceil(cy - ry); y <= cy + ry; y++)
      for (let z = Math.ceil(cz - rz); z <= cz + rz; z++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1) boxes.push([x, x, y, y, z, z, color]);
  return boxes;
}

/** Modèle prêt à être affiché plusieurs fois : la mémoire est partagée entre les copies. */
export interface VoxelModel {
  geometry: BoxGeometry;
  matrices: InstancedBufferAttribute;
  colors: InstancedBufferAttribute;
  count: number;
}

/** fromAbove : jamais vu du dessous, donc les cubes visibles seulement par en bas sont retirés. */
export function bakeModel(boxes: VoxelBox[], size: number, fromAbove = false): VoxelModel {
  const cells = new Map<string, [number, number, number, string]>();
  for (const [x0, x1, y0, y1, z0, z1, color] of boxes)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) cells.set(`${x},${y},${z}`, [x, y, z, color]);
  const hidden = ([x, y, z]: [number, number, number, string]) =>
    cells.has(`${x + 1},${y},${z}`) && cells.has(`${x - 1},${y},${z}`) && cells.has(`${x},${y + 1},${z}`)
    && (fromAbove || cells.has(`${x},${y - 1},${z}`)) && cells.has(`${x},${y},${z + 1}`) && cells.has(`${x},${y},${z - 1}`);
  const visible = [...cells.values()].filter((cell) => !hidden(cell));
  const matrices = new InstancedBufferAttribute(new Float32Array(visible.length * 16), 16);
  const colors = new InstancedBufferAttribute(new Float32Array(visible.length * 3), 3);
  const matrix = new Matrix4();
  const color = new Color();
  visible.forEach(([x, y, z, hex], i) => {
    matrix.makeTranslation(x * size, (y + 0.5) * size, z * size).toArray(matrices.array, i * 16);
    // Légère variation stable pour distinguer les cubes.
    const shade = 0.94 + (Math.abs(x * 7 + y * 13 + z * 5) % 5) * 0.025;
    color.set(hex).multiplyScalar(shade).toArray(colors.array, i * 3);
  });
  return { geometry: new BoxGeometry(size, size, size), matrices, colors, count: visible.length };
}

/** Un modèle = un seul InstancedMesh, donc un seul appel de rendu. */
export function meshOf(model: VoxelModel): InstancedMesh<BoxGeometry, MeshLambertMaterial> {
  const mesh = new InstancedMesh(model.geometry, new MeshLambertMaterial(), 0);
  mesh.instanceMatrix = model.matrices;
  mesh.instanceColor = model.colors;
  mesh.count = model.count;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
