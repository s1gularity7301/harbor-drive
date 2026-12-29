import { createFullInterior } from './full.js';
import { createSimpleInterior } from './simple.js';

export const createInterior = (ctx) => (ctx.quality.detail < 2 ? createSimpleInterior(ctx) : createFullInterior(ctx));
