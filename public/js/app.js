import { ProctorEngine } from './proctor.js';

(function initTheme() {
  const btn = document.getElementById('themeToggleBtn');
  const apply = (t) => {
    document.documentElement.setAttribute('data-theme', t);
    if (document.body) document.body.setAttribute('data-theme', t);
    if (btn) {
      btn.innerHTML = `<img src="/img/icons/${t === 'dark' ? 'sun' : 'moon'}.svg" class="pixel-icon" alt="">`;
      btn.title = t === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему';
    }
    localStorage.setItem('theme', t);
    requestAnimationFrame(() => {
      if (typeof drawQuestionCanvas === 'function' && window.currentTest && window.currentTest.questions) {
        const q = window.currentTest.questions[window.currentQuestionIndex];
        if (q) drawQuestionCanvas(q.text);
      }
    });
  };
  apply(localStorage.getItem('theme') || 'light');
  if (btn) btn.addEventListener('click', () => {
    apply(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
})();

let isDebugMode = sessionStorage.getItem('dev_debug_mode') === '1';

async function checkDebugModeStatus() {
  try {
    const res = await fetch('/api/dev/debug-mode');
    if (res.ok) {
      const data = await res.json();
      isDebugMode = !!data.debugMode;
      updateDebugBadge();
    }
  } catch {}
}

function updateDebugBadge() {
  let badge = document.getElementById('debugModeBadge');
  if (isDebugMode) {
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'debugModeBadge';
      badge.className = 'device-pill';
      badge.style.background = 'rgba(234, 179, 8, 0.15)';
      badge.style.color = '#eab308';
      badge.style.border = '1px solid rgba(234, 179, 8, 0.4)';
      badge.style.fontWeight = '700';
      badge.style.display = 'inline-flex';
      badge.style.alignItems = 'center';
      badge.style.gap = '4px';
      badge.innerHTML = '<img src="/img/icons/settings.svg" class="pixel-icon inline" alt=""> Debug Mode';
      const row = document.querySelector('.device-badge-row');
      if (row) row.appendChild(badge);
    }
  } else {
    if (badge) badge.remove();
  }
}

function attachDebug5Clicks(el) {
  if (!el || el.dataset.debugBound) return;
  el.dataset.debugBound = '1';
  let clicks = 0;
  let timer = null;
  el.style.cursor = 'pointer';
  el.addEventListener('click', () => {
    clicks++;
    clearTimeout(timer);
    timer = setTimeout(() => {
      clicks = 0;
    }, 2000);

    if (clicks >= 5) {
      clicks = 0;
      clearTimeout(timer);
      const key = prompt('Введіть ключ доступу для режиму розробника (Debug Mode):');
      if (key === null) return;
      const cleanKey = key.trim();
      if (!cleanKey) return;

      toggleDebugMode(cleanKey);
    }
  });
}

async function toggleDebugMode(cleanKey) {
  try {
    const res = await fetch('/api/dev/debug-mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: cleanKey })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Невірний ключ доступу.', 'error');
      return;
    }

    isDebugMode = !!data.debugMode;
    sessionStorage.setItem('dev_debug_mode', isDebugMode ? '1' : '0');

    if (proctor) {
      proctor.isBypassed = isDebugMode;
    }
    if (currentSession) {
      currentSession.proctorBypassed = isDebugMode;
    }

    if (isDebugMode) {
      closeWarningModal();
      hideFatalOverlay();
      updateTrustScore(100);
      showToast('Debug Mode УВІМКНЕНО! Усі перевірки відключено.', 'warning');
    } else {
      showToast('Debug Mode ВИМКНЕНО! Захист відновлено.', 'success');
    }

    updateDebugBadge();
  } catch {
    showToast('Помилка перевірки ключа.', 'error');
  }
}

function setupDebugModeListener() {
  attachDebug5Clicks(document.getElementById('welcomeTitle'));
  attachDebug5Clicks(document.getElementById('testTitleDisplay'));
}

checkDebugModeStatus();
setupDebugModeListener();

let currentSession = null;
let currentTest = null;
let currentQuestionIndex = 0;
let userAnswers = {};
let questionTimings = {};
let currentQuestionStartTime = Date.now();
let availableTests = [];
let selectedTestId = 'demo-test-1';
let proctor = null;
let testTimer = null;
let testSecondsRemaining = 0;
let trustScore = 100;
let recordedIncidents = [];

const welcomeScreen = document.getElementById('welcomeScreen');
const testScreen = document.getElementById('testScreen');
const resultScreen = document.getElementById('resultScreen');

const testSelectInput = document.getElementById('testSelectInput');
const selectedTestInfoBadge = document.getElementById('selectedTestInfoBadge');
const studentNameInput = document.getElementById('studentNameInput');
const studentIdInput = document.getElementById('studentIdInput');
const startTestBtn = document.getElementById('startTestBtn');
const deviceTypePill = document.getElementById('deviceTypePill');

const testTitleDisplay = document.getElementById('testTitleDisplay');
const testTimerDisplay = document.getElementById('testTimerDisplay');
const trustScoreNumber = document.getElementById('trustScoreNumber');
const trustScoreCircle = document.getElementById('trustScoreCircle');
const trustStatusText = document.getElementById('trustStatusText');
const networkStatusDot = document.getElementById('networkStatusDot');
const networkStatusText = document.getElementById('networkStatusText');

const questionCounterBadge = document.getElementById('questionCounterBadge');
const questionProgressFill = document.getElementById('questionProgressFill');
const questionCanvas = document.getElementById('questionCanvas');
const optionsList = document.getElementById('optionsList');
const questionNavPills = document.getElementById('questionNavPills');

const prevQuestionBtn = document.getElementById('prevQuestionBtn');
const nextQuestionBtn = document.getElementById('nextQuestionBtn');
const submitTestBtn = document.getElementById('submitTestBtn');

const warningModal = document.getElementById('warningModal');
const warningTitle = document.getElementById('warningTitle');
const warningMessage = document.getElementById('warningMessage');
const warningCountdown = document.getElementById('warningCountdown');
const warningActionBtn = document.getElementById('warningActionBtn');

const summarySubmitModal = document.getElementById('summarySubmitModal');
const summaryModalIcon = document.getElementById('summaryModalIcon');
const summaryModalTitle = document.getElementById('summaryModalTitle');
const summaryModalMessage = document.getElementById('summaryModalMessage');
const summaryModalPillsWrap = document.getElementById('summaryModalPillsWrap');
const summaryBackBtn = document.getElementById('summaryBackBtn');
const summaryConfirmBtn = document.getElementById('summaryConfirmBtn');

function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const iconMap = {
    success: '/img/icons/check.svg',
    warning: '/img/icons/warning.svg',
    error: '/img/icons/blocked.svg',
    info: '/img/icons/bell.svg'
  };

  const toast = document.createElement('div');
  toast.className = `toast-card ${type}`;
  const iconSrc = iconMap[type] || iconMap.info;
  toast.innerHTML = `
    <span class="toast-icon"><img src="${iconSrc}" class="pixel-icon inline" alt=""></span>
    <div class="toast-body">${escapeHtml(message)}</div>
    <button class="toast-close" type="button" aria-label="Закрити">✕</button>
    <div class="toast-progress" style="animation-duration: ${duration}ms;"></div>
  `;

  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));

  const closeBtn = toast.querySelector('.toast-close');
  let timerId = null;
  const dismiss = () => {
    if (timerId) clearTimeout(timerId);
    toast.classList.remove('show');
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 280);
  };

  if (closeBtn) closeBtn.addEventListener('click', dismiss);
  timerId = setTimeout(dismiss, duration);
}

window.showToast = showToast;

function updateTestCurrentClock() {
  const el = document.getElementById('testCurrentClockDisplay');
  if (!el) return;
  const now = new Date();
  const hrs = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  el.textContent = `${hrs}:${mins}:${secs}`;
}
setInterval(updateTestCurrentClock, 1000);
updateTestCurrentClock();

const cameraStatusBlock = document.getElementById('cameraStatusBlock');
const cameraStatusIcon = document.getElementById('cameraStatusIcon');
const cameraStatusTitle = document.getElementById('cameraStatusTitle');
const cameraActionsRow = document.getElementById('cameraActionsRow');
const cameraRetryBtn = document.getElementById('cameraRetryBtn');

let isCameraReady = false;
let activeCameraStream = null;

function setCameraStatus(state) {
  if (state === 'checking') {
    isCameraReady = false;
    if (cameraStatusBlock) cameraStatusBlock.className = 'cam-compact-card status-checking';
    if (cameraStatusIcon) cameraStatusIcon.innerHTML = '<img src="/img/icons/hourglass.svg" class="pixel-icon inline" alt="">';
    if (cameraStatusTitle) cameraStatusTitle.textContent = 'Камера (необов\'язково)...';
    if (cameraActionsRow) cameraActionsRow.classList.add('hidden');
    if (startTestBtn) {
      startTestBtn.disabled = false;
      startTestBtn.style.opacity = '1';
      startTestBtn.style.cursor = 'pointer';
    }
  } else if (state === 'granted') {
    isCameraReady = true;
    if (cameraStatusBlock) cameraStatusBlock.className = 'cam-compact-card status-granted';
    if (cameraStatusIcon) cameraStatusIcon.innerHTML = '<img src="/img/icons/check.svg" class="pixel-icon inline" alt="">';
    if (cameraStatusTitle) cameraStatusTitle.textContent = 'Камера активна';
    if (cameraActionsRow) cameraActionsRow.classList.add('hidden');
    if (startTestBtn) {
      startTestBtn.disabled = false;
      startTestBtn.style.opacity = '1';
      startTestBtn.style.cursor = 'pointer';
    }
  } else if (state === 'denied') {
    isCameraReady = false;
    if (activeCameraStream) {
      activeCameraStream.getTracks().forEach(t => t.stop());
      activeCameraStream = null;
    }
    if (cameraStatusBlock) cameraStatusBlock.className = 'cam-compact-card status-denied';
    if (cameraStatusIcon) cameraStatusIcon.innerHTML = '<img src="/img/icons/blocked.svg" class="pixel-icon inline" alt="">';
    if (cameraStatusTitle) cameraStatusTitle.textContent = 'Без камери (необов\'язково)';
    if (cameraActionsRow) cameraActionsRow.classList.remove('hidden');
    if (startTestBtn) {
      startTestBtn.disabled = false;
      startTestBtn.style.opacity = '1';
      startTestBtn.style.cursor = 'pointer';
    }
  } else if (state === 'unavailable') {
    isCameraReady = false;
    if (activeCameraStream) {
      activeCameraStream.getTracks().forEach(t => t.stop());
      activeCameraStream = null;
    }
    if (cameraStatusBlock) cameraStatusBlock.className = 'cam-compact-card status-denied';
    if (cameraStatusIcon) cameraStatusIcon.innerHTML = '<img src="/img/icons/camera.svg" class="pixel-icon inline" alt="">';
    if (cameraStatusTitle) cameraStatusTitle.textContent = 'Камеру не виявлено';
    if (cameraActionsRow) cameraActionsRow.classList.add('hidden');
    if (startTestBtn) {
      startTestBtn.disabled = false;
      startTestBtn.style.opacity = '1';
      startTestBtn.style.cursor = 'pointer';
    }
  }
}

async function checkCameraPermission() {
  setCameraStatus('checking');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setCameraStatus('unavailable');
    return;
  }

  try {
    if (navigator.permissions && navigator.permissions.query) {
      const perm = await navigator.permissions.query({ name: 'camera' }).catch(() => null);
      if (perm && perm.state === 'denied') {
        setCameraStatus('denied');
        return;
      }
    }

    if (activeCameraStream && activeCameraStream.active) {
      setCameraStatus('granted');
      return;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
      audio: false
    });
    activeCameraStream = stream;
    setCameraStatus('granted');
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      setCameraStatus('denied');
    } else {
      setCameraStatus('unavailable');
    }
  }
}

if (cameraRetryBtn) {
  cameraRetryBtn.addEventListener('click', () => checkCameraPermission());
}

checkCameraPermission();

window.addEventListener('beforeunload', () => {
  if (activeCameraStream) {
    activeCameraStream.getTracks().forEach(t => t.stop());
  }
});


let livePingMs = 0;
async function measureLivePing() {
  const start = Date.now();
  try {
    const res = await fetch('/api/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientTimestamp: start }),
      cache: 'no-store'
    });
    if (res.ok) {
      livePingMs = Math.max(1, Date.now() - start);
      updateLivePingUI(livePingMs, true);
    } else {
      updateLivePingUI(0, false);
    }
  } catch {
    updateLivePingUI(0, false);
  }
}
setInterval(measureLivePing, 5000);
measureLivePing();

function updateLivePingUI(latency, isOnline) {
  const isHigh = latency > 250;
  if (networkStatusDot) networkStatusDot.className = isOnline ? (isHigh ? 'status-dot warning' : 'status-dot') : 'status-dot danger';
  if (networkStatusText) networkStatusText.textContent = isOnline ? `${latency} ms${isHigh ? ' (Високий пінг)' : ''}` : 'Офлайн';
  const testDot = document.getElementById('testLivePingDot');
  const testVal = document.getElementById('testLivePingValue');
  if (testDot) testDot.className = isOnline ? (isHigh ? 'status-dot warning' : 'status-dot') : 'status-dot danger';
  if (testVal) testVal.textContent = isOnline ? `${latency} ms` : 'Офлайн';
}

let answerSaveTimer = null;
function persistLocalSession() {
  if (!currentSession || !currentTest) return;
  const data = {
    sessionId: currentSession.id,
    studentToken: currentSession.studentToken || '',
    studentName: currentSession.studentName,
    studentId: currentSession.studentId,
    testId: currentTest.id,
    title: currentTest.title,
    currentQuestionIndex,
    userAnswers,
    startedAt: currentSession.startedAt,
    durationMinutes: currentTest.durationMinutes || 15
  };
  try {
    localStorage.setItem('secure_exam_active_session', JSON.stringify(data));
  } catch {}
  // Typing triggers this on every key, so network saves are grouped.
  clearTimeout(answerSaveTimer);
  answerSaveTimer = setTimeout(saveAnswersToServer, 400);
}

function saveAnswersToServer() {
  if (!currentSession || isSubmitting) return;
  fetch(`/api/sessions/${currentSession.id}/answers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-session-token': currentSession.studentToken || ''
    },
    body: JSON.stringify({
      answers: userAnswers,
      studentToken: currentSession.studentToken || ''
    })
  }).catch(() => {});
}

function checkCachedSession() {
  try {
    const savedName = localStorage.getItem('saved_student_name');
    const savedId = localStorage.getItem('saved_student_id');
    if (savedName && studentNameInput && !studentNameInput.value) studentNameInput.value = savedName;
    if (savedId && studentIdInput && !studentIdInput.value) studentIdInput.value = savedId;

    const raw = localStorage.getItem('secure_exam_active_session');
    if (!raw) return;
    const cached = JSON.parse(raw);
    if (!cached || !cached.sessionId) return;

    const banner = document.getElementById('resumeSessionBanner');
    const title = document.getElementById('resumeSessionTitle');
    const sub = document.getElementById('resumeSessionSub');
    const answeredCount = Object.keys(cached.userAnswers || {}).length;

    if (title) title.textContent = `Знайдено збережену сесію: ${cached.studentName}`;
    if (sub) sub.textContent = `Збережено відповідей: ${answeredCount}. Можна продовжити без втрати прогресу.`;
    if (banner) banner.classList.remove('hidden');

    const resumeBtn = document.getElementById('resumeSessionBtn');
    if (resumeBtn) {
      resumeBtn.onclick = () => resumeSession(cached);
    }
    const discardBtn = document.getElementById('discardSessionBtn');
    if (discardBtn) {
      discardBtn.onclick = () => {
        if (confirm('Скинути збережену спробу та розпочати новий тест?')) {
          localStorage.removeItem('secure_exam_active_session');
          banner.classList.add('hidden');
        }
      };
    }
  } catch (e) {
    console.error(e);
  }
}

async function resumeSession(cached) {
  try {
    const resumeBtn = document.getElementById('resumeSessionBtn');
    if (resumeBtn) {
      resumeBtn.disabled = true;
      resumeBtn.textContent = 'Відновлення...';
    }

    const res = await fetch(`/api/sessions/${cached.sessionId}/state?studentToken=${encodeURIComponent(cached.studentToken || '')}`, {
      headers: {
        'x-session-token': cached.studentToken || ''
      }
    });
    if (!res.ok && res.status !== 401 && res.status !== 404) {
      throw new Error('сервер тимчасово недоступний, спробуйте ще раз');
    }
    if (!res.ok) {
      localStorage.removeItem('secure_exam_active_session');
      showToast('Сесію на сервері не знайдено або вже завершено.', 'warning');
      const banner = document.getElementById('resumeSessionBanner');
      if (banner) banner.classList.add('hidden');
      return;
    }
    const state = await res.json();
    if (state.status === 'completed' || state.status === 'disqualified') {
      localStorage.removeItem('secure_exam_active_session');
      showToast('Цю сесію тестування вже було здано.', 'info');
      const banner = document.getElementById('resumeSessionBanner');
      if (banner) banner.classList.add('hidden');
      return;
    }

    currentSession = { ...state, studentToken: cached.studentToken || '' };
    currentTest = {
      id: state.testId,
      title: state.title || cached.title || 'Підсумковий екзамен',
      durationMinutes: state.durationMinutes || cached.durationMinutes || 15,
      questions: state.questions
    };

    userAnswers = { ...(cached.userAnswers || {}), ...(state.partialAnswers || {}) };
    currentQuestionIndex = cached.currentQuestionIndex || 0;
    if (currentQuestionIndex >= currentTest.questions.length) currentQuestionIndex = 0;

    trustScore = state.trustScore !== undefined ? state.trustScore : 100;
    updateTrustScore(trustScore);

    const remainingSecs = getRemainingSeconds(state);
    if (remainingSecs <= 0) {
      testSecondsRemaining = 0;
      updateTimerDisplay();
      showToast('Час на складання тесту вичерпано! Тест завершується автоматично...', 'warning');
      submitTest();
      return;
    }
    testSecondsRemaining = remainingSecs;

    proctor = new ProctorEngine({
      sessionId: currentSession.id,
      studentToken: currentSession.studentToken || '',
      studentName: currentSession.studentName,
      studentId: currentSession.studentId,
      clientIp: currentSession.clientIp || '127.0.0.1',
      cameraStream: activeCameraStream,
      proctorBypassed: !!state.proctorBypassed || isDebugMode,
      onIncident: (incident) => {
        if (isDebugMode || (proctor && (proctor.isBypassed || proctor.isExamPaused))) return;
        recordedIncidents.push(incident);
        if (incident.penalty) {
          updateTrustScore(trustScore - incident.penalty);
        }
      },
      onStatusChange: (statusData) => {
        updateLivePingUI(livePingMs, statusData.status !== 'offline');
      },
      onPingUpdate: (pingData) => {
        updateLivePingUI(pingData.latency, pingData.isOnline);
      },
      onTrustScoreUpdate: (newScore) => {
        updateTrustScore(newScore);
      },
      onWarning: (warningData) => {
        if (!warningData || isDebugMode || (proctor && proctor.isBypassed)) {
          closeWarningModal();
          return;
        }
        showWarningModal(warningData);
      },
      onFatalViolation: (fatalData) => {
        if (isDebugMode || (proctor && proctor.isBypassed)) return;
        showFatalOverlay(fatalData.reason);
      },
      onAdminUnlock: ({ trustScore: ts }) => {
        hideFatalOverlay();
        closeWarningModal();
        updateTrustScore(ts);
      },
      onAdminBypass: ({ trustScore: ts }) => {
        hideFatalOverlay();
        closeWarningModal();
        updateTrustScore(ts);
      }
    });

    if (proctor.isFullscreenSupported() && !isDebugMode && !state.proctorBypassed) {
      await proctor.enterFullscreen();
    }
    await proctor.start();

    initTestUI(true);
    if (state.isPaused) {
      proctor.isExamPaused = true;
      window.showExamPause(state.pauseMessage || 'Екзамен тимчасово зупинений викладачем');
    }
  } catch (err) {
    console.error(err);
    showToast('Помилка відновлення сесії: ' + err.message, 'error');
    const resumeBtn = document.getElementById('resumeSessionBtn');
    if (resumeBtn) {
      resumeBtn.disabled = false;
      resumeBtn.textContent = 'Продовжити';
    }
  }
}

checkCachedSession();

let publicClasses = [];
const classSelectInput = document.getElementById('classSelectInput');
const classAssignedHint = document.getElementById('classAssignedHint');
const testTopicSearchInput = document.getElementById('testTopicSearchInput');
const subjectFilterSelect = document.getElementById('subjectFilterSelect');
const topicFilterSelect = document.getElementById('topicFilterSelect');
const testsCountBadge = document.getElementById('testsCountBadge');

const _testUrlParam = new URLSearchParams(window.location.search).get('test');

if (_testUrlParam) {
  const classSelectWrap = document.getElementById('classSelectWrap');
  const classSelectInput = document.getElementById('classSelectInput');
  if (classSelectInput) classSelectInput.style.display = 'none';
  if (classSelectWrap) classSelectWrap.style.gridTemplateColumns = '1fr';
  const studentIdInputEl = document.getElementById('studentIdInput');
  if (studentIdInputEl) {
    studentIdInputEl.placeholder = 'Введіть клас: 10-А';
    const saved = localStorage.getItem('student_class_manual');
    if (saved) studentIdInputEl.value = saved;
    studentIdInputEl.addEventListener('change', () => {
      localStorage.setItem('student_class_manual', studentIdInputEl.value);
    });
  }
}

async function loadAvailableClasses() {
  if (_testUrlParam) return;
  if (!classSelectInput) return;
  try {
    const res = await fetch('/api/classes');
    if (!res.ok) return;
    publicClasses = await res.json();
    if (!publicClasses || publicClasses.length === 0) return;

    classSelectInput.innerHTML = '<option value="">Оберіть клас зі списку...</option>';
    publicClasses.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name} (${c.subject || 'Географія'})`;
      classSelectInput.appendChild(opt);
    });

    const savedId = localStorage.getItem('saved_student_id');
    if (savedId) {
      const matched = publicClasses.find(c => c.name.toLowerCase() === savedId.toLowerCase());
      if (matched) {
        classSelectInput.value = matched.id;
        updateClassSelection();
      }
    }

    classSelectInput.addEventListener('change', () => {
      updateClassSelection();
      renderTestOptions();
    });
  } catch (err) {
    console.error(err);
  }
}

function updateClassSelection() {
  const chosenClassId = classSelectInput ? classSelectInput.value : '';
  const chosen = publicClasses.find(c => c.id === chosenClassId);
  if (chosen) {
    if (studentIdInput) studentIdInput.value = chosen.name;
    if (classAssignedHint) {
      const count = (chosen.assignedTests || []).length;
      if (count > 0) {
        classAssignedHint.style.display = 'inline-flex';
        classAssignedHint.style.alignItems = 'center';
        classAssignedHint.style.gap = '4px';
        classAssignedHint.innerHTML = `<img src="/img/icons/check.svg" class="pixel-icon inline" alt=""> Для класу ${escapeHtml(chosen.name)} закріплено ${count} тестів`;
        classAssignedHint.classList.remove('hidden');
      } else {
        classAssignedHint.classList.add('hidden');
      }
    }
  } else {
    if (classAssignedHint) classAssignedHint.classList.add('hidden');
  }
}

function populateSubjectFilter() {
  if (!subjectFilterSelect) return;
  const currentVal = subjectFilterSelect.value;
  const subjects = [...new Set(availableTests.map(t => (t.subject || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
  subjectFilterSelect.innerHTML = '<option value="">Усі предмети</option>';
  subjects.forEach(sb => {
    const opt = document.createElement('option');
    opt.value = sb;
    opt.textContent = sb;
    if (sb === currentVal) opt.selected = true;
    subjectFilterSelect.appendChild(opt);
  });
}

function populateTopicFilter() {
  if (!topicFilterSelect) return;
  const currentVal = topicFilterSelect.value;
  const selectedSubject = subjectFilterSelect ? subjectFilterSelect.value.trim().toLowerCase() : '';
  let pool = availableTests;
  if (selectedSubject) {
    pool = pool.filter(t => (t.subject || '').trim().toLowerCase() === selectedSubject);
  }
  const topics = [...new Set(pool.map(t => (t.topic || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
  topicFilterSelect.innerHTML = '<option value="">Усі теми</option>';
  topics.forEach(tp => {
    const opt = document.createElement('option');
    opt.value = tp;
    opt.textContent = tp;
    if (tp === currentVal) opt.selected = true;
    topicFilterSelect.appendChild(opt);
  });
  if (currentVal && !topics.includes(currentVal)) {
    topicFilterSelect.value = '';
  }
}

function renderTestOptions() {
  if (!testSelectInput) return;
  const q = testTopicSearchInput ? testTopicSearchInput.value.trim().toLowerCase() : '';
  const selectedSubject = subjectFilterSelect ? subjectFilterSelect.value.trim().toLowerCase() : '';
  const selectedTopic = topicFilterSelect ? topicFilterSelect.value.trim().toLowerCase() : '';

  let filtered = availableTests.slice();

  if (!_testUrlParam && !window._isServerLiteMode) {
    const chosenClassId = classSelectInput ? classSelectInput.value : '';
    const chosenClass = publicClasses.find(c => c.id === chosenClassId);
    if (chosenClass && Array.isArray(chosenClass.assignedTests) && chosenClass.assignedTests.length > 0) {
      const assignedSet = new Set(chosenClass.assignedTests);
      filtered = filtered.filter(t => assignedSet.has(t.id));
    }
  }

  if (selectedSubject) {
    filtered = filtered.filter(t => (t.subject || '').trim().toLowerCase() === selectedSubject);
  }

  if (selectedTopic) {
    filtered = filtered.filter(t => (t.topic || '').trim().toLowerCase() === selectedTopic);
  }

  if (q) {
    filtered = filtered.filter(t =>
      (t.title || '').toLowerCase().includes(q) ||
      (t.topic || '').toLowerCase().includes(q) ||
      (t.subject || '').toLowerCase().includes(q) ||
      (t.tags || []).some(tag => tag.toLowerCase().includes(q))
    );
  }

  filtered.sort((a, b) => (a.subject || '').localeCompare(b.subject || '', 'uk') || (a.topic || '').localeCompare(b.topic || '', 'uk') || (a.title || '').localeCompare(b.title || '', 'uk'));

  if (testsCountBadge) {
    testsCountBadge.textContent = `${filtered.length} тестів`;
  }

  testSelectInput.innerHTML = '';
  if (filtered.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Тестів за цим фільтром не знайдено';
    testSelectInput.appendChild(opt);
    if (selectedTestInfoBadge) selectedTestInfoBadge.innerHTML = '';
    return;
  }

  const distinctSubjects = [...new Set(filtered.map(t => (t.subject || '').trim() || 'Без предмета'))];
  if (distinctSubjects.length > 1) {
    const grouped = {};
    filtered.forEach(t => {
      const s = (t.subject || '').trim() || 'Інші предмети';
      if (!grouped[s]) grouped[s] = [];
      grouped[s].push(t);
    });
    Object.keys(grouped).sort((a, b) => a.localeCompare(b, 'uk')).forEach(subjName => {
      const grp = document.createElement('optgroup');
      grp.label = subjName;
      grouped[subjName].forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        const topicLabel = t.topic ? `[${t.topic}] ` : '';
        opt.textContent = `${topicLabel}${t.title} (${t.questionsCount} пит., ${t.durationMinutes} хв)`;
        grp.appendChild(opt);
      });
      testSelectInput.appendChild(grp);
    });
  } else {
    filtered.forEach(t => {
      const opt = document.createElement('option');
      opt.value = t.id;
      const subjLabel = (distinctSubjects.length > 1 && t.subject) ? `[${t.subject}] ` : '';
      const topicLabel = t.topic ? `[${t.topic}] ` : '';
      opt.textContent = `${subjLabel}${topicLabel}${t.title} (${t.questionsCount} пит., ${t.durationMinutes} хв)`;
      testSelectInput.appendChild(opt);
    });
  }

  if (filtered.some(t => t.id === selectedTestId)) {
    testSelectInput.value = selectedTestId;
  } else if (filtered[0]) {
    selectedTestId = filtered[0].id;
    testSelectInput.value = selectedTestId;
  }

  updateSelectedBadge();
}

function updateSelectedBadge() {
  const cur = availableTests.find(t => t.id === ((testSelectInput && testSelectInput.value) || selectedTestId));
  const activeTestTitleDisplay = document.getElementById('activeTestTitleDisplay');
  const smartTestSubjectText = document.getElementById('smartTestSubjectText');
  const smartTestTopicBadge = document.getElementById('smartTestTopicBadge');
  const startBtn = document.getElementById('startTestBtn');
  if (cur) {
    selectedTestId = cur.id;
    const welcomeTitle = document.getElementById('welcomeTitle');
    if (welcomeTitle) welcomeTitle.textContent = cur.title;
    if (smartTestSubjectText) {
      smartTestSubjectText.textContent = cur.subject || 'Тестування';
    }
    if (smartTestTopicBadge) {
      smartTestTopicBadge.textContent = cur.topic || 'Загальний контроль';
      smartTestTopicBadge.style.display = 'inline-block';
    }
    if (activeTestTitleDisplay) {
      activeTestTitleDisplay.textContent = cur.title;
      activeTestTitleDisplay.classList.remove('skeleton');
    }
    if (selectedTestInfoBadge) {
      selectedTestInfoBadge.innerHTML = `
        <span class="smart-test-chip"><img src="/img/icons/timer.svg" class="pixel-icon inline" alt=""> ${cur.durationMinutes} хв</span>
        <span class="smart-test-chip"><img src="/img/icons/report.svg" class="pixel-icon inline" alt=""> ${cur.questionsCount} питань</span>
        <span class="smart-test-chip highlight"><img src="/img/icons/star.svg" class="pixel-icon inline" alt=""> 12 балів</span>
      `;
    }
    if (startBtn) startBtn.classList.remove('start-btn-disabled');
  } else {
    if (smartTestTopicBadge) smartTestTopicBadge.style.display = 'none';
    if (activeTestTitleDisplay) {
      activeTestTitleDisplay.innerHTML = '<div class="skeleton-line skeleton" style="width:80%"></div><div class="skeleton-line skeleton" style="width:55%"></div>';
    }
    if (selectedTestInfoBadge) selectedTestInfoBadge.innerHTML = '';
    if (startBtn) startBtn.classList.add('start-btn-disabled');
  }
}

async function loadAvailableTests() {
  try {
    const res = await fetch('/api/tests');
    if (!res.ok) return;
    availableTests = await res.json();
    if (!availableTests || availableTests.length === 0) return;

    const urlParams = new URLSearchParams(window.location.search);
    const testIdFromUrl = urlParams.get('test');

    if (testIdFromUrl) {
      selectedTestId = testIdFromUrl;
    } else {
      try {
        const activeRes = await fetch('/api/active-test');
        if (activeRes.ok) {
          const activeData = await activeRes.json();
          if (activeData && activeData.id) {
            selectedTestId = activeData.id;
          }
          const isLite = !!(activeData && activeData.liteMode);
          window._isServerLiteMode = isLite;
          const classSelectWrap = document.getElementById('classSelectWrap');
          const classSelectInput = document.getElementById('classSelectInput');
          const studentIdInputEl = document.getElementById('studentIdInput');
          if (isLite) {
            if (classSelectInput) classSelectInput.style.display = 'none';
            if (classSelectWrap) classSelectWrap.style.gridTemplateColumns = '1fr';
            if (studentIdInputEl) {
              studentIdInputEl.placeholder = 'Введіть клас: 10-А';
              const saved = localStorage.getItem('student_class_manual');
              if (saved) studentIdInputEl.value = saved;
              studentIdInputEl.addEventListener('change', () => {
                localStorage.setItem('student_class_manual', studentIdInputEl.value);
              });
            }
          } else {
            if (classSelectInput) classSelectInput.style.display = '';
            if (classSelectWrap) classSelectWrap.style.gridTemplateColumns = '1fr 1fr';
            if (studentIdInputEl) {
              studentIdInputEl.placeholder = 'Або введіть: 10-А';
            }
          }
        }
      } catch {}
    }

    if (!selectedTestId || !availableTests.some(t => t.id === selectedTestId)) {
      if (availableTests[0]) selectedTestId = availableTests[0].id;
    }

    renderTestOptions();
    if (testSelectInput) testSelectInput.value = selectedTestId;
    updateSelectedBadge();
  } catch (err) {
    console.error(err);
  }
}

loadAvailableClasses();
loadAvailableTests();

const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || ('ontouchstart' in window);
if (deviceTypePill) {
  deviceTypePill.innerHTML = isMobile ? '<img src="/img/icons/mobile.svg" class="pixel-icon inline" alt=""> Мобільний пристрій' : '<img src="/img/icons/desktop.svg" class="pixel-icon inline" alt=""> Персональний комп\'ютер';
}

document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el || !el.tagName) return;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    if (proctor) proctor.isInputFocused = true;
    if (isMobile && el.closest && el.closest('#testScreen')) {
      setTimeout(() => {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
      }, 220);
    }
  }
});

document.addEventListener('focusout', () => {
  setTimeout(() => {
    const active = document.activeElement;
    const tag = active && active.tagName ? active.tagName.toUpperCase() : '';
    if (proctor) {
      proctor.isInputFocused = (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT');
    }
  }, 280);
});

startTestBtn.addEventListener('click', async () => {
  const name = studentNameInput.value.trim() || (isDebugMode ? 'Тестер' : '');
  const studentId = studentIdInput.value.trim() || (isDebugMode ? '10-Debug' : '');

  if (!name) {
    showToast('Будь ласка, введіть ваше прізвище та ім\'я', 'warning');
    return;
  }

  if (!studentId) {
    showToast('Будь ласка, введіть ваш клас', 'warning');
    return;
  }

  localStorage.setItem('saved_student_name', name);
  localStorage.setItem('saved_student_id', studentId);

  let resumeSessionId = null;
  let resumeSessionToken = '';
  try {
    const raw = localStorage.getItem('secure_exam_active_session');
    if (raw) {
      const cached = JSON.parse(raw);
      if (cached && cached.sessionId && cached.studentName.toLowerCase() === name.toLowerCase()) {
        resumeSessionId = cached.sessionId;
        resumeSessionToken = cached.studentToken || '';
      }
    }
  } catch {}

  try {
    startTestBtn.disabled = true;
    startTestBtn.textContent = 'Підготовка системи...';

    const chosenTestId = (testSelectInput && testSelectInput.value) ? testSelectInput.value : selectedTestId || 'demo-test-1';
    const testRes = await fetch(`/api/tests/${chosenTestId}`);
    if (!testRes.ok) throw new Error('Помилка завантаження тесту');
    currentTest = await testRes.json();
    questionTimings = {};
    currentQuestionStartTime = Date.now();

    const sessionRes = await fetch('/api/sessions/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': resumeSessionToken
      },
      body: JSON.stringify({
        studentName: name,
        studentId: studentId,
        testId: currentTest.id,
        avatar: getStudentAvatar(),
        resumeSessionId,
        studentToken: resumeSessionToken,
        clientInfo: {
          isMobile,
          userAgent: navigator.userAgent,
          screenWidth: window.screen.width,
          screenHeight: window.screen.height
        }
      })
    });

    if (!sessionRes.ok) {
      const errBody = await sessionRes.json().catch(() => ({}));
      throw new Error(errBody.error || 'Помилка реєстрації сесії');
    }
    currentSession = await sessionRes.json();
    if (currentSession.questions && currentSession.questions.length > 0) {
      currentTest.questions = currentSession.questions;
    }
    if (currentSession.durationMinutes) {
      currentTest.durationMinutes = currentSession.durationMinutes;
    }

    if (currentSession.partialAnswers) {
      userAnswers = { ...userAnswers, ...currentSession.partialAnswers };
    }

    if (currentSession.trustScore !== undefined) {
      trustScore = currentSession.trustScore;
      updateTrustScore(trustScore);
    }

    if (currentSession.isResumed && currentSession.startedAt) {
      testSecondsRemaining = Math.max(1, getRemainingSeconds(currentSession));
    }

    proctor = new ProctorEngine({
      sessionId: currentSession.id,
      studentToken: currentSession.studentToken || '',
      studentName: name,
      studentId: studentId,
      clientIp: currentSession.clientIp || '127.0.0.1',
      cameraStream: activeCameraStream,
      proctorBypassed: !!currentSession.proctorBypassed || isDebugMode,
      onIncident: (incident) => {
        if (isDebugMode || (proctor && (proctor.isBypassed || proctor.isExamPaused))) return;
        recordedIncidents.push(incident);
        if (incident.penalty) {
          updateTrustScore(trustScore - incident.penalty);
        }
      },
      onStatusChange: (statusData) => {
        updateLivePingUI(livePingMs, statusData.status !== 'offline');
      },
      onPingUpdate: (pingData) => {
        updateLivePingUI(pingData.latency, pingData.isOnline);
      },
      onTrustScoreUpdate: (newScore) => {
        updateTrustScore(newScore);
      },
      onWarning: (warningData) => {
        if (!warningData || isDebugMode || (proctor && proctor.isBypassed)) {
          closeWarningModal();
          return;
        }
        showWarningModal(warningData);
      },
      onFatalViolation: (fatalData) => {
        if (isDebugMode || (proctor && proctor.isBypassed)) return;
        showFatalOverlay(fatalData.reason);
      },
      onAdminUnlock: ({ trustScore: ts }) => {
        hideFatalOverlay();
        closeWarningModal();
        updateTrustScore(ts);
      },
      onAdminBypass: ({ trustScore: ts }) => {
        hideFatalOverlay();
        closeWarningModal();
        updateTrustScore(ts);
      }
    });

    if (proctor.isFullscreenSupported() && !isDebugMode && !currentSession.proctorBypassed) {
      await proctor.enterFullscreen();
    }
    await proctor.start();

    persistLocalSession();
    initTestUI(currentSession.isResumed);
    if (currentSession.isPaused) {
      proctor.isExamPaused = true;
      window.showExamPause(currentSession.pauseMessage || 'Екзамен тимчасово зупинений викладачем');
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Помилка запуску', 'error', 5500);
    startTestBtn.disabled = false;
    startTestBtn.textContent = 'Розпочати тестування';
  }
});

function initTestUI(isResuming = false) {
  welcomeScreen.classList.add('hidden');
  testScreen.classList.remove('hidden');

  testTitleDisplay.textContent = currentTest.title || 'Підсумковий тест';
  attachDebug5Clicks(testTitleDisplay);
  if (isDebugMode && proctor) {
    proctor.isBypassed = true;
    closeWarningModal();
    hideFatalOverlay();
  }
  if (!isResuming) {
    testSecondsRemaining = (currentTest.durationMinutes || 15) * 60;
  }
  startTimer();

  renderNavPills();
  renderQuestion(currentQuestionIndex || 0);
}

function formatScore(item) {
  return `${Math.round((item.rawScore || 0) * 100) / 100} з ${item.maxScore ?? item.totalQuestions ?? 0}`;
}

// Uses the server clock: the clock on the student's device may be wrong.
function getRemainingSeconds(state) {
  const now = state.serverNow || Date.now();
  const elapsed = Math.max(0, Math.floor((now - state.startedAt - Number(state.totalPausedMs || 0)) / 1000));
  return (state.durationMinutes || currentTest.durationMinutes || 15) * 60 - elapsed;
}

let isSyncingTimer = false;
async function syncTestTimer(missedSeconds = 0) {
  if (isSyncingTimer || isSubmitting || !currentSession || !currentTest) return;
  isSyncingTimer = true;
  try {
    const res = await fetch(`/api/sessions/${currentSession.id}/state`, {
      headers: { 'x-session-token': currentSession.studentToken || '' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const state = await res.json();
    if (state.durationMinutes) currentTest.durationMinutes = state.durationMinutes;
    testSecondsRemaining = Math.max(0, getRemainingSeconds(state));
  } catch {
    testSecondsRemaining = Math.max(0, testSecondsRemaining - missedSeconds);
  } finally {
    isSyncingTimer = false;
  }
  updateTimerDisplay();
}
window.syncTestTimer = syncTestTimer;

function startTimer() {
  if (testTimer) clearInterval(testTimer);
  updateTimerDisplay();

  let lastTick = Date.now();
  testTimer = setInterval(() => {
    const gap = Math.round((Date.now() - lastTick) / 1000);
    lastTick = Date.now();
    testSecondsRemaining--;
    // Browsers stop timers while the phone is locked or the tab is in the background.
    if (gap > 5) syncTestTimer(gap - 1);
    updateTimerDisplay();

    if (testSecondsRemaining <= 0) {
      clearInterval(testTimer);
      if (typeof closeSummaryModal === 'function') closeSummaryModal();
      const wm = document.getElementById('warningModal');
      if (wm) wm.classList.add('hidden');
      const tw = document.getElementById('teacherWarningOverlay');
      if (tw) tw.classList.add('hidden');
      const lb = document.getElementById('imageLightboxModal');
      if (lb) lb.classList.add('hidden');
      showToast('Час на складання тесту вичерпано! Тест завершується автоматично...', 'warning');
      submitTest();
    }
  }, 1000);
}

function updateTimerDisplay() {
  const mins = Math.floor(testSecondsRemaining / 60);
  const secs = testSecondsRemaining % 60;
  const el = document.getElementById('testTimerDisplay');
  if (el) el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const ring = document.getElementById('timerRingVal');
  if (ring) {
    const totalSeconds = (currentTest && currentTest.durationMinutes ? currentTest.durationMinutes : 15) * 60;
    const circumference = 113.1;
    const ratio = Math.max(0, testSecondsRemaining / totalSeconds);
    ring.style.strokeDashoffset = circumference - ratio * circumference;
    ring.setAttribute('class', 'timer-ring-val');
    if (testSecondsRemaining <= 60) ring.classList.add('danger');
    else if (testSecondsRemaining <= 180) ring.classList.add('warning');
  }

  const statusEl = document.getElementById('timerStatusText');
  if (statusEl) {
    if (testSecondsRemaining <= 60) {
      statusEl.textContent = 'Мало часу!';
      statusEl.style.color = 'var(--accent-red)';
    } else if (testSecondsRemaining <= 180) {
      statusEl.textContent = 'Увага';
      statusEl.style.color = 'var(--accent-amber)';
    } else {
      statusEl.textContent = 'Таймер';
      statusEl.style.color = 'var(--accent-blue)';
    }
  }

  if (testSecondsRemaining <= 300) {
    const ts = document.getElementById('testScreen');
    if (ts) ts.classList.remove('zen-timer-hidden');
  }
}

window.extendTestTimer = function(minutes) {
  const addedSecs = (parseInt(minutes, 10) || 5) * 60;
  testSecondsRemaining += addedSecs;
  updateTimerDisplay();

  const toast = document.createElement('div');
  toast.className = 'cam-copy-toast';
  toast.style.background = 'rgba(59, 130, 246, 0.95)';
  toast.innerHTML = `<img src="/img/icons/timer.svg" class="pixel-icon inline" alt=""> Вчитель додав +${minutes} хв до вашого часу!`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
};

window.pauseTestTimer = function() {
  if (testTimer) clearInterval(testTimer);
};

window.resumeTestTimer = function() {
  startTimer();
};

window.showExamPause = function(message) {
  const overlay = document.getElementById('examPauseOverlay');
  const msg = document.getElementById('examPauseMessage');
  if (overlay) {
    if (msg) msg.textContent = message || 'Екзамен тимчасово зупинений викладачем. Зачекайте...';
    overlay.style.display = 'flex';
    if (typeof window.pauseTestTimer === 'function') window.pauseTestTimer();
  }
};

window.hideExamPause = function() {
  const overlay = document.getElementById('examPauseOverlay');
  if (overlay) {
    overlay.style.display = 'none';
    if (typeof window.resumeTestTimer === 'function') window.resumeTestTimer();
  }
};

function isQuestionAnswered(q) {
  if (!q) return false;
  const ans = userAnswers[q.id];
  if (q.type === 'multiple') {
    return Array.isArray(ans) && ans.length > 0;
  }
  if (q.type === 'matching') {
    return !!(ans && typeof ans === 'object' && Object.keys(ans).length > 0);
  }
  if (q.type === 'ordering') {
    return Array.isArray(ans) && ans.length > 0;
  }
  if (q.type === 'true_false') {
    return ans === 0 || ans === 1;
  }
  if (q.type === 'short_answer' || q.type === 'numeric') {
    return ans !== undefined && ans !== null && String(ans).trim().length > 0;
  }
  if (q.type === 'fill_blanks') {
    return !!(ans && typeof ans === 'object' && Object.values(ans).some(v => String(v).trim().length > 0));
  }
  if (q.type === 'hotspot') {
    return !!(ans && typeof ans === 'object' && ans.x !== undefined && ans.y !== undefined);
  }
  return ans !== undefined && ans !== null && ans !== '';
}

function getUnansweredQuestions() {
  if (!currentTest || !Array.isArray(currentTest.questions)) return [];
  const list = [];
  currentTest.questions.forEach((q, idx) => {
    if (!isQuestionAnswered(q)) {
      list.push({ index: idx, number: idx + 1, question: q });
    }
  });
  return list;
}

function renderNavPills() {
  questionNavPills.innerHTML = '';
  currentTest.questions.forEach((q, idx) => {
    const isAnswered = isQuestionAnswered(q);
    const pill = document.createElement('div');
    pill.className = 'pill-item' + (idx === currentQuestionIndex ? ' active' : '') + (isAnswered ? ' answered' : '');
    pill.textContent = idx + 1;
    pill.addEventListener('click', () => {
      renderQuestion(idx);
    });
    questionNavPills.appendChild(pill);
  });
}

function renderQuestion(index, direction = 'right') {
  if (currentTest && currentTest.questions && currentTest.questions[currentQuestionIndex]) {
    const prevQId = currentTest.questions[currentQuestionIndex].id;
    const elapsed = Math.max(1, Math.round((Date.now() - currentQuestionStartTime) / 1000));
    questionTimings[prevQId] = (questionTimings[prevQId] || 0) + elapsed;
  }
  currentQuestionStartTime = Date.now();

  const prevIndex = currentQuestionIndex;
  currentQuestionIndex = index;
  const slideDir = index > prevIndex ? 'right' : 'left';

  const question = currentTest.questions[index];

  if (proctor) {
    proctor.sendProgress(index + 1, currentTest.questions.length);
  }

  const pointsNote = currentTest.questions.some(q => q.points > 1) ? ` • ${question.points || 1} б.` : '';
  questionCounterBadge.textContent = `Питання ${index + 1} з ${currentTest.questions.length}${pointsNote}`;
  const progressPercent = ((index + 1) / currentTest.questions.length) * 100;
  questionProgressFill.style.width = `${progressPercent}%`;

  const wmTextEl = document.getElementById('antiAiWatermarkText');
  if (wmTextEl) {
    const sName = (currentSession && currentSession.studentName) || (studentNameInput ? studentNameInput.value : '') || 'Учень';
    const sId = (currentSession && currentSession.id) ? currentSession.id.slice(0, 8) : 'PROCTOR';
    wmTextEl.textContent = `Захист від AI • ${sName} [${sId}]`;
  }

  const mathEl = document.getElementById('questionMathText');
  const hasMath = /[$\\]/.test(question.text || '');
  if (hasMath && mathEl) {
    mathEl.textContent = question.text;
    mathEl.classList.remove('hidden');
    if (questionCanvas) questionCanvas.classList.add('hidden');
    renderKatex(mathEl);
  } else {
    if (mathEl) mathEl.classList.add('hidden');
    if (questionCanvas) questionCanvas.classList.remove('hidden');
    drawQuestionCanvas(question.text);
  }

  const qImgWrap = document.getElementById('questionImageWrap');
  if (qImgWrap) {
    const qImages = Array.isArray(question.images) && question.images.length > 0
      ? question.images
      : (question.imageUrl ? [question.imageUrl] : []);
    if (qImages.length > 0) {
      qImgWrap.innerHTML = qImages.map((u, i) => `
        <img class="question-img" src="${escapeHtml(u)}" alt="Зображення ${i + 1}" style="max-height: 280px; max-width: 100%; border-radius: var(--radius-sm); border: 1px solid var(--border); object-fit: contain; background: var(--bg-elevated); margin: 4px; cursor: zoom-in;" onclick="window.openImageLightbox('${escapeHtml(u)}')">
      `).join('');
      qImgWrap.classList.remove('hidden');
    } else {
      qImgWrap.innerHTML = '';
      qImgWrap.classList.add('hidden');
    }
  }

  optionsList.innerHTML = '';

  if (question.type === 'multiple') {
    const currentAnswers = Array.isArray(userAnswers[question.id]) ? userAnswers[question.id] : [];
    (question.options || []).forEach((optText, optIdx) => {
      const item = document.createElement('div');
      const isSelected = currentAnswers.includes(optIdx);
      item.className = 'option-item multi-choice' + (isSelected ? ' selected' : '');

      item.innerHTML = `
        <div class="option-indicator">
          <div class="option-indicator-inner">${isSelected ? '<img src="/img/icons/check.svg" style="width:12px;height:12px;" alt="">' : ''}</div>
        </div>
        <div class="option-text">${escapeHtml(optText)}</div>
      `;

      item.addEventListener('click', () => {
        let cur = Array.isArray(userAnswers[question.id]) ? [...userAnswers[question.id]] : [];
        if (cur.includes(optIdx)) {
          cur = cur.filter(i => i !== optIdx);
          item.classList.remove('selected');
          const check = item.querySelector('.option-indicator-inner');
          if (check) check.textContent = '';
        } else {
          cur.push(optIdx);
          item.classList.add('selected');
          const check = item.querySelector('.option-indicator-inner');
          if (check) check.innerHTML = '<img src="/img/icons/check.svg" style="width:12px;height:12px;" alt="">';
        }
        userAnswers[question.id] = cur.sort((a, b) => a - b);
        persistLocalSession();
        renderNavPills();
      });

      optionsList.appendChild(item);
    });
  } else if (question.type === 'matching') {
    const layout = document.createElement('div');
    layout.className = 'matching-layout';

    const leftItems = Array.isArray(question.matchingLeft) ? question.matchingLeft : [];
    const rightItems = Array.isArray(question.matchingRight) ? question.matchingRight : [];
    const userMap = (userAnswers[question.id] && typeof userAnswers[question.id] === 'object') ? userAnswers[question.id] : {};

    leftItems.forEach((leftText, leftIdx) => {
      const row = document.createElement('div');
      row.className = 'matching-pair-row';

      const leftEl = document.createElement('div');
      leftEl.className = 'matching-pair-left';
      leftEl.innerHTML = `<strong>${leftIdx + 1}.</strong> ${escapeHtml(leftText)}`;

      const arrow = document.createElement('div');
      arrow.className = 'matching-pair-arrow';
      arrow.innerHTML = '<img src="/img/icons/link.svg" class="pixel-icon inline" alt="">';

      const select = document.createElement('select');
      select.className = 'matching-pair-select';
      select.innerHTML = '<option value="">-- Оберіть відповідник --</option>';

      rightItems.forEach((rightText, rightIdx) => {
        const opt = document.createElement('option');
        opt.value = rightIdx;
        opt.textContent = `${String.fromCharCode(65 + rightIdx)}) ${rightText}`;
        if (String(userMap[leftIdx]) === String(rightIdx)) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });

      select.addEventListener('change', () => {
        if (!userAnswers[question.id] || typeof userAnswers[question.id] !== 'object') {
          userAnswers[question.id] = {};
        }
        if (select.value === '') {
          delete userAnswers[question.id][leftIdx];
        } else {
          userAnswers[question.id][leftIdx] = parseInt(select.value, 10);
        }
        persistLocalSession();
        renderNavPills();
      });

      row.appendChild(leftEl);
      row.appendChild(arrow);
      row.appendChild(select);
      layout.appendChild(row);
    });
    optionsList.appendChild(layout);
  } else if (question.type === 'ordering') {
    const layout = document.createElement('div');
    layout.className = 'ordering-layout';

    let currentOrder = Array.isArray(userAnswers[question.id]) ? [...userAnswers[question.id]] : (Array.isArray(question.options) ? [...question.options] : []);
    if (!userAnswers[question.id]) {
      userAnswers[question.id] = [...currentOrder];
    }

    let draggedIndex = null;
    let currentDraggedEl = null;

    layout.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });

    currentOrder.forEach((itemText, itIdx) => {
      const card = document.createElement('div');
      card.className = 'ordering-card-item';
      card.draggable = true;
      card.dataset.index = String(itIdx);

      card.innerHTML = `
        <div class="ordering-drag-handle" title="Перетягніть для зміни порядку"><img src="/img/icons/grip.svg" class="pixel-icon" style="width:14px;height:14px;" alt=""></div>
        <div class="ordering-item-index">${itIdx + 1}</div>
        <div class="ordering-item-text">${escapeHtml(itemText)}</div>
        <div class="ordering-actions">
          <button type="button" class="ordering-move-btn" data-dir="up" ${itIdx === 0 ? 'disabled' : ''} title="Підняти вище">↑</button>
          <button type="button" class="ordering-move-btn" data-dir="down" ${itIdx === currentOrder.length - 1 ? 'disabled' : ''} title="Опустити нижче">↓</button>
        </div>
      `;

      card.addEventListener('dragstart', (e) => {
        draggedIndex = itIdx;
        currentDraggedEl = card;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(itIdx));
        e.stopPropagation();
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        if (currentDraggedEl && currentDraggedEl !== card) {
          card.classList.add('drag-over');
        }
      });

      card.addEventListener('dragenter', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (currentDraggedEl && currentDraggedEl !== card) {
          card.classList.add('drag-over');
        }
      });

      card.addEventListener('dragleave', (e) => {
        e.stopPropagation();
        card.classList.remove('drag-over');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        card.classList.remove('drag-over');
        const targetIndex = itIdx;
        if (draggedIndex !== null && draggedIndex !== targetIndex) {
          const item = currentOrder.splice(draggedIndex, 1)[0];
          currentOrder.splice(targetIndex, 0, item);
          userAnswers[question.id] = [...currentOrder];
          persistLocalSession();
          renderQuestion(currentQuestionIndex);
          renderNavPills();
        }
      });

      card.addEventListener('dragend', (e) => {
        e.stopPropagation();
        card.classList.remove('dragging');
        layout.querySelectorAll('.ordering-card-item').forEach(c => c.classList.remove('drag-over', 'dragging'));
        draggedIndex = null;
        currentDraggedEl = null;
      });

      const dragHandle = card.querySelector('.ordering-drag-handle');
      let touchStartY = 0;
      let touchMoved = false;

      if (dragHandle) {
        dragHandle.addEventListener('touchstart', (e) => {
          if (!e.touches || !e.touches[0]) return;
          touchStartY = e.touches[0].clientY;
          touchMoved = false;
          draggedIndex = itIdx;
          currentDraggedEl = card;
        }, { passive: true });

        dragHandle.addEventListener('touchmove', (e) => {
          if (!e.touches || !e.touches[0]) return;
          const currentY = e.touches[0].clientY;
          if (Math.abs(currentY - touchStartY) > 6) {
            e.preventDefault();
            touchMoved = true;
            card.classList.add('dragging');
            const targetEl = document.elementFromPoint(e.touches[0].clientX, currentY);
            const hoverCard = targetEl ? targetEl.closest('.ordering-card-item') : null;
            layout.querySelectorAll('.ordering-card-item').forEach(c => {
              if (c === hoverCard && c !== card) {
                c.classList.add('drag-over');
              } else {
                c.classList.remove('drag-over');
              }
            });
          }
        }, { passive: false });

        dragHandle.addEventListener('touchend', (e) => {
          if (touchMoved && draggedIndex !== null && e.changedTouches && e.changedTouches[0]) {
            const endY = e.changedTouches[0].clientY;
            const targetEl = document.elementFromPoint(e.changedTouches[0].clientX, endY);
            const targetCard = targetEl ? targetEl.closest('.ordering-card-item') : null;
            if (targetCard && targetCard !== card) {
              const targetIndex = parseInt(targetCard.dataset.index, 10);
              if (!isNaN(targetIndex) && targetIndex !== draggedIndex) {
                const item = currentOrder.splice(draggedIndex, 1)[0];
                currentOrder.splice(targetIndex, 0, item);
                userAnswers[question.id] = [...currentOrder];
                persistLocalSession();
                renderQuestion(currentQuestionIndex);
                renderNavPills();
              }
            }
          }
          layout.querySelectorAll('.ordering-card-item').forEach(c => c.classList.remove('drag-over', 'dragging'));
          draggedIndex = null;
          currentDraggedEl = null;
          touchMoved = false;
        });
      }

      const upBtn = card.querySelector('[data-dir="up"]');
      const downBtn = card.querySelector('[data-dir="down"]');

      if (upBtn) {
        upBtn.draggable = false;
        upBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (itIdx > 0) {
            const temp = currentOrder[itIdx];
            currentOrder[itIdx] = currentOrder[itIdx - 1];
            currentOrder[itIdx - 1] = temp;
            userAnswers[question.id] = [...currentOrder];
            persistLocalSession();
            renderQuestion(currentQuestionIndex);
            renderNavPills();
          }
        });
      }

      if (downBtn) {
        downBtn.draggable = false;
        downBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (itIdx < currentOrder.length - 1) {
            const temp = currentOrder[itIdx];
            currentOrder[itIdx] = currentOrder[itIdx + 1];
            currentOrder[itIdx + 1] = temp;
            userAnswers[question.id] = [...currentOrder];
            persistLocalSession();
            renderQuestion(currentQuestionIndex);
            renderNavPills();
          }
        });
      }

      layout.appendChild(card);
    });
    optionsList.appendChild(layout);
  } else if (question.type === 'true_false') {
    const tfOptions = ['Неправда', 'Правда'];
    tfOptions.forEach((optText, optIdx) => {
      const item = document.createElement('div');
      const isSelected = userAnswers[question.id] === optIdx;
      item.className = 'option-item true-false-item' + (isSelected ? ' selected' : '');
      const icon = optIdx === 1 ? '<img src="/img/icons/check.svg" style="width:16px;height:16px;" alt="">' : '<img src="/img/icons/cross.svg" style="width:16px;height:16px;" alt="">';
      const iconClass = optIdx === 1 ? 'tf-true' : 'tf-false';
      item.innerHTML = `
        <div class="tf-icon ${iconClass}">${icon}</div>
        <div class="option-text">${escapeHtml(optText)}</div>
      `;
      item.addEventListener('click', () => {
        userAnswers[question.id] = optIdx;
        persistLocalSession();
        optionsList.querySelectorAll('.option-item').forEach(el => el.classList.remove('selected'));
        item.classList.add('selected');
        renderNavPills();
      });
      optionsList.appendChild(item);
    });
  } else if (question.type === 'short_answer') {
    const wrap = document.createElement('div');
    wrap.className = 'short-answer-wrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'form-input short-answer-input';
    inp.placeholder = 'Введіть вашу відповідь…';
    inp.autocomplete = 'off';
    inp.autocorrect = 'off';
    inp.autocapitalize = 'none';
    inp.spellcheck = false;
    inp.value = userAnswers[question.id] !== undefined ? String(userAnswers[question.id]) : '';
    inp.addEventListener('input', () => {
      userAnswers[question.id] = inp.value;
      persistLocalSession();
      renderNavPills();
    });
    inp.addEventListener('paste', (e) => {
      e.preventDefault();
      const toast = document.createElement('div');
      toast.className = 'cam-copy-toast';
      toast.style.background = 'rgba(239, 68, 68, 0.95)';
      toast.innerHTML = '<img src="/img/icons/blocked.svg" class="pixel-icon inline" alt=""> Вставка заборонена! Вводьте відповідь власноруч.';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 3000);
    });
    inp.addEventListener('drop', (e) => e.preventDefault());
    wrap.appendChild(inp);
    const hint = document.createElement('div');
    hint.className = 'short-answer-hint';
    hint.textContent = 'Введіть точну відповідь (реєстр не важливий)';
    wrap.appendChild(hint);
    optionsList.appendChild(wrap);
  } else if (question.type === 'numeric') {
    const wrap = document.createElement('div');
    wrap.className = 'short-answer-wrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.inputMode = 'decimal';
    inp.className = 'form-input short-answer-input';
    inp.placeholder = 'Введіть число (наприклад: 9.8 або 9,8)…';
    inp.autocomplete = 'off';
    inp.autocorrect = 'off';
    inp.autocapitalize = 'none';
    inp.spellcheck = false;
    inp.value = userAnswers[question.id] !== undefined ? String(userAnswers[question.id]) : '';
    inp.addEventListener('input', () => {
      userAnswers[question.id] = inp.value;
      persistLocalSession();
      renderNavPills();
    });
    inp.addEventListener('paste', (e) => {
      e.preventDefault();
      const toast = document.createElement('div');
      toast.className = 'cam-copy-toast';
      toast.style.background = 'rgba(239, 68, 68, 0.95)';
      toast.innerHTML = '<img src="/img/icons/blocked.svg" class="pixel-icon inline" alt=""> Вставка заборонена! Вводьте відповідь власноруч.';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 3000);
    });
    inp.addEventListener('drop', (e) => e.preventDefault());
    wrap.appendChild(inp);
    const hint = document.createElement('div');
    hint.className = 'short-answer-hint';
    hint.textContent = 'Допускається крапка або кома (наприклад, 9.8 чи -12,5)';
    wrap.appendChild(hint);
    optionsList.appendChild(wrap);
  } else if (question.type === 'fill_blanks') {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 18px; font-size: 15px; line-height: 2.2; color: var(--text);';

    if (!userAnswers[question.id] || typeof userAnswers[question.id] !== 'object') {
      userAnswers[question.id] = {};
    }

    const segments = Array.isArray(question.fillBlanksSegments) && question.fillBlanksSegments.length > 0
      ? question.fillBlanksSegments
      : (question.text || '').split('_______');

    const blanksCount = question.blanksCount || Math.max(1, segments.length - 1);

    segments.forEach((seg, sIdx) => {
      wrap.appendChild(document.createTextNode(seg));
      if (sIdx < blanksCount) {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'form-input fill-blank-input';
        inp.style.cssText = 'display: inline-block; width: 130px; max-width: 100%; padding: 4px 10px; margin: 2px 4px; text-align: center; font-weight: 700; border-bottom: 2px solid var(--accent); vertical-align: middle; background: var(--bg-elevated); color: var(--text);';
        inp.placeholder = `[Пропуск ${sIdx + 1}]`;
        inp.autocomplete = 'off';
        inp.spellcheck = false;
        inp.value = userAnswers[question.id][sIdx] !== undefined ? String(userAnswers[question.id][sIdx]) : '';
        inp.addEventListener('input', () => {
          userAnswers[question.id][sIdx] = inp.value;
          persistLocalSession();
          renderNavPills();
        });
        inp.addEventListener('paste', (e) => {
          e.preventDefault();
          const toast = document.createElement('div');
          toast.className = 'cam-copy-toast';
          toast.style.background = 'rgba(239, 68, 68, 0.95)';
          toast.innerHTML = '<img src="/img/icons/blocked.svg" class="pixel-icon inline" alt=""> Вставка заборонена! Вводьте відповідь власноруч.';
          document.body.appendChild(toast);
          setTimeout(() => toast.remove(), 3000);
        });
        inp.addEventListener('drop', (e) => e.preventDefault());
        wrap.appendChild(inp);
      }
    });

    optionsList.appendChild(wrap);
  } else if (question.type === 'hotspot') {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display: flex; flex-direction: column; gap: 10px; align-items: center;';

    const hint = document.createElement('div');
    hint.style.cssText = 'font-size: 12px; color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px;';
    hint.innerHTML = `<img src="/img/icons/camera.svg" class="pixel-icon inline" alt=""> ${escapeHtml(question.hotspotPrompt || 'Клікніть на зображення, щоб обрати відповідь')}`;
    wrap.appendChild(hint);

    const imgWrap = document.createElement('div');
    imgWrap.style.cssText = 'position: relative; display: inline-block; max-width: 100%; border: 1px solid var(--border); border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-elevated); cursor: crosshair; user-select: none;';

    const imgs = Array.isArray(question.images) && question.images.length > 0 ? question.images : (question.imageUrl ? [question.imageUrl] : []);
    const imgSrc = imgs[0] || '';

    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = 'Hotspot';
    img.style.cssText = 'display: block; max-width: 100%; max-height: 420px; object-fit: contain; pointer-events: none;';

    const marker = document.createElement('div');
    marker.style.cssText = 'position: absolute; width: 22px; height: 22px; border: 2px solid #ef4444; background: rgba(239,68,68,0.3); border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; display: none;';
    marker.innerHTML = '<span style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;"><img src="/img/icons/cross.svg" style="width:12px;height:12px;" alt=""></span>';

    if (userAnswers[question.id] && typeof userAnswers[question.id] === 'object' && userAnswers[question.id].x !== undefined) {
      marker.style.left = `${userAnswers[question.id].x}%`;
      marker.style.top = `${userAnswers[question.id].y}%`;
      marker.style.display = 'block';
    }

    imgWrap.addEventListener('click', (e) => {
      const rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
      const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
      userAnswers[question.id] = { x: xPct, y: yPct };
      marker.style.left = `${xPct}%`;
      marker.style.top = `${yPct}%`;
      marker.style.display = 'block';
      persistLocalSession();
      renderNavPills();
    });

    imgWrap.appendChild(img);
    imgWrap.appendChild(marker);
    wrap.appendChild(imgWrap);
    optionsList.appendChild(wrap);
  } else {
    (question.options || []).forEach((optText, optIdx) => {
      const item = document.createElement('div');
      const isSelected = userAnswers[question.id] === optIdx;
      item.className = 'option-item' + (isSelected ? ' selected' : '');

      item.innerHTML = `
        <div class="option-indicator">
          <div class="option-indicator-inner"></div>
        </div>
        <div class="option-text">${escapeHtml(optText)}</div>
      `;

      item.addEventListener('click', () => {
        userAnswers[question.id] = optIdx;
        persistLocalSession();
        optionsList.querySelectorAll('.option-item').forEach(el => el.classList.remove('selected'));
        item.classList.add('selected');
        renderNavPills();
      });

      optionsList.appendChild(item);
    });
  }

  prevQuestionBtn.disabled = index === 0;
  if (index === currentTest.questions.length - 1) {
    nextQuestionBtn.classList.add('hidden');
    submitTestBtn.classList.remove('hidden');
  } else {
    nextQuestionBtn.classList.remove('hidden');
    submitTestBtn.classList.add('hidden');
  }

  renderKatex(optionsList);
  renderNavPills();
}

let lastQuestionCanvasWidth = 0;

function getQuestionCanvasAvailableWidth() {
  if (!questionCanvas) return 320;
  const parent = questionCanvas.parentElement;
  if (parent && parent.clientWidth > 0) {
    const cs = getComputedStyle(parent);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.min(820, Math.max(200, Math.floor(parent.clientWidth - padX)));
  }
  return Math.min(820, Math.max(200, (window.innerWidth || 360) - 64));
}

function drawQuestionCanvas(text) {
  if (!questionCanvas || !text) return;
  try {
    const dpr = window.devicePixelRatio || 1;
    const containerWidth = getQuestionCanvasAvailableWidth();
    lastQuestionCanvasWidth = containerWidth;

    const fontSize = isMobile ? 15 : 17;
    const lineHeight = Math.round(fontSize * 1.45);

    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;

    const words = text.split(' ');
    const lines = [];
    let currentLine = words[0] || '';

    const maxTextWidth = containerWidth - 20;
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      const width = tempCtx.measureText(currentLine + ' ' + word).width;
      if (width < maxTextWidth) {
        currentLine += ' ' + word;
      } else {
        lines.push(currentLine);
        currentLine = word;
      }
    }
    lines.push(currentLine);

    const padY = 6;
    const canvasHeight = lines.length * lineHeight + padY * 2;

    questionCanvas.width = Math.round(containerWidth * dpr);
    questionCanvas.height = Math.round(canvasHeight * dpr);
    questionCanvas.style.width = `${containerWidth}px`;
    questionCanvas.style.height = `${canvasHeight}px`;

    const ctx = questionCanvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, containerWidth, canvasHeight);

    ctx.save();
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < containerWidth; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
      ctx.stroke();
    }
    for (let y = 0; y < canvasHeight; y += 18) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(containerWidth, y);
      ctx.stroke();
    }

    ctx.rotate(-0.12);
    ctx.font = '700 11px Inter, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(128, 128, 128, 0.09)';
    const sName = (currentSession && currentSession.studentName) || (studentNameInput ? studentNameInput.value : '') || 'SECURE';
    const sId = (currentSession && currentSession.id) ? currentSession.id.slice(0, 8) : 'EXAM';
    const wmText = `SECUREEXAM • ${sName} • ID:${sId} • PROCTORING PROTECTED`;
    for (let wy = -20; wy < canvasHeight + 80; wy += 36) {
      for (let wx = -60; wx < containerWidth + 120; wx += 280) {
        ctx.fillText(wmText, wx, wy);
      }
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(128, 128, 128, 0.05)';
    for (let i = 0; i < containerWidth; i += 32) {
      for (let j = 0; j < canvasHeight; j += 24) {
        ctx.fillRect(i + ((j % 48 === 0) ? 6 : 0), j, 2, 2);
      }
    }
    ctx.restore();

    const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#0d0f1a';
    ctx.fillStyle = textColor;
    ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
    ctx.textBaseline = 'top';

    lines.forEach((line, idx) => {
      ctx.fillText(line, 4, padY + idx * lineHeight);
    });

    ctx.save();
    ctx.font = '500 8px monospace';
    ctx.fillStyle = 'rgba(128, 128, 128, 0.22)';
    ctx.fillText(`PROTECTED PROCTOR ARTIFACT [DO NOT OCR OR REPRODUCE] • SESS:${sId}`, 4, canvasHeight - 2);
    ctx.restore();
  } catch (err) {
    console.error('Canvas draw error:', err);
  }
}

window.addEventListener('resize', () => {
  if (currentTest && currentTest.questions && currentTest.questions[currentQuestionIndex]) {
    const nextWidth = getQuestionCanvasAvailableWidth();
    if (Math.abs(nextWidth - lastQuestionCanvasWidth) > 8) {
      drawQuestionCanvas(currentTest.questions[currentQuestionIndex].text);
    }
  }
});

prevQuestionBtn.addEventListener('click', () => {
  if (currentQuestionIndex > 0) {
    renderQuestion(currentQuestionIndex - 1, 'left');
  }
});

nextQuestionBtn.addEventListener('click', () => {
  if (currentQuestionIndex < currentTest.questions.length - 1) {
    renderQuestion(currentQuestionIndex + 1, 'right');
  }
});

(function initSwipe() {
  let touchStartX = 0;
  let touchStartY = 0;
  let ignoreSwipe = false;
  const swipeArea = document.getElementById('testScreen');
  if (!swipeArea) return;
  swipeArea.addEventListener('touchstart', e => {
    if (!e.touches || e.touches.length !== 1 || (e.target && e.target.closest && e.target.closest('input, textarea, select, button, a, .ordering-card-item, .matching-pair-row, .question-nav-pills, .question-image-wrap, #imageLightboxModal'))) {
      ignoreSwipe = true;
      return;
    }
    ignoreSwipe = false;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  swipeArea.addEventListener('touchend', e => {
    if (ignoreSwipe || !currentTest || !currentTest.questions || !e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 55 || Math.abs(dy) > Math.abs(dx) * 0.75) return;
    if (dx < 0 && currentQuestionIndex < currentTest.questions.length - 1) {
      renderQuestion(currentQuestionIndex + 1, 'right');
    } else if (dx > 0 && currentQuestionIndex > 0) {
      renderQuestion(currentQuestionIndex - 1, 'left');
    }
  }, { passive: true });
})();

function openSummaryModal() {
  if (!summarySubmitModal) {
    submitTest();
    return;
  }

  const unanswered = getUnansweredQuestions();
  const totalCount = currentTest && currentTest.questions ? currentTest.questions.length : 0;

  if (unanswered.length > 0) {
    if (summaryModalIcon) {
      summaryModalIcon.className = 'modal-icon-wrap warning';
      summaryModalIcon.innerHTML = '<img src="/img/icons/warning.svg" class="pixel-icon large" alt="">';
    }
    if (summaryModalTitle) {
      summaryModalTitle.textContent = 'Залишилися питання без відповіді';
    }

    const count = unanswered.length;
    let word = 'питань';
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      word = 'питання';
    } else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
      word = 'питання';
    }

    const numbersList = unanswered.map(u => `№${u.number}`).join(', ');
    if (summaryModalMessage) {
      summaryModalMessage.textContent = `У вас залишилося ${count} ${word} без відповіді (${numbersList}). Ви впевнені?`;
    }

    if (summaryModalPillsWrap) {
      summaryModalPillsWrap.innerHTML = '';
      summaryModalPillsWrap.classList.remove('hidden');

      unanswered.forEach(u => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'summary-pill-btn';
        pill.innerHTML = `<span>№${u.number}</span> <span style="opacity:0.7; display:inline-flex; align-items:center;"><img src="/img/icons/link.svg" class="pixel-icon inline" style="width:11px;height:11px;" alt=""></span>`;
        pill.title = `Перейти до питання №${u.number}`;
        pill.addEventListener('click', () => {
          closeSummaryModal();
          renderQuestion(u.index);
        });
        summaryModalPillsWrap.appendChild(pill);
      });
    }

    if (summaryBackBtn) {
      summaryBackBtn.textContent = 'Повернутися до тесту';
    }
    if (summaryConfirmBtn) {
      summaryConfirmBtn.textContent = 'Все одно завершити';
      summaryConfirmBtn.className = 'btn-primary danger';
    }
  } else {
    if (summaryModalIcon) {
      summaryModalIcon.className = 'modal-icon-wrap success';
      summaryModalIcon.innerHTML = '<img src="/img/icons/check.svg" class="pixel-icon large" alt="">';
    }
    if (summaryModalTitle) {
      summaryModalTitle.textContent = 'Завершення тестування';
    }
    if (summaryModalMessage) {
      summaryModalMessage.textContent = `Ви відповіли на всі питання (${totalCount} з ${totalCount}). Бажаєте надіслати роботу на перевірку?`;
    }
    if (summaryModalPillsWrap) {
      summaryModalPillsWrap.innerHTML = '';
      summaryModalPillsWrap.classList.add('hidden');
    }
    if (summaryBackBtn) {
      summaryBackBtn.textContent = 'Перевірити ще раз';
    }
    if (summaryConfirmBtn) {
      summaryConfirmBtn.textContent = 'Здати тест';
      summaryConfirmBtn.className = 'btn-primary success';
    }
  }

  summarySubmitModal.classList.remove('hidden');
}

function closeSummaryModal() {
  if (summarySubmitModal) {
    summarySubmitModal.classList.add('hidden');
  }
}

if (summaryBackBtn) {
  summaryBackBtn.addEventListener('click', () => {
    closeSummaryModal();
  });
}

if (summaryConfirmBtn) {
  summaryConfirmBtn.addEventListener('click', () => {
    closeSummaryModal();
    submitTest();
  });
}

if (summarySubmitModal) {
  summarySubmitModal.addEventListener('click', (e) => {
    if (e.target === summarySubmitModal) {
      closeSummaryModal();
    }
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && summarySubmitModal && !summarySubmitModal.classList.contains('hidden')) {
    closeSummaryModal();
  }
});

submitTestBtn.addEventListener('click', openSummaryModal);

let isSubmitting = false;
async function submitTest() {
  if (isSubmitting) return;
  isSubmitting = true;
  if (testTimer) clearInterval(testTimer);
  if (submitTestBtn) {
    submitTestBtn.disabled = true;
    submitTestBtn.textContent = 'Обробка результатів...';
  }

  if (proctor) {
    proctor.isCompleted = true;
    proctor.options.onWarning(null);
  }

  if (currentTest && currentTest.questions && currentTest.questions[currentQuestionIndex]) {
    const prevQId = currentTest.questions[currentQuestionIndex].id;
    const elapsed = Math.max(1, Math.round((Date.now() - currentQuestionStartTime) / 1000));
    questionTimings[prevQId] = (questionTimings[prevQId] || 0) + elapsed;
  }

  const answersToSend = { ...userAnswers };
  const timingsToSend = { ...questionTimings };
  const questionsSnapshot = (currentTest && currentTest.questions) ? [...currentTest.questions] : [];
  userAnswers = {};

  try {
    const response = await fetch('/api/sessions/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': currentSession.studentToken || ''
      },
      body: JSON.stringify({
        sessionId: currentSession.id,
        studentToken: currentSession.studentToken || '',
        answers: answersToSend,
        questionTimings: timingsToSend
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    localStorage.removeItem('secure_exam_active_session');
    if (proctor) proctor.destroy();

    showResults(result, questionsSnapshot, timingsToSend);
  } catch (err) {
    console.error(err);
    isSubmitting = false;
    userAnswers = answersToSend;
    currentQuestionStartTime = Date.now();
    if (testSecondsRemaining > 0) {
      // The test goes on, so the timer and the monitoring must go on too.
      if (proctor) proctor.isCompleted = false;
      startTimer();
    } else if (!err.status || err.status >= 500) {
      setTimeout(submitTest, 5000);
    }
    if (submitTestBtn) {
      submitTestBtn.disabled = false;
      submitTestBtn.textContent = 'Здати тест';
    }
    showToast('Помилка надсилання: ' + err.message, 'error');
  }
}

function updateTrustScore(newScore) {
  trustScore = Math.max(0, Math.min(100, newScore));
  if (trustScoreNumber) trustScoreNumber.textContent = `${trustScore}%`;

  const circumference = 113.1;
  const offset = circumference - (trustScore / 100) * circumference;
  if (trustScoreCircle) trustScoreCircle.style.strokeDashoffset = offset;

  if (trustScoreCircle && trustStatusText) {
    if (trustScore >= 70) {
      trustScoreCircle.style.stroke = 'var(--accent-green)';
      trustStatusText.style.color = 'var(--accent-green)';
      trustStatusText.textContent = 'Висока доброчесність';
    } else if (trustScore >= 40) {
      trustScoreCircle.style.stroke = 'var(--accent-amber)';
      trustStatusText.style.color = 'var(--accent-amber)';
      trustStatusText.textContent = 'Підозріла активність';
    } else {
      trustScoreCircle.style.stroke = 'var(--accent-red)';
      trustStatusText.style.color = 'var(--accent-red)';
      trustStatusText.textContent = 'Критичні порушення';
    }
  }
}

function showWarningModal(warningData) {
  if (isDebugMode || (proctor && proctor.isBypassed)) {
    closeWarningModal();
    return;
  }
  warningTitle.textContent = warningData.title || 'Попередження';
  warningMessage.textContent = warningData.message || '';

  if (warningData.isCountdown) {
    warningCountdown.classList.remove('hidden');
    let remaining = warningData.countdownSeconds || 15;
    warningCountdown.textContent = `${remaining} сек`;

    warningActionBtn.classList.remove('hidden');
    warningActionBtn.textContent = 'Повернутися в повноекранний режим';
    warningActionBtn.onclick = () => {
      if (warningData.onRestore) warningData.onRestore();
    };
  } else {
    warningCountdown.classList.add('hidden');
    warningActionBtn.classList.remove('hidden');
    warningActionBtn.textContent = 'Зрозуміло, продовжую тест';
    warningActionBtn.onclick = closeWarningModal;
  }

  warningModal.classList.remove('hidden');
}

function closeWarningModal() {
  warningModal.classList.add('hidden');
}

function showFatalOverlay(reason) {
  if (isDebugMode || (proctor && proctor.isBypassed)) {
    hideFatalOverlay();
    return;
  }
  if (document.getElementById('fatalViolationOverlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'fatalViolationOverlay';
  overlay.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:2147483646',
    'background:rgba(15,23,42,0.97)', 'color:#fff',
    'display:flex', 'flex-direction:column',
    'align-items:center', 'justify-content:center',
    'padding:32px', 'text-align:center', 'box-sizing:border-box'
  ].join(';');

  overlay.innerHTML = `
    <div style="margin-bottom:12px;"><img src="/img/icons/blocked.svg" class="pixel-icon large" alt="" style="width:48px;height:48px;"></div>
    <h2 style="font-size:18px;font-weight:700;color:#ef4444;margin:0 0 10px;">${reason || 'Тест анульовано через порушення'}</h2>
    <p style="font-size:13px;color:#94a3b8;max-width:400px;line-height:1.6;margin:0 0 20px;">
      Ваші відповіді збережено. Зверніться до викладача — він може відновити ваш тест без перезавантаження сторінки.
    </p>
    <div style="display:inline-flex;align-items:center;gap:8px;font-size:12px;color:#64748b;border:1px solid rgba(100,116,139,0.3);border-radius:6px;padding:8px 16px;">
      <img src="/img/icons/hourglass.svg" class="pixel-icon inline" alt=""> Очікуйте дій викладача...
    </div>
  `;
  document.body.appendChild(overlay);
}

function hideFatalOverlay() {
  const el = document.getElementById('fatalViolationOverlay');
  if (el) el.remove();
}

function renderAnswerReview(result, questionsSnapshot, timings) {
  const questionsListEl = document.getElementById('resultQuestionsList');
  if (questionsListEl) {
    questionsListEl.innerHTML = '';
    const qList = (questionsSnapshot && questionsSnapshot.length > 0) ? questionsSnapshot : (currentSession && currentSession.questions ? currentSession.questions : []);
    const wrongAnswers = result.wrongAnswers || {};
    const mistakes = qList
      .map((q, idx) => ({ q, idx, ansInfo: wrongAnswers[q.id] }))
      .filter(item => item.ansInfo);
    const mistakeCountBadge = document.getElementById('resultMistakeCount');

    if (!result.answerReviewAvailable) {
      const message = document.createElement('div');
      message.className = 'result-review-empty';
      message.textContent = result.answerReviewHidden
        ? 'Викладач ще не відкрив правильні відповіді. Вони з\'являться тут, щойно він це дозволить.'
        : 'Перегляд помилок недоступний для цієї сесії.';
      questionsListEl.appendChild(message);
      if (mistakeCountBadge) mistakeCountBadge.textContent = result.answerReviewHidden ? 'Приховано викладачем' : 'Перевірка недоступна';
    } else if (mistakes.length === 0) {
      const message = document.createElement('div');
      message.className = 'result-review-empty result-review-success';
      message.textContent = 'Помилок немає — ви відповіли правильно на всі питання.';
      questionsListEl.appendChild(message);
      if (mistakeCountBadge) mistakeCountBadge.textContent = `Помилок: 0 з ${qList.length}`;
    }

    mistakes.forEach(({ q, idx, ansInfo }) => {
      const qTime = ansInfo.timeSpent || timings[q.id] || 0;
      const isCorrect = false;
      let userChoiceText = 'Не відповіли';
      let correctChoiceText = '';

      if (q.type === 'multiple') {
        const uArr = Array.isArray(ansInfo?.userAnswer) ? ansInfo.userAnswer : [];
        const cArr = Array.isArray(ansInfo?.correctAnswer) ? ansInfo.correctAnswer : [];
        if (uArr.length > 0) {
          userChoiceText = uArr.map(i => (q.options && q.options[i]) ? q.options[i] : `#${i + 1}`).join('; ');
        }
        if (cArr.length > 0) {
          correctChoiceText = cArr.map(i => (q.options && q.options[i]) ? q.options[i] : `#${i + 1}`).join('; ');
        }
      } else if (q.type === 'matching') {
        const uMap = (ansInfo?.userAnswer && typeof ansInfo.userAnswer === 'object') ? ansInfo.userAnswer : {};
        const cMap = (ansInfo?.correctAnswer && typeof ansInfo.correctAnswer === 'object') ? ansInfo.correctAnswer : {};
        const leftArr = q.matchingLeft || [];
        const rightArr = q.matchingRight || [];
        const uKeys = Object.keys(uMap);
        if (uKeys.length > 0) {
          userChoiceText = uKeys.map(k => `${leftArr[k] || k} → ${rightArr[uMap[k]] || uMap[k]}`).join(' | ');
        }
        const cKeys = Object.keys(cMap);
        if (cKeys.length > 0) {
          correctChoiceText = cKeys.map(k => `${leftArr[k] || k} → ${rightArr[cMap[k]] || cMap[k]}`).join(' | ');
        }
      } else if (q.type === 'ordering') {
        const uArr = Array.isArray(ansInfo?.userAnswer) ? ansInfo.userAnswer : [];
        const cArr = Array.isArray(ansInfo?.correctAnswer) ? ansInfo.correctAnswer : [];
        if (uArr.length > 0) {
          userChoiceText = uArr.join(' → ');
        }
        if (cArr.length > 0) {
          correctChoiceText = cArr.join(' → ');
        }
      } else if (q.type === 'numeric') {
        if (ansInfo?.userAnswer !== undefined && ansInfo?.userAnswer !== '') {
          userChoiceText = String(ansInfo.userAnswer);
        }
        if (ansInfo?.correctAnswer !== undefined && ansInfo?.correctAnswer !== '') {
          const tol = Number(ansInfo.numericTolerance || 0);
          correctChoiceText = tol > 0 ? `${ansInfo.correctAnswer} (± ${tol})` : String(ansInfo.correctAnswer);
        }
      } else if (q.type === 'short_answer') {
        if (ansInfo?.userAnswer !== undefined && ansInfo?.userAnswer !== '') {
          userChoiceText = String(ansInfo.userAnswer);
        }
        if (ansInfo?.correctAnswer !== undefined && ansInfo?.correctAnswer !== '') {
          correctChoiceText = String(ansInfo.correctAnswer);
        }
      } else if (q.type === 'fill_blanks') {
        const uMap = (ansInfo?.userAnswer && typeof ansInfo.userAnswer === 'object') ? ansInfo.userAnswer : {};
        const uVals = Object.values(uMap).map(v => String(v || '').trim()).filter(Boolean);
        if (uVals.length > 0) {
          userChoiceText = uVals.join(' | ');
        }
        if (Array.isArray(ansInfo?.correctAnswer)) {
          correctChoiceText = ansInfo.correctAnswer.join(' | ');
        }
      } else if (q.type === 'true_false') {
        const tfLabels = ['Неправда', 'Правда'];
        const uIdx = ansInfo ? ansInfo.userAnswer : undefined;
        if (uIdx !== undefined && tfLabels[uIdx] !== undefined) {
          userChoiceText = tfLabels[uIdx];
        }
        const cIdx = ansInfo?.correctAnswer !== undefined ? ansInfo.correctAnswer : q.correct;
        if (tfLabels[cIdx] !== undefined) {
          correctChoiceText = tfLabels[cIdx];
        }
      } else {
        const userChoiceIdx = ansInfo ? ansInfo.userAnswer : undefined;
        if (userChoiceIdx !== undefined && q.options && q.options[userChoiceIdx] !== undefined) {
          userChoiceText = q.options[userChoiceIdx];
        }
        const cIdx = ansInfo?.correctAnswer !== undefined ? ansInfo.correctAnswer : q.correct;
        if (q.options && q.options[cIdx] !== undefined) {
          correctChoiceText = q.options[cIdx];
        }
      }

      const card = document.createElement('div');
      card.style.cssText = 'background: var(--bg-elevated); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 12px 14px;';
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 6px;">
          <div style="font-size: 13px; font-weight: 700; color: var(--text);">#${idx + 1}. ${escapeHtml(q.text)}</div>
          <span class="tag-badge ${isCorrect ? 'approved' : 'danger'}" style="font-size: 10px; padding: 2px 8px; flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px;"><img src="/img/icons/${isCorrect ? 'check' : 'cross'}.svg" class="pixel-icon inline" style="width:11px;height:11px;" alt=""> ${isCorrect ? 'Правильно' : 'Помилка'}</span>
        </div>
        <div style="font-size: 12px; color: var(--text-muted); display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
            <span>Ваша відповідь: <strong style="color: ${isCorrect ? 'var(--accent-green)' : 'var(--accent-red)'};">${escapeHtml(userChoiceText)}</strong></span>
            <span style="display: inline-flex; align-items: center; gap: 4px;"><img src="/img/icons/timer.svg" class="pixel-icon inline" alt=""> ${qTime} сек • ${ansInfo.earnedPoints || 0} з ${ansInfo.maxPoints || 1} б.</span>
          </div>
          ${!isCorrect && correctChoiceText ? `<div style="font-size: 11px; color: var(--accent-green);">Правильна відповідь: <strong>${escapeHtml(correctChoiceText)}</strong></div>` : ''}
        </div>
      `;
      questionsListEl.appendChild(card);
    });

    if (mistakeCountBadge && mistakes.length > 0 && result.answerReviewAvailable) {
      mistakeCountBadge.textContent = `Помилок: ${mistakes.length} з ${qList.length}`;
    }
  }
}

function showResults(result, questionsSnapshot = [], timings = {}) {
  testScreen.classList.add('hidden');
  resultScreen.classList.remove('hidden');

  document.getElementById('resultStudentName').textContent = currentSession.studentName;
  const s12 = result.score12 !== undefined ? result.score12 : (result.totalQuestions > 0 ? Math.min(12, Math.max(1, Math.round((result.rawScore / result.totalQuestions) * 12))) : 1);
  const score12El = document.getElementById('resultScore12');
  const trustEl = document.getElementById('resultTrustScore');

  function animateCounter(el, from, to, suffix, duration = 800) {
    if (!el) return;
    const start = performance.now();
    el.classList.add('result-count-anim');
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(from + (to - from) * eased);
      el.textContent = val + suffix;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  animateCounter(score12El, 0, s12, ' / 12');
  animateCounter(trustEl, 0, result.trustScore, '%');
  document.getElementById('resultScorePercent').textContent = `(${result.scorePercentage}%)`;
  document.getElementById('resultRawScore').textContent = `${formatScore(result)} балів`;

  if (s12 >= 10) {
    const colors = ['#6366f1','#a78bfa','#f472b6','#34d399','#fbbf24','#60a5fa'];
    for (let i = 0; i < 80; i++) {
      setTimeout(() => {
        const p = document.createElement('div');
        p.className = 'confetti-piece';
        p.style.left = Math.random() * 100 + 'vw';
        p.style.top = '-12px';
        p.style.background = colors[Math.floor(Math.random() * colors.length)];
        p.style.animationDuration = (1.8 + Math.random() * 2) + 's';
        p.style.animationDelay = '0s';
        p.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
        document.body.appendChild(p);
        setTimeout(() => p.remove(), 4000);
      }, i * 35);
    }
  }

  const verdictBadge = document.getElementById('resultVerdictBadge');
  const verdictReason = document.getElementById('resultVerdictReason');

  if (result.finalVerdict) {
    verdictReason.textContent = result.finalVerdict.reason;
    if (result.finalVerdict.decision === 'ANNULLED_SPLIT_SCREEN') {
      verdictBadge.className = 'tag-badge danger';
      verdictBadge.textContent = 'Анульовано (Split Screen)';
    } else if (result.finalVerdict.decision === 'PERFECT_INTEGRITY') {
      verdictBadge.className = 'tag-badge approved';
      verdictBadge.textContent = '100% Доброчесність';
    } else if (result.finalVerdict.decision === 'APPROVED_WITH_NETWORK_NOTICES') {
      verdictBadge.className = 'tag-badge approved';
      verdictBadge.textContent = 'Схвалено (мережеві перебої)';
    } else if (result.finalVerdict.decision === 'REVIEW_REQUIRED') {
      verdictBadge.className = 'tag-badge warning';
      verdictBadge.textContent = 'Потребує перевірки';
    } else {
      verdictBadge.className = 'tag-badge danger';
      verdictBadge.textContent = 'Анульовано / Списування';
    }
  }

  renderAnswerReview(result, questionsSnapshot, timings);

  loadLeaderboardUI(currentSession.testId || selectedTestId, currentSession.id);

  const retakeBanner = document.getElementById('retakeStatusBanner');
  const retakeStartBtn = document.getElementById('retakeStartNowBtn');
  if (retakeBanner) retakeBanner.classList.add('hidden');
  if (retakeStartBtn) {
    retakeStartBtn.onclick = () => {
      const targetTestId = currentSession.testId || selectedTestId || '';
      window.location.href = targetTestId ? `/?test=${encodeURIComponent(targetTestId)}` : '/';
    };
  }
  if (window._retakePollTimer) clearInterval(window._retakePollTimer);
  if (currentSession && currentSession.id) {
    let reviewShown = !!result.answerReviewAvailable;
    const checkRetake = async () => {
      try {
        const r = await fetch(`/api/sessions/${encodeURIComponent(currentSession.id)}/retake-status?studentToken=${encodeURIComponent(currentSession.studentToken || '')}`, {
          headers: { 'x-session-token': currentSession.studentToken || '' }
        });
        if (r.ok) {
          const st = await r.json();
          if (st.retakeAllowed && retakeBanner) {
            retakeBanner.classList.remove('hidden');
          }
          if (!!st.answerReviewAvailable !== reviewShown) {
            reviewShown = !!st.answerReviewAvailable;
            renderAnswerReview(st, questionsSnapshot, timings);
          }
        }
      } catch {}
    };
    window._retakePollTimer = setInterval(checkRetake, 4000);
  }

  const incidentsListEl = document.getElementById('resultIncidentsList');
  incidentsListEl.innerHTML = '';

  if (recordedIncidents.length === 0) {
    incidentsListEl.innerHTML = '<div style="color: var(--text-dim); font-size: 13px;">Жодних підозрілих інцидентів або перебоїв зв\'язку не виявлено.</div>';
  } else {
    recordedIncidents.forEach((inc) => {
      const item = document.createElement('div');
      item.className = 'timeline-item';
      const isCheat = inc.category === 'cheating_attempt' || inc.category === 'devtools_opened';
      const icon = isCheat
        ? '<img src="/img/icons/warning.svg" class="pixel-icon" alt="">'
        : (inc.category === 'network_issue'
          ? '<img src="/img/icons/signal.svg" class="pixel-icon" alt="">'
          : '<img src="/img/icons/info.svg" class="pixel-icon" alt="">');

      item.innerHTML = `
        <div class="timeline-icon">${icon}</div>
        <div class="timeline-details">
          <div class="timeline-header">
            <span class="timeline-name">${inc.message}</span>
            <span class="timeline-time">${new Date(inc.timestamp).toLocaleTimeString()}</span>
          </div>
          <div class="timeline-text">
            ${inc.networkState ? `Мережа: ${inc.networkState.online ? 'Онлайн' : 'Офлайн'} (пінг: ${inc.networkState.latency || 0} ms)` : ''}
            ${inc.penalty ? ` | Штраф: -${inc.penalty}%` : ''}
          </div>
        </div>
      `;
      incidentsListEl.appendChild(item);
    });
  }
}

async function loadLeaderboardUI(testId, mySessionId) {
  const tbody = document.getElementById('resultLeaderboardTbody');
  const rankBadge = document.getElementById('resultLeaderboardRankBadge');
  if (!tbody) return;

  try {
    const res = await fetch(`/api/leaderboard?testId=${encodeURIComponent(testId)}`);
    if (!res.ok) throw new Error('Помилка завантаження рейтингу');
    const leaders = await res.json();

    if (!leaders || leaders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-dim); padding: 16px;">Результатів у рейтингу ще немає.</td></tr>';
      return;
    }

    const classFilterEl = document.getElementById('resultLeaderboardClassFilter');
    const sortEl = document.getElementById('resultLeaderboardSortSelect');

    const classes = [...new Set(leaders.map(i => i.studentId).filter(Boolean))].sort();
    if (classFilterEl) {
      const prev = classFilterEl.value;
      classFilterEl.innerHTML = '<option value="">Усі класи</option>';
      classes.forEach(cls => {
        const opt = document.createElement('option');
        opt.value = cls;
        opt.textContent = cls;
        if (cls === prev) opt.selected = true;
        classFilterEl.appendChild(opt);
      });
    }

    function renderLeaderboard() {
      const classVal = classFilterEl ? classFilterEl.value : '';
      const sortVal = sortEl ? sortEl.value : 'rank_asc';

      let list = leaders.slice();
      if (classVal) {
        list = list.filter(i => i.studentId === classVal);
      }

      if (sortVal === 'class_asc') {
        list.sort((a, b) => (a.studentId || '').localeCompare(b.studentId || ''));
      } else if (sortVal === 'class_desc') {
        list.sort((a, b) => (b.studentId || '').localeCompare(a.studentId || ''));
      } else {
        list.sort((a, b) => a.rank - b.rank);
      }

      if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-dim); padding: 16px;">Немає записів для обраного класу.</td></tr>';
        if (rankBadge) rankBadge.textContent = 'Ваше місце: —';
        return;
      }

      tbody.innerHTML = '';
      let myRank = null;

      list.forEach((item, idx) => {
        const isMe = item.sessionId === mySessionId;
        if (isMe) myRank = idx + 1;

        const tr = document.createElement('tr');
        if (isMe) {
          tr.style.background = 'rgba(99, 102, 241, 0.14)';
          tr.style.fontWeight = '700';
        }

        let medal = `#${idx + 1}`;
        if (idx === 0) medal = '<img src="/img/icons/medal-gold.svg" class="pixel-icon inline" alt=""> 1';
        else if (idx === 1) medal = '<img src="/img/icons/medal-silver.svg" class="pixel-icon inline" alt=""> 2';
        else if (idx === 2) medal = '<img src="/img/icons/medal-bronze.svg" class="pixel-icon inline" alt=""> 3';

        const mins = Math.floor(item.durationSeconds / 60);
        const secs = item.durationSeconds % 60;
        const durStr = `${mins > 0 ? `${mins} хв ` : ''}${secs} с`;

        tr.innerHTML = `
          <td style="text-align: center; font-weight: 700;">${medal}</td>
          <td>${escapeHtml(item.studentName)}${isMe ? ' <span class="tag-badge approved" style="font-size: 9px; padding: 1px 5px;">Ви</span>' : ''}</td>
          <td>${escapeHtml(item.studentId || '—')}</td>
          <td style="color: var(--accent-blue); font-weight: 800;">${item.score12} / 12</td>
          <td>${formatScore(item)} (${item.scorePercentage}%)</td>
          <td><span class="tag-badge ${item.trustScore >= 70 ? 'approved' : 'warning'}" style="font-size: 10px;">${item.trustScore}%</span></td>
          <td style="color: var(--text-muted);">${durStr}</td>
        `;
        tbody.appendChild(tr);
      });

      if (rankBadge) {
        if (myRank) {
          rankBadge.textContent = `Ваше місце: #${myRank} з ${list.length}`;
        } else {
          rankBadge.textContent = `Усього учасників: ${list.length}`;
        }
      }
    }

    renderLeaderboard();

    if (classFilterEl) classFilterEl.addEventListener('change', renderLeaderboard);
    if (sortEl) sortEl.addEventListener('change', renderLeaderboard);

    const thName = document.getElementById('thStudentLeadName');
    const thClass = document.getElementById('thStudentLeadClass');
    const thScore = document.getElementById('thStudentLeadScore');

    if (thName) thName.onclick = () => { if (sortEl) { sortEl.value = 'rank_asc'; renderLeaderboard(); } };
    if (thClass) thClass.onclick = () => {
      if (sortEl) {
        sortEl.value = sortEl.value === 'class_asc' ? 'class_desc' : 'class_asc';
        renderLeaderboard();
      }
    };
    if (thScore) thScore.onclick = () => { if (sortEl) { sortEl.value = 'rank_asc'; renderLeaderboard(); } };

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--accent-red); padding: 16px;">Помилка: ${err.message}</td></tr>`;
  }
}


function escapeHtml(text) {
  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(text || '').replace(/[&<>"']/g, ch => escapes[ch]);
}

window.showTeacherWarning = function(message, level) {
  const overlay = document.getElementById('teacherWarningOverlay');
  const msgEl = document.getElementById('teacherWarningMsg');
  const iconEl = document.getElementById('teacherWarningIcon');
  const okBtn = document.getElementById('teacherWarningOkBtn');
  if (!overlay || !msgEl) return;

  msgEl.textContent = message || '';
  if (iconEl) {
    if (level === 'info') {
      iconEl.innerHTML = '<img src="/img/icons/info.svg" class="pixel-icon" style="width:48px;height:48px;" alt="">';
    } else if (level === 'danger') {
      iconEl.innerHTML = '<img src="/img/icons/blocked.svg" class="pixel-icon" style="width:48px;height:48px;" alt="">';
    } else {
      iconEl.innerHTML = '<img src="/img/icons/warning.svg" class="pixel-icon" style="width:48px;height:48px;" alt="">';
    }
  }
  overlay.classList.remove('hidden');
  overlay.classList.add('visible');

  if (okBtn && !okBtn._bound) {
    okBtn._bound = true;
    okBtn.addEventListener('click', () => {
      overlay.classList.remove('visible');
      overlay.classList.add('hidden');
    });
  }
};

function renderKatex(el) {
  if (!el) return;
  try {
    if (window.renderMathInElement) {
      renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    } else {
      window._katexReady = () => renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ],
        throwOnError: false
      });
    }
  } catch {}
}

window.extendTestTimer = function(minutes) {
  const addSecs = (parseInt(minutes, 10) || 5) * 60;
  testSecondsRemaining += addSecs;
  updateTimerDisplay();
  if (typeof window.showTeacherWarning === 'function') {
    window.showTeacherWarning(`Викладач надав вам додатковий час: +${minutes} хв!`, 'info');
  }
};

document.addEventListener('paste', e => {
  const target = e.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && target.closest('#testScreen')) {
    e.preventDefault();
    if (typeof window.showTeacherWarning === 'function') {
      window.showTeacherWarning('Вставка тексту заборонена! Вводьте відповідь власноруч з клавіатури.', 'warning');
    } else {
      showToast('Вставка тексту заборонена! Вводьте відповідь власноруч.', 'warning');
    }
  }
}, true);

document.addEventListener('drop', e => {
  const target = e.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && target.closest('#testScreen')) {
    e.preventDefault();
  }
}, true);



(function initZenMode() {
  const btn = document.getElementById('zenModeBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const ts = document.getElementById('testScreen');
    if (!ts) return;
    if (typeof testSecondsRemaining !== 'undefined' && testSecondsRemaining <= 300) return;
    ts.classList.toggle('zen-timer-hidden');
    btn.textContent = ts.classList.contains('zen-timer-hidden') ? '●' : '○';
  });
})();

function initImageLightbox() {
  const modal = document.getElementById('imageLightboxModal');
  const img = document.getElementById('lightboxImg');
  const canvas = document.getElementById('lightboxCanvas');
  const badge = document.getElementById('lightboxZoomBadge');
  const btnIn = document.getElementById('lightboxZoomInBtn');
  const btnOut = document.getElementById('lightboxZoomOutBtn');
  const btnReset = document.getElementById('lightboxZoomResetBtn');
  const btnClose = document.getElementById('lightboxCloseBtn');
  const backdrop = document.getElementById('lightboxBackdrop');

  if (!modal || !img || !canvas) return;

  let scale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0;
  let startY = 0;

  function updateTransform() {
    img.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    if (badge) badge.textContent = `${Math.round(scale * 100)}%`;
  }

  function resetState() {
    scale = 1;
    panX = 0;
    panY = 0;
    updateTransform();
  }

  window.openImageLightbox = function(src, alt) {
    if (!src) return;
    img.src = src;
    img.alt = alt || 'Зображення';
    resetState();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  };

  function closeLightbox() {
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    setTimeout(resetState, 200);
  }

  if (btnClose) btnClose.addEventListener('click', closeLightbox);
  if (backdrop) backdrop.addEventListener('click', closeLightbox);

  if (btnIn) {
    btnIn.addEventListener('click', (e) => {
      e.stopPropagation();
      scale = Math.min(4, Number((scale + 0.25).toFixed(2)));
      updateTransform();
    });
  }

  if (btnOut) {
    btnOut.addEventListener('click', (e) => {
      e.stopPropagation();
      scale = Math.max(0.5, Number((scale - 0.25).toFixed(2)));
      updateTransform();
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', (e) => {
      e.stopPropagation();
      resetState();
    });
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    scale = Math.min(4, Math.max(0.5, Number((scale + delta).toFixed(2))));
    updateTransform();
  }, { passive: false });

  canvas.addEventListener('dblclick', (e) => {
    if (e.target !== canvas && e.target !== img) return;
    if (scale !== 1) {
      resetState();
    } else {
      scale = 2;
      updateTransform();
    }
  });

  const onStart = (clientX, clientY) => {
    isDragging = true;
    startX = clientX - panX;
    startY = clientY - panY;
    canvas.classList.add('is-dragging');
  };

  const onMove = (clientX, clientY) => {
    if (!isDragging) return;
    panX = clientX - startX;
    panY = clientY - startY;
    updateTransform();
  };

  const onEnd = () => {
    if (!isDragging) return;
    isDragging = false;
    canvas.classList.remove('is-dragging');
  };

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    onStart(e.clientX, e.clientY);
  });

  window.addEventListener('mousemove', (e) => {
    onMove(e.clientX, e.clientY);
  });

  window.addEventListener('mouseup', onEnd);

  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let lastTapAt = 0;

  function getTouchDist(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length === 2) {
      isDragging = false;
      pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
      pinchStartScale = scale;
      return;
    }
    if (e.touches && e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapAt < 280) {
        lastTapAt = 0;
        if (scale !== 1) {
          resetState();
        } else {
          scale = 2;
          updateTransform();
        }
        return;
      }
      lastTapAt = now;
      onStart(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const ratio = getTouchDist(e.touches[0], e.touches[1]) / pinchStartDist;
      scale = Math.min(4, Math.max(0.5, Number((pinchStartScale * ratio).toFixed(2))));
      updateTransform();
      return;
    }
    if (e.touches && e.touches.length === 1 && isDragging) {
      e.preventDefault();
      onMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    if (!e.touches || e.touches.length < 2) pinchStartDist = 0;
    onEnd();
  });

  window.addEventListener('keydown', (e) => {
    if (modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      closeLightbox();
    } else if (e.key === '+' || e.key === '=') {
      scale = Math.min(4, Number((scale + 0.25).toFixed(2)));
      updateTransform();
    } else if (e.key === '-' || e.key === '_') {
      scale = Math.max(0.5, Number((scale - 0.25).toFixed(2)));
      updateTransform();
    } else if (e.key === '0') {
      resetState();
    }
  });

  document.addEventListener('click', (e) => {
    const target = e.target;
    if (target && target.tagName === 'IMG' && (target.classList.contains('question-img') || target.dataset.lightbox)) {
      e.preventDefault();
      e.stopPropagation();
      window.openImageLightbox(target.src, target.alt);
    }
  });
}

initImageLightbox();

let selectedAvatarColor = '#6366f1';
let selectedAvatarValue = '';
let selectedAvatarSrc = '';
let selectedAvatarType = 'initials';

const AVATAR_COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444'];
const KHAHOOT_EMOJIS = [
  { id: 'fox', label: '🦊', src: '/img/avatars/fox.svg' },
  { id: 'owl', label: '🦉', src: '/img/avatars/owl.svg' },
  { id: 'rocket', label: '🚀', src: '/img/avatars/rocket.svg' },
  { id: 'lion', label: '🦁', src: '/img/avatars/lion.svg' },
  { id: 'tiger', label: '🐯', src: '/img/avatars/tiger.svg' },
  { id: 'panda', label: '🐼', src: '/img/avatars/panda.svg' },
  { id: 'lightning', label: '⚡', src: '/img/avatars/lightning.svg' },
  { id: 'target', label: '🎯', src: '/img/avatars/target.svg' },
  { id: 'star', label: '🌟', src: '/img/avatars/star.svg' },
  { id: 'palette', label: '🎨', src: '/img/avatars/palette.svg' },
  { id: 'brain', label: '🧠', src: '/img/avatars/brain.svg' },
  { id: 'cat', label: '🐱', src: '/img/avatars/cat.svg' },
  { id: 'dog', label: '🐶', src: '/img/avatars/dog.svg' },
  { id: 'unicorn', label: '🦄', src: '/img/avatars/unicorn.svg' },
  { id: 'robot', label: '🤖', src: '/img/avatars/robot.svg' },
  { id: 'gamepad', label: '🎮', src: '/img/avatars/gamepad.svg' },
  { id: 'crown', label: '👑', src: '/img/avatars/crown.svg' },
  { id: 'trophy2', label: '🏆', src: '/img/avatars/trophy2.svg' },
  { id: 'diamond', label: '💎', src: '/img/avatars/diamond.svg' },
  { id: 'apple2', label: '🍎', src: '/img/avatars/apple2.svg' },
  { id: 'soccer', label: '⚽', src: '/img/avatars/soccer.svg' },
];

function getStudentInitials(name) {
  const clean = (name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.substring(0, 2).toUpperCase();
}

function getDeterministicColor(name) {
  const clean = (name || '').trim();
  if (!clean) return AVATAR_COLORS[0];
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash << 5) - hash + clean.charCodeAt(i);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function updateAvatarPreview() {
  const preview = document.getElementById('studentAvatarPreview');
  const display = document.getElementById('studentAvatarDisplay');
  if (!preview || !display) return;
  preview.style.background = selectedAvatarColor;
  preview.style.boxShadow = `0 4px 14px ${selectedAvatarColor}55`;
  if (selectedAvatarType === 'emoji' && selectedAvatarSrc) {
    display.innerHTML = `<img src="${selectedAvatarSrc}" style="width:34px;height:34px;display:block;object-fit:contain;margin:auto;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.3))" alt="">`;
  } else {
    const nameInp = document.getElementById('studentNameInput');
    display.textContent = getStudentInitials(nameInp ? nameInp.value : '');
  }
}

function initStudentAvatarSelector() {
  const toggleBtn = document.getElementById('toggleAvatarPickerBtn');
  const preview = document.getElementById('studentAvatarPreview');
  const container = document.getElementById('avatarPickerContainer');
  const colorWrap = document.getElementById('avatarColorPalette');
  const emojiWrap = document.getElementById('avatarEmojiGrid');
  const nameInp = document.getElementById('studentNameInput');

  if (!container || !colorWrap || !emojiWrap) return;

  const toggle = () => {
    container.classList.toggle('hidden');
    if (toggleBtn) toggleBtn.textContent = container.classList.contains('hidden') ? 'Змінити ▾' : 'Закрити ▴';
  };

  if (toggleBtn) toggleBtn.addEventListener('click', toggle);
  if (preview) preview.addEventListener('click', toggle);

  colorWrap.innerHTML = '';
  AVATAR_COLORS.forEach(c => {
    const dot = document.createElement('div');
    dot.style.cssText = `width: 28px; height: 28px; border-radius: 50%; background: ${c}; cursor: pointer; border: 2px solid ${c === selectedAvatarColor ? '#fff' : 'transparent'}; box-shadow: 0 2px 6px rgba(0,0,0,0.2); transition: transform 0.15s;`;
    dot.addEventListener('click', () => {
      selectedAvatarColor = c;
      colorWrap.querySelectorAll('div').forEach(el => el.style.border = '2px solid transparent');
      dot.style.border = '2px solid #fff';
      updateAvatarPreview();
    });
    colorWrap.appendChild(dot);
  });

  emojiWrap.innerHTML = '';
  const initialsBtn = document.createElement('button');
  initialsBtn.type = 'button';
  initialsBtn.className = 'btn-secondary';
  initialsBtn.style.cssText = 'width: 100%; padding: 6px 4px; font-size: 11px; font-weight: 700; grid-column: span 2; height: 36px; display: flex; align-items: center; justify-content: center;';
  initialsBtn.textContent = 'Ініціали';
  initialsBtn.addEventListener('click', () => {
    selectedAvatarType = 'initials';
    selectedAvatarValue = '';
    selectedAvatarSrc = '';
    updateAvatarPreview();
  });
  emojiWrap.appendChild(initialsBtn);

  KHAHOOT_EMOJIS.forEach(emo => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'width: 100%; max-width: 38px; height: 36px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; overflow: hidden; transition: transform 0.15s; margin: 0 auto;';
    btn.innerHTML = `<img src="${emo.src}" style="width:22px;height:22px;display:block;object-fit:contain;margin:auto;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.3))" alt="${emo.label}">`;
    btn.addEventListener('click', () => {
      selectedAvatarType = 'emoji';
      selectedAvatarValue = emo.id;
      selectedAvatarSrc = emo.src;
      updateAvatarPreview();
    });
    emojiWrap.appendChild(btn);
  });

  if (nameInp) {
    nameInp.addEventListener('input', () => {
      if (selectedAvatarType === 'initials') {
        selectedAvatarColor = getDeterministicColor(nameInp.value);
        if (colorWrap) {
          colorWrap.querySelectorAll('div').forEach((el, idx) => {
            el.style.border = AVATAR_COLORS[idx] === selectedAvatarColor ? '2px solid #fff' : '2px solid transparent';
          });
        }
      }
      updateAvatarPreview();
    });
  }

  updateAvatarPreview();
}

function getStudentAvatar() {
  const nameInp = document.getElementById('studentNameInput');
  const val = selectedAvatarType === 'emoji' && selectedAvatarSrc
    ? selectedAvatarSrc
    : getStudentInitials(nameInp ? nameInp.value : '');
  return {
    type: selectedAvatarType,
    value: val,
    color: selectedAvatarColor
  };
}
window.getStudentAvatar = getStudentAvatar;

initStudentAvatarSelector();

