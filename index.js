import { AssetManager, Skeleton, AnimationState, AnimationStateData, AtlasAttachmentLoader, SkeletonJson } from "https://cdn.jsdelivr.net/npm/@esotericsoftware/spine-webgl@4.2.96/dist/iife/spine-webgl.js";

let spineContainer = null;
let canvas = null;
let gl = null;
let renderer = null;
let assetManager = null;
let skeleton = null;
let state = null;
let lastFrameTime = Date.now() / 1000;
let isEnabled = false;

const emotionMap = {
  joy: "happy_dab", happy: "victory_dance", sadness: "dramatic_flop", sad: "dramatic_flop",
  anger: "rage_spin", angry: "rage_spin", love: "heart_swoon", flirt: "heart_swoon",
  neutral: "idle_wiggle"
};

const sillyRandom = ["breakdance", "robot_glitch", "tpose_dominance", "moonwalk", "fish_flop"];

async function getModelPath() {
  const context = SillyTavern.getContext();
  const charName = context.characterId !== undefined ? context.characters[context.characterId]?.name : null;
  if (charName) {
    try {
      const res = await fetch(`/characters/${encodeURIComponent(charName)}/spine/skeleton.json`, {method: 'HEAD'});
      if (res.ok) return `/characters/${encodeURIComponent(charName)}/spine/`;
    } catch {}
  }
  const selected = extensionSettings.sillyspine?.selectedModel || '';
  return selected ? `/assets/spine/${selected}/` : '';
}

function createSpineView() {
  if (spineContainer) return;
  spineContainer = document.createElement("div");
  spineContainer.id = "spine-container";
  spineContainer.style.display = "none";
  spineContainer.innerHTML = `<canvas id="spine-canvas"></canvas><div id="spine-title">SillySpine 🦴💃</div>`;
  document.body.appendChild(spineContainer);

  canvas = document.getElementById("spine-canvas");
  const config = { alpha: true };
  gl = canvas.getContext("webgl2", config) || canvas.getContext("webgl", config);
  if (!gl) return console.error("No WebGL");

  renderer = new spine.webgl.SceneRenderer(canvas, gl);
  assetManager = new spine.webgl.AssetManager(gl);
}

async function loadModel() {
  if (!isEnabled) {
    spineContainer.style.display = "none";
    return;
  }
  const path = await getModelPath();
  if (!path) {
    spineContainer.style.display = "none";
    return;
  }
  assetManager.dispose();
  assetManager = new spine.webgl.AssetManager(gl);
  skeleton = null;
  state = null;
  assetManager.loadText(`${path}skeleton.json`);
  assetManager.loadTextureAtlas(`${path}skeleton.atlas`);
  spineContainer.style.display = "block";
  requestAnimationFrame(updateLoop);
}

function setupSkeleton() {
  try {
    const atlas = assetManager.require("skeleton.atlas");
    const loader = new AtlasAttachmentLoader(atlas);
    const json = new SkeletonJson(loader);
    const data = json.readSkeletonData(assetManager.require("skeleton.json"));
    skeleton = new Skeleton(data);
    skeleton.setToSetupPose();
    const animData = new AnimationStateData(skeleton.data);
    state = new AnimationState(animData);
    state.setAnimation(0, "idle_wiggle", true);
  } catch (e) {
    console.error("Spine load failed", e);
    spineContainer.style.display = "none";
  }
}

function updateLoop() {
  if (!assetManager.isLoadingComplete()) {
    requestAnimationFrame(updateLoop);
    return;
  }
  if (!skeleton) setupSkeleton();
  if (!skeleton) {
    requestAnimationFrame(updateLoop);
    return;
  }
  const now = Date.now() / 1000;
  const delta = now - lastFrameTime;
  lastFrameTime = now;
  resizeCanvas();
  gl.clearColor(0,0,0,0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  state.update(delta);
  state.apply(skeleton);
  skeleton.updateWorldTransform();
  renderer.draw(skeleton);
  requestAnimationFrame(updateLoop);
}

function resizeCanvas() {
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
  renderer.resize(spine.webgl.ResizeMode.Fit);
}

function playAnimation(name) {
  if (!state || !skeleton) return;
  if (skeleton.data.findAnimation(name)) {
    state.setAnimation(0, name, false);
    state.addAnimation(0, "idle_wiggle", true, 0);
  } else {
    const rand = sillyRandom[Math.floor(Math.random() * sillyRandom.length)];
    if (skeleton.data.findAnimation(rand)) state.setAnimation(0, rand, false);
  }
}

// Settings hook
$(document).on('change', '#spine-model-select', function() {
  const val = $(this).val();
  extensionSettings.sillyspine = { selectedModel: val };
  saveSettingsDebounced();
  loadModel();
});

$('#spine-refresh-models').on('click', () => location.reload());

// Enable/disable
eventSource.on(event_types.EXTENSION_SETTINGS_LOADED, () => {
  isEnabled = !!extensionSettings.sillyspine?.enabled;
  loadModel();
});

// Optional emotions & commands (same as before)
try {
  eventSource.on('classifyResult', data => {
    const emotion = (data.emotion || 'neutral').toLowerCase();
    playAnimation(emotionMap[emotion] || "idle_wiggle");
    if (Math.random() < 0.2) setTimeout(() => playAnimation(sillyRandom[Math.floor(Math.random()*sillyRandom.length)]), 1000);
  });
} catch {}
eventSource.on(event_types.CHAT_CHANGED, loadModel);
try {
  slashCommands.add("/spinedab", () => playAnimation("happy_dab"));
  // add others
} catch {}

createSpineView();
loadModel();