// Only demo navigation is attached. The original React components and styles
// are not changed; their own controls and scroll animations remain intact.
document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const card = event.target.closest(".bs-card-add")?.closest(".bs-card");
  const heroButton = event.target.closest(".hero-actions .btn-cream");
  const id = card?.querySelector("[data-perfume-id]")?.dataset.perfumeId;
  if (id && window.parent !== window) {
    window.parent.postMessage({ source: "fruitivo-demo", kind: "product", id }, window.location.origin);
  } else if (heroButton) {
    document.getElementById("best-sellers")?.scrollIntoView({ behavior: "smooth" });
  } else if (event.target.closest('.navbar-icon-btn[aria-label="Cart"]') && window.parent !== window) {
    window.parent.postMessage({ source: "fruitivo-demo", kind: "bag" }, window.location.origin);
  }
});
