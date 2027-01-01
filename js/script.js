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

const specimenPhoto = document.getElementById('specimen-photo');
const specimenSection = document.getElementById('exploracion');
const specimenSteps = Array.from(document.querySelectorAll('.specimen-step'));

if (specimenPhoto && specimenSection && specimenSteps.length > 0) {
  let updatePending = false;

  function updateSpecimenPhoto() {
    updatePending = false;
    const sectionBounds = specimenSection.getBoundingClientRect();
    if (sectionBounds.bottom < 0 || sectionBounds.top > window.innerHeight) return;

    const viewportCenter = window.innerHeight / 2;
    const activeStep = specimenSteps.reduce((closest, step) => {
      const bounds = step.getBoundingClientRect();
      const distance = Math.abs((bounds.top + bounds.bottom) / 2 - viewportCenter);
      return !closest || distance < closest.distance ? { step, distance } : closest;
    }, null);

    if (!activeStep) return;

    const { specimenSrc, specimenAlt } = activeStep.step.dataset;
    if (specimenPhoto.getAttribute('src') === specimenSrc) return;

    specimenPhoto.classList.add('changing');
    specimenPhoto.addEventListener('load', () => specimenPhoto.classList.remove('changing'), { once: true });
    specimenPhoto.src = specimenSrc;
    specimenPhoto.alt = specimenAlt;
  }

  function scheduleSpecimenUpdate() {
    if (updatePending) return;
    updatePending = true;
    requestAnimationFrame(updateSpecimenPhoto);
  }

  window.addEventListener('scroll', scheduleSpecimenUpdate, { passive: true });
  window.addEventListener('resize', scheduleSpecimenUpdate);
  scheduleSpecimenUpdate();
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
