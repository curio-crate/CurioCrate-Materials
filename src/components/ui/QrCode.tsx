import QRCode from "qrcode";

/**
 * A QR code for a link, drawn as SVG on the server (no script, no outside service). Always dark on white with a
 * quiet margin, in light and dark mode alike, because that is what cameras read best.
 */
export async function QrCode({ value, size = 180, label }: { value: string; size?: number; label: string }) {
  const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const margin = 2;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) path += `M${x + margin} ${y + margin}h1v1h-1z`;
  const box = n + margin * 2;
  return (
    <svg className="sx-qr" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${box} ${box}`} shapeRendering="crispEdges">
      <rect width={box} height={box} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
