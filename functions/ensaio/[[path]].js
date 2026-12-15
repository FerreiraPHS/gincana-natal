import { onRequest as sorteio } from '../sorteio/[[path]].js';
import { runRehearsal } from '../_shared/ensaio.js';
export const onRequest = context => runRehearsal(context, sorteio);
