
let synth;
let delay;
let filter;

let letters = ["a", "w", "s", "e", "d", "f", "t",
               "g", "y", "h", "u", "j", "k"];

let keysDown = [];
let ripples = [];

function setup() {
  createCanvas(windowWidth, windowHeight);

  delay = new Tone.FeedbackDelay();

  delay.set({
    delayTime: 0.3,
    feedback: 0.4,
    wet: 0,
  });

  filter = new Tone.Filter().toDestination();

  filter.set({
    type: "lowpass",
    frequency: 1000,
    Q: 1,
  });

  delay.connect(filter);

  synth = new Tone.PolySynth();
  synth.volume.value = -10;

  synth.set({
    oscillator: {
      type: "fatsawtooth",
      count: 10,
      spread: 20
    },

    envelope: {
      attack: 0.05,
      decay: 0.2,
      sustain: 0.5,
      release: 1.5
    },
  });

  synth.connect(delay);
}

function keyFreq(steps) {
  return 261.63 * pow(2, steps / 12);
}

function draw() {
  background(15, 20, 30);

  // Mouse controls sound filter
  let cutoff = map(mouseX, 0, width, 100, 8000, true);
  filter.frequency.value = cutoff;

  // Mouse controls ripple size
  let rippleScale = map(mouseX, 0, width, 0.5, 3, true);

  let keyWidth = width / letters.length;

  // Draw keyboard
  for (let i = 0; i < letters.length; i++) {

    if (keysDown[i]) {
      fill(120, 200, 255);
    } else {
      fill(240);
    }

    stroke(30);
    rect(i * keyWidth, 0, keyWidth, 120);

    fill(30);
    noStroke();
    textAlign(CENTER, CENTER);
    text(letters[i], i * keyWidth + keyWidth / 2, 100);

    // Create repeated ripples while holding a key
    if (keysDown[i]) {

      let interval = floor(map(i, 0, 12, 20, 6));

      if (frameCount % interval === 0) {
        createRipple(i);
      }
    }
  }

  // Update and display ripples
  for (let i = ripples.length - 1; i >= 0; i--) {

    let r = ripples[i];

    r.radius += r.speed;
    r.alpha -= 2;

    noFill();

    stroke(
      120,
      200,
      255,
      r.alpha
    );

    strokeWeight(r.thickness);

    circle(
      r.x,
      r.y,
      r.radius * 2 * rippleScale
    );

    // Remove invisible ripples
    if (r.alpha <= 0) {
      ripples.splice(i, 1);
    }
  }
}

function createRipple(pitch) {

  let x = map(pitch, 0, 12, width * 0.1, width * 0.9);
  let y = (height + 120) / 2;

  ripples.push({
    x: x,
    y: y,

    radius: 5,

    speed: map(pitch, 0, 12, 2.5, 0.8),

    thickness: map(pitch, 0, 12, 3, 0.8),

    alpha: 255
  });
}

async function keyPressed(event) {

  await Tone.start();

  let letter = event.key.toLowerCase();

  for (let i = 0; i < letters.length; i++) {

    if (letter === letters[i] && !keysDown[i]) {

      keysDown[i] = true;

      synth.triggerAttack(keyFreq(i));

      createRipple(i);
    }
  }
}

function keyReleased(event) {

  let letter = event.key.toLowerCase();

  for (let i = 0; i < letters.length; i++) {

    if (letter === letters[i] && keysDown[i]) {

      keysDown[i] = false;

      synth.triggerRelease(keyFreq(i));
    }
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
