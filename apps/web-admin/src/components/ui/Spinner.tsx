export function Spinner({ size = 32, label }: {
    size?: number;
    label?: string;
}) {
    return (<div className="spinner-wrap" role="status" aria-live="polite">
      <div className="spinner" style={{ width: size, height: size }}/>
      {label && <p className="spinner-label">{label}</p>}
    </div>);
}
