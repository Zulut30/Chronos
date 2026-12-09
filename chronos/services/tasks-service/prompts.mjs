import { resolveServicePath, servicesData } from '../paths.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const err = (msg, status = 400) => Object.assign(new Error(msg), {status});
// Local prompt library. Serialize library operations so first access, edits and trash
// moves cannot interleave across windows using the same service.
const PROMPTS = process.env.OLY_PROMPTS_DIR || path.join(servicesData, 'prompts');
const PROMPT_TRASH = process.env.OLY_PROMPTS_TRASH || path.join(servicesData, 'caches', 'prompts-trash');
const PROMPT_LIMIT = 64 * 1024;
const MODES = ['', 'default', 'plan', 'brainstorm', 'bug-hunter', 'design-plan'];
const STARTERS = [
  ['разбор-репо', 'Разбор репозитория', 'Точки входа, зависимости и проверка запуска', 'plan', 'Разбери репозиторий {{cursor}}. Найди точки входа и объясни на примере одного сценария, как связаны его модули. Укажи пути к файлам.'],
  ['бриф-по-доске', 'Бриф по доске', 'Решения, открытые вопросы и задачи', '', 'Составь бриф по доске {{cursor}}. Выдели цель, принятые решения и вопросы, на которые ещё нужен ответ.'],
  ['аудит-багов', 'Аудит багов', 'Проверка интерфейса и воспроизводимые дефекты', 'bug-hunter', 'Проверь пользовательский сценарий {{cursor}}. Для каждого подтверждённого дефекта запиши шаги, ожидаемый и фактический результат.'],
  ['бренд-кит', 'Бренд-кит', 'Палитра, типографика и примеры компонентов', 'design-plan', 'Разработай бренд-кит для {{cursor}}. Покажи палитру дня и ночи, шрифтовую пару и состояния основных компонентов.'],
];
function promptName(name) {
  if (typeof name !== 'string' || !/^[a-zа-яё0-9][a-zа-яё0-9_-]{0,63}$/u.test(name) ||
      /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name)) throw err('Имя шаблона: до 64 строчных букв, цифр, дефисов и подчёркиваний');
  return name;
}
function promptValue(input) {
  if (!input || typeof input !== 'object') throw err('Ожидается шаблон');
  const {name, title, description = '', mode = '', body} = input;
  promptName(name);
  if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
      typeof description !== 'string' || description.length > 350 ||
      /[\x00-\x1f\x7f]/.test(title + description)) throw err('Проверьте заголовок и описание');
  if (!MODES.includes(mode)) throw err('Неизвестный режим');
  if (typeof body !== 'string' || !body.trim() || body.includes('\0')) throw err('Введите текст шаблона');
  if (Buffer.byteLength(body) > PROMPT_LIMIT) throw err('Текст шаблона больше 64 КиБ', 413);
  return {name, title, description, mode, body};
}
function encodePrompt({name,title,description,mode,body}) {
  return ['---', 'name: ' + name, 'title: ' + JSON.stringify(title), 'description: ' + JSON.stringify(description),
    'mode: ' + mode, '---', body].join('\n');
}
const revisionOf = data => crypto.createHash('sha256').update(data).digest('hex');
async function libraryDir(dir) {
  await fsp.mkdir(dir, {recursive:true});
  if (path.relative(resolveServicePath(dir), await fsp.realpath(dir))) throw err('Недопустимая ссылка на каталог шаблонов');
}
let promptQueue = Promise.resolve();
function inLibrary(operation) {
  const result = promptQueue.then(async () => {
    await libraryDir(PROMPTS);
    const flag = path.join(PROMPTS, '.initialized');
    if (!fs.existsSync(flag)) {
      const entries = await fsp.readdir(PROMPTS);
      const pending = path.join(PROMPTS, '.seeding');
      if (!entries.length || entries.includes('.seeding')) {
        if (!entries.length) await fsp.writeFile(pending, '', {flag:'wx'});
        for (const [name,title,description,mode,body] of STARTERS) {
          try { await fsp.writeFile(path.join(PROMPTS, name + '.md'), encodePrompt({name,title,description,mode,body}), {flag:'wx'}); }
          catch (e) { if (e.code !== 'EEXIST') throw e; }
        }
        await fsp.rename(pending, flag);
      } else await fsp.writeFile(flag, '', {flag:'wx'});
    }
    return operation();
  });
  promptQueue = result.catch(() => {});
  return result;
}
async function readPrompt(name) {
  const file = path.join(PROMPTS, promptName(name) + '.md');
  const stat = await fsp.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw err('Недопустимый файл шаблона');
  if (stat.size > PROMPT_LIMIT + 4096) throw err('Слишком большой файл шаблона', 413);
  const raw = await fsp.readFile(file, 'utf8');
  const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!header) throw err('В файле шаблона отсутствует заголовок');
  const fields = {};
  for (const line of header[1].split(/\r?\n/)) {
    const m = /^(name|title|description|mode):[ \t]*(.*)$/.exec(line);
    if (!m) continue;
    const v = m[2].trim();
    fields[m[1]] = v.startsWith('"') ? JSON.parse(v) : v.replace(/^'(.*)'$/, '$1').replace(/''/g, "'");
  }
  if (fields.name !== name) throw err('Имя в заголовке не совпадает с именем файла');
  return {...promptValue({...fields, body:raw.slice(header[0].length)}), revision:revisionOf(raw)};
}
async function listPrompts() {
  const prompts = [], skipped = [];
  for (const entry of await fsp.readdir(PROMPTS, {withFileTypes:true})) {
    if (!entry.name.endsWith('.md')) continue;
    try { prompts.push(await readPrompt(entry.name.slice(0,-3))); }
    catch (e) { if (e.code !== 'ENOENT') skipped.push(entry.name); }
  }
  return {prompts:prompts.sort((a,b) => a.name.localeCompare(b.name,'ru')), skipped};
}
async function changePrompt(input, deleting) {
  const name = promptName(input?.name);
  const file = path.join(PROMPTS, name + '.md');
  let existing;
  try { existing = await readPrompt(name); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (deleting && !existing) throw err('Шаблон не найден', 404);
  if (input.revision !== undefined && (existing?.revision ?? null) !== input.revision) throw err('Шаблон изменился. Откройте актуальную версию.', 409);
  if (deleting) {
    await libraryDir(PROMPT_TRASH);
    await fsp.rename(file, path.join(PROMPT_TRASH, name + '-' + crypto.randomUUID() + '.md'));
    return {ok:true};
  }
  const prompt = promptValue(input);
  const raw = encodePrompt(prompt);
  const tmp = path.join(PROMPTS, '.' + crypto.randomUUID() + '.tmp');
  await fsp.writeFile(tmp, raw, {flag:'wx'});
  try { await fsp.rename(tmp, file); } finally { await fsp.rm(tmp, {force:true}); }
  return {...prompt, revision:revisionOf(raw)};
}
export function prompts(method, pathname, input) {
  if (method === 'GET' && pathname === '/api/prompts') return inLibrary(listPrompts);
  if (method !== 'POST') throw err('Метод не поддерживается', 405);
  return inLibrary(() => changePrompt(input, pathname.endsWith('/delete')));
}
