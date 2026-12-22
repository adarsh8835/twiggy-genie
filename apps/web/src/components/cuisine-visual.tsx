"use client";

import Image from "next/image";
import { slugifyCuisine } from "@/lib/catalog-utils";

const CUISINE_IMAGE_MAP: Record<string, string> = {
  "south-indian": "/images/south-indian.jpg",
  "north-indian": "/images/north-indian.jpg",
  biryani: "/images/biryani.jpg",
  chinese: "/images/chinese.jpg",
  "street-food": "/images/street-food.jpg",
  healthy: "/images/healthy.jpg",
  desserts: "/images/desserts.jpg",
  seafood: "/images/seafood.jpg",
};

export function getCuisineImageSrc(cuisine: string): string {
  const slug = slugifyCuisine(cuisine);
  return CUISINE_IMAGE_MAP[slug] ?? "/images/biryani.jpg";
}

interface CuisineVisualProps {
  cuisine: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

export function CuisineVisual({
  cuisine,
  alt,
  className = "object-cover",
  sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
  priority = false,
}: CuisineVisualProps) {
  return (
    <Image
      src={getCuisineImageSrc(cuisine)}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}
