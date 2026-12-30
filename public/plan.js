// The floor plan, as plain data: rooms, walls, furniture, and every spot someone can use.
// Units are metres. +x is east, +z is south (towards the viewer).
// Angles: 0 faces south, PI/2 east, PI north, -PI/2 west.

import { DHOL, PLACES as BHANGRA } from './bhangra.js';
import { GARBO, PLACES as GARBA } from './garba.js';

const { PI } = Math;
const EAST = PI / 2, WEST = -PI / 2, NORTH = PI, SOUTH = 0;

export const GROUND = { x0: -14.5, x1: 22, z0: -10.5, z1: 13.5 };
export const HOUSE = { x0: -12, x1: 12, z0: -8, z1: 6 };
export const GATE = { x: -0.75, z: 13.1, face: NORTH };
export const FRONT_DOOR = -0.75;
// Double doors in walls that run along x. They swing inwards (north).
export const DOORS = [
  { id: 'front', x: FRONT_DOOR, z: 6, width: 1.6 },
  { id: 'garden', x: 13.6, z: 0.8, width: 1.5 },
];

export const ROOMS = [
  { id: 'kitchen', name: 'Kitchen', x0: -12, x1: -5, z0: -8, z1: -1, wall: '#a9d5bd', floor: 'checker' },
  { id: 'computers', name: 'Computer room', x0: -5, x1: 7, z0: -8, z1: -1, wall: '#46679f', floor: 'carpet' },
  { id: 'bathroom', name: 'Bathroom', x0: 7, x1: 12, z0: -8, z1: -1, wall: '#8fd3db', floor: 'tiles' },
  { id: 'games', name: 'Game room', x0: 12, x1: 18.5, z0: -8, z1: 0.8, wall: '#6b4fb8', floor: 'arcade' },
  { id: 'living', name: 'Living room', x0: -12, x1: -2.5, z0: -1, z1: 6, wall: '#f3a683', floor: 'wood' },
  { id: 'hall', name: 'Hall', x0: -2.5, x1: 1, z0: -1, z1: 6, wall: '#f0d9ae', floor: 'wood' },
  { id: 'hall', name: 'Hall', x0: 1, x1: 12, z0: -1, z1: 0.8, wall: '#f0d9ae', floor: 'wood' },
  { id: 'bed1', name: 'Bedroom', x0: 1, x1: 6.5, z0: 0.8, z1: 6, wall: '#bfa8e0', floor: 'lilac' },
  { id: 'bed2', name: 'Bedroom', x0: 6.5, x1: 12, z0: 0.8, z1: 6, wall: '#f6cf6d', floor: 'sand' },
];

export function roomAt(x, z) {
  return ROOMS.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ??
    (x > -4.6 && x < 3.1 && z >= 6 && z < 8.1 ? { id: 'porch', name: 'Front porch' } : { id: 'garden', name: 'Garden' });
}

// Walls run along x (at a fixed z) or along z (at a fixed x). Gaps are [centre, width].
export const WALLS = [
  { along: 'x', at: -8, from: -12, to: 18.5, side: 'north', windows: [[-10.9, 1.3], [-8.0, 1.2], [6.0, 1.2], [10.6, 1.5]] },
  { along: 'x', at: 6, from: -12, to: 12, side: 'south', doors: [[FRONT_DOOR, 1.6]], windows: [[-9.4, 2.4], [-5.4, 1.8], [3.7, 1.8], [9.2, 1.8]] },
  { along: 'z', at: -12, from: -8, to: 6, side: 'west', windows: [[-5.6, 1.8], [-2.4, 1.2], [5.0, 0.9]] },
  { along: 'z', at: 12, from: 0.8, to: 6, side: 'east', windows: [[3.4, 1.4]] },
  { along: 'x', at: 0.8, from: 12, to: 18.5, side: 'south', doors: [[13.6, 1.5]], windows: [[16.6, 2]] },
  { along: 'z', at: 18.5, from: -8, to: 0.8, side: 'east', windows: [[-4.2, 2]] },
  { along: 'z', at: 12, from: -8, to: 0.8, doors: [[-0.1, 1.4]] },
  { along: 'x', at: -1, from: -12, to: 12, doors: [[-6, 1.6], [-0.75, 1.8], [9.5, 1.4]] },
  { along: 'x', at: 0.8, from: 1, to: 12, doors: [[2.3, 1.3], [7.8, 1.3]] },
  { along: 'z', at: -5, from: -8, to: -1, doors: [[-2.1, 1.4]] },
  { along: 'z', at: 7, from: -8, to: -1 },
  { along: 'z', at: -2.5, from: -1, to: 6, doors: [[1.2, 3]] },
  { along: 'z', at: 1, from: 0.8, to: 6 },
  { along: 'z', at: 6.5, from: 0.8, to: 6 },
];

const DESK_X = [0, 1, 2, 3, 4].map((i) => -2.9 + i * 1.7);

// type, x, z, facing, then the floor area it takes up (width along x, depth along z; 0 = walk over it).
export const FURNITURE = [
  // computer room
  ...DESK_X.flatMap((x, i) => [
    ['desk', x, -5.05, NORTH, 1.7, 0.85, i], ['desk', x, -4.2, SOUTH, 1.7, 0.85, i + 5],
    ['officeChair', x, -5.95, SOUTH, 0.5, 0.5, i], ['officeChair', x, -3.3, NORTH, 0.5, 0.5, i + 5],
  ]),
  ['bookshelf', -4.05, -7.68, SOUTH, 1.3, 0.45, 0], ['bookshelf', -2.75, -7.68, SOUTH, 1.3, 0.45, 1], ['bookshelf', -1.45, -7.68, SOUTH, 1.3, 0.45, 2],
  ['whiteboard', 2.05, -7.86, SOUTH, 3.8, 0.25],
  ...[-7.2, -6.1, -5.0, -3.9].map((z, i) => ['serverRack', 6.5, z, WEST, 0.75, 1.0, i]),
  ['beanbag', -2.75, -1.75, SOUTH, 0.8, 0.7, '#f2a541'], ['beanbag', 6.2, -2.0, WEST, 0.8, 0.7, '#e4572e'],
  ['phoneBar', 3.25, -1.3, SOUTH, 4.2, 0.35],
  ['plant', -4.55, -3.4, SOUTH, 0.4, 0.4, 1.2],

  // kitchen
  ['counter', -9.55, -7.6, SOUTH, 4.7, 0.65], ['fridge', -6.4, -7.5, SOUTH, 1.0, 0.8],
  ['sideCounter', -11.6, -5.8, EAST, 0.6, 2.4],
  ['diningTable', -8.3, -3.7, SOUTH, 2.4, 1.2],
  ['chair', -8.9, -4.7, SOUTH, 0.5, 0.5], ['chair', -7.7, -4.7, SOUTH, 0.5, 0.5], ['chair', -8.9, -2.7, NORTH, 0.5, 0.5], ['chair', -7.7, -2.7, NORTH, 0.5, 0.5],
  ['plant', -11.5, -1.6, SOUTH, 0.5, 0.5, 1.4],

  // living room
  ['rug', -9.0, 2.6, SOUTH, 0, 0], ['tv', -11.5, 2.6, EAST, 0.6, 2.8],
  ['sofa', -6.95, 2.6, WEST, 1.0, 2.9, 3], ['sofa', -9.6, -0.3, SOUTH, 2.1, 1.0, 2], ['armchair', -9.3, 5.15, NORTH, 1.1, 1.0],
  ['coffeeTable', -9.3, 2.6, SOUTH, 0.9, 1.6], ['floorLamp', -6.9, 4.7, SOUTH, 0.4, 0.4],
  ['recordPlayer', -3.9, -0.65, SOUTH, 1.5, 0.5], ['fishTank', -11.45, -0.3, EAST, 0.6, 1.1],
  ['piano', -3.0, 4.7, WEST, 0.7, 1.7], ['plant', -11.4, 5.4, SOUTH, 0.5, 0.5, 1.6],

  // hall
  ['runner', -0.75, 3.2, SOUTH, 0, 0], ['shoeRack', 0.68, 3.4, WEST, 0.45, 1.6], ['plant', 0.6, 5.4, SOUTH, 0.45, 0.45, 1.3],

  // bedrooms
  ['bed', 5.3, 1.75, WEST, 2.1, 1.15, '#ef6f8e'], ['bed', 5.3, 5.1, WEST, 2.1, 1.15, '#4f8fe0'], ['nightstand', 6.1, 3.45, WEST, 0.5, 0.5],
  ['wardrobe', 1.45, 4.9, EAST, 0.65, 1.7], ['roundRug', 3.1, 3.4, SOUTH, 0, 0, '#ffffff'], ['toys', 3.2, 5.2, SOUTH, 0, 0],
  ['bed', 10.8, 1.75, WEST, 2.1, 1.15, '#3fae8f'], ['bed', 10.8, 5.1, WEST, 2.1, 1.15, '#f0803c'], ['nightstand', 11.6, 3.45, WEST, 0.5, 0.5],
  ['wardrobe', 6.95, 4.9, EAST, 0.65, 1.7], ['roundRug', 8.8, 3.4, SOUTH, 0, 0, '#e4572e'], ['guitar', 8.2, 5.6, SOUTH, 0.5, 0.4],

  // bathroom
  ['sinks', 8.25, -7.6, SOUTH, 2.0, 0.6], ['bathtub', 10.7, -7.3, SOUTH, 2.2, 1.0], ['toilet', 11.45, -4.3, WEST, 0.8, 0.6],
  ['screen', 11.2, -5.2, SOUTH, 1.5, 0.1], ['screen', 11.2, -3.4, SOUTH, 1.5, 0.1], ['washer', 7.5, -3.0, EAST, 0.7, 1.5], ['bathMat', 10.7, -6.4, SOUTH, 0, 0],

  // game room
  ...[12.95, 14.05, 15.15, 16.25].map((x, i) => ['arcade', x, -7.4, SOUTH, 0.9, 0.9, i]),
  ['clawMachine', 12.6, -4.7, EAST, 0.9, 1.0], ['jukebox', 12.5, -2.5, EAST, 0.6, 1.0],
  ['poolTable', 15.5, -4.0, SOUTH, 2.6, 1.45], ['footballTable', 16.6, -0.95, SOUTH, 1.6, 0.85],
  ['popcornCart', 18.05, -2.45, WEST, 0.6, 0.8], ['plant', 18.1, 0.35, SOUTH, 0.45, 0.45, 1.3],

  // garden
  ['pond', -9.4, 10.2, SOUTH, 4.6, 2.9], ['gardenBench', -9.4, 7.75, SOUTH, 2.0, 0.6],
  ['tree', -13.0, 12.0, SOUTH, 0.7, 0.7, 1.15], ['tree', -13.3, 7.6, SOUTH, 0.7, 0.7, 0.85], ['tree', 7.4, 12.4, SOUTH, 0.7, 0.7, 0.9],
  ['tree', 17.0, 12.0, SOUTH, 0.7, 0.7, 1.2], ['appleTree', 20.4, -6.6, SOUTH, 0.7, 0.7, 1.1], ['appleTree', 20.3, -0.6, SOUTH, 0.7, 0.7, 0.85],
  ['vegPatch', 17.0, 4.2, SOUTH, 3.0, 4.2], ['hammock', 19.3, 8.5, SOUTH, 3.4, 0.9],
  ['picnicTable', 9.7, 10.0, SOUTH, 2.2, 2.0], ['barbecue', 14.2, 9.6, NORTH, 0.8, 0.6],
  ['flowerBed', -8.4, 6.55, SOUTH, 6.6, 0.6], ['flowerBed', 7.7, 6.55, SOUTH, 7.6, 0.6], ['flowerBed', 12.6, 3.6, EAST, 0.6, 4.2],
  ['mailbox', 0.55, 12.8, SOUTH, 0.4, 0.4], ['cat', 1.7, 6.55, SOUTH, 0, 0], ['ball', 12.3, 10.9, SOUTH, 0, 0], ['garbo', GARBO.x, GARBO.z, SOUTH, 0.6, 0.6],
  ['danceFloor', DHOL.x, DHOL.z, SOUTH, 0, 0], ['steppingStones', 0, 0, SOUTH, 0, 0],
];

const line = (n, x, z, dx, dz, face, pose, extra) =>
  Array.from({ length: n }, (_, i) => ({ x: x + i * dx, z: z + i * dz, face, pose, ...extra }));

// Where agents go while they work. Everything active happens in the computer room,
// except waiting for you, which is at the front door.
export const WORK = {
  desk: [...DESK_X.map((x) => ({ x, z: -5.9, face: SOUTH, pose: 'type' })), ...DESK_X.map((x) => ({ x, z: -3.35, face: NORTH, pose: 'type' }))],
  library: [...line(3, -4.05, -6.95, 1.3, 0, SOUTH, 'read'), { x: -2.75, z: -1.72, face: SOUTH, pose: 'readSit' }, { x: 6.15, z: -2.0, face: WEST, pose: 'readSit' }],
  board: line(4, 0.4, -7.1, 1.1, 0, NORTH, 'write'),
  terminal: line(4, 5.7, -7.2, 0, 1.1, EAST, 'poke'),
  phone: line(4, 1.6, -1.9, 1.1, 0, SOUTH, 'phone'),
  front: line(6, -3.7, 7.35, 1.15, 0, SOUTH, 'wave'),
};

// What agents get up to when they have nothing to do.
export const LIFE = [
  { id: 'tv', doing: 'Watching TV', weight: 3, spots: [...line(3, -7.05, 1.8, 0, 0.8, WEST, 'sofa'), { x: -10.05, z: -0.2, face: 0.35 * WEST, pose: 'sofa' }, { x: -9.15, z: -0.2, face: 0.35 * WEST, pose: 'sofa' }, { x: -9.3, z: 5.05, face: NORTH, pose: 'sofa' }] },
  { id: 'snack', doing: 'Having a snack', weight: 2, spots: [...line(2, -8.9, -4.65, 1.2, 0, SOUTH, 'eat'), ...line(2, -8.9, -2.75, 1.2, 0, NORTH, 'eat')] },
  { id: 'cook', doing: 'Cooking something', weight: 1.5, spots: [{ x: -9.5, z: -6.9, face: NORTH, pose: 'cook' }] },
  { id: 'coffee', doing: 'Making coffee', weight: 1.5, spots: [{ x: -7.75, z: -6.9, face: NORTH, pose: 'cook' }] },
  { id: 'brush', doing: 'Brushing their teeth', weight: 1.5, spots: line(2, 7.8, -6.95, 0.9, 0, NORTH, 'brush') },
  { id: 'laundry', doing: 'Doing the laundry', weight: 1, spots: [{ x: 8.3, z: -3.0, face: WEST, pose: 'cook' }] },
  { id: 'dance', doing: 'Dancing to a record', weight: 1, spots: [{ x: -4.3, z: 0.9, face: SOUTH, pose: 'dance' }, { x: -5.0, z: 4.9, face: SOUTH, pose: 'dance' }] },
  { id: 'piano', doing: 'Playing the piano', weight: 1, spots: [{ x: -3.75, z: 4.7, face: EAST, pose: 'cook' }] },
  { id: 'arcade', doing: 'Playing an arcade game', weight: 2.5, spots: line(4, 12.95, -6.6, 1.1, 0, NORTH, 'arcade') },
  { id: 'pool', doing: 'Playing pool', weight: 2, spots: [{ x: 16.0, z: -5.2, face: SOUTH, pose: 'pool' }, { x: 14.9, z: -2.8, face: NORTH, pose: 'pool' }] },
  { id: 'football', doing: 'Playing table football', weight: 2, spots: [{ x: 16.6, z: -1.7, face: SOUTH, pose: 'spin' }, { x: 16.6, z: -0.2, face: NORTH, pose: 'spin' }] },
  { id: 'claw', doing: 'Trying the claw machine', weight: 1, spots: [{ x: 13.4, z: -4.7, face: WEST, pose: 'arcade' }] },
  { id: 'darts', doing: 'Throwing darts', weight: 1, spots: [{ x: 17.6, z: -5.6, face: NORTH, pose: 'darts' }] },
  { id: 'walk', doing: 'Walking in the garden', weight: 3, spots: Array.from({ length: 12 }, () => ({ x: 4.6, z: 8.4, face: SOUTH, pose: 'stand' })) },
  { id: 'garba', doing: 'Dancing garba', weight: 2, spots: GARBA },
  { id: 'bhangra', doing: 'Dancing bhangra', weight: 2, spots: BHANGRA },
  { id: 'bench', doing: 'Sitting by the pond', weight: 1.5, spots: line(2, -9.85, 7.8, 0.9, 0, SOUTH, 'bench') },
  { id: 'water', doing: 'Watering the garden', weight: 2, spots: [{ x: 14.9, z: 4.2, face: EAST, pose: 'water' }, { x: 6.2, z: 7.5, face: NORTH, pose: 'water' }, { x: -6.4, z: 7.5, face: NORTH, pose: 'water' }] },
  { id: 'picnic', doing: 'Having a picnic', weight: 1.5, spots: [...line(2, 9.2, 9.0, 1.0, 0, SOUTH, 'eat'), ...line(2, 9.2, 11.0, 1.0, 0, NORTH, 'eat')] },
  { id: 'barbecue', doing: 'Running the barbecue', weight: 1, spots: [{ x: 14.2, z: 8.8, face: SOUTH, pose: 'cook' }] },
  { id: 'hammock', doing: 'Lying in the hammock', weight: 1, spots: [{ x: 18.45, z: 8.5, face: WEST, pose: 'lie', y: 0.72 }] },
  { id: 'sleep', doing: 'Asleep', weight: 1.5, spots: [[4.55, 1.75], [4.55, 5.1], [10.05, 1.75], [10.05, 5.1]].map(([x, z]) => ({ x, z, face: WEST, pose: 'sleep', y: 0.62 })) },
];

// A walk in the garden goes between random points from this list.
export const STROLL = [[-12, 9.2], [-6.2, 12.4], [-6.7, 8.5], [-1.2, 12.2], [0.4, 10.4], [4.4, 12.4], [4.6, 8.4], [7.4, 8.2], [12.2, 8.2], [12.4, 12.4],
  [15.8, 12.2], [16.6, 8], [20.2, 5.2], [13.7, 4.6], [13.7, 2], [20.4, 2.4], [20.2, -3.6], [16, -9.4], [8, -9.4], [-11, -9.4], [-13.4, 0], [-13.4, -6]];
