let handPose, video;
let hands = [];
let letters = [];

let progress = 0;
let targetProgress = 0;
let handRatio = 0;
let lastSeen = 0;

let showCamera = false;
let showInterface = true;
let mouseMode = false;

// ---------- Settings ----------

const layers = 44;
const letterSpacing = 6;
const fontSize = 10;

// Interaction
const minDistance = 1.5;
const maxDistance = 5.5;
const deadZone = 0.025;
const trackingMemory = 1200;

const words = [
  "curiosity",
  "patience",
  "journey",
  "learning",
  "experience",
  "passion",
  "connection",
  "discovery",
  "practice",
  "transformation"
];

const sentence = words.join(" ") + " ";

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

// ---------- Setup ----------

function preload() {
  handPose = ml5.handPose({
    maxHands: 2,
    flipped: true
  });
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  handPose.detectStart(video, results => {
    hands = results;
  });

  textFont("Georgia");
  textAlign(CENTER, CENTER);

  initializeLetters();
}

// ---------- Main Draw ----------

function draw() {
  background(10);

  updateHandTracking();
  updateProgress();

  for (let letter of letters) {
    letter.update();
  }

  // Scattered letters
  for (let letter of letters) {
    if (letter.formation < 0.5) {
      letter.display();
    }
  }

  // Back surface
  for (let letter of letters) {
    if (letter.formation >= 0.5 && letter.depth < 0) {
      letter.display();
    }
  }

  // Front surface
  for (let letter of letters) {
    if (letter.formation >= 0.5 && letter.depth >= 0) {
      letter.display();
    }
  }

  if (showCamera) drawCamera();
  if (showInterface) drawInterface();
}

// ---------- Hand Information ----------

function getHandInfo(hand) {

  const points = hand.keypoints;

  // Average palm center
  const palmIndices = [0, 5, 9, 13, 17];

  let x = 0;
  let y = 0;

  for (let i of palmIndices) {
    x += points[i].x;
    y += points[i].y;
  }

  x /= palmIndices.length;
  y /= palmIndices.length;

  // Palm size
  let size = dist(
    points[0].x,
    points[0].y,
    points[9].x,
    points[9].y
  );

  return { x, y, size };
}

// ---------- Hand Tracking ----------

function updateHandTracking() {

  // Mouse test mode
  if (mouseMode) {
    targetProgress = map(
      mouseX, 0, width, 0, 1, true
    );
    return;
  }

  if (hands.length >= 2) {

    let a = getHandInfo(hands[0]);
    let b = getHandInfo(hands[1]);

    let distance = dist(a.x, a.y, b.x, b.y);

    let averageSize = (a.size + b.size) / 2;

    // Ignore invalid tracking
    if (averageSize < 10) return;

    // Normalize distance
    handRatio = distance / averageSize;

    let newProgress = map(
      handRatio,
      minDistance,
      maxDistance,
      1, 0, true
    );

    // Ignore small fluctuations
    if (
      abs(newProgress - targetProgress) > deadZone ||
      newProgress === 0 ||
      newProgress === 1
    ) {
      targetProgress = newProgress;
    }

    lastSeen = millis();

  } else if (millis() - lastSeen > trackingMemory) {

    // Slowly return to scattered state
    targetProgress = max(
      0,
      targetProgress - deltaTime * 0.00025
    );

  }
}

// ---------- Adaptive Smoothing ----------

function updateProgress() {

  let difference = abs(targetProgress - progress);

  // Large movement = faster response
  // Small movement = smoother response

  let speed = map(
    difference,
    0, 1,
    3, 10,
    true
  );

  let dt = min(deltaTime, 50) / 1000;

  let amount = 1 - Math.exp(-speed * dt);

  progress = lerp(
    progress,
    targetProgress,
    amount
  );

  if (difference < 0.001) {
    progress = targetProgress;
  }
}

// ---------- Vessel Shape ----------

function getVesselRadius(t) {

  for (let i = 0; i < profile.length - 1; i++) {

    let [t1, r1] = profile[i];
    let [t2, r2] = profile[i + 1];

    if (t >= t1 && t <= t2) {
      return map(t, t1, t2, r1, r2);
    }
  }

  return 0.38;
}

// ---------- Generate Letters ----------

function initializeLetters() {

  letters = [];

  let centerX = width / 2;
  let baseY = height * 0.82;

  let vesselRadius = min(
    width * 0.30,
    height * 0.30
  );

  let vesselHeight = vesselRadius * 2.1;

  let charIndex = 0;

  for (let layer = 0; layer < layers; layer++) {

    let t = layer / (layers - 1);
    let radius = vesselRadius * getVesselRadius(t);
    let y = baseY - t * vesselHeight;

    let count = max(
      12,
      floor(TWO_PI * radius / letterSpacing)
    );

    for (let i = 0; i < count; i++) {

      let angle = i / count * TWO_PI;

      let x = centerX + cos(angle) * radius;
      let z = sin(angle);

      let targetY = y + z * radius * 0.19;

      let character =
        sentence[charIndex % sentence.length];

      charIndex++;

      if (character !== " ") {
        letters.push(
          new Letter(character, x, targetY, z, t)
        );
      }
    }
  }
}

// ---------- Letter Class ----------

class Letter {

  constructor(character, x, y, depth, layer) {

    this.character = character;

    this.homeX = random(width * 0.04, width * 0.96);
    this.homeY = random(height * 0.06, height * 0.94);

    this.targetX = x;
    this.targetY = y;

    this.x = this.homeX;
    this.y = this.homeY;

    this.depth = depth;
    this.layer = layer;
    this.formation = 0;

    this.initialSize = random(7, 11);
    this.initialAlpha = random(40, 140);
  }

  update() {

    // Bottom-to-top formation
    let start = this.layer * 0.88;
    let end = start + 0.12;

    let amount = map(
      progress,
      start,
      end,
      0, 1, true
    );

    // Smoothstep
    amount = amount * amount * (3 - 2 * amount);

    this.formation = amount;

    // Direct position mapping
    this.x = lerp(
      this.homeX,
      this.targetX,
      amount
    );

    this.y = lerp(
      this.homeY,
      this.targetY,
      amount
    );
  }

  display() {

    let surface = map(this.depth, -1, 1, 65, 240);

    let brightness = lerp(
      170, surface, this.formation
    );

    let alpha = lerp(
      this.initialAlpha, 255, this.formation
    );

    let size = lerp(
      this.initialSize, fontSize, this.formation
    );

    noStroke();

    fill(
      brightness,
      brightness * 0.97,
      brightness * 0.92,
      alpha
    );

    textSize(size);
    text(this.character, this.x, this.y);
  }
}

// ---------- Camera Preview ----------

function drawCamera() {

  let w = 240;
  let h = 180;

  push();
  translate(20 + w, 20);
  scale(-1, 1);
  image(video, 0, 0, w, h);
  pop();

  let centers = [];

  for (let hand of hands) {

    let palm = getHandInfo(hand);

    let x = 20 + palm.x / 640 * w;
    let y = 20 + palm.y / 480 * h;

    centers.push({ x, y });

    noStroke();
    fill(255, 180, 100);
    circle(x, y, 10);
  }

  // Visualize distance between hands
  if (centers.length >= 2) {

    stroke(255, 180, 100);
    strokeWeight(2);

    line(
      centers[0].x,
      centers[0].y,
      centers[1].x,
      centers[1].y
    );
  }

  noStroke();
}

// ---------- Interface ----------

function drawInterface() {

  noStroke();
  fill(220);
  textSize(17);

  text(
    "THE SHAPE OF BECOMING",
    width / 2, 35
  );

  let instruction;

  if (mouseMode) {
    instruction = "Mouse test mode";
  } else if (hands.length < 2) {
    instruction = "Show both hands";
  } else if (progress > 0.98) {
    instruction = "The vessel is complete";
  } else {
    instruction = "Bring your hands together";
  }

  textSize(13);
  text(instruction, width / 2, height - 85);

  // Progress bar
  let barWidth = 220;
  let barX = width / 2 - barWidth / 2;

  fill(45);
  rect(barX, height - 65, barWidth, 3);

  fill(220);
  rect(barX, height - 65, barWidth * progress, 3);

  fill(150);
  textSize(11);

  text(
    `Hands: ${hands.length} | Ratio: ${nf(handRatio, 1, 2)} | Formation: ${round(progress * 100)}%`,
    width / 2,
    height - 40
  );

  text(
    "M: Mouse Test    V: Camera    H: Hide UI    R: Reset",
    width / 2,
    height - 20
  );
}

// ---------- Controls ----------

function keyPressed() {

  switch (key.toLowerCase()) {

    case "v":
      showCamera = !showCamera;
      break;

    case "h":
      showInterface = !showInterface;
      break;

    case "m":
      mouseMode = !mouseMode;
      break;

    case "r":
      progress = targetProgress = 0;
      initializeLetters();
      break;
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  initializeLetters();
}