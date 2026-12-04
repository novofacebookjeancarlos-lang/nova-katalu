import { PreviewImage } from "../../features/security-foundation/private-preview";
import { useState, type ReactNode } from "react";
import { Package } from "lucide-react";
import "./product-thumbnail.css";
type ImageProps = { src?: string | null; alt?: string; eager?: boolean; fallbackSize?: number };
export function ProductPhotoContent({ src, alt = "", eager, fallbackSize = 18 }: ImageProps) {
  const [failed, setFailed] = useState<string>();
  return src && failed !== src
    ? <PreviewImage src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(src)} />
    : <Package size={fallbackSize} aria-hidden="true" />;
}
export function ProductThumbnail({ src, alt = "", size = 40 }: ImageProps & { size?: number }) {
  return <span className="product-thumbnail" style={{ width: size, height: size }}><ProductPhotoContent src={src} alt={alt} /></span>;
}
export function ProductThumbnailLabel({ src, children, size }: { src?: string | null; children: ReactNode; size?: number }) {
  return <span className="product-thumbnail-label"><ProductThumbnail src={src} size={size} /><span className="product-thumbnail-text">{children}</span></span>;
}
