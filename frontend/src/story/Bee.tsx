import beeIcon from '../mascot/bee-icon.webp';
/**
 * The Arkam bee mascot as a small mark. Kept as an <svg> (same 120×120 viewBox as the
 * old drawn bee) so every existing size/rotation rule for `.bee-mark` still applies.
 */
export function BeeMark(){
 return <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className="bee-mark"><image href={beeIcon} x="0" y="0" width="120" height="120" preserveAspectRatio="xMidYMid meet"/></svg>
}
