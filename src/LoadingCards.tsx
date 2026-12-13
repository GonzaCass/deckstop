export function LoadingCards({label,landscape=false}: {label: string; landscape?: boolean}) {
  const slots = landscape ? 4 : 6;
  return <div className="loading-cards" role="status" aria-label={label}>
    <span className="loading-caption">{label}</span>
    <div className={landscape?'ports-grid':'games-grid'} aria-hidden="true">
      {Array.from({length:slots},(_,index)=><div className="skeleton-card" key={index}>
        <div className={'skeleton skeleton-poster'+(landscape?' landscape':'')}/>
        <div className="skeleton-card-lines"><span className="skeleton"/><span className="skeleton"/></div>
      </div>)}
    </div>
  </div>;
}
