// ===== DOM READY =====
document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initMobileMenu();
  initRevealAnimations();
  initSimulator();
  initTimelineFill();
  initSmoothScroll();
  initCountUpAnimations();
});

// ===== NAVBAR SCROLL EFFECT =====
function initNavbar() {
  const navbar = document.getElementById('navbar');
  let ticking = false;

  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        navbar.classList.toggle('scrolled', window.scrollY > 50);
        ticking = false;
      });
      ticking = true;
    }
  });
}

// ===== MOBILE MENU =====
function initMobileMenu() {
  const btn = document.getElementById('mobileMenuBtn');
  const nav = document.getElementById('mobileNav');
  const close = document.getElementById('mobileNavClose');

  if (btn && nav) {
    btn.addEventListener('click', () => nav.classList.add('open'));
    close.addEventListener('click', () => nav.classList.remove('open'));
  }
}

function closeMobileNav() {
  const nav = document.getElementById('mobileNav');
  if (nav) nav.classList.remove('open');
}

// ===== SMOOTH SCROLLING =====
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      const href = this.getAttribute('href');
      if (href === '#') return;

      e.preventDefault();
      const target = document.querySelector(href);
      if (target) {
        const offset = 80;
        const top = target.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    });
  });
}

// ===== REVEAL ON SCROLL =====
function initRevealAnimations() {
  const reveals = document.querySelectorAll('.reveal');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -60px 0px'
  });

  reveals.forEach(el => observer.observe(el));
}

// ===== COUNT UP ANIMATION =====
function initCountUpAnimations() {
  const stats = document.querySelectorAll('.hero-stat .value');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateValue(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  stats.forEach(el => observer.observe(el));
}

function animateValue(element) {
  const text = element.textContent;
  const numMatch = text.match(/[\d.]+/);
  if (!numMatch) return;

  const targetNum = parseFloat(numMatch[0]);
  const prefix = text.slice(0, text.indexOf(numMatch[0]));
  const suffix = text.slice(text.indexOf(numMatch[0]) + numMatch[0].length);
  const isFloat = numMatch[0].includes('.');
  const duration = 1200;
  const startTime = performance.now();

  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = targetNum * eased;

    element.textContent = prefix + (isFloat ? current.toFixed(1) : Math.floor(current)) + suffix;

    if (progress < 1) {
      requestAnimationFrame(update);
    } else {
      element.textContent = text;
    }
  }

  element.textContent = prefix + '0' + suffix;
  requestAnimationFrame(update);
}

// ===== TIMELINE FILL =====
function initTimelineFill() {
  const fill = document.getElementById('timelineFill');
  if (!fill) return;

  const section = document.querySelector('.timeline-section');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateTimelineFill();
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });

  observer.observe(section);
}

function animateTimelineFill() {
  const fill = document.getElementById('timelineFill');
  let progress = 0;
  const duration = 2000;
  const start = performance.now();

  function step(now) {
    const elapsed = now - start;
    progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    fill.style.height = (eased * 100) + '%';

    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }

  requestAnimationFrame(step);
}

// ===== LIVE SIMULATOR =====
function initSimulator() {
  const sleepSlider = document.getElementById('sleepSlider');
  const stressSlider = document.getElementById('stressSlider');
  const mealSlider = document.getElementById('mealSlider');

  if (!sleepSlider || !stressSlider || !mealSlider) return;

  const sleepVal = document.getElementById('sleepVal');
  const stressVal = document.getElementById('stressVal');
  const mealVal = document.getElementById('mealVal');

  const stressLabels = ['Very Low', 'Low', 'Medium', 'High', 'Very High'];

  function updateSimulator() {
    const sleep = parseFloat(sleepSlider.value);
    const stress = parseInt(stressSlider.value);
    const meal = parseFloat(mealSlider.value);

    // Update display values
    sleepVal.textContent = sleep + ' hrs';
    stressVal.textContent = stressLabels[stress];
    mealVal.textContent = meal + 'h';

    // Calculate craving probability
    // Low sleep increases cravings, high stress increases, long meal gap increases
    let probability = 20;

    // Sleep factor: less sleep = more cravings
    probability += Math.max(0, (7 - sleep) * 12);

    // Stress factor
    probability += stress * 10;

    // Meal gap factor
    probability += Math.max(0, (meal - 2) * 8);

    // Add some interaction effects
    if (sleep < 5 && stress >= 3) probability += 10;
    if (meal > 5 && stress >= 2) probability += 8;

    // Clamp
    probability = Math.min(98, Math.max(5, Math.round(probability)));

    // Update gauge
    updateGauge(probability);

    // Determine craving type
    const cravingType = getCravingType(sleep, stress, meal);
    document.getElementById('cravingType').textContent = cravingType;

    // Update nudge
    document.getElementById('nudgeText').textContent = getNudge(cravingType, probability);

    // Update slider track fills
    updateSliderFill(sleepSlider);
    updateSliderFill(stressSlider);
    updateSliderFill(mealSlider);
  }

  sleepSlider.addEventListener('input', updateSimulator);
  stressSlider.addEventListener('input', updateSimulator);
  mealSlider.addEventListener('input', updateSimulator);

  // Initial
  updateSimulator();
}

function updateGauge(percent) {
  const ring = document.getElementById('gaugeRing');
  const text = document.getElementById('gaugePercent');
  const circumference = 2 * Math.PI * 52; // r=52
  const offset = circumference - (percent / 100) * circumference;

  ring.style.strokeDasharray = circumference;
  ring.style.strokeDashoffset = offset;

  // Color based on risk
  let color;
  if (percent < 30) {
    color = '#22c55e';
    text.style.color = '#22c55e';
  } else if (percent < 60) {
    color = '#f59e0b';
    text.style.color = '#f59e0b';
  } else {
    color = '#f43f5e';
    text.style.color = '#f43f5e';
  }

  ring.style.stroke = color;
  text.textContent = percent + '%';
}

function getCravingType(sleep, stress, meal) {
  if (stress >= 3) return 'Comfort Food';
  if (sleep < 5) return 'Sweet';
  if (meal > 5) return 'Salty / Savory';
  if (stress >= 2 && meal > 3) return 'Sweet';
  return 'Mild Snack';
}

function getNudge(type, prob) {
  if (prob < 25) {
    return "Low risk detected. You're in a good state. Keep it up — maybe grab some water.";
  }

  const nudges = {
    'Sweet': `Sweet craving likely in ~30 min (${prob}% chance). Try a handful of almonds with dark chocolate or a small fruit.`,
    'Salty / Savory': `Savory craving building (${prob}% chance). Consider some hummus with veggies or a small portion of nuts.`,
    'Comfort Food': `Stress-driven comfort craving detected (${prob}%). Try a 5-minute walk or a warm cup of tea first.`,
    'Mild Snack': `Light snacking urge ahead (${prob}%). A glass of water and a short break should do the trick.`
  };

  return nudges[type] || nudges['Mild Snack'];
}

function updateSliderFill(slider) {
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  const val = parseFloat(slider.value);
  const percent = ((val - min) / (max - min)) * 100;

  slider.style.background = `linear-gradient(90deg, 
    rgba(139, 92, 246, 0.6) 0%, 
    rgba(6, 182, 212, 0.6) ${percent}%, 
    rgba(255, 255, 255, 0.08) ${percent}%, 
    rgba(255, 255, 255, 0.08) 100%)`;
}

// ===== CURSOR GLOW (DESKTOP ONLY) =====
if (window.matchMedia('(pointer: fine)').matches) {
  document.addEventListener('mousemove', (e) => {
    document.documentElement.style.setProperty('--mouse-x', e.clientX + 'px');
    document.documentElement.style.setProperty('--mouse-y', e.clientY + 'px');
  });
}
