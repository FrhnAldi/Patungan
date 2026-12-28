/** Artwork ikon aplikasi untuk ImageResponse (PWA, favicon, apple-touch-icon). */
export function IconArt({ size, maskable = false }: { size: number; maskable?: boolean }) {
  // Ikon maskable butuh zona aman ~80%: perkecil isi dan isi latar penuh.
  const inner = size * (maskable ? 0.5 : 0.6);
  const radius = maskable ? 0 : size * 0.24;
  const unit = inner / 13;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#1b1b18",
        borderRadius: radius,
      }}
    >
      <div style={{ display: "flex", alignItems: "stretch", gap: unit * 2, height: inner }}>
        <div style={{ width: unit * 6.5, background: "#ffffff", borderRadius: unit * 0.8 }} />
        <div style={{ width: unit * 3.5, background: "#9abcab", borderRadius: unit * 0.8 }} />
      </div>
    </div>
  );
}
