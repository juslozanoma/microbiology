const brandLogo = document.getElementById('nav-brand-image');
const brandEFlyer = document.getElementById('brand-e-flyer');

if (brandLogo && brandEFlyer) {
  function finishBrandIntro() {
    brandLogo.src = 'images/1.png';
    brandEFlyer.hidden = true;
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finishBrandIntro();
  } else {
    const startedAt = performance.now();
    const duration = 5000;
    brandEFlyer.hidden = false;

    function animateBrandE(now) {
      const progress = Math.min((now - startedAt) / duration, 1);
      const logoBounds = brandLogo.getBoundingClientRect();
      const targetX = logoBounds.left + logoBounds.width * 0.815;
      const targetY = logoBounds.top + logoBounds.height / 2;
      const startX = window.innerWidth + 36;
      const startY = window.innerHeight + 36;
      const easedProgress = 1 - (1 - progress) ** 3;
      const x = startX + (targetX - startX) * easedProgress +
        Math.sin(progress * Math.PI * 8) * (1 - progress) * 18;
      const y = startY + (targetY - startY) * easedProgress +
        Math.sin(progress * Math.PI * 12) * (1 - progress) * 24 +
        Math.sin(progress * Math.PI * 23) * (1 - progress) * 8;
      const angle = Math.sin(progress * Math.PI * 12) * (1 - progress) * 28;

      brandEFlyer.style.left = `${x}px`;
      brandEFlyer.style.top = `${y}px`;
      brandEFlyer.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;

      if (progress < 1) {
        window.requestAnimationFrame(animateBrandE);
      } else {
        finishBrandIntro();
      }
    }

    window.requestAnimationFrame(animateBrandE);
  }
}

const revealElements = document.querySelectorAll('.reveal');

if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  revealElements.forEach((element) => revealObserver.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add('visible'));
}

const astronomySection = document.querySelector('.astronomy-section');
const astronomyStars = astronomySection
  ? astronomySection.querySelector('.astronomy-stars')
  : null;

if (astronomySection && astronomyStars) {
  const context = astronomyStars.getContext('2d');

  if (!context) {
    console.error('No se pudo crear el cielo estrellado de la sección de astronomía.');
  } else {
    function drawAstronomyStars() {
      const width = astronomySection.clientWidth;
      const height = astronomySection.clientHeight / 3;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      astronomyStars.width = Math.max(1, Math.round(width * pixelRatio));
      astronomyStars.height = Math.max(1, Math.round(height * pixelRatio));
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);

      for (let index = 0; index < 260; index += 1) {
        const radius = Math.random() < 0.06 ? 1.2 : 0.3 + Math.random() * 0.65;
        context.globalAlpha = 0.38 + Math.random() * 0.62;
        context.fillStyle = '#e8f3ff';
        context.shadowColor = '#d8ecff';
        context.shadowBlur = radius > 1 ? 4 : 0;
        context.beginPath();
        context.arc(
          Math.random() * width,
          Math.random() * height,
          radius,
          0,
          Math.PI * 2
        );
        context.fill();
      }

      context.globalAlpha = 1;
      context.shadowBlur = 0;
    }

    drawAstronomyStars();
    window.addEventListener('resize', drawAstronomyStars, { passive: true });
    if ('ResizeObserver' in window) {
      const astronomyResizeObserver = new ResizeObserver(drawAstronomyStars);
      astronomyResizeObserver.observe(astronomySection);
    }
  }

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if ('IntersectionObserver' in window) {
      const shootingStarObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          entry.target.classList.toggle('shooting-star-active', entry.isIntersecting);
        });
      }, { threshold: 0.2 });
      shootingStarObserver.observe(astronomySection);
    } else {
      astronomySection.classList.add('shooting-star-active');
    }
  }
}

const lightbox = document.getElementById('lightbox');
const lightboxImage = document.getElementById('lightbox-img');
const lightboxClose = document.getElementById('lightbox-close');

if (lightbox && lightboxImage && lightboxClose) {
  function closeLightbox() {
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
  }

  document.querySelectorAll('.gallery-item img').forEach((image) => {
    image.addEventListener('click', () => {
      lightboxImage.src = image.src;
      lightboxImage.alt = image.alt;
      lightbox.classList.add('open');
      lightbox.setAttribute('aria-hidden', 'false');
    });
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && lightbox.classList.contains('open')) {
      closeLightbox();
    }
  });
}
