export function LibraryNav() {
  return (
    <aside className="library-nav" aria-label="Library preview navigation">
      <p className="library-nav__label">Explore Luma</p>
      <nav aria-label="On this page">
        <ul>
          <li>
            <a href="#library">Child library</a>
          </li>
          <li>
            <a href="#watch">Playback boundary</a>
          </li>
          <li>
            <a href="#review">Parent review</a>
          </li>
          <li>
            <a href="#pin-gate">PIN exit gate</a>
          </li>
        </ul>
      </nav>
    </aside>
  );
}
