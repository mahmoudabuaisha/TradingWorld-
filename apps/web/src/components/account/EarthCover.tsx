/** The default cover: the night side of the Earth rising at the edge, drawn with CSS over a public NASA image. */
export function EarthCover() {
  return (
    <span className="earth-cover" aria-hidden="true">
      <span className="earth-cover-globe" />
    </span>
  );
}
