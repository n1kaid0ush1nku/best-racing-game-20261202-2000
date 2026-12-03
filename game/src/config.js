// Every tuning number and colour in one place. The circuit is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the Emberline Circuit. */
export const LAPS = 3;
/** Cars on the grid: the player plus five rivals. */
export const CAR_COUNT = 6;

/** The circuit: a closed loop this wide, in pixels, kerb to kerb. */
export const TRACK = {
  width: 116,
  halfWidth: 58,
  /** How far past the kerb a car may run before the soft wall pushes it back. */
  runoff: 64,
  /** Samples along the centreline the physics and the renderer share. */
  samples: 1400,
};

/** A boost pad: a strip across the track at this distance along the centreline. */
export const BOOST_PADS = [
  { s: 620, charge: 0.45 },
  { s: 1750, charge: 0.45 },
  { s: 120, charge: 0.5 },
];

export const CAR = {
  /** Half-length and half-width of the car body, in pixels. */
  halfLength: 17,
  halfWidth: 9,
  /** Engine acceleration, pixels per second squared. */
  accel: 240,
  /** Extra acceleration while boosting. */
  boostAccel: 180,
  brake: 420,
  /** Top speed on tarmac, pixels per second (about 207 km/h on the HUD's scale). */
  maxSpeed: 230,
  /** Top speed while boosting. */
  boostMaxSpeed: 330,
  /** Top speed crawling backwards. */
  maxReverse: 90,
  /** How fast the car turns at full lock, radians per second at reference speed. */
  steerRate: 2.7,
  /** The speed the steering rate is measured at; slower cars turn less, faster more. */
  steerReference: 110,
  /** Grip: how fast sideways slide dies, per second. High on tarmac, low while drifting. */
  grip: 9.5,
  driftGrip: 1.4,
  /** Drifting sharpens the steering this much. */
  driftSteer: 1.55,
  /** Rolling drag on tarmac, per second. */
  drag: 0.35,
  /** Extra drag on the grass, per second, and the speed cap there. */
  grassDrag: 1.6,
  grassSpeedCap: 120,
};

/** The drift-to-boost meter: drifting charges it, Shift spends it. */
export const BOOST = {
  /** Charge per second while drifting hard through a corner. */
  driftCharge: 0.42,
  /** Charge per second while sitting on a boost pad. */
  padCharge: 0.9,
  /** Minimum charge needed to start a boost. */
  minToBoost: 0.15,
  /** Drain per second while boosting. */
  drain: 0.55,
};

/** The countdown before the lights go out: three red lights, then green. */
export const COUNTDOWN = { lights: 3, lightSeconds: 0.8 };

export const PALETTE = {
  backdrop: '#0b1f14',
  grass: '#2e7d32',
  grassDark: '#276b2b',
  grassLight: '#35873a',
  asphalt: '#3a3f46',
  asphaltEdge: '#e8e8e8',
  kerbRed: '#d43d2a',
  kerbWhite: '#f2f2f2',
  startLine: '#f5f5f5',
  pad: '#29e6ff',
  padGlow: 'rgba(41,230,255,0.55)',
  minimapTrack: '#c8ccd4',
  panel: '#10151d',
  panelEdge: '#33405a',
  text: '#f2f5ff',
  muted: '#9aa7c2',
  accent: '#ffb02e',
  danger: '#ff4d5e',
  boost: '#29e6ff',
  skid: 'rgba(12,12,14,0.4)',
  smoke: 'rgba(220,220,220,0.5)',
  dust: 'rgba(190,170,120,0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'emberline-gp.best';

/** The six cars, told apart by colour, name and silhouette. */
export const DRIVERS = [
  { name: 'YOU', color: '#ffb02e', dark: '#b97a12', number: '7', skill: 1.0, isPlayer: true },
  { name: 'MARA', color: '#e5484d', dark: '#9c2b2f', number: '12', skill: 0.985 },
  { name: 'JUNO', color: '#4d7cfe', dark: '#2c4ea8', number: '23', skill: 0.97 },
  { name: 'KITO', color: '#37c978', dark: '#1f7a48', number: '44', skill: 0.955 },
  { name: 'SABLE', color: '#b06ee8', dark: '#6f3fa0', number: '8', skill: 0.94 },
  { name: 'PIER', color: '#e8e8e8', dark: '#8a8f98', number: '31', skill: 0.925 },
];
