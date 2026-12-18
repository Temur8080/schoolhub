/** Sahifa almashganda: spinner o'rniga sahifa shaklidagi skelet (shimmer). */
export default function AdminLoading() {
  return (
    <div className="page-skel" aria-busy="true" aria-label="Sahifa yuklanmoqda">
      <div className="page-skel__head">
        <span className="skeleton page-skel__title" />
        <span className="skeleton page-skel__sub" />
      </div>
      <div className="page-skel__stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="page-skel__card">
            <span className="skeleton page-skel__label" />
            <span className="skeleton page-skel__num" />
          </div>
        ))}
      </div>
      <div className="page-skel__panel">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="skeleton page-skel__row" style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </div>
    </div>
  );
}
