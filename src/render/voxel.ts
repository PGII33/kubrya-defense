import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial } from "three";

/** Boîte de voxels, bornes incluses : x0, x1, y0, y1, z0, z1, couleur. */
export type VoxelBox = [number, number, number, number, number, number, string];

/** Un modèle = un seul InstancedMesh, donc un seul appel de rendu. */
export function buildVoxels(boxes: VoxelBox[], size = 0.12): InstancedMesh {
  const cells = new Map<string, [number, number, number, string]>();
  for (const [x0, x1, y0, y1, z0, z1, color] of boxes)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) cells.set(`${x},${y},${z}`, [x, y, z, color]);
  const mesh = new InstancedMesh(new BoxGeometry(size, size, size), new MeshLambertMaterial(), cells.size);
  const matrix = new Matrix4();
  const color = new Color();
  let i = 0;
  for (const [x, y, z, hex] of cells.values()) {
    mesh.setMatrixAt(i, matrix.makeTranslation(x * size, (y + 0.5) * size, z * size));
    // Légère variation stable pour distinguer les cubes.
    const shade = 0.94 + (Math.abs(x * 7 + y * 13 + z * 5) % 5) * 0.025;
    mesh.setColorAt(i++, color.set(hex).multiplyScalar(shade));
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
