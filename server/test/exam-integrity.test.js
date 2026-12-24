import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { JsonFileDatabaseAdapter } from '../database.js';

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'test-password-123';
const MINUTE = 60000;
const ORDER = ['перший', 'другий', 'третій', 'четвертий'];

let dir;
let child;
let base;
let adminToken;
let serverLog = '';

const question = { id: 'q1', type: 'single', text: 'Питання', options: ['а', 'б', 'в'], correct: 1 };

function seededSession(id, minutesAgo, extra = {}) {
  return {
    id, studentToken: 'tok', testId: 't1', studentName: id, studentId: '10-А',
    startedAt: Date.now() - minutesAgo * MINUTE, status: 'in_progress', trustScore: 100,
    incidentsCount: 0, answers: {}, partialAnswers: {}, questions: [question], isPaused: false,
    pausedAt: null, totalPausedMs: 0, attemptNumber: 1, previousSessionId: null,
    networkStats: { totalPings: 0, averageLatency: 0, packetLossCount: 0, disconnectsCount: 0 },
    ...extra
  };
}

async function api(method, url, { body, token, admin, headers = {} } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-session-token': token } : {}),
      ...(admin ? { 'x-admin-token': adminToken } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json() };
}

const start = (studentName, extra = {}) =>
  api('POST', '/api/sessions/start', { body: { studentName, studentId: '10-А', testId: 't1', ...extra } });
const submit = (id, token, answers) =>
  api('POST', '/api/sessions/submit', { token, body: { sessionId: id, answers } });
const adminSession = async id => (await api('GET', `/api/admin/sessions/${id}`, { admin: true })).data.session;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'secureexam-test-'));
  const dataFile = path.join(dir, 'data.json');
  await fs.writeFile(dataFile, JSON.stringify({
    tests: {
      t1: { id: 't1', title: 'Тест', durationMinutes: 15, questions: [question] },
      t2: {
        id: 't2', title: 'Порядок', durationMinutes: 15,
        questions: [
          { id: 'o1', type: 'ordering', text: 'Упорядкуйте', orderingItems: ORDER, correct: ORDER },
          { id: 'm1', type: 'matching', text: 'Пари', matchingPairs: [{ left: 'A', right: '1' }, { left: 'B', right: '2' }] }
        ]
      }
    },
    sessions: {
      expired: seededSession('expired', 60, { partialAnswers: { q1: 0 } }),
      extended: seededSession('extended', 60, { durationMinutes: 90 }),
      legacyExtra: seededSession('legacyExtra', 60, { extraTimeMinutes: 60 }),
      wasPaused: seededSession('wasPaused', 60, { totalPausedMs: 50 * MINUTE })
    },
    incidents: [], pings: {}, classes: {}, supportTickets: [], activeTestId: 't1'
  }));

  const port = await getFreePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['index.js'], {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(port),
      ENABLE_LOCAL_HTTPS: 'false',
      NODE_ENV: 'production',
      ADMIN_PASSWORD: PASSWORD,
      ADMIN_SECRET_FILE: path.join(dir, 'admin_secret.json'),
      SECUREEXAM_DATA_FILE: dataFile,
      DATABASE_URL: '',
      GEMINI_API_KEY: '',
      GOOGLE_SHEETS_WEBHOOK_URL: '',
      RENDER: '',
      TRUST_PROXY: ''
    }
  });
  child.stdout.on('data', d => { serverLog += d; });
  child.stderr.on('data', d => { serverLog += d; });

  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) break;
    } catch {}
    if (i > 100) throw new Error(`Server did not start:\n${serverLog}`);
    await new Promise(r => setTimeout(r, 100));
  }
  const login = await api('POST', '/api/admin/login', { body: { password: PASSWORD } });
  adminToken = login.data.token;
  assert.ok(adminToken);
});

after(async () => {
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await exited;
  }
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

test('a correct first submission is graded', async () => {
  const { data: s } = await start('Чесний');
  const res = await submit(s.id, s.studentToken, { q1: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.data.scorePercentage, 100);
});

const setReview = showCorrectAnswers =>
  api('POST', '/api/admin/settings', { admin: true, body: { showCorrectAnswers } });

test('correct answers are hidden until the teacher allows them', async () => {
  const { data: s } = await start('Розвідник');
  const res = await submit(s.id, s.studentToken, {});
  const status = () => api('GET', `/api/sessions/${s.id}/retake-status`, { token: s.studentToken });
  assert.equal(res.data.answerReviewHidden, true);
  assert.deepEqual(res.data.wrongAnswers, {});
  assert.deepEqual((await status()).data.wrongAnswers, {});

  const denied = await api('POST', '/api/admin/settings', { body: { showCorrectAnswers: true } });
  assert.equal(denied.status, 401);

  await setReview(true);
  assert.equal((await status()).data.wrongAnswers.q1.correctAnswer, 1);
  await setReview(false);
  assert.deepEqual((await status()).data.wrongAnswers, {});
});

test('resubmitting with the revealed answers does not change the result', async () => {
  await setReview(true);
  const { data: s } = await start('Повторний');
  const first = await submit(s.id, s.studentToken, {});
  assert.equal(first.data.scorePercentage, 0);
  const second = await submit(s.id, s.studentToken, { q1: first.data.wrongAnswers.q1.correctAnswer });
  assert.equal(second.status, 200);
  assert.equal(second.data.scorePercentage, 0);
  const save = await api('POST', `/api/sessions/${s.id}/answers`, { token: s.studentToken, body: { answers: { q1: 1 } } });
  assert.equal(save.status, 409);
  await setReview(false);
});

test('a parallel session cannot be submitted after the first one is finished', async () => {
  const { data: a } = await start('Паралельний');
  const { data: b } = await start('Паралельний');
  await submit(a.id, a.studentToken, {});
  assert.equal((await submit(b.id, b.studentToken, { q1: 1 })).status, 409);
});

test('the browser cannot turn off proctoring or grant itself a retake', async () => {
  const { data: s } = await start('Хитрий', { proctorBypassed: true });
  assert.equal(s.proctorBypassed, false);
  await submit(s.id, s.studentToken, {});
  assert.equal((await start('Хитрий', { proctorBypassed: true })).status, 409);
});

test('a retake allowed by the teacher works', async () => {
  const { data: s } = await start('Перескладання');
  await submit(s.id, s.studentToken, {});
  await api('POST', `/api/admin/sessions/${s.id}/allow-retake`, { admin: true });
  const { status, data: retake } = await start('Перескладання');
  assert.equal(status, 200);
  assert.equal(retake.attemptNumber, 2);
  assert.equal((await submit(retake.id, retake.studentToken, { q1: 1 })).data.scorePercentage, 100);
});

test('correct order and questions are not exposed', async () => {
  const pub = await api('GET', '/api/tests/t2');
  assert.deepEqual(pub.data.questions, []);
  assert.equal(pub.data.questionsCount, 2);

  const { data: s } = await start('Впорядкування', { testId: 't2' });
  const ordering = s.questions.find(q => q.id === 'o1');
  assert.equal(ordering.orderingItems, undefined);
  assert.deepEqual([...ordering.options].sort(), [...ORDER].sort());
  for (const q of s.questions) {
    assert.equal(q.correct, undefined);
    assert.equal(q.matchingPairs, undefined);
  }
  assert.equal((await submit(s.id, s.studentToken, { o1: ORDER })).data.rawScore, 1);
});

test('after time is up only autosaved answers count', async () => {
  const save = await api('POST', '/api/sessions/expired/answers', { token: 'tok', body: { answers: { q1: 1 } } });
  assert.equal(save.status, 403);
  assert.equal((await submit('expired', 'tok', { q1: 1 })).data.scorePercentage, 0);
});

test('added time and past pauses extend the deadline', async () => {
  for (const id of ['extended', 'legacyExtra', 'wasPaused']) {
    assert.equal((await submit(id, 'tok', { q1: 1 })).data.scorePercentage, 100, id);
  }
});

test('incident penalties cannot raise the trust score or forge identity', async () => {
  const { data: s } = await start('Інцидент');
  const send = incident => api('POST', '/api/incidents', { token: s.studentToken, body: { sessionId: s.id, incident } });
  await send({ type: 'x', category: 'cheating_attempt', penalty: 30 });
  const forged = await send({ type: 'x', category: 'info', penalty: -100, sessionId: 'other', id: 'fake' });
  assert.equal(forged.data.sessionId, s.id);
  assert.notEqual(forged.data.id, 'fake');
  assert.equal((await adminSession(s.id)).trustScore, 70);
});

test('only known avatars and colors are stored', async () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const { data: bad } = await start('Іван Франко', { avatar: { type: 'emoji', value: `/img/${evil}`, color: evil } });
  assert.equal(bad.avatar.type, 'initials');
  assert.equal(bad.avatar.value, 'ІФ');
  assert.match(bad.avatar.color, /^#[0-9a-f]{6}$/);
  const good = { type: 'emoji', value: '/img/avatars/fox.svg', color: '#10b981' };
  assert.deepEqual((await start('Леся', { avatar: good })).data.avatar, good);
});

test('live progress and ping values reach the teacher only as numbers', async () => {
  const { data: s } = await start('Сокет');
  const url = `${base.replace('http', 'ws')}/ws`;
  const open = async register => {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
    ws.send(JSON.stringify({ type: 'register', ...register }));
    return ws;
  };
  const received = [];
  const admin = await open({ role: 'admin', adminToken });
  admin.on('message', raw => received.push(JSON.parse(raw)));
  const student = await open({ role: 'student', sessionId: s.id, studentToken: s.studentToken });
  const waitFor = async type => {
    for (let i = 0; i < 100; i++) {
      const found = received.find(m => m.type === type && m.sessionId === s.id);
      if (found) return found;
      await new Promise(r => setTimeout(r, 20));
    }
    throw new Error(`No ${type} message`);
  };
  try {
    await waitFor('student_status_change');
    student.send(JSON.stringify({ type: 'student_progress', questionIndex: '<img>', totalQuestions: 5 }));
    student.send(JSON.stringify({ type: 'ping', latency: '<img>' }));
    const progress = await waitFor('student_progress');
    assert.equal(progress.questionIndex, 1);
    assert.equal(progress.totalQuestions, 5);
    assert.equal((await waitFor('student_ping')).latency, 0);
  } finally {
    student.terminate();
    admin.terminate();
  }
});

test('questions saved by the editor are graded correctly', async () => {
  const { data: t } = await api('POST', '/api/admin/tests', { admin: true, body: {
    title: 'Редактор', shuffleOptions: true,
    questions: [
      { id: 'f', type: 'fill_blanks', text: 'Озеро [Байкал], вершина [Еверест|Джомолунгма]', correct: [] },
      { id: 's', type: 'single', text: 'Вибір', options: ['а', 'б', 'в'], correct: [2] }
    ]
  } });
  await setReview(true);
  const { data: s } = await start('Редакторський', { testId: t.id });
  const right = s.questions.find(q => q.id === 's').options.indexOf('в');
  const res = await submit(s.id, s.studentToken, { f: { 0: 'байкал', 1: 'Джомолунгма' }, s: right });
  assert.equal(res.data.scorePercentage, 100);

  const { data: other } = await start('Помилковий', { testId: t.id });
  assert.equal(JSON.stringify(other.questions).includes('Байкал'), false);
  const wrong = await submit(other.id, other.studentToken, {});
  assert.deepEqual(wrong.data.wrongAnswers.f.correctAnswer, ['Байкал', 'Еверест']);
  await setReview(false);
});

test('numeric tolerance can be switched on while editing a question', async () => {
  const { data: t } = await api('POST', '/api/admin/tests', { admin: true, body: { title: 'Числа' } });
  const url = `/api/admin/tests/${t.id}/questions`;
  const { data: q } = await api('POST', url, { admin: true, body: { text: 'g?', type: 'numeric', correct: 9.8 } });
  await api('PUT', `${url}/${q.id}`, { admin: true, body: {
    text: 'g?', type: 'numeric', correct: 9.8, numericTolerance: 0.2, numericToleranceEnabled: true
  } });
  const { data: s } = await start('Числовий', { testId: t.id });
  assert.equal((await submit(s.id, s.studentToken, { [q.id]: '9,9' })).data.scorePercentage, 100);
});

test('import without AI understands marks of correct answers', async () => {
  const rawText = '1. Два плюс два?\nА) 3\nБ) 4 (+)\nВ) 2+2\n2. Парні?\nА) 2*\nБ) 3\nВ) 4*';
  const { data } = await api('POST', '/api/admin/ai-parse-import', { admin: true, body: { rawText } });
  assert.deepEqual(data.questions.map(q => [q.type, q.options, q.correct]), [
    ['single', ['3', '4', '2+2'], 1],
    ['multiple', ['2', '3', '4'], [0, 2]]
  ]);
});

test('points set in the editor change the grade, the default is 1', async () => {
  const single = { type: 'single', text: 'Вибір', options: ['а', 'б'], correct: 0 };
  const { data: t } = await api('POST', '/api/admin/tests', { admin: true, body: {
    title: 'Бали', questions: [{ ...single, id: 'big', points: 3 }, { ...single, id: 'plain' }]
  } });
  const { data: s } = await start('Ваговий', { testId: t.id });
  assert.deepEqual(s.questions.map(q => q.points), [3, 1]);
  const { data: r } = await submit(s.id, s.studentToken, { big: 0, plain: 1 });
  assert.deepEqual([r.rawScore, r.maxScore, r.scorePercentage, r.score12], [3, 4, 75, 9]);

  const stored = await adminSession(s.id);
  assert.equal(stored.maxScore, 4);
  assert.equal(stored.answers.big.earnedPoints, 3);
  const { data: board } = await api('GET', `/api/leaderboard?testId=${t.id}`);
  assert.equal(board[0].maxScore, 4);
});

test('partial credit is a share of the question points', async () => {
  const { data: t } = await api('POST', '/api/admin/tests', { admin: true, body: { title: 'Частково', questions: [
    { id: 'f', type: 'fill_blanks', text: '[один] і [два]', points: 4 },
    { id: 'bad', type: 'single', text: 'x', options: ['а', 'б'], correct: 0, points: -5 }
  ] } });
  const { data: s } = await start('Частковий', { testId: t.id });
  const { data: r } = await submit(s.id, s.studentToken, { f: { 0: 'один' }, bad: 1 });
  assert.deepEqual([r.rawScore, r.maxScore, r.scorePercentage], [2, 5, 40]);
});

test('sessions finished before points were counted keep their totals', async () => {
  const { data: s } = await start('Старий');
  assert.equal((await submit(s.id, s.studentToken, { q1: 1 })).data.maxScore, 1);
  assert.equal((await adminSession('expired')).maxScore, 1);
});

test('malformed requests get an answer instead of hanging', async () => {
  const signal = AbortSignal.timeout(3000);
  const list = await fetch(`${base}/api/tests?search[]=x`, { signal });
  assert.equal(list.status, 500);
  assert.ok((await list.json()).error);
  const broken = await fetch(`${base}/api/ping`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{', signal });
  assert.equal(broken.status, 400);
  const ticket = await api('POST', '/api/support/submit', { body: { type: 'bug', title: 5, description: ['x'] } });
  assert.equal(ticket.status, 200);
});

test('messages sent right after registration are not lost', async () => {
  const { data: s } = await start('Швидкий');
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  const types = [];
  ws.on('message', raw => types.push(JSON.parse(raw).type));
  await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
  try {
    ws.send(JSON.stringify({ type: 'register', role: 'student', sessionId: s.id, studentToken: s.studentToken }));
    ws.send(JSON.stringify({ type: 'ping', clientTimestamp: 1 }));
    for (let i = 0; i < 100 && !types.includes('pong'); i++) await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(types, ['exam_resumed', 'pong']);
  } finally {
    ws.terminate();
  }
});

test('overlapping global and personal pauses are credited once', async () => {
  const { data: plain } = await start('Пауза загальна');
  const { data: both } = await start('Пауза подвійна');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const begun = Date.now();
  await api('POST', `/api/admin/sessions/${both.id}/pause`, { admin: true, body: {} });
  await wait(150);
  await api('POST', '/api/admin/pause-exam', { admin: true, body: {} });
  await wait(300);
  await api('POST', `/api/admin/sessions/${both.id}/resume`, { admin: true, body: {} });
  await wait(150);
  await api('POST', '/api/admin/resume-exam', { admin: true, body: {} });
  const total = Date.now() - begun;

  const plainMs = (await adminSession(plain.id)).totalPausedMs;
  const bothMs = (await adminSession(both.id)).totalPausedMs;
  assert.ok(plainMs >= 430 && plainMs <= total, `plain ${plainMs} of ${total}`);
  assert.ok(bothMs >= 580 && bothMs <= total, `both ${bothMs} of ${total}`);
});

test('a class behind one IP is not rate limited', async () => {
  const headers = { 'x-forwarded-for': '203.0.113.5' };
  for (let batch = 0; batch < 10; batch++) {
    const results = await Promise.all(Array.from({ length: 60 }, () =>
      api('POST', '/api/ping', { headers, body: { clientTimestamp: 1 } })));
    assert.ok(results.every(r => r.status === 200));
  }
});

test('login limit cannot be bypassed with a forged X-Forwarded-For', async () => {
  let last;
  for (let i = 0; i < 16; i++) {
    last = await api('POST', '/api/admin/login', {
      headers: { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.9` },
      body: { password: 'wrong' }
    });
  }
  assert.equal(last.status, 429);
});

test('a damaged data file is preserved and restored from backup', async () => {
  const sub = await fs.mkdtemp(path.join(dir, 'db-'));
  const file = path.join(sub, 'data.json');
  const good = { tests: { keep: { id: 'keep', title: 'Важливий', questions: [] } }, sessions: {} };
  await fs.writeFile(file, JSON.stringify(good));
  const first = new JsonFileDatabaseAdapter(file);
  await first.init();
  await first.persist();

  await fs.writeFile(file, '{"tests": {"keep"');
  const second = new JsonFileDatabaseAdapter(file);
  await second.init();
  assert.ok(await second.getTest('keep'));
  const names = await fs.readdir(sub);
  const corrupt = names.find(n => n.startsWith('data.json.corrupt-'));
  assert.equal(await fs.readFile(path.join(sub, corrupt), 'utf-8'), '{"tests": {"keep"');
  assert.ok(JSON.parse(await fs.readFile(file, 'utf-8')).tests.keep);
});
