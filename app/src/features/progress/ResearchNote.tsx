import { IconInfo } from '../../ui/icons';

// Co říká výzkum: rozbalovací poznámka s typem důkazu a zdrojem.
export function ResearchNote(props: {
  note?: string;
  evidence?: string;
  sourceText?: string | null;
  sourceUrl?: string | null;
}) {
  if (!props.note) return null;
  return (
    <details className="research">
      <summary>
        <IconInfo /> Co říká výzkum
      </summary>
      <p style={{ fontWeight: 600 }}>{props.note}</p>
      <p className="small muted" style={{ fontWeight: 600 }}>
        {props.evidence}
        {props.sourceText && (
          <>
            {' · '}
            {props.sourceUrl ? (
              <a href={props.sourceUrl} target="_blank" rel="noreferrer noopener">
                {props.sourceText}
              </a>
            ) : (
              props.sourceText
            )}
          </>
        )}
      </p>
    </details>
  );
}
