import { parentPort, workerData } from 'node:worker_threads';
import { openStore, openDraw } from './draw.mjs';
const db = openStore(workerData);
parentPort.postMessage(openDraw(db));
db.close();
