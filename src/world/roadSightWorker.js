// Worker: finds out what is seen from where, one message per stretch of the course.
import { findSeen } from './roadSightLines.js';

self.onmessage = ({ data }) => { for (const found of findSeen(data, data.order)) if (found) self.postMessage(found); };
