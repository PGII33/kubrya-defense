import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { PIP } from "./render/models";
import { buildVoxels } from "./render/voxel";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new Scene();
scene.background = new Color("#7fa6cf");
scene.add(new HemisphereLight("#ffffff", "#5d7a6a", 2));
const sun = new DirectionalLight("#fff0d0", 2.5);
sun.position.set(-4, 8, 6);
sun.castShadow = true;
scene.add(sun);
scene.add(buildVoxels([[-14, 14, -2, -1, -14, 14, "#6fae5a"], [-11, 11, -4, -3, -11, 11, "#8a6a4e"], [-7, 7, -7, -5, -7, 7, "#73563f"]]));
const pip = buildVoxels(PIP);
scene.add(pip);

const camera = new PerspectiveCamera(35, 1, 0.1, 100);
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const distance = w < h ? 1.6 : 1;
  camera.position.set(0, 3.4 * distance, 7.5 * distance);
  camera.lookAt(0, 0.9, 0);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
renderer.setAnimationLoop((time) => {
  pip.rotation.y = Math.sin(time / 1400) * 0.6;
  renderer.render(scene, camera);
});
