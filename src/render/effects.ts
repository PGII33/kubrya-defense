import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Scene } from "three";

interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; gravity: number }
const MAX = 900;

/** Petits cubes éphémères, tous dessinés en un seul appel. */
export class Effects {
  private particles: (Particle | null)[] = Array(MAX).fill(null);
  private next = 0;
  private mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), MAX);
  private matrix = new Matrix4();
  private color = new Color();

  constructor(scene: Scene) {
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, this.matrix);
      this.mesh.setColorAt(i, this.color);
    }
    scene.add(this.mesh);
  }

  private add(color: string, particle: Particle) {
    this.particles[this.next] = particle;
    this.mesh.setColorAt(this.next, this.color.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
    this.next = (this.next + 1) % MAX;
  }

  burst(x: number, y: number, z: number, colors: string[], count: number, force = 1.6, size = 0.09) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = force * (0.4 + Math.random() * 0.6);
      const life = 0.35 + Math.random() * 0.35;
      this.add(colors[i % colors.length]!, {
        x, y, z, vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed, vy: force * (0.8 + Math.random()),
        life, max: life, size: size * (0.7 + Math.random() * 0.6), gravity: 7,
      });
    }
  }

  /** Feu d'artifice : une boule d'étincelles qui retombent lentement. */
  bloom(x: number, y: number, z: number, colors: string[], count: number, force: number, size = 0.12, life = 0.9) {
    for (let i = 0; i < count; i++) {
      const up = 1 - (2 * (i + 0.5)) / count;
      const flat = Math.sqrt(1 - up * up);
      const angle = i * 2.4;
      const speed = force * (0.85 + Math.random() * 0.3);
      const time = life * (0.7 + Math.random() * 0.3);
      this.add(colors[i % colors.length]!, { x, y, z, vx: Math.cos(angle) * flat * speed, vy: up * speed, vz: Math.sin(angle) * flat * speed, life: time, max: time, size, gravity: 1.6 });
    }
  }
  /** Fusée : quelques cubes qui montent à la même hauteur, l'un derrière l'autre. */
  rocket(x: number, y: number, z: number, height: number, time: number, colors: string[]) {
    colors.forEach((color, i) => this.add(color, { x, y: y - i * 0.13, z, vx: 0, vz: 0, vy: height / time, life: time, max: time * 0.5, size: 0.15 - i * 0.03, gravity: 0 }));
  }

  /** Anneau de spores qui s'étend jusqu'à la portée réelle de l'onde. */
  ring(x: number, y: number, z: number, radius: number, colors: string[], life = 0.45, inward = false) {
    const count = Math.round(12 + radius * 4);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.add(colors[i % colors.length]!, {
        x: inward ? x + Math.cos(angle) * radius : x, y, z: inward ? z + Math.sin(angle) * radius : z,
        vx: ((Math.cos(angle) * radius) / life) * (inward ? -1 : 1), vz: ((Math.sin(angle) * radius) / life) * (inward ? -1 : 1), vy: 0, life, max: life, size: 0.12, gravity: 0,
      });
    }
  }

  /** Vapeur ou spores qui montent lentement dans un cercle. */
  cloud(x: number, y: number, z: number, radius: number, colors: string[], count: number, life: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const far = Math.sqrt(Math.random()) * radius * 0.8;
      const time = life * (0.6 + Math.random() * 0.4);
      this.add(colors[i % colors.length]!, {
        x: x + Math.cos(angle) * far, y: y * Math.random(), z: z + Math.sin(angle) * far, vx: 0, vz: 0, vy: 0.5 + Math.random() * 0.6, life: time, max: time, size: 0.09 + Math.random() * 0.08, gravity: 0,
      });
    }
  }

  /** Flocons qui tombent dans un cercle. */
  snow(x: number, z: number, radius: number, colors: string[], count: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const far = Math.sqrt(Math.random()) * radius;
      const life = 0.6 + Math.random() * 0.4;
      this.add(colors[i % colors.length]!, { x: x + Math.cos(angle) * far, y: 1.5 + Math.random() * 0.4, z: z + Math.sin(angle) * far, vx: 0.2, vz: 0, vy: -1.8, life, max: life, size: 0.1, gravity: 0 });
    }
  }

  /** Un cube laissé derrière un projectile. */
  trail(x: number, y: number, z: number, color: string) {
    this.add(color, { x, y, z, vx: 0, vz: 0, vy: 0.15, life: 0.3, max: 0.3, size: 0.09, gravity: 0 });
  }

  clear() {
    for (const particle of this.particles) if (particle) particle.life = 0;
    this.update(0);
  }

  update(dt: number) {
    let changed = false;
    this.particles.forEach((p, i) => {
      if (!p) return;
      changed = true;
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const size = p.life > 0 ? p.size * Math.min(1, (p.life / p.max) * 2) : 0;
      this.matrix.makeScale(size, size, size).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(i, this.matrix);
      if (p.life <= 0) this.particles[i] = null;
    });
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
