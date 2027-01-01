interface EngineComparison {
  readonly name: string;
  readonly url?: string;
  readonly maintainerLicense: string;
  readonly stars: string;
  readonly techStack: string;
  readonly standout: string;
}

interface AgentStarter {
  readonly name: string;
  readonly url: string;
  readonly stars: string;
  readonly focus: string;
}

export const ENGINE_COMPARISONS: readonly EngineComparison[] = [
  {
    name: "greyboxed",
    maintainerLicense: "MIT template",
    stars: "main @ 68ea521",
    techStack: "Three.js WebGPU/WebGL2 + Rapier3D deterministic + @ui-sdk/web",
    standout:
      "8 ast-grep rules, golden replays, live Ghost Diff, 60 Hz GGPO rollback, ZzFX audio, DCC round-trip",
  },
  {
    name: "PlayCanvas",
    url: "https://github.com/playcanvas/engine",
    maintainerLicense: "Snap · MIT",
    stars: "~17.7k",
    techStack: "WebGPU + WebGL2 + visual editor",
    standout: "Official editor-mcp-server and AI skills",
  },
  {
    name: "Babylon.js",
    url: "https://github.com/BabylonJS/Babylon.js",
    maintainerLicense: "Microsoft · Apache-2.0",
    stars: "~26.8k",
    techStack: "WebGPU + WebGL2 (v9.0) + Havok WASM SIMD",
    standout: "Built-in Inspector, enterprise stability, batteries included",
  },
  {
    name: "Three.js + R3F / pmndrs",
    url: "https://github.com/pmndrs/react-three-fiber",
    maintainerLicense: "Community · MIT",
    stars: "~123.7k / ~34.8k",
    techStack: "WebGPU + TSL + WebGL2 (React)",
    standout: "Largest web 3D ecosystem and example library",
  },
  {
    name: "Threlte",
    url: "https://github.com/threlte/threlte",
    maintainerLicense: "Community · MIT",
    stars: "~3.4k",
    techStack: "Three.js (Svelte)",
    standout: "Declarative Svelte 3D ergonomics",
  },
  {
    name: "TresJS",
    url: "https://github.com/Tresjs/tres",
    maintainerLicense: "Community · MIT",
    stars: "~3.8k",
    techStack: "Three.js (Vue)",
    standout: "Declarative Vue 3D ergonomics",
  },
  {
    name: "Needle Engine",
    url: "https://needle.tools",
    maintainerLicense: "Proprietary (Pro €49/mo)",
    stars: "Commercial",
    techStack: "Three.js + Unity/Blender export",
    standout: "Author in Unity/Blender, deploy lightweight web bundles",
  },
  {
    name: "Wonderland Engine",
    url: "https://wonderlandengine.com",
    maintainerLicense: "Proprietary (10% >$120k)",
    stars: "Commercial",
    techStack: "Custom WASM WebGL2/WebGPU",
    standout: "High-efficiency WebXR / VR runtime",
  },
  {
    name: "Rogue Engine",
    url: "https://rogueengine.io",
    maintainerLicense: "Proprietary",
    stars: "Commercial",
    techStack: "Three.js visual editor",
    standout: "Unity-like editor layered on Three.js",
  },
  {
    name: "Bevy",
    url: "https://github.com/bevyengine/bevy",
    maintainerLicense: "MIT / Apache-2.0",
    stars: "~51k",
    techStack: "Rust/WASM (wgpu) + avian3d",
    standout: "ECS + bevy_ggrs rollback netcode",
  },
  {
    name: "Godot 4",
    url: "https://github.com/godotengine/godot",
    maintainerLicense: "MIT",
    stars: "~123k",
    techStack: "WebGL2 export / WebGPU experimental",
    standout: "Full traditional indie engine & editor",
  },
];

export const AGENT_STARTERS: readonly AgentStarter[] = [
  {
    name: "bandinopla/threejs-agent-game-starter",
    url: "https://github.com/bandinopla/threejs-agent-game-starter",
    stars: "Emerging",
    focus: "Agent-oriented Three.js starter",
  },
  {
    name: "JarSeal/aekasha-js",
    url: "https://github.com/JarSeal/aekasha-js",
    stars: "Emerging",
    focus: "SharedArrayBuffer + Rapier + ECS",
  },
  {
    name: "ryanfitzpatrickio/threejs-playground",
    url: "https://github.com/ryanfitzpatrickio/threejs-playground",
    stars: "Emerging",
    focus: "Fixed-step / determinism verification",
  },
  {
    name: "vibe-stack/ggez",
    url: "https://github.com/vibe-stack/ggez",
    stars: "~237",
    focus: "Rapid AI-assisted 3D scaffold",
  },
  {
    name: "instructa/viber3d",
    url: "https://github.com/instructa/viber3d",
    stars: "Emerging",
    focus: "Vibe-coding 3D web game starter",
  },
  {
    name: "jonit-dev/vibe-coder-3d",
    url: "https://github.com/jonit-dev/vibe-coder-3d",
    stars: "~54",
    focus: "Lightweight AI 3D template",
  },
  {
    name: "chongdashu/vibejam-starter-pack",
    url: "https://github.com/chongdashu/vibejam-starter-pack",
    stars: "Emerging",
    focus: "Game-jam starter kit",
  },
  {
    name: "majidmanzarpour/vibe-coding-starter-pack-3d-multiplayer",
    url: "https://github.com/majidmanzarpour/vibe-coding-starter-pack-3d-multiplayer",
    stars: "Emerging",
    focus: "3D multiplayer vibe-coding starter",
  },
];
