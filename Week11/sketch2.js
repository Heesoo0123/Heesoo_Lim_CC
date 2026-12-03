
let aquariumVideo;

// Hand tracking
let video;
let handPose;
let hands = [];

// Time control
let timeSpeed = 1;
let targetSpeed = 1;
let fishTime = 0;

// Audio
let sound;
let soundStarted = false;
let audioContext;
let analyser;
let audioData;
let amplitude = 0;
let pitchRate = 1;

// Bubbles
let bubbles = [];
let maxBubbles = 150;

let minBubbleSize = 2;
let maxBubbleSize = 16;
let bubbleOpacity = 180;

// Fish
let fishX = [];
let fishY = [];
let fishSpeed = [];
let fishSize = [];
let fishDirection = [];
let fishTurn = [];

let numFish = 8;
let showDebug = false;


// =========================
// PRELOAD
// =========================

function preload() {
  handPose = ml5.handPose();
}


// =========================
// SETUP
// =========================

function setup() {

  createCanvas(1000, 700);
  pixelDensity(1);

  // Webcam
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  handPose.detectStart(video, gotHands);

  // Aquarium video
  aquariumVideo = createVideo(
    "42696-432087106_medium.mp4"
  );

  aquariumVideo.hide();
  aquariumVideo.volume(0);
  aquariumVideo.loop();
  aquariumVideo.speed(10);

  // Underwater audio
  sound = new Audio("underwater.mp3");

  sound.loop = true;
  sound.volume = 0.5;
  sound.preload = "auto";
  sound.preservesPitch = false;

  // Create fish
  for (let i = 0; i < numFish; i++) {

    fishX[i] = random(150, width - 150);
    fishY[i] = random(100, height - 100);

    fishSpeed[i] = random(0.5, 2);
    fishSize[i] = random(0.4, 0.6);

    fishDirection[i] = 1;
    fishTurn[i] = 1;
  }
}


// =========================
// DRAW
// =========================

function draw() {

  background(0, 0, 6);

  // Hand tracking
  updateHandTracking();

  // Independent fish time
  fishTime += timeSpeed;

  // Audio control and analysis
  updateAudio();

  // Background screen
  drawScreen();

  // =========================
  // FISH MOVEMENT
  // =========================

  for (let i = 0; i < numFish; i++) {

    // Smooth turning
    fishTurn[i] = lerp(
      fishTurn[i],
      fishDirection[i],
      constrain(0.08 * timeSpeed, 0, 1)
    );

    // Horizontal movement
    fishX[i] +=
      fishSpeed[i] *
      fishTurn[i] *
      timeSpeed;

    // Change direction
    if (fishX[i] > width - 150) {
      fishDirection[i] = -1;
    }

    if (fishX[i] < 150) {
      fishDirection[i] = 1;
    }

    // Vertical swimming movement
    let swimY =
      fishY[i] +
      sin(fishTime * 0.03 + i) * 10;

    // Draw fish
    push();

    translate(fishX[i], swimY);
    scale(fishTurn[i], 1);

    drawFish(0, 0, fishSize[i]);

    pop();

    // Generate bubbles from fish mouth
    spawnBubbles(i, swimY);
  }

  // =========================
  // BUBBLES
  // =========================

  updateBubbles();
  drawBubbles();

  // =========================
  // DEBUG
  // =========================

  if (showDebug) {
    drawDebug();
  }

  if (!soundStarted) {

    push();

    noStroke();
    fill(255, 150);

    textSize(15);
    textAlign(CENTER);

    text(
      "Click to start audio",
      width / 2,
      height - 25
    );

    pop();
  }
}


// =========================
// HAND TRACKING
// =========================

function gotHands(results) {
  hands = results;
}


function updateHandTracking() {

  if (hands.length > 0) {

    let thumb = hands[0].keypoints[4];
    let index = hands[0].keypoints[8];

    let d = dist(
      thumb.x,
      thumb.y,
      index.x,
      index.y
    );

    // Finger distance controls time
    targetSpeed = map(
      d, 10, 200,
      0.1, 5,
      true
    );

  } else {

    targetSpeed = 1;
  }

  timeSpeed = lerp(
    timeSpeed,
    targetSpeed,
    0.1
  );
}


// =========================
// AUDIO CONTROL
// =========================

function updateAudio() {

  let targetPitch = map(
    timeSpeed,
    0.1, 5,
    0.5, 3,
    true
  );

  pitchRate = lerp(
    pitchRate,
    targetPitch,
    0.1
  );

  if (soundStarted) {

    sound.playbackRate = pitchRate;

    let targetVolume =
      hands.length > 0 ? 0.65 : 0.3;

    sound.volume = lerp(
      sound.volume,
      targetVolume,
      0.05
    );
  }

  // Measure audio amplitude
  if (analyser) {

    analyser.getFloatTimeDomainData(
      audioData
    );

    let sum = 0;

    for (let i = 0; i < audioData.length; i++) {

      sum += audioData[i] * audioData[i];
    }

    let level = sqrt(
      sum / audioData.length
    );

    amplitude = lerp(
      amplitude,
      level,
      0.12
    );
  }
}


// =========================
// SPAWN BUBBLES
// =========================

function spawnBubbles(i, swimY) {

  // Audio amplitude controls bubble frequency
  let spawnChance = map(
    amplitude,
    0, 0.2,
    0.008, 0.16,
    true
  );

  // Avoid spawning while fish is turning
  if (abs(fishTurn[i]) < 0.5) {
    return;
  }

  if (
    random() < spawnChance &&
    bubbles.length < maxBubbles
  ) {

    // Mouth position based on original fish shape
    let mouthX =
      fishX[i] +
      75 * fishSize[i] * fishTurn[i];

    let mouthY = swimY;

    // Audio amplitude controls bubble size
    let sizeMultiplier = map(
      amplitude,
      0, 0.2,
      0.7, 1.4,
      true
    );

    // Small irregular groups of bubbles
    let count = floor(random(1, 4));

    for (let j = 0; j < count; j++) {

      if (bubbles.length >= maxBubbles) {
        break;
      }

      bubbles.push({

        x: mouthX + random(-2, 2),
        y: mouthY + random(-3, 3),

        r: random(
          minBubbleSize,
          maxBubbleSize
        ) * sizeMultiplier,

        vx: random(0.15, 0.8) *
          fishDirection[i],

        vy: random(-1.5, -0.5),

        phase: random(TWO_PI),

        alpha: random(
          bubbleOpacity * 0.5,
          bubbleOpacity
        ),

        hue: random(360),

        life: 0,

        maxLife: random(70, 140)
      });
    }
  }
}


// =========================
// UPDATE BUBBLES
// =========================

function updateBubbles() {

  let bubbleSpeed = map(
    timeSpeed,
    0.1, 5,
    0.3, 2.5,
    true
  );

  for (
    let i = bubbles.length - 1;
    i >= 0;
    i--
  ) {

    let b = bubbles[i];

    // Bubble lifetime
    b.life += bubbleSpeed;

    // Rise upward
    b.y += b.vy * bubbleSpeed;

    // Move outward and sway
    b.x += (
      b.vx +
      sin(b.life * 0.08 + b.phase) * 0.35
    ) * bubbleSpeed;

    // Slightly expand as it rises
    b.r += 0.008 * bubbleSpeed;

    // Gradually reduce horizontal momentum
    b.vx *= pow(0.985, bubbleSpeed);

    // Remove old bubbles
    if (
      b.life > b.maxLife ||
      b.y < -20 ||
      b.x < -20 ||
      b.x > width + 20
    ) {

      bubbles.splice(i, 1);
    }
  }
}


// =========================
// DRAW BUBBLES
// =========================

function drawBubbles() {

  for (let b of bubbles) {

    // Fade out gradually
    let fade = map(
      b.life,
      0, b.maxLife,
      1, 0,
      true
    );

    let opacity =
      b.alpha / 255 * fade;

    push();

    translate(b.x, b.y);

    let ctx = drawingContext;

    ctx.globalAlpha = opacity;

    // =========================
    // TRANSPARENT INTERIOR
    // =========================

    let gradient = ctx.createRadialGradient(
      -b.r * 0.25,
      -b.r * 0.25,
      0,

      0,
      0,
      b.r
    );

    gradient.addColorStop(
      0,
      "rgba(255,255,255,0.03)"
    );

    gradient.addColorStop(
      0.65,
      "rgba(100,200,255,0.04)"
    );

    gradient.addColorStop(
      0.88,
      "rgba(160,220,255,0.22)"
    );

    gradient.addColorStop(
      1,
      "rgba(220,250,255,0.45)"
    );

    ctx.beginPath();

    ctx.arc(
      0, 0,
      b.r,
      0, TWO_PI
    );

    ctx.fillStyle = gradient;
    ctx.fill();

    // =========================
    // IRIDESCENT RIM
    // =========================

    ctx.lineWidth = 0.8;

    for (let j = 0; j < 8; j++) {

      let angle = j * TWO_PI / 8;

      let hue =
        (b.hue + j * 45 + fishTime * 0.3)
        % 360;

      ctx.strokeStyle =
        "hsla(" +
        hue +
        ", 85%, 82%, 0.7)";

      ctx.beginPath();

      ctx.arc(
        0, 0,
        b.r,
        angle,
        angle + TWO_PI / 8 + 0.02
      );

      ctx.stroke();
    }

    // =========================
    // WHITE REFLECTION
    // =========================

    ctx.strokeStyle =
      "rgba(255,255,255,0.95)";

    ctx.lineWidth = 1;

    ctx.lineCap = "round";

    ctx.beginPath();

    ctx.arc(
      0, 0,
      b.r * 0.78,
      PI * 1.05,
      PI * 1.55
    );

    ctx.stroke();

    // Small lower reflection
    ctx.strokeStyle =
      "rgba(160,220,255,0.6)";

    ctx.lineWidth = 0.6;

    ctx.beginPath();

    ctx.arc(
      0, 0,
      b.r * 0.8,
      PI * 0.15,
      PI * 0.45
    );

    ctx.stroke();

    pop();
  }
}


// =========================
// ORIGINAL SCREEN
// =========================

function drawScreen() {

  push();

  drawingContext.filter = "blur(10px)";

  noStroke();

  // Blue screen
  fill(3, 0, 209);
  rect(50, 150, 900, 400);

  // White window bar
  fill(245);
  rect(50, 150, 900, 50);

  // Red button
  fill(255, 80, 75);
  circle(80, 175, 16);

  // Yellow button
  fill(255, 190, 45);
  circle(106, 175, 16);

  // Green button
  fill(60, 200, 95);
  circle(132, 175, 16);

  // Video overlay
  tint(255, 115);

  image(
    aquariumVideo,
    50, 150,
    900, 400
  );

  noTint();

  drawingContext.filter = "none";

  pop();
}


// =========================
// ORIGINAL FISH SHAPE
// =========================

function drawFish(x, y, s) {

  push();

  translate(x, y);
  scale(s);
  translate(-250, -250);

  // Argami hair
  fill(190, 5, 45);
  noStroke();

  quad(
    190, 160,
    110, 229,
    180, 280,
    240, 240
  );

  // Head
  fill(255, 20, 56);
  stroke(117, 1, 252);
  strokeWeight(3);

  ellipse(250, 250, 150, 80);

  // Body
  noStroke();

  fill(210, 19, 230);
  ellipse(196, 260, 130, 120);

  fill(255, 20, 56);
  ellipse(196, 266, 130, 120);

  // Tail
  fill(255, 20, 56);

  triangle(
    30, 350,
    170, 280,
    80, 260
  );

  stroke(196, 20, 120);

  triangle(
    30, 220,
    90, 280,
    180, 260
  );

  // Argami hand
  fill(242, 99, 80);
  stroke(255, 30, 60);

  triangle(
    190, 280,
    260, 280,
    150, 320
  );

  // Eye outside
  fill(227, 146, 80);
  stroke(255, 80, 51);
  strokeWeight(1);

  ellipse(290, 250, 30, 30);

  // Eye
  fill(0);
  stroke(233, 207, 151);
  strokeWeight(1);

  ellipse(290, 250, 20, 20);

  pop();
}


// =========================
// START AUDIO AND VIDEO
// =========================

async function mousePressed() {

  aquariumVideo.loop();
  aquariumVideo.speed(10);

  if (!soundStarted) {

    try {

      if (!audioContext) {

        audioContext = new AudioContext();

        analyser =
          audioContext.createAnalyser();

        analyser.fftSize = 1024;

        let source =
          audioContext.createMediaElementSource(
            sound
          );

        source.connect(analyser);

        analyser.connect(
          audioContext.destination
        );

        audioData =
          new Float32Array(analyser.fftSize);
      }

      await audioContext.resume();
      await sound.play();

      soundStarted = true;

    } catch (error) {

      console.error(
        "Audio playback failed:",
        error
      );
    }
  }
}


// =========================
// DEBUG INFORMATION
// =========================

function drawDebug() {

  push();

  noStroke();
  fill(255);

  textAlign(LEFT);
  textSize(16);

  text(
    "Fish time: " +
    timeSpeed.toFixed(2) + "x",
    20, 30
  );

  text(
    "Audio rate: " +
    pitchRate.toFixed(2) + "x",
    20, 55
  );

  text(
    "Amplitude: " +
    amplitude.toFixed(3),
    20, 80
  );

  text(
    "Bubbles: " + bubbles.length,
    20, 105
  );

  text(
    hands.length > 0
      ? "Hand detected"
      : "No hand detected",
    20, 130
  );

  pop();
}


// Press D to toggle debug
function keyPressed() {

  if (key === "d" || key === "D") {
    showDebug = !showDebug;
  }
}
