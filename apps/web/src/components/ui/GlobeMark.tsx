/** The small globe of the menu: the photographed Earth turning under a gold light, drawn with CSS only. */
export function GlobeMark({ size = 72 }: { size?: number }) {
  return (
    <span className="globe-mark" style={{ width: size, height: size }} aria-hidden="true">
      <span className="globe-map" />
      <span className="globe-shade" />
    </span>
  );
}
