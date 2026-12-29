// The circuit as the game sees it: trackLine.js with three.js vectors.
import * as THREE from 'three';
import { createLine } from './trackLine.js';

export const createTrack = () => createLine(() => new THREE.Vector3());
