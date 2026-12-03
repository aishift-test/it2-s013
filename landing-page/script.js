/* ==========================================================================
   Breakthrough Author Live — small page scripts
   1. Mobile menu open / close
   2. A short message when a button has nothing to link to yet
   ========================================================================== */

/* ---------- 1. Mobile menu ---------- */

const menuBtn = document.getElementById('menu-toggle');
const mobileMenu = document.getElementById('mobile-menu');

if (menuBtn && mobileMenu) {
  const setMenu = (open) => {
    mobileMenu.classList.toggle('is-open', open);
    menuBtn.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };

  menuBtn.addEventListener('click', () => {
    setMenu(!mobileMenu.classList.contains('is-open'));
  });

  // Close the menu after tapping one of its links or its button.
  mobileMenu.querySelectorAll('a, button').forEach((item) => {
    item.addEventListener('click', () => setMenu(false));
  });
}

/* ---------- 2. Toast message ---------- */

const toast = document.getElementById('toast');
let toastTimer;

function showToast(message) {
  if (!toast) return;

  toast.textContent = message;
  toast.hidden = false;
  // Let the browser paint the hidden state first, then fade it in.
  requestAnimationFrame(() => toast.classList.add('show'));

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => { toast.hidden = true; }, 250);
  }, 2600);
}

// The buy buttons have no checkout page yet.
document.querySelectorAll('.cta').forEach((button) => {
  button.addEventListener('click', () => {
    showToast('Checkout is not connected yet — this page is a demo.');
  });
});

// The video box has no video file yet.
document.querySelectorAll('[data-video]').forEach((box) => {
  box.addEventListener('click', () => {
    showToast('The training video is not added yet.');
  });
});

/* ---------- 3. Footer year ---------- */

const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();
