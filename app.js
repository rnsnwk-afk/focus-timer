import { $, $$, esc, load, store, uid, toast, icon, icons, plural, give } from './kit.js';

const NAMES = { work: 'Работа', short: 'Перерыв', long: 'Большой перерыв' };
const settings = { work: 25, short: 5, long: 15, every: 4, auto: false, sound: true, notify: false, ...load('focus-settings', {}) };
let tasks = load('focus-tasks', []);
let log = load('focus-log', []); // { at, min, task }
const state = { phase: 'work', running: false, endsAt: 0, left: settings.work * 60000, total: settings.work * 60000, round: 0, task: null, ...load('focus-state', {}) };
const save = () => { store('focus-state', state); store('focus-tasks', tasks); store('focus-log', log); store('focus-settings', settings); };
const left = () => (state.running ? Math.max(0, state.endsAt - Date.now()) : state.left);
const active = () => tasks.find((t) => t.id === state.task && !t.done);

// ---------- таймер ----------
// Время считается от момента окончания, а не тиками: вкладка может спать, счёт не собьётся.
function setPhase(phase, run = false) {
  state.phase = phase;
  state.total = state.left = settings[phase] * 60000;
  state.running = false;
  if (run) start(); else { save(); paint(); }
}
function start() {
  if (left() <= 0) state.left = state.total;
  state.endsAt = Date.now() + state.left;
  state.running = true;
  wake();
  unlockSound();
  save();
  paint();
}
function pause() {
  state.left = left();
  state.running = false;
  lock?.release?.();
  save();
  paint();
}
function next(finished, at = Date.now()) {
  const was = state.phase;
  if (was === 'work') {
    if (finished) {
      state.round++;
      const task = active();
      log.push({ at, min: Math.round(state.total / 60000), task: task?.text || '' });
      if (log.length > 5000) log = log.slice(-5000);
      if (task) task.spent = (task.spent || 0) + 1;
    }
    setPhase(finished && state.round % settings.every === 0 ? 'long' : 'short', finished && settings.auto && Date.now() - at < 60000);
  } else setPhase('work', finished && settings.auto && Date.now() - at < 60000);
  if (!finished) return;
  const text = was === 'work' ? `Готово! ${state.phase === 'long' ? 'Отдохните подольше' : 'Время перерыва'}` : 'Перерыв закончился, пора работать';
  if (settings.sound) chime(was === 'work');
  if (settings.notify && 'Notification' in window && Notification.permission === 'granted') try { new Notification(text, { tag: 'focus', icon: 'icon.svg' }); } catch { /* в телефоне нужны push-уведомления */ }
  toast(text);
  tasksView();
  stats();
}
function tick() {
  if (state.running && left() <= 0) next(true, state.endsAt);
  else face();
}

let lock;
async function wake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* не поддерживается */ } }
let audio;
const unlockSound = () => { try { audio ??= new AudioContext(); audio.resume(); } catch { /* без звука */ } };
function chime(done) {
  if (!audio) return;
  (done ? [523, 659, 784, 1047] : [784, 659, 784]).forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.2;
    o.frequency.value = f;
    o.type = 'sine';
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 1.2);
  });
}

// ---------- экран ----------
const LENGTH = 2 * Math.PI * 97;
$('.run').style.strokeDasharray = LENGTH;
function face() {
  const ms = left(), s = Math.ceil(ms / 1000), text = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  $('h1').textContent = text;
  $('.run').style.strokeDashoffset = LENGTH * (1 - ms / state.total);
  document.title = state.running || ms < state.total ? `${text} ${NAMES[state.phase]}` : 'Фокус: таймер помодоро';
}
function paint() {
  document.documentElement.dataset.phase = state.phase;
  face();
  $$('.clock .seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.phase === state.phase));
  $('#go').innerHTML = icon(state.running ? 'pause' : 'play') + (state.running ? 'Пауза' : left() < state.total ? 'Дальше' : 'Начать');
  $('.dial p').textContent = state.phase === 'work' ? active()?.text || 'Выберите задачу или просто начните' : state.phase === 'long' ? 'Пройдитесь, отдохните' : 'Встаньте и разомнитесь';
  const n = state.round % settings.every || (state.phase === 'long' ? settings.every : 0);
  $('.dots').innerHTML = Array.from({ length: settings.every }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  $('.dots').setAttribute('aria-label', `Помидоров в этом круге: ${n} из ${settings.every}`);
  tasksView();
}
function tasksView() {
  $('.tasks').innerHTML = tasks.map((t) => `<li data-id="${t.id}" class="${t.done ? 'done' : ''} ${t.id === state.task && !t.done ? 'now' : ''}"><button type="button" class="ib ck" data-act="done" aria-pressed="${!!t.done}" aria-label="Готово: ${esc(t.text)}">${icon('check', 18)}</button><button type="button" class="name" data-act="pick" ${t.done ? 'disabled' : ''}>${esc(t.text)}</button><span title="Сделано помидоров из запланированных">${t.spent || 0}/${t.plan}</span><button type="button" class="ib" data-act="del" aria-label="Удалить: ${esc(t.text)}">${icon('close', 18)}</button></li>`).join('');
  $('.empty').hidden = tasks.length > 0;
  const rest = tasks.filter((t) => !t.done).reduce((n, t) => n + Math.max(0, t.plan - (t.spent || 0)), 0);
  $('#finish').textContent = '';
  if (rest) {
    // конец работы: помидоры, перерывы между ними и остаток текущего
    let ms = 0, round = state.round;
    for (let i = 0; i < rest; i++) { ms += i === 0 && state.phase === 'work' ? left() : settings.work * 60000; round++; if (i < rest - 1) ms += settings[round % settings.every === 0 ? 'long' : 'short'] * 60000; }
    if (state.phase !== 'work') ms += left();
    $('#finish').textContent = `Осталось ${plural(rest, 'помидор', 'помидора', 'помидоров')}, закончите примерно в ${new Date(Date.now() + ms).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`;
  }
  $('#clear').hidden = !tasks.some((t) => t.done);
}
const word = (n, ...forms) => plural(n, ...forms).split(' ')[1];
const dayKey = (d) => new Date(d).toDateString();
const back = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
function stats() {
  const by = {};
  for (const e of log) (by[dayKey(e.at)] ??= []).push(e);
  const minutes = (list = []) => list.reduce((n, e) => n + e.min, 0), today = by[dayKey(Date.now())] || [];
  let streak = 0;
  for (let i = today.length ? 0 : 1; by[dayKey(back(i))]; i++) streak++;
  const m = minutes(today), hours = m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : m;
  $('.big').innerHTML = `<div><b>${today.length}</b><span>${word(today.length, 'помидор', 'помидора', 'помидоров')} сегодня</span></div><div><b>${hours}</b><span>${m >= 60 ? 'часов' : word(m, 'минута', 'минуты', 'минут')} в фокусе</span></div><div><b>${streak}</b><span>${word(streak, 'день', 'дня', 'дней')} подряд</span></div>`;
  // неделя с понедельника
  const monday = (new Date().getDay() + 6) % 7, days = Array.from({ length: 7 }, (_, i) => ({ list: by[dayKey(back(monday - i))], i })), top = Math.max(60, ...days.map((d) => minutes(d.list)));
  $('.week').innerHTML = days.map(({ list, i }) => { const v = minutes(list); return `<div class="${v ? 'has' : ''} ${i === monday ? 'today' : ''}"><span class="col">${v ? `<b>${v}</b>` : ''}<i style="--h:${(v / top) * 84}"></i></span>${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][i]}</div>`; }).join('');
}

// ---------- события ----------
$('#go').onclick = () => (state.running ? pause() : start());
$('#skip').onclick = () => { const old = { ...state }; next(false); toast('Этап пропущен', { label: 'Вернуть', run: () => { Object.assign(state, old); save(); paint(); } }); };
$('#reset').onclick = () => setPhase(state.phase);
$('.clock .seg').onclick = (e) => {
  const p = e.target.dataset.phase;
  if (!p || p === state.phase) return;
  const old = { ...state, left: left() }, begun = left() < state.total;
  setPhase(p);
  if (begun) toast('Прошлый этап остановлен', { label: 'Вернуть', run: () => { Object.assign(state, old); if (old.running) { state.running = true; state.endsAt = Date.now() + old.left; } save(); paint(); } });
};
$('.add').onsubmit = (e) => {
  e.preventDefault();
  const text = $('#task').value.trim();
  if (!text) return $('#task').focus();
  const t = { id: uid(), text, plan: Number($('#plan').value), spent: 0, done: false };
  tasks.push(t);
  if (!active()) state.task = t.id;
  $('#task').value = '';
  save();
  paint();
};
$('.tasks').onclick = (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.closest('li').dataset.id, i = tasks.findIndex((t) => t.id === id), t = tasks[i];
  if (b.dataset.act === 'pick') state.task = id;
  if (b.dataset.act === 'done') { t.done = !t.done; if (t.done && state.task === id) state.task = tasks.find((x) => !x.done)?.id || null; }
  if (b.dataset.act === 'del') { const old = tasks; tasks = tasks.filter((x) => x !== t); toast('Задача удалена', { label: 'Вернуть', run: () => { tasks = old; save(); paint(); } }); }
  save();
  paint();
  $(`[data-id="${id}"] [data-act="${b.dataset.act}"]`)?.focus();
};
$('#clear').onclick = () => { const old = tasks; tasks = tasks.filter((t) => !t.done); save(); paint(); toast('Готовые убраны', { label: 'Вернуть', run: () => { tasks = old; save(); paint(); } }); };
$('#csv').onclick = () => {
  if (!log.length) return toast('Пока нет ни одного помидора');
  const cell = (s) => `"${String(s).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
  give(new Blob(['\ufeffДата;Время;Минут;Задача\r\n' + log.map((e) => { const d = new Date(e.at); return [d.toLocaleDateString('ru'), d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }), e.min, cell(e.task)].join(';'); }).join('\r\n')], { type: 'text/csv' }), 'pomodoro.csv');
};
$('#open').onclick = () => {
  for (const k of ['work', 'short', 'long', 'every']) $('#s-' + k).value = settings[k];
  for (const k of ['auto', 'sound', 'notify']) $('#s-' + k).checked = settings[k];
  $('#settings').showModal();
};
$('#settings').addEventListener('change', async (e) => {
  const k = e.target.id.slice(2);
  if (e.target.type === 'checkbox') {
    settings[k] = e.target.checked;
    if (k === 'notify' && settings.notify) {
      const answer = 'Notification' in window ? await Notification.requestPermission().catch(() => 'denied') : 'denied';
      if (answer !== 'granted') { settings.notify = e.target.checked = false; toast('Браузер не разрешил уведомления'); }
    }
    if (k === 'sound' && settings.sound) { unlockSound(); chime(true); }
  } else {
    const v = Math.min(Number(e.target.max), Math.max(1, Math.round(Number(e.target.value)) || 1));
    settings[k] = e.target.value = v;
    // меняем текущий этап, только если он ещё не начат
    if (k === state.phase && !state.running && state.left === state.total) state.left = state.total = v * 60000;
  }
  save();
  paint();
});
addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea,button,dialog') || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Space') { e.preventDefault(); $('#go').click(); }
  if (e.code === 'KeyS') $('#skip').click();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (state.running) wake(); tick(); } });
icons();
paint();
stats();
tick();
setInterval(tick, 250);
