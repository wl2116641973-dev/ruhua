import { MissingStrokes } from './MissingStrokes';
import { monetLosses } from '../data/monet';
import { pigments } from './CorridorArt';

export interface PlateRasters {
  night?:Uint8Array;
  pond?:Uint8Array;
  studies?:ReturnType<typeof pigments>[];
}

// Plate rasterisation is independent of the renderer and of saved progress.
const night=new MissingStrokes().pixels,pond=monetLosses().pixels;
const studies=Array.from({length:6},(_,i)=>pigments(i));
postMessage({night,pond,studies} satisfies PlateRasters,
  {transfer:[night.buffer,pond.buffer,...studies.map(s=>s.buffer)]});
