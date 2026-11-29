// Section navigation: marks the section being read, fills each tab's
// progress line, hides the phone bar while scrolling down, and runs the
// contact panel's open/close and copy buttons. The tabs are plain anchor
// links and the footer repeats the contact details, so the page still works
// without this script; the panel itself needs it.

const MOBILE = "(max-width: 1023px)";
const READ_LINE = 0.6; // fraction of the viewport height treated as "being read"
const HIDE_AFTER = 200; // px scrolled before the phone bar may hide
const HIDE_DISTANCE = 24; // px of continuous downward scrolling that hides the bar
const SHOW_DISTANCE = 12; // px of continuous upward scrolling that shows it
const END_ZONE = 72; // px from the bottom that counts as the end of the page
const JUMP_SETTLE = 250; // ms without scrolling that ends a tab jump
const COPY_RESET = 1600; // ms before a copy button's label returns to "Copy"

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

// html and body are both 100% tall with overflow-x hidden, so depending on
// the browser either the window or <body> is the scroller. Read both.
const scrollTop = () =>
  Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
const scrollMax = () =>
  Math.max(
    document.documentElement.scrollHeight - window.innerHeight,
    document.body.scrollHeight - document.body.clientHeight
  );

function init(nav: HTMLElement) {
  const tabs = [...nav.querySelectorAll<HTMLAnchorElement>("a.sn-tab")];
  const sections = tabs.map((t) => document.getElementById(t.dataset.section ?? ""));
  if (sections.some((s) => !s)) return;
  const tracks = tabs.map((t) => t.querySelector<HTMLElement>(".sn-track i"));
  const peeks = [...nav.querySelectorAll<HTMLElement>(".sn-peek b")];
  const contactBtn = nav.querySelector<HTMLButtonElement>("button.sn-contact")!;
  const panel = nav.querySelector<HTMLElement>("#contact-panel")!;
  const status = nav.querySelector<HTMLElement>(".sn-status");
  const mobile = window.matchMedia(MOBILE);

  // Direction tracking: `anchor` is where the current run of scrolling in
  // one direction started, so slow scrolls still add up to a hide or show.
  let anchor = scrollTop();
  let lastY = anchor;
  let jumping = false; // a tab tap is scrolling the page; keep the bar shown
  let settleAt = 0;
  let queued = false;

  const setHidden = (hide: boolean) => nav.classList.toggle("is-hidden", hide);
  // Only keyboard focus keeps the bar up; a tapped or clicked control keeps
  // focus in Chrome and Firefox and would otherwise pin the bar forever.
  const keyboardFocusInside = () => {
    const el = document.activeElement;
    return !!el && nav.contains(el) && el.matches(":focus-visible");
  };

  function update() {
    queued = false;
    const vh = window.innerHeight;
    const line = vh * READ_LINE;
    const y = scrollTop();
    const atEnd = y >= scrollMax() - END_ZONE;
    let current = -1;

    sections.forEach((section, i) => {
      const r = section!.getBoundingClientRect();
      // At the end of the page the last sections can't reach the reading
      // line, so anything already on screen counts as read.
      const f = atEnd && r.top < vh ? 1 : clamp01((line - r.top) / Math.max(1, r.height));
      const scale = `scaleX(${f.toFixed(3)})`;
      if (tracks[i]) tracks[i]!.style.transform = scale;
      if (peeks[i]) peeks[i].style.transform = scale;
      if (r.top <= line - 20 && r.bottom > 0) current = i;
    });
    if (atEnd) current = sections.length - 1;

    tabs.forEach((t, i) => {
      if (i === current) t.setAttribute("aria-current", "location");
      else t.removeAttribute("aria-current");
    });

    // While a tab jump is scrolling, each scroll pushes the settle time out;
    // the jump ends once scrolling has paused for JUMP_SETTLE ms.
    if (jumping) {
      if (Date.now() > settleAt) jumping = false;
      else settleAt = Date.now() + JUMP_SETTLE;
    }

    // Restart the run whenever the direction flips.
    if ((y > lastY && anchor > lastY) || (y < lastY && anchor < lastY)) anchor = lastY;
    lastY = y;

    if (!mobile.matches || y < HIDE_AFTER || atEnd) {
      setHidden(false);
      anchor = y;
    } else if (y <= anchor - SHOW_DISTANCE) {
      setHidden(false);
      anchor = y;
    } else if (y >= anchor + HIDE_DISTANCE) {
      if (!jumping && panel.hidden && !keyboardFocusInside()) setHidden(true);
      anchor = y;
    }
  }

  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };

  // Scroll events don't bubble, so listen in the capture phase to catch
  // whichever element is scrolling.
  document.addEventListener("scroll", queue, { capture: true, passive: true });
  window.addEventListener("resize", queue, { passive: true });
  window.addEventListener("load", queue);
  mobile.addEventListener?.("change", queue);
  if ("ResizeObserver" in window) {
    new ResizeObserver(queue).observe(document.getElementById("root") ?? document.body);
  }

  // Contact panel
  function setPanel(open: boolean, focusButton = false) {
    panel.hidden = !open;
    contactBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      setHidden(false);
      panel.querySelector<HTMLElement>("a, button")?.focus();
    } else if (focusButton) {
      contactBtn.focus();
    }
  }

  // A tab tap scrolls the page (up or down); keep the bar the user just
  // pressed on screen until that scroll settles. Any link in the bar closes
  // the panel.
  nav.querySelectorAll<HTMLAnchorElement>("a.sn-tab, a.sn-name").forEach((a) =>
    a.addEventListener("click", () => {
      jumping = true;
      settleAt = Date.now() + JUMP_SETTLE * 2;
      setHidden(false);
      setPanel(false);
    })
  );
  nav.addEventListener("focusin", () => setHidden(false));
  // Close the panel when keyboard focus moves out of the bar entirely.
  nav.addEventListener("focusout", (e) => {
    const next = (e as FocusEvent).relatedTarget as Node | null;
    if (!panel.hidden && next && !nav.contains(next)) setPanel(false);
  });

  contactBtn.addEventListener("click", () => setPanel(panel.hidden));
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !nav.contains(e.target as Node)) setPanel(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) setPanel(false, true);
  });

  const announce = (msg: string) => {
    if (!status) return;
    status.textContent = "";
    // A fresh text node is announced even when the message repeats.
    window.setTimeout(() => (status.textContent = msg), 50);
  };

  panel.querySelectorAll<HTMLButtonElement>("button.sn-copy").forEach((btn) => {
    let reset = 0;
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy ?? "";
      const what = btn.dataset.what ?? "Contact detail";
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
        announce(`${what} copied`);
      } catch {
        // Clipboard refused: select the text so the visitor can copy it.
        const link = btn.previousElementSibling;
        const sel = window.getSelection();
        if (link && sel) {
          const range = document.createRange();
          range.selectNodeContents(link);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        btn.textContent = "Selected";
        announce(`${what} selected; copy it with your device's copy command`);
      }
      window.clearTimeout(reset);
      reset = window.setTimeout(() => (btn.textContent = "Copy"), COPY_RESET);
    });
  });

  update();
}

const nav = document.getElementById("section-nav");
if (nav) init(nav);
