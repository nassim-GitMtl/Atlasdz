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
