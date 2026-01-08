// Dynamically load Spine WebGL runtime (IIFE)
let spineLoaded = false;
const spineScript = document.createElement('script');
spineScript.src = 'https://cdn.jsdelivr.net/npm/@esotericsoftware/spine-webgl@4.2.96/dist/iife/spine-webgl.js';
spineScript.onload = () => {
  spineLoaded = true;
  console.log("SillySpine: Runtime loaded!");
  initSillySpine();
};
spineScript.onerror = () => console.error("SillySpine: Runtime load failed");
document.head.appendChild(spineScript);

let spineContainer = null;
let canvas = null;
let gl = null;
let renderer = null;
let assetManager = null;
let skeleton = null;
let state = null;
let lastFrameTime = Date.now() / 1000;

const MODULE_NAME = 'sillyspine';
const defaultSettings = {
  enabled: false,
  selectedModel: ''
};

let extensionSettings = {};
let saveSettingsDebounced = () => {};

const emotionMap = {
  joy: "happy_dab", happy: "victory_dance", sadness: "dramatic_flop", sad: "dramatic_flop",
  anger: "rage_spin", angry: "rage_spin", love: "heart_swoon", flirt: "heart_swoon",
  neutral: "idle_wiggle"
};

const sillyRandom = ["breakdance", "robot_glitch", "tpose_dominance", "moonwalk", "fish_flop"];

function initSillySpine() {
  if (!spineLoaded || !window.spine) return console.error("Spine not available");

  const context = SillyTavern.getContext();
  ({ extensionSettings, saveSettingsDebounced } = context);

  // Initialize settings under our module name
  if (!extensionSettings[MODULE_NAME]) {
    extensionSettings[MODULE_NAME] = { ...defaultSettings };
  }

  const settings = extensionSettings[MODULE_NAME];
  const { eventSource, event_types } = context;

  createSpineView();

  // Settings UI handlers
  $(document).on('input', '#spine-model-input', function() {
    settings.selectedModel = $(this).val().trim();
    saveSettingsDebounced();
  });

  $('#spine-save-model').on('click', () => {
    loadModel();
  });

  // Chat changed
  eventSource.on(event_types.CHAT_CHANGED, loadModel);

  // Classify emotions (optional)
  try {
    eventSource.on('classifyResult', (data) => {
      const emotion = (data.emotion || 'neutral').toLowerCase();
      playAnimation(emotionMap[emotion] || "idle_wiggle");
      if (Math.random() < 0.2) {
        setTimeout(() => playAnimation(sillyRandom[Math.floor(Math.random() * sillyRandom.length)]), 1000);
      }
    });
  } catch {}

  // Slash commands
  try {
    context.slashCommands.add("/spinedab", () => playAnimation("happy_dab"));
    context.slashCommands.add("/spineflop", () => playAnimation("dramatic_flop"));
    context.slashCommands.add("/spinetpose", () => playAnimation("tpose_dominance"));
    context.slashCommands.add("/spinerage", () => playAnimation("rage_spin"));
  } catch {}

  // Load if enabled
  if (settings.enabled) {
    loadModel();
  }
}

async function getModelPath() {
  const context = SillyTavern.getContext();
  const charName = context.characterId !== undefined ? context.characters[context.characterId]?.name : null;
  if (charName) {
    try {
      const res = await fetch(`/characters/${encodeURIComponent(charName)}/spine/skeleton.json`, {method: 'HEAD'});
      if (res.ok) return `/characters/${encodeURIComponent(charName)}/spine/`;
    } catch {}
  }
  const selected = extensionSettings[MODULE_NAME]?.selectedModel || '';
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

  renderer = new spine.SceneRenderer(canvas, gl);
  assetManager = new spine.AssetManager(gl);
}

async function loadModel() {
  const settings = extensionSettings[MODULE_NAME] || defaultSettings;
  if (!settings.enabled) {
    if (spineContainer) spineContainer.style.display = "none";
    return;
  }

  const path = await getModelPath();
  if (!path) {
    if (spineContainer) spineContainer.style.display = "none";
    return;
  }

  assetManager.dispose();
  assetManager = new spine.AssetManager(gl);
  skeleton = null;
  state = null;

  assetManager.loadText(`${path}skeleton.json`);
  assetManager.loadTextureAtlas(`${path}skeleton.atlas`);

  if (spineContainer) spineContainer.style.display = "block";
  requestAnimationFrame(updateLoop);
}

function setupSkeleton() {
  try {
    const atlas = assetManager.require("skeleton.atlas");
    const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
    const skeletonJson = new spine.SkeletonJson(atlasLoader);
    const skeletonData = skeletonJson.readSkeletonData(assetManager.require("skeleton.json"));

    skeleton = new spine.Skeleton(skeletonData);
    skeleton.setToSetupPose();

    const stateData = new spine.AnimationStateData(skeleton.data);
    state = new spine.AnimationState(stateData);
    state.setAnimation(0, "idle_wiggle", true);
  } catch (e) {
    console.error("SillySpine load failed", e);
    if (spineContainer) spineContainer.style.display = "none";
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
  gl.clearColor(0, 0, 0, 0);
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
  const anim = skeleton.data.findAnimation(name);
  if (anim) {
    state.setAnimation(0, name, false);
    state.addAnimation(0, "idle_wiggle", true, 0);
  } else {
    const rand = sillyRandom[Math.floor(Math.random() * sillyRandom.length)];
    const randAnim = skeleton.data.findAnimation(rand);
    if (randAnim) state.setAnimation(0, rand, false);
  }
}

// Enable/disable via toggle (SillyTavern reloads settings on toggle)
$(document).on('settings-updated', loadModel);
