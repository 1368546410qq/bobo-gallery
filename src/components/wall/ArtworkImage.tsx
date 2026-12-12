"use client";

import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";

export function ArtworkImage({ blurDataUrl, className, src, onLoad, onError, style, ...props }: ComponentProps<"img"> & { blurDataUrl?: string | null }) {
  const ref = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | undefined>();
  const source = typeof src === "string" ? src : undefined;
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth) setLoadedSrc(source);
  }, [source]);
  return <img {...props} ref={ref} src={src} className={`${className ?? ""} artwork-image`}
    data-image-loaded={loadedSrc === source ? "true" : "false"}
    style={{ ...style, ...(blurDataUrl ? { backgroundImage: `url(${JSON.stringify(blurDataUrl)})` } : {}) } as CSSProperties}
    onLoad={event => { setLoadedSrc(source); onLoad?.(event); }}
    onError={event => { setLoadedSrc(source); onError?.(event); }} />;
}
