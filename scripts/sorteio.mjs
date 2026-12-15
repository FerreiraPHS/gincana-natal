import { randomBytes, randomInt, createCipheriv } from 'node:crypto';
import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const [outputArg, namesArg] = process.argv.slice(2);
if (!outputArg) throw new Error('Informe uma pasta nova fora do repositório: node scripts/sorteio.mjs <pasta> [participantes.json]');
const output = path.resolve(outputArg);
const parent = await realpath(path.dirname(output));
const final = path.join(parent, path.basename(output));
const relative = path.relative(root, final);
if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('A pasta de saída deve ficar fora do repositório.');
const data = JSON.parse(await readFile(namesArg ? path.resolve(namesArg) : path.join(root, 'src/data/public.json'), 'utf8'));
const input = Array.isArray(data) ? data : [...data.participantes, 'Paulo'];
if (!Array.isArray(input) || input.length < 2 || input.length > 200) throw new Error('Informe entre 2 e 200 participantes.');
const names = input.map(n => {
  if (typeof n !== 'string') throw new Error('Nome inválido.');
  const name = n.trim().normalize('NFC');
  if (!name || name.length > 100 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new Error('Nome inválido.');
  return name;
});
if (new Set(names.map(n => n.toLocaleLowerCase('pt-BR'))).size !== names.length) throw new Error('Há nomes duplicados.');
let targets;
do {
  targets = [...names];
  for (let i = targets.length - 1; i > 0; i--) { const j = randomInt(i + 1); [targets[i], targets[j]] = [targets[j], targets[i]]; }
} while (targets.some((n, i) => n === names[i]));
const distribution = [];
const envelopes = names.map((name, i) => {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(targets[i], 'utf8'), cipher.final(), cipher.getAuthTag()]);
  distribution.push({ nome: name, codigo: key.toString('base64url') });
  return { nome: name, iv: iv.toString('base64url'), dados: ciphertext.toString('base64url') };
});
await mkdir(final, { mode: 0o700 });
await writeFile(path.join(final, 'distribuicao-PRIVADA.json'), JSON.stringify(distribution, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
await writeFile(path.join(final, 'envelopes-publicos.json'), JSON.stringify({ versao: 1, envelopes }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log('Arquivos criados na pasta privada indicada. Nenhum resultado foi exibido.');
