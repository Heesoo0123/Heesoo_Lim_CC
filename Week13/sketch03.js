// ========================================
// SETTINGS
// ========================================

const LAYERS = 40;
const FONT_SIZE = 10;
const LETTER_GAP = 6.5;

const VESSEL_FONT = "Zen Kaku Gothic New";
const PASSAGE_FONT = "Courier";

const BG_COLOR = "#000000";
const WORD_COLOR = [220, 215, 205];
const FOCUS_COLOR = [255, 224, 173];
const PASSAGE_COLOR = [220, 215, 205];

const CLOSE_ENTER = 2.7;
const CLOSE_EXIT = 3.4;
const MAX_DISTANCE = 5.5;

const STILL_TIME = 650;
const ROTATION_SPEED = 0.45;
const ROTATION_STEP = 0.04;

const VOLUME = 0.65;


// ========================================
// VARIABLES
// ========================================

let handPose, video;
let hands = [];

let layers = [];
let scatterBuffer;
let scatterKey = "";

let progress = 0;
let target = 0;

let angle = 0;
let ratio = null;
let handsClose = false;

let state = "FORMING";

let lastChange = 0;
let lastMovement = 0;
let lastHand = -10000;

let previousPalms = null;

let mouseMode = true;
let cameraStarted = false;

let showUI = true;
let showCamera = false;

let buttons = [];
let slider;

let sounds = [];
let soundStarted = [false, false];
let volumes = [0, 0];

let audioEnabled = false;
let storyAlpha = 0;


// ========================================
// INTERVIEW CONTENT
// ========================================

const chapters = [

  {
    name: "BEGINNING",

    words: [
      "curiosity", "discovery",
      "learning", "beginning"
    ],

    passage:
      "She discovered ceramics during a stressful period in her life, finding a new way to slow down."
  },

  {
    name: "PRACTICE",

    words: [
      "touch", "clay", "wheel",
      "patience", "practice"
    ],

    passage:
      "Working with clay became a continuous process of learning through touch and repetition."
  },

  {
    name: "LIFE & TIME",

    words: [
      "motherhood", "teaching",
      "journey", "memory", "return"
    ],

    passage:
      "Her practice changed with motherhood and teaching. After retirement, she returned to ceramics."
  },

  {
    name: "UNCERTAINTY",

    words: [
      "chance", "accident",
      "crack", "fire", "imperfection"
    ],

    passage:
      "Fire, smoke and unexpected cracks became part of the making process rather than something to eliminate."
  },

  {
    name: "BECOMING",

    words: [
      "growth", "transformation",
      "curiosity", "experience"
    ],

    passage:
      "After more than five decades of working with clay, curiosity still continues to shape her practice."
  }

];


// ========================================
// VESSEL PROFILE
// ========================================

const profile = [

  [0.00, 0.31],
  [0.04, 0.42],
  [0.12, 0.61],
  [0.24, 0.83],
  [0.38, 0.97],
  [0.52, 1.00],
  [0.65, 0.97],
  [0.75, 0.83],
  [0.85, 0.58],
  [0.92, 0.39],
  [0.96, 0.36],
  [1.00, 0.38]

];


// ========================================
// SETUP
// ========================================

function setup() {

  pixelDensity(1);
  createCanvas(windowWidth, windowHeight);
  frameRate(30);

  textFont(VESSEL_FONT);
  textSize(FONT_SIZE);
  textAlign(CENTER, CENTER);

  sounds[0] = loadSound("wheel_throwing01.mp3");
  sounds[1] = loadSound("wheel_throwing02.mp3.wav");

  createVessel();
  createUI();

  document.fonts.load(`10px "${VESSEL_FONT}"`)
    .then(createVessel);

}


// ========================================
// MAIN LOOP
// ========================================

function draw() {

  background(BG_COLOR);

  const dt = min(deltaTime / 1000, 0.15);

  updateInteraction(dt);
  updateAudio(dt);

  drawScatteredWords();
  drawVessel();
  drawInterview();

  if (showCamera && video) {
    drawCamera();
  }

  if (showUI) {
    drawUI();
  }

}


// ========================================
// CAMERA
// ========================================

async function startCamera() {

  enableAudio();

  if (cameraStarted) {
    mouseMode = false;
    return;
  }

  let stream;

  buttons[0].attribute("disabled", "");
  buttons[0].html("LOADING...");

  try {

    stream = await navigator.mediaDevices.getUserMedia({

      audio: false,

      video: {
        width: { ideal: 640 },
        height: { ideal: 480 }
      }

    });

    video = createVideo([]);

    video.elt.srcObject = stream;
    video.elt.muted = true;
    video.elt.playsInline = true;

    video.size(640, 480);
    video.hide();

    await video.elt.play();

    handPose = ml5.handPose({
      maxHands: 2,
      flipped: true
    });

    await handPose.ready;

    mouseMode = false;
    cameraStarted = true;

    handPose.detectStart(video.elt, results => {

      hands = results || [];

      if (hands.length > 0) {
        lastHand = millis();
      }

      processHands();

    });

    buttons[0].html("CAMERA ACTIVE");

  } catch (error) {

    console.error(error);

    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }

    if (video) video.remove();

    video = undefined;
    cameraStarted = false;
    mouseMode = true;

    buttons[0].html("RETRY CAMERA");

    alert(error.name + ": " + error.message);

  }

  buttons[0].removeAttribute("disabled");

}


// ========================================
// HAND TRACKING
// ========================================

function getPalm(hand) {

  const p = hand.keypoints;

  return {

    x: (
      p[0].x + p[5].x + p[9].x +
      p[13].x + p[17].x
    ) / 5,

    y: (
      p[0].y + p[5].y + p[9].y +
      p[13].y + p[17].y
    ) / 5,

    size: dist(
      p[0].x, p[0].y,
      p[9].x, p[9].y
    )

  };

}


function processHands() {

  if (mouseMode || hands.length < 2) return;

  const palms = hands
    .slice(0, 2)
    .map(getPalm)
    .sort((a, b) => a.x - b.x);

  const a = palms[0];
  const b = palms[1];

  const palmSize = (a.size + b.size) / 2;

  if (palmSize < 5) return;


  // Detect intentional movement for sound.

  if (previousPalms) {

    const movement = max(

      dist(
        a.x, a.y,
        previousPalms[0].x,
        previousPalms[0].y
      ),

      dist(
        b.x, b.y,
        previousPalms[1].x,
        previousPalms[1].y
      )

    ) / palmSize;

    if (movement > 0.25) {

      lastMovement = millis();
      previousPalms = palms;

    }

  } else {

    previousPalms = palms;

  }


  // Smooth hand distance.

  const rawRatio =
    dist(a.x, a.y, b.x, b.y) / palmSize;

  ratio = ratio === null
    ? rawRatio
    : lerp(ratio, rawRatio, 0.2);


  // Stable completed state.

  if (ratio <= CLOSE_ENTER) {
    handsClose = true;
  }

  if (ratio >= CLOSE_EXIT) {
    handsClose = false;
  }


  // Keep completion until hands move apart.

  if (handsClose) {

    setProgress(1);

  } else {

    const value = map(
      ratio,
      CLOSE_ENTER,
      MAX_DISTANCE,
      1,
      0,
      true
    );

    const threshold =
  state === "READING" ? 0.075 : 0.035;

if (
  abs(value - target) > threshold ||
  value === 0 ||
  value === 1
) {
  setProgress(value);
}
  }

}


// ========================================
// INTERACTION
// ========================================

function setProgress(value) {

  const next = constrain(value, 0, 1);

  if (abs(next - target) < 0.0001) return;

  target = next;

  lastChange = millis();
  lastMovement = millis();

  if (slider) {
    slider.value(round(target * 1000));
  }

}


function updateInteraction(dt) {

  const now = millis();

  progress = lerp(
    progress,
    target,
    1 - Math.exp(-6 * dt)
  );

  if (
    abs(progress - target) < 0.001 ||
    (target === 1 && progress > 0.98)
  ) {

    progress = target;

  }


  const paused =

    now - lastChange > STILL_TIME &&

    abs(progress - target) < 0.025;


  const completed =
    progress === 1 && target === 1;


  const holding = mouseMode

    ? target === 1

    : handsClose && now - lastHand < 2500;


  // Three interaction states.

  if (completed && holding && paused) {

    state = "ROTATING";

  } else if (paused && progress > 0.025) {

    state = "READING";

  } else {

    state = "FORMING";

  }


  // Rotate only after completion.

  if (state === "ROTATING") {

    angle += ROTATION_SPEED * dt;
    angle %= TWO_PI;

  }

  if (progress === 0) {
    angle = 0;
  }

}


// ========================================
// AUDIO
// ========================================

async function enableAudio() {

  if (audioEnabled) return;

  await userStartAudio();

  audioEnabled = true;

}


function updateAudio(dt) {

  if (!audioEnabled) return;

  const moving =
    millis() - lastMovement < 300;

  const targets = [

  // Sound 01 — Hand movement
  moving && state !== "ROTATING"
    ? VOLUME : 0,

  // Sound 02 — Ambient sound
  state === "ROTATING"
    ? VOLUME : 0.15

];


  for (let i = 0; i < sounds.length; i++) {

    const sound = sounds[i];

    if (!sound || !sound.isLoaded()) continue;

    if (!soundStarted[i]) {

      sound.setVolume(0);
      sound.loop();

      soundStarted[i] = true;

    }


    volumes[i] = lerp(

      volumes[i],
      targets[i],
      1 - Math.exp(-5 * dt)

    );

    if (volumes[i] < 0.005) {
      volumes[i] = 0;
    }

    sound.setVolume(volumes[i]);

  }

}


// ========================================
// GENERATE VESSEL
// ========================================

function getRadius(t) {

  for (let i = 0; i < profile.length - 1; i++) {

    const [a, r1] = profile[i];
    const [b, r2] = profile[i + 1];

    if (t >= a && t <= b) {

      return map(t, a, b, r1, r2);

    }

  }

  return 0.38;

}


function createVessel() {

  // Release previous graphics.

  for (const layer of layers) {

    if (layer.cache) {
      layer.cache.remove();
    }

  }

  if (scatterBuffer) {
    scatterBuffer.remove();
  }

  layers = [];
  scatterKey = "";

  scatterBuffer = createGraphics(width, height);

  scatterBuffer.pixelDensity(1);
  scatterBuffer.textFont(VESSEL_FONT);
  scatterBuffer.textSize(FONT_SIZE);
  scatterBuffer.textAlign(CENTER, CENTER);
  scatterBuffer.noStroke();


  randomSeed(712);

  textFont(VESSEL_FONT);
  textSize(FONT_SIZE);


  const cx = width / 2;
  const baseY = height * 0.71 - 20;

  const maxRadius = min(
    width * 0.28,
    height * 0.24,
    240
  );


  for (let row = 0; row < LAYERS; row++) {

    const t = row / (LAYERS - 1);

    const radius = maxRadius * getRadius(t);

    const y = baseY - t * maxRadius * 2.08;

    const chapter = min(
      4,
      floor(row / 8)
    );

    const words = chapters[chapter].words;

    const letters = [];
    const groups = [];

    let offset = 0;
    let index = row;


    while (offset < TWO_PI * radius) {

      const word = words[index % words.length];

      const length = word.length * LETTER_GAP;

      if (offset + length > TWO_PI * radius) {
        break;
      }


      const hx = random(
        width * 0.055,
        width * 0.945
      );

      const hy = random(
        65,
        height * 0.71
      );

      groups.push({

        word,
        x: hx,
        y: hy,

        alpha: random(35, 110)

      });


      const wordWidth = textWidth(word);

      for (let i = 0; i < word.length; i++) {

        letters.push({

          char: word[i],

          angle:
            PI - (
              offset + i * LETTER_GAP
            ) / radius,

          hx:
            hx - wordWidth / 2
            + textWidth(word.substring(0, i))
            + textWidth(word[i]) / 2,

          hy

        });

      }

      offset += length + LETTER_GAP * 1.8;

      index++;

    }


    layers.push({

      cx,
      y,
      radius,
      chapter,

      start: t * 0.88,

      end:
        row === LAYERS - 1
          ? 1 : t * 0.88 + 0.12,

      letters,
      groups,

      cache: null,
      key: ""

    });

  }

}


// ========================================
// SCATTERED WORDS
// ========================================

function drawScatteredWords() {

  let first = layers.findIndex(

    layer => progress <= layer.start

  );

  if (first === -1) {
    first = layers.length;
  }

  const key = first + ":" + state;

  if (key !== scatterKey) {

    scatterBuffer.clear();

    for (let i = first; i < layers.length; i++) {

      for (const group of layers[i].groups) {

        scatterBuffer.fill(

          ...WORD_COLOR,

          group.alpha *
          (state === "READING" ? 0.65 : 1)

        );

        scatterBuffer.text(

          group.word,
          group.x,
          group.y

        );

      }

    }

    scatterKey = key;

  }

  const t = millis() * 0.001;

const driftX = sin(t * 0.4) * 4;
const driftY = cos(t * 0.3) * 10;

image(scatterBuffer, driftX, driftY);

}


// ========================================
// DRAW VESSEL
// ========================================

function drawVessel() {

  textFont(VESSEL_FONT);
  textSize(FONT_SIZE);
  textAlign(CENTER, CENTER);
  noStroke();

  const chapter = min(4, floor(progress * 5));

  const renderAngle =
    round(angle / ROTATION_STEP) * ROTATION_STEP;


  for (const layer of layers) {

    const raw = constrain(

      (progress - layer.start) /
      (layer.end - layer.start),

      0, 1

    );

    if (raw <= 0) continue;


    const amount = raw * raw * (3 - 2 * raw);

    const focus =

      state === "READING" &&

      layer.chapter === chapter;


    // Completed coils use cached images.

    if (raw >= 1) {

      if (!layer.cache) {

        layer.cache = createGraphics(

          ceil(layer.radius * 2 + 30),

          ceil(layer.radius * 0.38 + 30)

        );

        layer.cache.pixelDensity(1);
        layer.cache.textFont(VESSEL_FONT);
        layer.cache.textSize(FONT_SIZE);
        layer.cache.textAlign(CENTER, CENTER);
        layer.cache.noStroke();

      }


      const key = renderAngle + ":" + focus;

      if (layer.key !== key) {

        layer.cache.clear();

        drawLetters(

          layer,
          1,
          renderAngle,
          focus,
          layer.cache

        );

        layer.key = key;

      }


      image(

        layer.cache,

        layer.cx - layer.cache.width / 2,

        layer.y - layer.cache.height / 2

      );


    } else {

      // Moving coils are drawn individually.

      drawLetters(
        layer,
        amount,
        angle,
        focus,
        null
      );

    }

  }

}


// ========================================
// DRAW LETTERS
// ========================================

function drawLetters(
  layer,
  amount,
  rotation,
  focus,
  buffer
) {

  const cx = buffer
    ? buffer.width / 2
    : layer.cx;

  const cy = buffer
    ? buffer.height / 2
    : layer.y;

  const col = focus
    ? FOCUS_COLOR
    : WORD_COLOR;


  // Draw back first, then front.
  // No array sorting every frame.

  for (let pass = 0; pass < 2; pass++) {

    for (const letter of layer.letters) {

      const a = letter.angle + rotation;

      const depth = sin(a);

      if (pass === 0 && depth >= 0) continue;
      if (pass === 1 && depth < 0) continue;


      const tx =
        cx + cos(a) * layer.radius;

      const ty =
        cy + depth * layer.radius * 0.19;


      const x = buffer
        ? tx
        : lerp(letter.hx, tx, amount);

      const y = buffer
        ? ty
        : lerp(letter.hy, ty, amount);


      const alpha = lerp(

        70,

        map(depth, -1, 1, 30, 255),

        amount

      );


      if (buffer) {

        buffer.fill(...col, alpha);

        buffer.text(letter.char, x, y);

      } else {

        fill(...col, alpha);

        text(letter.char, x, y);

      }

    }

  }

}


// ========================================
// INTERVIEW
// ========================================

function drawInterview() {

  const visible =
    state === "READING" ||
    state === "ROTATING";

  storyAlpha = lerp(
    storyAlpha,
    visible ? 255 : 0,
    0.12
  );

  if (storyAlpha < 1) return;

  const chapter =
    chapters[min(4, floor(progress * 5))];

  const w = min(width * 0.8, 650);
  const y = height * 0.75;

  push();

  noStroke();

  // Category title

  textFont("Courier");
  textStyle(NORMAL);
  textSize(10);
  textAlign(CENTER, CENTER);

  fill(175, 157, 125, storyAlpha);

  text(
    chapter.name,
    width / 2,
    y
  );


  // Interview passage

  textFont("Courier");
  textStyle(NORMAL);
  textSize(18);
  textLeading(38);

  fill(175, 157, 125, storyAlpha);

  textAlign(CENTER, TOP);

  text(
    chapter.passage,
    width / 2 - w / 2,
    y + 20,
    w,
    height * 0.13
  );


  // Research attribution

  textFont("Arial");
  textSize(9);
  textAlign(CENTER, CENTER);

  fill(115, 110, 100, storyAlpha);

  text(
    "Brooklyn Ceramics Research · Interview paraphrase",
    width / 2,
    height * 0.90
  );

  pop();

}


// ========================================
// INTERFACE
// ========================================

function createUI() {

  const cameraButton =
    createButton("START CAMERA");

  cameraButton.position(20, 20);
  cameraButton.mousePressed(startCamera);


  const mouseButton =
    createButton("MOUSE MODE");

  mouseButton.position(155, 20);

  mouseButton.mousePressed(() => {

    enableAudio();
    mouseMode = true;
    handsClose = false;

  });


  const resetButton = createButton("RESET");

  resetButton.position(275, 20);
  resetButton.mousePressed(resetVessel);


  buttons = [
    cameraButton,
    mouseButton,
    resetButton
  ];


  slider = createSlider(0, 1000, 0, 1);

  positionSlider();

  slider.input(() => {

    enableAudio();
    mouseMode = true;

    setProgress(slider.value() / 1000);

  });

}


function positionSlider() {

  const w = min(350, width * 0.7);

  slider.size(w);

  slider.position(
    width / 2 - w / 2,
    height - 45
  );

}


function drawUI() {

  push();

  textFont("Arial");
  textAlign(CENTER, CENTER);
  noStroke();

  fill(...WORD_COLOR);

  textSize(12);

  text(

    "THE SHAPE OF BECOMING",

    width / 2,

    32

  );


  textSize(10);

  text(

    `${state} | FPS: ${round(frameRate())}` +
    ` | Hands: ${hands.length}` +
    ` | Progress: ${round(progress * 100)}%`,

    width / 2,

    55

  );


  const instruction = {

    FORMING: "Gather the scattered stories.",

    READING: "Pause and read.",

    ROTATING: "Hold your hands together."

  };


  text(

    instruction[state],

    width / 2,

    height - 65

  );

  pop();

}


// ========================================
// CAMERA PREVIEW
// ========================================

function drawCamera() {

  push();

  translate(width - 20, 60);

  scale(-1, 1);

  image(video, 0, 0, 160, 120);

  pop();

}


// ========================================
// MOUSE / KEYBOARD
// ========================================

function mouseDragged() {

  if (

    mouseMode &&

    mouseY > 65 &&

    mouseY < height * 0.71

  ) {

    enableAudio();

    setProgress(

      map(mouseX, 0, width, 0, 1, true)

    );

  }

}


function resetVessel() {

  handsClose = false;
  ratio = null;
  previousPalms = null;

  setProgress(0);

  state = "FORMING";

}


function keyPressed() {

  switch (key.toLowerCase()) {

    case "m":

      enableAudio();

      mouseMode = !mouseMode;

      handsClose = false;
      ratio = null;
      previousPalms = null;

      break;


    case "v":

      showCamera = !showCamera;

      break;


    case "h":

      showUI = !showUI;

      for (const element of [...buttons, slider]) {

        showUI
          ? element.show()
          : element.hide();

      }

      break;


    case "r":

      resetVessel();

      break;

  }

}


function windowResized() {

  resizeCanvas(windowWidth, windowHeight);

  createVessel();

  positionSlider();

}