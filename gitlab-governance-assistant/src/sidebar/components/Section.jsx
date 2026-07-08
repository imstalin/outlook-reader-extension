export function Section({ title, right, children }) {
  return (
    <div className="section">
      <div className="section-header">
        <span>{title}</span>
        {right ? <span>{right}</span> : null}
      </div>
      <div className="section-body">{children}</div>
    </div>
  );
}
