/**
 * Any seller or staff page while it loads: the menu's place and a table's rows, so the screen
 * keeps its shape instead of going blank.
 */
export default function Loading() {
  return (
    <div className="workspace">
      <aside className="sidebar loading-sidebar" aria-hidden="true">
        <span />
        {Array.from({ length: 6 }, (_, index) => (
          <i key={index} />
        ))}
      </aside>
      <div className="main-column">
        <main
          id="content"
          className="loading-page"
          aria-busy="true"
          aria-label="Chargement · جارٍ التحميل"
        >
          {/* Fennou (same file as the shop's), only after 300 ms so quick pages never flash him;
              a still for people who ask for less motion. */}
          <picture className="loading-fennou" aria-hidden="true">
            <source
              media="(prefers-reduced-motion: reduce)"
              srcSet="/fennou/still/page-loading.webp"
            />
            {/* A plain img: the optimiser would flatten the animation. */}
            <img loading="eager" src="/fennou/page-loading.webp" width={72} height={72} alt="" />
          </picture>
          <span className="loading-page__heading" />
          <div className="loading-page__rows">
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
