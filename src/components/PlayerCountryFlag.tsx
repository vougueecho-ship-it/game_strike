import { flagCdnUrl } from '../lib/countryDisplay';

type Props = {
  code?: string;
  size?: number;
  title?: string;
};

export function PlayerCountryFlag({ code, size = 18, title = '' }: Props) {
  const norm = String(code || '')
    .trim()
    .toUpperCase();
  const cc = norm === 'USA' ? 'US' : norm;
  const src = flagCdnUrl(cc, size);
  const h = Math.max(12, Math.round(size * 0.75));

  if (!src) {
    return (
      <span
        title="Country not detected yet"
        style={{
          display: 'inline-flex',
          width: size,
          height: h,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: 0.45,
          flexShrink: 0,
        }}
        aria-hidden
      >
        🌐
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      title={title || cc}
      width={size}
      height={h}
      loading="lazy"
      decoding="async"
      style={{
        flexShrink: 0,
        borderRadius: 2,
        objectFit: 'cover',
        boxShadow: '0 0 0 1px rgba(255,255,255,0.12)',
      }}
    />
  );
}