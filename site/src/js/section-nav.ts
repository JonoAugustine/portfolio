// Section navigation: marks the section being read, fills one tick per item
// (project, role or skill group) under each tab, hides the phone bar while
// scrolling down, opens an item drawer when the current tab is tapped again,
// and runs the contact panel. The tabs are plain anchor links and the footer
// repeats the contact details, so the page still works without this script;
// the ticks, drawer and panel need it.

const MOBILE = "(max-width: 1023px)";
const READ_LINE = 0.6; // fraction of the viewport height treated as "being read"
const HIDE_AFTER = 200; // px scrolled before the phone bar may hide
const HIDE_DISTANCE = 24; // px of continuous downward scrolling that hides the bar
const SHOW_DISTANCE = 12; // px of continuous upward scrolling that shows it
const END_ZONE = 72; // px from the bottom that counts as the end of the page
const JUMP_SETTLE = 250; // ms without scrolling that ends a tab jump
const COPY_RESET = 1600; // ms before a copy button's label returns to "Copy"

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// html and body are both 100% tall with overflow-x hidden, so depending on
// the browser either the window or <body> is the scroller. Read both.
const scrollTop = () =>
  Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
const scrollMax = () =>
  Math.max(
    document.documentElement.scrollHeight - window.innerHeight,
    document.body.scrollHeight - document.body.clientHeight
  );

type Item = { el: HTMLElement; name: string; sub: string };

const text = (el: Element | null | undefined) =>
  (el?.firstChild?.textContent ?? el?.textContent ?? "").trim();

// The items each section holds, read from the page each time: project cards
// are added by index.ts after this script starts, and roles can be expanded.
function itemsOf(section: HTMLElement): Item[] {
  switch (section.id) {
    case "page_content":
      return [...section.querySelectorAll<HTMLElement>(".card")].map((card) => ({
        el: card,
        name: card.querySelector(".content h1")?.textContent?.trim() ?? "",
        sub: "",
      }));
    case "experience":
      return [...section.querySelectorAll<HTMLElement>("li:not(.earlier) > details")].map(
        (d) => ({
          el: d,
          name: text(d.querySelector(".company")),
          sub: text(d.querySelector(".role")),
        })
      );
    case "skills":
      return [...section.querySelectorAll<HTMLElement>("dl.skills > div")].map((row) => ({
        el: row,
        name: row.querySelector("dt")?.textContent?.trim() ?? "",
        sub: (row.querySelector("dd")?.textContent ?? "").split(", ").slice(0, 3).join(", "),
      }));
    default:
      return [];
  }
}

// An item inside the collapsed "earlier roles" group has no box; measure the
// group instead, so all of its roles count as read once the group is passed.
const measureEl = (el: HTMLElement) =>
  el.getClientRects().length ? el : (el.closest<HTMLElement>("li.earlier") ?? el);

function init(nav: HTMLElement) {
  const tabs = [...nav.querySelectorAll<HTMLAnchorElement>("a.sn-tab")];
  const sections = tabs.map((t) => document.getElementById(t.dataset.section ?? ""));
  if (sections.some((s) => !s)) return;
  const ticksEls = tabs.map((t) => t.querySelector<HTMLElement>(".sn-ticks"));
  const countEls = tabs.map((t) => t.querySelector<HTMLElement>(".sn-count"));
  const peeks = [...nav.querySelectorAll<HTMLElement>(".sn-peek b")];
  const contactBtn = nav.querySelector<HTMLButtonElement>("button.sn-contact")!;
  const panel = nav.querySelector<HTMLElement>("#contact-panel")!;
  const drawer = nav.querySelector<HTMLElement>("#section-drawer");
  const drawerTitle = drawer?.querySelector<HTMLElement>(".sn-drawer-title");
  const drawerList = drawer?.querySelector<HTMLElement>(".sn-drawer-list");
  const status = nav.querySelector<HTMLElement>(".sn-status");
  const mobile = window.matchMedia(MOBILE);

  // Direction tracking: `anchor` is where the current run of scrolling in
  // one direction started, so slow scrolls still add up to a hide or show.
  let anchor = scrollTop();
  let lastY = anchor;
  let jumping = false; // a tab or drawer jump is scrolling the page; keep the bar shown
  let settleAt = 0;
  let queued = false;
  let current = -1;
  let drawerFor = -1; // index of the tab whose drawer is open, or -1
  let seenBySection: boolean[][] = sections.map(() => []);

  const setHidden = (hide: boolean) => nav.classList.toggle("is-hidden", hide);
  // Only keyboard focus keeps the bar up; a tapped or clicked control keeps
  // focus in Chrome and Firefox and would otherwise pin the bar forever.
  const keyboardFocusInside = () => {
    const el = document.activeElement;
    return !!el && nav.contains(el) && el.matches(":focus-visible");
  };
  const overlayOpen = () => !panel.hidden || drawerFor >= 0;

  function paintTicks(i: number, seen: boolean[], here: number) {
    const box = ticksEls[i];
    if (box) {
      if (box.childElementCount !== seen.length) {
        box.replaceChildren(...seen.map(() => document.createElement("i")));
      }
      [...box.children].forEach((t, j) => {
        t.classList.toggle("is-read", seen[j]);
        t.classList.toggle("is-here", j === here);
      });
    }
    const count = countEls[i];
    if (count && count.textContent !== String(seen.length)) count.textContent = String(seen.length);
  }

  function update() {
    queued = false;
    const vh = window.innerHeight;
    const line = vh * READ_LINE;
    const y = scrollTop();
    const atEnd = y >= scrollMax() - END_ZONE;
    current = -1;

    sections.forEach((section, i) => {
      const r = section!.getBoundingClientRect();
      // At the end of the page the last sections can't reach the reading
      // line, so anything already on screen counts as read.
      const f = atEnd && r.top < vh ? 1 : clamp01((line - r.top) / Math.max(1, r.height));
      if (peeks[i]) peeks[i].style.transform = `scaleX(${f.toFixed(3)})`;
      if (r.top <= line - 20 && r.bottom > 0) current = i;
    });
    if (atEnd) current = sections.length - 1;

    sections.forEach((section, i) => {
      const items = itemsOf(section!);
      let here = -1;
      const seen = items.map((it, j) => {
        const top = measureEl(it.el).getBoundingClientRect().top;
        const read = top <= line || (atEnd && top < vh);
        if (read && top <= line) here = j;
        return read;
      });
      seenBySection[i] = seen;
      paintTicks(i, seen, i === current ? here : -1);
    });

    tabs.forEach((t, i) => {
      if (i === current) t.setAttribute("aria-current", "location");
      else t.removeAttribute("aria-current");
      // The current tab doubles as the drawer's disclosure control.
      if (i === current || i === drawerFor) {
        t.setAttribute("aria-expanded", String(i === drawerFor));
        if (drawer) t.setAttribute("aria-controls", drawer.id);
      } else {
        t.removeAttribute("aria-expanded");
        t.removeAttribute("aria-controls");
      }
    });

    // While a jump is scrolling, each scroll pushes the settle time out;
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
      if (!jumping && !overlayOpen() && !keyboardFocusInside()) setHidden(true);
      anchor = y;
    }
  }

  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };

  const startJump = () => {
    jumping = true;
    settleAt = Date.now() + JUMP_SETTLE * 2;
    setHidden(false);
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

  // Item drawer
  function closeDrawer(focusTab = false) {
    if (!drawer || drawerFor < 0) return;
    const tab = tabs[drawerFor];
    drawer.hidden = true;
    drawerFor = -1;
    tab.setAttribute("aria-expanded", "false");
    if (focusTab) tab.focus();
    queue();
  }

  function openDrawer(i: number) {
    if (!drawer || !drawerTitle || !drawerList) return;
    setPanel(false);
    const items = itemsOf(sections[i]!);
    const seen = seenBySection[i] ?? [];
    const label = tabs[i].querySelector(".sn-label")?.firstChild?.textContent?.trim() ?? "";
    drawerTitle.textContent = label;
    drawer.setAttribute("aria-label", `Items in ${label}`);
    drawerList.replaceChildren(
      ...items.map((it, j) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = seen[j] ? "is-read" : "";
        const dot = document.createElement("span");
        dot.className = "sn-dot";
        dot.setAttribute("aria-hidden", "true");
        const name = document.createElement("span");
        name.className = "sn-item-name";
        name.textContent = it.name;
        b.append(dot, name);
        const subText = [it.sub, seen[j] ? "read" : ""].filter(Boolean).join(" · ");
        if (subText) {
          const sub = document.createElement("small");
          sub.textContent = subText;
          b.append(sub);
        }
        b.addEventListener("click", () => jumpTo(it));
        li.append(b);
        return li;
      })
    );
    // Desktop: drop the drawer under its tab. Phones: CSS pins it above the bar.
    if (!mobile.matches) {
      const tr = tabs[i].getBoundingClientRect();
      const nr = nav.getBoundingClientRect();
      const w = drawer.offsetWidth || 300;
      const left = tr.left - nr.left + tr.width / 2 - w / 2;
      drawer.style.left = `${Math.max(8, Math.min(nr.width - w - 8, left))}px`;
    } else {
      drawer.style.left = "";
    }
    drawer.hidden = false;
    drawerFor = i;
    tabs[i].setAttribute("aria-expanded", "true");
    setHidden(false);
    drawerList.querySelector<HTMLElement>("button")?.focus();
  }

  function jumpTo(it: Item) {
    closeDrawer();
    // Open the role (and the "earlier roles" group around it) before jumping.
    if (it.el instanceof HTMLDetailsElement) {
      const group = it.el.closest("li.earlier")?.querySelector<HTMLDetailsElement>(":scope > details");
      if (group) group.open = true;
      it.el.open = true;
    }
    startJump();
    it.el.scrollIntoView({ block: "start", behavior: reducedMotion.matches ? "auto" : "smooth" });
    const target = it.el.querySelector<HTMLElement>("summary") ?? it.el;
    if (target === it.el && !it.el.hasAttribute("tabindex")) it.el.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    it.el.classList.remove("sn-flash");
    void it.el.offsetWidth; // restart the highlight
    it.el.classList.add("sn-flash");
  }

  // Contact panel
  function setPanel(open: boolean, focusButton = false) {
    panel.hidden = !open;
    contactBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      closeDrawer();
      setHidden(false);
      panel.querySelector<HTMLElement>("a, button")?.focus();
    } else if (focusButton) {
      contactBtn.focus();
    }
  }

  // Tapping the current tab opens its drawer (tapping it again closes it);
  // any other tab jumps to its section. The name link closes everything.
  tabs.forEach((t, i) =>
    t.addEventListener("click", (e) => {
      if (drawerFor === i) {
        e.preventDefault();
        closeDrawer(true);
        return;
      }
      if (i === current && drawer) {
        e.preventDefault();
        openDrawer(i);
        return;
      }
      closeDrawer();
      setPanel(false);
      startJump();
    })
  );
  nav.querySelector<HTMLAnchorElement>("a.sn-name")?.addEventListener("click", () => {
    closeDrawer();
    setPanel(false);
    startJump();
  });

  nav.addEventListener("focusin", () => setHidden(false));
  // Close overlays when keyboard focus moves out of the bar entirely.
  nav.addEventListener("focusout", (e) => {
    const next = (e as FocusEvent).relatedTarget as Node | null;
    if (next && !nav.contains(next)) {
      if (!panel.hidden) setPanel(false);
      closeDrawer();
    }
  });

  contactBtn.addEventListener("click", () => setPanel(panel.hidden));
  document.addEventListener("click", (e) => {
    if (nav.contains(e.target as Node)) return;
    if (!panel.hidden) setPanel(false);
    closeDrawer();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!panel.hidden) setPanel(false, true);
    else if (drawerFor >= 0) closeDrawer(true);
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
      const value = btn.dataset.copy ?? "";
      const what = btn.dataset.what ?? "Contact detail";
      try {
        await navigator.clipboard.writeText(value);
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
