// The popup contains the graphs and the mark only. It never asks for media
// permission, creates another player or receives the source's file name.
window.Projection = class Projection {
  constructor(visuals, visibility, notify) {
    this.visuals = visuals;
    this.visibility = visibility;
    this.notify = notify;
    this.button = document.getElementById('project');
    this.button.onclick = () => this.window ? this.close() : this.open();
  }

  get visible() {
    return this.window && !this.window.closed && !this.doc.hidden;
  }

  open() {
    // Start both actions within the click. Access to display geometry is optional.
    const details = screen.isExtended && window.getScreenDetails ?
      window.getScreenDetails().catch(() => null) : null;
    const width = Math.min(1152, Math.floor(screen.availWidth * .86));
    const height = Math.min(720, Math.floor(screen.availHeight * .82));
    const win = window.open('', '_blank', 'popup,width=' + width + ',height=' + height);
    if (!win) {
      this.notify('Разрешите всплывающие окна или перенесите окно визуализатора на второй экран и нажмите F.');
      return;
    }
    const doc = win.document;
    this.window = win;
    this.doc = doc;
    doc.documentElement.lang = 'ru';
    doc.title = 'ANY@VISUALS · Второй экран';
    const clone = selector => document.querySelector(selector).cloneNode(true);
    doc.head.append(clone('#stage-style'));
    const app = doc.createElement('div'), header = doc.createElement('header');
    const charts = clone('main'), button = clone('#fullscreen');
    app.className = 'app';
    header.className = 'topbar';
    for (const node of charts.querySelectorAll('.heading, .probe')) node.remove();
    header.append(button);
    app.append(header, charts);
    doc.body.className = 'show projector';
    doc.body.append(clone('.symbols'), app);
    this.sync();
    this.visuals.project(doc);
    this.mark(true);

    const reveal = () => {
      doc.body.classList.remove('quiet');
      win.clearTimeout(this.hideTimer);
      this.hideTimer = win.setTimeout(() => doc.body?.classList.add('quiet'), 1900);
    };
    const updateButton = () => {
      const full = !!doc.fullscreenElement;
      button.title = full ? 'Выйти из полноэкранного режима (F)' : 'На весь экран (F)';
      button.setAttribute('aria-label', button.title);
      button.querySelector('use').setAttribute('href', full ? '#shrink' : '#expand');
      reveal();
    };
    const expand = async () => {
      try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await doc.documentElement.requestFullscreen();
      } catch {
        this.notify('Браузер не разрешил полноэкранный режим. Разверните окно вручную.');
      }
    };
    doc.addEventListener('fullscreenchange', updateButton);
    doc.addEventListener('pointermove', reveal);
    doc.addEventListener('pointerdown', reveal);
    doc.addEventListener('visibilitychange', this.visibility);
    doc.addEventListener('keydown', e => {
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey &&
          (/^Digit[123]$/.test(e.code) || e.code === 'KeyI')) this.key(e.code);
      if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        expand();
      }
    });
    button.onclick = expand;
    charts.ondblclick = expand;
    updateButton();
    win.addEventListener('pagehide', () => {
      if (this.window === win) this.close(false);
    }, { once: true });
    this.visibility();
    this.position(win, details);
  }

  async position(win, details) {
    const displays = await details;
    if (this.window !== win || win.closed) return;
    const target = displays?.screens.find(s => s !== displays.currentScreen);
    if (target) {
      try {
        win.moveTo(target.availLeft, target.availTop);
        win.resizeTo(target.availWidth, target.availHeight);
        return;
      } catch { /* The window can still be moved by hand. */ }
    }
    this.notify('Перенесите окно с графиками на второй экран и нажмите в нём F.');
  }

  sync() {
    if (!this.doc) return;
    for (const cls of ['paused', 'instruments']) {
      this.doc.body.classList.toggle(cls, document.body.classList.contains(cls));
    }
  }

  mark(active) {
    this.button.setAttribute('aria-pressed', String(active));
    this.button.title = active ? 'Закрыть окно с визуалами' : 'Открыть визуалы в отдельном окне';
    this.button.querySelector('span').textContent = active ? 'Закрыть экран' : 'Второй экран';
  }

  close(closeWindow = true) {
    const win = this.window;
    if (!win) return;
    this.doc.removeEventListener('visibilitychange', this.visibility);
    this.doc = this.window = null;
    this.visuals.project(null);
    this.mark(false);
    this.visibility();
    if (closeWindow && !win.closed) win.close();
  }
};
