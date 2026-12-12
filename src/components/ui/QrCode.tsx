import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

interface QrCodeProps {
  value: string;
  /** Accessible name, e.g. «QR табло». */
  label: string;
  size?: number;
  className?: string;
}

/** QR code as SVG: dark modules on white in both themes, so any camera reads it. */
export function QrCode({ value, label, size = 200, className }: QrCodeProps) {
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [value]);

  return (
    <div
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
      className={cn("overflow-hidden rounded-2xl bg-white p-2 [&_svg]:size-full", className)}
      // The SVG comes from the qrcode library, not from user text.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
