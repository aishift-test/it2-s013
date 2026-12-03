/* ==========================================================================
   Breakthrough Author Live — small page scripts
   1. Mobile menu open / close
   2. A short message when a button has nothing to link to yet
   ========================================================================== */

/* ---------- 1. Mobile menu ---------- */

const menuBtn = document.querySelector('.menu-btn');
const siteNav = document.getElementById('site-nav');

if (menuBtn && siteNav) {
  menuBtn.addEventListener('click', () => {
    const isOpen = siteNav.hasAttribute('hidden');

    if (isOpen) {
      siteNav.removeAttribute('hidden');
    } else {
      siteNav.setAttribute('hidden', '');
    }

    menuBtn.setAttribute('aria-expanded', String(isOpen));
    menuBtn.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  });

  // Close the menu after tapping a link.
  siteNav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      siteNav.setAttribute('hidden', '');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', 'Open menu');
    });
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
