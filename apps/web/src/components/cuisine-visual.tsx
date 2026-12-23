"use client";

import Image from "next/image";
import { getCuisineImageSrc, getRestaurantImageSrc } from "@/lib/restaurant-images";

export { getCuisineImageSrc, getRestaurantImageSrc };

interface CuisineVisualProps {
  cuisine: string;
  restaurantId?: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

export function CuisineVisual({
  cuisine,
  restaurantId,
  alt,
  className = "object-cover",
  sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
  priority = false,
}: CuisineVisualProps) {
  const src = restaurantId
    ? getRestaurantImageSrc(restaurantId, cuisine)
    : getCuisineImageSrc(cuisine);

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}
