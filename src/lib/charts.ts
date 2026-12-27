import { DOMAINS, type DomainId, type Locale } from '../data/framework';

/**
 * Custom Swiss-style SVG Radar Chart comparing Self-rating (dashed line + hollow nodes)
 * vs Observed/Combined score (solid filled polygon + solid nodes).
 */
export function renderDomainRadarSvg(
  selfScores: Record<DomainId, number>,
  combinedScores: Record<DomainId, number>,
  locale: Locale,
): string {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 112;

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * Math.PI * 2) / DOMAINS.length;
  const pt = (idx: number, val: number) => {
    const r = (Math.max(0, Math.min(100, val)) / 100) * radius;
    const a = angleFor(idx);
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  };

  const rings = [25, 50, 75, 100]
    .map((pct) => {
      const pts = DOMAINS.map((_, i) => {
        const p = pt(i, pct);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>`;
    })
    .join('');

  const spokes = DOMAINS.map((d, i) => {
    const edge = pt(i, 100);
    const labelPt = pt(i, 124);
    const anchor = Math.abs(Math.cos(angleFor(i))) < 0.2 ? 'middle' : Math.cos(angleFor(i)) > 0 ? 'start' : 'end';
    const label = d.short[locale];
    return `
      <line x1="${cx}" y1="${cy}" x2="${edge.x.toFixed(1)}" y2="${edge.y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.18" stroke-width="1"/>
      <text x="${labelPt.x.toFixed(1)}" y="${(labelPt.y + 4).toFixed(1)}" text-anchor="${anchor}" fill="currentColor" font-size="12" font-weight="700" font-family="var(--neu-font)">${label}</text>
      <text x="${labelPt.x.toFixed(1)}" y="${(labelPt.y + 19).toFixed(1)}" text-anchor="${anchor}" fill="var(--neu-mute)" font-size="11" font-family="var(--neu-font)">${combinedScores[d.id]}</text>
    `;
  }).join('');

  const selfPoly = DOMAINS.map((d, i) => {
    const p = pt(i, selfScores[d.id]);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');

  const combPoly = DOMAINS.map((d, i) => {
    const p = pt(i, combinedScores[d.id]);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');

  const selfNodes = DOMAINS.map((d, i) => {
    const p = pt(i, selfScores[d.id]);
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--neu-paper, #fff)" stroke="var(--neu-mute)" stroke-width="2"/>`;
  }).join('');

  const combNodes = DOMAINS.map((d, i) => {
    const p = pt(i, combinedScores[d.id]);
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="var(--neu-acc)"/>`;
  }).join('');

  return `
    <svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${locale === 'ja' ? '4領域レーダー比較図' : '4-domain radar comparison chart'}">
      ${rings}
      ${spokes}
      <polygon points="${combPoly}" fill="var(--neu-acc)" fill-opacity="0.18" stroke="var(--neu-acc)" stroke-width="2.5"/>
      <polygon points="${selfPoly}" fill="none" stroke="var(--neu-mute)" stroke-width="1.8" stroke-dasharray="5 4"/>
      ${selfNodes}
      ${combNodes}
    </svg>
  `;
}

export interface TrendPoint {
  label: string;
  domainScores: Record<DomainId, number>;
}

/**
 * Multi-series SVG line chart showing how the 4 domain scores evolve across saved assessments.
 */
export function renderTrendLineSvg(points: TrendPoint[], locale: Locale): string {
  if (points.length < 2) return '';
  const w = 640;
  const h = 230;
  const padL = 36;
  const padR = 110;
  const padT = 20;
  const padB = 34;
  const iw = w - padL - padR;
  const ih = h - padT - padB;

  const xAt = (i: number) => padL + (i / Math.max(1, points.length - 1)) * iw;
  const yAt = (val: number) => padT + ih - (Math.max(0, Math.min(100, val)) / 100) * ih;

  const yGrid = [0, 25, 50, 75, 100]
    .map((v) => {
      const y = yAt(v);
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="currentColor" stroke-opacity="0.12" stroke-width="1"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--neu-mute)" font-size="10" font-family="var(--neu-font)">${v}</text>`;
    })
    .join('');

  const xLabels = points
    .map((p, i) => `<text x="${xAt(i).toFixed(1)}" y="${h - 10}" text-anchor="middle" fill="var(--neu-mute)" font-size="10" font-family="var(--neu-font)">${p.label}</text>`)
    .join('');

  const styles: Record<DomainId, { stroke: string; dash: string }> = {
    relationships: { stroke: 'var(--neu-acc)', dash: '' },
    business: { stroke: 'var(--neu-pop)', dash: '' },
    cognition: { stroke: 'currentColor', dash: '5 3' },
    introspection: { stroke: 'var(--neu-mute)', dash: '2 3' },
  };

  const series = DOMAINS.map((d) => {
    const st = styles[d.id];
    const dPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.domainScores[d.id]).toFixed(1)}`)
      .join(' ');
    const last = points[points.length - 1];
    const ly = yAt(last.domainScores[d.id]);
    return `
      <path d="${dPath}" fill="none" stroke="${st.stroke}" stroke-width="2.2" ${st.dash ? `stroke-dasharray="${st.dash}"` : ''}/>
      <circle cx="${xAt(points.length - 1).toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5" fill="${st.stroke}"/>
      <text x="${w - padR + 8}" y="${(ly + 4).toFixed(1)}" fill="currentColor" font-size="11" font-weight="600" font-family="var(--neu-font)">${d.short[locale]} ${last.domainScores[d.id]}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${locale === 'ja' ? '4領域スコア推移グラフ' : '4-domain score trend chart'}">
      ${yGrid}
      ${xLabels}
      ${series}
    </svg>
  `;
}
