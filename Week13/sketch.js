
let handPose;
let video;
let hands = [];

// Circle settings
let numCircles = 8;
let orbitRadius = 150;
let circleSize = 65;

let activeIndex = 0;

// Hand position
let handX = 320;
let handY = 240;
let hasPosition = false;

// Debug mode
let debugMode = false;

function preload() {
  handPose = ml5.handPose({
    maxHands: 1
  });
}

function setup() {
  createCanvas(640, 480);

  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  handPose.detectStart(video, gotHands);
}

function draw() {
  background(0);

  let cx = width / 2;
  let cy = height / 2;

  // 1. Hand tracking
  if (hands.length > 0) {

    // Index finger tip
    let finger = hands[0].keypoints[8];

    // Mirror the coordinates
    let targetX = width - finger.x;
    let targetY = finger.y;

    // Smooth hand movement
    if (!hasPosition) {
      handX = targetX;
      handY = targetY;
      hasPosition = true;
    } else {
      handX = lerp(handX, targetX, 0.25);
      handY = lerp(handY, targetY, 0.25);
    }

    // 2. Calculate angle
    let dx = handX - cx;
    let dy = handY - cy;

    let distance = dist(handX, handY, cx, cy);

    // Ignore movement near the center
    if (distance > 40) {

      let angle = atan2(dy, dx) + HALF_PI;

      // Convert to 0–360 degrees
      angle = (angle + TWO_PI) % TWO_PI;

      // 3. Select one circle
      let step = TWO_PI / numCircles;

      activeIndex =
        round(angle / step) % numCircles;
    }

  } else {
    hasPosition = false;
  }

  // Debug webcam
  if (debugMode) {
    push();
    translate(width, 0);
    scale(-1, 1);
    tint(255, 80);
    image(video, 0, 0, width, height);
    pop();
    noTint();
  }

  // 4. Draw circles
  for (let i = 0; i < numCircles; i++) {

    let angle =
      i * TWO_PI / numCircles - HALF_PI;

    let x = cx + cos(angle) * orbitRadius;
    let y = cy + sin(angle) * orbitRadius;

    noStroke();

    // Only one visible circle
    if (i === activeIndex) {
      fill(255);
      circle(x, y, circleSize);
    } else if (debugMode) {
      fill(45);
      circle(x, y, circleSize);
    }
  }

  // 5. Debug information
  if (debugMode) {

    noFill();
    stroke(100);
    circle(cx, cy, orbitRadius * 2);

    if (hands.length > 0) {
      stroke(0, 255, 100);
      line(cx, cy, handX, handY);

      noStroke();
      fill(0, 255, 100);
      circle(handX, handY, 12);
    }

    noStroke();
    fill(255);
    textSize(14);

    text("Active circle: " + activeIndex, 20, 25);
    text("Hands: " + hands.length, 20, 45);
    text("Press D to exit debug mode", 20, 65);
  }
}

function gotHands(results) {
  hands = results;
}

function keyPressed() {
  if (key === 'd' || key === 'D') {
    debugMode = !debugMode;
  }
}
