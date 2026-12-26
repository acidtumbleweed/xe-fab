// The boards xe-fab knows. Every size is in millimetres, measured on the board seen from above with its components
// up: x runs along `width` from the left edge, y along `depth` from the front edge. The four edges are named front
// (y = 0), back (y = depth), left (x = 0) and right (x = width).
//
// holes: mounting holes {x, y, d}. Boards without holes are held by corner posts instead.
// ports: openings the case needs: {name, edge, at (mm along the edge: x on front/back, y on left/right, to the port's
//        centre), width, height (mm), z (the port's bottom, mm above the board's top; negative = under the board)}.
// tall:  the tallest part on the board, mm above its top: the case leaves this much room (plus the top clearance).
//
// These come from the makers' mechanical drawings and common measurements. Boards vary between makers and revisions:
// measure yours before you order a case.

export const BOARDS = {
  'arduino-uno': {
    name: 'Arduino Uno R3',
    width: 68.6, depth: 53.3, thickness: 1.6, tall: 12,
    holes: [{ x: 14.0, y: 2.5, d: 3.2 }, { x: 15.3, y: 50.7, d: 3.2 }, { x: 66.1, y: 7.6, d: 3.2 }, { x: 66.1, y: 35.5, d: 3.2 }],
    ports: [
      { name: 'USB-B', edge: 'left', at: 38.1, width: 12.5, height: 11.5, z: 0 },
      { name: 'DC jack', edge: 'left', at: 7.6, width: 9.5, height: 11.5, z: 0 },
    ],
  },
  'arduino-nano': {
    name: 'Arduino Nano',
    width: 45, depth: 18, thickness: 1.6, tall: 8,
    holes: [{ x: 1.8, y: 1.8, d: 1.8 }, { x: 43.2, y: 1.8, d: 1.8 }, { x: 1.8, y: 16.2, d: 1.8 }, { x: 43.2, y: 16.2, d: 1.8 }],
    ports: [{ name: 'Mini-USB', edge: 'left', at: 9, width: 8.5, height: 4.5, z: 0 }],
  },
  'esp32-devkitc': {
    name: 'ESP32 DevKitC V4',
    width: 55, depth: 28, thickness: 1.6, tall: 6,
    holes: [],
    ports: [{ name: 'Micro-USB', edge: 'left', at: 14, width: 9, height: 4.5, z: 0 }],
  },
  'esp32-s3-devkitc': {
    name: 'ESP32-S3 DevKitC-1',
    width: 62.7, depth: 25.4, thickness: 1.6, tall: 6,
    holes: [],
    ports: [
      { name: 'USB-C (UART)', edge: 'left', at: 6.5, width: 10, height: 4.5, z: 0 },
      { name: 'USB-C (USB)', edge: 'left', at: 18.9, width: 10, height: 4.5, z: 0 },
    ],
  },
  'nodemcu-esp8266': {
    name: 'NodeMCU ESP8266 (v2, Amica)',
    width: 48.3, depth: 25.4, thickness: 1.6, tall: 6,
    holes: [{ x: 2.5, y: 2.5, d: 3 }, { x: 45.8, y: 2.5, d: 3 }, { x: 2.5, y: 22.9, d: 3 }, { x: 45.8, y: 22.9, d: 3 }],
    ports: [{ name: 'Micro-USB', edge: 'left', at: 12.7, width: 9, height: 4.5, z: 0 }],
  },
  'pi-pico': {
    name: 'Raspberry Pi Pico',
    width: 51, depth: 21, thickness: 1, tall: 4,
    holes: [{ x: 2, y: 4.8, d: 2.1 }, { x: 2, y: 16.2, d: 2.1 }, { x: 49, y: 4.8, d: 2.1 }, { x: 49, y: 16.2, d: 2.1 }],
    ports: [{ name: 'Micro-USB', edge: 'left', at: 10.5, width: 9, height: 4.5, z: 0 }],
  },
  'pi-zero-2w': {
    name: 'Raspberry Pi Zero 2 W',
    width: 65, depth: 30, thickness: 1.4, tall: 5,
    holes: [{ x: 3.5, y: 3.5, d: 2.75 }, { x: 61.5, y: 3.5, d: 2.75 }, { x: 3.5, y: 26.5, d: 2.75 }, { x: 61.5, y: 26.5, d: 2.75 }],
    ports: [
      { name: 'Mini-HDMI', edge: 'front', at: 12.4, width: 12, height: 5, z: 0 },
      { name: 'Micro-USB (data)', edge: 'front', at: 41.4, width: 9, height: 4.5, z: 0 },
      { name: 'Micro-USB (power)', edge: 'front', at: 54, width: 9, height: 4.5, z: 0 },
      { name: 'microSD', edge: 'left', at: 16.9, width: 13, height: 3, z: -2.5 },
    ],
  },
  'pi-4b': {
    name: 'Raspberry Pi 4 Model B',
    width: 85, depth: 56, thickness: 1.4, tall: 16,
    holes: [{ x: 3.5, y: 3.5, d: 2.75 }, { x: 61.5, y: 3.5, d: 2.75 }, { x: 3.5, y: 52.5, d: 2.75 }, { x: 61.5, y: 52.5, d: 2.75 }],
    ports: [
      { name: 'USB-C power', edge: 'front', at: 11.2, width: 10, height: 4.5, z: 0 },
      { name: 'Micro-HDMI 0', edge: 'front', at: 26, width: 8, height: 4.5, z: 0 },
      { name: 'Micro-HDMI 1', edge: 'front', at: 39.5, width: 8, height: 4.5, z: 0 },
      { name: 'Audio', edge: 'front', at: 53.5, width: 7, height: 7, z: 0 },
      { name: 'USB 3', edge: 'right', at: 9, width: 15, height: 16.5, z: 0 },
      { name: 'USB 2', edge: 'right', at: 27, width: 15, height: 16.5, z: 0 },
      { name: 'Ethernet', edge: 'right', at: 45.75, width: 17, height: 14, z: 0 },
      { name: 'microSD', edge: 'left', at: 28, width: 13, height: 3, z: -2.5 },
    ],
  },
  'pi-5': {
    name: 'Raspberry Pi 5',
    width: 85, depth: 56, thickness: 1.4, tall: 16,
    holes: [{ x: 3.5, y: 3.5, d: 2.75 }, { x: 61.5, y: 3.5, d: 2.75 }, { x: 3.5, y: 52.5, d: 2.75 }, { x: 61.5, y: 52.5, d: 2.75 }],
    ports: [
      { name: 'USB-C power', edge: 'front', at: 11.2, width: 10, height: 4.5, z: 0 },
      { name: 'Micro-HDMI 0', edge: 'front', at: 25.8, width: 8, height: 4.5, z: 0 },
      { name: 'Micro-HDMI 1', edge: 'front', at: 39.2, width: 8, height: 4.5, z: 0 },
      { name: 'Ethernet', edge: 'right', at: 10.2, width: 17, height: 14, z: 0 },
      { name: 'USB 2', edge: 'right', at: 29.1, width: 15, height: 16.5, z: 0 },
      { name: 'USB 3', edge: 'right', at: 47, width: 15, height: 16.5, z: 0 },
      { name: 'microSD', edge: 'left', at: 28, width: 13, height: 3, z: -2.5 },
    ],
  },
  custom: {
    name: 'Custom board',
    width: 60, depth: 40, thickness: 1.6, tall: 10,
    holes: [{ x: 3.5, y: 3.5, d: 3.2 }, { x: 56.5, y: 3.5, d: 3.2 }, { x: 3.5, y: 36.5, d: 3.2 }, { x: 56.5, y: 36.5, d: 3.2 }],
    ports: [],
  },
};

export const EDGES = ['front', 'back', 'left', 'right'];

// A board as a design keeps it: a copy, so the design can change it without touching the library.
export function boardCopy(key) {
  const b = BOARDS[key] || BOARDS.custom;
  return JSON.parse(JSON.stringify({ ...b, key: BOARDS[key] ? key : 'custom' }));
}
