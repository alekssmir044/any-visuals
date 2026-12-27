(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const audio = $('audio');
  const input = new AudioInput(audio);
  const visuals = new Visuals();
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 'demo', paused = reduced.matches, pending = null;
  let lastFrame = 0, animation, noticeTimer, operation = 0, hiddenAt = null;
  let animator = window;
  const live = () => mode === 'mic' || mode === 'system';
  const projection = new Projection(visuals, visibility, notify);
  projection.key = key => {
    if (key === 'KeyI') $('instruments').click();
    else visuals.stage.select(Number(key.at(-1)) - 1);
  };

  $('rotation').checked = !reduced.matches;
  function rotation() {
    visuals.logo.turning = $('rotation').checked;
    visuals.draw();
  }
  rotation();
  $('rotation').onchange = rotation;
  reduced.addEventListener('change', () => {
    $('rotation').checked = !reduced.matches;
    rotation();
    if (mode === 'demo') setPaused(reduced.matches);
  });

  function notify(message) {
    clearTimeout(noticeTimer);
    $('notice').textContent = message;
    $('notice').hidden = !message;
    if (message) noticeTimer = setTimeout(() => notify(''), 5500);
  }
  function button(id, icon, label, key) {
    const el = $(id);
    el.setAttribute('aria-label', label);
    el.title = label + ' (' + key + ')';
    el.querySelector('use').setAttribute('href', '#' + icon);
  }
  function format(seconds) {
    const mm = Math.floor(seconds / 60), ss = Math.floor(seconds % 60);
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }
  function fill(range) {
    const ratio = (range.valueAsNumber - Number(range.min)) / (Number(range.max) - Number(range.min));
    range.style.setProperty('--fill', (ratio * 100) + '%');
  }
  function progress() {
    if (mode !== 'file' || !Number.isFinite(audio.duration)) return;
    $('seek').max = audio.duration;
    $('seek').value = audio.currentTime;
    fill($('seek'));
    const time = format(audio.currentTime) + ' / ' + format(audio.duration);
    $('seek').setAttribute('aria-valuetext', time);
    $('time').textContent = time;
  }
  function animate(now) {
    if (lastFrame && now - lastFrame >= 1000 / 60 - 1) {
      const dt = Math.min(.25, (now - lastFrame) / 1000);
      visuals.tick(dt, mode === 'demo' ? null : input.read());
      lastFrame = now;
    } else if (!lastFrame) lastFrame = now;
    animation = animator.requestAnimationFrame(animate);
  }
  function stopFrames() {
    if (!animator.closed) animator.cancelAnimationFrame(animation);
    lastFrame = 0;
  }
  function schedule() {
    stopFrames();
    // A background control tab cannot drive the refresh rate of a visible popup.
    animator = projection.visible ? projection.window : window;
    if (!paused && !animator.document.hidden) animation = animator.requestAnimationFrame(animate);
  }
  function visibility() {
    if (document.hidden && !projection.visible) hiddenAt = audio.currentTime;
    else if (hiddenAt !== null) {
      if ((mode === 'file' && Math.abs(audio.currentTime - hiddenAt) > .05) || (live() && !paused)) {
        visuals.reset(input.clearFrame());
      }
      hiddenAt = null;
    }
    schedule();
  }
  document.addEventListener('visibilitychange', visibility);
  function setPaused(value) {
    paused = value;
    body.classList.toggle('paused', value);
    projection.sync();
    button('transport', value ? 'play' : 'pause',
      value ? (mode === 'file' && audio.ended ? 'Сначала' : 'Продолжить') : (live() ? 'Заморозить графики' : 'Пауза'), 'пробел');
    schedule();
  }
  function captureButtons() {
    for (const kind of ['mic', 'system']) {
      const el = $(kind), active = kind === mode, waiting = pending === kind;
      const mic = kind === 'mic';
      const name = mic ? 'Микрофон' : 'Системный звук';
      el.setAttribute('aria-pressed', String(active));
      el.toggleAttribute('data-pending', waiting);
      el.querySelector('span').textContent = waiting ? 'Отменить' : active ? 'Отключить' : name;
      el.querySelector('use').setAttribute('href', waiting ? '#close' : active ? '#stop' : mic ? '#microphone' : '#speaker');
      el.title = waiting ? 'Отменить запрос' : active ? 'Отключить ' + name.toLowerCase() :
        mic ? 'Включить микрофон' : 'Выберите весь экран или вкладку микшера и включите передачу звука';
      el.setAttribute('aria-label', waiting || active ? el.title : name);
    }
  }
  function setSource(type, name) {
    mode = type;
    body.dataset.source = type;
    $('sourceName').textContent = name;
    $('sourceName').title = type === 'demo' ? 'Беззвучная демонстрация' : name;
    $('unload').hidden = type !== 'file';
    $('volumeRow').hidden = $('seek').hidden = $('time').hidden = type !== 'file';
    $('time').textContent = '';
    $('seek').value = 0; fill($('seek'));
    captureButtons();
    visuals.reset(type === 'demo' ? null : input.read());
    setPaused(type === 'file' || (type === 'demo' && reduced.matches));
  }
  function demo() {
    ++operation;
    pending = null;
    input.stop();
    setSource('demo', 'Демо-режим');
  }
  async function toggle() {
    if (live() && paused) visuals.reset(input.clearFrame());
    if (mode !== 'file') return setPaused(!paused);
    if (!audio.paused) { audio.pause(); return; }
    const token = operation;
    try {
      await input.resume();
      if (token === operation) await audio.play();
    } catch (error) {
      if (token === operation && error.name !== 'AbortError') notify('Не удалось продолжить. Откройте другой файл.');
    }
  }
  async function open(file) {
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(wav|mp3|ogg|flac|aac|m4a|opus|aiff|webm|mp4)$/i.test(file.name)) {
      return notify('Выберите аудиофайл, например MP3 или WAV.');
    }
    const token = ++operation;
    pending = null;
    notify('');
    try {
      await input.useFile(file);
      if (token !== operation) return;
      setSource('file', file.name);
      await audio.play();
    } catch (error) {
      if (token !== operation || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') return notify('Нажмите кнопку воспроизведения для запуска.');
      demo();
      notify('Не удалось прочитать аудио. Попробуйте MP3 или WAV.');
    }
  }
  async function capture(kind) {
    if (mode === kind) return demo();
    const token = ++operation;
    if (pending === kind) {
      pending = null;
      input.cancelPending();
      captureButtons();
      return;
    }
    if (pending) input.cancelPending();
    pending = kind;
    notify('');
    captureButtons();
    const system = kind === 'system';
    try {
      const surface = await input.capture(kind);
      if (token !== operation) return;
      pending = null;
      setSource(kind, system ? (surface === 'browser' ? 'Звук вкладки' : 'Системный звук') : 'Микрофон');
    } catch (error) {
      if (token !== operation) return;
      pending = null;
      captureButtons();
      const messages = system ? {
        NotAllowedError: 'Захват отменён или запрещён. Выберите экран или вкладку микшера и разрешите передачу звука.',
        NotSupportedError: 'Откройте визуализатор в настольном Chrome и выберите экран или вкладку со звуком.',
        NoAudioError: 'Звук не передан. Выберите «Весь экран» и включите системный звук или выберите вкладку микшера со звуком.',
        NotReadableError: 'Проверьте разрешение браузера на запись экрана и системного звука в настройках macOS.',
        AbortError: 'Захват звука отменён.'
      } : {
        NotAllowedError: 'Разрешите доступ к микрофону в настройках браузера и попробуйте снова.',
        NotFoundError: 'Микрофон не найден. Подключите устройство и попробуйте снова.',
        NotSupportedError: 'Микрофон недоступен. Откройте страницу через localhost или HTTPS.'
      };
      notify(messages[error.name] || (system ? 'Захват не удался. Попробуйте выбрать вкладку микшера в Chrome.' : 'Не удалось включить микрофон. Проверьте устройство ввода.'));
    }
  }
  $('open').onclick = () => $('file').click();
  $('file').onchange = () => { open($('file').files[0]); $('file').value = ''; };
  $('mic').onclick = () => capture('mic');
  $('system').onclick = () => capture('system');
  $('unload').onclick = demo;
  $('transport').onclick = toggle;
  input.onended = kind => {
    demo();
    notify(kind === 'system' ? 'Захват звука завершён.' : 'Микрофон отключён.');
  };
  audio.onplaying = () => { if (mode === 'file') setPaused(false); };
  audio.onpause = audio.onended = () => { if (mode === 'file' && audio.paused) setPaused(true); };
  audio.onerror = () => {
    if (mode !== 'file' || !audio.error) return;
    demo(); notify('Браузер не смог открыть трек. Попробуйте MP3 или WAV.');
  };
  audio.ontimeupdate = audio.ondurationchange = progress;
  audio.onseeking = () => {
    if (mode !== 'file') return;
    stopFrames();
    visuals.reset(input.clearFrame());
  };
  audio.onseeked = () => { if (mode === 'file') schedule(); };
  $('seek').oninput = e => { audio.currentTime = e.target.valueAsNumber; progress(); };

  function options(show) {
    $('options').hidden = !show;
    $('settings').setAttribute('aria-expanded', String(show));
  }
  $('settings').onclick = () => options($('options').hidden);
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, e => {
      if (!$('options').hidden && !e.target.closest('#options,#settings')) options(false);
    });
  }
  $('duration').onchange = e => {
    visuals.duration = Number(e.target.value);
    visuals.reset(mode === 'demo' ? null : input.frame);
    visuals.resize();
  };
  $('keyboard').onchange = e => { visuals.keyboard = e.target.checked; visuals.resize(); };
  const instruments = $('instruments');
  function syncInstruments() {
    body.classList.toggle('instruments', instruments.checked);
    projection.sync();
    visuals.resize();
  }
  instruments.onchange = syncInstruments;
  syncInstruments();
  $('gain').oninput = () => {
    const value = $('gain').valueAsNumber;
    fill($('gain'));
    $('gainLabel').value = (value > 0 ? '+' : '') + value + ' дБ';
    if (visuals.gain !== value) visuals.setGain(value);
  };
  $('volume').oninput = () => {
    fill($('volume'));
    $('volumeLabel').value = $('volume').value + '%';
    input.setVolume($('volume').valueAsNumber / 100);
  };
  $('gain').oninput();
  $('volume').oninput();

  let idleTimer;
  function reveal() {
    body.classList.remove('quiet');
    clearTimeout(idleTimer);
    if (body.classList.contains('show') && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      idleTimer = setTimeout(() => body.classList.add('quiet'), 2000);
    }
  }
  function presentation(show) {
    options(false);
    body.classList.toggle('show', show);
    if (!tabFocus && document.activeElement === $('fullscreen')) $('fullscreen').blur();
    reveal();
    button('fullscreen', show ? 'shrink' : 'expand', show ? 'Выйти из полноэкранного режима' : 'На весь экран', 'F');
  }
  async function fullscreen() {
    const show = !body.classList.contains('show');
    presentation(show);
    try {
      if (show) await document.documentElement.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch { /* The same minimal view works in browsers without native fullscreen. */ }
  }
  $('fullscreen').onclick = fullscreen;
  document.addEventListener('pointermove', () => { if (body.classList.contains('show')) reveal(); });
  document.addEventListener('fullscreenchange', () => presentation(!!document.fullscreenElement));
  let tabFocus = false;
  document.addEventListener('pointerdown', () => { tabFocus = false; });
  document.addEventListener('keydown', e => {
    if (e.key === 'Tab') { tabFocus = true; reveal(); }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      if (!$('options').hidden) { options(false); $('settings').focus(); }
      else if (body.classList.contains('show')) fullscreen();
      return;
    }
    if (e.target.matches('input,select')) return;
    if (/^Digit[123]$/.test(e.code) || e.code === 'KeyI') {
      if (!e.repeat) projection.key(e.code);
      return;
    }
    if (e.code === 'KeyF' && !e.repeat) { e.preventDefault(); fullscreen(); }
    if (e.code === 'Space' && !(tabFocus && e.target.matches('button'))) {
      e.preventDefault();
      if (!e.repeat) toggle();
    }
  });
  document.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    $('drop').hidden = false;
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  document.addEventListener('drop', e => {
    e.preventDefault(); $('drop').hidden = true;
    open(e.dataTransfer.files[0]);
  });
  window.addEventListener('pagehide', () => {
    projection.close();
    if (live() || pending) demo();
    stopFrames();
  });
  window.addEventListener('pageshow', schedule);
  captureButtons();
  body.dataset.source = mode;
  setPaused(paused);
})();
