interface Props {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

export function Section({ title, children, actions }: Props) {
  return (
    <section className="section">
      <div className="section-head">
        <h3>{title}</h3>
        {actions}
      </div>
      <div className="section-body">{children}</div>
    </section>
  );
}
